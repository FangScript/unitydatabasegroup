import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomUUID, scryptSync } from "node:crypto";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 55479, maxConnections: 16 });
const origin = "http://127.0.0.1:18475";
const pass = randomUUID(),
  salt = randomUUID();
let server, browser, page;
try {
  for (const { tag } of JSON.parse(readFileSync("src/db/migrations/meta/_journal.json")).entries)
    await db.exec(readFileSync("src/db/migrations/" + tag + ".sql", "utf8"));
  await db.query(
    "insert into admin_users(id,name,email,role,password_hash) values('qa','QA','qa@example.org','Administrator',$1)",
    [["scrypt", salt, scryptSync(pass, salt, 64).toString("hex")].join("$")],
  );
  await db.exec("insert into job_postings(id,title) values('qa','Software Developer')");
  await socket.start();
  const dir = mkdtempSync(join(tmpdir(), "unity-qa-"));
  server = spawn(process.execPath, [".output/server/index.mjs"], {
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: dir,
      HOST: "127.0.0.1",
      PORT: "18475",
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      APP_URL: origin,
      UNITY_SESSION_SECRET: randomUUID(),
      DATABASE_URL: "postgresql://postgres@127.0.0.1:55479/postgres",
      RESUME_DIR: dir,
      PG_POOL_MAX: "2",
    },
  });
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route("**/*", (r) =>
    r.request().url().startsWith(origin) ? r.continue() : r.abort(),
  );
  await page.goto(origin + "/careers");
  await page.getByText("Apply Now").first().click();
  await page.getByLabel(/Full Name/).fill("Fixture Applicant");
  await page
    .getByLabel(/Email Address/)
    .first()
    .fill("fixture@example.org");
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await page.locator("input[type=file]").setInputFiles({
    name: "cv.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByLabel(/Cover Note/).fill("Development experience");
  await page.getByLabel(/I agree to Unity/).check();
  await page.getByText("Submit Application").click();
  await expect(page.getByText("Application Received")).toBeVisible();
  const cv = (await db.query("select resume_url from job_applications")).rows[0].resume_url;
  expect((await page.request.get(origin + cv)).status()).toBe(401);
  await page.goto(origin + "/admin/recruitment");
  await page.getByLabel("Admin Email").fill("qa@example.org");
  await page.getByLabel("Password").fill(pass);
  await page.getByText("Sign In to Dashboard").click();
  await page.getByText("Fixture Applicant").first().click();
  expect((await page.request.get(origin + cv)).status()).toBe(200);
  for (const [action, result] of [
    ["Review", "Reviewed"],
    ["Shortlist", "Shortlisted"],
  ]) {
    await page.locator(".hiring form select").first().selectOption(action);
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByText("Fixture Applicant · " + result)).toBeVisible();
  }
  await page.goto(origin + "/admin/people");
  await expect(page.getByText("No matching records.")).toBeVisible();
  console.log("Hiring browser journey passed");
} catch (e) {
  console.error(
    (
      await page
        ?.locator("body")
        .innerText()
        .catch(() => "")
    )?.slice(-550),
  );
  throw e;
} finally {
  await browser?.close();
  server?.kill();
  await socket.stop();
  await db.close();
}
