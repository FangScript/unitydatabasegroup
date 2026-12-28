import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { hasPermission } from "@/lib/rbac";
import {
  resolveAuthorizedMailbox,
  sanitizeEmailHtml,
  sanitizeHeaderValue,
  validateEmailAttachment,
} from "@/server/email/email-security";
import { readEmailAttachmentFile } from "@/server/email/attachment-service";
import {
  fetchNewImapMessages,
  testImapConnection,
  type ImapClientFactory,
} from "@/server/email/imap-client";
import { sendSmtpEmail, type SmtpTransportFactory } from "@/server/email/smtp-client";
import { getEmailServerConfig } from "@/server/email/config";

describe("Business Email Security & Authorization", () => {
  it("strips XSS scripts, event handlers, javascript URLs, and remote images from HTML emails", () => {
    const dirty =
      '<p onclick="alert(1)">Hello</p><script>alert("xss")</script><img src="https://tracker.evil/pixel.png" /><a href="javascript:alert(2)">Bad</a><a href="https://unitydatabasegroup.com">Good</a>';
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("tracker.evil");
    expect(clean).toContain('rel="noopener noreferrer nofollow"');
    expect(clean).toContain("https://unitydatabasegroup.com");
  });

  it("blocks dangerous attachment types, invalid PDF signatures, and oversized files", () => {
    expect(() =>
      validateEmailAttachment("payload.html", "text/html", Buffer.from("<script>1</script>")),
    ).toThrow();
    expect(() =>
      validateEmailAttachment("icon.svg", "image/svg+xml", Buffer.from("<svg></svg>")),
    ).toThrow();
    expect(() =>
      validateEmailAttachment("fake.pdf", "application/pdf", Buffer.from("NOT_A_PDF")),
    ).toThrow(/Invalid PDF/);
    expect(() =>
      validateEmailAttachment("huge.pdf", "application/pdf", Buffer.alloc(16 * 1024 * 1024)),
    ).toThrow(/15 MB/);

    const validPdf = validateEmailAttachment(
      "resume.pdf",
      "application/pdf",
      Buffer.from("%PDF-1.4\n..."),
    );
    expect(validPdf.safeFilename).toBe("resume.pdf");
  });

  it("blocks path traversal on private attachment reads", async () => {
    await expect(readEmailAttachmentFile("../.env")).rejects.toThrow(/Invalid attachment key/);
    await expect(readEmailAttachmentFile("..\\secret.txt")).rejects.toThrow();
  });

  it("prevents SMTP header injection and arbitrary From-address spoofing", () => {
    expect(() => sanitizeHeaderValue("Hello\r\nBcc: evil@attacker.com")).toThrow(
      /newline characters/,
    );
    expect(() => resolveAuthorizedMailbox("spoofed@evil.com")).toThrow(/Unauthorized sender/);
    expect(resolveAuthorizedMailbox("info@unitydatabasegroup.com").key).toBe("info");
    expect(resolveAuthorizedMailbox("career@unitydatabasegroup.com").key).toBe("career");
  });

  it("enforces role-based permissions for email inbox, sending, and settings", () => {
    expect(hasPermission("Super Admin", "email:settings")).toBe(true);
    expect(hasPermission("Administrator", "email:send")).toBe(true);
    expect(hasPermission("Lead Manager", "email:read")).toBe(true);
    expect(hasPermission("Lead Manager", "email:send")).toBe(true);
    expect(hasPermission("Lead Manager", "email:settings")).toBe(false);
    expect(hasPermission("Content Editor", "email:read")).toBe(false);
    expect(hasPermission("Viewer", "email:read")).toBe(false);
  });
});

