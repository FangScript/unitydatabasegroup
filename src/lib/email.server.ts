import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type SentEmailRecord = {
  id: string;
  to: string;
  subject: string;
  body: string;
  status: "sent" | "logged";
  sentAt: string;
};

const SENT_EMAILS_FILE = path.resolve(process.cwd(), ".data", "sent-emails.json");

/**
 * Send a confirmation email to a job applicant.
 * Uses Resend HTTP API when RESEND_API_KEY is configured; otherwise logs the email to .data/sent-emails.json.
 */
export async function sendCandidateConfirmationEmail(params: {
  candidateName: string;
  candidateEmail: string;
  jobTitle: string;
}): Promise<SentEmailRecord> {
  const subject = `Application Received: ${params.jobTitle} — Unity Database Group, LLC`;
  const body = [
    `Hi ${params.candidateName},`,
    "",
    `Thank you for applying for the ${params.jobTitle} position at Unity Database Group, LLC.`,
    "We have received your application and resume/CV. Our hiring team will review your profile and let you know after the review.",
    "",
    "Best regards,",
    "Unity Database Group, LLC Hiring Team",
  ].join("\n");

  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const fromEmail =
    process.env["EMAIL_FROM"]?.trim() || "Unity Careers <careers@unitydatabasegroup.com>";

  let status: "sent" | "logged" = "logged";
  if (apiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.candidateEmail],
          subject,
          text: body,
        }),
      });
      if (res.ok) status = "sent";
    } catch {
      status = "logged";
    }
  }

  const entry: SentEmailRecord = {
    id: `email-${Date.now()}`,
    to: params.candidateEmail,
    subject,
    body,
    status,
    sentAt: new Date().toISOString(),
  };

  try {
    let existing: SentEmailRecord[] = [];
    try {
      const raw = await readFile(SENT_EMAILS_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed as SentEmailRecord[];
    } catch {
      existing = [];
    }
    existing.unshift(entry);
    await mkdir(path.dirname(SENT_EMAILS_FILE), { recursive: true });
    await writeFile(SENT_EMAILS_FILE, JSON.stringify(existing.slice(0, 200), null, 2), "utf8");
  } catch {
    // Non-fatal if local log write fails
  }

  return entry;
}
