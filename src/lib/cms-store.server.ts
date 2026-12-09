import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { initialCollections, type Collection, type DemoRecord } from "./demo-data";

const DB_DIR = path.resolve(process.cwd(), ".data");
const DB_FILE = path.join(DB_DIR, "cms-db.json");

let memoryFallback: Record<Collection, DemoRecord[]> | null = null;

function cloneInitial(): Record<Collection, DemoRecord[]> {
  return JSON.parse(JSON.stringify(initialCollections)) as Record<Collection, DemoRecord[]>;
}

/** Read all CMS collections from the local JSON store (seeding on first run). */
export async function readCollections(): Promise<Record<Collection, DemoRecord[]>> {
  try {
    const raw = await readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Record<Collection, DemoRecord[]>>;
    const seeded = cloneInitial();
    for (const key of Object.keys(seeded) as Collection[]) {
      if (Array.isArray(parsed[key])) {
        seeded[key] = parsed[key];
      }
    }
    return seeded;
  } catch {
    const seeded = memoryFallback ?? cloneInitial();
    try {
      await mkdir(DB_DIR, { recursive: true });
      await writeFile(DB_FILE, JSON.stringify(seeded, null, 2), "utf8");
    } catch {
      memoryFallback = seeded;
    }
    return seeded;
  }
}

/** Persist all CMS collections to the local JSON store. */
export async function writeCollections(
  collections: Record<Collection, DemoRecord[]>,
): Promise<Record<Collection, DemoRecord[]>> {
  memoryFallback = collections;
  try {
    await mkdir(DB_DIR, { recursive: true });
    await writeFile(DB_FILE, JSON.stringify(collections, null, 2), "utf8");
  } catch {
    // Edge runtimes without filesystem write access fall back to process memory.
  }
  return collections;
}

export async function upsertCollectionRecord(
  collection: Collection,
  item: DemoRecord,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readCollections();
  const list = current[collection];
  const exists = list.some((r) => r.id === item.id);
  current[collection] = exists ? list.map((r) => (r.id === item.id ? item : r)) : [...list, item];
  return writeCollections(current);
}

export async function deleteCollectionRecord(
  collection: Collection,
  id: string,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readCollections();
  current[collection] = current[collection].filter((r) => r.id !== id);
  return writeCollections(current);
}

const SESSION_SECRET =
  process.env["UNITY_SESSION_SECRET"] ?? "unity-phase2-local-session-secret-change-in-prod";

export const ADMIN_EMAIL = process.env["ADMIN_EMAIL"] ?? "admin@unitydatabasegroup.com";
const ADMIN_PASSWORD = process.env["ADMIN_PASSWORD"] ?? "UnityAdmin2026!";

export function verifyAdminCredentials(email: string, password: string): boolean {
  const emailMatch = email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const a = Buffer.from(password);
  const b = Buffer.from(ADMIN_PASSWORD);
  const passMatch = a.length === b.length && timingSafeEqual(a, b);
  return emailMatch && passMatch;
}

export function createSessionToken(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email, iat: Date.now() })).toString("base64url");
  const sig = createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
    };
    return typeof data.email === "string" ? data.email : null;
  } catch {
    return null;
  }
}
