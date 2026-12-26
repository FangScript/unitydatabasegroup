import { describe, expect, it } from "vitest";
import { canApproveOrSignContracts, hasPermission } from "@/lib/rbac";
import { sanitizeRichHtml } from "@/lib/sanitize.server";

describe("CMS 2.0 RBAC & HTML Sanitization", () => {
  it("enforces role-based permissions accurately", () => {
    expect(hasPermission("Super Admin", "users:manage")).toBe(true);
    expect(hasPermission("Administrator", "users:manage")).toBe(false);
    expect(hasPermission("Administrator", "settings:write")).toBe(true);
    expect(hasPermission("Content Editor", "cms:write")).toBe(true);
    expect(hasPermission("Content Editor", "leads:write")).toBe(false);
    expect(hasPermission("Lead Manager", "leads:export")).toBe(true);
    expect(hasPermission("Lead Manager", "cms:publish")).toBe(false);
    expect(hasPermission("Viewer", "cms:read")).toBe(true);
    expect(hasPermission("Viewer", "cms:write")).toBe(false);
  });

  it("enforces proposals and contracts RBAC matrix across all roles", () => {
    // Super Admin: all proposals permissions; contracts:approve/sign dual-gated on signatory flag
    expect(hasPermission("Super Admin", "proposals:read")).toBe(true);
    expect(hasPermission("Super Admin", "proposals:write")).toBe(true);
    expect(hasPermission("Super Admin", "proposals:approve")).toBe(true);
    expect(hasPermission("Super Admin", "proposals:send")).toBe(true);
    expect(canApproveOrSignContracts("Super Admin", false, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:approve")).toBe(true);
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:sign")).toBe(true);

    // Administrator: all proposals permissions; contracts:approve/sign excluded
    expect(hasPermission("Administrator", "proposals:read")).toBe(true);
    expect(hasPermission("Administrator", "proposals:write")).toBe(true);
    expect(hasPermission("Administrator", "proposals:approve")).toBe(true);
    expect(hasPermission("Administrator", "proposals:send")).toBe(true);
    expect(hasPermission("Administrator", "contracts:approve")).toBe(false);
    expect(hasPermission("Administrator", "contracts:sign")).toBe(false);
    expect(canApproveOrSignContracts("Administrator", true, "contracts:approve")).toBe(false);

    // Lead Manager: proposals read/write/send, no approve
    expect(hasPermission("Lead Manager", "proposals:read")).toBe(true);
    expect(hasPermission("Lead Manager", "proposals:write")).toBe(true);
    expect(hasPermission("Lead Manager", "proposals:send")).toBe(true);
    expect(hasPermission("Lead Manager", "proposals:approve")).toBe(false);
    expect(hasPermission("Lead Manager", "crm:view_values")).toBe(true);

    // Content Editor / Editor: no proposals:*
    for (const editorRole of ["Content Editor", "Editor"] as const) {
      expect(hasPermission(editorRole, "proposals:read")).toBe(false);
      expect(hasPermission(editorRole, "proposals:write")).toBe(false);
      expect(hasPermission(editorRole, "proposals:approve")).toBe(false);
      expect(hasPermission(editorRole, "proposals:send")).toBe(false);
    }

    // Viewer: proposals:read only, no crm:view_values
    expect(hasPermission("Viewer", "proposals:read")).toBe(true);
    expect(hasPermission("Viewer", "proposals:write")).toBe(false);
    expect(hasPermission("Viewer", "proposals:approve")).toBe(false);
    expect(hasPermission("Viewer", "proposals:send")).toBe(false);
    expect(hasPermission("Viewer", "crm:view_values")).toBe(false);
  });

  it("strips XSS payloads while preserving safe Tiptap markup", () => {
    const dirty =
      '<h2>Heading</h2><p>Hello <strong>World</strong></p><script>alert(1)</script><img src="javascript:alert(2)" onerror="alert(3)" />';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).toContain("<h2>Heading</h2>");
    expect(clean).toContain("<strong>World</strong>");
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
  });
});
