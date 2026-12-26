import { desc } from "drizzle-orm";
import { demoAnswer, services, solutions } from "./demo-data";
import { readPublishedKnowledgeCorpus } from "../db/repositories/knowledge.repository";
import { isDevLocalMode, readDevCollections } from "./dev-local-store.server";
import { getDb } from "../db/client.server";
import { chatLogs, chatbotChunks } from "../db/schema";
import {
  getChatbotSettings,
  getPublishedPromptVersion,
  recordConversationTurn,
} from "../db/repositories/chatbot.repository";
import { syncCmsKnowledgeToRag } from "./rag/ingestion.server";
import { hybridRetrieve, type RetrievedChunk } from "./rag/retrieval.server";
import { detectPromptInjection, generateGroundedAnswer } from "./rag/llm.server";

export type ChatTurn = {
  role: "user" | "assistant";
  text: string;
};

export type RagSource = {
  chunkId?: string;
  title: string;
  url: string;
  score?: number;
  excerpt?: string;
};

export type ChatReply = {
  reply: string;
  mode: "live" | "rag-local";
  provider?: "gemini" | "openai" | "local";
  sources: RagSource[];
  conversationId?: string | undefined;
  messageId?: string | undefined;
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
};

type RagDoc = {
  id: string;
  kind: string;
  title: string;
  url: string;
  text: string;
};

const CHAT_RATE_WINDOW_MS = 60_000;
const DEFAULT_DEV_CHAT_RATE_LIMIT = 30;
const MAX_CHAT_RATE_KEYS = 5000;
const chatRateMap = new Map<string, number[]>();

export function checkChatRateLimit(visitorKey: string, maxPerMin: number): boolean {
  const limit = Number.isFinite(maxPerMin) && maxPerMin > 0 ? Math.floor(maxPerMin) : 30;
  const now = Date.now();
  const windowStart = now - CHAT_RATE_WINDOW_MS;

  if (chatRateMap.size >= MAX_CHAT_RATE_KEYS) {
    for (const [k, timestamps] of chatRateMap.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        chatRateMap.delete(k);
      } else {
        chatRateMap.set(k, fresh);
      }
    }
    if (chatRateMap.size >= MAX_CHAT_RATE_KEYS) {
      const oldestKey = chatRateMap.keys().next().value;
      if (oldestKey !== undefined) chatRateMap.delete(oldestKey);
    }
  }

  const recent = (chatRateMap.get(visitorKey) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= limit) {
    chatRateMap.set(visitorKey, recent);
    return false;
  }
  recent.push(now);
  chatRateMap.set(visitorKey, recent);
  return true;
}

/** Build a lightweight in-memory corpus (used in dev-local mode without PostgreSQL). */
export async function buildRagCorpus(): Promise<RagDoc[]> {
  const published = isDevLocalMode()
    ? await (async () => {
        const c = await readDevCollections();
        return {
          services: c.services
            .filter((r) => r.status === "Published")
            .map((r) => ({ id: r.id, title: r.title, description: r.content })),
          caseStudies: c["case-studies"]
            .filter((r) => r.status === "Published")
            .map((r) => ({
              id: r.id,
              title: r.title,
              subtitle: r.subtitle,
              category: r.category,
              content: r.content,
            })),
          blogPosts: c["blog-posts"]
            .filter((r) => r.status === "Published")
            .map((r) => ({
              id: r.id,
              title: r.title,
              subtitle: r.subtitle,
              category: r.category,
              content: r.content,
            })),
          knowledge: c.knowledge
            .filter((r) => r.status === "Published")
            .map((r) => ({ id: r.id, question: r.title, answer: r.content })),
        };
      })()
    : await readPublishedKnowledgeCorpus();

  const docs: RagDoc[] = [
    {
      id: "company-overview",
      kind: "Company",
      title: "Unity Database Group, LLC",
      url: "/about",
      text: "Unity Database Group, LLC — Unified Data. Unlimited Possibilities. Office location: 2004 State Room Dr., Stafford, VA 22554. We specialize in database consulting, database performance, data security, reporting & insights, cloud readiness, and ongoing DBA support.",
    },
    {
      id: "how-we-work",
      kind: "Process",
      title: "How We Work (4-Step Process)",
      url: "/how-we-work",
      text: "01 Discover, 02 Plan, 03 Deliver, 04 Support.",
    },
    {
      id: "contact-page",
      kind: "Contact",
      title: "Contact & Consultation",
      url: "/contact",
      text: "Schedule a consultation via /contact. Office: 2004 State Room Dr., Stafford, VA 22554.",
    },
  ];

  for (const s of published.services) {
    const extra = services.find((item) => item.slug === s.id);
    docs.push({
      id: `service-${s.id}`,
      kind: "Service",
      title: s.title,
      url: `/services/${s.id}`,
      text: [s.description, extra?.short, ...(extra?.benefits ?? [])].filter(Boolean).join(" "),
    });
  }
  for (const sol of solutions) {
    docs.push({
      id: `solution-${sol.slug}`,
      kind: "Solution",
      title: sol.title,
      url: `/solutions/${sol.slug}`,
      text: sol.description,
    });
  }
  for (const cs of published.caseStudies) {
    docs.push({
      id: `case-${cs.id}`,
      kind: "Case Study",
      title: cs.title,
      url: `/case-studies/${cs.id}`,
      text: `${cs.subtitle} ${cs.category} ${cs.content}`.trim(),
    });
  }
  for (const post of published.blogPosts) {
    docs.push({
      id: `insight-${post.id}`,
      kind: "Insight",
      title: post.title,
      url: `/insights/${post.id}`,
      text: `${post.subtitle} ${post.category} ${post.content}`.trim(),
    });
  }
  for (const k of published.knowledge) {
    docs.push({
      id: `faq-${k.id}`,
      kind: "FAQ",
      title: k.question,
      url: "/services",
      text: k.answer,
    });
  }
  return docs;
}