describe("Mock IMAP Synchronization & Reconnect Behavior", () => {
  const sampleRaw = Buffer.from(
    [
      "From: Alice Client <alice@example.com>",
      "To: info@unitydatabasegroup.com",
      "Subject: Database Performance Audit Request",
      "Message-ID: <msg-101@example.com>",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "We need help tuning our PostgreSQL cluster.",
    ].join("\r\n"),
  );

  it("handles authentication failure cleanly", async () => {
    const failingFactory: ImapClientFactory = () => ({
      async connect() {
        throw new Error("Invalid authentication credentials");
      },
      async getMailboxLock() {
        return { release() {} };
      },
      mailbox: {},
      async search() {
        return [];
      },
      async *fetch() {},
      async logout() {},
    });

    const mb = { ...getEmailServerConfig().mailboxes.info, password: "bad", configured: true };
    const res = await testImapConnection(mb, failingFactory);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("authentication");
  });

  it("reconnects after transient network failure and resets checkpoint when UIDVALIDITY changes", async () => {
    let attempts = 0;
    const reconnectFactory: ImapClientFactory = () => ({
      async connect() {
        attempts++;
        if (attempts === 1) throw new Error("ECONNRESET");
      },
      async getMailboxLock() {
        return { release() {} };
      },
      mailbox: { uidValidity: 202, exists: 2 },
      async search() {
        return [1, 2];
      },
      async *fetch(range) {
        const uids = Array.isArray(range) ? range : [1, 2];
        for (const uid of uids) {
          yield { uid, source: sampleRaw, flags: new Set<string>() };
        }
      },
      async logout() {},
    });

    const mb = { ...getEmailServerConfig().mailboxes.info, password: "ok", configured: true };
    const res = await fetchNewImapMessages(
      {
        mailbox: mb,
        lastUidValidity: "100",
        lastProcessedUid: 50, // Old UIDVALIDITY had higher UID; change to 202 must reset to 0
      },
      reconnectFactory,
    );
    expect(attempts).toBe(2);
    expect(res.uidValidity).toBe("202");
    expect(res.messages).toHaveLength(2);
    expect(res.highestUid).toBe(2);
  });
});

