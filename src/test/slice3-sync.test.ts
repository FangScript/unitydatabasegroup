import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { BUILTIN_MEDIA_ASSETS, findMediaReferences, MEDIA_FOLDERS } from "../lib/media-library";
import { DEFAULT_FOOTER_CONFIG, DEFAULT_NAV_CONFIG } from "../lib/site-structure-admin";
import { isPublicSafeEvent } from "../lib/cms-events.server";

const publicDir = path.resolve(import.meta.dirname, "..", "..", "public");

describe("Slice #3 CMS Sync, Media Picker, Navigation, Footer & SSE", () => {
  it("defines all 13 standard media folders and verifies every built-in WebP file exists", () => {
    expect(MEDIA_FOLDERS).toHaveLength(13);
    expect(BUILTIN_MEDIA_ASSETS.length).toBeGreaterThanOrEqual(20);
    for (const asset of BUILTIN_MEDIA_ASSETS) {
      const diskPath = path.join(publicDir, asset.url.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing asset on disk: ${asset.url}`).toBe(true);
    }
  });

  it("identifies active media references to prevent accidental deletion", () => {
    const refs = findMediaReferences("/assets/division-ai-automation.webp", [
      { location: "Homepage Hero Slide 2", url: "/assets/division-ai-automation.webp" },
      { location: "Database Division", url: "/assets/service-performance.webp" },
    ]);
    expect(refs).toEqual(["Homepage Hero Slide 2"]);
  });

  it("keeps default navigation and footer configs clean and valid", () => {
    expect(DEFAULT_NAV_CONFIG.length).toBeGreaterThanOrEqual(6);
    expect(DEFAULT_FOOTER_CONFIG.columns.length).toBeGreaterThanOrEqual(2);
    expect(DEFAULT_FOOTER_CONFIG.contactEmail).toContain("@");
  });

  it("allows only public-safe content.published events to anonymous SSE clients", () => {
    expect(isPublicSafeEvent("content.published")).toBe(true);
    expect(isPublicSafeEvent("content.updated")).toBe(false);
    expect(isPublicSafeEvent("lead.created")).toBe(false);
  });
});
