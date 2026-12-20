import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { getEmailServerConfig, type MailboxConfig } from "./config";
import {
  checkOutboundRateLimit,
  isValidEmailAddress,
  resolveAuthorizedMailbox,
  sanitizeEmailHtml,
  sanitizeHeaderValue,
  validateEmailAttachment,
} from "./email-security";

export type SmtpSendRequest = {
  adminUserId: string;
  fromAddress: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html: string;
  text?: string;
  inReplyTo?: string;
  references?: string[];
  attachments?: { filename: string; mimeType: string; content: Buffer }[];
};

export type SmtpTransportFactory = (
  mailbox: MailboxConfig,
) => Pick<Transporter, "sendMail" | "verify">;

const defaultSmtpFactory: SmtpTransportFactory = (mailbox) => {
  const cfg = getEmailServerConfig();
  return nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    pool: true,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 15_000,
    auth: {
      user: mailbox.address,
      pass: mailbox.password,
    },
  });
};

export async function testSmtpConnection(
  mailbox: MailboxConfig,
  factory: SmtpTransportFactory = defaultSmtpFactory,
): Promise<{ ok: boolean; error?: string }> {
  if (!mailbox.configured) {
    return { ok: false, error: `Missing SMTP credentials for ${mailbox.address}.` };
  }
  try {
    const transporter = factory(mailbox);
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "SMTP connection failed.",
    };
  }
}

export async function sendSmtpEmail(
  req: SmtpSendRequest,
  factory: SmtpTransportFactory = defaultSmtpFactory,
): Promise<{
  mailbox: MailboxConfig;
  internetMessageId: string;
  sanitizedHtml: string;
  textBody: string;
  recipients: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  validatedAttachments: { filename: string; mimeType: string; content: Buffer }[];
}> {
  checkOutboundRateLimit(req.adminUserId);
  const mailbox = resolveAuthorizedMailbox(req.fromAddress);
  if (!mailbox.configured) {
    throw new Error(`SMTP credentials are not configured for ${mailbox.address}.`);
  }

  const cleanList = (arr?: string[]) =>
    (arr ?? [])
      .map((e) => sanitizeHeaderValue(e).toLowerCase())
      .filter((e) => {
        if (!e) return false;
        if (!isValidEmailAddress(e)) throw new Error(`Invalid recipient email address: ${e}`);
        return true;
      });

  const recipients = cleanList(req.to);
  if (recipients.length === 0) {
    throw new Error("At least one valid recipient email address is required.");
  }
  const cc = cleanList(req.cc);
  const bcc = cleanList(req.bcc);
  const subject = sanitizeHeaderValue(req.subject) || "(No Subject)";
  const inReplyTo = req.inReplyTo ? sanitizeHeaderValue(req.inReplyTo) : undefined;
  const references = (req.references ?? []).map((r) => sanitizeHeaderValue(r)).filter(Boolean);

  const validatedAttachments = (req.attachments ?? []).map((att) => {
    const checked = validateEmailAttachment(att.filename, att.mimeType, att.content);
    return {
      filename: checked.safeFilename,
      mimeType: checked.mimeType,
      content: att.content,
    };
  });

  const sanitizedHtml = sanitizeEmailHtml(req.html, { allowRemoteImages: true });
  const textBody =
    req.text?.trim() ||
    sanitizedHtml
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const domain = mailbox.address.split("@")[1] || "unitydatabasegroup.com";
  const internetMessageId = `<${randomUUID()}@${domain}>`;

  const transporter = factory(mailbox);
  // Single attempt without blind retry on ambiguous socket timeouts to prevent duplicate delivery
  await transporter.sendMail({
    from: `${mailbox.displayName} <${mailbox.address}>`,
    to: recipients.join(", "),
    ...(cc.length > 0 ? { cc: cc.join(", ") } : {}),
    ...(bcc.length > 0 ? { bcc: bcc.join(", ") } : {}),
    subject,
    text: textBody,
    html: sanitizedHtml || undefined,
    messageId: internetMessageId,
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(references.length > 0 ? { references } : {}),
    attachments: validatedAttachments.map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.mimeType,
    })),
  });

  return {
    mailbox,
    internetMessageId,
    sanitizedHtml,
    textBody,
    recipients,
    cc,
    bcc,
    subject,
    validatedAttachments,
  };
}
