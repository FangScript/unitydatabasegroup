import { describe, expect, it } from "vitest";
import { AI_PARENT_SERVICE, AI_SERVICES, getAiServiceBySlug } from "@/lib/ai-services";
import { initialCollections, services } from "@/lib/demo-data";

describe("AI & Business Automation Services Expansion", () => {
  it("preserves the 5 existing primary service categories without modification", () => {
    expect(services.map((s) => s.slug)).toEqual([
      "database-performance",
      "data-security",
      "reporting-insights",
      "cloud-readiness",
      "ongoing-dba-support",
    ]);
  });

  it("defines all 7 required specialized AI engineering services with complete metadata", () => {
    expect(AI_PARENT_SERVICE.slug).toBe("ai-business-automation");
    expect(AI_PARENT_SERVICE.heroHeadline).toBe(
      "Practical AI Solutions for Real Business Challenges.",
    );

    const expectedSlugs = [
      "agentic-workflow-engineering",
      "enterprise-knowledge-intelligence",
      "intelligent-document-processing",
      "ai-customer-operations",
      "business-process-orchestration",
      "llm-integration-evaluation",
      "ai-observability-governance",
    ];

    expect(AI_SERVICES.map((s) => s.slug)).toEqual(expectedSlugs);

    for (const slug of expectedSlugs) {
      const svc = getAiServiceBySlug(slug);
      expect(svc).toBeDefined();
      expect(svc!.capabilities.length).toBeGreaterThanOrEqual(6);
      expect(svc!.benefits.length).toBeGreaterThanOrEqual(4);
      expect(svc!.useCases).toHaveLength(3);
      expect(svc!.process).toHaveLength(4);
      expect(svc!.faqs.length).toBeGreaterThanOrEqual(3);
      expect(svc!.ctaLabel.length).toBeGreaterThan(5);
    }
  });

  it("includes all 7 AI services in initialCollections for CMS editing", () => {
    const col = initialCollections();
    const aiRows = col.services.filter((r) => r.category === "AI & Business Automation");
    expect(aiRows).toHaveLength(7);
  });
});
