import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";

const HOST = "127.0.0.1";
const PORT = Number(process.env.ACCEPTANCE_PORT || 8095);
const ORIGIN = `http://${HOST}:${PORT}`;

const VIEWPORTS = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "390x844", width: 390, height: 844 },
];

const OUT_DIR = path.resolve(process.cwd(), "docs", "acceptance", "final-release");
const SHOTS_DIR = path.join(OUT_DIR, "screenshots");

function getDatabaseUrl() {
  const url = (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "").trim();
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL or DATABASE_URL must be set to a migrated PostgreSQL 16 database.",
    );
  }
  return url;
}

function hashAdminPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function hashPortalPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function startAppServer(databaseUrl, tempRoot) {
  const entryPath = path.resolve(process.cwd(), ".output", "server", "index.mjs");
  if (!existsSync(entryPath)) {
    throw new Error("Missing .output/server/index.mjs. Run `npm run build` first.");
  }
  const secret = randomBytes(32).toString("hex");
  const logs = [];
  const child = spawn(process.execPath, [entryPath], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      ESIGN_ENABLED: "false",
      HIRING_SMTP_ENABLED: "false",
      EMAIL_SYNC_ENABLED: "false",
      UNITY_SIGNING_APPROVED: "false",
      HOST,
      PORT: String(PORT),
      NITRO_PORT: String(PORT),
      APP_ORIGIN: ORIGIN,
      APP_URL: ORIGIN,
      SITE_URL: ORIGIN,
      DATABASE_URL: databaseUrl,
      SESSION_SECRET: secret,
      UNITY_SESSION_SECRET: secret,
      PG_POOL_MAX: "6",
      UPLOAD_DIR: path.join(tempRoot, "uploads"),
      RESUME_DIR: path.join(tempRoot, "resumes"),
      EMAIL_ATTACHMENT_DIR: path.join(tempRoot, "email"),
      CONTRACTS_DIR: path.join(tempRoot, "contracts"),
      EMPLOYEE_DOCUMENTS_DIR: path.join(tempRoot, "employee-docs"),
    },
  });

  const appendLog = (chunk) => {
    const text = chunk.toString("utf8");
    logs.push(text);
    if (logs.length > 120) logs.shift();
  };
  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);

  return { child, logs };
}

async function stopAppServer(proc) {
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
    }, 3000).unref();
  });
}

