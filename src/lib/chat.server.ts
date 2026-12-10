import { demoAnswer, services, solutions } from "./demo-data";
import { readPublishedKnowledgeCorpus } from "../db/repositories/knowledge.repository";
import { isDevLocalMode, readDevCollections } from "./dev-local-store.server";
import { getDb } from "../db/client.server";
import { chatLogs } from "../db/schema";
import { desc } from "drizzle-orm";

export type ChatTurn = {
  role: "user" | "assistant";
  text: string;
};

export type RagSource = {
  title: string;
  url: string;
};

export type ChatReply = {
  reply: string;
  mode: "live" | "rag-local";
  provider?: "gemini" | "openai";
  sources: RagSource[];
};

type RagDoc = {
  id: string;
  kind: string;
  title: string;
  url: string;
  text: string;
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "that",
  "the",
  "their",
  "this",
  "to",
  "us",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "with",
  "you",
  "your",
]);

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/** Build a retrieval corpus from all published PostgreSQL CMS collections and core site pages. */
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
      text: "Unity Database Group, LLC — Unified Data. Unlimited Possibilities. Office location: 2004 State Room Dr., Stafford, VA 22554. We specialize in database consulting, database performance, data security, reporting & insights, cloud readiness, and ongoing DBA support across SQL Server, Oracle, PostgreSQL, MySQL, AWS, Azure, and Google Cloud.",
    },
    {
      id: "how-we-work",
      kind: "Process",
      title: "How We Work (4-Step Process)",
      url: "/how-we-work",
      text: "Our 4-step engagement process: 01 Discover (listen to priorities and assess current environment), 02 Plan (develop a clear practical roadmap), 03 Deliver (specialists work alongside your team to implement), 04 Support (stay engaged to keep systems healthy and moving forward).",
    },
    {
      id: "contact-page",
      kind: "Contact",
      title: "Contact & Consultation",
      url: "/contact",
      text: "Schedule a consultation or get in touch via /contact. Office address: 2004 State Room Dr., Stafford, VA 22554.",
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

/** Rank and retrieve the top-k most relevant documents for a user query. */
export function retrieveRelevantDocs(query: string, corpus: RagDoc[], k = 4): RagDoc[] {
  const terms = tokenize(query);
  if (terms.length === 0) return corpus.slice(0, k);
  const lowerQuery = query.toLowerCase();

  const scored = corpus.map((doc) => {
    const titleLower = doc.title.toLowerCase();
    const textLower = doc.text.toLowerCase();
    let score = 0;

    if (titleLower.includes(lowerQuery)) score += 8;
    if (textLower.includes(lowerQuery)) score += 4;

    for (const term of terms) {
      if (titleLower.includes(term)) score += 4;
      const matches = textLower.split(term).length - 1;
      if (matches > 0) score += Math.min(matches, 3) * 1.5;
    }

    return { doc, score };
  });

  return scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((entry) => entry.doc);
}

function buildRagPrompt(retrieved: RagDoc[]): string {
  const contextBlock = retrieved
    .map((d, i) => `[${i + 1}] (${d.kind}) ${d.title} [${d.url}]\n${d.text}`)
    .join("\n\n");

  return [
    "You are the Unity AI RAG Assistant for Unity Database Group, LLC.",
    'Slogan: "Unified Data. Unlimited Possibilities."',
    "Answer the user's question using ONLY the retrieved context below. Be concise, accurate, and helpful.",
    "Do not invent pricing, guarantees, or unverified metrics. If the context does not cover something, suggest contacting our team at /contact.",
    "",
    "Retrieved Context:",
    contextBlock,
  ].join("\n");
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  history: ChatTurn[],
  message: string,
): Promise<string | null> {
  const model = process.env["GEMINI_MODEL"] ?? "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...history.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text }],
    })),
    { role: "user", parts: [{ text: message }] },
  ];

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 400 },
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

async function callOpenAI(
  apiKey: string,
  systemPrompt: string,
  history: ChatTurn[],
  message: string,
): Promise<string | null> {
  const model = process.env["OPENAI_MODEL"] ?? "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 400,
      messages: [
        { role: "system", content: systemPrompt },
        ...history.slice(-8).map((m) => ({ role: m.role, content: m.text })),
        { role: "user", content: message },
      ],
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content?.trim() || null;
}

/** RAG agent: retrieves top matching CMS documents, generates grounded reply, and returns source citations. */
export async function generateChatReply(
  message: string,
  history: ChatTurn[] = [],
): Promise<ChatReply> {
  const trimmed = message.trim();
  if (!trimmed) {
    return {
      reply: "Please enter a question about our database or cloud consulting services.",
      mode: "rag-local",
      sources: [],
    };
  }

  const corpus = await buildRagCorpus();
  const retrieved = retrieveRelevantDocs(trimmed, corpus, 4);
  const sources: RagSource[] = [];
  const seenUrls = new Set<string>();
  for (const doc of retrieved) {
    if (!seenUrls.has(doc.url)) {
      seenUrls.add(doc.url);
      sources.push({ title: doc.title, url: doc.url });
    }
  }

  const contextDocs = retrieved.length > 0 ? retrieved : corpus.slice(0, 3);
  const systemPrompt = buildRagPrompt(contextDocs);
  const geminiKey = process.env["GEMINI_API_KEY"];
  const openaiKey = process.env["OPENAI_API_KEY"];
  let errorMessage = "";

  async function logChat(mode: "live" | "rag-local", provider: string, srcCount: number) {
    if (isDevLocalMode()) return;
    try {
      await getDb()
        .insert(chatLogs)
        .values({
          query: trimmed.slice(0, 500),
          mode,
          provider,
          sourcesCount: srcCount,
          errorMessage,
        });
    } catch {
      // Never block user chat responses if logging fails.
    }
  }

  try {
    if (geminiKey) {
      const reply = await callGemini(geminiKey, systemPrompt, history, trimmed);
      if (reply) {
        await logChat("live", "gemini", sources.length);
        return { reply, mode: "live", provider: "gemini", sources };
      }
    }
    if (openaiKey) {
      const reply = await callOpenAI(openaiKey, systemPrompt, history, trimmed);
      if (reply) {
        await logChat("live", "openai", sources.length);
        return { reply, mode: "live", provider: "openai", sources };
      }
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Provider error";
    console.error("RAG AI provider error, falling back to local retrieval:", err);
  }

  if (retrieved.length > 0) {
    const primary = retrieved[0]!;
    const secondary = retrieved[1];
    const synthesized = secondary
      ? `${primary.title}: ${primary.text} We can also help with ${secondary.title.toLowerCase()} — visit our Contact page to discuss your environment.`
      : `${primary.title}: ${primary.text}`;
    await logChat("rag-local", "local", sources.length);
    return { reply: synthesized, mode: "rag-local", sources };
  }

  await logChat("rag-local", "local", 1);
  return {
    reply: demoAnswer(trimmed, []),
    mode: "rag-local",
    sources: [{ title: "Services", url: "/services" }],
  };
}

/** Admin RAG playground diagnostics: returns corpus size, retrieved docs, and generated reply. */
export async function inspectRagQuery(query: string) {
  const corpus = await buildRagCorpus();
  const retrieved = retrieveRelevantDocs(query, corpus, 4);
  const reply = await generateChatReply(query, []);
  return {
    corpusCount: corpus.length,
    retrieved: retrieved.map((d) => ({ id: d.id, kind: d.kind, title: d.title, url: d.url })),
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
