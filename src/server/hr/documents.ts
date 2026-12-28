import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "../../db/client.server";
import {
  archiveEmployeeDocument,
  createEmployeeDocument,
  deleteEmployeeDocument,
  getEmployeeDocumentById,
} from "../../db/repositories/hr.repository";
import { verifySession } from "../../db/repositories/auth.repository";
import { auditLogs } from "../../db/schema";
import { getEmployeeDocumentsDir, getUploadDir } from "../../lib/env.server";
import { hasPermission } from "../../lib/rbac";

const MAX_BYTES = 5 * 1024 * 1024;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const FORMATS: Record<string, { extension: string; mime: string }> = {
  ".pdf": { extension: ".pdf", mime: "application/pdf" },
  ".txt": { extension: ".txt", mime: "text/plain" },
  ".png": { extension: ".png", mime: "image/png" },
  ".jpg": { extension: ".jpg", mime: "image/jpeg" },
  ".jpeg": { extension: ".jpg", mime: "image/jpeg" },
  ".webp": { extension: ".webp", mime: "image/webp" },
  ".doc": { extension: ".doc", mime: "application/msword" },
  ".docx": {
    extension: ".docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
};

function cookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) {
      try {
        return decodeURIComponent(value.join("="));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function privateDir(): string {
  const root = path.resolve(getEmployeeDocumentsDir());
  const publicUploads = path.resolve(getUploadDir());
  const publicAssets = path.resolve(process.cwd(), "public");
  if (
    root === publicUploads ||
    root.startsWith(publicUploads + path.sep) ||
    root === publicAssets ||
    root.startsWith(publicAssets + path.sep)
  ) {
    throw new Error("Employee document storage must be outside public media directories");
  }
  return root;
}

function validFilename(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 160 &&
    name !== "." &&
    name !== ".." &&
    !/[\\/<>:"|?*]/.test(name) &&
    !Array.from(name).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    }) &&
    !name.includes("..")
  );
}

function fileMatchesMime(bytes: Buffer, mime: string): boolean {
  if (mime === "application/pdf") return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mime === "image/png")
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/jpeg")
    return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/webp")
    return (
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  if (mime === "application/msword")
    return bytes.subarray(0, 8).equals(Buffer.from([208, 207, 17, 224, 161, 177, 26, 225]));
  if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    return bytes.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]));
  if (mime === "text/plain") {
    try {
      return !new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\0");
    } catch {
      return false;
    }
  }
  return false;
}

function storedPath(storageKey: string): string | null {
  if (!/^employee-docs\/edoc-[a-z0-9-]+\.(pdf|txt|png|jpg|webp|doc|docx)$/.test(storageKey))
    return null;
  const root = privateDir();
  const filePath = path.resolve(root, storageKey.slice("employee-docs/".length));
  return filePath.startsWith(root + path.sep) ? filePath : null;
}