async function waitForReady(proc, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.child.exitCode !== null) {
      throw new Error(
        `App server exited early with code ${proc.child.exitCode}.\nLogs:\n${proc.logs.join("")}`,
      );
    }
    try {
      const res = await fetch(`${ORIGIN}/api/health/ready`, {
        headers: { "Cache-Control": "no-store" },
      });
      if (res.ok) {
        const body = await res.json();
        if (body?.status === "ready") return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Timed out waiting for ${ORIGIN}/api/health/ready.\nLogs:\n${proc.logs.join("")}`,
  );
}

function attachNetworkListeners(page, routeRecord) {
  const onConsole = (msg) => {
    if (msg.type() === "error") {
      routeRecord.consoleErrors.push(msg.text());
    }
  };
  const onPageError = (err) => {
    routeRecord.pageErrors.push(err.message || String(err));
  };
  const onResponse = (res) => {
    if (res.status() >= 400) {
      routeRecord.httpFailures.push(`${res.status()} ${res.url()}`);
    }
  };
  const onRequestFailed = (req) => {
    const url = req.url();
    const errText = req.failure()?.errorText || "unknown";
    // Ignore benign ERR_ABORTED on /api/cms/events SSE streams caused by navigation/teardown
    if (url.includes("/api/cms/events") && errText.includes("ERR_ABORTED")) {
      return;
    }
    routeRecord.requestFailed.push(`${errText} ${url}`);
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  page.on("requestfailed", onRequestFailed);

  return () => {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
    page.off("requestfailed", onRequestFailed);
  };
}

async function waitForPageSettled(page) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForFunction(
    () => {
      const text = document.body?.innerText || "";
      if (text.includes("Verifying client portal session...")) return false;
      if (text.includes("Aggregating PostgreSQL operational metrics…")) return false;
      if (text.includes("Loading workspace")) return false;
      return document.readyState === "complete";
    },
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(450);
}

async function captureRouteViewport(context, routeMeta, vp) {
  const page = await context.newPage();
  await page.setViewportSize({ width: vp.width, height: vp.height });

  const record = {
    id: routeMeta.id,
    route: routeMeta.path,
    label: routeMeta.label,
    viewport: vp.name,
    width: vp.width,
    height: vp.height,
    status: 0,
    loadMs: 0,
    horizontalOverflow: false,
    scrollWidth: 0,
    innerWidth: vp.width,
    consoleErrors: [],
    pageErrors: [],
    httpFailures: [],
    requestFailed: [],
    screenshot: `${routeMeta.id}-${vp.name}.png`,
  };

  const detach = attachNetworkListeners(page, record);
  const start = Date.now();
  try {
    const resp = await page.goto(`${ORIGIN}${routeMeta.path}`, {
      waitUntil: "load",
      timeout: 20_000,
    });
    record.status = resp ? resp.status() : 0;
    await waitForPageSettled(page);
    if (routeMeta.afterGoto) {
      await routeMeta.afterGoto(page);
      await page.waitForTimeout(300);
    }
    record.loadMs = Date.now() - start;

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    record.scrollWidth = metrics.scrollWidth;
    record.innerWidth = metrics.innerWidth;
    record.horizontalOverflow = metrics.scrollWidth > metrics.innerWidth + 1;

    await page.screenshot({
      path: path.join(SHOTS_DIR, record.screenshot),
      fullPage: true,
    });
  } finally {
    detach();
    await page.close().catch(() => {});
  }

  record.passed =
    record.status > 0 &&
    record.status < 400 &&
    record.consoleErrors.length === 0 &&
    record.pageErrors.length === 0 &&
    record.httpFailures.length === 0 &&
    record.requestFailed.length === 0 &&
    record.horizontalOverflow === false;

  return record;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildHtmlReport(results) {
  const totalChecks = results.captures.length;
  const passedChecks = results.captures.filter((c) => c.passed).length;
  const overflowCount = results.captures.filter((c) => c.horizontalOverflow).length;
  const errorCount = results.captures.reduce(
    (sum, c) =>
      sum +
      c.consoleErrors.length +
      c.pageErrors.length +
      c.httpFailures.length +
      c.requestFailed.length,
    0,
  );
  const flowsPassed = results.flows.filter((f) => f.passed).length;

  const flowRows = results.flows
    .map(
      (f) => `<tr>
        <td><code>${escapeHtml(f.name)}</code></td>
        <td><span class="badge ${f.passed ? "ok" : "fail"}">${f.passed ? "PASS" : "FAIL"}</span></td>
        <td>${escapeHtml(f.detail)}</td>
      </tr>`,
    )
    .join("\n");

  const matrixRows = results.captures
    .map(
      (c) => `<tr>
        <td><code>${escapeHtml(c.route)}</code> (${escapeHtml(c.label)})</td>
        <td>${escapeHtml(c.viewport)}</td>
        <td>${c.status}</td>
        <td>${c.loadMs}ms</td>
        <td>${c.scrollWidth} / ${c.innerWidth} (${c.horizontalOverflow ? "OVERFLOW" : "OK"})</td>
        <td>${c.consoleErrors.length + c.pageErrors.length} / ${c.httpFailures.length + c.requestFailed.length}</td>
        <td><span class="badge ${c.passed ? "ok" : "fail"}">${c.passed ? "PASS" : "FAIL"}</span></td>
      </tr>`,
    )
    .join("\n");

  const galleryCards = results.captures
    .map(
      (c) => `<figure>
        <a href="screenshots/${escapeHtml(c.screenshot)}" target="_blank">
          <img src="screenshots/${escapeHtml(c.screenshot)}" alt="${escapeHtml(c.label)} ${escapeHtml(c.viewport)}" loading="lazy" />
        </a>
        <figcaption>
          <strong>${escapeHtml(c.label)}</strong> · ${escapeHtml(c.viewport)}
          <span class="badge ${c.passed ? "ok" : "fail"}" style="float:right">${c.passed ? "PASS" : "FAIL"}</span>
          <div class="meta"><code>${escapeHtml(c.route)}</code> · ${c.scrollWidth}×${c.innerWidth}</div>
        </figcaption>
      </figure>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Unity Database Group — Enterprise Visual & Functional Acceptance</title>
    <style>
      body {
        font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        margin: 0;
        background: #f6f2fc;
        color: #241634;
      }
      header {
        background: #3b1e54;
        color: #fff;
        padding: 1.5rem 2rem;
      }
      header h1 {
        margin: 0 0 0.35rem;
        font-size: 1.45rem;
      }
      header p {
        margin: 0;
        opacity: 0.88;
        font-size: 0.9rem;
      }
      main {
        max-width: 1320px;
        margin: 0 auto;
        padding: 1.5rem 1.5rem 3rem;
        display: grid;
        gap: 1.5rem;
      }
      .kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
        gap: 1rem;
      }
      .card {
        background: #fff;
        border: 1px solid #e5dcf0;
        border-radius: 12px;
        padding: 1rem 1.25rem;
        overflow-x: auto;
      }
      .kpi span {
        font-size: 0.78rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #6b5b7d;
      }
      .kpi strong {
        display: block;
        margin-top: 0.25rem;
        font-size: 1.6rem;
        color: #4c1d95;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.84rem;
      }
      th, td {
        text-align: left;
        padding: 0.55rem 0.65rem;
        border-bottom: 1px solid #eee7f6;
      }
      th {
        background: #faf8fd;
        color: #5b4b70;
      }
      .badge {
        display: inline-block;
        padding: 0.15rem 0.5rem;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 700;
      }
      .badge.ok {
        background: #dcfce7;
        color: #166534;
      }
      .badge.fail {
        background: #fee2e2;
        color: #991b1b;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 1rem;
      }
      figure {
        margin: 0;
        border: 1px solid #e5dcf0;
        border-radius: 10px;
        overflow: hidden;
        background: #fff;
      }
      figure img {
        width: 100%;
        height: 180px;
        object-fit: cover;
        object-position: top;
        display: block;
        background: #f1edf7;
      }
      figcaption {
        padding: 0.65rem 0.8rem;
        font-size: 0.8rem;
      }
      .meta {
        margin-top: 0.25rem;
        color: #6b5b7d;
        font-size: 0.75rem;
      }
    </style>
  </head>
  <body>
    <header>
      <h1>Unity Database Group, LLC — Enterprise Browser Acceptance Report</h1>
      <p>
        Generated ${escapeHtml(results.generatedAt)} · Playwright Chrome (headless) · 6 Viewports (1920, 1440, 1280, 1024, 768, 390)
      </p>
    </header>
    <main>
      <section class="kpis">
        <div class="card kpi"><span>Route × Viewport Checks</span><strong>${passedChecks} / ${totalChecks}</strong></div>
        <div class="card kpi"><span>Interactive Browser Flows</span><strong>${flowsPassed} / ${results.flows.length}</strong></div>
        <div class="card kpi"><span>Horizontal Overflows</span><strong>${overflowCount}</strong></div>
        <div class="card kpi"><span>Console / Page / HTTP Errors</span><strong>${errorCount}</strong></div>
      </section>

      <section class="card">
        <h2>Interactive Enterprise Flows Verified</h2>
        <table>
          <thead><tr><th>Flow</th><th>Status</th><th>Evidence</th></tr></thead>
          <tbody>${flowRows}</tbody>
        </table>
      </section>

      <section class="card">
        <h2>Responsive Route × Viewport Audit Matrix</h2>
        <table>
          <thead>
            <tr>
              <th>Route</th>
              <th>Viewport</th>
              <th>HTTP</th>
              <th>Load</th>
              <th>Width (scroll / inner)</th>
              <th>JS / Net Errors</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>${matrixRows}</tbody>
        </table>
      </section>

      <section class="card">
        <h2>Actual Playwright Screenshots (${totalChecks} Captures)</h2>
        <div class="grid">${galleryCards}</div>
      </section>
    </main>
  </body>
</html>
`;
}

async function main() {
  const databaseUrl = getDatabaseUrl();
  mkdirSync(SHOTS_DIR, { recursive: true });
  const tempRoot = mkdtempSync(path.join(tmpdir(), "unity-pw-acceptance-"));
  const uid = `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;

  const adminId = `pw-admin-${uid}`;
  const adminEmail = `pw-admin-${uid}@unity.test`;
  const adminPassword = `PwAdminStrong!${randomUUID()}`;
  const viewerId = `pw-viewer-${uid}`;
  const viewerEmail = `pw-viewer-${uid}@unity.test`;
  const viewerPassword = `PwViewerStrong!${randomUUID()}`;

  const clientId = `pw-cli-${uid}`;
  const portalUserId = `pw-pu-${uid}`;
  const portalEmail = `pw-portal-${uid}@example.com`;
  const portalPassword = `PwPortalStrong!${randomUUID()}`;

  const jobId = `pw-job-${uid}`;
  const appId = `pw-app-${uid}`;
  const contractId = `pw-ctr-${uid}`;
  const seedProjId = `pw-prj-${uid}`;
  const seedInvId = `pw-inv-${uid}`;
  const linkedInvoiceTitle = `Project delivery invoice ${uid}`;
  const seedExpId = `pw-exp-${uid}`;
  const seedTktId = `pw-tkt-${uid}`;
  const seedDelivId = `pw-dlv-${uid}`;
  const seedMsId = `pw-ms-${uid}`;
  const seedTaskId = `pw-tsk-${uid}`;
  const seedCrmTaskId = `pw-crm-tsk-${uid}`;

  const pgClient = new pg.Client({ connectionString: databaseUrl });
  await pgClient.connect();

  let serverProc = null;
  let browser = null;

  try {
    // Seed disposable synthetic baseline records in PostgreSQL so every workspace renders rich live data
    await pgClient.query(
      `INSERT INTO admin_users (id, name, email, role, department, status, is_authorized_signatory, password_hash)
       VALUES ($1, $2, $3, 'Super Admin', 'Operations', 'Active', true, $4)`,
      [adminId, "Enterprise Acceptance Admin", adminEmail, hashAdminPassword(adminPassword)],
    );
    await pgClient.query(
      `INSERT INTO admin_users (id, name, email, role, department, status, password_hash)
       VALUES ($1, 'HR Unauthorized Viewer', $2, 'Viewer', 'Operations', 'Active', $3)`,
      [viewerId, viewerEmail, hashAdminPassword(viewerPassword)],
    );

    await pgClient.query(
      `INSERT INTO clients (id, company_name, contact_name, email, industry, status)
       VALUES ($1, $2, 'Jordan Sponsor', $3, 'FinTech', 'Active')`,
      [clientId, `Northwind Acceptance ${uid}`, `sponsor-${uid}@example.com`],
    );

    await pgClient.query(
      `INSERT INTO client_users (id, email, full_name, password_hash, status)
       VALUES ($1, $2, 'Jordan Sponsor', $3, 'Active')`,
      [portalUserId, portalEmail, hashPortalPassword(portalPassword)],
    );
    await pgClient.query(
      `INSERT INTO client_memberships (client_user_id, client_id, role)
       VALUES ($1, $2, 'Client Administrator')`,
      [portalUserId, clientId],
    );

    await pgClient.query(
      `INSERT INTO job_postings (id, title, category, status, content)
       VALUES ($1, $2, 'Database Engineering', 'Published', 'PostgreSQL 16 HA architecture')`,
      [jobId, `Acceptance SRE ${uid}`],
    );
    await pgClient.query(
      `INSERT INTO job_applications (id, job_id, job_title, candidate_name, candidate_email, status)
       VALUES ($1, $2, $3, $4, $5, 'New')`,
      [appId, jobId, `Acceptance SRE ${uid}`, `Casey Engineer ${uid}`, `casey-${uid}@example.com`],
    );
    await pgClient.query(
      `INSERT INTO contracts (id, client_id, category, title, status, currency, contract_amount_usd)
       VALUES ($1, $2, 'Client Services Agreement', $3, 'Sent', 'USD', 25000)`,
      [contractId, clientId, `Acceptance MSA ${uid}`],
    );
    await pgClient.query(
      `UPDATE hiring_cases SET recruiter = $2, contract = $3 WHERE application = $1`,
      [appId, adminId, contractId],
    );
    await pgClient.query(
      `INSERT INTO personnel_profiles (application, contract, manager, start_date, engagement, tasks, status)
       VALUES ($1, $2, 'VP Engineering', '2026-01-15', 'Full-time', '["Security Training","Cluster Access"]'::jsonb, 'Active')`,
      [appId, contractId],
    );

    const todayIso = new Date().toISOString().slice(0, 10);
    await pgClient.query(
      `INSERT INTO projects (id, reference_code, name, client_id, manager_user_id, service_division, status, health, priority, currency, budget_cents, start_date, target_date)
       VALUES ($1, $2, $3, $4, $5, 'Database & Cloud', 'Active', 'On Track', 'High', 'USD', 2500000, $6, '2027-02-15')`,
      [
        seedProjId,
        `PRJ-ACC-${uid.slice(-4)}`,
        `PG16 HA Cluster ${uid}`,
        clientId,
        adminId,
        todayIso,
      ],
    );
    await pgClient.query(
      `INSERT INTO project_milestones (id, project_id, title, due_date, status)
       VALUES ($1, $2, 'Production Cutover', $3, 'In Progress')`,
      [seedMsId, seedProjId, todayIso],
    );
    await pgClient.query(
      `INSERT INTO project_tasks (id, project_id, milestone_id, title, status, priority, assigned_user_id, due_date, estimated_minutes)
       VALUES ($1, $2, $3, $4, 'In Progress', 'High', $5, $6, 180)`,
      [seedTaskId, seedProjId, seedMsId, `Verify streaming replication ${uid}`, adminId, todayIso],
    );
    await pgClient.query(
      `INSERT INTO project_deliverables (id, project_id, milestone_id, title, description, version_label, status, client_visible, submitted_by)
       VALUES ($1, $2, $3, $4, 'Architecture sign-off package', 'v1.0', 'Submitted', true, $5)`,
      [seedDelivId, seedProjId, seedMsId, `HA Architecture Package ${uid}`, adminId],
    );
    await pgClient.query(
      `INSERT INTO crm_tasks (id, title, task_type, assigned_user_id, due_at, priority)
       VALUES ($1, $2, 'Follow-up', $3, now(), 'High')`,
      [seedCrmTaskId, `Executive QBR prep ${uid}`, adminId],
    );
    await pgClient.query(
      `INSERT INTO invoices (id, reference_code, title, client_id, project_id, currency, subtotal_cents, total_cents, paid_cents, status, issue_date, due_date)
       VALUES ($1, $2, $3, $4, $5, 'USD', 750000, 750000, 250000, 'Partially Paid', $6, '2027-01-31')`,
      [
        seedInvId,
        `INV-ACC-${uid.slice(-4)}`,
        `Phase 1 Retainer ${uid}`,
        clientId,
        seedProjId,
        todayIso,
      ],
    );
    await pgClient.query(
      `INSERT INTO invoice_items (invoice_id, sort_order, description, quantity, unit_price_cents, line_total_cents)
       VALUES ($1, 0, 'PostgreSQL 16 HA Architecture', 1, 750000, 750000)`,
      [seedInvId],
    );
    await pgClient.query(
      `INSERT INTO payments (id, invoice_id, reference_code, currency, amount_cents, method, recorded_by)
       VALUES ($1, $2, $3, 'USD', 250000, 'ACH', $4)`,
      [`pw-pay-${uid}`, seedInvId, `ACH-${uid}`, adminId],
    );
    await pgClient.query(
      `INSERT INTO expenses (id, project_id, category, vendor, description, currency, amount_cents, incurred_date, status, submitted_by, approved_by, approved_at)
       VALUES ($1, $2, 'Cloud & Infrastructure', 'AWS', $3, 'USD', 45000, $4, 'Approved', $5, $5, now())`,
      [seedExpId, seedProjId, `RDS Bench ${uid}`, todayIso, adminId],
    );
    await pgClient.query(
      `INSERT INTO support_tickets (id, reference_code, client_id, project_id, subject, description, category, priority, status, assigned_user_id, sla_due_at)
       VALUES ($1, $2, $3, $4, $5, 'Replica lag spike during analytics window.', 'Technical', 'High', 'Assigned', $6, now() + interval '6 hours')`,
      [
        seedTktId,
        `TKT-ACC-${uid.slice(-4)}`,
        clientId,
        seedProjId,
        `Replica Lag Alert ${uid}`,
        adminId,
      ],
    );

    serverProc = startAppServer(databaseUrl, tempRoot);
    await waitForReady(serverProc);
    console.log(`[pw-accept] App server ready at ${ORIGIN}`);

    browser = await chromium.launch({ channel: "chrome", headless: true });

    const flows = [];

    // -------------------------------------------------------------------------
    // Context 1: Admin Authenticated Session + Interactive Enterprise Flows
    // -------------------------------------------------------------------------
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminContext.newPage();

    // Flow 1: Admin Login on /admin
    await adminPage.goto(`${ORIGIN}/admin`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.getByPlaceholder("admin@unitydatabasegroup.com").fill(adminEmail);
    await adminPage.getByPlaceholder("Enter admin password").fill(adminPassword);
    await adminPage.getByRole("button", { name: /Sign In to Dashboard/i }).click();
    await adminPage.waitForSelector("text=YOUR WORKSPACE AT A GLANCE", { timeout: 15_000 });
    flows.push({
      name: "admin_login",
      passed: true,
      detail: "Authenticated via /admin login form and loaded dashboard.",
    });

    // Flow 2: Create Project interactively on /admin/projects
    await adminPage.goto(`${ORIGIN}/admin/projects`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    const createdProjName = `Playwright Interactive Project ${uid}`;
    await adminPage.getByRole("button", { name: /New Project/i }).click();
    await adminPage.getByPlaceholder("Enterprise Migration Phase 1").fill(createdProjName);
    await adminPage.getByRole("button", { name: /^Create Project$/i }).click();
    await adminPage.locator("table").getByText(createdProjName).waitFor({
      state: "visible",
      timeout: 15_000,
    });
    flows.push({
      name: "projects_create_ui",
      passed: true,
      detail: `Created project "${createdProjName}" in /admin/projects UI.`,
    });
    const projectStatus = async () =>
      (
        await pgClient.query(
          "select id,status,completed_at,archived_at from projects where name=$1",
          [createdProjName],
        )
      ).rows[0];
    for (const nextStatus of ["Active", "Under Review", "Completed", "Archived"]) {
      await adminPage
        .getByRole("row")
        .filter({ hasText: createdProjName })
        .getByLabel(`Status for ${createdProjName}`)
        .selectOption(nextStatus);
      let persisted;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        persisted = await projectStatus();
        if (persisted?.status === nextStatus) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (persisted?.status !== nextStatus)
        throw Error(`Project UI transition failed: ${nextStatus}`);
      await adminPage.reload();
    }
    const archivedProject = await projectStatus();
    if (!archivedProject.completed_at || !archivedProject.archived_at)
      throw Error("Project completion or archival timestamp missing");
    flows.push({
      name: "prj10_completion_archive_ui",
      passed: true,
      detail:
        "UI moved a project through Active, Under Review, Completed and Archived; PostgreSQL preserved completion and archive timestamps and the project row.",
    });

    // Flow 3: Finance workspace & Reports tab
    await adminPage.goto(`${ORIGIN}/admin/finance`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.waitForSelector(`text=Phase 1 Retainer ${uid}`, { timeout: 15_000 });
    const invoiceRef = `INV-ACC-${uid.slice(-4)}`;
    await adminPage.getByRole("button", { name: invoiceRef, exact: true }).click();
    const [download] = await Promise.all([
      adminPage.waitForEvent("download"),
      adminPage.getByRole("button", { name: "Download invoice PDF" }).click(),
    ]);
    if ((await download.failure()) || download.suggestedFilename() !== invoiceRef + ".pdf")
      throw Error("Invoice download failed");
    const { PDFDocument } = await import("pdf-lib");
    const { readFile } = await import("node:fs/promises");
    if (!(await PDFDocument.load(await readFile(await download.path()))).getPageCount())
      throw Error("Empty invoice PDF");
    flows.push({
      name: "finance_pdf_download",
      passed: true,
      detail: "Downloaded the selected synthetic invoice and parsed the resulting PDF.",
    });
    await adminPage.getByRole("button", { name: "Close invoice detail" }).click();
    await adminPage.getByRole("tab", { name: /^Reports$/i }).click();
    await adminPage.waitForTimeout(400);
    flows.push({
      name: "finance_workspace_reports",
      passed: true,
      detail: "Verified seeded invoice and switched to Finance Reports tab.",
    });

    // Flow 4: Support AI Triage & Draft Reply
    await adminPage.goto(`${ORIGIN}/admin/support`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.getByText(`Replica Lag Alert ${uid}`).first().click();
    await adminPage.getByRole("button", { name: /AI Triage & Draft Reply/i }).click();
    await adminPage.waitForSelector("text=AI Triage Recommendation", { timeout: 15_000 });
    flows.push({
      name: "support_ai_triage_ui",
      passed: true,
      detail: "Opened ticket detail and ran AI Triage & Draft Reply in /admin/support.",
    });

    // Flow 5: HR Attendance & Leave verification
    await adminPage.goto(`${ORIGIN}/admin/hr`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.waitForSelector(`text=Casey Engineer ${uid}`, { timeout: 15_000 });
    await adminPage
      .getByRole("row")
      .filter({ hasText: `Casey Engineer ${uid}` })
      .getByRole("button", { name: "Manage & Docs" })
      .click();
    const hrDocumentTitle = `Private HR packet ${uid}`;
    const hrPdf = await PDFDocument.create();
    hrPdf.addPage();
    const hrBytes = Buffer.from(await hrPdf.save());
    await adminPage.getByPlaceholder("e.g. Signed NDA & Onboarding Packet").fill(hrDocumentTitle);
    await adminPage.locator('input[type="file"]').setInputFiles({
      name: `employee-${uid}.pdf`,
      mimeType: "application/pdf",
      buffer: hrBytes,
    });
    await adminPage.getByRole("button", { name: "Upload Document" }).click();
    await adminPage.getByRole("row").filter({ hasText: hrDocumentTitle }).waitFor();
    const hrRow = (
      await pgClient.query(
        "select id,personnel_id,storage_key,original_filename,byte_size,sha256 from employee_documents where title=$1",
        [hrDocumentTitle],
      )
    ).rows[0];
    if (
      hrRow?.personnel_id !== appId ||
      Number(hrRow.byte_size) !== hrBytes.length ||
      hrRow.sha256 !== createHash("sha256").update(hrBytes).digest("hex")
    )
      throw Error(`HR document persistence mismatch: ${JSON.stringify(hrRow)}`);
    const hrEndpoint = `${ORIGIN}/api/hr/documents/${appId}/${hrRow.id}`;
    const hrOwned = await adminContext.request.get(hrEndpoint);
    if (hrOwned.status() !== 200 || !(await hrOwned.body()).equals(hrBytes))
      throw Error("HR document HTTP integrity mismatch");
    const [hrDownload] = await Promise.all([
      adminPage.waitForEvent("download"),
      adminPage
        .getByRole("row")
        .filter({ hasText: hrDocumentTitle })
        .getByRole("link", { name: "Download" })
        .click(),
    ]);
    if (!(await readFile(await hrDownload.path())).equals(hrBytes))
      throw Error("HR browser download mismatch");

    const deniedContext = await browser.newContext();
    try {
      if ((await deniedContext.request.get(hrEndpoint)).status() !== 401)
        throw Error("Anonymous HR document access allowed");
      const viewerPage = await deniedContext.newPage();
      await viewerPage.goto(ORIGIN + "/admin");
      await viewerPage.getByPlaceholder("admin@unitydatabasegroup.com").fill(viewerEmail);
      await viewerPage.getByPlaceholder("Enter admin password").fill(viewerPassword);
      await viewerPage.getByRole("button", { name: /Sign In to Dashboard/i }).click();
      await viewerPage.waitForSelector("text=YOUR WORKSPACE AT A GLANCE", { timeout: 15_000 });
      if ((await deniedContext.request.get(hrEndpoint)).status() !== 403)
        throw Error("Viewer HR document access allowed");
      if (
        (
          await deniedContext.request.post(
            `${ORIGIN}/api/hr/documents/${appId}/${hrRow.id}/archive`,
          )
        ).status() !== 403
      )
        throw Error("Viewer HR archive allowed");
      if ((await deniedContext.request.delete(hrEndpoint)).status() !== 403)
        throw Error("Viewer HR delete allowed");
    } finally {
      await deniedContext.close();
    }
    if (
      (
        await adminContext.request.get(`${ORIGIN}/api/hr/documents/wrong-${appId}/${hrRow.id}`)
      ).status() !== 404
    )
      throw Error("Cross-record HR document lookup allowed");
    if (
      (
        await adminContext.request.get(`${ORIGIN}/api/hr/documents/${appId}/%2e%2e%2f${hrRow.id}`)
      ).status() !== 404
    )
      throw Error("HR path traversal allowed");
    if (
      (
        await adminContext.request.get(`${ORIGIN}/api/media/${path.basename(hrRow.storage_key)}`)
      ).status() !== 404
    )
      throw Error("Private HR file leaked through public media");
    const hrMultipart = (name, mimeType, buffer) => ({
      personnelId: appId,
      title: "Rejected fixture",
      category: "General",
      file: { name, mimeType, buffer },
    });
    if (
      (
        await adminContext.request.post(`${ORIGIN}/api/hr/documents`, {
          multipart: hrMultipart("unsafe.exe", "application/x-msdownload", hrBytes),
        })
      ).status() !== 415
    )
      throw Error("Invalid HR MIME accepted");
    if (
      (
        await adminContext.request.post(`${ORIGIN}/api/hr/documents`, {
          multipart: hrMultipart("../unsafe.pdf", "application/pdf", hrBytes),
        })
      ).status() !== 400
    )
      throw Error("Unsafe HR filename accepted");
    if (
      (
        await adminContext.request.post(`${ORIGIN}/api/hr/documents`, {
          multipart: hrMultipart(
            "too-large.pdf",
            "application/pdf",
            Buffer.alloc(5 * 1024 * 1024 + 1),
          ),
        })
      ).status() !== 413
    )
      throw Error("Oversized HR document accepted");
    flows.push({
      name: "hr_workspace_ui",
      passed: true,
      detail:
        "Verified HR personnel record, private PDF upload, listing, browser and HTTP download with exact bytes, unauthorized role denial and invalid file rejection.",
    });

    // Flow 6: BI Executive Briefing UI
    await adminPage.goto(`${ORIGIN}/admin/bi`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.getByRole("button", { name: /Generate Executive Briefing/i }).click();
    await adminPage.waitForSelector("text=Executive AI Briefing", { timeout: 15_000 });
    flows.push({
      name: "bi_ai_briefing_ui",
      passed: true,
      detail: "Generated Executive AI Briefing in /admin/bi.",
    });

    // Flow 7: Portal Admin workspace check
    await adminPage.goto(`${ORIGIN}/admin/portal`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(adminPage);
    await adminPage.waitForSelector(`text=${portalEmail}`, { timeout: 15_000 });
    flows.push({
      name: "portal_admin_ui",
      passed: true,
      detail: "Verified provisioned portal user listed in /admin/portal.",
    });

    // -------------------------------------------------------------------------
    // Context 2: Public + Client Portal (isolated cookie realm)
    // -------------------------------------------------------------------------
    const portalContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const portalPage = await portalContext.newPage();

    // Capture unauthenticated /portal login screen across all 6 viewports BEFORE logging in
    const captures = [];

    const unauthRoutes = [
      { id: "public-home", path: "/", label: "Public Home" },
      { id: "public-services", path: "/services", label: "Public Services" },
      { id: "portal-login", path: "/portal", label: "Client Portal Login" },
    ];

    for (const r of unauthRoutes) {
      for (const vp of VIEWPORTS) {
        captures.push(await captureRouteViewport(portalContext, r, vp));
      }
    }

    // Flow 8: Client Portal Login & Interactive Tabs (/portal)
    await portalPage.setViewportSize({ width: 1440, height: 900 });
    await portalPage.goto(`${ORIGIN}/portal`, { waitUntil: "load", timeout: 20_000 });
    await waitForPageSettled(portalPage);
    await portalPage.getByPlaceholder("name@company.com").fill(portalEmail);
    await portalPage.getByPlaceholder("Enter your portal password").fill(portalPassword);
    await portalPage.getByRole("button", { name: /Sign In to Client Portal/i }).click();
    await portalPage.waitForSelector(`text=Northwind Acceptance ${uid}`, { timeout: 15_000 });
    if ((await portalContext.request.get(hrEndpoint)).status() !== 401)
      throw Error("Client portal accessed private HR document");
    await adminPage.goto(`${ORIGIN}/admin/hr`);
    await adminPage
      .getByRole("row")
      .filter({ hasText: `Casey Engineer ${uid}` })
      .getByRole("button", { name: "Manage & Docs" })
      .click();
    const privateHrRow = adminPage.getByRole("row").filter({ hasText: hrDocumentTitle });
    await privateHrRow.getByRole("button", { name: "Archive" }).click();
    await privateHrRow.getByText("Archived", { exact: true }).waitFor();
    if ((await adminContext.request.get(hrEndpoint)).status() !== 404)
      throw Error("Archived HR document remained downloadable");
    adminPage.once("dialog", (dialog) => void dialog.accept());
    await privateHrRow.getByRole("button", { name: "Delete" }).click();
    await privateHrRow.waitFor({ state: "detached" });
    const removedHr = await pgClient.query("select id from employee_documents where id=$1", [
      hrRow.id,
    ]);
    if (removedHr.rowCount || (await adminContext.request.get(hrEndpoint)).status() !== 404)
      throw Error("HR document deletion failed");
    flows.push({
      name: "hr05_private_document_http",
      passed: true,
      detail:
        "Super Admin uploaded, listed, downloaded, archived and deleted a private employee PDF. Exact bytes and DB metadata matched. Viewer/client/anonymous denied; cross-record, traversal, public media, MIME, size and filename checks passed.",
    });

    // Project → draft invoice → issued invoice → partial payment → client balance.
    await adminPage.goto(`${ORIGIN}/admin/finance`);
    await adminPage.getByRole("button", { name: "New Draft Invoice" }).click();
    const invoiceForm = adminPage.locator("form").filter({
      has: adminPage.getByLabel("Line item 1 description"),
    });
    await invoiceForm.getByLabel("Invoice Title *").fill(linkedInvoiceTitle);
    await invoiceForm.locator("select").nth(0).selectOption(clientId);
    await invoiceForm.locator("select").nth(1).selectOption(seedProjId);
    await invoiceForm.getByLabel("Line item 1 description").fill("Synthetic delivery milestone");
    await invoiceForm.getByLabel("Line item 1 unit price").fill("100.00");
    await invoiceForm.getByRole("button", { name: "Create Draft Invoice" }).click();
    const linkedInvoice = async () =>
      (
        await pgClient.query(
          "select id,reference_code,client_id,project_id,status,total_cents,paid_cents from invoices where title=$1",
          [linkedInvoiceTitle],
        )
      ).rows[0];
    let created;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      created = await linkedInvoice();
      if (created) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (
      created?.status !== "Draft" ||
      created.client_id !== clientId ||
      created.project_id !== seedProjId ||
      Number(created.total_cents) !== 10_000
    )
      throw Error(`Project invoice draft mismatch: ${JSON.stringify(created)}`);
    await portalPage.getByRole("button", { name: /^Invoices$/i }).click();
    if (await portalPage.getByText(linkedInvoiceTitle, { exact: true }).count())
      throw Error("Draft invoice visible to client");
    await adminPage.getByRole("button", { name: created.reference_code, exact: true }).click();
    await adminPage.getByRole("button", { name: "Approve", exact: true }).click();
    await adminPage.getByRole("button", { name: "Mark Sent", exact: true }).click();
    await portalPage.reload();
    await portalPage.getByRole("button", { name: /^Invoices$/i }).click();
    const portalInvoiceRow = portalPage.getByRole("row").filter({ hasText: linkedInvoiceTitle });
    await portalInvoiceRow.getByText("Sent", { exact: true }).waitFor();
    await adminPage.getByRole("heading", { name: "Record Payment" }).waitFor();
    const paymentForm = adminPage.locator("form").filter({
      has: adminPage.getByRole("button", { name: "Record Payment" }),
    });
    await paymentForm.getByLabel("Amount (USD) *").fill("50.00");
    await paymentForm.getByLabel("Payment Reference / Transaction ID").fill(`ACC-${uid}`);
    await paymentForm.getByRole("button", { name: "Record Payment" }).click();
    await portalPage.reload();
    await portalPage.getByRole("button", { name: /^Invoices$/i }).click();
    await portalInvoiceRow.getByText("Partially Paid", { exact: true }).waitFor();
    const settled = await linkedInvoice();
    if (settled?.status !== "Partially Paid" || Number(settled.paid_cents) !== 5_000)
      throw Error(`Linked payment mismatch: ${JSON.stringify(settled)}`);
    flows.push({
      name: "project_invoice_portal_payment",
      passed: true,
      detail:
        "Admin created a client and project-linked $100 draft. Client could not see draft, then saw Sent invoice and $50 partial payment after refresh. Verified persistent IDs and cents.",
    });
    await paymentForm.getByLabel("Amount (USD) *").fill("1.00");
    await paymentForm.getByLabel("Payment Reference / Transaction ID").fill(`ACC-${uid}`);
    await paymentForm.getByRole("button", { name: "Record Payment" }).click();
    await adminPage.getByText(/Duplicate payment reference for this invoice/).waitFor();
    await paymentForm.getByLabel("Amount (USD) *").fill("50.01");
    await paymentForm.getByLabel("Payment Reference / Transaction ID").fill(`ACC-FINAL-${uid}`);
    await paymentForm.getByRole("button", { name: "Record Payment" }).click();
    await adminPage.getByText(/Payment exceeds outstanding invoice balance/).waitFor();
    const beforeFinal = await linkedInvoice();
    if (Number(beforeFinal.paid_cents) !== 5_000)
      throw Error("Rejected finance attempts changed the invoice balance");
    await paymentForm.getByLabel("Amount (USD) *").fill("50.00");
    await paymentForm.getByRole("button", { name: "Record Payment" }).click();
    await portalPage.reload();
    await portalPage.getByRole("button", { name: /^Invoices$/i }).click();
    await portalInvoiceRow.getByText("Paid", { exact: true }).waitFor();
    const finalInvoice = await linkedInvoice();
    const finalPayments = await pgClient.query(
      "select amount_cents,reference_code from payments where invoice_id=$1 order by created_at",
      [created.id],
    );
    if (
      finalInvoice.status !== "Paid" ||
      Number(finalInvoice.paid_cents) !== 10_000 ||
      finalPayments.rowCount !== 2 ||
      finalPayments.rows.reduce((sum, row) => sum + Number(row.amount_cents), 0) !== 10_000
    )
      throw Error("Final finance settlement mismatch");
    flows.push({
      name: "finance_final_settlement",
      passed: true,
      detail:
        "Duplicate reference and $0.01 overpayment were rejected without balance change. Final $50 payment moved invoice to Paid; portal synchronized after reload; two persisted payments total exactly 10,000 cents.",
    });

    const fixture = await PDFDocument.create();
    fixture.addPage();
    const bytes = Buffer.from(await fixture.save());
    const key = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(path.join(tempRoot, "contracts"), { recursive: true });
    writeFileSync(path.join(tempRoot, "contracts", key + ".pdf"), bytes);
    await pgClient.query(
      "update contracts set status='Signed', signed_pdf_storage_key=$2 where id=$1",
      [contractId, key],
    );
    const endpoint = ORIGIN + "/api/portal/contracts/" + contractId + "/signed";
    const owned = await portalContext.request.get(endpoint);
    if (
      owned.status() !== 200 ||
      !(await owned.body()).equals(bytes) ||
      owned.headers()["content-type"] !== "application/pdf"
    )
      throw Error("Owner artifact mismatch");
    const second = await browser.newContext();
    try {
      if ((await second.request.get(endpoint)).status() !== 401)
        throw Error("Anonymous download allowed");
      await pgClient.query("insert into clients(id,company_name,email) values($1,$2,$3)", [
        clientId + "-b",
        "Independent " + uid,
        portalEmail,
      ]);
      await pgClient.query(
        "insert into client_users(id,email,full_name,password_hash,status) values($1,$2,'Independent user',$3,'Active')",
        [portalUserId + "-b", "second-" + portalEmail, hashPortalPassword(portalPassword)],
      );
      await pgClient.query(
        "insert into client_memberships(client_user_id,client_id,role) values($1,$2,'Client Administrator')",
        [portalUserId + "-b", clientId + "-b"],
      );
      const other = await second.newPage();
      await other.goto(ORIGIN + "/portal");
      await other.getByPlaceholder("name@company.com").fill("second-" + portalEmail);
      await other.getByPlaceholder("Enter your portal password").fill(portalPassword);
      await other.getByRole("button", { name: /Sign In to Client Portal/i }).click();
      await other
        .getByText("Independent " + uid, { exact: true })
        .first()
        .waitFor();
      const denied = await second.request.get(endpoint);
      if (denied.status() !== 404 || (await denied.body()).length)
        throw Error("Cross-tenant artifact exposure");
      flows.push({
        name: "signed_pdf_tenant_isolation",
        passed: true,
        detail:
          "Independent portal logins. Owner received exact synthetic PDF bytes (200), foreign client received an empty 404, anonymous request received 401.",
      });
    } finally {
      await second.close();
    }
    // Exercise Projects & Deliverables + Invoices + Support Tickets tabs in Portal
    await portalPage.getByRole("button", { name: /Projects & Deliverables/i }).click();
    await portalPage.waitForSelector(`text=HA Architecture Package ${uid}`, { timeout: 10_000 });
    const deliverableRow = portalPage
      .getByRole("row")
      .filter({ hasText: "HA Architecture Package " + uid });
    await deliverableRow.getByRole("button", { name: "Review", exact: true }).click();
    await portalPage.getByLabel("Review Feedback (Optional)").fill("Synthetic client acceptance");
    await portalPage.getByRole("button", { name: "Approve Deliverable" }).click();
    await deliverableRow.getByText("Approved", { exact: true }).waitFor();
    const saved = await pgClient.query(
      "select status,feedback from project_deliverables where id=$1 and project_id=$2",
      [seedDelivId, seedProjId],
    );
    if (
      saved.rows[0]?.status !== "Approved" ||
      saved.rows[0]?.feedback !== "Synthetic client acceptance"
    )
      throw Error("Deliverable approval was not persisted");
    await portalPage.reload();
    await portalPage.getByRole("button", { name: /Projects & Deliverables/i }).click();
    await deliverableRow.getByText("Synthetic client acceptance", { exact: true }).waitFor();
    flows.push({
      name: "portal_deliverable_approval",
      passed: true,
      detail:
        "Client administrator approved a submitted deliverable with feedback; verified project-linked database row and refreshed portal.",
    });
    await portalPage.getByRole("button", { name: /^Invoices$/i }).click();
    await portalPage.waitForSelector(`text=Phase 1 Retainer ${uid}`, { timeout: 10_000 });
    await portalPage.getByRole("button", { name: /Support Tickets/i }).click();
    await portalPage.waitForSelector(`text=Replica Lag Alert ${uid}`, { timeout: 10_000 });
    const subject = "Acceptance support " + uid;
    await portalPage.getByRole("button", { name: "New Support Ticket" }).click();
    await portalPage.getByPlaceholder("Brief summary of your request").fill(subject);
    await portalPage.getByLabel("Related Project (Optional)").selectOption(seedProjId);
    await portalPage.getByLabel("Description", { exact: true }).fill("Synthetic support workflow");
    await portalPage.getByRole("button", { name: "Submit Ticket" }).click();
    await portalPage.getByPlaceholder("Write your reply...").waitFor();
    await adminPage.goto(ORIGIN + "/admin/support");
    await adminPage.getByRole("button", { name: subject, exact: true }).click();
    await adminPage.getByLabel("Assign ticket to staff").selectOption(adminId);
    const status = adminPage.getByLabel("Update ticket status");
    await adminPage.waitForFunction(
      () => document.querySelector('[aria-label="Update ticket status"]')?.value === "Assigned",
    );
    await adminPage.getByLabel("Internal Note (hidden from client)").check();
    const privateNote = "Staff only " + uid;
    await adminPage
      .getByPlaceholder("Add an internal diagnostic note for staff...")
      .fill(privateNote);
    await adminPage.getByRole("button", { name: "Post Internal Note" }).click();
    await adminPage.getByText(privateNote, { exact: true }).waitFor();
    // Posting resets the composer to a public reply. Guard against accidentally
    // submitting another private staff note.
    await adminPage.waitForFunction(
      () => document.querySelector('input[type="checkbox"]')?.checked === false,
    );
    const publicReply = "Customer update " + uid;
    await adminPage
      .getByPlaceholder("Write a response visible to the client in the portal...")
      .fill(publicReply);
    await adminPage.getByRole("button", { name: "Send Reply" }).click();
    await adminPage.getByText(publicReply, { exact: true }).waitFor();
    await status.selectOption("Resolved");
    await portalPage.reload();
    await portalPage.getByRole("button", { name: /Support Tickets/i }).click();
    await portalPage
      .getByRole("row")
      .filter({ hasText: subject })
      .getByRole("button", { name: "View Thread" })
      .click();
    try {
      await portalPage.getByText(publicReply, { exact: true }).waitFor({ timeout: 10_000 });
    } catch (error) {
      const persisted = await pgClient.query(
        "select m.body,m.is_internal_note from ticket_messages m join support_tickets t on t.id=m.ticket_id where t.subject=$1 order by m.created_at",
        [subject],
      );
      throw new Error(
        `Portal reply missing: database=${JSON.stringify(persisted.rows)} page=${(await portalPage.locator("main").innerText()).slice(-3000)}`,
        { cause: error },
      );
    }
    if (await portalPage.getByText(privateNote, { exact: true }).count())
      throw Error("Staff note visible");
    const row = async () =>
      (
        await pgClient.query(
          "select id,status,resolved_at from support_tickets where client_id=$1 and project_id=$2 and subject=$3",
          [clientId, seedProjId, subject],
        )
      ).rows[0];
    if ((await row())?.status !== "Resolved") throw Error("Resolution missing");
    await portalPage.getByPlaceholder("Write your reply...").fill("Issue persists " + uid);
    await portalPage.getByRole("button", { name: "Send Reply" }).click();
    await portalPage.getByText("Issue persists " + uid, { exact: true }).waitFor();
    let reopened;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      reopened = await row();
      if (reopened?.status === "In Progress" && reopened.resolved_at === null) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (reopened?.status !== "In Progress" || reopened.resolved_at !== null)
      throw Error(`Reopen not persisted: ${JSON.stringify(reopened)}`);
    flows.push({
      name: "client_support_lifecycle",
      passed: true,
      detail:
        "Client created a project ticket. Staff assigned, posted a private note, replied and resolved. Client refreshed, verified public-only discussion and reopened by replying. Verified persisted status.",
    });

    await portalPage.getByRole("button", { name: /^Overview$/i }).click();
    flows.push({
      name: "client_portal_login_and_tabs",
      passed: true,
      detail:
        "Authenticated on /portal and verified Overview, Projects & Deliverables, Invoices, and Tickets tabs.",
    });

    // Capture authenticated /portal across all 6 viewports
    for (const vp of VIEWPORTS) {
      captures.push(
        await captureRouteViewport(
          portalContext,
          { id: "portal-dashboard", path: "/portal", label: "Client Portal Dashboard" },
          vp,
        ),
      );
    }

    // Capture Admin & All Enterprise Workspaces across all 6 viewports
    const adminRoutes = [
      { id: "admin-dashboard", path: "/admin", label: "Admin Dashboard" },
      { id: "admin-my-tasks", path: "/admin/my-tasks", label: "My Tasks" },
      { id: "admin-calendar", path: "/admin/calendar", label: "Calendar" },
      { id: "admin-projects", path: "/admin/projects", label: "Projects" },
      { id: "admin-finance", path: "/admin/finance", label: "Finance" },
      { id: "admin-hr", path: "/admin/hr", label: "HR" },
      { id: "admin-support", path: "/admin/support", label: "Support" },
      { id: "admin-bi", path: "/admin/bi", label: "Executive BI" },
      { id: "admin-portal", path: "/admin/portal", label: "Portal Admin" },
      { id: "admin-leads", path: "/admin/leads", label: "CRM & Leads" },
      { id: "admin-contracts", path: "/admin/contracts", label: "Contracts" },
    ];

    for (const r of adminRoutes) {
      for (const vp of VIEWPORTS) {
        captures.push(await captureRouteViewport(adminContext, r, vp));
      }
    }

    await adminContext.close();
    await portalContext.close();

    const results = {
      generatedAt: new Date().toISOString(),
      origin: ORIGIN,
      viewports: VIEWPORTS.map((v) => v.name),
      flows,
      summary: {
        totalCaptures: captures.length,
        passedCaptures: captures.filter((c) => c.passed).length,
        failedCaptures: captures.filter((c) => !c.passed).length,
        horizontalOverflows: captures.filter((c) => c.horizontalOverflow).length,
        consoleErrorCount: captures.reduce((s, c) => s + c.consoleErrors.length, 0),
        pageErrorCount: captures.reduce((s, c) => s + c.pageErrors.length, 0),
        httpFailureCount: captures.reduce((s, c) => s + c.httpFailures.length, 0),
        requestFailedCount: captures.reduce((s, c) => s + c.requestFailed.length, 0),
      },
      captures,
    };

    writeFileSync(
      path.join(OUT_DIR, "results.json"),
      JSON.stringify(results, null, 2) + "\n",
      "utf8",
    );
    writeFileSync(path.join(OUT_DIR, "index.html"), buildHtmlReport(results), "utf8");

    console.log(
      `[pw-accept] Captures: ${results.summary.passedCaptures}/${results.summary.totalCaptures} passed | ` +
        `Overflows: ${results.summary.horizontalOverflows} | ` +
        `Console/Page/HTTP/Net errors: ${results.summary.consoleErrorCount}/${results.summary.pageErrorCount}/${results.summary.httpFailureCount}/${results.summary.requestFailedCount}`,
    );

    const failedCaptures = captures.filter((c) => !c.passed);
    if (failedCaptures.length > 0) {
      console.error("[pw-accept] Failed route x viewport checks:");
      for (const f of failedCaptures) {
        console.error(
          `  - ${f.route} [${f.viewport}] status=${f.status} overflow=${f.horizontalOverflow} (${f.scrollWidth}/${f.innerWidth}) ` +
            `console=${JSON.stringify(f.consoleErrors)} pageErr=${JSON.stringify(f.pageErrors)} http=${JSON.stringify(f.httpFailures)} net=${JSON.stringify(f.requestFailed)}`,
        );
      }
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await stopAppServer(serverProc);

    // Clean up all synthetic rows from PostgreSQL
    await pgClient
      .query("DELETE FROM projects WHERE name LIKE $1 OR id = $2", [`%${uid}%`, seedProjId])
      .catch(() => {});
    await pgClient.query("DELETE FROM support_tickets WHERE client_id=$1 and subject=$2", [
      clientId,
      "Acceptance support " + uid,
    ]);
    await pgClient.query("DELETE FROM support_tickets WHERE id = $1", [seedTktId]).catch(() => {});
    await pgClient.query("DELETE FROM payments WHERE invoice_id = $1", [seedInvId]).catch(() => {});
    await pgClient.query("DELETE FROM invoices WHERE id = $1", [seedInvId]).catch(() => {});
    await pgClient
      .query("DELETE FROM payments WHERE invoice_id IN (SELECT id FROM invoices WHERE title=$1)", [
        linkedInvoiceTitle,
      ])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM invoices WHERE title = $1", [linkedInvoiceTitle])
      .catch(() => {});
    await pgClient.query("DELETE FROM expenses WHERE id = $1", [seedExpId]).catch(() => {});
    await pgClient.query("DELETE FROM crm_tasks WHERE id = $1", [seedCrmTaskId]).catch(() => {});
    await pgClient
      .query("DELETE FROM client_sessions WHERE client_user_id = $1", [portalUserId])
      .catch(() => {});
    await pgClient.query("DELETE FROM client_users WHERE id=$1", [portalUserId + "-b"]);
    await pgClient.query("DELETE FROM clients WHERE id=$1", [clientId + "-b"]);
    await pgClient.query("DELETE FROM client_users WHERE id = $1", [portalUserId]).catch(() => {});
    await pgClient
      .query("DELETE FROM personnel_profiles WHERE application = $1", [appId])
      .catch(() => {});
    await pgClient.query("DELETE FROM hiring_mail WHERE application = $1", [appId]).catch(() => {});
    await pgClient
      .query("DELETE FROM hiring_events WHERE application = $1", [appId])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM hiring_cases WHERE application = $1", [appId])
      .catch(() => {});
    await pgClient.query("DELETE FROM contracts WHERE id = $1", [contractId]).catch(() => {});
    await pgClient
      .query("DELETE FROM candidate_profiles WHERE email = $1", [`casey-${uid}@example.com`])
      .catch(() => {});
    await pgClient.query("DELETE FROM job_applications WHERE id = $1", [appId]).catch(() => {});
    await pgClient.query("DELETE FROM job_postings WHERE id = $1", [jobId]).catch(() => {});
    await pgClient.query("DELETE FROM clients WHERE id = $1", [clientId]).catch(() => {});
    await pgClient
      .query("DELETE FROM audit_logs WHERE actor_user_id = $1 OR entity_id LIKE $2", [
        adminId,
        `%${uid}%`,
      ])
      .catch(() => {});
    await pgClient
      .query("DELETE FROM admin_sessions WHERE user_id = $1", [adminId])
      .catch(() => {});
    await pgClient.query("DELETE FROM admin_users WHERE id = $1", [adminId]).catch(() => {});
    await pgClient
      .query("DELETE FROM admin_sessions WHERE user_id = $1", [viewerId])
      .catch(() => {});
    await pgClient.query("DELETE FROM admin_users WHERE id = $1", [viewerId]).catch(() => {});
    await pgClient.end().catch(() => {});
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[pw-accept] FAILED:", err);
  process.exitCode = 1;
});
