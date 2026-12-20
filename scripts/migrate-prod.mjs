import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const databaseUrl = process.env["DATABASE_URL"]?.trim();
if (!databaseUrl) {
  console.error("[migrate-prod] ERROR: DATABASE_URL is required.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
try {
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  console.log("[migrate-prod] PostgreSQL migrations applied cleanly.");
} finally {
  await pool.end();
}
