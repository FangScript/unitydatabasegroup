import { describe, expect, it } from "vitest";
import { hasPermission } from "@/lib/rbac";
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
