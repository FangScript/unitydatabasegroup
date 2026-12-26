import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const BASH_BIN =
  process.platform === "win32" && fs.existsSync("C:\\Program Files\\Git\\bin\\bash.exe")
    ? "C:\\Program Files\\Git\\bin\\bash.exe"
    : "bash";

describe("Production Deployment Script (deploy/scripts/deploy-production.sh)", () => {
  const relScript = "deploy/scripts/deploy-production.sh";

  it("passes bash syntax validation", () => {
    const res = spawnSync(BASH_BIN, ["-n", relScript], { encoding: "utf8" });
    expect(res.status).toBe(0);
  });

  it("handles zero-table first deployment cleanly and proceeds to image pull, migrations, and Nginx", () => {
    fs.mkdirSync(path.resolve(process.cwd(), ".data"), { recursive: true });
    const tmp = fs.mkdtempSync(path.join(process.cwd(), ".data", "deploy-test-"));
    const relTmp = path.relative(process.cwd(), tmp).replace(/\\/g, "/");
    try {
      const binDir = path.join(tmp, "bin");
      const certDir = path.join(tmp, "letsencrypt", "live", "unitydatabasegroup.com");
      const webrootDir = path.join(tmp, "certbot");
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(certDir, { recursive: true });
      fs.mkdirSync(webrootDir, { recursive: true });
      fs.mkdirSync(path.join(tmp, "deploy", "compose"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, "deploy", "compose", "compose.production.yml"),
        "services: {}\n",
      );
      fs.writeFileSync(path.join(certDir, "fullchain.pem"), "dummy-cert\n");
      fs.writeFileSync(path.join(certDir, "privkey.pem"), "dummy-key\n");

      // Include special shell chars in password to prove .env.production is never sourced
      fs.writeFileSync(
        path.join(tmp, ".env.production"),
        [
          "POSTGRES_USER=unity_app",
          "POSTGRES_DB=unity_database",
          "POSTGRES_PASSWORD=pa$sword_not_executed_$(id)",
          "ADMIN_NOTIFICATION_EMAIL=unitydatabasegroup@gmail.com",
        ].join("\n") + "\n",
      );

      const mockDocker = `#!/usr/bin/env bash
if [ "$1" = "inspect" ]; then
  echo "healthy"
  exit 0
fi
if [ "$1" = "exec" ] && [ "$2" = "unity-postgres" ]; then
  echo "0"
  exit 0
fi
exit 0
`;
      const mockCurl = `#!/usr/bin/env bash
exit 0
`;
      fs.writeFileSync(path.join(binDir, "docker"), mockDocker, { mode: 0o755 });
      fs.writeFileSync(path.join(binDir, "curl"), mockCurl, { mode: 0o755 });

      const mockDockerPath = `${path.basename(tmp) ? path.resolve(binDir, "docker").replace(/\\/g, "/") : ""}`;
      const out = execFileSync(
        BASH_BIN,
        [relScript, "ghcr.io/fangscript/unitydatabasegroup@sha256:testdigest", "false"],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            UNITY_APP_DIR: relTmp,
            UNITY_DOCKER_BIN: mockDockerPath,
            UNITY_CURL_BIN: path.resolve(binDir, "curl").replace(/\\/g, "/"),
            UNITY_LETSENCRYPT_DIR: `${relTmp}/letsencrypt`,
            UNITY_CERTBOT_WEBROOT: `${relTmp}/certbot`,
          },
        },
      );

      expect(out).toContain("[deploy] Existing public tables: 0");
      expect(out).toContain("[deploy] First deployment detected; skipping database backup.");
      expect(out).toContain("[deploy] [6/9] Pulling production Docker image...");
      expect(out).toContain(
        "[deploy] Deployment succeeded for ghcr.io/fangscript/unitydatabasegroup@sha256:testdigest.",
      );
      expect(fs.readFileSync(path.join(tmp, ".data", "current-image"), "utf8").trim()).toBe(
        "ghcr.io/fangscript/unitydatabasegroup@sha256:testdigest",
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 20_000);

  it("fails fatally with ERR trap diagnostics when PostgreSQL table inspection fails", () => {
    fs.mkdirSync(path.resolve(process.cwd(), ".data"), { recursive: true });
    const tmp = fs.mkdtempSync(path.join(process.cwd(), ".data", "deploy-fail-"));
    const relTmp = path.relative(process.cwd(), tmp).replace(/\\/g, "/");
    try {
      const binDir = path.join(tmp, "bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(
        path.join(tmp, ".env.production"),
        "POSTGRES_USER=unity_app\nPOSTGRES_DB=unity_database\nPOSTGRES_PASSWORD=topsecret\n",
      );
      fs.writeFileSync(
        path.join(binDir, "docker"),
        `#!/usr/bin/env bash
if [ "$1" = "inspect" ]; then
  echo "healthy"
  exit 0
fi
if [ "$1" = "exec" ] && [ "$2" = "unity-postgres" ]; then
  echo "psql: connection refused" >&2
  exit 2
fi
exit 0
`,
        { mode: 0o755 },
      );

      const res = spawnSync(
        BASH_BIN,
        [relScript, "ghcr.io/fangscript/unitydatabasegroup@sha256:testdigest", "false"],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            UNITY_APP_DIR: relTmp,
            UNITY_DOCKER_BIN: path.resolve(binDir, "docker").replace(/\\/g, "/"),
          },
        },
      );

      expect(res.status).not.toBe(0);
      expect(res.stdout).not.toContain("First deployment detected");
      expect(res.stderr).toContain("[deploy] ERROR: command failed at line");
      expect(res.stderr).not.toContain("topsecret");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 20_000);
});
