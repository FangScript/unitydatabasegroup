import sanitizeHtml from "sanitize-html";
import { getEmailServerConfig, type MailboxConfig } from "./config";

const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".svg",
  ".exe",
  ".bat",
  ".cmd",
  ".sh",
  ".ps1",
  ".js",
  ".mjs",
  ".vbs",
  ".dll",
  ".scr",
]);

const ALLOWED_ATTACHMENT_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/zip",
]);

export const MAX_EMAIL_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export function sanitizeHeaderValue(raw: string): string {
  if (/[\r\n]/.test(raw)) {
    throw new Error("Invalid header value: newline characters are not permitted.");
  }
  return raw.trim();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = email.trim();
  if (!clean || clean.length > 254 || /[\r\n\s<>]/.test(clean)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function resolveAuthorizedMailbox(fromAddress: string): MailboxConfig {
  const clean = sanitizeHeaderValue(fromAddress).toLowerCase();
  const cfg = getEmailServerConfig();
  if (clean === cfg.mailboxes.info.address) return cfg.mailboxes.info;
  if (clean === cfg.mailboxes.career.address) return cfg.mailboxes.career;
  throw new Error(`Unauthorized sender address: ${clean}.`);
}

export function sanitizeEmailHtml(
  rawHtml: string,
  options: { allowRemoteImages?: boolean } = {},
): string {
  if (!rawHtml) return "";
  const allowRemoteImages = Boolean(options.allowRemoteImages);
  return sanitizeHtml(rawHtml, {
    allowedTags: [
      "p",
      "br",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "ul",
      "ol",
      "li",
      "blockquote",
      "pre",
      "code",
      "h1",
      "h2",
      "h3",
      "h4",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "a",
      "span",
      "div",
      "hr",
      ...(allowRemoteImages ? ["img"] : []),
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      ...(allowRemoteImages ? { img: ["src", "alt", "width", "height"] } : {}),
    },
    allowedSchemes: ["http", "https", "mailto"],
    disallowedTagsMode: "discard",
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          target: "_blank",
          rel: "noopener noreferrer nofollow",
        },
      }),
    },
  });
}

export function validateEmailAttachment(
  filename: string,
  mimeType: string,
  buffer: Buffer,
): { safeFilename: string; mimeType: string } {
  const cleanName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "") || "attachment";
  const dotIdx = cleanName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? cleanName.slice(dotIdx).toLowerCase() : "";
  if (BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error(`Blocked attachment file type: ${ext}`);
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_EMAIL_ATTACHMENT_BYTES) {
    throw new Error("Attachment size must be between 1 byte and 15 MB.");
  }
  const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() || "application/octet-stream";
  if (normalizedMime === "image/svg+xml" || normalizedMime === "text/html") {
    throw new Error(`Unsafe attachment MIME type: ${normalizedMime}`);
  }
  if (
    !ALLOWED_ATTACHMENT_MIMES.has(normalizedMime) &&
    normalizedMime !== "application/octet-stream"
  ) {
    throw new Error(`Unsupported attachment MIME type: ${normalizedMime}`);
  }
  if (ext === ".pdf" && !buffer.subarray(0, 4).equals(Buffer.from("%PDF"))) {
    throw new Error("Invalid PDF file signature.");
  }
  return { safeFilename: cleanName, mimeType: normalizedMime };
}

const outboundRateMap = new Map<string, number[]>();

export function checkOutboundRateLimit(adminId: string, maxPerMinute = 20): void {
  const now = Date.now();
  const windowStart = now - 60_000;
  if (outboundRateMap.size > 1000) {
    for (const [key, timestamps] of outboundRateMap) {
      const active = timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) outboundRateMap.delete(key);
      else outboundRateMap.set(key, active);
    }
  }
  const recent = (outboundRateMap.get(adminId) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= maxPerMinute) {
    throw new Error(
      "Outbound email rate limit exceeded. Please wait a minute before sending more.",
    );
  }
  recent.push(now);
  outboundRateMap.set(adminId, recent);
}
