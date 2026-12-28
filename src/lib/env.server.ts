import path from "node:path";

const PLACEHOLDER_SECRETS = new Set([
  "REPLACE_WITH_STRONG_RANDOM_SECRET",
  "unity-local-dev-secret-change-me",
  "changeme",
  "secret",
]);

export function isProductionEnv(): boolean {
  return process.env["NODE_ENV"] === "production";
}

export function getPublicAppUrl(): string {
  const raw =
    process.env["APP_URL"]?.trim() ||
    process.env["SITE_URL"]?.trim() ||
    process.env["PUBLIC_APP_URL"]?.trim() ||
    "https://unitydatabasegroup.com";
  return raw.replace(/\/+$/, "");
}

export function isTrustProxyEnabled(): boolean {
  const raw = process.env["TRUST_PROXY"]?.trim().toLowerCase();
  if (raw === "false") return false;
  if (raw === "true") return true;
  return isProductionEnv();
}

export function getUploadDir(): string {
  const custom = process.env["UPLOAD_DIR"]?.trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), ".data", "uploads");
}

export function getResumeDir(): string {
  const custom = process.env["RESUME_DIR"]?.trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), ".data", "private", "resumes");
}

export function getContractsDir(): string {
  const custom = process.env["CONTRACTS_DIR"]?.trim();
  return custom
    ? path.resolve(custom)
    : path.resolve(process.cwd(), ".data", "private", "contracts");
}

export function getEmployeeDocumentsDir(): string {
  const custom = process.env["EMPLOYEE_DOCUMENTS_DIR"]?.trim();
  return custom
    ? path.resolve(custom)
    : path.resolve(process.cwd(), ".data", "private", "employee-docs");
}

export type EsignProviderName =
  "none" | "dropbox_sign" | "docusign" | "adobe_sign" | "docuseal" | "documenso";

export function getEsignConfig(): {
  enabled: boolean;
  provider: EsignProviderName;
  webhookSecret: string;
} {
  const rawProvider = (process.env["ESIGN_PROVIDER"]?.trim().toLowerCase() ??
    "none") as EsignProviderName;
  const allowed: EsignProviderName[] = [
    "none",
    "dropbox_sign",
    "docusign",
    "adobe_sign",
    "docuseal",
    "documenso",
  ];
  const provider: EsignProviderName = allowed.includes(rawProvider) ? rawProvider : "none";
  const enabledFlag = process.env["ESIGN_ENABLED"]?.trim().toLowerCase() === "true";
  const webhookSecret = process.env["ESIGN_WEBHOOK_SECRET"]?.trim() ?? "";
  return {
    enabled: enabledFlag && provider !== "none",
    provider,
    webhookSecret,
  };
}

export function shouldUseSecureCookies(): boolean {
  const override = process.env["COOKIE_SECURE"]?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
  return isProductionEnv();
}

export function validateServerEnv(): { ok: boolean; warnings: string[] } {
  const warnings: string[] = [];
  const prod = isProductionEnv();
  const dbUrl = process.env["DATABASE_URL"]?.trim();
  const secret = process.env["UNITY_SESSION_SECRET"]?.trim();

  if (prod && !dbUrl) {
    throw new Error(
      "[env] DATABASE_URL is required in production. Configure a valid PostgreSQL connection string.",
    );
  }
  if (dbUrl && !/^postgres(ql)?:\/\//i.test(dbUrl)) {
    throw new Error("[env] DATABASE_URL must start with postgresql:// or postgres://.");
  }
  if (prod && (!secret || PLACEHOLDER_SECRETS.has(secret) || secret.length < 24)) {
    throw new Error(
      "[env] UNITY_SESSION_SECRET must be set to a strong random string (>= 24 chars) in production.",
    );
  }

  const appUrlRaw =
    process.env["APP_URL"]?.trim() ||
    process.env["SITE_URL"]?.trim() ||
    process.env["PUBLIC_APP_URL"]?.trim();
  if (appUrlRaw) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(appUrlRaw);
    } catch {
      throw new Error("[env] APP_URL / SITE_URL must be a valid http:// or https:// URL.");
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("[env] APP_URL / SITE_URL must use http:// or https://.");
    }
    if (prod && parsedUrl.protocol !== "https:") {
      warnings.push("APP_URL / SITE_URL is not using https:// in production.");
    }
  }

  const imapPortRaw = process.env["EMAIL_IMAP_PORT"]?.trim();
  if (imapPortRaw) {
    const p = Number(imapPortRaw);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      throw new Error("[env] EMAIL_IMAP_PORT must be a valid TCP port (1-65535).");
    }
  }

  const smtpPortRaw = process.env["EMAIL_SMTP_PORT"]?.trim();
  if (smtpPortRaw) {
    const p = Number(smtpPortRaw);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      throw new Error("[env] EMAIL_SMTP_PORT must be a valid TCP port (1-65535).");
    }
  }

  const notifyEmail = process.env["ADMIN_NOTIFICATION_EMAIL"]?.trim();
  if (notifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyEmail)) {
    throw new Error("[env] ADMIN_NOTIFICATION_EMAIL must be a valid email address.");
  }

  const syncEnabled = process.env["EMAIL_SYNC_ENABLED"]?.trim().toLowerCase() === "true";
  const hasInfoPw = Boolean(process.env["INFO_EMAIL_PASSWORD"]?.trim());
  const hasCareerPw = Boolean(process.env["CAREER_EMAIL_PASSWORD"]?.trim());
  if (syncEnabled && (!hasInfoPw || !hasCareerPw)) {
    warnings.push(
      "EMAIL_SYNC_ENABLED=true but INFO_EMAIL_PASSWORD or CAREER_EMAIL_PASSWORD is empty; unconfigured mailboxes will be skipped.",
    );
  }

  if (!prod && !dbUrl) {
    warnings.push("DATABASE_URL is not set; running in non-production local fallback mode.");
  }
  if (!secret || PLACEHOLDER_SECRETS.has(secret)) {
    warnings.push("UNITY_SESSION_SECRET is using a development fallback.");
  }

  return { ok: true, warnings };
}

const REDACT_KEYS = /password|secret|token|cookie|api[_-]?key|database_url|authorization/i;

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  details?: Record<string, unknown>,
): void {
  const safeDetails: Record<string, unknown> = {};
  if (details) {
    for (const [k, v] of Object.entries(details)) {
      safeDetails[k] = REDACT_KEYS.test(k) ? "[REDACTED]" : v;
    }
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeDetails,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