describe("Mock SMTP Sending, Reply Threading & Database Integration", () => {
  const prevInfoPw = process.env["INFO_EMAIL_PASSWORD"];
  const prevCareerPw = process.env["CAREER_EMAIL_PASSWORD"];

  beforeAll(() => {
    process.env["INFO_EMAIL_PASSWORD"] = "mock-info-pass";
    process.env["CAREER_EMAIL_PASSWORD"] = "mock-career-pass";
  });

  afterAll(() => {
    if (prevInfoPw === undefined) delete process.env["INFO_EMAIL_PASSWORD"];
    else process.env["INFO_EMAIL_PASSWORD"] = prevInfoPw;
    if (prevCareerPw === undefined) delete process.env["CAREER_EMAIL_PASSWORD"];
    else process.env["CAREER_EMAIL_PASSWORD"] = prevCareerPw;
  });

  it("sends replies with Message-ID, In-Reply-To, References, and validated attachments", async () => {
    const sentPayloads: Record<string, unknown>[] = [];
    const mockTransport: SmtpTransportFactory = () => ({
      async verify() {
        return true as const;
      },
      async sendMail(mail) {
        sentPayloads.push(mail as Record<string, unknown>);
        return { messageId: String((mail as Record<string, unknown>)["messageId"] ?? "") } as never;
      },
    });

    const res = await sendSmtpEmail(
      {
        adminUserId: "admin-1",
        fromAddress: "info@unitydatabasegroup.com",
        to: ["client@example.com"],
        subject: "Re: Database Audit",
        html: "<p>Happy to help!</p>",
        inReplyTo: "<orig-1@example.com>",
        references: ["<orig-1@example.com>"],
        attachments: [
          {
            filename: "proposal.pdf",
            mimeType: "application/pdf",
            content: Buffer.from("%PDF-1.4\nproposal"),
          },
        ],
      },
      mockTransport,
    );

    expect(res.internetMessageId).toContain("@unitydatabasegroup.com>");
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.["inReplyTo"]).toBe("<orig-1@example.com>");
    await expect(
      sendSmtpEmail(
        {
          adminUserId: "admin-1",
          fromAddress: "info@unitydatabasegroup.com",
          to: ["not-an-email"],
          subject: "Invalid",
          html: "<p>Hi</p>",
        },
        mockTransport,
      ),
    ).rejects.toThrow(/Invalid recipient/);
  });

  const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

  it.skipIf(!HAS_TEST_DB)(
    "persists synced IMAP threads, prevents duplicates, converts to Lead, and creates Candidate in PostgreSQL",
    async () => {
      if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
        process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
      }
      const { getDb } = await import("@/db/client.server");
      const {
        adminUsers,
        candidates,
        emailSyncState,
        emailThreads,
        hiringCases,
        hiringEvents,
        hiringMail,
        jobApplications,
        jobPostings,
      } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const { syncSingleMailbox } = await import("@/server/email/sync-service");
      const {
        convertEmailThreadToLead,
        createCandidateFromEmailThread,
        listEmailThreads,
        persistIncomingEmail,
      } = await import("@/server/email/email-repository");

      const uid = Math.floor(100_000 + Math.random() * 800_000);
      const rawCareer = Buffer.from(
        [
          `From: Bob Candidate <bob-${uid}@example.com>`,
          "To: career@unitydatabasegroup.com",
          `Subject: Application for Senior DBA ${uid}`,
          `Message-ID: <cand-${uid}@example.com>`,
          "Content-Type: text/plain; charset=utf-8",
          "",
          "10 years PostgreSQL and SQL Server DBA experience.",
        ].join("\r\n"),
      );

      const mockImap: ImapClientFactory = () => ({
        async connect() {},
        async getMailboxLock() {
          return { release() {} };
        },
        mailbox: { uidValidity: 999, exists: 1 },
        async search() {
          return [uid];
        },
        async *fetch() {
          yield { uid, source: rawCareer, flags: new Set<string>() };
        },
        async logout() {},
      });

      const db = getDb();
      await db.delete(emailSyncState).where(eq(emailSyncState.accountId, "mailbox-career"));
      const firstSync = await syncSingleMailbox("career", { imapFactory: mockImap, db });
      expect(firstSync.inserted).toBe(1);

      const secondSync = await syncSingleMailbox("career", { imapFactory: mockImap, db });
      expect(secondSync.fetched).toBe(0);
      expect(secondSync.inserted).toBe(0);

      const dupInsert = await persistIncomingEmail(
        {
          accountId: "mailbox-career",
          mailboxKey: "career",
          folder: "INBOX",
          uidValidity: "999",
          providerUid: uid,
          internetMessageId: `<cand-${uid}@example.com>`,
          inReplyTo: "",
          references: [],
          senderName: "Bob Candidate",
          senderEmail: `bob-${uid}@example.com`,
          recipients: ["career@unitydatabasegroup.com"],
          cc: [],
          subject: `Application for Senior DBA ${uid}`,
          textBody: "Duplicate check",
          sanitizedHtmlBody: "",
          snippet: "Duplicate check",
          receivedAt: new Date(),
          isRead: false,
          attachments: [],
        },
        db,
      );
      expect(dupInsert.inserted).toBe(false);

      const listed = await listEmailThreads({ folder: "careers", query: String(uid) }, db);
      expect(listed.items.length).toBeGreaterThanOrEqual(1);
      const threadId = listed.items[0]!.id;

      const actorId = `synth-email-actor-${uid}`;
      await db.insert(adminUsers).values({
        id: actorId,
        name: `Synth Email Actor ${uid}`,
        email: `synth-email-actor-${uid}@example.com`,
        role: "Super Admin",
        status: "Active",
      });

      const leadRes = await convertEmailThreadToLead(threadId, actorId, db);
      expect(leadRes.created).toBe(true);

      const pubJobId = `synth-job-pub-${uid}`;
      const draftJobId = `synth-job-draft-${uid}`;
      const [publishedJob] = await db
        .insert(jobPostings)
        .values({
          id: pubJobId,
          title: `Senior PostgreSQL DBA ${uid}`,
          subtitle: "Full-time synthetic test vacancy",
          category: "Engineering",
          status: "Published",
          content: "Isolated integration test vacancy.",
          image: "",
          displayDate: "Dec 2026",
          roleType: "Full-time",
          location: "Remote",
        })
        .returning({ id: jobPostings.id, title: jobPostings.title });
      const [draftJob] = await db
        .insert(jobPostings)
        .values({
          id: draftJobId,
          title: `Unpublished Draft Vacancy ${uid}`,
          subtitle: "Draft synthetic test vacancy",
          category: "Engineering",
          status: "Draft",
          content: "Isolated unpublished test vacancy.",
          image: "",
          displayDate: "Dec 2026",
          roleType: "Full-time",
          location: "Remote",
        })
        .returning({ id: jobPostings.id, title: jobPostings.title });
      expect(publishedJob?.id).toBe(pubJobId);
      expect(draftJob?.id).toBe(draftJobId);

      const expectRejectionMatching = async (promise: Promise<unknown>, pattern: RegExp) => {
        let caught: unknown;
        try {
          await promise;
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeDefined();
        const messages: string[] = [];
        let cursor: unknown = caught;
        for (let depth = 0; depth < 5 && cursor && typeof cursor === "object"; depth++) {
          const rec = cursor as { message?: unknown; cause?: unknown };
          if (typeof rec.message === "string") {
            messages.push(rec.message);
          }
          cursor = rec.cause;
        }
        expect(
          messages.some((msg) => pattern.test(msg)),
          `Expected error or cause matching ${pattern}, got: ${messages.join(" | ")}`,
        ).toBe(true);
      };

      try {
        // Invalid/nonexistent vacancy must be rejected by unity_intake() trigger
        await expectRejectionMatching(
          createCandidateFromEmailThread(
            threadId,
            `missing-job-${uid}`,
            "Missing Vacancy",
            actorId,
            db,
          ),
          /Select a published job/,
        );

        // Unpublished (Draft) vacancy must be rejected by unity_intake() trigger
        await expectRejectionMatching(
          createCandidateFromEmailThread(threadId, draftJob!.id, draftJob!.title, actorId, db),
          /Select a published job/,
        );

        // Published persisted vacancy must succeed
        const candRes = await createCandidateFromEmailThread(
          threadId,
          publishedJob!.id,
          publishedJob!.title,
          actorId,
          db,
        );
        expect(candRes.created).toBe(true);
      } finally {
        // Clean up synthetic test records safely in FK order (never disabling triggers)
        const apps = await db
          .select({ id: jobApplications.id })
          .from(jobApplications)
          .where(eq(jobApplications.jobId, pubJobId));
        for (const a of apps) {
          await db.delete(hiringEvents).where(eq(hiringEvents.application, a.id));
          await db.delete(hiringMail).where(eq(hiringMail.application, a.id));
          await db.delete(hiringCases).where(eq(hiringCases.application, a.id));
          await db.delete(jobApplications).where(eq(jobApplications.id, a.id));
        }
        await db.delete(candidates).where(eq(candidates.email, `bob-${uid}@example.com`));
        await db.delete(jobPostings).where(eq(jobPostings.id, pubJobId));
        await db.delete(jobPostings).where(eq(jobPostings.id, draftJobId));
        await db.delete(emailThreads).where(eq(emailThreads.id, threadId));
        await db.delete(adminUsers).where(eq(adminUsers.id, actorId));
      }
    },
    20_000,
  );

  it.skipIf(!HAS_TEST_DB)(
    "handles concurrent ensureDefaultEmailAccounts and getEmailAccounts without 23505 unique constraint errors",
    async () => {
      if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
        process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
      }
      const { getDb } = await import("@/db/client.server");
      const { emailAccounts, emailMessages, emailSyncState, emailThreads } =
        await import("@/db/schema");
      const { eq, inArray, or, sql } = await import("drizzle-orm");
      const { ensureDefaultEmailAccounts, getEmailAccounts } =
        await import("@/server/email/email-repository");

      const db = getDb();
      const cfg = getEmailServerConfig();
      const defaultIds = [cfg.mailboxes.info.id, cfg.mailboxes.career.id];
      const defaultAddresses = [cfg.mailboxes.info.address, cfg.mailboxes.career.address];

      const matchingAccounts = await db
        .select({ id: emailAccounts.id })
        .from(emailAccounts)
        .where(
          or(
            inArray(emailAccounts.id, defaultIds),
            inArray(emailAccounts.emailAddress, defaultAddresses),
          ),
        );
      const matchingIds = matchingAccounts.map((a) => a.id);

      const threadRows =
        matchingIds.length > 0
          ? await db
              .select({ count: sql<number>`count(*)::int` })
              .from(emailThreads)
              .where(inArray(emailThreads.accountId, matchingIds))
          : [{ count: 0 }];
      const threadRow = threadRows[0];
      if (!threadRow) {
        throw new Error("Expected thread count row from database query");
      }
      const threadCount = threadRow.count;

      const msgRows =
        matchingIds.length > 0
          ? await db
              .select({ count: sql<number>`count(*)::int` })
              .from(emailMessages)
              .where(inArray(emailMessages.accountId, matchingIds))
          : [{ count: 0 }];
      const msgRow = msgRows[0];
      if (!msgRow) {
        throw new Error("Expected message count row from database query");
      }
      const msgCount = msgRow.count;

      if (threadCount === 0 && msgCount === 0) {
        const savedSyncStates =
          matchingIds.length > 0
            ? await db
                .select()
                .from(emailSyncState)
                .where(inArray(emailSyncState.accountId, matchingIds))
            : [];

        try {
          if (matchingIds.length > 0) {
            await db.delete(emailAccounts).where(inArray(emailAccounts.id, matchingIds));
          }

          const [, , , accounts] = await Promise.all([
            ensureDefaultEmailAccounts(db),
            ensureDefaultEmailAccounts(db),
            ensureDefaultEmailAccounts(db),
            getEmailAccounts(db),
          ]);

          expect(accounts.some((a) => a.id === cfg.mailboxes.info.id)).toBe(true);
          expect(accounts.some((a) => a.id === cfg.mailboxes.career.id)).toBe(true);

          // Also verify no 23505 when an existing row holds the same email_address under another id
          const legacyId = "legacy-mailbox-info-conflict-test";
          await db.delete(emailAccounts).where(eq(emailAccounts.id, cfg.mailboxes.info.id));
          await db.insert(emailAccounts).values({
            id: legacyId,
            emailAddress: cfg.mailboxes.info.address,
            displayName: "Legacy Info Mailbox",
            provider: cfg.provider,
            accountType: "business",
            status: "Configured",
          });

          const [, , legacyAccounts] = await Promise.all([
            ensureDefaultEmailAccounts(db),
            ensureDefaultEmailAccounts(db),
            getEmailAccounts(db),
          ]);
          expect(legacyAccounts.some((a) => a.emailAddress === cfg.mailboxes.info.address)).toBe(
            true,
          );
          expect(legacyAccounts.some((a) => a.id === cfg.mailboxes.career.id)).toBe(true);
        } finally {
          await db
            .delete(emailAccounts)
            .where(eq(emailAccounts.id, "legacy-mailbox-info-conflict-test"));
          await ensureDefaultEmailAccounts(db);
          for (const row of savedSyncStates) {
            await db.insert(emailSyncState).values(row).onConflictDoNothing();
          }
        }
      } else {
        const [, , , accounts] = await Promise.all([
          ensureDefaultEmailAccounts(db),
          ensureDefaultEmailAccounts(db),
          ensureDefaultEmailAccounts(db),
          getEmailAccounts(db),
        ]);
        expect(accounts.some((a) => a.emailAddress === cfg.mailboxes.info.address)).toBe(true);
        expect(accounts.some((a) => a.emailAddress === cfg.mailboxes.career.address)).toBe(true);
      }
    },
  );
});

