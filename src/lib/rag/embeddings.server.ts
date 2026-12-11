export type EmbeddingConfig = {
  provider: "local" | "gemini" | "openai";
  model: string;
  dimensions: number;
  batchSize?: number;
  timeoutMs?: number;
};

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/** Deterministic local n-gram + token projection embedding for zero-dependency vector similarity. */
export function localHashEmbedding(text: string, dimensions = 128): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const clean = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const tokens = clean.split(/\s+/).filter((t) => t.length > 1);
  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dimensions;
    const sign = h % 2 === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign * 1.5;

    for (let i = 0; i <= token.length - 3; i++) {
      const tri = token.slice(i, i + 3);
      let th = 5381;
      for (let j = 0; j < tri.length; j++) th = Math.imul(th, 33) ^ tri.charCodeAt(j);
      const tIdx = Math.abs(th) % dimensions;
      vec[tIdx] = (vec[tIdx] ?? 0) + 0.5;
    }
  }
  return l2Normalize(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

async function callGeminiEmbedding(
  text: string,
  model: string,
  timeoutMs: number,
): Promise<number[] | null> {
  const apiKey = process.env["GEMINI_API_KEY"];
  if (!apiKey) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ content: { parts: [{ text }] } }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { embedding?: { values?: number[] } };
  return json.embedding?.values ?? null;
}

async function callOpenAIEmbedding(
  texts: string[],
  model: string,
  timeoutMs: number,
): Promise<number[][] | null> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) return null;
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ model, input: texts }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { embedding: number[] }[] };
  return json.data?.map((d) => d.embedding) ?? null;
}

export async function embedTexts(
  texts: string[],
  config: EmbeddingConfig,
): Promise<{ vectors: number[][]; model: string; dimensions: number }> {
  const timeoutMs = config.timeoutMs ?? 12000;
  if (texts.length === 0) {
    return { vectors: [], model: config.model, dimensions: config.dimensions };
  }

  if (config.provider === "openai" && process.env["OPENAI_API_KEY"]) {
    const batchSize = Math.max(1, config.batchSize ?? 16);
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const res = await callOpenAIEmbedding(batch, config.model, timeoutMs);
      if (!res) break;
      out.push(...res);
    }
    if (out.length === texts.length && out[0]) {
      return { vectors: out, model: config.model, dimensions: out[0].length };
    }
  }

  if (config.provider === "gemini" && process.env["GEMINI_API_KEY"]) {
    const out: number[][] = [];
    for (const t of texts) {
      const vec = await callGeminiEmbedding(t, config.model, timeoutMs);
      if (!vec) break;
      out.push(vec);
    }
    if (out.length === texts.length && out[0]) {
      return { vectors: out, model: config.model, dimensions: out[0].length };
    }
  }

  const dims = Math.max(32, Math.min(512, config.dimensions || 128));
  return {
    vectors: texts.map((t) => localHashEmbedding(t, dims)),
    model: "unity-lexical-hash-v1",
    dimensions: dims,
  };
}
