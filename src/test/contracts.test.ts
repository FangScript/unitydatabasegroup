import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  canTransitionContract,
  extractPlaceholders,
  isImmutableContractStatus,
  renderContractTemplate,
} from "../lib/contracts";
import { canApproveOrSignContracts, hasPermission } from "../lib/rbac";
import {
  computeDocumentSha256,
  generateSigningToken,
  getEsignAdapter,
  verifyEsignWebhookSignature,
} from "../server/esign/adapter";

describe("Contract Lifecycle & Security Rules", () => {
  it("enforces valid contract state transitions and rejects invalid jumps", () => {
    expect(canTransitionContract("Draft", "Pending Approval")).toBe(true);
    expect(canTransitionContract("Pending Approval", "Approved")).toBe(true);
    expect(canTransitionContract("Approved", "Sent")).toBe(true);
    expect(canTransitionContract("Sent", "Signed")).toBe(false);
    expect(canTransitionContract("Draft", "Signed")).toBe(false);
    expect(canTransitionContract("Signed", "Draft")).toBe(false);
    expect(canTransitionContract("Signed", "Superseded")).toBe(true);
  });

  it("locks sent and signed versions as immutable", () => {
    expect(isImmutableContractStatus("Draft")).toBe(false);
    expect(isImmutableContractStatus("Approved")).toBe(false);
    expect(isImmutableContractStatus("Sent")).toBe(true);
    expect(isImmutableContractStatus("Signed")).toBe(true);
  });

  it("extracts placeholders and escapes HTML injection during rendering", () => {
    const body = "Client: {{company_name}} | Signer: {{client_name}} | Missing: {{amount}}";
    expect(extractPlaceholders(body)).toEqual(["company_name", "client_name", "amount"]);
    const res = renderContractTemplate(body, {
      company_name: "<script>alert(1)</script>Acme",
      client_name: "Jane Doe",
    });
    expect(res.rendered).not.toContain("<script>");
    expect(res.rendered).toContain("&lt;script&gt;alert(1)&lt;/script&gt;Acme");
    expect(res.rendered).toContain("[amount]");
    expect(res.missing).toEqual(["amount"]);
  });

  it("computes deterministic SHA-256 document hashes", () => {
    const h1 = computeDocumentSha256("Agreement v1");
    const h2 = computeDocumentSha256("Agreement v1");
    const h3 = computeDocumentSha256("Agreement v1 tampered");
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("verifies HMAC-SHA256 webhook signatures with timing-safe checks", () => {
    const secret = "test-webhook-secret-123";
    const body = JSON.stringify({ eventId: "evt_1", contractId: "ctr_1", eventType: "signed" });
    const goodSig = `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyEsignWebhookSignature(body, goodSig, secret)).toBe(true);
    expect(verifyEsignWebhookSignature(`${body} `, goodSig, secret)).toBe(false);
    expect(verifyEsignWebhookSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(verifyEsignWebhookSignature(body, goodSig, "wrong-secret")).toBe(false);
  });

  it("generates hashed single-purpose signing tokens without storing raw tokens", () => {
    const { rawToken, tokenHash } = generateSigningToken();
    expect(rawToken.length).toBeGreaterThan(20);
    expect(tokenHash).toHaveLength(64);
    expect(tokenHash).not.toBe(rawToken);
  });

  it("requires BOTH RBAC permission and is_authorized_signatory=true for approval/signing", () => {
    // Ordinary Administrator cannot approve/sign even if flag is set
    expect(hasPermission("Administrator", "contracts:prepare")).toBe(true);
    expect(hasPermission("Administrator", "contracts:approve")).toBe(false);
    expect(hasPermission("Administrator", "contracts:sign")).toBe(false);
    expect(canApproveOrSignContracts("Administrator", true, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Administrator", true, "contracts:sign")).toBe(false);

    // Super Admin WITHOUT explicit is_authorized_signatory=true CANNOT approve or sign
    expect(canApproveOrSignContracts("Super Admin", false, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", false, "contracts:sign")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", undefined, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", null, "contracts:sign")).toBe(false);

    // Only Super Admin WITH explicit is_authorized_signatory=true can approve/sign
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:approve")).toBe(true);
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:sign")).toBe(true);

    // Finance approval remains strictly separate from contract signatory permissions
    expect(hasPermission("Super Admin", "finance:approve")).toBe(true);
    expect(hasPermission("Administrator", "finance:approve")).toBe(false);
    expect(hasPermission("Content Editor", "contracts:read")).toBe(false);
  });

  it("keeps the e-signature adapter disabled by default and never fakes completion", async () => {
    const adapter = getEsignAdapter();
    expect(adapter.enabled).toBe(false);
    await expect(
      adapter.createEnvelope({
        contractId: "ctr-1",
        versionNumber: 1,
        title: "Test",
        documentSha256: "0".repeat(64),
        documentText: "Draft",
        recipients: [],
      }),
    ).rejects.toThrow(/disabled pending business approval/i);
  });
});
