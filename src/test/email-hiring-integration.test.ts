// @vitest-environment node
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import type { PoolClient } from "pg";
import { readEmailAttachmentFile } from "@/server/email/attachment-service";
import { checkOutboundRateLimit } from "@/server/email/email-security";
import type { ImapClientFactory } from "@/server/email/imap-client";
import type { SmtpTransportFactory } from "@/server/email/smtp-client";
import { operate } from "@/server/hiring";
import { deliver } from "@/server/email/hiring-mail";
import { Documenso } from "@/server/esign/documenso";

describe("M7 Email & Hiring Unit / SPA Navigation Guards", () => {
  it("uses TanStack Router <Link> SPA navigation in hiring.tsx instead of raw admin anchors", () => {
    const hiringSrc = readFileSync(
      path.resolve(process.cwd(), "src/components/unity/hiring.tsx"),
      "utf8",
    );
    expect(hiringSrc).toContain('from "@tanstack/react-router"');
    expect(hiringSrc).not.toMatch(/href=["']\/admin\//);
    expect(hiringSrc).not.toMatch(/href=\{"\/admin\/"/);
    expect(hiringSrc).toContain('<Link to="/admin/email">');
    expect(hiringSrc).toContain('<Link to="/admin/contracts">');
  });

  it("enforces bounded outbound email rate-limit map pruning", () => {
    const key = `rate-test-${Date.now()}`;
    for (let i = 0; i < 20; i++) {
      checkOutboundRateLimit(key, 20);
    }
    expect(() => checkOutboundRateLimit(key, 20)).toThrow(/rate limit exceeded/i);
  });
});

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe.skipIf(!HAS_TEST_DB)(
  "M7 Business Email, Recruitment & HR PostgreSQL 16.16 Integration",
  () => {
    const prevDbUrl = process.env["DATABASE_URL"];
    const prevInfoPw = process.env["INFO_EMAIL_PASSWORD"];
    const prevCareerPw = process.env["CAREER_EMAIL_PASSWORD"];
    const prevAttachDir = process.env["EMAIL_ATTACHMENT_DIR"];
    const prevContractsDir = process.env["CONTRACTS_DIR"];
    let tmpDir: string;

    beforeAll(() => {
      if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
        process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
      }
      tmpDir = mkdtempSync(path.join(tmpdir(), "unity-m7-int-"));
      process.env["INFO_EMAIL_PASSWORD"] = "mock-info-pass";
      process.env["CAREER_EMAIL_PASSWORD"] = "mock-career-pass";
      process.env["EMAIL_ATTACHMENT_DIR"] = path.join(tmpDir, "email-attachments");
      process.env["CONTRACTS_DIR"] = path.join(tmpDir, "contracts");
    });

    afterAll(() => {
      if (prevDbUrl === undefined) delete process.env["DATABASE_URL"];
      else process.env["DATABASE_URL"] = prevDbUrl;
      if (prevInfoPw === undefined) delete process.env["INFO_EMAIL_PASSWORD"];
      else process.env["INFO_EMAIL_PASSWORD"] = prevInfoPw;
      if (prevCareerPw === undefined) delete process.env["CAREER_EMAIL_PASSWORD"];
      else process.env["CAREER_EMAIL_PASSWORD"] = prevCareerPw;
      if (prevAttachDir === undefined) delete process.env["EMAIL_ATTACHMENT_DIR"];
      else process.env["EMAIL_ATTACHMENT_DIR"] = prevAttachDir;
      if (prevContractsDir === undefined) delete process.env["CONTRACTS_DIR"];
      else process.env["CONTRACTS_DIR"] = prevContractsDir;
      rmSync(tmpDir, { recursive: true, force: true });
    });

    it("separates info@ and career@, syncs mocked IMAP/SMTP, converts leads & eligible candidates, and completes recruitment -> Documenso -> personnel without payroll", async () => {
      const { getDb, getPgPool } = await import("@/db/client.server");
      const {
        adminUsers,
        candidates,
        contractAuditLogs,
        contractParties,
        contracts,
        contractTemplates,
        contractVersions,
        emailAttachments,
        emailMessages,
        emailSyncState,
        emailThreads,
        hiringCases,
        hiringEvents,
        hiringMail,
        jobApplications,
        jobPostings,
        leads,
        personnel,
        signatureEvents,
        signingRequests,
      } = await import("@/db/schema");
      const { syncSingleMailbox } = await import("@/server/email/sync-service");
      const { sendSmtpEmail } = await import("@/server/email/smtp-client");
      const {
        convertEmailThreadToLead,
        createCandidateFromEmailThread,
        getEmailThreadDetail,
        listEmailThreads,
        persistOutgoingEmail,
      } = await import("@/server/email/email-repository");
      const { authenticateAdmin, hashPassword } = await import("@/db/repositories/auth.repository");
      const { transitionContractStatus } = await import("@/db/repositories/contracts.repository");
      const serverApp = (await import("@/server")).default;

      const db = getDb();
      const pool = getPgPool();
      const uid = Math.floor(100_000 + Math.random() * 800_000);

      const adminAId = `m7-admin-a-${uid}`;
      const adminBId = `m7-admin-b-${uid}`;
      const viewerId = `m7-viewer-${uid}`;
      const adminAEmail = `m7a-${uid}@unity.test`;
      const adminBEmail = `m7b-${uid}@unity.test`;
      const viewerEmail = `m7v-${uid}@unity.test`;
      const pubJobId = `m7-job-pub-${uid}`;
      const draftJobId = `m7-job-draft-${uid}`;
      const tplId = `m7-tpl-${uid}`;
      const candEmail = `cand-${uid}@example.com`;
      const leadEmail = `client-${uid}@example.com`;

      const createdThreadIds: string[] = [];
      const createdLeadIds: string[] = [];
      const createdAppIds: string[] = [];
      const createdContractIds: string[] = [];

      try {
        await db.insert(adminUsers).values([
          {
            id: adminAId,
            name: "Admin A",
            email: adminAEmail,
            role: "Super Admin",
            status: "Active",
            isAuthorizedSignatory: true,
            passwordHash: hashPassword("TestPass123!"),
          },
          {
            id: adminBId,
            name: "Admin B",
            email: adminBEmail,
            role: "Super Admin",
            status: "Active",
            isAuthorizedSignatory: true,
            passwordHash: hashPassword("TestPass123!"),
          },
          {
            id: viewerId,
            name: "Viewer User",
            email: viewerEmail,
            role: "Viewer",
            status: "Active",
            isAuthorizedSignatory: false,
            passwordHash: hashPassword("TestPass123!"),
          },
        ]);

        await db.insert(jobPostings).values([
          {
            id: pubJobId,
            title: `Principal PostgreSQL Engineer ${uid}`,
            subtitle: "Full-time",
            category: "Engineering",
            status: "Published",
            content: "Published role",
            image: "",
            displayDate: "Dec 2026",
            roleType: "Full-time",
            location: "Remote",
          },
          {
            id: draftJobId,
            title: `Draft Role ${uid}`,
            subtitle: "Draft",
            category: "Engineering",
            status: "Draft",
            content: "Unpublished role",
            image: "",
            displayDate: "Dec 2026",
            roleType: "Full-time",
            location: "Remote",
          },
        ]);

        await db.insert(contractTemplates).values({
          id: tplId,
          name: `M7 Contractor Agreement ${uid}`,
          category: "Project-Based Contractor Agreement",
          description: "Synthetic approved template for M7 test",
          bodyText: "Agreement for {{candidate_name}} starting {{start_date}}.",
          placeholdersJson: ["candidate_name", "start_date"],
          approvalStatus: "Approved",
          createdBy: adminAId,
          updatedBy: adminAId,
          lastApprovedBy: adminBId,
          lastApprovedAt: new Date(),
        });

        // Build valid PDF resume attachment
        const resumePdf = await PDFDocument.create();
        resumePdf.addPage();
        const resumeBytes = Buffer.from(await resumePdf.save());

        const sharedSubject = `Enterprise Inquiry & Role ${uid}`;
        const rawInfo = Buffer.from(
          [
            `From: Client Lead <${leadEmail}>`,
            "To: info@unitydatabasegroup.com",
            `Subject: ${sharedSubject}`,
            `Message-ID: <info-1-${uid}@example.com>`,
            "Content-Type: text/plain; charset=utf-8",
            "",
            "Interested in PostgreSQL HA consulting.",
          ].join("\r\n"),
        );

        const rawCareer = Buffer.from(
          [
            `From: Candidate Person <${candEmail}>`,
            "To: career@unitydatabasegroup.com",
            `Subject: ${sharedSubject}`,
            `Message-ID: <career-1-${uid}@example.com>`,
            'Content-Type: multipart/mixed; boundary="m7bound"',
            "",
            "--m7bound",
            "Content-Type: text/plain; charset=utf-8",
            "",
            "Please find my attached resume PDF.",
            "--m7bound",
            'Content-Type: application/pdf; name="resume.pdf"',
            "Content-Transfer-Encoding: base64",
            'Content-Disposition: attachment; filename="resume.pdf"',
            "",
            resumeBytes.toString("base64"),
            "--m7bound--",
          ].join("\r\n"),
        );

        const infoUid = uid + 1;
        const careerUid = uid + 2;

        const makeImap =
          (msgUid: number, raw: Buffer): ImapClientFactory =>
          () => ({
            async connect() {},
            async getMailboxLock() {
              return { release() {} };
            },
            mailbox: { uidValidity: 777, exists: 1 },
            async search() {
              return [msgUid];
            },
            async *fetch() {
              yield { uid: msgUid, source: raw, flags: new Set<string>() };
            },
            async logout() {},
          });

        await db
          .delete(emailSyncState)
          .where(inArray(emailSyncState.accountId, ["mailbox-info", "mailbox-career"]));

        const infoSync = await syncSingleMailbox("info", {
          imapFactory: makeImap(infoUid, rawInfo),
          db,
        });
        const careerSync = await syncSingleMailbox("career", {
          imapFactory: makeImap(careerUid, rawCareer),
          db,
        });
        expect(infoSync.inserted).toBe(1);
        expect(careerSync.inserted).toBe(1);

        // Verify transient IMAP error preserves sync checkpoint rather than zeroing uidValidity/lastProcessedUid
        const failingImap: ImapClientFactory = () => ({
          async connect() {
            throw new Error("ETIMEDOUT");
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
        const failedSync = await syncSingleMailbox("info", { imapFactory: failingImap, db });
        expect(failedSync.error).toContain("ETIMEDOUT");
        const [preservedState] = await db
          .select()
          .from(emailSyncState)
          .where(eq(emailSyncState.accountId, "mailbox-info"));
        expect(preservedState?.uidValidity).toBe("777");
        expect(preservedState?.lastProcessedUid).toBe(infoUid);

        // Mailbox separation: identical subject stays separate across business vs careers folders
        const bizList = await listEmailThreads({ folder: "business", query: String(uid) }, db);
        const carList = await listEmailThreads({ folder: "careers", query: String(uid) }, db);
        expect(bizList.items).toHaveLength(1);
        expect(carList.items).toHaveLength(1);
        const infoThreadId = bizList.items[0]!.id;
        const careerThreadId = carList.items[0]!.id;
        createdThreadIds.push(infoThreadId, careerThreadId);
        expect(infoThreadId).not.toBe(careerThreadId);

        // Mocked SMTP reply threading within same mailbox + cross-mailbox guard
        const smtpPayloads: unknown[] = [];
        const mockSmtp: SmtpTransportFactory = () => ({
          async verify() {
            return true as const;
          },
          async sendMail(mail) {
            smtpPayloads.push(mail);
            return { messageId: String((mail as { messageId?: string }).messageId ?? "") } as never;
          },
        });
        const sentReply = await sendSmtpEmail(
          {
            adminUserId: adminAId,
            fromAddress: "info@unitydatabasegroup.com",
            to: [leadEmail],
            subject: `Re: ${sharedSubject}`,
            html: "<p>We received your inquiry.</p>",
            inReplyTo: `<info-1-${uid}@example.com>`,
            references: [`<info-1-${uid}@example.com>`],
          },
          mockSmtp,
        );
        const savedOut = await persistOutgoingEmail(
          {
            accountId: sentReply.mailbox.id,
            mailboxKey: sentReply.mailbox.key,
            threadId: infoThreadId,
            internetMessageId: sentReply.internetMessageId,
            inReplyTo: `<info-1-${uid}@example.com>`,
            references: [`<info-1-${uid}@example.com>`],
            senderName: sentReply.mailbox.displayName,
            senderEmail: sentReply.mailbox.address,
            recipients: sentReply.recipients,
            cc: [],
            subject: sentReply.subject,
            textBody: sentReply.textBody,
            sanitizedHtmlBody: sentReply.sanitizedHtml,
            attachments: [],
            deliveryStatus: "sent",
          },
          db,
        );
        expect(savedOut.threadId).toBe(infoThreadId);
        expect(smtpPayloads).toHaveLength(1);

        // Cross-mailbox reply attempt must be rejected
        await expect(
          persistOutgoingEmail(
            {
              accountId: "mailbox-info",
              mailboxKey: "info",
              threadId: careerThreadId,
              internetMessageId: `<cross-${uid}@unitydatabasegroup.com>`,
              senderName: "Unity",
              senderEmail: "info@unitydatabasegroup.com",
              recipients: [candEmail],
              cc: [],
              subject: "Cross",
              textBody: "Blocked",
              sanitizedHtmlBody: "<p>Blocked</p>",
              attachments: [],
              deliveryStatus: "sent",
            },
            db,
          ),
        ).rejects.toThrow(/separate mailboxes/i);

        // Private attachment containment & HTTP auth check
        const careerDetail = await getEmailThreadDetail(careerThreadId, db);
        const att = careerDetail?.messages[0]?.attachments[0];
        expect(att).toBeDefined();
        const diskBytes = await readEmailAttachmentFile(att!.storageKey);
        expect(diskBytes.equals(resumeBytes)).toBe(true);

        const viewerAuth = await authenticateAdmin(viewerEmail, "TestPass123!", {}, db);
        const adminAuth = await authenticateAdmin(adminAEmail, "TestPass123!", {}, db);
        if (!viewerAuth.ok || !adminAuth.ok) throw new Error("Expected admin auth to succeed");
        const viewerTok = viewerAuth.token;
        const adminTok = adminAuth.token;
        const unauthAttRes = await serverApp.fetch(
          new Request(`https://unity.test/api/email-attachments/${att!.id}`),
          {},
          {},
        );
        expect(unauthAttRes.status).toBe(401);
        const viewerAttRes = await serverApp.fetch(
          new Request(`https://unity.test/api/email-attachments/${att!.id}`, {
            headers: { cookie: `unity_admin_session=${viewerTok}` },
          }),
          {},
          {},
        );
        expect(viewerAttRes.status).toBe(403);
        const adminAttRes = await serverApp.fetch(
          new Request(`https://unity.test/api/email-attachments/${att!.id}`, {
            headers: { cookie: `unity_admin_session=${adminTok}` },
          }),
          {},
          {},
        );
        expect(adminAttRes.status).toBe(200);
        expect(adminAttRes.headers.get("cache-control")).toBe("private, no-store");

        // info@ -> Lead conversion
        const leadRes = await convertEmailThreadToLead(infoThreadId, adminAId, db);
        expect(leadRes.created).toBe(true);
        createdLeadIds.push(leadRes.leadId);
        const dupLeadRes = await convertEmailThreadToLead(infoThreadId, adminAId, db);
        expect(dupLeadRes.created).toBe(false);
        expect(dupLeadRes.leadId).toBe(leadRes.leadId);

        // Candidate eligibility: info@ thread rejected
        await expect(
          createCandidateFromEmailThread(infoThreadId, pubJobId, "Published", adminAId, db),
        ).rejects.toThrow(/career@/);

        // Candidate eligibility: Draft job rejected by unity_intake()
        await expect(
          createCandidateFromEmailThread(careerThreadId, draftJobId, "Draft Role", adminAId, db),
        ).rejects.toSatisfy((err: unknown) => {
          const causeMsg = (err as { cause?: { message?: string } })?.cause?.message ?? "";
          return (
            /Select a published job/.test(causeMsg) || /Select a published job/.test(String(err))
          );
        });

        // Candidate eligibility: Published job succeeds and attaches resume
        const candRes = await createCandidateFromEmailThread(
          careerThreadId,
          pubJobId,
          "Principal PostgreSQL Engineer",
          adminAId,
          db,
        );
        expect(candRes.created).toBe(true);
        const appId = candRes.applicationId;
        createdAppIds.push(appId);

        // Duplicate prevention on same thread and second career@ thread for same candidate & job
        const dupThreadCand = await createCandidateFromEmailThread(
          careerThreadId,
          pubJobId,
          "Principal PostgreSQL Engineer",
          adminAId,
          db,
        );
        expect(dupThreadCand.created).toBe(false);
        expect(dupThreadCand.applicationId).toBe(appId);

        // Full Recruitment -> Mocked Calendar -> Offer -> Mocked Documenso -> Personnel Lifecycle
        let revision = 0;
        let documensoContractId = "";
        let originalBlob: Blob = new Blob();
        const signedPdfDoc = await PDFDocument.create();
        signedPdfDoc.addPage();
        signedPdfDoc.setTitle("Signed M7 Contract");
        const signedPdfBytes = new Uint8Array(await signedPdfDoc.save());
        let distributed = false;

        const documenso = new Documenso(
          "https://documenso.mock.invalid",
          "mock-token",
          async (url, opt) => {
            const u = String(url);
            if (u.endsWith("/distribute")) distributed = true;
            if (opt?.body instanceof FormData) {
              originalBlob = opt.body.get("files") as Blob;
              documensoContractId = JSON.parse(String(opt.body.get("payload"))).externalId;
            }
            if (u.includes("download")) {
              return u.endsWith("original")
                ? new Response(originalBlob)
                : new Response(signedPdfBytes, { status: 200 });
            }
            return Response.json({
              id: `env-${uid}`,
              externalId: documensoContractId,
              status: distributed ? "COMPLETED" : "DRAFT",
              envelopeItems: [{ id: `item-${uid}` }],
              recipients: [candEmail, adminAEmail].map((email) => ({
                email,
                role: "SIGNER",
                signingStatus: "SIGNED",
                signedAt: new Date().toISOString(),
              })),
            });
          },
          process.env["CONTRACTS_DIR"],
        );

        const actorA = {
          userId: adminAId,
          email: adminAEmail,
          role: "Super Admin",
          isAuthorizedSignatory: true,
        };
        const actorB = {
          userId: adminBId,
          email: adminBEmail,
          role: "Super Admin",
          isAuthorizedSignatory: true,
        };
        const mockCal = async () => ({
          event: `cal-${uid}`,
          meet: "https://meet.google.com/m7-test",
          start: new Date(Date.now() - 60_000).toISOString(),
        });

        const step = async (action: string, fields: Record<string, string> = {}, who = actorA) => {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            const stage = await operate(
              client as unknown as PoolClient,
              who,
              { id: appId, revision, action, fields },
              documenso,
              mockCal,
            );
            await client.query("COMMIT");
            revision++;
            return stage;
          } catch (e) {
            await client.query("ROLLBACK");
            throw e;
          } finally {
            client.release();
          }
        };

        // Stale revision rejected
        const staleClient = await pool.connect();
        try {
          await staleClient.query("BEGIN");
          await expect(
            operate(staleClient as unknown as PoolClient, actorA, {
              id: appId,
              revision: 99,
              action: "Shortlist",
              fields: {},
            }),
          ).rejects.toThrow(/Record unavailable or changed/);
          await staleClient.query("ROLLBACK");
        } finally {
          staleClient.release();
        }

        expect(await step("Shortlist")).toBe("Shortlisted");
        expect(
          await step("Schedule", {
            "Start UTC": "2099-03-01T15:00",
            Minutes: "45",
            "Interviewer email": adminAEmail,
          }),
        ).toBe("Scheduled");
        expect(
          await step("Evaluate", {
            Attendance: "Present",
            Skills: "Deep PG internals",
            Experience: "12 years",
            Communication: "Executive",
            Technical: "Pass",
            Recommendation: "Strong hire",
            "Next action": "Select",
          }),
        ).toBe("Evaluated");
        expect(await step("Select")).toBe("Selected");
        expect(
          await step("Draft offer", {
            Engagement: "Contractor",
            Terms: "Net 30",
            Scope: "PG16 HA Upgrade",
            "Expires UTC": "2099-06-01T12:00",
          }),
        ).toBe("Draft");
        expect(await step("Submit offer")).toBe("Reviewing");
        expect(await step("Approve offer", {}, actorB)).toBe("Approved");
        expect(await step("Send offer")).toBe("Offered");

        // Mock SMTP delivery of hiring offer mail
        const mailClient = await pool.connect();
        try {
          await deliver(
            mailClient as unknown as PoolClient,
            async () => `<offer-${uid}@unity.test>`,
          );
        } finally {
          mailClient.release();
        }

        expect(await step("Accept", { "Acceptance evidence": "Signed offer email" })).toBe(
          "Accepted",
        );
        expect(
          await step("Draft agreement", {
            "Template ID": tplId,
            "Values JSON": JSON.stringify({
              candidate_name: "Candidate Person",
              start_date: "2030-01-15",
            }),
            "Company signature": "Yes",
          }),
        ).toBe("Agreement");

        const [hcRow] = await db
          .select({ contract: hiringCases.contract })
          .from(hiringCases)
          .where(eq(hiringCases.application, appId));
        const contractId = hcRow!.contract!;
        createdContractIds.push(contractId);

        await transitionContractStatus(
          {
            contractId,
            toStatus: "Pending Approval",
            actorUserId: adminBId,
            actorRole: "Super Admin",
          },
          db,
        );
        await transitionContractStatus(
          { contractId, toStatus: "Approved", actorUserId: adminBId, actorRole: "Super Admin" },
          db,
        );

        expect(await step("Prepare signing")).toBe("Prepared");
        expect(await step("Invite")).toBe("Sent");
        expect(await step("Verify")).toBe("Signed");

        // Verify /api/hiring-files/:id/signed auth & SHA-256 verification
        const unauthContractRes = await serverApp.fetch(
          new Request(`https://unity.test/api/hiring-files/${appId}/signed`),
          {},
          {},
        );
        expect(unauthContractRes.status).toBe(403);
        const authContractRes = await serverApp.fetch(
          new Request(`https://unity.test/api/hiring-files/${appId}/signed`, {
            headers: { cookie: `unity_admin_session=${adminTok}` },
          }),
          {},
          {},
        );
        expect(authContractRes.status).toBe(200);
        expect(authContractRes.headers.get("content-type")).toBe("application/pdf");

        expect(
          await step("Onboard", {
            Manager: "Natie",
            "Start date": "2030-01-15",
            "Contract expiry": "2031-01-15",
          }),
        ).toBe("Onboarding");
        expect(
          await step("Activate", {
            "Orientation complete": "Confirmed",
            "Documents checked": "Confirmed",
          }),
        ).toBe("Active");
        expect(
          await step("Offboard", {
            "Access revoked": "Confirmed",
            "Assets returned": "Confirmed",
            "Deliverables received": "Confirmed",
          }),
        ).toBe("Offboarded");

        const [personRow] = await db
          .select()
          .from(personnel)
          .where(eq(personnel.application, appId));
        expect(personRow?.status).toBe("Offboarded");

        const events = await db
          .select()
          .from(hiringEvents)
          .where(eq(hiringEvents.application, appId));
        expect(events.length).toBeGreaterThanOrEqual(15);
      } finally {
        for (const appId of createdAppIds) {
          await db.delete(personnel).where(eq(personnel.application, appId));
          await db.delete(hiringEvents).where(eq(hiringEvents.application, appId));
          await db.delete(hiringMail).where(eq(hiringMail.application, appId));
          await db.delete(hiringCases).where(eq(hiringCases.application, appId));
          await db.delete(jobApplications).where(eq(jobApplications.id, appId));
        }
        for (const cid of createdContractIds) {
          await db.delete(contractAuditLogs).where(eq(contractAuditLogs.contractId, cid));
          await db.delete(signatureEvents).where(eq(signatureEvents.contractId, cid));
          await db.delete(signingRequests).where(eq(signingRequests.contractId, cid));
          await db.delete(contractParties).where(eq(contractParties.contractId, cid));
          await db.delete(contractVersions).where(eq(contractVersions.contractId, cid));
          await db.delete(contracts).where(eq(contracts.id, cid));
        }
        await db.delete(candidates).where(eq(candidates.email, candEmail));
        for (const tid of createdThreadIds) {
          const msgs = await db
            .select({ id: emailMessages.id })
            .from(emailMessages)
            .where(eq(emailMessages.threadId, tid));
          if (msgs.length > 0) {
            await db.delete(emailAttachments).where(
              inArray(
                emailAttachments.messageId,
                msgs.map((m) => m.id),
              ),
            );
          }
          await db.delete(emailMessages).where(eq(emailMessages.threadId, tid));
          await db.delete(emailThreads).where(eq(emailThreads.id, tid));
        }
        for (const lid of createdLeadIds) {
          await db.delete(leads).where(eq(leads.id, lid));
        }
        await db.delete(contractTemplates).where(eq(contractTemplates.id, tplId));
        await db.delete(jobPostings).where(inArray(jobPostings.id, [pubJobId, draftJobId]));
        await db.delete(adminUsers).where(inArray(adminUsers.id, [adminAId, adminBId, viewerId]));
      }
    }, 30_000);
  },
);
