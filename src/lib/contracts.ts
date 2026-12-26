export type ContractCategory =
  | "Employment Agreement"
  | "Client Services Agreement"
  | "Sales Representative Agreement"
  | "Project-Based Contractor Agreement";

export type ContractStatus =
  | "Draft"
  | "Pending Approval"
  | "Approved"
  | "Sent"
  | "Viewed"
  | "Awaiting Signature"
  | "Signed"
  | "Declined"
  | "Expired"
  | "Canceled"
  | "Superseded";

export const CONTRACT_CATEGORIES: ContractCategory[] = [
  "Employment Agreement",
  "Client Services Agreement",
  "Sales Representative Agreement",
  "Project-Based Contractor Agreement",
];

export const CONTRACT_STATUSES: ContractStatus[] = [
  "Draft",
  "Pending Approval",
  "Approved",
  "Sent",
  "Viewed",
  "Awaiting Signature",
  "Signed",
  "Declined",
  "Expired",
  "Canceled",
  "Superseded",
];

export type ContractPartyRole =
  "Client" | "Company" | "Contractor" | "Candidate" | "Representative" | "Witness";

export const CONTRACT_PARTY_ROLES: ContractPartyRole[] = [
  "Client",
  "Company",
  "Contractor",
  "Candidate",
  "Representative",
  "Witness",
];

export type VerificationMethod = "email_otp" | "email" | "sms_otp" | "access_code";

export const VERIFICATION_METHODS: VerificationMethod[] = [
  "email_otp",
  "email",
  "sms_otp",
  "access_code",
];

export type ContractPartyInput = {
  role: string;
  fullName: string;
  email: string;
  organization?: string;
  signingOrder?: number;
  verificationMethod?: string;
};

/** Validated contract lifecycle state machine — prevents invalid/backdoor transitions. */
const ALLOWED_TRANSITIONS: Record<ContractStatus, ContractStatus[]> = {
  Draft: ["Pending Approval", "Canceled"],
  "Pending Approval": ["Draft", "Approved", "Canceled"],
  Approved: ["Draft", "Sent", "Canceled"],
  Sent: ["Viewed", "Awaiting Signature", "Signed", "Declined", "Expired", "Canceled"],
  Viewed: ["Awaiting Signature", "Signed", "Declined", "Expired", "Canceled"],
  "Awaiting Signature": ["Signed", "Declined", "Expired", "Canceled"],
  Signed: ["Superseded"],
  Declined: ["Draft", "Canceled"],
  Expired: ["Draft", "Canceled"],
  Canceled: [],
  Superseded: [],
};

export function canTransitionContract(from: ContractStatus, to: ContractStatus): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isImmutableContractStatus(status: ContractStatus): boolean {
  return (
    status === "Sent" ||
    status === "Viewed" ||
    status === "Awaiting Signature" ||
    status === "Signed" ||
    status === "Superseded"
  );
}

export function isAmendmentEligibleStatus(status: ContractStatus): boolean {
  return status !== "Canceled" && status !== "Superseded";
}

export function sanitizeContractPlainText(value: string): string {
  return value.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\0/g, "");
}

export type VersionDiffLine = {
  kind: "same" | "added" | "removed";
  line: string;
};

/** Compute a deterministic line-by-line diff between two contract version texts. */
export function computeVersionLineDiff(beforeText: string, afterText: string): VersionDiffLine[] {
  const a = beforeText.split(/\r?\n/);
  const b = afterText.split(/\r?\n/);
  const m = a.length;
  const n = b.length;

  // Guard against extreme pathological line counts by falling back to simple comparison
  if (m * n > 250_000) {
    const out: VersionDiffLine[] = [];
    const max = Math.max(m, n);
    for (let i = 0; i < max; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ kind: "same", line: a[i]! });
      } else {
        if (i < m) out.push({ kind: "removed", line: a[i]! });
        if (i < n) out.push({ kind: "added", line: b[i]! });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? 1 + dp[i + 1]![j + 1]! : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }

  const diff: VersionDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      diff.push({ kind: "same", line: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      diff.push({ kind: "removed", line: a[i]! });
      i++;
    } else {
      diff.push({ kind: "added", line: b[j]! });
      j++;
    }
  }
  while (i < m) {
    diff.push({ kind: "removed", line: a[i++]! });
  }
  while (j < n) {
    diff.push({ kind: "added", line: b[j++]! });
  }
  return diff;
}

