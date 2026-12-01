"use strict";

const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#board .cell")).toHaveCount(16);
});

test("core game shell renders an initialized board and accessible controls", async ({ page }) => {
  await expect(page).toHaveTitle(/2048 Remix/);
  await expect(page.getByRole("group", { name: "Game board" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change visual theme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restart" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(page.locator("#score")).toHaveText("0");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");
});

test("all five visual themes cycle and persist after reload", async ({ page }) => {
  const expected = ["ocean", "forest", "sunset", "neon", "candy"];
  for (const theme of expected) {
    await page.getByRole("button", { name: "Change visual theme" }).click();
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
  await expect(page.locator("#board")).toHaveCSS("grid-template-columns", /repeat|\\d+px/);
  await page.getByLabel("Grid size").selectOption("6");
  await expect(page.locator("#board .cell")).toHaveCount(36);
});

test("pause overlay blocks the board visually and resumes the round", async ({ page }) => {
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("#pauseMask")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("#pauseMask")).toBeHidden();
});

test("mobile viewport keeps the board usable without horizontal page overflow", async ({ page }) => {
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
