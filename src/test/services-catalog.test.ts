import { describe, expect, it } from "vitest";
import { AI_SERVICES } from "../lib/ai-services";
import {
  DEFAULT_SERVICE_CATEGORIES,
  formatCsvLines,
  parseCsvLines,
  SERVICE_LIFECYCLE_STATUSES,
} from "../lib/service-catalog";

describe("Unified Services Catalog & AI Reconciliation", () => {
  it("defines all five intended business divisions with unique stable IDs and slugs", () => {
    expect(DEFAULT_SERVICE_CATEGORIES).toHaveLength(5);
    const ids = new Set(DEFAULT_SERVICE_CATEGORIES.map((c) => c.id));
    const slugs = new Set(DEFAULT_SERVICE_CATEGORIES.map((c) => c.slug));
    expect(ids.size).toBe(5);
    expect(slugs.size).toBe(5);
    expect(DEFAULT_SERVICE_CATEGORIES.map((c) => c.name)).toEqual([
      "Database Engineering",
      "Cloud Solutions",
      "AI and Business Automation",
      "Software and Application Services",
      "Business Growth and Creative Services",
    ]);
  });

  it("preserves all seven AI services with unique CMS IDs and slugs for idempotent reconciliation", () => {
    expect(AI_SERVICES).toHaveLength(7);
    const cmsIds = new Set(AI_SERVICES.map((s) => s.cmsId));
    const slugs = new Set(AI_SERVICES.map((s) => s.slug));
    expect(cmsIds.size).toBe(7);
    expect(slugs.size).toBe(7);
  });

  it("supports the full editorial lifecycle and line-based array helpers", () => {
    expect(SERVICE_LIFECYCLE_STATUSES).toEqual([
      "Draft",
      "Review",
      "Approved",
      "Published",
      "Archived",
    ]);
    expect(parseCsvLines("  a \n\n b \r\n c ")).toEqual(["a", "b", "c"]);
    expect(formatCsvLines(["a", "b"])).toBe("a\nb");
  });
});
