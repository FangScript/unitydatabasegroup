import { lookup } from "node:dns/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client.server";
import {
  blogPosts,
  caseStudies,
  chatbotChunks,
  chatbotDocuments,
  chatbotEmbeddingJobs,
  chatbotKnowledgeSources,
  knowledgeItems,
  pages,
  services as servicesTable,
} from "../../db/schema";
import { services as seedServices, solutions as seedSolutions } from "../demo-data";
import { chunkText, normalizeText, sha256 } from "./chunking.server";
import { embedTexts, type EmbeddingConfig } from "./embeddings.server";

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = new Set([".txt", ".md", ".pdf", ".docx"]);

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd")
  ) {
    return true;
  }
  const v4 = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  const parts = v4.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts as [number, number, number, number];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/** SSRF-safe URL validation blocking private/loopback/link-local hosts and non-HTTP schemes. */
export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are permitted.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Internal or local hostnames are blocked for security.");
  }
  if (isIP(host) && isPrivateIp(host)) {
    throw new Error("Private or loopback IP addresses are blocked.");
  }
  if (!isIP(host)) {
    const resolved = await lookup(host, { all: true }).catch(() => []);
    if (resolved.length === 0) {
      throw new Error(`Unable to resolve hostname "${host}".`);
    }
    if (resolved.some((r) => isPrivateIp(r.address))) {
      throw new Error("Target hostname resolves to a private or internal network address.");
    }
  }
  return parsed;
}

function extractDocxText(buffer: Buffer): string {
  // Minimal ZIP central-directory / local-header scanner for word/document.xml
  const xmlParts: string[] = [];
  let offset = 0;
  while (offset + 30 < buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) {
      offset += 1;
      continue;
    }
    const compression = buffer.readUInt16LE(offset + 8);
    const compSize = buffer.readUInt32LE(offset + 18);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const fileName = buffer.toString("utf8", nameStart, nameStart + nameLen);
    if (compSize > 0 && dataStart + compSize <= buffer.length && fileName === "word/document.xml") {
      const slice = buffer.subarray(dataStart, dataStart + compSize);
      const rawXml =
        compression === 8
          ? inflateRawSync(slice).toString("utf8")
          : compression === 0
            ? slice.toString("utf8")
            : "";
      if (rawXml) {
        xmlParts.push(
          rawXml
            .replace(/<\/w:p>/g, "\n")
            .replace(/<[^>]+>/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">"),
        );
      }
      break;
    }
    offset = Math.max(offset + 1, dataStart + compSize);
  }
  return normalizeText(xmlParts.join("\n"));
}

function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const segments: string[] = [];
  const tjMatches = raw.matchAll(/\(([^()\\]{2,200})\)\s*Tj/g);
  for (const m of tjMatches) {
    if (m[1]) segments.push(m[1]);
  }
  if (segments.length > 0) return normalizeText(segments.join(" "));
  // Fallback readable ASCII extraction for uncompressed PDFs
  const ascii = buffer
    .toString("utf8")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return ascii.slice(0, 100_000);
}

export function extractTextFromDocument(filename: string, buffer: Buffer): string {
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error(`Unsupported document type "${ext}". Allowed: .txt, .md, .pdf, .docx`);
  }
  if (ext === ".txt" || ext === ".md") {
    return normalizeText(buffer.toString("utf8"));
  }
  if (ext === ".docx") {
    const text = extractDocxText(buffer);
    if (!text) throw new Error("No readable text found in DOCX document.");
    return text;
  }
  const pdfText = extractPdfText(buffer);
  if (!pdfText) throw new Error("No readable text found in PDF document.");
  return pdfText;
}

