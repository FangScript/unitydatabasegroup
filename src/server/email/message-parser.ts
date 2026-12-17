import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import { sanitizeEmailHtml } from "./email-security";

export type ParsedEmailPayload = {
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
  date: Date;
  attachments: {
    filename: string;
    mimeType: string;
    content: Buffer;
  }[];
};

function extractAddresses(addr: AddressObject | AddressObject[] | undefined): {
  emails: string[];
  firstName: string;
  firstEmail: string;
} {
  if (!addr) return { emails: [], firstName: "", firstEmail: "" };
  const list = Array.isArray(addr) ? addr : [addr];
  const entries = list.flatMap((a) => a.value ?? []);
  const emails = entries.map((v) => v.address?.trim().toLowerCase() ?? "").filter(Boolean);
  return {
    emails,
    firstName: entries[0]?.name?.trim() ?? "",
    firstEmail: emails[0] ?? "",
  };
}

export async function parseRawEmailMessage(
  rawSource: Buffer | string,
): Promise<ParsedEmailPayload> {
  const parsed: ParsedMail = await simpleParser(rawSource);
  const from = extractAddresses(parsed.from);
  const to = extractAddresses(parsed.to);
  const cc = extractAddresses(parsed.cc);

  const refsRaw = parsed.references;
  const references = Array.isArray(refsRaw)
    ? refsRaw.map((r) => String(r).trim()).filter(Boolean)
    : typeof refsRaw === "string" && refsRaw.trim()
      ? refsRaw.trim().split(/\s+/)
      : [];

  const textBody = (parsed.text ?? "").trim();
  const rawHtml = typeof parsed.html === "string" ? parsed.html : "";
  const sanitizedHtmlBody = sanitizeEmailHtml(rawHtml);
  const snippetSource = textBody || sanitizedHtmlBody.replace(/<[^>]+>/g, " ");
  const snippet = snippetSource.replace(/\s+/g, " ").trim().slice(0, 180);

  const attachments = (parsed.attachments ?? [])
    .filter((att) => Buffer.isBuffer(att.content) && att.content.byteLength > 0)
    .map((att) => ({
      filename: att.filename || "attachment.bin",
      mimeType: att.contentType || "application/octet-stream",
      content: att.content,
    }));

  return {
    internetMessageId: (parsed.messageId ?? "").trim(),
    inReplyTo: (parsed.inReplyTo ?? "").trim(),
    references,
    senderName: from.firstName || from.firstEmail,
    senderEmail: from.firstEmail,
    recipients: to.emails,
    cc: cc.emails,
    subject: (parsed.subject ?? "(No Subject)").trim() || "(No Subject)",
    textBody,
    sanitizedHtmlBody,
    snippet,
    date: parsed.date ? new Date(parsed.date) : new Date(),
    attachments,
  };
}
