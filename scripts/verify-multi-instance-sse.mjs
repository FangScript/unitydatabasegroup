import { spawn } from "node:child_process";
import { randomUUID, scryptSync } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { fromCrossJSON, fromJSON, toJSON } from "seroval";

const HOST = "127.0.0.1";
const PORT_A = 8091;
const PORT_B = 8092;
const ORIGIN_A = `http://${HOST}:${PORT_A}`;
const ORIGIN_B = `http://${HOST}:${PORT_B}`;

function getDatabaseUrl() {
  const url = (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "").trim();
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL or DATABASE_URL must be set to a migrated PostgreSQL 16 database.",
    );
  }
  return url;
}

function findServerFnIds() {
  const serverDir = path.resolve(process.cwd(), ".output", "server");
  const entryPath = path.join(serverDir, "index.mjs");
  if (!existsSync(entryPath)) {
    throw new Error("Missing .output/server/index.mjs. Run `npm run build` first.");
  }

  const resolverFile = readdirSync(serverDir).find(
    (name) => name.includes("server-fn-resolver") && name.endsWith(".mjs"),
  );
  if (!resolverFile) {
    throw new Error("Missing TanStack Start server-fn-resolver manifest in .output/server.");
  }

  const source = readFileSync(path.join(serverDir, resolverFile), "utf8");
  const extractId = (handlerName) => {
    const escaped = handlerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = source.match(
      new RegExp(`"([a-f0-9]{64})"\\s*:\\s*\\{\\s*functionName:\\s*"${escaped}"`, "m"),
    );
    if (!match?.[1]) {
      throw new Error(`Could not resolve serverFn ID for ${handlerName} in ${resolverFile}`);
    }
    return match[1];
  };

  return {
    entryPath,
    loginAdminFnId: extractId("loginAdminFn_createServerFn_handler"),
    saveCmsRecordFnId: extractId("saveCmsRecordFn_createServerFn_handler"),
    removeCmsRecordFnId: extractId("removeCmsRecordFn_createServerFn_handler"),
    submitLeadFnId: extractId("submitLeadFn_createServerFn_handler"),
  };
}

function hashScryptPassword(password) {
  const salt = randomUUID().replace(/-/g, "");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function startServerInstance(label, port, entryPath, env) {
  const logs = [];
  const child = spawn(process.execPath, [entryPath], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      ...env,
      HOST,
      PORT: String(port),
      NITRO_PORT: String(port),
      APP_URL: `http://${HOST}:${port}`,
      SITE_URL: `http://${HOST}:${port}`,
    },
  });

  const appendLog = (chunk) => {
    const text = chunk.toString("utf8");
    logs.push(text);
    if (logs.length > 100) logs.shift();
  };
  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);

  return { label, child, logs };
}

async function stopServerInstance(proc) {
  if (!proc?.child || proc.child.exitCode !== null) return;
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    proc.child.once("exit", finish);
    try {
      proc.child.kill("SIGTERM");
    } catch {
      finish();
      return;
    }
    setTimeout(() => {
      if (proc.child.exitCode === null) {
        try {
          proc.child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
      finish();
    }, 2_500).unref();
  });
}

