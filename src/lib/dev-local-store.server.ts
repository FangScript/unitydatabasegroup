import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { initialCollections, type Collection, type DemoRecord } from "./demo-data";

const DB_DIR = path.resolve(process.cwd(), ".data");
const DB_FILE = path.join(DB_DIR, "cms-db.json");
const DEV_SECRET = "unity-local-dev-only-session-secret";

export function isDevLocalMode(): boolean {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

export async function readDevCollections(): Promise<Record<Collection, DemoRecord[]>> {
  try {
    const raw = await readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Record<Collection, DemoRecord[]>>;
    const seeded = initialCollections();
    for (const key of Object.keys(seeded) as Collection[]) {
      if (Array.isArray(parsed[key])) {
        seeded[key] = parsed[key];
      }
    }
    return seeded;
  } catch {
    const seeded = initialCollections();
    await mkdir(DB_DIR, { recursive: true });
    await writeFile(DB_FILE, JSON.stringify(seeded, null, 2), "utf8");
    return seeded;
  }
}

export async function upsertDevRecord(
  collection: Collection,
  item: DemoRecord,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readDevCollections();
  const list = current[collection];
  const exists = list.some((r) => r.id === item.id);
  current[collection] = exists ? list.map((r) => (r.id === item.id ? item : r)) : [...list, item];
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(DB_FILE, JSON.stringify(current, null, 2), "utf8");
  return current;
}

export async function deleteDevRecord(
  collection: Collection,
  id: string,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readDevCollections();
  current[collection] = current[collection].filter((r) => r.id !== id);
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(DB_FILE, JSON.stringify(current, null, 2), "utf8");
  return current;
}

export function verifyDevCredentials(email: string, password: string): string | null {
  const expectedEmail = (process.env["ADMIN_EMAIL"] ?? "admin@unitydatabasegroup.com")
    .trim()
    .toLowerCase();
  const expectedPass = process.env["ADMIN_PASSWORD"] ?? "UnityAdmin2026!";
  if (email.trim().toLowerCase() !== expectedEmail) return null;
  const a = Buffer.from(password);
  const b = Buffer.from(expectedPass);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return expectedEmail;
}

export function signDevSession(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email, iat: Date.now() })).toString("base64url");
  const sig = createHmac("sha256", DEV_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyDevSession(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", DEV_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
    };
    return typeof parsed.email === "string" ? parsed.email : null;
  } catch {
    return null;
  }
}
