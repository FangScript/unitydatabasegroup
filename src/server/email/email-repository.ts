import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "@/db/client.server";
import {
  adminUsers,
  emailAccounts,
  emailAttachments,
  emailAuditLogs,
  emailMessages,
  emailSyncState,
  emailThreads,
  leads,
  siteSettings,
} from "@/db/schema";
import { upsertRecord } from "@/db/repositories/cms.repository";
import { jobApplications, hiringEvents } from "@/db/schema";
import { getEmailServerConfig, type MailboxKey } from "./config";
import { storeEmailAttachment } from "./attachment-service";
import { findMatchingThreadId, normalizeSubject } from "./threading-service";

export type EmailFolderView =
  "all" | "business" | "careers" | "unread" | "starred" | "sent" | "archived";

export type EmailNotificationPrefs = {
  notifyWebsiteContact: boolean;
  notifyWebsiteCareer: boolean;
  notifyThreadAssigned: boolean;
  notifyImapBusiness: boolean;
  notifyImapCareer: boolean;
};

const DEFAULT_NOTIFICATION_PREFS: EmailNotificationPrefs = {
  notifyWebsiteContact: true,
  notifyWebsiteCareer: true,
  notifyThreadAssigned: true,
  // Disabled by default because Namecheap mailbox forwarding delivers incoming copies to Gmail
  notifyImapBusiness: false,
  notifyImapCareer: false,
};

const EMAIL_PREFS_ID = "email_notification_prefs";

export async function ensureDefaultEmailAccounts(db: UnityDb = getDb()): Promise<void> {
  const cfg = getEmailServerConfig();
  for (const key of ["info", "career"] as MailboxKey[]) {
    const mb = cfg.mailboxes[key];
    await db
      .insert(emailAccounts)
      .values({
        id: mb.id,
        emailAddress: mb.address,
        displayName: mb.displayName,
        provider: cfg.provider,
        accountType: mb.accountType,
        status: mb.configured ? "Configured" : "Credentials Missing",
      })
      .onConflictDoNothing();

    await db
      .update(emailAccounts)
      .set({
        displayName: mb.displayName,
        provider: cfg.provider,
        accountType: mb.accountType,
        updatedAt: new Date(),
      })
      .where(and(eq(emailAccounts.id, mb.id), eq(emailAccounts.emailAddress, mb.address)));
  }
}

export async function getEmailAccounts(db: UnityDb = getDb()) {
  await ensureDefaultEmailAccounts(db);
  return await db.select().from(emailAccounts);
}

export async function updateAccountStatus(
  accountId: string,
  patch: { status?: string; lastSyncAt?: Date; lastSyncError?: string; smtpStatus?: string },
  db: UnityDb = getDb(),
) {
  await db
    .update(emailAccounts)
    .set({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.lastSyncAt !== undefined ? { lastSyncAt: patch.lastSyncAt } : {}),
      ...(patch.lastSyncError !== undefined ? { lastSyncError: patch.lastSyncError } : {}),
      ...(patch.smtpStatus !== undefined ? { smtpStatus: patch.smtpStatus } : {}),
      updatedAt: new Date(),
    })
    .where(eq(emailAccounts.id, accountId));
}

export async function getSyncCheckpoint(accountId: string, folder: string, db: UnityDb = getDb()) {
  const [row] = await db
    .select()
    .from(emailSyncState)
    .where(and(eq(emailSyncState.accountId, accountId), eq(emailSyncState.folder, folder)))
    .limit(1);
  return row ?? null;
}

