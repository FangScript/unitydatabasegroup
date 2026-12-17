import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEmailServerConfig } from "./config";
import { validateEmailAttachment } from "./email-security";

export async function storeEmailAttachment(params: {
  filename: string;
  mimeType: string;
  content: Buffer;
}): Promise<{
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}> {
  const { safeFilename, mimeType } = validateEmailAttachment(
    params.filename,
    params.mimeType,
    params.content,
  );
  const { attachmentDir } = getEmailServerConfig();
  await mkdir(attachmentDir, { recursive: true });

  const storageKey = `${randomUUID()}-${safeFilename}`;
  const fullPath = path.resolve(attachmentDir, storageKey);
  if (!fullPath.startsWith(attachmentDir + path.sep)) {
    throw new Error("Invalid attachment storage path.");
  }
  await writeFile(fullPath, params.content);
  const sha256 = createHash("sha256").update(params.content).digest("hex");

  return {
    originalFilename: safeFilename,
    storageKey,
    mimeType,
    sizeBytes: params.content.byteLength,
    sha256,
  };
}

export async function readEmailAttachmentFile(storageKey: string): Promise<Buffer> {
  const safeKey = path.basename(storageKey);
  if (!safeKey || safeKey !== storageKey) {
    throw new Error("Invalid attachment key.");
  }
  const { attachmentDir } = getEmailServerConfig();
  const fullPath = path.resolve(attachmentDir, safeKey);
  if (!fullPath.startsWith(attachmentDir + path.sep)) {
    throw new Error("Path traversal blocked.");
  }
  return await readFile(fullPath);
}

export async function deleteEmailAttachmentFile(storageKey: string): Promise<void> {
  const safeKey = path.basename(storageKey);
  if (!safeKey || safeKey !== storageKey) return;
  const { attachmentDir } = getEmailServerConfig();
  const fullPath = path.resolve(attachmentDir, safeKey);
  if (!fullPath.startsWith(attachmentDir + path.sep)) return;
  await rm(fullPath, { force: true });
}