function fail(status: number, message: string): Response {
  return new Response(message, { status, headers: PRIVATE_HEADERS });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

async function audit(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  actorUserId: string,
  action: string,
  documentId: string,
  personnelId: string,
) {
  await tx.insert(auditLogs).values({
    actorUserId,
    action,
    entityType: "employee_documents",
    entityId: documentId,
    metadata: { personnelId },
  });
}

export async function handleHrDocumentRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const match = url.pathname.match(
    /^\/api\/hr\/documents\/([A-Za-z0-9._-]{1,128})\/([A-Za-z0-9._-]{1,128})(\/archive)?$/,
  );
  const upload = request.method === "POST" && url.pathname === "/api/hr/documents";
  if (!upload && !match) return fail(404, "Not found");

  const token = cookie(request.headers.get("cookie"), "unity_admin_session");
  const session = token ? await verifySession(token) : null;
  if (!session) return fail(401, "Unauthorized");

  const isRead = request.method === "GET" && Boolean(match) && !match?.[3];
  const isArchive = request.method === "POST" && Boolean(match?.[3]);
  const isDelete = request.method === "DELETE" && Boolean(match) && !match?.[3];
  if (!upload && !isRead && !isArchive && !isDelete) return fail(405, "Method not allowed");
  if (!isRead && !sameOrigin(request)) return fail(403, "Forbidden");
  const permission = isRead ? "hr:read" : "hr:manage";
  if (!hasPermission(session.role, permission)) return fail(403, "Forbidden");
  if (isDelete && session.role !== "Super Admin") return fail(403, "Forbidden");

  if (upload) {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES + 256 * 1024) return fail(413, "File too large");
    if (!(request.headers.get("content-type") ?? "").startsWith("multipart/form-data;"))
      return fail(415, "Multipart form required");
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(400, "Invalid multipart form");
    }
    const personnelId = form.get("personnelId");
    const title = form.get("title");
    const category = form.get("category");
    const file = form.get("file");
    if (
      typeof personnelId !== "string" ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(personnelId) ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 255 ||
      typeof category !== "string" ||
      !category.trim() ||
      category.length > 32 ||
      !(file instanceof File) ||
      !validFilename(file.name)
    )
      return fail(400, "Invalid document metadata or filename");
    if (!file.size || file.size > MAX_BYTES) return fail(413, "Invalid file size");
    const format = FORMATS[path.extname(file.name).toLowerCase()];
    if (!format || file.type.toLowerCase() !== format.mime)
      return fail(415, "Unsupported MIME type");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length !== file.size || !fileMatchesMime(bytes, format.mime))
      return fail(415, "File content does not match MIME type");

    const id = `edoc-${randomUUID()}`;
    const storageKey = `employee-docs/${id}${format.extension}`;
    const filePath = storedPath(storageKey);
    if (!filePath) return fail(500, "Private storage unavailable");
    await mkdir(privateDir(), { recursive: true, mode: 0o700 });
    await writeFile(filePath, bytes, { flag: "wx", mode: 0o600 });
    try {
      const document = await getDb().transaction(async (tx) => {
        const row = await createEmployeeDocument(
          {
            personnelId,
            title: title.trim(),
            category: category.trim(),
            storageKey,
            mimeType: format.mime,
            originalFilename: file.name,
            byteSize: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
            uploadedBy: session.userId,
          },
          tx,
        );
        await audit(tx, session.userId, "hr.document_uploaded", row.id, personnelId);
        return row;
      });
      return Response.json({ ok: true, document }, { status: 201, headers: PRIVATE_HEADERS });
    } catch (error) {
      await rm(filePath, { force: true });
      if (error instanceof Error && error.message.includes("personnel record not found"))
        return fail(404, "Employee not found");
      throw error;
    }
  }

  const personnelId = match![1]!;
  const documentId = match![2]!;
  const document = await getEmployeeDocumentById(personnelId, documentId);
  if (!document) return fail(404, "Not found");
  const filePath = storedPath(document.storageKey);
  if (!filePath) return fail(404, "Not found");

  if (isRead) {
    if (document.archivedAt) return fail(404, "Not found");
    try {
      const bytes = await readFile(filePath);
      if (
        bytes.length !== document.byteSize ||
        createHash("sha256").update(bytes).digest("hex") !== document.sha256
      )
        return fail(409, "Document integrity mismatch");
      const filename = document.originalFilename.replace(/[\r\n"\\]/g, "_");
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: {
          ...PRIVATE_HEADERS,
          "Content-Type": document.mimeType,
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    } catch {
      return fail(404, "Not found");
    }
  }

  if (isArchive) {
    const archived = await getDb().transaction(async (tx) => {
      const row = await archiveEmployeeDocument(personnelId, documentId, tx);
      if (row) await audit(tx, session.userId, "hr.document_archived", documentId, personnelId);
      return row;
    });
    return archived
      ? Response.json({ ok: true, document: archived }, { headers: PRIVATE_HEADERS })
      : fail(409, "Document already archived");
  }

  if (!document.archivedAt) return fail(409, "Archive document before permanent deletion");
  const staged = filePath + ".delete-" + randomUUID();
  try {
    await rename(filePath, staged);
  } catch {
    return fail(404, "Stored document not found");
  }
  try {
    await getDb().transaction(async (tx) => {
      const deleted = await deleteEmployeeDocument(personnelId, documentId, tx);
      if (!deleted) throw new Error("Document disappeared during deletion");
      await audit(tx, session.userId, "hr.document_deleted", documentId, personnelId);
    });
  } catch (error) {
    await rename(staged, filePath);
    throw error;
  }
  await rm(staged, { force: true });
  return Response.json({ ok: true }, { headers: PRIVATE_HEADERS });
}