export async function saveSyncCheckpoint(
  params: {
    accountId: string;
    folder: string;
    uidValidity: string;
    lastProcessedUid: number;
    errorStatus?: string;
    markSuccess?: boolean;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  await db
    .insert(emailSyncState)
    .values({
      accountId: params.accountId,
      folder: params.folder,
      uidValidity: params.uidValidity,
      lastProcessedUid: params.lastProcessedUid,
      lastSuccessAt: params.markSuccess ? now : null,
      errorStatus: params.errorStatus ?? "",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [emailSyncState.accountId, emailSyncState.folder],
      set: {
        uidValidity: params.uidValidity,
        lastProcessedUid: params.lastProcessedUid,
        ...(params.markSuccess ? { lastSuccessAt: now } : {}),
        errorStatus: params.errorStatus ?? "",
        updatedAt: now,
      },
    });
}

export async function listSyncHistory(db: UnityDb = getDb()) {
  return await db.select().from(emailSyncState).orderBy(desc(emailSyncState.updatedAt));
}

export async function persistIncomingEmail(
  params: {
    accountId: string;
    mailboxKey: MailboxKey;
    folder: string;
    uidValidity: string;
    providerUid: number;
    internetMessageId: string;
    inReplyTo: string;
    references: string[];
    senderName: string;
    senderEmail: string;
    recipients: string[];
    cc: string[];
    subject: string;
    textBody: string;
    sanitizedHtmlBody: string;
    snippet: string;
    receivedAt: Date;
    isRead: boolean;
    attachments: { filename: string; mimeType: string; content: Buffer }[];
  },
  db: UnityDb = getDb(),
): Promise<{ inserted: boolean; threadId: string; messageId: string }> {
  const [existing] = await db
    .select({ id: emailMessages.id, threadId: emailMessages.threadId })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.accountId, params.accountId),
        eq(emailMessages.folder, params.folder),
        eq(emailMessages.uidValidity, params.uidValidity),
        eq(emailMessages.providerUid, params.providerUid),
      ),
    )
    .limit(1);

  if (existing) {
    return { inserted: false, threadId: existing.threadId, messageId: existing.id };
  }

  let threadId = await findMatchingThreadId(db, {
    accountId: params.accountId,
    inReplyTo: params.inReplyTo,
    references: params.references,
    subject: params.subject,
  });

  const defaultCategory = params.mailboxKey === "career" ? "Career Email" : "Business Inquiry";

  if (!threadId) {
    const [createdThread] = await db
      .insert(emailThreads)
      .values({
        accountId: params.accountId,
        mailboxKey: params.mailboxKey,
        subject: params.subject || "(No Subject)",
        normalizedSubject: normalizeSubject(params.subject || ""),
        latestMessageAt: params.receivedAt,
        status: "Open",
        priority: "Normal",
        category: defaultCategory,
        unreadCount: params.isRead ? 0 : 1,
      })
      .returning({ id: emailThreads.id });
    threadId = createdThread!.id;
  } else {
    await db
      .update(emailThreads)
      .set({
        latestMessageAt: params.receivedAt,
        unreadCount: params.isRead ? undefined : sql`${emailThreads.unreadCount} + 1`,
        archived: false,
        updatedAt: new Date(),
      })
      .where(eq(emailThreads.id, threadId));
  }

  const [msg] = await db
    .insert(emailMessages)
    .values({
      threadId,
      accountId: params.accountId,
      folder: params.folder,
      uidValidity: params.uidValidity,
      providerUid: params.providerUid,
      internetMessageId: params.internetMessageId,
      inReplyTo: params.inReplyTo,
      referencesJson: params.references,
      senderName: params.senderName,
      senderEmail: params.senderEmail,
      recipientsJson: params.recipients,
      ccJson: params.cc,
      subject: params.subject || "(No Subject)",
      textBody: params.textBody,
      sanitizedHtmlBody: params.sanitizedHtmlBody,
      snippet: params.snippet,
      receivedAt: params.receivedAt,
      direction: "incoming",
      isRead: params.isRead,
      deliveryStatus: "received",
    })
    .returning({ id: emailMessages.id });

  for (const att of params.attachments) {
    try {
      const stored = await storeEmailAttachment(att);
      await db.insert(emailAttachments).values({
        messageId: msg!.id,
        originalFilename: stored.originalFilename,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
      });
    } catch {
      // Skip unsafe/oversized incoming attachments rather than failing mailbox sync
    }
  }

  return { inserted: true, threadId, messageId: msg!.id };
}

