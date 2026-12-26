import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";
import type { EmailFolderView, EmailNotificationPrefs } from "@/server/email/email-repository";
import type { MailboxKey } from "@/server/email/config";

import { isDevLocalMode, verifyDevSession } from "./dev-local-store.server";

const SESSION_COOKIE = "unity_admin_session";

async function requireEmailAdmin(permission: Permission) {
  const token = getCookie(SESSION_COOKIE);
  if (!token) throw new Error("Authentication required.");
  if (isDevLocalMode()) {
    const email = verifyDevSession(token);
    if (!email) throw new Error("Session expired or invalid.");
    if (!hasPermission("Super Admin", permission)) {
      throw new Error(`Permission denied (${permission}).`);
    }
    return { userId: email, email, role: "Super Admin" as const };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Session expired or invalid.");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Permission denied (${permission}).`);
  }
  return session;
}

export const listEmailInboxFn = createServerFn({ method: "GET" })
  .validator(
    (data: { folder?: EmailFolderView; query?: string; page?: number; pageSize?: number }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireEmailAdmin("email:read");
    if (isDevLocalMode()) {
      return {
        items: [] as Awaited<
          ReturnType<typeof import("../server/email/email-repository").listEmailThreads>
        >["items"],
        total: 0,
        page: data.page ?? 1,
        pageSize: data.pageSize ?? 20,
        accounts: [] as Awaited<
          ReturnType<typeof import("../server/email/email-repository").getEmailAccounts>
        >,
        admins: [{ id: session.userId, name: "Unity Admin", email: session.email }],
      };
    }
    const { getEmailAccounts, listActiveAdmins, listEmailThreads } =
      await import("../server/email/email-repository");
    const [threads, accounts, admins] = await Promise.all([
      listEmailThreads({
        ...(data.folder !== undefined ? { folder: data.folder } : {}),
        ...(data.query !== undefined ? { query: data.query } : {}),
        ...(data.page !== undefined ? { page: data.page } : {}),
        ...(data.pageSize !== undefined ? { pageSize: data.pageSize } : {}),
      }),
      getEmailAccounts(),
      listActiveAdmins(),
    ]);
    return { ...threads, accounts, admins };
  });

export const getEmailThreadFn = createServerFn({ method: "GET" })
  .validator((data: { threadId: string }) => data)
  .handler(async ({ data }) => {
    await requireEmailAdmin("email:read");
    const { getEmailThreadDetail } = await import("../server/email/email-repository");
    const detail = await getEmailThreadDetail(data.threadId);
    if (!detail) throw new Error("Thread not found.");
    return detail;
  });

export const updateEmailThreadFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      threadId: string;
      starred?: boolean;
      archived?: boolean;
      assignedAdminId?: string | null;
      status?: string;
      priority?: string;
      category?: string;
      internalNotes?: string;
      linkedJobId?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireEmailAdmin("email:write");
    const { listActiveAdmins, recordEmailAudit, updateEmailThreadMeta } =
      await import("../server/email/email-repository");
    const updated = await updateEmailThreadMeta(data.threadId, {
      ...(data.starred !== undefined ? { starred: data.starred } : {}),
      ...(data.archived !== undefined ? { archived: data.archived } : {}),
      ...(data.assignedAdminId !== undefined ? { assignedAdminId: data.assignedAdminId } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.priority !== undefined ? { priority: data.priority } : {}),
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.internalNotes !== undefined ? { internalNotes: data.internalNotes } : {}),
      ...(data.linkedJobId !== undefined ? { linkedJobId: data.linkedJobId } : {}),
    });
    if (!updated) throw new Error("Thread not found.");

    if (data.assignedAdminId) {
      const admins = await listActiveAdmins();
      const target = admins.find((a) => a.id === data.assignedAdminId);
      if (target) {
        const { notifyGmailThreadAssigned } = await import("../server/email/notification-service");
        void notifyGmailThreadAssigned({
          threadId: updated.id,
          subject: updated.subject,
          assigneeEmail: target.email,
        }).catch(() => {});
      }
    }

    await recordEmailAudit({
      adminUserId: session.userId,
      action: "email.thread_update",
      messageRef: data.threadId,
      result: "success",
    });
    return updated;
  });

