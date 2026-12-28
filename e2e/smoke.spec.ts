import { expect, test } from "@playwright/test";

test.describe("pampublikong pahina", () => {
  test("bumubukas ang landing page", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/Student AI/i);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("may form ang login", async ({ page }) => {
    await page.goto("/login");

    await expect(page.getByRole("heading", { name: /Welcome back/i })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeEnabled();
  });

  test("hindi pinapasok ang /assistant kapag walang login", async ({ page }) => {
    await page.goto("/assistant");

    await expect(page).toHaveURL(/\/login/);
  });

  test("walang horizontal scroll sa landing at login", async ({ page }) => {
    for (const path of ["/", "/login"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `lumalampas ang lapad sa ${path}`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe("PWA", () => {
  test("may tamang manifest", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.ok()).toBe(true);

    const manifest = await response.json();
    expect(manifest.name).toBe("Student AI");
    expect(manifest.start_url).toBe("/assistant");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toContain("192x192");
  });

  test("naihahatid ang service worker at offline page", async ({ request }) => {
    const worker = await request.get("/sw.js");
    expect(worker.ok()).toBe(true);
    expect(await worker.text()).toContain("skinsight-pwa");

    const offline = await request.get("/offline.html");
    expect(offline.ok()).toBe(true);
  });
});
