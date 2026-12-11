import { createHash } from "node:crypto";

export function normalizeText(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export type TextChunk = {
  index: number;
  content: string;
  contentHash: string;
};

/** Split normalized text into overlapping chunks suitable for retrieval and token budgets. */
export function chunkText(rawText: string, maxChars = 900, overlap = 120): TextChunk[] {
  const text = normalizeText(rawText);
  if (!text) return [];
  if (text.length <= maxChars) {
    return [{ index: 0, content: text, contentHash: sha256(text) }];
  }

  const chunks: TextChunk[] = [];
  let start = 0;
  let index = 0;
  const safeOverlap = Math.min(overlap, Math.floor(maxChars / 3));

  while (start < text.length) {
    let end = Math.min(text.length, start + maxChars);
    if (end < text.length) {
      const sentenceBreak = text.lastIndexOf(". ", end);
      const lineBreak = text.lastIndexOf("\n", end);
      const spaceBreak = text.lastIndexOf(" ", end);
      const bestBreak = Math.max(sentenceBreak + 1, lineBreak, spaceBreak);
      if (bestBreak > start + Math.floor(maxChars * 0.5)) {
        end = bestBreak;
      }
    }
    const slice = text.slice(start, end).trim();
    if (slice) {
      chunks.push({ index, content: slice, contentHash: sha256(slice) });
      index += 1;
    }
    if (end >= text.length) break;
    start = Math.max(start + 1, end - safeOverlap);
  }

  return chunks;
}
