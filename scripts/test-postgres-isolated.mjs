/** Provision a new disposable database per run on an operator-owned LOCAL PostgreSQL cluster.
 * PGHOST, PGPORT, PGUSER and PGPASSWORD are standard libpq settings.
 */
import pg from "pg";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const host = process.env.PGHOST;
if (host !== "127.0.0.1" && host !== "::1")
  throw Error("Set PGHOST to a loopback address on a disposable cluster");
const control = new pg.Client({ host, database: "postgres" });
await control.connect();
try {
  const version = Number(
    (await control.query("show server_version_num")).rows[0].server_version_num,
  );
  if (Math.floor(version / 10000) !== 16) throw Error("PostgreSQL 16 required");
  const name = "unity_qa_" + randomUUID().replaceAll("-", "") + "_test";
  await control.query(
    `CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
  );
  try {
    const url = new URL("postgresql://localhost");
    url.hostname = host === "::1" ? "[::1]" : host;
    url.port = process.env.PGPORT || "5432";
    url.username = process.env.PGUSER || control.user;
    url.password = process.env.PGPASSWORD || "";
    url.pathname = name;
    const check = new pg.Client({ connectionString: url.href });
    await check.connect();
    try {
      const result = (
        await check.query(
          "select current_database() as db,current_setting('server_encoding') as server,current_setting('client_encoding') as client",
        )
      ).rows[0];
      if (result.db !== name || result.server !== "UTF8" || result.client !== "UTF8")
        throw Error("Unexpected database target or encoding");
      await check.query("create temp table unicode_probe(value text)");
      await check.query("insert into unicode_probe values ($1)", ["München → 雲"]);
      if ((await check.query("select value from unicode_probe")).rows[0].value !== "München → 雲")
        throw Error("Unicode mismatch");
    } finally {
      await check.end();
    }
    for (const [pkg, args] of [
      ["drizzle-kit", ["migrate"]],
      ["vitest", ["run"]],
    ]) {
      const manifest = JSON.parse(
        readFileSync(resolve("node_modules", pkg, "package.json"), "utf8"),
      );
      const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin[pkg];
      const child = spawnSync(process.execPath, [resolve("node_modules", pkg, bin), ...args], {
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: url.href,
          TEST_DATABASE_URL: url.href,
          ESIGN_ENABLED: "false",
          HIRING_SMTP_ENABLED: "false",
          EMAIL_SYNC_ENABLED: "false",
          UNITY_SIGNING_APPROVED: "false",
        },
      });
      if (child.error) throw child.error;
      if (child.status !== 0) throw Error(pkg + " failed");
    }
  } finally {
    await control.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  }
} finally {
  await control.end();
}
