import { Documenso } from "./documenso";
import crypto from "node:crypto";
import { getEsignConfig, type EsignProviderName } from "../../lib/env.server";

export type EsignEnvelopeRequest = {
  contractId: string;
  versionNumber: number;
  title: string;
  documentSha256: string;
  documentText: string;
  recipients: Array<{
    name: string;
    email: string;
    role: string;
    order: number;
    verificationMethod: string;
  }>;
};

export type EsignEnvelopeResponse = {
  provider: EsignProviderName;
  envelopeId: string;
  status: "sent" | "disabled";
  message: string;
};

export interface EsignProviderAdapter {
  readonly provider: EsignProviderName;
  readonly enabled: boolean;
  createEnvelope(req: EsignEnvelopeRequest): Promise<EsignEnvelopeResponse>;
}

/**
 * Disabled-by-default adapter used until Natie formally selects & approves an e-sign provider
 * (DocuSign, Dropbox Sign, Adobe Acrobat Sign, or DocuSeal).
 * Never fakes signature completion or fabricates provider envelopes.
 */
class DisabledEsignAdapter implements EsignProviderAdapter {
  readonly provider: EsignProviderName = "none";
  readonly enabled = false;

  async createEnvelope(_req: EsignEnvelopeRequest): Promise<EsignEnvelopeResponse> {
    throw new Error(
      "Electronic signature provider is disabled pending business approval. Configure ESIGN_ENABLED=true and ESIGN_PROVIDER after legal/provider sign-off.",
    );
  }
}

export function getEsignAdapter(): EsignProviderAdapter {
  const cfg = getEsignConfig();
  if (
    cfg.enabled &&
    cfg.provider === "documenso" &&
    process.env["UNITY_SIGNING_APPROVED"] === "true"
  )
    return new Documenso(process.env["DOCUMENSO_URL"] || "", process.env["DOCUMENSO_TOKEN"] || "");
  if (!cfg.enabled) {
    return new DisabledEsignAdapter();
  }
  // Placeholder gate: concrete HTTP clients for Dropbox Sign / DocuSign / Adobe Sign / DocuSeal
  // are activated only after API credentials and legal review are approved.
  return new DisabledEsignAdapter();
}

/** Compute SHA-256 hex hash of contract document text/bytes for tamper detection. */
export function computeDocumentSha256(content: string | Buffer): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

/** Constant-time verification of a contract document's SHA-256 digest. */
export function verifyDocumentSha256(content: string | Buffer, expectedSha256: string): boolean {
  if (!/^[a-fA-F0-9]{64}$/.test(expectedSha256)) return false;
  const actual = Buffer.from(computeDocumentSha256(content), "hex");
  const expected = Buffer.from(expectedSha256.toLowerCase(), "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** Timing-safe HMAC-SHA256 verification for incoming e-sign provider webhooks. */
export function verifyEsignWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const normalized = signatureHeader.replace(/^sha256=/i, "").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(normalized)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  const actual = Buffer.from(normalized, "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/** Generate high-entropy single-purpose signing token and its SHA-256 hash (store only hash). */
export function generateSigningToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

export function getEsignProviderComparison() {
  return [
    {
      provider: "documenso",
      label: "Documenso Community",
      strength: "Self-hosted envelope API",
      verification: "Email invitation",
      status: "Pending Approval",
    },
    {
      provider: "dropbox_sign",
      label: "Dropbox Sign (HelloSign)",
      strength: "Clean REST API, embedded signing, HMAC webhooks",
      verification: "Email, SMS OTP, access code, ID check add-on",
      status: "Pending Approval",
    },
    {
      provider: "docusign",
      label: "DocuSign",
      strength: "Enterprise recognition, X.509 PDF seal, Certificate of Completion",
      verification: "Email, SMS, KBA, ID Verification add-on",
      status: "Pending Approval",
    },
    {
      provider: "adobe_sign",
      label: "Adobe Acrobat Sign",
      strength: "REST API v6, Adobe tamper-evident PDF",
      verification: "Email, phone OTP, Gov ID",
      status: "Pending Approval",
    },
    {
      provider: "docuseal",
      label: "DocuSeal",
      strength: "Low-cost / self-hostable pilot API",
      verification: "Email, SMS OTP",
      status: "Pending Approval",
    },
  ];
}
