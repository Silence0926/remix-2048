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
