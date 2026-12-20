import path from "node:path";

export type MailboxKey = "info" | "career";

export type MailboxConfig = {
  key: MailboxKey;
  id: string;
  address: string;
  displayName: string;
  accountType: "business" | "careers";
  defaultCategory: "Business Inquiry" | "Career Email";
  password: string;
  configured: boolean;
};

export type EmailServerConfig = {
  provider: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  notificationEmail: string;
  syncEnabled: boolean;
  syncIntervalSeconds: number;
  syncHistoryLimit: number;
  attachmentDir: string;
  mailboxes: Record<MailboxKey, MailboxConfig>;
};

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  return raw.trim().toLowerCase() === "true";
}

function parseIntBounded(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(raw ?? "");
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function getEmailServerConfig(): EmailServerConfig {
  const infoAddress = (
    process.env["INFO_EMAIL_ADDRESS"]?.trim() || "info@unitydatabasegroup.com"
  ).toLowerCase();
  const infoPassword = process.env["INFO_EMAIL_PASSWORD"] ?? "";
  const careerAddress = (
    process.env["CAREER_EMAIL_ADDRESS"]?.trim() || "career@unitydatabasegroup.com"
  ).toLowerCase();
  const careerPassword = process.env["CAREER_EMAIL_PASSWORD"] ?? "";

  const attachmentDirRaw = process.env["EMAIL_ATTACHMENT_DIR"]?.trim();
  const attachmentDir = attachmentDirRaw
    ? path.resolve(attachmentDirRaw)
    : path.resolve(process.cwd(), ".data", "private", "email-attachments");

  return {
    provider: process.env["EMAIL_PROVIDER"]?.trim() || "namecheap",
    imapHost: process.env["EMAIL_IMAP_HOST"]?.trim() || "mail.privateemail.com",
    imapPort: parseIntBounded(process.env["EMAIL_IMAP_PORT"], 993, 1, 65535),
    imapSecure: parseBool(process.env["EMAIL_IMAP_SECURE"], true),
    smtpHost: process.env["EMAIL_SMTP_HOST"]?.trim() || "mail.privateemail.com",
    smtpPort: parseIntBounded(process.env["EMAIL_SMTP_PORT"], 465, 1, 65535),
    smtpSecure: parseBool(process.env["EMAIL_SMTP_SECURE"], true),
    notificationEmail: (
      process.env["ADMIN_NOTIFICATION_EMAIL"]?.trim() || "unitydatabasegroup@gmail.com"
    ).toLowerCase(),
    syncEnabled: parseBool(process.env["EMAIL_SYNC_ENABLED"], false),
    syncIntervalSeconds: parseIntBounded(process.env["EMAIL_SYNC_INTERVAL_SECONDS"], 120, 15, 3600),
    syncHistoryLimit: parseIntBounded(process.env["EMAIL_SYNC_HISTORY_LIMIT"], 50, 5, 500),
    attachmentDir,
    mailboxes: {
      info: {
        key: "info",
        id: "mailbox-info",
        address: infoAddress,
        displayName: "Unity Database Group",
        accountType: "business",
        defaultCategory: "Business Inquiry",
        password: infoPassword,
        configured: Boolean(infoAddress && infoPassword.trim()),
      },
      career: {
        key: "career",
        id: "mailbox-career",
        address: careerAddress,
        displayName: "Unity Careers",
        accountType: "careers",
        defaultCategory: "Career Email",
        password: careerPassword,
        configured: Boolean(careerAddress && careerPassword.trim()),
      },
    },
  };
}
