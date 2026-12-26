import { getDb, getPgPool, type UnityDb } from "@/db/client.server";
import { createNotification } from "@/db/repositories/notifications.repository";
import { logStructured } from "@/lib/env.server";
import { getEmailServerConfig, type MailboxKey } from "./config";
import {
  ensureDefaultEmailAccounts,
  getSyncCheckpoint,
  persistIncomingEmail,
  recordEmailAudit,
  saveSyncCheckpoint,
  updateAccountStatus,
} from "./email-repository";
import { fetchNewImapMessages, type ImapClientFactory } from "./imap-client";
import { parseRawEmailMessage } from "./message-parser";

const SYNC_ADVISORY_LOCK_ID = 884210;

export type MailboxSyncSummary = {
  mailbox: MailboxKey;
  address: string;
  fetched: number;
  inserted: number;
  skipped: number;
  error?: string;
};

export async function syncSingleMailbox(
  mailboxKey: MailboxKey,
  options: { imapFactory?: ImapClientFactory; db?: UnityDb } = {},
): Promise<MailboxSyncSummary> {
  const cfg = getEmailServerConfig();
  const mailbox = cfg.mailboxes[mailboxKey];
  const db = options.db ?? getDb();
  await ensureDefaultEmailAccounts(db);

  if (!mailbox.configured) {
    const msg = `Credentials not configured for ${mailbox.address}.`;
    await updateAccountStatus(
      mailbox.id,
      { status: "Credentials Missing", lastSyncError: msg },
      db,
    );
    return {
      mailbox: mailboxKey,
      address: mailbox.address,
      fetched: 0,
      inserted: 0,
      skipped: 0,
      error: msg,
    };
  }

  let checkpointUidValidity = "0";
  let checkpointLastUid = 0;
  try {
    const checkpoint = await getSyncCheckpoint(mailbox.id, "INBOX", db);
    if (checkpoint) {
      checkpointUidValidity = checkpoint.uidValidity;
      checkpointLastUid = checkpoint.lastProcessedUid;
    }
    const result = await fetchNewImapMessages(
      {
        mailbox,
        folder: "INBOX",
        ...(checkpoint?.uidValidity ? { lastUidValidity: checkpoint.uidValidity } : {}),
        lastProcessedUid: checkpoint?.lastProcessedUid ?? 0,
        historyLimit: cfg.syncHistoryLimit,
      },
      options.imapFactory,
    );

    let inserted = 0;
    let skipped = 0;
    for (const raw of result.messages) {
      const parsed = await parseRawEmailMessage(raw.source);
      const isRead = raw.flags.has("\\Seen");
      const saved = await persistIncomingEmail(
        {
          accountId: mailbox.id,
          mailboxKey,
          folder: "INBOX",
          uidValidity: result.uidValidity,
          providerUid: raw.uid,
          internetMessageId: parsed.internetMessageId,
          inReplyTo: parsed.inReplyTo,
          references: parsed.references,
          senderName: parsed.senderName,
          senderEmail: parsed.senderEmail,
          recipients: parsed.recipients,
          cc: parsed.cc,
          subject: parsed.subject,
          textBody: parsed.textBody,
          sanitizedHtmlBody: parsed.sanitizedHtmlBody,
          snippet: parsed.snippet,
          receivedAt: parsed.date,
          isRead,
          attachments: parsed.attachments,
        },
        db,
      );
      if (saved.inserted) {
        inserted++;
        await createNotification({
          category: mailboxKey === "career" ? "career" : "email",
          title:
            mailboxKey === "career"
              ? `New career email: ${parsed.subject}`
              : `New business email: ${parsed.subject}`,
          message: `From ${parsed.senderName || parsed.senderEmail}`,
          linkUrl: `/admin/email?folder=${mailboxKey === "career" ? "careers" : "business"}`,
        }).catch(() => {});
      } else {
        skipped++;
      }
    }

    await saveSyncCheckpoint(
      {
        accountId: mailbox.id,
        folder: "INBOX",
        uidValidity: result.uidValidity,
        lastProcessedUid: result.highestUid,
        markSuccess: true,
        errorStatus: "",
      },
      db,
    );
    await updateAccountStatus(
      mailbox.id,
      { status: "Connected", lastSyncAt: new Date(), lastSyncError: "" },
      db,
    );
    await recordEmailAudit(
      {
        action: "email.sync",
        messageRef: mailbox.address,
        result: "success",
        details: `fetched=${result.messages.length}, inserted=${inserted}`,
      },
      db,
    );

    return {
      mailbox: mailboxKey,
      address: mailbox.address,
      fetched: result.messages.length,
      inserted,
      skipped,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "IMAP sync failed.";
    await saveSyncCheckpoint(
      {
        accountId: mailbox.id,
        folder: "INBOX",
        uidValidity: checkpointUidValidity,
        lastProcessedUid: checkpointLastUid,
        markSuccess: false,
        errorStatus: errorMsg,
      },
      db,
    ).catch(() => {});
    await updateAccountStatus(mailbox.id, { status: "Error", lastSyncError: errorMsg }, db).catch(
      () => {},
    );
    await recordEmailAudit(
      {
        action: "email.sync",
        messageRef: mailbox.address,
        result: "failed",
        details: errorMsg,
      },
      db,
    ).catch(() => {});
    logStructured("error", "email.sync_failed", { mailbox: mailbox.address, error: errorMsg });
    return {
      mailbox: mailboxKey,
      address: mailbox.address,
      fetched: 0,
      inserted: 0,
      skipped: 0,
      error: errorMsg,
    };
  }
}

export async function syncAllMailboxes(
  options: { imapFactory?: ImapClientFactory; db?: UnityDb; useAdvisoryLock?: boolean } = {},
): Promise<{ locked: boolean; results: MailboxSyncSummary[] }> {
  const useLock = options.useAdvisoryLock ?? true;
  if (!useLock) {
    const info = await syncSingleMailbox("info", options);
    const career = await syncSingleMailbox("career", options);
    return { locked: true, results: [info, career] };
  }

  const client = await getPgPool().connect();
  let acquired = false;
  try {
    const res = await client.query<{ ok: boolean }>(
      `SELECT pg_try_advisory_lock(${SYNC_ADVISORY_LOCK_ID}) AS ok`,
    );
    acquired = Boolean(res.rows[0]?.ok);
    if (!acquired) {
      return { locked: false, results: [] };
    }
    const info = await syncSingleMailbox("info", options);
    const career = await syncSingleMailbox("career", options);
    return { locked: true, results: [info, career] };
  } finally {
    if (acquired) {
      await client.query(`SELECT pg_advisory_unlock(${SYNC_ADVISORY_LOCK_ID})`).catch(() => {});
    }
    client.release();
  }
}
