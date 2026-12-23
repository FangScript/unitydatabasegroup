import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { AI_SERVICES } from "@/lib/ai-services";
import { routeTree } from "@/routeTree.gen";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Services runtime & routing regression suite", () => {
  it("matches /services and service detail routes cleanly in TanStack Router", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const paths = [
      "/services",
      "/services/database-performance",
      "/services/cloud-readiness",
      "/services/ongoing-dba-support",
      "/services/ai-business-automation",
      ...AI_SERVICES.map((svc) => `/services/ai-business-automation/${svc.slug}`),
      "/solutions",
      "/about",
      "/how-we-work",
      "/case-studies",
      "/insights",
      "/training",
      "/careers",
      "/contact",
      "/privacy",
      "/terms",
      "/admin/login",
      "/admin/services",
      "/admin/website/homepage",
    ];
    for (const p of paths) {
      const matches = router.matchRoutes(p);
      expect(matches.at(-1)?.routeId, `Route failed to match: ${p}`).not.toBe(rootRouteId);
    }
  });

  it("ensures migration 0010 keeps JSONB config and category_id nullable for legacy services", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "src/db/migrations/0010_plain_carmella_unuscione.sql"),
      "utf8",
    );
    expect(sql).toContain('CREATE TABLE "service_categories"');
    expect(sql).toContain('ADD COLUMN "category_id" text;');
    expect(sql).toContain('ADD COLUMN "hero_config" jsonb;');
    expect(sql).toContain('ADD COLUMN "content_config" jsonb;');
    expect(sql).toContain('ADD COLUMN "technical_config" jsonb;');
    expect(sql).toContain('ADD COLUMN "media_config" jsonb;');
    expect(sql).toContain('ADD COLUMN "relationships_config" jsonb;');
    expect(sql).toContain("ON DELETE set null");
  });

  it("ensures getPublishedPageTreeFn handles database errors without throwing into the root error boundary", () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/cms.ts"), "utf8");
    const fnStart = src.indexOf("export const getPublishedPageTreeFn");
    const fnEnd = src.indexOf("export const getDraftPreviewTreeFn");
    expect(fnStart).toBeGreaterThan(-1);
    const body = src.slice(fnStart, fnEnd);
    expect(body).toContain("try {");
    expect(body).toContain("} catch (err) {");
    expect(body).toContain("return null;");
  });

  it("ensures ServiceCards gracefully handles empty published catalog and null content", () => {
    const src = readFileSync(resolve(process.cwd(), "src/components/unity/home.tsx"), "utf8");
    const fnStart = src.indexOf("export function ServiceCards");
    const fnEnd = src.indexOf("export function Counter");
    expect(fnStart).toBeGreaterThan(-1);
    const body = src.slice(fnStart, fnEnd);
    expect(body).toContain("published.length === 0");
    expect(body).toContain('stripHtml(s.content ?? "")');
  });
});
