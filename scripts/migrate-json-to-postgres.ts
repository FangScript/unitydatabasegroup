import { copyFile, readFile } from "node:fs/promises";
import path from "node:path";
import { checkDbHealth, closeDbPool, getDb } from "../src/db/client.server";
import { upsertRecord } from "../src/db/repositories/cms.repository";
import type { Collection, DemoRecord } from "../src/lib/demo-data";

const COLLECTIONS: Collection[] = [
  "pages",
  "services",
  "testimonials",
  "partners",
  "case-studies",
  "blog-posts",
  "media",
  "knowledge",
  "leads",
  "users",
];

function validateRecord(collection: Collection, item: unknown): asserts item is DemoRecord {
  if (!item || typeof item !== "object") {
    throw new Error(`Invalid record in collection "${collection}": expected object.`);
  }
  const r = item as Partial<DemoRecord>;
  if (typeof r.id !== "string" || !r.id.trim()) {
    throw new Error(`Invalid record in "${collection}": missing non-empty string id.`);
  }
  if (typeof r.title !== "string" || !r.title.trim()) {
    throw new Error(`Invalid record "${r.id}" in "${collection}": missing non-empty title.`);
  }
  if (collection === "leads" && (typeof r.email !== "string" || !r.email.includes("@"))) {
    throw new Error(`Invalid lead "${r.id}": missing valid email.`);
  }
}

async function main() {
  const sourcePath = path.resolve(process.cwd(), ".data", "cms-db.json");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.resolve(process.cwd(), ".data", `cms-db.backup.${stamp}.json`);

  console.log(`[migrate] Reading source JSON: ${sourcePath}`);
  const raw = await readFile(sourcePath, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  for (const key of Object.keys(parsed)) {
    if (!COLLECTIONS.includes(key as Collection)) {
      throw new Error(`Unexpected collection "${key}" in ${sourcePath}. Aborting safely.`);
    }
    const rows = parsed[key];
    if (!Array.isArray(rows)) {
      throw new Error(`Collection "${key}" is not an array. Aborting safely.`);
    }
    for (const row of rows) {
      validateRecord(key as Collection, row);
    }
  }

  console.log(`[migrate] Creating backup: ${backupPath}`);
  await copyFile(sourcePath, backupPath);

  console.log("[migrate] Verifying PostgreSQL connection...");
  await checkDbHealth();

  const db = getDb();
  const report: Record<string, number> = {};

  for (const collection of COLLECTIONS) {
    const rows = (parsed[collection] as DemoRecord[] | undefined) ?? [];
    for (const item of rows) {
      await upsertRecord(collection, item, undefined, db);
    }
    report[collection] = rows.length;
  }

  console.log("[migrate] Migration completed successfully. Imported counts:");
  console.table(report);
}

main()
  .catch((err) => {
    console.error("[migrate] Migration failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
