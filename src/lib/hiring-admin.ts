import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission } from "./rbac";
import type { Command } from "./hiring";
async function authorize() {
  if (!process.env["DATABASE_URL"]) throw Error("Recruitment requires PostgreSQL");
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(getCookie("unity_admin_session"));
  if (!session || !hasPermission(session.role, "recruitment:manage"))
    throw Error("Recruitment access denied");
  return session;
}
export const changeHiring = createServerFn({ method: "POST" })
  .validator((v: Command) =>
    z
      .object({
        id: z.string(),
        revision: z.number().int(),
        action: z.string(),
        fields: z.record(z.string().max(80), z.string().max(8000)),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const user = await authorize();
    const { operate } = await import("../server/hiring");
    const { getPgPool } = await import("../db/client.server");
    const db = await getPgPool().connect();
    try {
      await db.query("BEGIN");
      const result = await operate(db, user, data);
      await db.query("COMMIT");
      return result;
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    } finally {
      db.release();
    }
  });
export type Case = {
  id: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  status: string;
  cv: string;
  note: string;
  revision: number | null;
  owner: string;
  contract: string;
  agreement: string;
  details: Record<string, unknown>;
  person: Record<string, unknown> | null;
  history: unknown[];
  mail: unknown[];
  threads: unknown[];
};
export const readHiring = createServerFn({ method: "GET" }).handler(async () => {
  await authorize();
  const { getPgPool } = await import("../db/client.server");
  const { getEsignAdapter } = await import("../server/esign/adapter");
  const db = getPgPool();
  const rows =
    await db.query<Case>(`select a.id,a.candidate_name name,a.candidate_email email,a.phone_or_role phone,a.job_title title,a.status,a.resume_url cv,a.cover_note note,h.revision,u.email as owner,h.contract,c.status agreement,h.details,to_jsonb(p) person,
array(select json_build_object('date',at,'actor',actor,'action',action,'details',details) from hiring_events where application=a.id order by at desc) history,
array(select json_build_object('subject',subject,'state',state,'due',due) from hiring_mail where application=a.id) mail,
array(select subject from email_threads where linked_application_id=a.id) threads
from job_applications a left join hiring_cases h on h.application=a.id left join personnel_profiles p on p.application=a.id left join admin_users u on h.recruiter=u.id left join contracts c on c.id=h.contract order by a.created_at desc`);
  return {
    data: JSON.stringify(rows.rows),
    templates: (
      await db.query<{ id: string; name: string; keys: string[] }>(
        "select id,name,placeholders_json as keys from contract_templates where approval_status='Approved' order by name",
      )
    ).rows,
    jobs: Number(
      (await db.query("select count(*) n from job_postings where status='Published'")).rows[0].n,
    ),
    calendar: [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "GOOGLE_REFRESH_TOKEN",
      "GOOGLE_CALENDAR_ID",
    ].every((k) => !!process.env[k]),
    sign: getEsignAdapter().enabled,
    mail: process.env["HIRING_SMTP_ENABLED"] === "true",
  };
});