export async function persistOutgoingEmail(
  params: {
    accountId: string;
    mailboxKey: MailboxKey;
    threadId?: string;
    internetMessageId: string;
    inReplyTo?: string;
    references?: string[];
    senderName: string;
    senderEmail: string;
    recipients: string[];
    cc: string[];
    subject: string;
    textBody: string;
    sanitizedHtmlBody: string;
    attachments: { filename: string; mimeType: string; content: Buffer }[];
    deliveryStatus: "sent" | "failed";
  },
  db: UnityDb = getDb(),
): Promise<{ threadId: string; messageId: string }> {
  const now = new Date();
  let threadId = params.threadId;

  if (!threadId) {
    const [created] = await db
      .insert(emailThreads)
      .values({
        accountId: params.accountId,
        mailboxKey: params.mailboxKey,
        subject: params.subject || "(No Subject)",
        normalizedSubject: normalizeSubject(params.subject || ""),
        latestMessageAt: now,
        status: "Open",
        priority: "Normal",
        category: params.mailboxKey === "career" ? "Career Email" : "Business Inquiry",
        unreadCount: 0,
      })
      .returning({ id: emailThreads.id });
    threadId = created!.id;
  } else {
    const [existingThread] = await db
      .select({ id: emailThreads.id, accountId: emailThreads.accountId })
      .from(emailThreads)
      .where(eq(emailThreads.id, threadId))
      .limit(1);
    if (!existingThread) {
      throw new Error("Reply target thread not found.");
    }
    if (existingThread.accountId !== params.accountId) {
      throw new Error("Cannot reply across separate mailboxes (info@ vs career@).");
    }
    await db
      .update(emailThreads)
      .set({ latestMessageAt: now, updatedAt: now })
      .where(eq(emailThreads.id, threadId));
  }

  const snippet = (params.textBody || params.sanitizedHtmlBody.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

  const [msg] = await db
    .insert(emailMessages)
    .values({
      threadId,
      accountId: params.accountId,
      folder: "Sent",
      uidValidity: "outbound",
      providerUid: Math.floor(Date.now() % 2_000_000_000),
      internetMessageId: params.internetMessageId,
      inReplyTo: params.inReplyTo ?? "",
      referencesJson: params.references ?? [],
      senderName: params.senderName,
      senderEmail: params.senderEmail,
      recipientsJson: params.recipients,
      ccJson: params.cc,
      subject: params.subject || "(No Subject)",
      textBody: params.textBody,
      sanitizedHtmlBody: params.sanitizedHtmlBody,
      snippet,
      sentAt: now,
      direction: "outgoing",
      isRead: true,
      deliveryStatus: params.deliveryStatus,
    })
    .returning({ id: emailMessages.id });

  for (const att of params.attachments) {
    const stored = await storeEmailAttachment(att);
    await db.insert(emailAttachments).values({
      messageId: msg!.id,
      originalFilename: stored.originalFilename,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
    });
  }

  return { threadId, messageId: msg!.id };
}

export async function listEmailThreads(
  params: {
    folder?: EmailFolderView;
    query?: string;
    page?: number;
    pageSize?: number;
  } = {},
  db: UnityDb = getDb(),
) {
  await ensureDefaultEmailAccounts(db);
  const folder = params.folder ?? "all";
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (folder === "archived") {
    conditions.push(eq(emailThreads.archived, true));
  } else {
    conditions.push(eq(emailThreads.archived, false));
  }
  if (folder === "business") conditions.push(eq(emailThreads.mailboxKey, "info"));
  if (folder === "careers") conditions.push(eq(emailThreads.mailboxKey, "career"));
  if (folder === "unread") conditions.push(sql`${emailThreads.unreadCount} > 0`);
  if (folder === "starred") conditions.push(eq(emailThreads.starred, true));
  if (folder === "sent") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM email_messages m WHERE m.thread_id = ${emailThreads.id} AND m.direction = 'outgoing')`,
    );
  }

  const q = params.query?.trim();
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(emailThreads.subject, pattern),
        sql`EXISTS (
          SELECT 1 FROM email_messages m
          WHERE m.thread_id = ${emailThreads.id}
            AND (m.sender_email ILIKE ${pattern} OR m.sender_name ILIKE ${pattern} OR m.text_body ILIKE ${pattern})
        )`,
      )!,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await db
    .select()
    .from(emailThreads)
    .where(whereClause)
    .orderBy(desc(emailThreads.latestMessageAt))
    .limit(pageSize)
    .offset(offset);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(emailThreads)
    .where(whereClause);

  // Fetch latest message summary for each thread
  const enriched = await Promise.all(
    rows.map(async (t) => {
      const [latest] = await db
        .select({
          senderName: emailMessages.senderName,
          senderEmail: emailMessages.senderEmail,
          snippet: emailMessages.snippet,
          direction: emailMessages.direction,
        })
        .from(emailMessages)
        .where(eq(emailMessages.threadId, t.id))
        .orderBy(desc(emailMessages.createdAt))
        .limit(1);
      return {
        ...t,
        latestSenderName: latest?.senderName ?? "",
        latestSenderEmail: latest?.senderEmail ?? "",
        snippet: latest?.snippet ?? "",
        latestDirection: latest?.direction ?? "incoming",
      };
    }),
  );

  return {
    items: enriched,
    total: countRow?.count ?? 0,
    page,
    pageSize,
  };
}

export async function getEmailThreadDetail(threadId: string, db: UnityDb = getDb()) {
  const [thread] = await db
    .select()
    .from(emailThreads)
    .where(eq(emailThreads.id, threadId))
    .limit(1);
  if (!thread) return null;

  // Mark thread read in PostgreSQL only (does not alter provider IMAP flags unless explicitly requested)
  if (thread.unreadCount > 0) {
    await db
      .update(emailMessages)
      .set({ isRead: true })
      .where(and(eq(emailMessages.threadId, threadId), eq(emailMessages.isRead, false)));
    await db
      .update(emailThreads)
      .set({ unreadCount: 0, updatedAt: new Date() })
      .where(eq(emailThreads.id, threadId));
    thread.unreadCount = 0;
  }

  const messages = await db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.threadId, threadId))
    .orderBy(emailMessages.createdAt);

  const msgIds = messages.map((m) => m.id);
  const attachments =
    msgIds.length > 0
      ? await db.select().from(emailAttachments).where(inArray(emailAttachments.messageId, msgIds))
      : [];

  return {
    thread,
    messages: messages.map((m) => ({
      ...m,
      attachments: attachments.filter((a) => a.messageId === m.id),
    })),
  };
}

export async function updateEmailThreadMeta(
  threadId: string,
  patch: {
    starred?: boolean;
    archived?: boolean;
    assignedAdminId?: string | null;
    status?: string;
    priority?: string;
    category?: string;
    internalNotes?: string;
    linkedLeadId?: string | null;
    linkedJobId?: string;
    linkedApplicationId?: string;
  },
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(emailThreads)
    .set({
      ...(patch.starred !== undefined ? { starred: patch.starred } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      ...(patch.assignedAdminId !== undefined ? { assignedAdminId: patch.assignedAdminId } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.internalNotes !== undefined ? { internalNotes: patch.internalNotes } : {}),
      ...(patch.linkedLeadId !== undefined ? { linkedLeadId: patch.linkedLeadId } : {}),
      ...(patch.linkedJobId !== undefined ? { linkedJobId: patch.linkedJobId } : {}),
      ...(patch.linkedApplicationId !== undefined
        ? { linkedApplicationId: patch.linkedApplicationId }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(emailThreads.id, threadId))
    .returning();
  return updated ?? null;
}

export async function getAttachmentById(attachmentId: string, db: UnityDb = getDb()) {
  const [row] = await db
    .select()
    .from(emailAttachments)
    .where(eq(emailAttachments.id, attachmentId))
    .limit(1);
  return row ?? null;
}

export async function convertEmailThreadToLead(
  threadId: string,
  adminUserId: string,
  db: UnityDb = getDb(),
) {
  const detail = await getEmailThreadDetail(threadId, db);
  if (!detail) throw new Error("Email thread not found.");
  if (detail.thread.linkedLeadId) {
    return { created: false, leadId: detail.thread.linkedLeadId };
  }

  const firstIncoming = detail.messages.find((m) => m.direction === "incoming");
  const senderEmail = firstIncoming?.senderEmail?.trim().toLowerCase() ?? "";
  if (!senderEmail)
    throw new Error("Cannot convert thread without an incoming sender email address.");

  // Deduplicate strictly by exact email address (never display name alone)
  const [existingLead] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(sql`lower(trim(${leads.email})) = ${senderEmail}`)
    .limit(1);

  let leadId = existingLead?.id;
  let created = false;

  if (!leadId) {
    leadId = `lead-email-${Date.now()}`;
    await upsertRecord(
      "leads",
      {
        id: leadId,
        title: firstIncoming?.senderName || senderEmail,
        subtitle: senderEmail.split("@")[1] ?? "",
        category: detail.thread.category || "Business Inquiry",
        status: "New",
        content: `${detail.thread.subject}\n\n${firstIncoming?.textBody ?? firstIncoming?.snippet ?? ""}`,
        date: new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        image: "",
        email: senderEmail,
        role: "",
        source:
          detail.thread.mailboxKey === "career"
            ? "Career Email (career@)"
            : "Business Email (info@)",
      },
      adminUserId,
      db,
    );
    created = true;
  }

  await updateEmailThreadMeta(threadId, { linkedLeadId: leadId }, db);
  await recordEmailAudit(
    {
      adminUserId,
      action: "email.convert_to_lead",
      messageRef: threadId,
      result: "success",
      details: `Linked lead ${leadId}`,
    },
    db,
  );
  return { created, leadId };
}

export async function createCandidateFromEmailThread(
  threadId: string,
  jobId: string,
  jobTitle: string,
  adminUserId: string,
  db: UnityDb = getDb(),
) {
  const detail = await getEmailThreadDetail(threadId, db);
  if (!detail) throw new Error("Email thread not found.");
  if (detail.thread.linkedApplicationId) {
    return { created: false, applicationId: detail.thread.linkedApplicationId };
  }

  if (detail.thread.mailboxKey !== "career") {
    throw new Error("Only career@ email threads can be converted to recruitment candidates.");
  }
  const incomingMessages = detail.messages.filter((m) => m.direction === "incoming");
  const incoming = incomingMessages[0];
  const sender = incoming?.senderEmail.trim().toLowerCase();
  if (!incoming || !sender || !jobId.trim())
    throw Error("Select an incoming career message and vacancy");
  const attachment = incomingMessages
    .flatMap((m) => m.attachments ?? [])
    .find((a) => /\.(docx?|pdf)$/i.test(a.originalFilename));
  return db.transaction(async (tx) => {
    const [thread] = await tx
      .select()
      .from(emailThreads)
      .where(eq(emailThreads.id, threadId))
      .for("update");
    if (!thread) throw Error("Thread unavailable");
    if (thread.linkedApplicationId)
      return { created: false, applicationId: thread.linkedApplicationId };
    const existing = await tx
      .select({ id: jobApplications.id })
      .from(jobApplications)
      .where(
        and(
          eq(jobApplications.jobId, jobId),
          sql`lower(trim(${jobApplications.candidateEmail}))=${sender}`,
        ),
      );
    if (existing.length > 1) throw Error("Ambiguous candidate. Reconcile applications first.");
    const appId = existing[0]?.id ?? crypto.randomUUID();
    if (!existing.length)
      await tx.insert(jobApplications).values({
        id: appId,
        jobId,
        jobTitle,
        candidateName: incoming.senderName || sender,
        candidateEmail: sender,
        status: "Under Review",
        resumeFilename: attachment?.originalFilename || "",
        resumeUrl: attachment ? "/api/email-attachments/" + attachment.id : "",
        coverNote: incoming.textBody || incoming.snippet || thread.subject,
      });
    await tx
      .update(emailThreads)
      .set({ linkedJobId: jobId, linkedApplicationId: appId })
      .where(eq(emailThreads.id, threadId));
    await tx.insert(hiringEvents).values({
      application: appId,
      actor: adminUserId,
      action: "Link email",
      details: { threadId },
    });
    await tx.insert(emailAuditLogs).values({
      adminUserId: adminUserId || null,
      action: "email.link_candidate",
      messageRef: threadId,
      result: "success",
      details: appId,
    });
    return { created: !existing.length, applicationId: appId };
  });
}

export async function recordEmailAudit(
  params: {
    adminUserId?: string;
    action: string;
    messageRef?: string;
    result: "success" | "failed";
    details?: string;
  },
  db: UnityDb = getDb(),
) {
  await db.insert(emailAuditLogs).values({
    adminUserId: params.adminUserId?.trim() || null,
    action: params.action,
    messageRef: params.messageRef ?? "",
    result: params.result,
    details: params.details ?? "",
  });
}

export async function getEmailNotificationPrefs(
  db: UnityDb = getDb(),
): Promise<EmailNotificationPrefs> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, EMAIL_PREFS_ID))
    .limit(1);
  if (row?.navItems && typeof row.navItems === "object" && !Array.isArray(row.navItems)) {
    return { ...DEFAULT_NOTIFICATION_PREFS, ...(row.navItems as Partial<EmailNotificationPrefs>) };
  }
  return DEFAULT_NOTIFICATION_PREFS;
}

export async function saveEmailNotificationPrefs(
  prefs: Partial<EmailNotificationPrefs>,
  db: UnityDb = getDb(),
): Promise<EmailNotificationPrefs> {
  const current = await getEmailNotificationPrefs(db);
  const next = { ...current, ...prefs };
  const now = new Date();
  await db
    .insert(siteSettings)
    .values({
      id: EMAIL_PREFS_ID,
      navItems: next as unknown as { label: string; to: string }[],
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteSettings.id,
      set: {
        navItems: next as unknown as { label: string; to: string }[],
        updatedAt: now,
      },
    });
  return next;
}

export async function listActiveAdmins(db: UnityDb = getDb()) {
  return await db
    .select({
      id: adminUsers.id,
      name: adminUsers.name,
      email: adminUsers.email,
      role: adminUsers.role,
    })
    .from(adminUsers);
}
