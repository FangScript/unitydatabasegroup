import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

function loadTestDatabaseUrl(): string {
  if (process.env["TEST_DATABASE_URL"]) return process.env["TEST_DATABASE_URL"];
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^TEST_DATABASE_URL=(.*)$/);
      if (m) return m[1]!.trim().replace(/^["']|["']$/g, "");
    }
  }
  return "postgresql://unity_app:UnityAppLocal2026%21@127.0.0.1:5433/unity_database_test";
}

const testDbUrl = loadTestDatabaseUrl();

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  retries: 0,
  webServer: {
    command: "npx vite dev --host 127.0.0.1",
    url: "http://127.0.0.1:8080",
    reuseExistingServer: true,
    timeout: 60_000,
    env: {
      ...process.env,
      DATABASE_URL: testDbUrl,
      TEST_DATABASE_URL: testDbUrl,
    },
  },
  use: {
    baseURL: "http://127.0.0.1:8080",
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
});
