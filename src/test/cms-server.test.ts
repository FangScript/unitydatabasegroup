import { describe, expect, it, vi } from "vitest";
import { buildRagCorpus, generateChatReply, retrieveRelevantDocs } from "@/lib/chat.server";

vi.mock("@/db/repositories/knowledge.repository", () => ({
  readPublishedKnowledgeCorpus: async () => ({
    services: [
      {
        id: "database-performance",
        title: "Database Performance",
        description: "Identify and resolve bottlenecks, optimize queries and ensure reliability.",
      },
      {
        id: "cloud-readiness",
        title: "Cloud Readiness",
        description: "Assess, plan and execute cloud migration for scalability.",
      },
    ],
    caseStudies: [],
    blogPosts: [],
    knowledge: [
      {
        id: "services",
        question: "What services does Unity offer?",
        answer:
          "Unity offers database performance, security, reporting, cloud readiness, and DBA support.",
      },
    ],
  }),
}));

describe("Phase 3/4A RAG agent over repository", () => {
  it("retrieves relevant published documents and returns grounded reply with citations", async () => {
    const corpus = await buildRagCorpus();
    const hits = retrieveRelevantDocs("cloud migration readiness", corpus, 3);
    expect(hits.some((d) => d.url.includes("cloud-readiness"))).toBe(true);

    const res = await generateChatReply("How can you help with database performance?");
    expect(res.mode).toBe("rag-local");
    expect(res.reply.length).toBeGreaterThan(20);
    expect(res.sources.length).toBeGreaterThan(0);
  });
});
