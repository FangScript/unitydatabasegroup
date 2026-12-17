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

export function getUploadDir(): string {
  const custom = process.env["UPLOAD_DIR"]?.trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), ".data", "uploads");
}

export function getResumeDir(): string {
  const custom = process.env["RESUME_DIR"]?.trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), ".data", "private", "resumes");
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
  if (prod && (!secret || PLACEHOLDER_SECRETS.has(secret) || secret.length < 24)) {
    throw new Error(
      "[env] UNITY_SESSION_SECRET must be set to a strong random string (>= 24 chars) in production.",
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