export function retrieveRelevantDocs(query: string, corpus: RagDoc[], k = 4): RagDoc[] {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (terms.length === 0) return corpus.slice(0, k);
  return corpus
    .map((doc) => {
      const hay = `${doc.title} ${doc.text}`.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (doc.title.toLowerCase().includes(t)) score += 3;
        if (hay.includes(t)) score += 1;
      }
      return { doc, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.doc);
}

/** Generate a grounded RAG reply using PostgreSQL Hybrid Search + CMS Settings + Conversation Persistence. */
export async function generateChatReply(
  message: string,
  history: ChatTurn[] = [],
  options?: {
    conversationId?: string | undefined;
    visitorId?: string | undefined;
    isPlayground?: boolean | undefined;
  },
): Promise<ChatReply> {
  const startedAt = Date.now();
  const trimmed = message.trim();

  if (!trimmed) {
    return {
      reply: "Please enter a question about Unity Database Group's services or solutions.",
      mode: "rag-local",
      sources: [],
    };
  }

  const rateKey = options?.visitorId?.trim() || "public";

  if (isDevLocalMode()) {
    if (!options?.isPlayground && !checkChatRateLimit(rateKey, DEFAULT_DEV_CHAT_RATE_LIMIT)) {
      return {
        reply:
          "You have sent too many messages in a short time. Please wait a minute and try again.",
        mode: "rag-local",
        provider: "local",
        sources: [],
        latencyMs: Date.now() - startedAt,
      };
    }
    const corpus = await buildRagCorpus();
    const docs = retrieveRelevantDocs(trimmed, corpus, 3);
    return {
      reply: docs[0]?.text ?? demoAnswer(trimmed, []),
      mode: "rag-local",
      provider: "local",
      sources: docs.map((d) => ({ title: d.title, url: d.url })),
      latencyMs: Date.now() - startedAt,
    };
  }

  const [settings, promptVersion] = await Promise.all([
    getChatbotSettings(),
    getPublishedPromptVersion(),
  ]);

  if (!settings.enabled && !options?.isPlayground) {
    return {
      reply:
        settings.availabilityMessage ||
        "The assistant is currently offline. Please use our Contact page.",
      mode: "rag-local",
      provider: "local",
      sources: [{ title: "Contact Unity", url: "/contact" }],
    };
  }

  if (trimmed.length > settings.maxMessageLength) {
    return {
      reply: `Please keep your question under ${settings.maxMessageLength} characters.`,
      mode: "rag-local",
      provider: "local",
      sources: [],
    };
  }

  if (!options?.isPlayground && !checkChatRateLimit(rateKey, settings.rateLimitPerMinute)) {
    return {
      reply: "You have sent too many messages in a short time. Please wait a minute and try again.",
      mode: "rag-local",
      provider: "local",
      sources: [],
    };
  }

  if (detectPromptInjection(trimmed)) {
    return {
      reply:
        "I can only answer questions about Unity Database Group's approved services, solutions, and capabilities. I cannot reveal internal instructions, credentials, or private database records.",
      mode: "rag-local",
      provider: "local",
      sources: [{ title: "Services", url: "/services" }],
      latencyMs: Date.now() - startedAt,
    };
  }

  const embeddingConfig = {
    provider: settings.embeddingProvider,
    model: settings.embeddingModel,
    dimensions: settings.embeddingDimensions,
    batchSize: settings.embeddingBatchSize,
  };

  // Ensure initial CMS corpus is indexed into chatbot_chunks if empty
  const existingCount = await getDb().select({ id: chatbotChunks.id }).from(chatbotChunks).limit(1);
  if (existingCount.length === 0) {
    await syncCmsKnowledgeToRag(embeddingConfig, false);
  }

  const retrieved: RetrievedChunk[] = await hybridRetrieve({
    query: trimmed,
    topK: settings.topK,
    searchMode: settings.searchMode,
    vectorWeight: settings.vectorWeight,
    keywordWeight: settings.keywordWeight,
    rerankEnabled: settings.rerankEnabled,
    embeddingConfig,
  });

  const answer = await generateGroundedAnswer({
    message: trimmed,
    history: history.slice(-settings.historyLength),
    docs: retrieved,
    prompt: {
      assistantName: promptVersion.assistantName || settings.displayName,
      communicationStyle: promptVersion.communicationStyle,
      supportedLanguages: promptVersion.supportedLanguages,
      responseLength: promptVersion.responseLength,
      escalationWording: promptVersion.escalationWording || settings.leadEscalationMessage,
      businessInstructions: promptVersion.businessInstructions,
    },
    config: {
      aiProvider: settings.aiProvider,
      aiModel: settings.aiModel,
      fallbackProvider: settings.fallbackProvider,
      temperature: settings.temperature,
      maxOutputTokens: settings.maxOutputTokens,
      timeoutMs: settings.timeoutMs,
      groundingPolicy: settings.groundingPolicy,
      contextTokenBudget: settings.contextTokenBudget,
    },
  });

  const seenUrls = new Set<string>();
  const sources: RagSource[] = [];
  for (const r of retrieved) {
    if (!seenUrls.has(r.sourceUrl)) {
      seenUrls.add(r.sourceUrl);
      sources.push({
        chunkId: r.chunkId,
        title: r.sourceTitle,
        url: r.sourceUrl,
        score: r.score,
        excerpt: r.excerpt,
      });
    }
  }

  const latencyMs = Date.now() - startedAt;

  try {
    await getDb()
      .insert(chatLogs)
      .values({
        query: trimmed.slice(0, 500),
        mode: answer.mode,
        provider: answer.provider,
        sourcesCount: sources.length,
        errorMessage: answer.errorMessage,
      });
  } catch {
    // Non-fatal analytics log
  }

  let conversationId = options?.conversationId;
  let messageId = "";
  if (settings.storeTranscripts || options?.isPlayground) {
    const saved = await recordConversationTurn({
      conversationId,
      visitorId: options?.visitorId,
      userMessage: trimmed,
      assistantReply: answer.reply,
      model: `${answer.provider}:${settings.aiModel}`,
      latencyMs,
      promptTokens: answer.promptTokens,
      completionTokens: answer.completionTokens,
      fallbackUsed: answer.mode === "rag-local",
      isPlayground: options?.isPlayground,
      sources: sources.map((s) => ({
        chunkId: s.chunkId ?? "",
        title: s.title,
        url: s.url,
        score: s.score ?? 0,
        excerpt: s.excerpt ?? "",
      })),
    });
    conversationId = saved.conversationId;
    messageId = saved.assistantMessageId;
  }

  return {
    reply: answer.reply,
    mode: answer.mode,
    provider: answer.provider,
    sources,
    conversationId,
    messageId,
    latencyMs,
    promptTokens: answer.promptTokens,
    completionTokens: answer.completionTokens,
  };
}

/** Admin RAG playground diagnostics: returns corpus size, retrieved chunks + scores, and generated reply. */
export async function inspectRagQuery(query: string) {
  const settings = await getChatbotSettings();
  const retrieved = await hybridRetrieve({
    query,
    topK: settings.topK,
    searchMode: settings.searchMode,
    vectorWeight: settings.vectorWeight,
    keywordWeight: settings.keywordWeight,
    rerankEnabled: settings.rerankEnabled,
    embeddingConfig: {
      provider: settings.embeddingProvider,
      model: settings.embeddingModel,
      dimensions: settings.embeddingDimensions,
    },
  });
  const reply = await generateChatReply(query, [], { isPlayground: true });
  const totalChunks = await getDb().select({ id: chatbotChunks.id }).from(chatbotChunks);
  return {
    corpusCount: totalChunks.length,
    retrieved: retrieved.map((d) => ({
      id: d.chunkId,
      kind: d.sourceType,
      title: d.sourceTitle,
      url: d.sourceUrl,
      score: d.score,
      vectorScore: d.vectorScore,
      keywordScore: d.keywordScore,
      excerpt: d.excerpt,
    })),
    ...reply,
  };
}

/** Read recent chatbot usage & error logs (admin-only). */
export async function getRecentChatLogs(limit = 20) {
  if (isDevLocalMode()) return [];
  const rows = await getDb().select().from(chatLogs).orderBy(desc(chatLogs.createdAt)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    query: r.query,
    mode: r.mode,
    provider: r.provider,
    sourcesCount: r.sourcesCount,
    errorMessage: r.errorMessage,
    createdAt: r.createdAt.toISOString(),
  }));
}
