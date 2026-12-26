import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { getCollectionReadScope, sanitizeSvgMarkupAsync, verifyMediaMagicBytes } from "./cms";
import type { MediaVariantMeta } from "./demo-data";
import { hasPermission, type Permission } from "./rbac";

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function isDevLocalMode(): boolean {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

async function requireMediaSession(permission: Permission) {
  const token = readCookie(getRequestHeader("cookie"), "unity_admin_session");
  if (!token) throw new Error("Admin authentication required.");
  if (isDevLocalMode()) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(token);
    if (!email) throw new Error("Admin authentication required.");
    return { userId: "admin", email, role: "Super Admin" };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Admin authentication required.");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: missing permission "${permission}".`);
  }
  return session;
}

const ALLOWED_MEDIA_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "application/pdf",
  "video/mp4",
]);

const BLOCKED_MEDIA_EXT = /\.(html?|js|mjs|cjs|php|exe|sh|bat|cmd|ps1|dll)$/i;

function resolveUploadDiskFilename(urlOrKey: string): string | null {
  if (!urlOrKey.startsWith("/api/media/")) return null;
  const raw = urlOrKey.slice("/api/media/".length).split("?")[0] ?? "";
  try {
    const decoded = decodeURIComponent(raw);
    const safe = decoded.split(/[/\\]/).pop() ?? "";
    if (!safe || safe !== decoded || safe === "." || safe === "..") return null;
    return safe;
  } catch {
    return null;
  }
}

function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

async function validateAndPreparePrimaryMedia(input: {
  filename: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ buffer: Buffer; safeName: string; width: number | null; height: number | null }> {
  if (!ALLOWED_MEDIA_MIMES.has(input.mimeType)) {
    throw new Error(`Unsupported file type: ${input.mimeType}`);
  }
  let buffer = Buffer.from(input.base64Data, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > 10 * 1024 * 1024) {
    throw new Error("Media file must be between 1 byte and 10 MB.");
  }
  const safeName = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (BLOCKED_MEDIA_EXT.test(safeName)) {
    throw new Error(`Unsupported file extension: ${safeName}`);
  }

  if (input.mimeType === "image/svg+xml") {
    if (buffer.includes(0)) {
      throw new Error("Invalid SVG file content.");
    }
    const sanitizedSvg = await sanitizeSvgMarkupAsync(buffer.toString("utf8"));
    if (!/<svg[\s>]/i.test(sanitizedSvg)) {
      throw new Error("Invalid SVG markup.");
    }
    buffer = Buffer.from(sanitizedSvg, "utf8");
  } else if (!verifyMediaMagicBytes(buffer, input.mimeType)) {
    throw new Error(`File content does not match declared MIME type (${input.mimeType}).`);
  }

  const { inspectImageDimensions } = await import("./image-meta.server");
  const dims = inspectImageDimensions(buffer, input.mimeType);
  return { buffer, safeName, width: dims.width, height: dims.height };
}

function validateWebpVariantBuffer(base64Data: string | undefined): Buffer | null {
  if (!base64Data) return null;
  const buf = Buffer.from(base64Data, "base64");
  if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) {
    throw new Error("Media WebP variant must be between 1 byte and 10 MB.");
  }
  if (!verifyMediaMagicBytes(buf, "image/webp")) {
    throw new Error("Generated WebP variant failed WebP magic-byte verification.");
  }
  return buf;
}

export const scanMediaUsageFn = createServerFn({ method: "GET" })
  .validator((data: { id?: string; url?: string }) => data)
  .handler(async ({ data }) => {
    await requireMediaSession("cms:read");
    if (isDevLocalMode()) {
      const { readDevCollections } = await import("./dev-local-store.server");
      const cols = await readDevCollections();
      const targetUrl = (data.url ?? "").trim();
      const targetId = (data.id ?? "").trim();
      const refs = (
        ["pages", "services", "case-studies", "blog-posts", "testimonials"] as const
      ).flatMap((col) =>
        cols[col]
          .filter((r) => (targetUrl && r.image === targetUrl) || (targetId && r.image === targetId))
          .map((r) => ({
            table: col,
            recordId: r.id,
            label: `${col}: ${r.title}`,
            field: "image",
          })),
      );
      return { references: refs };
    }
    const { scanMediaUsageReferences } = await import("../db/repositories/cms.repository");
    const references = await scanMediaUsageReferences({
      ...(data.id ? { id: data.id } : {}),
      ...(data.url ? { urlOrKey: data.url } : {}),
    });
    return { references };
  });

export const uploadMediaWithVariantsFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      filename: string;
      mimeType: string;
      base64Data: string;
      altText?: string;
      folder?: string;
      webpBase64Data?: string;
      mobileWebpBase64Data?: string;
      width?: number;
      height?: number;
      mobileWidth?: number;
      mobileHeight?: number;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireMediaSession("media:write");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const { getUploadDir } = await import("./env.server");
    const { emitCmsUpdate } = await import("./cms-events.server");

    const { buffer, safeName, width, height } = await validateAndPreparePrimaryMedia(data);
    const webpBuf = validateWebpVariantBuffer(data.webpBase64Data);
    const mobileBuf = validateWebpVariantBuffer(data.mobileWebpBase64Data);

    const id = `media-${Date.now()}`;
    const storedFilename = `${id}-${safeName}`;
    const stem = stripExtension(storedFilename);
    const uploadsDir = getUploadDir();
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, storedFilename), buffer);

    const primaryUrl = `/api/media/${encodeURIComponent(storedFilename)}`;
    let variants: MediaVariantMeta | undefined;

    if (webpBuf || mobileBuf) {
      let webpUrl = primaryUrl;
      if (webpBuf && !storedFilename.toLowerCase().endsWith(".webp")) {
        const webpFilename = `${stem}.webp`;
        await writeFile(path.join(uploadsDir, webpFilename), webpBuf);
        webpUrl = `/api/media/${encodeURIComponent(webpFilename)}`;
      }
      let mobileUrl = webpUrl;
      if (mobileBuf) {
        const mobileFilename = `${stem}-sm.webp`;
        await writeFile(path.join(uploadsDir, mobileFilename), mobileBuf);
        mobileUrl = `/api/media/${encodeURIComponent(mobileFilename)}`;
      }
      variants = {
        webpUrl,
        mobileUrl,
        width: width ?? data.width,
        height: height ?? data.height,
        mobileWidth: data.mobileWidth ?? 640,
        mobileHeight: data.mobileHeight,
      };
    }

    const category = data.mimeType.startsWith("image/")
      ? "Image"
      : data.mimeType.startsWith("video/")
        ? "Video"
        : "Document";
    const resolvedWidth = width ?? data.width ?? null;
    const resolvedHeight = height ?? data.height ?? null;
    const displayDate = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    if (isDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      const collections = await upsertDevRecord("media", {
        id,
        title: data.filename,
        subtitle: safeName,
        category,
        status: "Published",
        content: data.altText?.trim() || data.filename,
        date: displayDate,
        image: primaryUrl,
        email: "",
        role:
          resolvedWidth && resolvedHeight
            ? `${resolvedWidth}x${resolvedHeight}`
            : data.folder || "General",
        source: data.folder || "General",
        ...(variants ? { mediaVariants: variants } : {}),
      });
      emitCmsUpdate("media.uploaded");
      emitCmsUpdate("content.published");
      return { collections, uploadedId: id, url: primaryUrl, variants };
    }

    const { readAllCollections, saveMediaAssetWithVariants } =
      await import("../db/repositories/cms.repository");
    await saveMediaAssetWithVariants(
      {
        id,
        title: data.filename,
        filename: safeName,
        category,
        urlOrKey: primaryUrl,
        altText: data.altText?.trim() || data.filename,
        folder: data.folder || "General",
        mimeType: data.mimeType,
        fileSize: buffer.byteLength,
        width: resolvedWidth,
        height: resolvedHeight,
        displayDate,
        variants,
      },
      session.userId,
    );

    emitCmsUpdate("media.uploaded");
    emitCmsUpdate("content.published");
    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return { collections, uploadedId: id, url: primaryUrl, variants };
  });

