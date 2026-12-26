import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { moves, inputs, type Command } from "@/lib/hiring";
import { hasPermission, canApproveOrSignContracts } from "@/lib/rbac";
import { renderContractTemplate } from "@/lib/contracts";
import {
  computeDocumentSha256 as hash,
  getEsignAdapter,
  generateSigningToken,
} from "./esign/adapter";
import { Documenso } from "./esign/documenso";
import { calendar } from "./calendar";
type Actor = { userId: string; email: string; role: string; isAuthorizedSignatory: boolean };
export async function operate(
  db: Pick<PoolClient, "query">,
  user: Actor,
  cmd: Command,
  sign = getEsignAdapter(),
  schedule = calendar,
) {
  const { id, action: a, fields: f, revision } = cmd;
  if (Object.keys(f).some((k) => !inputs[a]?.includes(k))) throw Error("Unexpected action fields");
  if (!hasPermission(user.role, "recruitment:manage"))
    throw Error("Recruitment permission required");
  const q = async (sql: string, ...args: unknown[]) => (await db.query(sql, args)).rows;
  const one = async (sql: string, ...args: unknown[]) => {
    const row = (await q(sql, ...args))[0];
    if (!row) throw Error("Record unavailable or changed. Refresh and retry.");
    return row;
  };
  const row = await one(
    "select h.*,j.status,j.candidate_email email,j.candidate_name name,j.job_title title from hiring_cases h join job_applications j on j.id=h.application where application=$1 and revision=$2 for update",
    id,
    revision,
  );
  if (![...(moves[row.status] || []), "Note", "Assign"].includes(a))
    throw Error("Invalid hiring transition");
  for (const key of inputs[a] || []) if (!f[key]?.trim()) throw Error("Required: " + key);
  const d = row.details,
    uid = user.userId;
  let stage = row.status,
    contract = row.contract,
    owner = row.recruiter;
  const mail = async (subject: string, body: string, due = new Date(), recipient = row.email) =>
    q(
      "insert into hiring_mail(id,application,recipient,subject,body,due) values($1,$2,$3,$4,$5,$6)",
      [id, revision, subject, recipient].join(":"),
      id,
      recipient,
      subject,
      body,
      due,
    );
  const status: Record<string, string> = {
    Review: "Reviewed",
    Shortlist: "Shortlisted",
    Reject: "Rejected",
    Select: "Selected",
    "Submit offer": "Reviewing",
    "Return offer": "Selected",
    Decline: "Declined",
  };
  if (a === "Assign")
    owner = (
      await one(
        "select id from admin_users where lower(email)=lower($1) and status='Active' and role in ('Super Admin','Administrator')",
        f["Recruiter email"],
      )
    ).id;
  if (status[a]) stage = status[a];
  if (a === "Reject")
    await mail(
      "Application update",
      "Thank you for applying for " + row.title + ". We will not be moving forward.",
    );
  if (["Schedule", "Reschedule", "Sync", "Cancel"].includes(a)) {
    if (a === "Schedule") d.round = (d.round || 0) + 1;
    if (f["Interviewer email"]) d.interviewer = z.email().parse(f["Interviewer email"]);
    const event = await schedule(a, id + ":" + d.round, f, row.email);
    await q(
      "update hiring_mail set state='Canceled' where application=$1 and subject='Interview reminder' and state='Queued'",
      id,
    );
    d.interview = event;
    stage = a === "Cancel" ? "Shortlisted" : "Scheduled";
    if (a !== "Cancel" && event.start) {
      const due = new Date(Date.parse(event.start) - 3600000);
      if (+due > Date.now())
        for (const person of new Set([row.email, d.interviewer]))
          await mail("Interview reminder", event.start + " " + event.meet, due, person);
    }
  }
  if (a === "Evaluate") {
    if (!(Date.parse(d.interview?.start) <= Date.now())) throw Error("Interview has not started");
    d.attendance = f["Attendance"];
    d.evaluation = { round: d.round, ...f };
    stage = "Evaluated";
    await mail(
      "Interview follow-up",
      "Thank you for taking part in the interview for " + row.title + ".",
    );
  }
  if (a === "Select" && d.attendance !== "Present") throw Error("Record attendance first");
  if (a === "Draft offer") {
    const rawExpiry = f["Expires UTC"]!.trim();
    const expiryDate = new Date(
      /([zZ]|[+-]\d{2}:?\d{2})$/.test(rawExpiry) ? rawExpiry : rawExpiry + "Z",
    );
    if (Number.isNaN(expiryDate.getTime())) throw Error("Invalid expiration timestamp");
    d.expiry = expiryDate.toISOString();
    if (Date.parse(d.expiry) <= Date.now()) throw Error("Offer expired");
    d.offer = f;
    d.author = uid;
    stage = "Draft";
  }
  if (a === "Approve offer") {
    if (!hasPermission(user.role, "finance:approve") || d.author === uid)
      throw Error("Another financial approver is required");
    stage = "Approved";
  }
  if (["Send offer", "Accept", "Expire"].includes(a)) {
    if (Date.parse(d.expiry) <= Date.now() !== (a === "Expire")) throw Error("Check expiration");
    if (a === "Send offer") {
      await mail("Offer for " + row.title, Object.values(d.offer).join("\n"));
      stage = "Offered";
    } else if (a === "Accept") {
      await one(
        "select id from hiring_mail where application=$1 and subject like 'Offer for %' and state='Accepted'",
        id,
      );
      stage = "Accepted";
    } else stage = "Expired";
  }
  if (a === "Draft agreement") {
    const tpl = await one(
      "select * from contract_templates where id=$1 and approval_status='Approved' for share",
      f["Template ID"],
    );
    let values: Record<string, string>;
    try {
      values = z.record(z.string(), z.string()).parse(JSON.parse(f["Values JSON"]!));
    } catch {
      throw Error("Values JSON must be a valid JSON object of string values");
    }
    const { rendered, missing } = renderContractTemplate(tpl.body_text, values);
    if (missing.length) throw Error("Missing " + missing.join(", "));
    contract = randomUUID();
    await q(
      "insert into contracts(id,template_id,title,category,created_by) values($1,$2,$3,$4,$5)",
      contract,
      tpl.id,
      row.title,
      tpl.category,
      uid,
    );
    await q(
      "insert into contract_versions(contract_id,version_number,rendered_text,sha256_hash,created_by,placeholder_values_json) values($1,1,$2,$3,$4,$5)",
      contract,
      rendered,
      hash(rendered),
      uid,
      values,
    );
    d.company = z.enum(["Yes", "No"]).parse(f["Company signature"]) === "Yes";
    await q(
      "insert into contract_parties(contract_id,role,full_name,email,verification_method) values($1,'Candidate',$2,$3,'email')",
      contract,
      row.name,
      row.email,
    );
    stage = "Agreement";
  }
  if (["Prepare signing", "Invite", "Verify"].includes(a)) {
    if (!(sign instanceof Documenso)) throw Error("Live signing disabled");
    const c = await one(
      "select c.*,v.sha256_hash,v.rendered_text from contracts c join contract_versions v on v.contract_id=c.id and v.version_number=c.current_version where c.id=$1 for update",
      contract,
    );
    if (
      a !== "Verify" &&
      !canApproveOrSignContracts(user.role, user.isAuthorizedSignatory, "contracts:sign")
    )
      throw Error("Authorized company signatory required");
    if (a === "Prepare signing") {
      if (c.status !== "Approved" || !c.approved_by) throw Error("Approve in Contracts first");
      if (d.company && row.email.toLowerCase() === user.email.toLowerCase())
        throw Error("Company and candidate must be distinct");
      if (d.company)
        await q(
          "insert into contract_parties(contract_id,role,full_name,email,signing_order,verification_method) values($1,'Company',$2,$2,2,'email')",
          contract,
          user.email,
        );
      const parties = await q(
        "select * from contract_parties where contract_id=$1 order by signing_order",
        contract,
      );
      const prepared = await sign.prepare({
        contractId: contract,
        title: c.title,
        versionNumber: c.current_version,
        documentSha256: c.sha256_hash,
        documentText: c.rendered_text,
        recipients: parties.map((p) => ({
          name: p.full_name,
          email: p.email,
          order: p.signing_order,
          role: p.role,
          verificationMethod: "email",
        })),
      });
      d.original = prepared.original;
      await q(
        "update contracts set provider='documenso',provider_envelope_id=$2 where id=$1",
        contract,
        prepared.id,
      );
      await q("update contract_versions set is_locked=true where contract_id=$1", contract);
      stage = "Prepared";
    } else {
      const parties = await q("select * from contract_parties where contract_id=$1", contract);
      if (a === "Invite") {
        if (
          c.status !== "Approved" ||
          parties.some((p) => p.role === "Company" && p.email !== user.email)
        )
          throw Error("Approval mismatch");
        await sign.distribute(
          c.provider_envelope_id,
          contract,
          parties.map((p) => p.email),
          d.original,
        );
        for (const p of parties)
          await q(
            "insert into signing_requests(contract_id,party_id,token_hash,provider,provider_transaction_id,verification_method,expires_at) values($1,$2,$3,'documenso',$4,'email','infinity')",
            contract,
            p.id,
            generateSigningToken().tokenHash,
            c.provider_envelope_id,
          );
        await q("update contracts set status='Sent',sent_at=now() where id=$1", contract);
        stage = "Sent";
      } else {
        if (c.status !== "Sent") throw Error("Invalid agreement");
        const evidence = await sign.verify(
          c.provider_envelope_id,
          contract,
          parties.map((p) => p.email),
          d.original,
        );
        await q(
          "insert into signature_events(contract_id,provider,provider_event_id,event_type,verified,metadata) values($1,'documenso',$2,'completed',true,$3)",
          contract,
          "documenso:" + c.provider_envelope_id,
          evidence,
        );
        for (const r of evidence.recipients)
          await q(
            "update contract_parties set status='Signed',signed_at=$3 where contract_id=$1 and lower(email)=lower($2)",
            contract,
            r.email,
            r.signedAt,
          );
        await q(
          "update signing_requests set status='Completed',consumed_at=now() where contract_id=$1",
          contract,
        );
        await q(
          "update contracts set status='Signed',signed_at=now(),signed_pdf_storage_key=$2 where id=$1",
          contract,
          evidence.signed,
        );
        d.certificate = evidence.certificate;
        await q(
          "update contract_versions set status='Signed' where contract_id=$1 and version_number=$2",
          contract,
          c.current_version,
        );
        d.signed = evidence.signed;
        stage = "Signed";
        await mail(
          "Agreement completed",
          "Your agreement is complete. Please retain your signed copy.",
        );
      }
    }
  }
  if (a === "Onboard") {
    if (
      !z.iso.date().safeParse(f["Start date"]).success ||
      !z.iso.date().safeParse(f["Contract expiry"]).success ||
      f["Start date"]! >= f["Contract expiry"]!
    )
      throw Error("Check employment dates");
    await one(
      "select id from contracts where id=$1 and status='Signed' and signed_pdf_storage_key=$2",
      contract,
      d.signed,
    );
    await q(
      "insert into personnel_profiles(application,contract,manager,start_date,expiration,engagement,tasks) values($1,$2,$3,$4,$5,$6,$7)",
      id,
      contract,
      f["Manager"],
      f["Start date"],
      f["Contract expiry"],
      d.offer.Engagement,
      JSON.stringify(inputs["Activate"]),
    );
    stage = "Onboarding";
    await mail(
      "Welcome to Unity",
      "Please contact " + f["Manager"] + " for your start on " + f["Start date"],
    );
    await mail(
      "Renewal review",
      row.title + " agreement review",
      new Date(Date.parse(f["Contract expiry"]!) - 30 * 86400000),
      user.email,
    );
  }
  if (a === "Renewal review")
    await mail("Renewal discussion", f["Review notes"]!, new Date(f["Review date"]!), user.email);
  if (a === "Activate" || a === "Offboard") {
    if (Object.values(f).some((v) => v !== "Confirmed")) throw Error("Confirm all tasks");
    stage = a === "Activate" ? "Active" : "Offboarded";
    await one(
      "update personnel_profiles set status=$2,tasks=$3 where application=$1 returning application",
      id,
      stage,
      f,
    );
    if (a === "Offboard")
      await q(
        "update hiring_mail set state='Canceled' where application=$1 and state='Queued'",
        id,
      );
  }
  if (
    contract &&
    ["Agreement", "Prepared", "Sent", "Signed"].includes(stage) &&
    stage !== row.status
  )
    await q(
      "insert into contract_audit_logs(contract_id,actor_user_id,action) values($1,$2,$3)",
      contract,
      uid,
      a,
    );
  await q(
    "update hiring_cases set revision=revision+1,details=$2,contract=$3,recruiter=$4 where application=$1",
    id,
    d,
    contract,
    owner,
  );
  await q("update job_applications set status=$2,updated_at=now() where id=$1", id, stage);
  await q(
    "insert into hiring_events(application,actor,action,details) values($1,$2,$3,$4)",
    id,
    uid,
    a,
    { ...f, stage, round: d.round, interview: d.interview },
  );
  return stage as string;
}
