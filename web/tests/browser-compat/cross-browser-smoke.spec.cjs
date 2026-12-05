"use strict";

const { test, expect } = require("@playwright/test");

test("gameplay and active-round recovery work in this browser engine", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#board .cell")).toHaveCount(16);
  await expect(page.locator("#pauseBtn")).toBeEnabled();
  await expect(page.locator(".session-ownership-notice")).toHaveCount(0);
  await page.locator(".storage-protection summary").click();
  await expect(page.locator("#storageProtectStatus")).not.toBeEmpty();
  await expect(page.locator("#storageProtectBtn")).toBeVisible();

  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
  }
  await expect(page.locator("#steps")).toHaveText("1");

  const savedBeforeReload = await page.evaluate(() => {
    const raw = localStorage.getItem("remix2048_active_session_v1");
    return raw ? JSON.parse(raw) : null;
  });
  expect(savedBeforeReload).not.toBeNull();
  expect(savedBeforeReload.state.stepsTaken).toBe(1);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
  await expect(page.locator("#steps")).toHaveText("1");
  await expect(page.locator("#pauseBtn")).toHaveText("Resume");

  const savedAfterReload = await page.evaluate(() => {
    const raw = localStorage.getItem("remix2048_active_session_v1");
    return raw ? JSON.parse(raw) : null;
  });
  expect(savedAfterReload.state.stepsTaken).toBe(1);
});

test("theme selection and board-size changes remain functional across browser engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");

  for (const theme of ["ocean", "forest", "sunset", "neon", "candy"]) {
    await page.locator("#themeBtn").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("remix2048_theme"))).toBe(theme);
  }

  await page.getByLabel("Grid size").selectOption("5");
  await expect(page.locator("#board .cell")).toHaveCount(25);
  await page.getByLabel("Grid size").selectOption("6");
  await expect(page.locator("#board .cell")).toHaveCount(36);
});

test("narrow and tablet layouts do not create horizontal page overflow across browser engines", async ({ page }) => {
  await page.goto("/");
  for (const viewport of [{ width: 320, height: 740 }, { width: 768, height: 900 }]) {
    await page.setViewportSize(viewport);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      board: document.querySelector("#board").getBoundingClientRect().width
    }));
    expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.board).toBeGreaterThan(viewport.width === 320 ? 250 : 400);
  }
});

test("pause, resume, keyboard movement and undo remain functional across browser engines", async ({ page }) => {
  await page.goto("/");
  await page.locator("#pauseBtn").click();
  await expect(page.locator("#pauseMask")).toBeVisible();
  await page.locator("#pauseBtn").click();
  await expect(page.locator("#pauseMask")).toBeHidden();

  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
  }
  await expect(page.locator("#steps")).toHaveText("1");
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("#steps")).toHaveText("0");
});