/** Extract unique {{placeholder_name}} tokens safely (alphanumeric + underscore only). */
export function extractPlaceholders(templateBody: string): string[] {
  const regex = /\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g;
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(templateBody)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

function escapePlainValue(value: string): string {
  return value.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\0/g, "");
}

/**
 * Safely substitute {{placeholder}} tokens in plain-text/markdown contract templates.
 * Escapes angle brackets to prevent HTML injection when previewed.
 */
export function renderContractTemplate(
  templateBody: string,
  values: Record<string, string | undefined>,
): { rendered: string; missing: string[] } {
  const missing = new Set<string>();
  const rendered = templateBody.replace(/\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g, (_raw, key) => {
    const val = values[key];
    if (val === undefined || val.trim() === "") {
      missing.add(key);
      return `[${key}]`;
    }
    return escapePlainValue(val.trim());
  });
  return { rendered, missing: Array.from(missing) };
}

/**
 * Starter editable templates — strictly marked DRAFT — LEGAL REVIEW REQUIRED.
 * Do not auto-approve or auto-execute without licensed Virginia counsel review.
 */
export const STARTER_CONTRACT_TEMPLATES: Array<{
  id: string;
  name: string;
  category: ContractCategory;
  description: string;
  bodyText: string;
}> = [
  {
    id: "tpl-client-msa-draft",
    name: "Client Services Agreement (Starter Draft)",
    category: "Client Services Agreement",
    description:
      "Editable MSA + SOW draft for client engagements. Requires legal review before use.",
    bodyText: `DRAFT — LEGAL REVIEW REQUIRED

CLIENT SERVICES AGREEMENT

Effective Date: {{start_date}}
Provider: Unity Database Group, LLC (Virginia, USA)
Client: {{company_name}} (Attn: {{client_name}})
Project: {{project_title}}

1. Scope of Services & Statement of Work
Provider agrees to deliver the services described in the attached Statement of Work for {{project_title}}.

2. Fees & Payment Terms
Total Contract Amount (USD): {{contract_amount}}
Payment Schedule: {{payment_terms}}

3. Confidentiality & Intellectual Property
Terms subject to legal counsel approval prior to execution.

4. Authorized Signatories
Unity Database Group, LLC: {{signatory_name}}
Client Authorized Signatory: {{client_name}}`,
  },
  {
    id: "tpl-sales-rep-draft",
    name: "Sales Representative Agreement (Starter Draft)",
    category: "Sales Representative Agreement",
    description:
      "Editable appointment-setting agreement draft. Commission rates & bonus require approval.",
    bodyText: `DRAFT — LEGAL REVIEW REQUIRED

SALES REPRESENTATIVE AGREEMENT (APPOINTMENT SETTING)

Effective Date: {{start_date}}
Company: Unity Database Group, LLC
Representative: {{client_name}} ({{company_name}})

1. Scope
Qualified meeting generation only. Representative does not have authority to set final pricing or sign client contracts.

2. Compensation (PENDING APPROVAL)
Commission rate and bonus amount remain pending written approval by Unity Database Group, LLC.
Commission eligibility requires BOTH a signed client contract AND actual cleared receipt of client payment.

3. Authorized Signatories
Unity Database Group, LLC: {{signatory_name}}
Representative: {{client_name}}`,
  },
  {
    id: "tpl-contractor-draft",
    name: "Project-Based Contractor Agreement (Starter Draft)",
    category: "Project-Based Contractor Agreement",
    description:
      "Editable project-based contractor agreement draft with IP & security placeholders.",
    bodyText: `DRAFT — LEGAL REVIEW REQUIRED

PROJECT-BASED CONTRACTOR AGREEMENT

Effective Date: {{start_date}}
Company: Unity Database Group, LLC
Contractor: {{client_name}} ({{company_name}})
Project: {{project_title}}

1. Deliverables & Payment
Fee (USD): {{contract_amount}}
Payment Terms: {{payment_terms}}

2. Confidentiality, Security & IP Assignment
Contractor must protect all client data, follow least-privilege access, and assign Work Product upon payment. Terms subject to legal counsel review.

3. Authorized Signatories
Unity Database Group, LLC: {{signatory_name}}
Contractor: {{client_name}}`,
  },
];
