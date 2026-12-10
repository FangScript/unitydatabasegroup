import { readFile } from "node:fs/promises";
import path from "node:path";
import { checkDbHealth, closeDbPool, getDb } from "../src/db/client.server";
import { readAllCollections } from "../src/db/repositories/cms.repository";
import type { Collection, DemoRecord } from "../src/lib/demo-data";

async function main() {
  const sourcePath = path.resolve(process.cwd(), ".data", "cms-db.json");
  const raw = await readFile(sourcePath, "utf8");
  const source = JSON.parse(raw) as Partial<Record<Collection, DemoRecord[]>>;

  await checkDbHealth();
  const db = getDb();
  const pgCollections = await readAllCollections(
    { includeUnpublished: true, includePrivate: true },
    db,
  );

  let mismatches = 0;
  for (const key of Object.keys(pgCollections) as Collection[]) {
    const expected = source[key]?.length ?? 0;
    const actual = pgCollections[key].length;
    const ok = actual >= expected;
    if (!ok) mismatches += 1;
    console.log(`${ok ? "OK" : "MISMATCH"} ${key}: json=${expected}, postgres=${actual}`);
  }

  if (mismatches > 0) {
    throw new Error(`Verification failed with ${mismatches} collection mismatch(es).`);
  }
  console.log("[verify] All PostgreSQL collection counts verified.");
}

main()
  .catch((err) => {
    console.error("[verify] Verification failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
