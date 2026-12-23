import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type UnityDb = NodePgDatabase<typeof schema>;

let pool: Pool | null = null;
let dbInstance: UnityDb | null = null;

const globalDbState = globalThis as typeof globalThis & { __unityDbUnreachableUntil?: number };

/**
 * Returns true while the PostgreSQL host is known to be unreachable after a recent
 * DNS/connection failure (short 30s cooldown so local navigation stays instant
 * without waiting on repeated 5s TCP timeouts).
 */
export function isDbTemporarilyUnreachable(): boolean {
  return Date.now() < (globalDbState.__unityDbUnreachableUntil ?? 0);
}

export function markDbUnreachable(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const causeMsg =
    err && typeof err === "object" && "cause" in err && err.cause instanceof Error
      ? err.cause.message
      : "";
  const combined = `${msg} ${causeMsg}`.toLowerCase();
  if (
    combined.includes("enotfound") ||
    combined.includes("econnrefused") ||
    combined.includes("timeout exceeded") ||
    combined.includes("connection terminated")
  ) {
    globalDbState.__unityDbUnreachableUntil = Date.now() + 30_000;
  }
}

export function clearDbUnreachable(): void {
  globalDbState.__unityDbUnreachableUntil = 0;
}

function getDatabaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (!url || !url.trim()) {
    throw new Error(
      "DATABASE_URL environment variable is required. Configure PostgreSQL connection in .env.",
    );
  }
  return url.trim();
}

/** Return the bounded PostgreSQL connection pool (conservative sizing for 6 GB VPS). */
export function getPgPool(): Pool {
  if (!pool) {
    const max = Number(process.env["PG_POOL_MAX"] ?? "10");
    pool = new Pool({
      connectionString: getDatabaseUrl(),
      max: Number.isFinite(max) && max > 0 ? max : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 2_500,
    });
    pool.on("error", (err) => {
      markDbUnreachable(err);
      console.error("[pg-pool] Unexpected idle client error:", err.message);
    });
  }
  return pool;
}

/** Return the Drizzle ORM database instance backed by PostgreSQL. */
export function getDb(): UnityDb {
  if (!dbInstance) {
    dbInstance = drizzle(getPgPool(), { schema });
  }
  return dbInstance;
}

/** Verify PostgreSQL connectivity (used by health checks and migration scripts). */
export async function checkDbHealth(): Promise<boolean> {
  const client = await getPgPool().connect();
  try {
    await client.query("SELECT 1");
    return true;
  } finally {
    client.release();
  }
}

/** Gracefully close the PostgreSQL pool (used by CLI scripts and test teardown). */
export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}