export async function indexSourceChunks(params: {
  sourceId: string;
  sourceType: "cms" | "faq" | "document" | "url";
  title: string;
  url: string;
  status: string;
  enabled: boolean;
  text: string;
  embeddingConfig: EmbeddingConfig;
  forceReindex?: boolean;
}) {
  const db = getDb();
  const normalized = normalizeText(params.text);
  const contentHash = sha256(`${params.title}\n${params.url}\n${normalized}`);

  const existing = await db
    .select()
    .from(chatbotKnowledgeSources)
    .where(eq(chatbotKnowledgeSources.id, params.sourceId))
    .limit(1);

  const [job] = await db
    .insert(chatbotEmbeddingJobs)
    .values({
      sourceId: params.sourceId,
      jobType: params.forceReindex ? "reindex" : "sync",
      status: "Running",
      attempts: 1,
    })
    .returning();

  try {
    await db
      .insert(chatbotKnowledgeSources)
      .values({
        id: params.sourceId,
        sourceType: params.sourceType,
        title: params.title,
        url: params.url,
        status: params.status,
        enabled: params.enabled,
        contentHash,
      })
      .onConflictDoUpdate({
        target: chatbotKnowledgeSources.id,
        set: {
          sourceType: params.sourceType,
          title: params.title,
          url: params.url,
          status: params.status,
          enabled: params.enabled,
          contentHash,
          errorMessage: "",
          updatedAt: new Date(),
        },
      });

    if (params.status !== "Published" || !params.enabled) {
      await db
        .update(chatbotChunks)
        .set({ status: params.status, updatedAt: new Date() })
        .where(eq(chatbotChunks.sourceId, params.sourceId));
      if (job) {
        await db
          .update(chatbotEmbeddingJobs)
          .set({ status: "Completed", updatedAt: new Date() })
          .where(eq(chatbotEmbeddingJobs.id, job.id));
      }
      return { chunksCount: 0, skipped: false };
    }

    const existingChunks = await db
      .select({ id: chatbotChunks.id, model: chatbotChunks.embeddingModel })
      .from(chatbotChunks)
      .where(eq(chatbotChunks.sourceId, params.sourceId));

    const sameHash = existing[0]?.contentHash === contentHash;
    const sameModel = existingChunks.every((c) => c.model === params.embeddingConfig.model);
    if (!params.forceReindex && sameHash && sameModel && existingChunks.length > 0) {
      await db
        .update(chatbotChunks)
        .set({ status: "Published", updatedAt: new Date() })
        .where(eq(chatbotChunks.sourceId, params.sourceId));
      if (job) {
        await db
          .update(chatbotEmbeddingJobs)
          .set({
            status: "Completed",
            totalChunks: existingChunks.length,
            processedChunks: existingChunks.length,
            updatedAt: new Date(),
          })
          .where(eq(chatbotEmbeddingJobs.id, job.id));
      }
      return { chunksCount: existingChunks.length, skipped: true };
    }

    const chunks = chunkText(normalized);
    const embedded = await embedTexts(
      chunks.map((c) => `${params.title}\n${c.content}`),
      params.embeddingConfig,
    );

    await db.transaction(async (tx) => {
      await tx.delete(chatbotChunks).where(eq(chatbotChunks.sourceId, params.sourceId));
      if (chunks.length > 0) {
        await tx.insert(chatbotChunks).values(
          chunks.map((c, idx) => ({
            sourceId: params.sourceId,
            sourceType: params.sourceType,
            sourceTitle: params.title,
            canonicalUrl: params.url,
            chunkIndex: c.index,
            content: c.content,
            contentHash: c.contentHash,
            status: "Published",
            embeddingModel: embedded.model,
            embeddingDimensions: embedded.dimensions,
            embeddingJson: embedded.vectors[idx] ?? [],
          })),
        );
      }
      await tx
        .update(chatbotKnowledgeSources)
        .set({ lastIndexedAt: new Date(), updatedAt: new Date() })
        .where(eq(chatbotKnowledgeSources.id, params.sourceId));
    });

    if (job) {
      await db
        .update(chatbotEmbeddingJobs)
        .set({
          status: "Completed",
          totalChunks: chunks.length,
          processedChunks: chunks.length,
          updatedAt: new Date(),
        })
        .where(eq(chatbotEmbeddingJobs.id, job.id));
    }
    return { chunksCount: chunks.length, skipped: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Indexing failed";
    await db
      .update(chatbotKnowledgeSources)
      .set({ errorMessage: message, updatedAt: new Date() })
      .where(eq(chatbotKnowledgeSources.id, params.sourceId));
    if (job) {
      await db
        .update(chatbotEmbeddingJobs)
        .set({ status: "Failed", errorMessage: message, updatedAt: new Date() })
        .where(eq(chatbotEmbeddingJobs.id, job.id));
    }
    throw err;
  }
}

/** Sync all CMS content (services, solutions, pages, case studies, insights, FAQs) into RAG chunks. */
export async function syncCmsKnowledgeToRag(
  embeddingConfig: EmbeddingConfig,
  forceReindex = false,
) {
  const db = getDb();
  const [svcRows, csRows, postRows, pageRows, faqRows] = await Promise.all([
    db.select().from(servicesTable),
    db.select().from(caseStudies),
    db.select().from(blogPosts),
    db.select().from(pages),
    db.select().from(knowledgeItems),
  ]);

  const activeIds: string[] = ["cms:company-overview", "cms:how-we-work", "cms:contact-page"];

  const items: {
    sourceId: string;
    sourceType: "cms" | "faq";
    title: string;
    url: string;
    status: string;
    text: string;
  }[] = [
    {
      sourceId: "cms:company-overview",
      sourceType: "cms",
      title: "Unity Database Group, LLC",
      url: "/about",
      status: "Published",
      text: "Unity Database Group, LLC — Unified Data. Unlimited Possibilities. Office location: 2004 State Room Dr., Stafford, VA 22554. We specialize in database consulting, database performance, data security, reporting & insights, cloud readiness, and ongoing DBA support across SQL Server, Oracle, PostgreSQL, MySQL, AWS, Azure, and Google Cloud.",
    },
    {
      sourceId: "cms:how-we-work",
      sourceType: "cms",
      title: "How We Work (4-Step Process)",
      url: "/how-we-work",
      status: "Published",
      text: "Our 4-step engagement process: 01 Discover (listen to priorities and assess current environment), 02 Plan (develop a clear practical roadmap), 03 Deliver (specialists work alongside your team to implement), 04 Support (stay engaged to keep systems healthy and moving forward).",
    },
    {
      sourceId: "cms:contact-page",
      sourceType: "cms",
      title: "Contact & Consultation",
      url: "/contact",
      status: "Published",
      text: "Schedule a consultation or get in touch via /contact. Office address: 2004 State Room Dr., Stafford, VA 22554. Email: hello@unitydatabasegroup.com.",
    },
  ];

  for (const s of svcRows) {
    const id = `cms:service:${s.id}`;
    activeIds.push(id);
    const extra = seedServices.find((x) => x.slug === s.id);
    items.push({
      sourceId: id,
      sourceType: "cms",
      title: s.title,
      url: `/services/${s.id}`,
      status: s.status,
      text: [s.description, extra?.longDescription, ...(extra?.benefits ?? [])]
        .filter(Boolean)
        .join(" "),
    });
  }

  for (const sol of seedSolutions) {
    const id = `cms:solution:${sol.slug}`;
    activeIds.push(id);
    items.push({
      sourceId: id,
      sourceType: "cms",
      title: sol.title,
      url: `/solutions/${sol.slug}`,
      status: "Published",
      text: [sol.description, sol.longDescription, ...sol.benefits].filter(Boolean).join(" "),
    });
  }

  for (const cs of csRows) {
    const id = `cms:case:${cs.id}`;
    activeIds.push(id);
    items.push({
      sourceId: id,
      sourceType: "cms",
      title: cs.title,
      url: `/case-studies/${cs.id}`,
      status: cs.status,
      text: `${cs.subtitle} ${cs.category} ${cs.content}`,
    });
  }

  for (const p of postRows) {
    const id = `cms:post:${p.id}`;
    activeIds.push(id);
    items.push({
      sourceId: id,
      sourceType: "cms",
      title: p.title,
      url: `/insights/${p.id}`,
      status: p.status,
      text: `${p.subtitle} ${p.category} ${p.content}`,
    });
  }

  for (const pg of pageRows) {
    const id = `cms:page:${pg.id}`;
    activeIds.push(id);
    items.push({
      sourceId: id,
      sourceType: "cms",
      title: pg.title,
      url: pg.slug || "/",
      status: pg.status,
      text: pg.content,
    });
  }

  for (const faq of faqRows) {
    const id = `faq:${faq.id}`;
    activeIds.push(id);
    items.push({
      sourceId: id,
      sourceType: "faq",
      title: faq.question,
      url: "/services",
      status: faq.status,
      text: faq.answer,
    });
  }

  let indexed = 0;
  for (const item of items) {
    const res = await indexSourceChunks({
      ...item,
      enabled: item.status === "Published",
      embeddingConfig,
      forceReindex,
    });
    if (!res.skipped) indexed += 1;
  }

  // Disable any orphaned CMS/FAQ sources deleted from CMS
  const existingCms = await db
    .select({ id: chatbotKnowledgeSources.id })
    .from(chatbotKnowledgeSources)
    .where(inArray(chatbotKnowledgeSources.sourceType, ["cms", "faq"]));
  const toDisable = existingCms.map((r) => r.id).filter((id) => !activeIds.includes(id));
  if (toDisable.length > 0) {
    await db
      .update(chatbotKnowledgeSources)
      .set({ status: "Disabled", enabled: false, updatedAt: new Date() })
      .where(inArray(chatbotKnowledgeSources.id, toDisable));
    await db
      .update(chatbotChunks)
      .set({ status: "Disabled", updatedAt: new Date() })
      .where(inArray(chatbotChunks.sourceId, toDisable));
  }

  return { totalSources: items.length, reindexedSources: indexed };
}

export async function ingestDocumentUpload(params: {
  filename: string;
  mimeType: string;
  base64Data: string;
  uploadedBy: string;
  embeddingConfig: EmbeddingConfig;
}) {
  const db = getDb();
  const safeName = path.basename(params.filename).replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error(`Unsupported file extension "${ext}". Use .txt, .md, .pdf, or .docx.`);
  }
  const buffer = Buffer.from(params.base64Data, "base64");
  if (buffer.length === 0 || buffer.length > MAX_DOC_BYTES) {
    throw new Error("Document must be between 1 byte and 10 MB.");
  }

  const docsDir = path.resolve(process.cwd(), ".data", "chatbot-docs");
  await mkdir(docsDir, { recursive: true });
  const storedName = `${Date.now()}-${safeName}`;
  const storagePath = path.join(docsDir, storedName);
  await writeFile(storagePath, buffer);

  const sourceId = `doc:${storedName}`;
  await db.insert(chatbotKnowledgeSources).values({
    id: sourceId,
    sourceType: "document",
    title: safeName,
    url: "/services",
    status: "Published",
    syncMode: "manual",
    enabled: true,
  });

  const [docRow] = await db
    .insert(chatbotDocuments)
    .values({
      sourceId,
      filename: safeName,
      mimeType: params.mimeType || "application/octet-stream",
      fileSize: buffer.length,
      storagePath,
      status: "Processing",
      uploadedBy: params.uploadedBy,
    })
    .returning();

  try {
    const extracted = extractTextFromDocument(safeName, buffer);
    const result = await indexSourceChunks({
      sourceId,
      sourceType: "document",
      title: safeName,
      url: "/services",
      status: "Published",
      enabled: true,
      text: extracted,
      embeddingConfig: params.embeddingConfig,
      forceReindex: true,
    });
    if (docRow) {
      await db
        .update(chatbotDocuments)
        .set({
          extractedText: extracted.slice(0, 50_000),
          status: "Indexed",
          chunkCount: result.chunksCount,
          updatedAt: new Date(),
        })
        .where(eq(chatbotDocuments.id, docRow.id));
    }
    return { id: docRow?.id ?? sourceId, sourceId, chunkCount: result.chunksCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Extraction failed";
    if (docRow) {
      await db
        .update(chatbotDocuments)
        .set({ status: "Failed", errorMessage: msg, updatedAt: new Date() })
        .where(eq(chatbotDocuments.id, docRow.id));
    }
    throw err;
  }
}

export async function syncExternalUrlSource(sourceId: string, embeddingConfig: EmbeddingConfig) {
  const db = getDb();
  const [src] = await db
    .select()
    .from(chatbotKnowledgeSources)
    .where(
      and(eq(chatbotKnowledgeSources.id, sourceId), eq(chatbotKnowledgeSources.sourceType, "url")),
    )
    .limit(1);
  if (!src) throw new Error("URL source not found.");

  const safeUrl = await validateSafeExternalUrl(src.url);
  const res = await fetch(safeUrl.toString(), {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
    headers: { "User-Agent": "UnityRAGIndexer/1.0" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${safeUrl.hostname}`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/") && !contentType.includes("json")) {
    throw new Error(`Unsupported content type "${contentType}"`);
  }
  const raw = (await res.text()).slice(0, 1_000_000);
  const titleMatch = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch?.[1]?.trim() || src.title || safeUrl.hostname;
  const text = normalizeText(raw);

  return indexSourceChunks({
    sourceId: src.id,
    sourceType: "url",
    title,
    url: safeUrl.toString(),
    status: src.status,
    enabled: src.enabled,
    text,
    embeddingConfig,
    forceReindex: true,
  });
}