export const sendBusinessEmailFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      fromAddress: string;
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      html: string;
      text?: string;
      threadId?: string;
      inReplyTo?: string;
      references?: string[];
      attachments?: { filename: string; mimeType: string; base64Data: string }[];
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireEmailAdmin("email:send");
    const { sendSmtpEmail } = await import("../server/email/smtp-client");
    const { persistOutgoingEmail, recordEmailAudit, updateAccountStatus } =
      await import("../server/email/email-repository");

    const rawAttachments = (data.attachments ?? []).map((a) => ({
      filename: a.filename,
      mimeType: a.mimeType,
      content: Buffer.from(a.base64Data, "base64"),
    }));

    try {
      const sent = await sendSmtpEmail({
        adminUserId: session.userId,
        fromAddress: data.fromAddress,
        to: data.to,
        ...(data.cc !== undefined ? { cc: data.cc } : {}),
        ...(data.bcc !== undefined ? { bcc: data.bcc } : {}),
        subject: data.subject,
        html: data.html,
        ...(data.text !== undefined ? { text: data.text } : {}),
        ...(data.inReplyTo !== undefined ? { inReplyTo: data.inReplyTo } : {}),
        ...(data.references !== undefined ? { references: data.references } : {}),
        attachments: rawAttachments,
      });

      const saved = await persistOutgoingEmail({
        accountId: sent.mailbox.id,
        mailboxKey: sent.mailbox.key,
        ...(data.threadId !== undefined ? { threadId: data.threadId } : {}),
        internetMessageId: sent.internetMessageId,
        ...(data.inReplyTo !== undefined ? { inReplyTo: data.inReplyTo } : {}),
        ...(data.references !== undefined ? { references: data.references } : {}),
        senderName: sent.mailbox.displayName,
        senderEmail: sent.mailbox.address,
        recipients: sent.recipients,
        cc: sent.cc,
        subject: sent.subject,
        textBody: sent.textBody,
        sanitizedHtmlBody: sent.sanitizedHtml,
        attachments: sent.validatedAttachments,
        deliveryStatus: "sent",
      });

      await updateAccountStatus(sent.mailbox.id, { smtpStatus: "Connected" });
      await recordEmailAudit({
        adminUserId: session.userId,
        action: "email.send",
        messageRef: saved.messageId,
        result: "success",
        details: `from=${sent.mailbox.address} to=${sent.recipients.join(",")}`,
      });
      return { ok: true, ...saved };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send email.";
      await recordEmailAudit({
        adminUserId: session.userId,
        action: "email.send",
        messageRef: data.threadId ?? data.subject,
        result: "failed",
        details: msg,
      }).catch(() => {});
      throw new Error(msg);
    }
  });

