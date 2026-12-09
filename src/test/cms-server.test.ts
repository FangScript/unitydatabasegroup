import { describe, expect, it } from "vitest";
import {
  ADMIN_EMAIL,
  createSessionToken,
  verifyAdminCredentials,
  verifySessionToken,
} from "@/lib/cms-store.server";
import { buildRagCorpus, generateChatReply, retrieveRelevantDocs } from "@/lib/chat.server";

describe("Phase 2 CMS server auth", () => {
  it("verifies valid admin credentials case-insensitively on email", () => {
    expect(verifyAdminCredentials(ADMIN_EMAIL.toUpperCase(), "UnityAdmin2026!")).toBe(true);
    expect(verifyAdminCredentials(ADMIN_EMAIL, "wrong-password")).toBe(false);
    expect(verifyAdminCredentials("other@example.com", "UnityAdmin2026!")).toBe(false);
  });

  it("signs and verifies HMAC session tokens", () => {
    const token = createSessionToken(ADMIN_EMAIL);
    expect(verifySessionToken(token)).toBe(ADMIN_EMAIL);
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });
});

describe("Phase 3 RAG agent", () => {
  it("retrieves relevant CMS documents and returns grounded reply with citations", async () => {
    const corpus = await buildRagCorpus();
    const hits = retrieveRelevantDocs("cloud migration readiness", corpus, 3);
    expect(hits.some((d) => d.url.includes("cloud-readiness"))).toBe(true);

    const res = await generateChatReply("How can you help with database performance?");
    expect(res.mode).toBe("rag-local");
    expect(res.reply.length).toBeGreaterThan(20);
    expect(res.sources.length).toBeGreaterThan(0);
  });
});
