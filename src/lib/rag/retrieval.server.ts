import { and, eq, sql } from "drizzle-orm";
import { getDb, getPgPool } from "../../db/client.server";
import { chatbotChunks, chatbotKnowledgeSources } from "../../db/schema";
import { cosineSimilarity, embedTexts, type EmbeddingConfig } from "./embeddings.server";

export type RetrievedChunk = {
  chunkId: string;
  sourceId: string;
  sourceType: string;
  sourceTitle: string;
  sourceUrl: string;
  content: string;
  excerpt: string;
  score: number;
  vectorScore: number;
  keywordScore: number;
};

export type HybridSearchOptions = {
  query: string;
  topK: number;
  searchMode: "hybrid" | "vector" | "keyword";
  vectorWeight: number;
  keywordWeight: number;
  rerankEnabled: boolean;
  embeddingConfig: EmbeddingConfig;
};

/**
 * Hybrid Retrieval over PostgreSQL:
 * - Strict publication & enabled-source filtering (unpublished or disabled sources are excluded immediately)
 * - Vector cosine similarity over compatible embedding model chunks
 * - PostgreSQL GIN-indexed tsvector full-text search
 * - Reciprocal Rank Fusion (RRF) + optional title/phrase rerank
 */
export async function hybridRetrieve(opts: HybridSearchOptions): Promise<RetrievedChunk[]> {
  const db = getDb();
  const pool = getPgPool();
  const topK = Math.max(1, Math.min(20, opts.topK));
  const query = opts.query.trim();
  if (!query) return [];

  const rows = await db
    .select({
      chunkId: chatbotChunks.id,
      sourceId: chatbotChunks.sourceId,
      sourceType: chatbotChunks.sourceType,
      sourceTitle: chatbotChunks.sourceTitle,
      canonicalUrl: chatbotChunks.canonicalUrl,
      content: chatbotChunks.content,
      embeddingModel: chatbotChunks.embeddingModel,
      embeddingDimensions: chatbotChunks.embeddingDimensions,
      embeddingJson: chatbotChunks.embeddingJson,
    })
    .from(chatbotChunks)
    .innerJoin(chatbotKnowledgeSources, eq(chatbotChunks.sourceId, chatbotKnowledgeSources.id))
    .where(
      and(
        eq(chatbotChunks.status, "Published"),
        eq(chatbotKnowledgeSources.status, "Published"),
        eq(chatbotKnowledgeSources.enabled, true),
      ),
    );

  if (rows.length === 0) return [];

  const ftsScores = new Map<string, number>();
  if (opts.searchMode !== "vector") {
    try {
      const ftsRes = await pool.query<{ id: string; rank: number }>(
        `SELECT c.id, ts_rank_cd(c.search_tsv, plainto_tsquery('english', $1))::float8 AS rank
         FROM chatbot_chunks c
         INNER JOIN chatbot_knowledge_sources s ON s.id = c.source_id
         WHERE c.status = 'Published'
           AND s.status = 'Published'
           AND s.enabled = true
           AND c.search_tsv @@ plainto_tsquery('english', $1)
         ORDER BY rank DESC
         LIMIT $2`,
        [query, Math.max(20, topK * 4)],
      );
      for (const r of ftsRes.rows) {
        ftsScores.set(r.id, r.rank);
      }
    } catch {
      // Fallback lexical match if search_tsv is unavailable in a custom test DB
      const terms = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 2);
      for (const row of rows) {
        const hay = `${row.sourceTitle} ${row.content}`.toLowerCase();
        const hits = terms.filter((t) => hay.includes(t)).length;
        if (hits > 0) ftsScores.set(row.chunkId, hits / Math.max(1, terms.length));
      }
    }
  }

  const vecScores = new Map<string, number>();
  if (opts.searchMode !== "keyword") {
    const embedded = await embedTexts([query], opts.embeddingConfig);
    const queryVec = embedded.vectors[0] ?? [];
    for (const row of rows) {
      if (
        row.embeddingJson.length > 0 &&
        row.embeddingDimensions === embedded.dimensions &&
        row.embeddingModel === embedded.model
      ) {
        vecScores.set(row.chunkId, cosineSimilarity(queryVec, row.embeddingJson));
      } else if (row.embeddingJson.length === queryVec.length && queryVec.length > 0) {
        vecScores.set(row.chunkId, cosineSimilarity(queryVec, row.embeddingJson));
      }
    }
  }

  const vecRanked = [...rows]
    .sort((a, b) => (vecScores.get(b.chunkId) ?? 0) - (vecScores.get(a.chunkId) ?? 0))
    .map((r) => r.chunkId);
  const kwRanked = [...rows]
    .filter((r) => (ftsScores.get(r.chunkId) ?? 0) > 0)
    .sort((a, b) => (ftsScores.get(b.chunkId) ?? 0) - (ftsScores.get(a.chunkId) ?? 0))
    .map((r) => r.chunkId);

  const vecRankMap = new Map(vecRanked.map((id, idx) => [id, idx + 1]));
  const kwRankMap = new Map(kwRanked.map((id, idx) => [id, idx + 1]));
  const kRrf = 60;
  const qLower = query.toLowerCase();

  const scored: RetrievedChunk[] = rows.map((row) => {
    const vRank = vecRankMap.get(row.chunkId);
    const kRank = kwRankMap.get(row.chunkId);
    const vScore = vecScores.get(row.chunkId) ?? 0;
    const kScore = ftsScores.get(row.chunkId) ?? 0;

    let rrf = 0;
    if (opts.searchMode !== "keyword" && vRank) {
      rrf += opts.vectorWeight * (1 / (kRrf + vRank));
    }
    if (opts.searchMode !== "vector" && kRank) {
      rrf += opts.keywordWeight * (1 / (kRrf + kRank));
    }

    if (opts.rerankEnabled) {
      const titleLower = row.sourceTitle.toLowerCase();
      if (titleLower.includes(qLower) || qLower.includes(titleLower)) {
        rrf += 0.015;
      }
      if (row.sourceType === "faq" && kScore > 0) {
        rrf += 0.005;
      }
    }

    return {
      chunkId: row.chunkId,
      sourceId: row.sourceId,
      sourceType: row.sourceType,
      sourceTitle: row.sourceTitle,
      sourceUrl: row.canonicalUrl || "/services",
      content: row.content,
      excerpt: row.content.slice(0, 220),
      score: Number(rrf.toFixed(6)),
      vectorScore: Number(vScore.toFixed(4)),
      keywordScore: Number(kScore.toFixed(4)),
    };
  });

  const filtered = scored
    .filter((item) => item.vectorScore > 0.04 || item.keywordScore > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  if (filtered.length > 0) return filtered;
  return scored.sort((a, b) => b.score - a.score).slice(0, Math.min(3, topK));
}

export async function getChunkStatsByModel() {
  const db = getDb();
  return db
    .select({
      embeddingModel: chatbotChunks.embeddingModel,
      embeddingDimensions: chatbotChunks.embeddingDimensions,
      count: sql<number>`count(*)::int`,
    })
    .from(chatbotChunks)
    .groupBy(chatbotChunks.embeddingModel, chatbotChunks.embeddingDimensions);
}
