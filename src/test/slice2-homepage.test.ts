import { describe, expect, it } from "vitest";
import {
  createDefaultHomepageConfig,
  DEFAULT_HOMEPAGE_SECTIONS,
  getSafeInternalOrHttpsHref,
  moveHomepageSection,
  sortHomepageSections,
} from "../lib/homepage-config";
import { DEFAULT_SERVICE_CATEGORIES } from "../lib/service-catalog";
import { AI_SERVICES } from "../lib/ai-services";

describe("Slice #2 Enterprise Homepage & Service Synchronization", () => {
  it("defines all 15 ordered homepage sections including hero, 5 divisions, and 7 AI services", () => {
    expect(DEFAULT_HOMEPAGE_SECTIONS).toHaveLength(15);
    const types = DEFAULT_HOMEPAGE_SECTIONS.map((s) => s.type);
    expect(types).toContain("hero");
    expect(types).toContain("service-divisions");
    expect(types).toContain("ai-automation");
    expect(types).toContain("featured-services");
    expect(types).toContain("consultation");
    expect(DEFAULT_SERVICE_CATEGORIES).toHaveLength(5);
    expect(AI_SERVICES).toHaveLength(7);
  });

  it("uses the unified enterprise hero positioning and original ecosystem artwork", () => {
    const cfg = createDefaultHomepageConfig();
    const hero = cfg.sections.find((s) => s.type === "hero")!;
    expect(hero.eyebrow).toBe("Unified Data. Unlimited Possibilities.");
    expect(hero.heading).toContain("Unified Technology.");
    expect(hero.heading).toContain("Real Business Growth.");
    expect(hero.mediaUrl).toBe("/assets/hero-premium.webp");
    expect(hero.primaryCtaLabel).toBe("Request a Consultation");
    expect(hero.secondaryCtaLabel).toBe("Explore Our Services");
  });

  it("reorders homepage sections cleanly and respects top/bottom bounds", () => {
    const moved = moveHomepageSection(DEFAULT_HOMEPAGE_SECTIONS, "sec-ai", "up");
    const ordered = sortHomepageSections(moved);
    expect(ordered[1]!.id).toBe("sec-ai");
    expect(ordered[1]!.displayOrder).toBe(2);
    expect(ordered[2]!.id).toBe("sec-divisions");
    expect(ordered[2]!.displayOrder).toBe(3);

    const sameTop = moveHomepageSection(DEFAULT_HOMEPAGE_SECTIONS, "sec-hero", "up");
    expect(sameTop[0]!.id).toBe("sec-hero");
  });

  it("sanitizes CTA hrefs against javascript: and protocol-relative injection", () => {
    expect(getSafeInternalOrHttpsHref("/services")).toBe("/services");
    expect(getSafeInternalOrHttpsHref("https://unitydatabasegroup.com/contact")).toBe(
      "https://unitydatabasegroup.com/contact",
    );
    expect(getSafeInternalOrHttpsHref("javascript:alert(1)")).toBe("/contact");
    expect(getSafeInternalOrHttpsHref("//evil.example")).toBe("/contact");
    expect(getSafeInternalOrHttpsHref("")).toBe("/contact");
  });
});
