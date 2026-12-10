import { eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { blogPosts, caseStudies, knowledgeItems, services } from "../schema";

export type PublishedRagData = {
  services: { id: string; title: string; description: string }[];
  caseStudies: { id: string; title: string; subtitle: string; category: string; content: string }[];
  blogPosts: { id: string; title: string; subtitle: string; category: string; content: string }[];
  knowledge: { id: string; question: string; answer: string }[];
};

/** Read only Published content from PostgreSQL for the RAG corpus (Drafts are excluded). */
export async function readPublishedKnowledgeCorpus(
  db: UnityDb = getDb(),
): Promise<PublishedRagData> {
  const [serviceRows, caseRows, blogRows, knowledgeRows] = await Promise.all([
    db
      .select({ id: services.id, title: services.title, description: services.description })
      .from(services)
      .where(eq(services.status, "Published")),
    db
      .select({
        id: caseStudies.id,
        title: caseStudies.title,
        subtitle: caseStudies.subtitle,
        category: caseStudies.category,
        content: caseStudies.content,
      })
      .from(caseStudies)
      .where(eq(caseStudies.status, "Published")),
    db
      .select({
        id: blogPosts.id,
        title: blogPosts.title,
        subtitle: blogPosts.subtitle,
        category: blogPosts.category,
        content: blogPosts.content,
      })
      .from(blogPosts)
      .where(eq(blogPosts.status, "Published")),
    db
      .select({
        id: knowledgeItems.id,
        question: knowledgeItems.question,
        answer: knowledgeItems.answer,
      })
      .from(knowledgeItems)
      .where(eq(knowledgeItems.status, "Published")),
  ]);

  return {
    services: serviceRows,
    caseStudies: caseRows,
    blogPosts: blogRows,
    knowledge: knowledgeRows,
  };
}
