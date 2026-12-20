import { getPublicAppUrl } from "@/lib/env.server";
import { getEmailServerConfig } from "./config";
import { getEmailNotificationPrefs } from "./email-repository";
import { sendSmtpEmail, type SmtpTransportFactory } from "./smtp-client";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export type NotificationSendResult = {
  sent: boolean;
  skippedReason?: string;
};

async function sendGmailAlert(
  params: {
    subject: string;
    html: string;
    text: string;
    preferredMailbox?: "info" | "career";
  },
  smtpFactory?: SmtpTransportFactory,
): Promise<NotificationSendResult> {
  const cfg = getEmailServerConfig();
  const preferred = cfg.mailboxes[params.preferredMailbox ?? "info"];
  const fallback = cfg.mailboxes[params.preferredMailbox === "career" ? "info" : "career"];
  const sender = preferred.configured ? preferred : fallback.configured ? fallback : null;

  if (!sender || !cfg.notificationEmail) {
    return { sent: false, skippedReason: "Mailbox SMTP credentials not configured." };
  }

  try {
    await sendSmtpEmail(
      {
        adminUserId: "system-notification",
        fromAddress: sender.address,
        to: [cfg.notificationEmail],
        subject: params.subject,
        html: params.html,
        text: params.text,
      },
      smtpFactory,
    );
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      skippedReason: err instanceof Error ? err.message : "Gmail notification failed.",
    };
  }
}

export async function notifyGmailWebsiteContact(
  params: {
    name: string;
    email: string;
    company?: string;
    serviceInterest?: string;
    message: string;
  },
  smtpFactory?: SmtpTransportFactory,
): Promise<NotificationSendResult> {
  const prefs = await getEmailNotificationPrefs().catch(() => ({ notifyWebsiteContact: true }));
  if (!prefs.notifyWebsiteContact) return { sent: false, skippedReason: "Disabled in settings." };

  const adminUrl = `${getPublicAppUrl()}/admin/leads`;
  const preview = params.message.slice(0, 400);
  return await sendGmailAlert(
    {
      preferredMailbox: "info",
      subject: `[Unity Inquiry] ${params.name} — ${params.serviceInterest || "General Inquiry"}`,
      text: `New Website Contact Inquiry\n\nSender: ${params.name} <${params.email}>\nCompany: ${params.company || "N/A"}\nService: ${params.serviceInterest || "General"}\nReceived: ${new Date().toISOString()}\n\nMessage:\n${preview}\n\nAdmin Dashboard: ${adminUrl}`,
      html: `<p><strong>New Website Contact Inquiry</strong></p><p><strong>Sender:</strong> ${escapeHtml(params.name)} (${escapeHtml(params.email)})<br/><strong>Company:</strong> ${escapeHtml(params.company || "N/A")}<br/><strong>Service:</strong> ${escapeHtml(params.serviceInterest || "General")}</p><p>${escapeHtml(preview)}</p><p><a href="${escapeHtml(adminUrl)}">Open Leads in Unity Admin</a></p>`,
    },
    smtpFactory,
  );
}

export async function notifyGmailWebsiteCareer(
  params: {
    candidateName: string;
    candidateEmail: string;
    jobTitle: string;
  },
  smtpFactory?: SmtpTransportFactory,
): Promise<NotificationSendResult> {
  const prefs = await getEmailNotificationPrefs().catch(() => ({ notifyWebsiteCareer: true }));
  if (!prefs.notifyWebsiteCareer) return { sent: false, skippedReason: "Disabled in settings." };

  const adminUrl = `${getPublicAppUrl()}/admin/applications`;
  return await sendGmailAlert(
    {
      preferredMailbox: "career",
      subject: `[Unity Careers] New Application: ${params.jobTitle} — ${params.candidateName}`,
      text: `New Job Application Received\n\nApplicant: ${params.candidateName} <${params.candidateEmail}>\nPosition: ${params.jobTitle}\nSubmitted: ${new Date().toISOString()}\n\nReview in Unity Admin (private resume attached securely in portal): ${adminUrl}`,
      html: `<p><strong>New Job Application Received</strong></p><p><strong>Applicant:</strong> ${escapeHtml(params.candidateName)} (${escapeHtml(params.candidateEmail)})<br/><strong>Position:</strong> ${escapeHtml(params.jobTitle)}</p><p><a href="${escapeHtml(adminUrl)}">Review Application in Unity Admin</a></p>`,
    },
    smtpFactory,
  );
}

export async function notifyGmailThreadAssigned(
  params: {
    threadId: string;
    subject: string;
    assigneeEmail: string;
  },
  smtpFactory?: SmtpTransportFactory,
): Promise<NotificationSendResult> {
  const prefs = await getEmailNotificationPrefs().catch(() => ({ notifyThreadAssigned: true }));
  if (!prefs.notifyThreadAssigned) return { sent: false, skippedReason: "Disabled in settings." };

  const adminUrl = `${getPublicAppUrl()}/admin/email`;
  return await sendGmailAlert(
    {
      preferredMailbox: "info",
      subject: `[Unity Admin] Email Assigned: ${params.subject}`,
      text: `An email thread ("${params.subject}") was assigned to ${params.assigneeEmail}.\n\nOpen Email Management: ${adminUrl}`,
      html: `<p>Email thread <strong>${escapeHtml(params.subject)}</strong> was assigned to <strong>${escapeHtml(params.assigneeEmail)}</strong>.</p><p><a href="${escapeHtml(adminUrl)}">Open Email Management</a></p>`,
    },
    smtpFactory,
  );
}
