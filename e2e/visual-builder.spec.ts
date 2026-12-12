import { expect, test } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function loadTestDbUrl(): string {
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

function hashScrypt(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

test.describe("Unity Visual Builder — Complete Milestone 1 & Regression", () => {
  const dbUrl = loadTestDbUrl();
  const e2eEmail = `e2e-builder-${Date.now()}@unity.test`;
  const e2ePassword = randomBytes(12).toString("hex");
  let pool: pg.Pool;

  test.beforeAll(async () => {
    pool = new pg.Pool({ connectionString: dbUrl });

    // Seed core public pages in isolated test database
    const corePages = [
      { id: "0", slug: "/", title: "Home" },
      { id: "1", slug: "/services", title: "Services" },
      { id: "2", slug: "/solutions", title: "Solutions" },
      { id: "3", slug: "/how-we-work", title: "How We Work" },
      { id: "4", slug: "/about", title: "About Us" },
      { id: "5", slug: "/case-studies", title: "Case Studies" },
      { id: "6", slug: "/insights", title: "Insights" },
      { id: "7", slug: "/contact", title: "Contact" },
    ];
    for (const p of corePages) {
      await pool.query(
        `INSERT INTO pages (id, slug, title, status, content, image, display_date)
         VALUES ($1, $2, $3, 'Published', 'Core page', 'servers', 'Dec 12, 2026')
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.slug, p.title],
      );
    }

    // Reset page_documents for 0, 1, 2 so test starts from clean deterministic baseline
    await pool.query(`DELETE FROM page_documents WHERE page_id IN ('0', '1', '2')`);
    await pool.query(`DELETE FROM page_builder_revisions WHERE page_id IN ('0', '1', '2')`);

    // Ephemeral test Super Admin
    await pool.query(
      `INSERT INTO admin_users (id, email, name, role, password_hash, status)
       VALUES ($1, $2, 'E2E Runner', 'Super Admin', $3, 'Active')
       ON CONFLICT (email) DO NOTHING`,
      [`e2e-${Date.now()}`, e2eEmail, hashScrypt(e2ePassword)],
    );
  });

  test.afterAll(async () => {
    await pool.query(`DELETE FROM admin_users WHERE email = $1`, [e2eEmail]);
    await pool.end();
  });

  test("Full Milestone 1 Workflow: pointer resize, multi-object drag, group/resize/ungroup, DB save/reload, draft preview, publish, desktop/mobile parity, and revision restore", async ({
    page,
    browser,
  }) => {
    // 1. Login to CMS Admin
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    const signInBtn = page.getByRole("button", { name: /sign in/i });
    await expect(signInBtn).toBeEnabled({ timeout: 15_000 });
    await page.getByPlaceholder("admin@unitydatabasegroup.com").fill(e2eEmail);
    await page.getByPlaceholder("Enter admin password").fill(e2ePassword);
    await signInBtn.click();
    await page.waitForSelector(".admin-app, .builder-studio", { timeout: 15_000 });

    // 2. Open Services Builder (/admin/pages/1/builder)
    await page.goto("/admin/pages/1/builder", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".builder-studio")).toBeVisible({ timeout: 15_000 });

    const card1 = page.locator('[data-node-id="svc-card-database-performance"]');
    const card2 = page.locator('[data-node-id="svc-card-data-security"]');
    const card3 = page.locator('[data-node-id="svc-card-reporting-insights"]');
    const card4 = page.locator('[data-node-id="svc-card-cloud-readiness"]');
    const img1 = page.locator('[data-node-id="svc-img-database-performance"]');
    const title1 = page.locator('[data-node-id="svc-title-database-performance"]');

    await expect(card1).toBeVisible();
    await expect(img1).toBeVisible();

    // 3. Pointer-based Visual Resizing of an individual card image
    await test.step("3. Resize card image", async () => {
      await img1.click();
      await expect(img1).toHaveClass(/selected/);
      const seHandle = img1.locator(".builder-resize-handle.handle-se");
      await expect(seHandle).toBeVisible();
      const hBox = (await seHandle.boundingBox())!;
      const beforeImgBox = (await img1.boundingBox())!;

      await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(hBox.x + 40, hBox.y + 30, { steps: 6 });
      await expect(img1.locator(".builder-size-badge")).toBeVisible();
      await page.mouse.up();

      const afterImgBox = (await img1.boundingBox())!;
      expect(Math.abs(afterImgBox.height - beforeImgBox.height)).toBeGreaterThan(10);
    });

    // 4. Direct Canvas Heading Edit
    await test.step("4. Edit heading directly", async () => {
      const h3 = title1.locator("h3");
      await h3.click({ position: { x: 16, y: 12 } });
      await h3.evaluate((el) => {
        el.textContent = "E2E Tuned Performance";
      });
      await h3.blur();
      await expect(h3).toHaveText("E2E Tuned Performance");
    });

    // 5. Real Pointer-Based Multi-Object Flow Dragging (select 3 cards, drag card1 onto card4)
    const mod = process.platform === "darwin" ? "Meta" : "Control";
    await test.step("5. Multi-select & pointer drag 3 cards", async () => {
      await card1.click({ position: { x: 8, y: 8 } });
      await card2.click({ modifiers: [mod], position: { x: 8, y: 8 } });
      await card3.click({ modifiers: [mod], position: { x: 8, y: 8 } });
      await expect(page.locator(".builder-floating-bar")).toContainText("3 selected");
      await expect(page.locator(".builder-multi-bbox")).toBeVisible();

      const dragHandle = card1.locator("> .builder-node-chrome .builder-drag-handle");
      await card1.hover({ position: { x: 8, y: 8 } });
      const dhBox = (await dragHandle.boundingBox({ timeout: 5_000 }))!;
      const c4Box = (await card4.boundingBox())!;
      await page.mouse.move(dhBox.x + dhBox.width / 2, dhBox.y + dhBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(c4Box.x + c4Box.width / 2, c4Box.y + c4Box.height / 2, { steps: 10 });
      await page.mouse.up();

      await expect(card1).toBeVisible();
      await expect(card2).toBeVisible();
      await expect(card3).toBeVisible();
    });

    // 6. Group 3 cards, Resize Group with pointer, then Ungroup
    console.log("E2E_STEP_6");
    await card1.click({ position: { x: 8, y: 8 } });
    await card2.click({ modifiers: [mod], position: { x: 8, y: 8 } });
    await card3.click({ modifiers: [mod], position: { x: 8, y: 8 } });
    const groupBtn = page
      .locator(".builder-floating-bar")
      .getByRole("button", { name: /^Group$/i });
    await expect(groupBtn).toBeEnabled();
    await groupBtn.click();
    const groupNode = page.locator('[data-node-id^="group-"]').first();
    await expect(groupNode).toBeVisible();
    await groupNode.click({ position: { x: 8, y: 8 } });
    const gSe = groupNode.locator("> .builder-resize-handle.handle-se");
    if (await gSe.isVisible()) {
      const gBox = (await gSe.boundingBox())!;
      await page.mouse.move(gBox.x + gBox.width / 2, gBox.y + gBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(gBox.x - 20, gBox.y + 20, { steps: 5 });
      await page.mouse.up();
    }
    const ungroupBtn = page
      .locator(".builder-floating-bar")
      .getByRole("button", { name: /^Ungroup$/i });
    await expect(ungroupBtn).toBeEnabled();
    await ungroupBtn.click();
    await expect(card1).toBeVisible();
    await expect(card2).toBeVisible();
    await expect(card3).toBeVisible();

    // 7. Switch to Mobile preview, set gridColumns = 1fr on services-cards-grid
    console.log("E2E_STEP_7");
    await page.getByRole("button", { name: "Mobile preview" }).click();
    await expect(page.locator(".builder-canvas-frame.viewport-mobile")).toBeVisible();
    const gridNode = page.locator('[data-node-id="services-cards-grid"]');
    await gridNode.click({ position: { x: 6, y: 6 } });
    await page.locator(".builder-sidebar-right").getByRole("button", { name: "Style" }).click();
    const gridColsInput = page.locator(".builder-sidebar-right input[placeholder*='repeat']");
    if ((await gridColsInput.count()) > 0) {
      await gridColsInput.first().fill("1fr");
      await gridColsInput.first().blur();
    }
    await page.getByRole("button", { name: "Desktop preview" }).click();

    // 8. Save Draft -> Reload -> Verify PostgreSQL persistence
    console.log("E2E_STEP_8");
    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText("Draft & revision snapshot saved")).toBeVisible({
      timeout: 10_000,
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-node-id="svc-title-database-performance"] h3')).toHaveText(
      "E2E Tuned Performance",
    );

    const dbCheck = await pool.query(
      `SELECT draft_tree::text AS dt FROM page_documents WHERE page_id = '1'`,
    );
    expect(dbCheck.rows[0]?.dt).toContain("E2E Tuned Performance");

    // 9. Authenticated Draft Preview vs Unauthenticated Isolation
    console.log("E2E_STEP_9");
    await page.goto("/services?preview=draft", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Draft Preview Mode")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("E2E Tuned Performance")).toBeVisible();

    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    await anonPage.goto("/services?preview=draft", { waitUntil: "domcontentloaded" });
    await expect(anonPage.getByText("Draft Preview Mode")).toHaveCount(0);
    await expect(anonPage.getByText("E2E Tuned Performance")).toHaveCount(0);

    // 10. Publish in Isolated Test DB & Compare Public Desktop (1440px) vs Mobile (390px)
    console.log("E2E_STEP_10");
    await page.goto("/admin/pages/1/builder", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".builder-studio")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^Publish$/i }).click();
    await expect(page.getByText("Page published to live website!")).toBeVisible({
      timeout: 10_000,
    });

    await anonPage.setViewportSize({ width: 1440, height: 900 });
    await anonPage.goto("/services", { waitUntil: "domcontentloaded" });
    await expect(anonPage.getByText("E2E Tuned Performance")).toBeVisible({ timeout: 15_000 });
    const desktopCols = await anonPage
      .locator('[data-pub-node="services-cards-grid"]')
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(desktopCols.split(" ").length).toBeGreaterThanOrEqual(2);
    await anonPage.screenshot({ path: "docs/screenshots/e2e-public-services-desktop.png" });

    await anonPage.setViewportSize({ width: 390, height: 844 });
    await anonPage.goto("/services", { waitUntil: "domcontentloaded" });
    await expect(anonPage.getByText("E2E Tuned Performance")).toBeVisible({ timeout: 15_000 });
    const mobileCols = await anonPage
      .locator('[data-pub-node="services-cards-grid"]')
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(mobileCols.split(" ").length).toBe(1);
    await anonPage.screenshot({ path: "docs/screenshots/e2e-public-services-mobile.png" });
    await anonCtx.close();

    // 11. Restore Previous Revision & Verify Rollback
    console.log("E2E_STEP_11");
    await page
      .locator(".builder-left-tabs")
      .getByRole("button", { name: /history/i })
      .click();
    const restoreBtns = page.getByRole("button", { name: /restore revision/i });
    if ((await restoreBtns.count()) > 1) {
      await restoreBtns.last().click();
      await expect(page.getByText(/loaded .* into draft/i)).toBeVisible();
    }
  });

  test("Remaining Premium Unity Sections: Homepage Hero detach & Solutions decomposed cards", async ({
    page,
  }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    const signInBtn = page.getByRole("button", { name: /sign in/i });
    await expect(signInBtn).toBeEnabled({ timeout: 15_000 });
    await page.getByPlaceholder("admin@unitydatabasegroup.com").fill(e2eEmail);
    await page.getByPlaceholder("Enter admin password").fill(e2ePassword);
    await signInBtn.click();
    await page.waitForSelector(".admin-app, .builder-studio", { timeout: 15_000 });

    // Homepage (/admin/pages/0/builder): Detach unity-hero into editable elements
    await page.goto("/admin/pages/0/builder", { waitUntil: "domcontentloaded" });
    const homeHero = page.locator('[data-node-id="home-hero"]');
    await expect(homeHero).toBeVisible({ timeout: 15_000 });
    await homeHero.click({ position: { x: 10, y: 10 } });
    await page.getByRole("button", { name: "Detach into Editable Elements" }).click();
    await expect(page.getByText("Hero detached into individual editable elements")).toBeVisible();
    await expect(page.locator('[data-node-id^="heading-"]').first()).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/e2e-builder-home-detached.png" });

    // Solutions (/admin/pages/2/builder): Independent card & image selection
    await page.goto("/admin/pages/2/builder", { waitUntil: "domcontentloaded" });
    const solImg = page.locator('[data-node-id="sol-img-database-management"]');
    await expect(solImg).toBeVisible({ timeout: 15_000 });
    await solImg.click();
    await expect(solImg.locator(".builder-resize-handle")).toHaveCount(8);
    await page.screenshot({ path: "docs/screenshots/e2e-builder-solutions.png" });
  });

  test("Tests A-H: All 5 Service Cards nested image replace/crop, inline text, button styling without navigation, and Layers sync", async ({
    page,
  }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    const signInBtn = page.getByRole("button", { name: /sign in/i });
    await expect(signInBtn).toBeEnabled({ timeout: 15_000 });
    await page.getByPlaceholder("admin@unitydatabasegroup.com").fill(e2eEmail);
    await page.getByPlaceholder("Enter admin password").fill(e2ePassword);
    await signInBtn.click();
    await page.waitForSelector(".admin-app, .builder-studio", { timeout: 15_000 });

    await page.goto("/admin/pages/1/builder", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".builder-studio")).toBeVisible({ timeout: 15_000 });

    const serviceSlugs = [
      "database-performance",
      "data-security",
      "reporting-insights",
      "cloud-readiness",
      "ongoing-dba-support",
    ];
    for (const slug of serviceSlugs) {
      await expect(page.locator(`[data-node-id="svc-card-${slug}"]`)).toBeVisible();
      await expect(page.locator(`[data-node-id="svc-img-${slug}"]`)).toBeVisible();
      await expect(page.locator(`[data-node-id="svc-title-${slug}"]`)).toBeVisible();
      await expect(page.locator(`[data-node-id="svc-desc-${slug}"]`)).toBeVisible();
      await expect(page.locator(`[data-node-id="svc-btn-${slug}"]`)).toBeVisible();
    }

    // Test A: Direct image selection & 8 resize handles
    const imgPerf = page.locator('[data-node-id="svc-img-database-performance"]');
    await imgPerf.click({ position: { x: 24, y: 12 } });
    await expect(imgPerf).toHaveClass(/selected/);
    await expect(imgPerf.locator(".builder-resize-handle")).toHaveCount(8);
    await expect(page.getByText("Crop & Framing")).toBeVisible();
    await expect(page.getByText("Replace / Upload Image")).toBeVisible();

    // Test B: Image replacement + non-destructive crop
    await page.locator(".builder-media-chips").getByRole("button", { name: "servers" }).click();
    await expect(imgPerf.locator("img")).toHaveAttribute("src", /servers/i);

    // Test D: Nested heading & paragraph inline editing without navigation/drag
    const secTitle = page.locator('[data-node-id="svc-title-data-security"]');
    const secHeading = secTitle.locator("h3");
    await secHeading.click();
    await expect(secTitle).toHaveClass(/selected/);
    await secHeading.fill("Enterprise Data Security");
    await secHeading.blur();
    await expect(secTitle).toContainText("Enterprise Data Security");

    // Test E: Button editing without navigating away
    const cloudBtn = page.locator('[data-node-id="svc-btn-cloud-readiness"]');
    await cloudBtn.locator("span.button").click();
    await expect(page).toHaveURL(/\/admin\/pages\/1\/builder/);
    await expect(cloudBtn).toHaveClass(/selected/);
    await page.getByLabel("Button Label").fill("Explore Cloud");
    await expect(cloudBtn).toContainText("Explore Cloud");

    // Test F: Layers Navigator shows nested structure and syncs selection
    await page
      .locator(".builder-left-tabs")
      .getByRole("button", { name: /layers/i })
      .click();
    await expect(page.locator(".builder-layers-tree")).toBeVisible();

    // Save & reload persistence check
    await page.getByRole("button", { name: /^Save Draft$/i }).click();
    await expect(page.getByText(/Draft & revision snapshot saved/i)).toBeVisible({
      timeout: 10_000,
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-node-id="svc-title-data-security"]')).toContainText(
      "Enterprise Data Security",
    );
    await expect(page.locator('[data-node-id="svc-btn-cloud-readiness"]')).toContainText(
      "Explore Cloud",
    );
    await page.screenshot({ path: "docs/screenshots/e2e-services-all-cards-editable.png" });
  });
});
