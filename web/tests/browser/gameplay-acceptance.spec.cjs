"use strict";

const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  // Keep each acceptance case independent from a previously saved round/theme.
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      // The initial about:blank document may not expose origin storage.
    }
  });
  await page.goto("/");
  await expect(page.locator("#board .cell")).toHaveCount(16);
});

test("core game shell renders an initialized board and accessible controls", async ({ page }) => {
  await expect(page).toHaveTitle(/2048 Remix/);
  await expect(page.getByRole("group", { name: "Game board" })).toBeVisible();
  await expect(page.locator("#themeBtn")).toBeVisible();
  await expect(page.locator("#undoBtn")).toBeVisible();
  await expect(page.locator("#restartBtn")).toBeVisible();
  await expect(page.locator("#pauseBtn")).toBeVisible();
  await expect(page.locator("#pauseBtn")).toHaveText("Pause");
  await expect(page.locator("#score")).toHaveText("0");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");
});

test("all five visual themes cycle and persist after reload", async ({ page }) => {
  const expected = ["ocean", "forest", "sunset", "neon", "candy"];
  for (const theme of expected) {
    await page.locator("#themeBtn").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("remix2048_theme"))).toBe(theme);
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");
});

test("board size selection rebuilds the grid with the selected dimensions", async ({ page }) => {
  await page.getByLabel("Grid size").selectOption("5");
  await expect(page.locator("#board .cell")).toHaveCount(25);
  await expect(page.locator("#gridSize")).toHaveValue("5");
  const fiveColumnTracks = await page.locator("#board").evaluate((board) =>
    getComputedStyle(board).gridTemplateColumns.trim().split(" ").filter(Boolean).length
  );
  expect(fiveColumnTracks).toBe(5);
  await page.getByLabel("Grid size").selectOption("6");
  await expect(page.locator("#board .cell")).toHaveCount(36);
  const sixColumnTracks = await page.locator("#board").evaluate((board) =>
    getComputedStyle(board).gridTemplateColumns.trim().split(" ").filter(Boolean).length
  );
  expect(sixColumnTracks).toBe(6);
});

test("pause overlay appears and the round resumes", async ({ page }) => {
  await page.locator("#pauseBtn").click();
  await expect(page.locator("#pauseMask")).toBeVisible();
  await expect(page.locator("#pauseBtn")).toHaveText("Resume");
  await page.locator("#pauseBtn").click();
  await expect(page.locator("#pauseMask")).toBeHidden();
  await expect(page.locator("#pauseBtn")).toHaveText("Pause");
});

test("mobile and tablet viewports keep the board usable without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.reload();
  await expect(page.locator("#board .cell")).toHaveCount(16);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    board: document.querySelector("#board").getBoundingClientRect().width
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.board).toBeGreaterThan(250);

  await page.setViewportSize({ width: 768, height: 900 });
  const tablet = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    board: document.querySelector("#board").getBoundingClientRect().width
  }));
  expect(tablet.page).toBeLessThanOrEqual(tablet.viewport);
  expect(tablet.board).toBeGreaterThan(400);
});

test("keyboard movement, undo and restart preserve a playable round", async ({ page }) => {
  const directions = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"];
  for (const direction of directions) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate((node) => Number(node.textContent) > 0)) break;
  }
  await expect.poll(() => page.locator("#steps").evaluate((node) => Number(node.textContent))).toBe(1);
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.waitForTimeout(260);
  await page.locator("#undoBtn").click();
  await expect(page.locator("#steps")).toHaveText("0");
  await page.locator("#restartBtn").click();
  await expect(page.locator("#steps")).toHaveText("0");
  await expect(page.locator("#score")).toHaveText("0");
  await expect(page.locator("#board .cell")).toHaveCount(16);
  await expect(page.locator("#pauseBtn")).toHaveText("Pause");
});

test("PWA manifest and Service Worker register under a secure local origin", async ({ page }) => {
  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe("2048 Remix");
  expect(manifest.display).toBe("standalone");

  const registration = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return null;
    const ready = await navigator.serviceWorker.ready;
    return {
      scope: ready.scope,
      active: Boolean(ready.active),
      script: ready.active && new URL(ready.active.scriptURL).pathname
    };
  });
  expect(registration).not.toBeNull();
  expect(registration.active).toBeTruthy();
  expect(registration.script).toContain("service-worker.js");
  expect(registration.scope).toContain("/");
});
test("cached app shell reloads and remains playable while offline", async ({ page, context }) => {
  const controlled = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
      });
    }
    return Boolean(navigator.serviceWorker.controller);
  });
  expect(controlled).toBeTruthy();

  try {
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#board .cell")).toHaveCount(16);
    await expect(page.locator("#themeBtn")).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