describe("Production Environment Validation & App URL Resolution", () => {
  it("resolves APP_URL, SITE_URL, and PUBLIC_APP_URL and validates production secrets", async () => {
    const { getPublicAppUrl, validateServerEnv } = await import("@/lib/env.server");
    const prevNodeEnv = process.env["NODE_ENV"];
    const prevAppUrl = process.env["APP_URL"];
    const prevSiteUrl = process.env["SITE_URL"];
    const prevDbUrl = process.env["DATABASE_URL"];
    const prevSecret = process.env["UNITY_SESSION_SECRET"];
    const prevImapPort = process.env["EMAIL_IMAP_PORT"];

    try {
      process.env["APP_URL"] = "https://unitydatabasegroup.com/";
      expect(getPublicAppUrl()).toBe("https://unitydatabasegroup.com");
      delete process.env["APP_URL"];
      process.env["SITE_URL"] = "https://www.unitydatabasegroup.com/";
      expect(getPublicAppUrl()).toBe("https://www.unitydatabasegroup.com");

      process.env["NODE_ENV"] = "production";
      process.env["DATABASE_URL"] = "postgresql://unity_app:pass@postgres:5432/unity_database";
      process.env["UNITY_SESSION_SECRET"] = "REPLACE_WITH_STRONG_RANDOM_SECRET";
      expect(() => validateServerEnv()).toThrow(/UNITY_SESSION_SECRET/);

      process.env["UNITY_SESSION_SECRET"] = "a-very-strong-production-secret-32chars";
      process.env["EMAIL_IMAP_PORT"] = "993";
      expect(validateServerEnv().ok).toBe(true);

      process.env["EMAIL_IMAP_PORT"] = "99999";
      expect(() => validateServerEnv()).toThrow(/EMAIL_IMAP_PORT/);
    } finally {
      if (prevNodeEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = prevNodeEnv;
      if (prevAppUrl === undefined) delete process.env["APP_URL"];
      else process.env["APP_URL"] = prevAppUrl;
      if (prevSiteUrl === undefined) delete process.env["SITE_URL"];
      else process.env["SITE_URL"] = prevSiteUrl;
      if (prevDbUrl === undefined) delete process.env["DATABASE_URL"];
      else process.env["DATABASE_URL"] = prevDbUrl;
      if (prevSecret === undefined) delete process.env["UNITY_SESSION_SECRET"];
      else process.env["UNITY_SESSION_SECRET"] = prevSecret;
      if (prevImapPort === undefined) delete process.env["EMAIL_IMAP_PORT"];
      else process.env["EMAIL_IMAP_PORT"] = prevImapPort;
    }
  });
});