async function waitForReady(origin, proc, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.child.exitCode !== null) {
      throw new Error(
        `${proc.label} exited prematurely with code ${proc.child.exitCode}.\nLogs:\n${proc.logs.join("")}`,
      );
    }
    try {
      const res = await fetch(`${origin}/api/health/ready`, {
        headers: { "Cache-Control": "no-store" },
      });
      if (res.ok) {
        const body = await res.json();
        if (body?.status === "ready") return;
      }
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Timed out waiting for ${proc.label} readiness at ${origin}.\nLogs:\n${proc.logs.join("")}`,
  );
}

async function callServerFn(origin, serverFnId, data, cookie) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "x-tsr-serverFn": "true",
    Origin: origin,
    Referer: `${origin}/admin`,
  };
  if (cookie) {
    headers["Cookie"] = cookie;
  }

  const res = await fetch(`${origin}/_serverFn/${serverFnId}`, {
    method: "POST",
    headers,
    body: JSON.stringify(toJSON({ data })),
  });

  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")]
        : [];
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`ServerFn ${serverFnId} at ${origin} failed with HTTP ${res.status}: ${text}`);
  }
  let parsed = null;
  try {
    const rawJson = JSON.parse(text);
    if (res.headers.get("x-tss-serialized")) {
      parsed =
        rawJson && typeof rawJson === "object" && "f" in rawJson
          ? fromJSON(rawJson)
          : fromCrossJSON(rawJson, { refs: new Map() });
    } else {
      parsed = rawJson;
    }
  } catch {
    parsed = text;
  }
  return { status: res.status, data: parsed, setCookies };
}

function openSseClient(url, cookie) {
  const controller = new AbortController();
  const events = [];
  const waiters = [];
  let connected = false;
  let connectedScope = null;
  let resolveConnected;
  let rejectConnected;
  const connectedPromise = new Promise((res, rej) => {
    resolveConnected = res;
    rejectConnected = rej;
  });

  const headers = { Accept: "text/event-stream" };
  if (cookie) {
    headers["Cookie"] = cookie;
  }

  const notifyWaiters = (evt) => {
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      const waiter = waiters[i];
      if (waiter.predicate(evt)) {
        clearTimeout(waiter.timer);
        waiters.splice(i, 1);
        waiter.resolve(evt);
      }
    }
  };

  void (async () => {
    try {
      const response = await fetch(url, { headers, signal: controller.signal });
      if (!response.ok || !response.body) {
        throw new Error(`SSE connect failed (${response.status}) at ${url}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let splitIdx = buffer.indexOf("\n\n");
        while (splitIdx !== -1) {
          const block = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx + 2);
          splitIdx = buffer.indexOf("\n\n");

          if (!block.trim() || block.startsWith(":")) continue;
          let eventName = "message";
          const dataLines = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) {
              eventName = line.slice("event:".length).trim();
            } else if (line.startsWith("data:")) {
              dataLines.push(line.slice("data:".length).trim());
            }
          }
          const rawData = dataLines.join("\n");
          let payload = rawData;
          try {
            payload = JSON.parse(rawData);
          } catch {
            // leave raw string
          }
          const evt = { event: eventName, data: payload, receivedAt: Date.now() };
          events.push(evt);
          if (eventName === "connected" && !connected) {
            connected = true;
            connectedScope = payload?.scope ?? null;
            resolveConnected(connectedScope);
          }
          notifyWaiters(evt);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted && !connected) {
        rejectConnected(err);
      }
    }
  })();

  const waitForEvent = (predicate, timeoutMs = 2000, label = "SSE event") => {
    const existing = events.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) waiters.splice(idx, 1);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`));
      }, timeoutMs);
      waiters.push({ predicate, resolve, timer });
    });
  };

  return {
    events,
    connectedPromise,
    waitForEvent,
    close: () => controller.abort(),
  };
}

async function main() {
  const databaseUrl = getDatabaseUrl();
  const { entryPath, loginAdminFnId, saveCmsRecordFnId, removeCmsRecordFnId, submitLeadFnId } =
    findServerFnIds();

  const uid = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const adminId = `sse-admin-${uid}`;
  const adminEmail = `sse-admin-${uid}@unity.test`;
  const adminPassword = `SseVerify!${randomUUID()}`;
  const serviceId = `sse-synth-svc-${uid}`;
  const leadId = `sse-synth-lead-${uid}`;
  const sessionSecret = randomUUID() + randomUUID();
  const tempRoot = mkdtempSync(path.join(tmpdir(), "unity-sse-verify-"));

  const pgClient = new pg.Client({ connectionString: databaseUrl });
  await pgClient.connect();

  let instanceA = null;
  let instanceB = null;
  let anonSse = null;
  let adminSse = null;

  try {
    await pgClient.query(
      `INSERT INTO admin_users (id, name, email, role, department, status, password_hash)
       VALUES ($1, $2, $3, 'Super Admin', 'Verification', 'Active', $4)`,
      [adminId, "SSE Verification Admin", adminEmail, hashScryptPassword(adminPassword)],
    );

    const sharedEnv = {
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      DATABASE_URL: databaseUrl,
      UNITY_SESSION_SECRET: sessionSecret,
      PG_POOL_MAX: "4",
      UPLOAD_DIR: path.join(tempRoot, "uploads"),
      RESUME_DIR: path.join(tempRoot, "resumes"),
      EMAIL_ATTACHMENT_DIR: path.join(tempRoot, "email"),
      CONTRACTS_DIR: path.join(tempRoot, "contracts"),
    };

    instanceA = startServerInstance("Instance A (8091)", PORT_A, entryPath, sharedEnv);
    instanceB = startServerInstance("Instance B (8092)", PORT_B, entryPath, sharedEnv);

    await Promise.all([waitForReady(ORIGIN_A, instanceA), waitForReady(ORIGIN_B, instanceB)]);
    console.log(`[sse-verify] Both instances ready: ${ORIGIN_A} and ${ORIGIN_B}`);

    // Authenticate on Instance A
    const loginRes = await callServerFn(ORIGIN_A, loginAdminFnId, {
      email: adminEmail,
      password: adminPassword,
    });
    const loginBody = loginRes.data?.result ?? loginRes.data;
    if (!loginBody?.ok) {
      throw new Error(`Admin login on Instance A failed: ${JSON.stringify(loginRes.data)}`);
    }
    const sessionCookieLine = loginRes.setCookies.find((c) => c.startsWith("unity_admin_session="));
    if (!sessionCookieLine) {
      throw new Error("Instance A login did not return unity_admin_session Set-Cookie.");
    }
    const adminCookie = sessionCookieLine.split(";")[0];

    // Connect anonymous + admin SSE streams to Instance B
    anonSse = openSseClient(`${ORIGIN_B}/api/cms/events`, null);
    adminSse = openSseClient(`${ORIGIN_B}/api/cms/events`, adminCookie);

    const [anonScope, adminScope] = await Promise.all([
      Promise.race([
        anonSse.connectedPromise,
        new Promise((_, rej) => setTimeout(() => rej(new Error("Anon SSE connect timeout")), 5000)),
      ]),
      Promise.race([
        adminSse.connectedPromise,
        new Promise((_, rej) =>
          setTimeout(() => rej(new Error("Admin SSE connect timeout")), 5000),
        ),
      ]),
    ]);

    if (anonScope !== "public" || adminScope !== "admin") {
      throw new Error(`Unexpected SSE scopes: anon=${anonScope}, admin=${adminScope}`);
    }
    console.log("[sse-verify] Connected anonymous (public) & admin SSE streams on Instance B");

    // 1. Draft mutation on Instance A -> content.updated must reach Admin SSE ONLY (not Anonymous SSE)
    const draftStart = Date.now();
    await callServerFn(
      ORIGIN_A,
      saveCmsRecordFnId,
      {
        collection: "services",
        item: {
          id: serviceId,
          title: `SSE Multi-Instance Service Draft ${uid}`,
          subtitle: "Cross-instance PG LISTEN/NOTIFY draft",
          category: "Database Engineering",
          status: "Draft",
          content: "Draft body for multi-instance SSE verification.",
          date: "Dec 26, 2026",
          image: "",
          email: "",
          role: "",
          source: "",
        },
      },
      adminCookie,
    );
    await adminSse.waitForEvent(
      (e) => e.event === "cms-update" && e.data?.type === "content.updated",
      2000,
      "admin SSE content.updated",
    );
    const draftLatencyMs = Date.now() - draftStart;
    console.log(`[sse-verify] Admin SSE received content.updated in ${draftLatencyMs}ms`);

    // 2. Public lead mutation on Instance A -> lead.created must reach Admin SSE ONLY (not Anonymous SSE)
    const leadStart = Date.now();
    await callServerFn(ORIGIN_A, submitLeadFnId, {
      id: leadId,
      title: `SSE Test Lead ${uid}`,
      subtitle: "Verification Corp",
      category: "Database Performance",
      status: "New",
      content: "Testing cross-instance SSE lead filtering.",
      date: "Dec 26, 2026",
      image: "",
      email: `sse-lead-${uid}@example.com`,
      role: "555-0199",
      source: "Website Form",
    });
    await adminSse.waitForEvent(
      (e) => e.event === "cms-update" && e.data?.type === "lead.created",
      2000,
      "admin SSE lead.created",
    );
    console.log(`[sse-verify] Admin SSE received lead.created in ${Date.now() - leadStart}ms`);

    // 3. Publish mutation on Instance A -> content.published must reach BOTH Admin & Anonymous SSE < 2000ms
    const publishedTitle = `SSE Multi-Instance Service Published ${uid}`;
    const publishStart = Date.now();
    await callServerFn(
      ORIGIN_A,
      saveCmsRecordFnId,
      {
        collection: "services",
        item: {
          id: serviceId,
          title: publishedTitle,
          subtitle: "Cross-instance PG LISTEN/NOTIFY published",
          category: "Database Engineering",
          status: "Published",
          content: "Published body for multi-instance SSE verification.",
          date: "Dec 26, 2026",
          image: "",
          email: "",
          role: "",
          source: "",
        },
      },
      adminCookie,
    );

    await Promise.all([
      adminSse.waitForEvent(
        (e) => e.event === "cms-update" && e.data?.type === "content.published",
        2000,
        "admin SSE content.published",
      ),
      anonSse.waitForEvent(
        (e) => e.event === "cms-update" && e.data?.type === "content.published",
        2000,
        "anonymous SSE content.published",
      ),
    ]);
    const publishLatencyMs = Date.now() - publishStart;
    console.log(
      `[sse-verify] Both Admin & Anonymous SSE on Instance B received content.published in ${publishLatencyMs}ms`,
    );

    // Give a brief settle window and assert anonymous stream never leaked private events
    await new Promise((r) => setTimeout(r, 150));
    const anonTypes = anonSse.events
      .filter((e) => e.event === "cms-update")
      .map((e) => e.data?.type);
    if (anonTypes.includes("content.updated") || anonTypes.includes("lead.created")) {
      throw new Error(`Anonymous SSE stream leaked private events: ${JSON.stringify(anonTypes)}`);
    }

    // 4. Verify Instance B /api/public/cms-state reflects the published record from PostgreSQL
    const stateRes = await fetch(`${ORIGIN_B}/api/public/cms-state`, {
      headers: { "Cache-Control": "no-store" },
    });
    if (!stateRes.ok) {
      throw new Error(`GET ${ORIGIN_B}/api/public/cms-state failed: ${stateRes.status}`);
    }
    const stateJson = await stateRes.json();
    const syncedSvc = (stateJson?.collections?.services ?? []).find((s) => s.id === serviceId);
    if (!syncedSvc || syncedSvc.title !== publishedTitle || syncedSvc.status !== "Published") {
      throw new Error(
        `Instance B /api/public/cms-state did not reflect published service ${serviceId}: ${JSON.stringify(syncedSvc)}`,
      );
    }
    console.log("[sse-verify] Instance B /api/public/cms-state verified published record");

    // Remove synthetic service via Instance A before teardown so RAG/CMS stay clean
    await callServerFn(
      ORIGIN_A,
      removeCmsRecordFnId,
      { collection: "services", id: serviceId },
      adminCookie,
    ).catch(() => {});

    console.log("[sse-verify] PASS: Multi-instance PG LISTEN/NOTIFY SSE verified cleanly.");
  } finally {
    anonSse?.close();
    adminSse?.close();
    await Promise.all([stopServerInstance(instanceA), stopServerInstance(instanceB)]);

    // Clean up all synthetic test rows from PostgreSQL
    await pgClient.query("DELETE FROM services WHERE id = $1", [serviceId]).catch(() => {});
    await pgClient
      .query("DELETE FROM content_revisions WHERE record_id = $1", [serviceId])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM rag_sources WHERE source_id LIKE $1", [`%${uid}%`])
      .catch(() => {});
    await pgClient.query("DELETE FROM leads WHERE id = $1", [leadId]).catch(() => {});
    await pgClient
      .query("DELETE FROM notifications WHERE title LIKE $1 OR message LIKE $1", [`%${uid}%`])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM audit_logs WHERE actor_user_id = $1 OR entity_id IN ($1, $2, $3)", [
        adminId,
        serviceId,
        leadId,
      ])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM admin_sessions WHERE user_id = $1", [adminId])
      .catch(() => {});
    await pgClient.query("DELETE FROM admin_users WHERE id = $1", [adminId]).catch(() => {});
    await pgClient.end().catch(() => {});
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[sse-verify] FAILED:", err);
  process.exitCode = 1;
});
