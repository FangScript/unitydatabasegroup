import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUPPORT_BANNER_CAROUSEL,
  createDefaultHomepageConfig,
} from "@/lib/homepage-config";
import { BUILTIN_MEDIA_ASSETS } from "@/lib/media-library";
import { caseStudyDetails, initialCollections } from "@/lib/demo-data";

describe("CMS synchronization & release readiness suite", () => {
  it("exposes supportBannerCarousel defaults in HomepageConfig", () => {
    const cfg = createDefaultHomepageConfig();
    expect(cfg.supportBannerCarousel).toEqual(DEFAULT_SUPPORT_BANNER_CAROUSEL);
    expect(cfg.supportBannerCarousel?.enabled).toBe(true);
    expect(cfg.supportBannerCarousel?.intervalMs).toBeGreaterThanOrEqual(2500);
  });

  it("registers all 7 AI illustrations and 5 Hero alpha derivatives in BUILTIN_MEDIA_ASSETS", () => {
    const urls = new Set(BUILTIN_MEDIA_ASSETS.map((a) => a.url));
    const required = [
      "/assets/ai-agentic-workflows.webp",
      "/assets/ai-rag-knowledge.webp",
      "/assets/ai-document-processing.webp",
      "/assets/ai-customer-ops.webp",
      "/assets/ai-process-orchestration.webp",
      "/assets/ai-llm-evaluation.webp",
      "/assets/ai-observability-governance.webp",
      "/assets/service-performance-alpha.webp",
      "/assets/service-cloud-alpha.webp",
      "/assets/division-ai-automation-alpha.webp",
      "/assets/division-software-apps-alpha.webp",
      "/assets/division-growth-creative-alpha.webp",
      "/assets/service-insights.webp",
      "/assets/dba-support-banner.webp",
    ];
    for (const url of required) {
      expect(urls.has(url), `Missing media library asset: ${url}`).toBe(true);
    }
  });

  it("keeps a symmetric 12-platform Technology Expertise stack", () => {
    const partners = initialCollections().partners;
    expect(partners.length).toBe(12);
    expect(partners.length % 3).toBe(0);
  });

  it("provides 12 complete service-matched case studies with Problem/Solution/Result details", () => {
    const studies = initialCollections()["case-studies"];
    expect(studies.length).toBe(12);
    for (const cs of studies) {
      const detail = caseStudyDetails[cs.id];
      expect(detail, `Missing caseStudyDetails for ${cs.id}`).toBeDefined();
      expect(detail?.problem.length).toBeGreaterThan(20);
      expect(detail?.solution.length).toBeGreaterThan(20);
      expect(detail?.result.length).toBeGreaterThan(20);
      expect(detail?.metrics.length).toBeGreaterThanOrEqual(3);
    }
  });
});
