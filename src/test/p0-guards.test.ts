import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");

describe("P0 Enterprise Foundation Regression Guards", () => {
  it("P0.1: scopes CMS private collections by RBAC permissions in server.ts and cms.repository.ts", () => {
    const serverSrc = readFileSync(path.join(root, "server.ts"), "utf8");
    const repoSrc = readFileSync(
      path.join(root, "db", "repositories", "cms.repository.ts"),
      "utf8",
    );
    expect(serverSrc).toContain('includeLeads: Boolean(role && hasPermission(role, "leads:read"))');
    expect(serverSrc).toContain('includeUsers: Boolean(role && hasPermission(role, "users:read"))');
    expect(serverSrc).toContain(
      'includeCertificates: Boolean(role && hasPermission(role, "cms:write"))',
    );
    expect(repoSrc).toContain("const wantLeads = options.includeLeads ?? includePrivate;");
    expect(repoSrc).toContain("const wantUsers = options.includeUsers ?? includePrivate;");
    expect(repoSrc).toContain("const wantCerts = options.includeCertificates ?? includePrivate;");
  });

  it("P0.2: uses responsive getResponsiveImageProps for builder hero instead of raw PNG", () => {
    const renderer = readFileSync(
      path.join(root, "components", "unity", "builder-renderer.tsx"),
      "utf8",
    );
    expect(renderer).toContain('import { getResponsiveImageProps } from "./media";');
    expect(renderer).toContain("getResponsiveImageProps(heroSrc");
  });

  it("P0.3: awaits durable lead persistence and prevents double submit in ContactPage", () => {
    const pages = readFileSync(path.join(root, "components", "unity", "public-pages.tsx"), "utf8");
    expect(pages).toContain("const ok = await save(");
    expect(pages).toContain("if (!ok) {");
    expect(pages).toContain("disabled={submitting}");
    expect(pages).not.toContain("demo’s Leads & Inquiries screen");
  });

  it("P0.4: removes contradictory demo/temporary-state wording from LegalPage", () => {
    const pages = readFileSync(path.join(root, "components", "unity", "public-pages.tsx"), "utf8");
    expect(pages).not.toContain("This website is a frontend presentation only.");
    expect(pages).not.toContain("held in temporary session state");
    expect(pages).not.toContain("No real email, authentication, AI service");
  });

  it("P0.5: enforces atomic version predicate on savePageDraftDocument SQL UPDATE", () => {
    const builderRepo = readFileSync(
      path.join(root, "db", "repositories", "builder.repository.ts"),
      "utf8",
    );
    expect(builderRepo).toContain("eq(pageDocuments.draftVersion, params.expectedVersion)");
    expect(builderRepo).toContain("if (!updated) {");
  });
});
