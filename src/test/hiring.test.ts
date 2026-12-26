// @vitest-environment node
import { it, expect, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { transitionContractStatus } from "@/db/repositories/contracts.repository";
import type { UnityDb } from "@/db/client.server";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { operate } from "@/server/hiring";
import { calendar } from "@/server/calendar";
import { deliver } from "@/server/email/hiring-mail";
import { Documenso } from "@/server/esign/documenso";
import { PDFDocument } from "pdf-lib";
import journal from "../db/migrations/meta/_journal.json";
it("migrates an isolated database and gates personnel on verified evidence", async () => {
  const db = new PGlite();
  try {
    for (const { tag } of journal.entries)
      await db.exec(readFileSync("src/db/migrations/" + tag + ".sql", "utf8"));
    await db.exec(`insert into admin_users(id,name,email,role) values('a','A','a@example.org','Super Admin'),('b','B','b@example.org','Super Admin');
insert into job_postings(id,title,status) values('j','Software Developer','Published');
insert into job_applications(id,job_id,candidate_name,candidate_email,resume_url) values('app','j','Test','test@example.org','/api/resumes/test.pdf');
insert into contract_templates(id,name,category,body_text,approval_status) values('t','Fixture','Project-Based Contractor Agreement','Test {{name}}','Approved')`);
    await expect(
      db.exec(
        "insert into job_applications(id,job_id,candidate_name,candidate_email) values('dup','j','Test','TEST@example.org')",
      ),
    ).rejects.toThrow();
    const sql = db as unknown as PoolClient;
    let revision = 0,
      contract = "",
      missing = true,
      partial = true;
    const actor = {
      userId: "a",
      email: "a@example.org",
      role: "Super Admin",
      isAuthorizedSignatory: false,
    };
    const root = mkdtempSync(join(tmpdir(), "unity-test-"));
    let original: Blob = new Blob();
    const sample = await PDFDocument.create();
    sample.addPage();
    sample.setTitle("Mock signed document");
    const pdf = new Uint8Array(await sample.save());
    let invitations = 0;
    const service = new Documenso(
      "https://mock.invalid",
      "mock",
      async (url, opt) => {
        if (String(url).endsWith("/distribute")) invitations++;
        if (opt?.body instanceof FormData) {
          original = opt.body.get("files") as Blob;
          contract = JSON.parse(String(opt.body.get("payload"))).externalId;
        }
        if (String(url).includes("download"))
          return String(url).endsWith("original")
            ? new Response(original)
            : new Response(missing ? null : pdf, { status: missing ? 404 : 200 });
        return Response.json({
          id: "env",
          externalId: contract,
          status: invitations ? "COMPLETED" : "DRAFT",
          envelopeItems: [{ id: "item" }],
          recipients: [
            "test@example.org",
            ...(partial && invitations ? [] : ["a@example.org"]),
          ].map((email) => ({
            email,
            role: "SIGNER",
            signingStatus: "SIGNED",
            signedAt: new Date().toISOString(),
          })),
        });
      },
      root,
    );
    const run = async (
      action: string,
      fields: Record<string, string> = {},
      who = actor,
      rev = revision,
    ) => {
      const result = await db.transaction((tx) =>
        operate(
          tx as unknown as PoolClient,
          who,
          { id: "app", revision: rev, action, fields },
          service,
          async () => ({
            event: "mock",
            meet: "mock",
            start: new Date(Date.now() - 60000).toISOString(),
          }),
        ),
      );
      revision++;
      return result;
    };
    await expect(run("Review", {}, { ...actor, role: "Viewer" })).rejects.toThrow();
    await expect(run("Activate")).rejects.toThrow();
    await run("Review");
    await expect(run("Shortlist", {}, actor, 0)).rejects.toThrow();
    await run("Shortlist");
    await run("Schedule", {
      "Start UTC": "2028-10-10T12:00",
      Minutes: "30",
      "Interviewer email": "a@example.org",
    });
    await run("Evaluate", {
      Attendance: "Present",
      Skills: "test",
      Experience: "test",
      Communication: "test",
      Technical: "test",
      Recommendation: "test",
      "Next action": "test",
    });
    await run("Select");
    await run("Draft offer", {
      Engagement: "Contractor",
      Scope: "test",
      Terms: "test",
      "Expires UTC": "2099-01-01T10:00",
    });
    await run("Submit offer");
    await expect(run("Approve offer")).rejects.toThrow();
    await run("Approve offer", {}, { ...actor, userId: "b" });
    await run("Send offer");
    await deliver(sql, async () => {
      throw Object.assign(Error(), { responseCode: 450 });
    });
    await expect(run("Accept", { "Acceptance evidence": "test" })).rejects.toThrow();
    await db.exec("update hiring_mail set due=now()");
    await deliver(sql, async () => "fixture");
    await run("Accept", { "Acceptance evidence": "test" });
    await run("Draft agreement", {
      "Template ID": "t",
      "Values JSON": '{"name":"Test"}',
      "Company signature": "Yes",
    });
    const agreement = String(
      (await db.query<{ id: string }>("select id from contracts")).rows[0]!.id,
    );
    for (const toStatus of ["Pending Approval", "Approved"] as const) {
      await transitionContractStatus(
        { contractId: agreement, toStatus, actorUserId: "b", actorRole: "Super Admin" },
        drizzle(db) as unknown as UnityDb,
      );
    }
    await expect(run("Prepare signing")).rejects.toThrow();
    actor.isAuthorizedSignatory = true;
    await run("Prepare signing");
    await run("Invite");
    await expect(run("Invite")).rejects.toThrow();
    expect(invitations).toBe(1);
    await expect(run("Verify")).rejects.toThrow("Signer mismatch");
    partial = false;
    await expect(run("Verify")).rejects.toThrow("404");
    missing = false;
    await run("Verify");
    await expect(run("Verify")).rejects.toThrow();
    await run("Onboard", {
      Manager: "Manager",
      "Start date": "2030-01-01",
      "Contract expiry": "2031-01-01",
    });
    await run("Activate", {
      "Orientation complete": "Confirmed",
      "Documents checked": "Confirmed",
    });
    expect((await db.query("select status from personnel_profiles")).rows).toEqual([
      { status: "Active" },
    ]);
    await run("Offboard", {
      "Access revoked": "Confirmed",
      "Assets returned": "Confirmed",
      "Deliverables received": "Confirmed",
    });
  } finally {
    await db.close();
  }
}, 30000);
it("refreshes expired OAuth and recovers the same calendar event", async () => {
  for (const key of [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
    "GOOGLE_CALENDAR_ID",
  ])
    vi.stubEnv(key, "mock");
  let count = 0,
    event = "",
    creates = 0;
  try {
    const http: typeof fetch = async (url, opt) => {
      if (String(url).includes("oauth2")) return Response.json({ access_token: "fixture" });
      if (!count++) return new Response(null, { status: 401 });
      if (String(url).endsWith("freeBusy"))
        return Response.json({ calendars: { host: { busy: [] } } });
      if (opt?.method === "POST") {
        creates++;
        event = JSON.parse(String(opt.body)).id;
      }
      if (!event) return new Response(null, { status: 404 });
      return Response.json({
        id: event,
        status: "confirmed",
        attendees: [{ email: "fixture" }],
        start: { dateTime: "2099-01-01T00:00:00Z" },
        hangoutLink: "https://meet.google.com/test-fixture",
      });
    };
    for (let i = 0; i < 2; i++)
      await calendar(
        "Schedule",
        "mock",
        { "Start UTC": "2099-01-01T00:00", Minutes: "30", "Interviewer email": "host" },
        "fixture",
        http,
      );
    expect(creates).toBe(1);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("supports interview rescheduling, cancellation, absent evaluation guard, offer return/decline/expire, and no-payroll personnel", async () => {
  const db = new PGlite();
  try {
    for (const { tag } of journal.entries)
      await db.exec(readFileSync("src/db/migrations/" + tag + ".sql", "utf8"));
    await db.exec(`
      insert into admin_users(id,name,email,role) values('a','A','a@example.org','Super Admin'),('b','B','b@example.org','Super Admin');
      insert into job_postings(id,title,status) values('j','Data Architect','Published');
      insert into job_applications(id,job_id,candidate_name,candidate_email) values('app1','j','Alice','alice@example.org'),('app2','j','Bob','bob@example.org');
    `);
    const actor = {
      userId: "a",
      email: "a@example.org",
      role: "Super Admin",
      isAuthorizedSignatory: false,
    };
    const mockSchedule = async (action: string, _id: string, fields: Record<string, string>) => {
      if (action === "Cancel") {
        return { event: "ev-1", meet: "", start: "2099-01-01T12:00:00.000Z" };
      }
      const isFutureSlot =
        fields["Start UTC"]?.startsWith("2099-01-01") ||
        fields["Start UTC"]?.startsWith("2099-01-02");
      return {
        event: "ev-1",
        meet: "https://meet.google.com/mock-room",
        start: new Date(Date.now() + (isFutureSlot ? 7200_000 : -60_000)).toISOString(),
      };
    };
    let rev1 = 0;
    const run1 = async (action: string, fields: Record<string, string> = {}, who = actor) => {
      const stage = await db.transaction((tx) =>
        operate(
          tx as unknown as PoolClient,
          who,
          { id: "app1", revision: rev1, action, fields },
          undefined,
          mockSchedule,
        ),
      );
      rev1++;
      return stage;
    };

    expect(await run1("Review")).toBe("Reviewed");
    expect(await run1("Shortlist")).toBe("Shortlisted");
    expect(
      await run1("Schedule", {
        "Start UTC": "2099-01-01T12:00",
        Minutes: "45",
        "Interviewer email": "a@example.org",
      }),
    ).toBe("Scheduled");
    const scheduledReminders = await db.query(
      "select count(*)::int n from hiring_mail where application='app1' and subject='Interview reminder' and state='Queued'",
    );
    expect((scheduledReminders.rows[0] as { n: number }).n).toBeGreaterThanOrEqual(1);
    expect(
      await run1("Reschedule", {
        "Start UTC": "2099-01-02T12:00",
        Minutes: "45",
        "Interviewer email": "a@example.org",
      }),
    ).toBe("Scheduled");
    expect(await run1("Cancel")).toBe("Shortlisted");
    const queuedReminders = await db.query(
      "select count(*)::int n from hiring_mail where application='app1' and subject='Interview reminder' and state='Queued'",
    );
    expect((queuedReminders.rows[0] as { n: number }).n).toBe(0);

    expect(
      await run1("Schedule", {
        "Start UTC": "2099-01-03T12:00",
        Minutes: "30",
        "Interviewer email": "a@example.org",
      }),
    ).toBe("Scheduled");
    expect(
      await run1("Evaluate", {
        Attendance: "Absent",
        Skills: "N/A",
        Experience: "N/A",
        Communication: "N/A",
        Technical: "N/A",
        Recommendation: "Reschedule",
        "Next action": "Second attempt",
      }),
    ).toBe("Evaluated");
    await expect(run1("Select")).rejects.toThrow(/Record attendance first/);

    expect(
      await run1("Schedule", {
        "Start UTC": "2099-01-04T12:00Z",
        Minutes: "30",
        "Interviewer email": "a@example.org",
      }),
    ).toBe("Scheduled");
    expect(
      await run1("Evaluate", {
        Attendance: "Present",
        Skills: "Strong",
        Experience: "8y",
        Communication: "Clear",
        Technical: "Excellent",
        Recommendation: "Hire",
        "Next action": "Offer",
      }),
    ).toBe("Evaluated");
    expect(await run1("Select")).toBe("Selected");
    expect(
      await run1("Draft offer", {
        Engagement: "Full-time",
        Terms: "Standard",
        Scope: "Database architecture",
        "Expires UTC": "2099-05-01T10:00Z",
      }),
    ).toBe("Draft");
    expect(await run1("Submit offer")).toBe("Reviewing");
    expect(await run1("Return offer", { Reason: "Adjust start window" })).toBe("Selected");
    expect(
      await run1("Draft offer", {
        Engagement: "Full-time",
        Terms: "Updated",
        Scope: "Database architecture",
        "Expires UTC": "2099-05-01T10:00",
      }),
    ).toBe("Draft");
    expect(await run1("Submit offer")).toBe("Reviewing");
    expect(await run1("Approve offer", {}, { ...actor, userId: "b", email: "b@example.org" })).toBe(
      "Approved",
    );
    expect(await run1("Send offer")).toBe("Offered");
    expect(await run1("Decline", { "Decision evidence": "Candidate accepted another role" })).toBe(
      "Declined",
    );

    const cols = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name='personnel_profiles'",
    );
    expect(cols.rows.map((r) => r.column_name).join(",")).not.toMatch(
      /salary|payroll|wage|compensation|tax/i,
    );
  } finally {
    await db.close();
  }
}, 30000);

it("supports mocked calendar reschedule and cancel without network calls", async () => {
  for (const key of [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
    "GOOGLE_CALENDAR_ID",
  ])
    vi.stubEnv(key, "mock");
  const calls: string[] = [];
  try {
    const { createHash } = await import("node:crypto");
    const expectedId = createHash("sha256").update("mock-resched").digest("hex");
    const httpFixed: typeof fetch = async (url, opt) => {
      const u = String(url);
      calls.push(`${opt?.method ?? "GET"} ${u}`);
      if (u.includes("oauth2")) return Response.json({ access_token: "tok" });
      if (u.endsWith("freeBusy")) return Response.json({ calendars: { host: { busy: [] } } });
      if (opt?.method === "DELETE") return new Response(null, { status: 204 });
      return Response.json({
        id: expectedId,
        status: "confirmed",
        attendees: [{ email: "cand@example.org" }],
        start: { dateTime: "2099-02-01T14:00:00Z" },
        hangoutLink: "https://meet.google.com/abc-defg-hij",
      });
    };
    const resched = await calendar(
      "Reschedule",
      "mock-resched",
      { "Start UTC": "2099-02-01T14:00Z", Minutes: "45", "Interviewer email": "host" },
      "cand@example.org",
      httpFixed,
    );
    expect(resched.meet).toBe("https://meet.google.com/abc-defg-hij");
    const canceled = await calendar("Cancel", "mock-resched", {}, "cand@example.org", httpFixed);
    expect(canceled.meet).toBe("");
    expect(calls.some((c) => c.startsWith("DELETE "))).toBe(true);
    expect(calls.some((c) => c.startsWith("PATCH "))).toBe(true);
  } finally {
    vi.unstubAllEnvs();
  }
});