export const convertEmailToLeadFn = createServerFn({ method: "POST" })
  .validator((data: { threadId: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireEmailAdmin("leads:write");
    const { convertEmailThreadToLead } = await import("../server/email/email-repository");
    return await convertEmailThreadToLead(data.threadId, session.userId);
  });

export const createCandidateFromEmailFn = createServerFn({ method: "POST" })
  .validator((data: { threadId: string; jobId: string; jobTitle: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireEmailAdmin("recruitment:manage");
    const { createCandidateFromEmailThread } = await import("../server/email/email-repository");
    return await createCandidateFromEmailThread(
      data.threadId,
      data.jobId,
      data.jobTitle,
      session.userId,
    );
  });

export const getEmailSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireEmailAdmin("email:settings");
  const { getEmailServerConfig } = await import("../server/email/config");
  const cfg = getEmailServerConfig();
  if (isDevLocalMode()) {
    return {
      provider: cfg.provider,
      imapHost: cfg.imapHost,
      imapPort: cfg.imapPort,
      smtpHost: cfg.smtpHost,
      smtpPort: cfg.smtpPort,
      notificationEmail: cfg.notificationEmail,
      syncEnabled: cfg.syncEnabled,
      syncIntervalSeconds: cfg.syncIntervalSeconds,
      mailboxes: [
        {
          key: "info" as const,
          address: cfg.mailboxes.info.address,
          configured: cfg.mailboxes.info.configured,
        },
        {
          key: "career" as const,
          address: cfg.mailboxes.career.address,
          configured: cfg.mailboxes.career.configured,
        },
      ],
      accounts: [],
      prefs: {
        notifyWebsiteContact: true,
        notifyWebsiteCareer: true,
        notifyThreadAssigned: true,
        notifyImapBusiness: true,
        notifyImapCareer: true,
      },
      history: [],
    };
  }
  const { getEmailAccounts, getEmailNotificationPrefs, listSyncHistory } =
    await import("../server/email/email-repository");

  const [accounts, prefs, history] = await Promise.all([
    getEmailAccounts(),
    getEmailNotificationPrefs(),
    listSyncHistory(),
  ]);

  return {
    provider: cfg.provider,
    imapHost: cfg.imapHost,
    imapPort: cfg.imapPort,
    smtpHost: cfg.smtpHost,
    smtpPort: cfg.smtpPort,
    notificationEmail: cfg.notificationEmail,
    syncEnabled: cfg.syncEnabled,
    syncIntervalSeconds: cfg.syncIntervalSeconds,
    mailboxes: [
      {
        key: "info" as const,
        address: cfg.mailboxes.info.address,
        configured: cfg.mailboxes.info.configured,
      },
      {
        key: "career" as const,
        address: cfg.mailboxes.career.address,
        configured: cfg.mailboxes.career.configured,
      },
    ],
    accounts,
    prefs,
    history,
  };
});

export const saveEmailNotificationPrefsFn = createServerFn({ method: "POST" })
  .validator((data: Partial<EmailNotificationPrefs>) => data)
  .handler(async ({ data }) => {
    await requireEmailAdmin("email:settings");
    if (isDevLocalMode()) {
      return {
        notifyWebsiteContact: data.notifyWebsiteContact ?? true,
        notifyWebsiteCareer: data.notifyWebsiteCareer ?? true,
        notifyThreadAssigned: data.notifyThreadAssigned ?? true,
        notifyImapBusiness: data.notifyImapBusiness ?? true,
        notifyImapCareer: data.notifyImapCareer ?? true,
      };
    }
    const { saveEmailNotificationPrefs } = await import("../server/email/email-repository");
    return await saveEmailNotificationPrefs(data);
  });

export const testMailboxConnectionFn = createServerFn({ method: "POST" })
  .validator((data: { mailboxKey: MailboxKey }) => data)
  .handler(async ({ data }) => {
    await requireEmailAdmin("email:settings");
    if (isDevLocalMode()) {
      return {
        mailbox: `${data.mailboxKey}@unitydatabasegroup.com`,
        imap: {
          ok: false,
          error: "Configure PostgreSQL and Namecheap credentials in .env to test IMAP.",
        },
        smtp: {
          ok: false,
          error: "Configure PostgreSQL and Namecheap credentials in .env to test SMTP.",
        },
      };
    }
    const { getEmailServerConfig } = await import("../server/email/config");
    const { testImapConnection } = await import("../server/email/imap-client");
    const { testSmtpConnection } = await import("../server/email/smtp-client");
    const { updateAccountStatus } = await import("../server/email/email-repository");

    const mb = getEmailServerConfig().mailboxes[data.mailboxKey];
    const [imap, smtp] = await Promise.all([testImapConnection(mb), testSmtpConnection(mb)]);
    await updateAccountStatus(mb.id, {
      status: imap.ok ? "Connected" : "Error",
      lastSyncError: imap.ok ? "" : (imap.error ?? "IMAP check failed"),
      smtpStatus: smtp.ok ? "Connected" : "Error",
    });
    return { mailbox: mb.address, imap, smtp };
  });

export const triggerEmailSyncFn = createServerFn({ method: "POST" }).handler(async () => {
  await requireEmailAdmin("email:write");
  if (isDevLocalMode()) {
    return {
      locked: false,
      results: [] as Awaited<
        ReturnType<typeof import("../server/email/sync-service").syncAllMailboxes>
      >["results"],
    };
  }
  const { syncAllMailboxes } = await import("../server/email/sync-service");
  return await syncAllMailboxes();
});