export const replaceMediaAssetFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id: string;
      filename: string;
      mimeType: string;
      base64Data: string;
      title?: string;
      altText?: string;
      folder?: string;
      webpBase64Data?: string;
      mobileWebpBase64Data?: string;
      width?: number;
      height?: number;
      mobileWidth?: number;
      mobileHeight?: number;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireMediaSession("media:write");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const { getUploadDir } = await import("./env.server");
    const { emitCmsUpdate } = await import("./cms-events.server");

    const { buffer, safeName, width, height } = await validateAndPreparePrimaryMedia(data);
    const webpBuf = validateWebpVariantBuffer(data.webpBase64Data);
    const mobileBuf = validateWebpVariantBuffer(data.mobileWebpBase64Data);

    const category = data.mimeType.startsWith("image/")
      ? "Image"
      : data.mimeType.startsWith("video/")
        ? "Video"
        : "Document";
    const resolvedWidth = width ?? data.width ?? null;
    const resolvedHeight = height ?? data.height ?? null;
    const displayDate = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    if (isDevLocalMode()) {
      const { readDevCollections, upsertDevRecord } = await import("./dev-local-store.server");
      const cols = await readDevCollections();
      const existing = cols.media.find((m) => m.id === data.id);
      if (!existing) throw new Error("Media asset not found.");
      const diskName = resolveUploadDiskFilename(existing.image) ?? `${existing.id}-${safeName}`;
      const uploadsDir = getUploadDir();
      await mkdir(uploadsDir, { recursive: true });
      await writeFile(path.join(uploadsDir, diskName), buffer);
      const nextCollections = await upsertDevRecord("media", {
        ...existing,
        title: data.title?.trim() || existing.title,
        subtitle: safeName,
        category,
        content: data.altText !== undefined ? data.altText.trim() : existing.content,
        date: displayDate,
        role:
          resolvedWidth && resolvedHeight
            ? `${resolvedWidth}x${resolvedHeight}`
            : data.folder || existing.source || "General",
        source: data.folder || existing.source || "General",
      });
      emitCmsUpdate("content.published");
      return { collections: nextCollections, url: existing.image };
    }

    const { getDb } = await import("../db/client.server");
    const { mediaAssets } = await import("../db/schema");
    const [existing] = await getDb()
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, data.id))
      .limit(1);
    if (!existing) {
      throw new Error("Media asset not found.");
    }

    const diskName = resolveUploadDiskFilename(existing.urlOrKey);
    if (!diskName) {
      throw new Error("Only uploaded media assets in /api/media/ can be replaced in place.");
    }
    const uploadsDir = getUploadDir();
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, diskName), buffer);

    const stem = stripExtension(diskName);
    let variants: MediaVariantMeta | undefined;
    if (webpBuf || mobileBuf) {
      let webpUrl = existing.urlOrKey;
      if (webpBuf && !diskName.toLowerCase().endsWith(".webp")) {
        const webpFilename = `${stem}.webp`;
        await writeFile(path.join(uploadsDir, webpFilename), webpBuf);
        webpUrl = `/api/media/${encodeURIComponent(webpFilename)}`;
      }
      let mobileUrl = webpUrl;
      if (mobileBuf) {
        const mobileFilename = `${stem}-sm.webp`;
        await writeFile(path.join(uploadsDir, mobileFilename), mobileBuf);
        mobileUrl = `/api/media/${encodeURIComponent(mobileFilename)}`;
      }
      variants = {
        webpUrl,
        mobileUrl,
        width: resolvedWidth ?? undefined,
        height: resolvedHeight ?? undefined,
        mobileWidth: data.mobileWidth ?? 640,
        mobileHeight: data.mobileHeight,
      };
    }

    const { readAllCollections, replaceMediaAssetInDb } =
      await import("../db/repositories/cms.repository");
    const updated = await replaceMediaAssetInDb(
      {
        id: existing.id,
        ...(data.title !== undefined ? { title: data.title } : {}),
        filename: safeName,
        category,
        ...(data.altText !== undefined ? { altText: data.altText } : {}),
        ...(data.folder !== undefined ? { folder: data.folder } : {}),
        mimeType: data.mimeType,
        fileSize: buffer.byteLength,
        width: resolvedWidth,
        height: resolvedHeight,
        displayDate,
        variants,
      },
      session.userId,
    );

    emitCmsUpdate("content.published");
    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return { collections, item: updated, url: updated.urlOrKey, variants };
  });

export const safeDeleteMediaAssetFn = createServerFn({ method: "POST" })
  .validator((data: { id: string; unlinkReferences?: boolean }) => data)
  .handler(async ({ data }) => {
    const session = await requireMediaSession("media:delete");
    const { unlink } = await import("node:fs/promises");
    const path = await import("node:path");
    const { getUploadDir } = await import("./env.server");
    const { emitCmsUpdate } = await import("./cms-events.server");

    if (isDevLocalMode()) {
      const { deleteDevRecord, readDevCollections } = await import("./dev-local-store.server");
      const cols = await readDevCollections();
      const target = cols.media.find((m) => m.id === data.id);
      if (!target) return { ok: false, blocked: false, references: [], collections: cols };
      const refs = (
        ["pages", "services", "case-studies", "blog-posts", "testimonials"] as const
      ).flatMap((col) =>
        cols[col]
          .filter((r) => r.image === target.image || r.image === target.id)
          .map((r) => ({
            table: col,
            recordId: r.id,
            label: `${col}: ${r.title}`,
            field: "image",
          })),
      );
      if (refs.length > 0 && !data.unlinkReferences) {
        return { ok: false, blocked: true, references: refs, collections: cols };
      }
      const nextCols = await deleteDevRecord("media", data.id);
      emitCmsUpdate("content.deleted");
      return { ok: true, blocked: false, references: refs, collections: nextCols };
    }

    const { readAllCollections, safeDeleteMediaAssetInDb } =
      await import("../db/repositories/cms.repository");
    const res = await safeDeleteMediaAssetInDb(
      data.id,
      { unlinkReferences: Boolean(data.unlinkReferences) },
      session.userId,
    );

    if (res.blocked) {
      const collections = await readAllCollections(getCollectionReadScope(session.role));
      return { ok: false, blocked: true, references: res.references, collections };
    }

    const uploadsDir = getUploadDir();
    for (const url of res.deletedUrls) {
      const diskName = resolveUploadDiskFilename(url);
      if (diskName) {
        await unlink(path.join(uploadsDir, diskName)).catch(() => {});
      }
    }

    if (res.deleted) {
      emitCmsUpdate("content.deleted");
      if (res.references.length > 0) {
        emitCmsUpdate("content.published");
      }
    }

    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return {
      ok: res.deleted,
      blocked: false,
      references: res.references,
      collections,
    };
  });
