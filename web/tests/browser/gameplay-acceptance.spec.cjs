"use strict";

const { test, expect, chromium } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function restoreDeterministicRound(page, grid, score = 0) {
  await page.evaluate(({ savedGrid, savedScore }) => {
    window.name = JSON.stringify({ remix2048Fixture: true, grid: savedGrid, score: savedScore });
  }, { savedGrid: grid, savedScore: score });
  await page.reload();
  await expect(page.locator("#board .cell")).toHaveCount(grid.length * grid.length);
  await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      let fixture = null;
      let pendingCompletion = null;
      let fixtureScore = 0;
      let hasFixture = false;
      try {
        const candidate = JSON.parse(window.name || "null");
        if (candidate && candidate.remix2048Fixture === true) {
          hasFixture = true;
          if (Array.isArray(candidate.grid)) fixture = candidate.grid;
          if (Number.isFinite(candidate.score)) fixtureScore = candidate.score;
          if (candidate.pendingCompletion && typeof candidate.pendingCompletion === "object") {
            pendingCompletion = candidate.pendingCompletion;
          }
        }
      } catch {}

      const initialized = sessionStorage.getItem("__remix2048_test_context_initialized") === "true";
      if (!initialized || hasFixture) {
        localStorage.clear();
        if (!initialized) sessionStorage.clear();
        if (fixture) {
        const state = {
          grid: fixture,
          score: fixtureScore,
          comboStreak: 0,
          gameOver: false,
          maxTile: Math.max(...fixture.flat()),
          maxComboStreak: 0,
          totalMerges: 0,
          stepsTaken: 0,
          bestMoveScore: 0,
          bestMoveTurn: 0,
          modeName: "Classic",
          remainingTime: 120,
          tasks: [{ type: "reach_score", target_score: 900, reward: 150, done: false, failed: false }],
          tasksCompleted: 0,
          hammerUses: 0,
          freezeUses: 2,
          selectedTool: null,
          frozenCells: {},
          dailySeed: null,
          rngState: 123456789,
          milestonesReached: []
        };
        const session = {
          version: 1,
          savedAt: Date.now(),
          size: fixture.length,
          modeName: "Classic",
          state
        };
        const serialized = JSON.stringify(session);
        let hash = 2166136261;
        for (let i = 0; i < serialized.length; i += 1) {
          hash ^= serialized.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        session.checksum = (hash >>> 0).toString(16).padStart(8, "0");
        localStorage.setItem("remix2048_active_session_v1", JSON.stringify(session));
        }
        if (pendingCompletion) {
          localStorage.setItem("remix2048_pending_completion_v1", JSON.stringify(pendingCompletion));
        }
        sessionStorage.setItem("__remix2048_test_context_initialized", "true");
      }
      if (hasFixture) window.name = "";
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

test("unconfigured cloud leaderboard stays local-only without localhost requests", async ({ page }) => {
  const localhostRequests = [];
  page.on("request", (request) => {
    if (/^http:\/\/(localhost|127\.0\.0\.1):8787\/api(?:\/|\?|$)/i.test(request.url())) {
      localhostRequests.push(request.url());
    }
  });

  await page.reload();
  await expect(page.locator("#cloudStatus")).toHaveText("Cloud: local only");
  expect(localhostRequests).toEqual([]);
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

test("Candy World companion is theme-scoped and remains below the board on mobile", async ({ page }) => {
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");
  const companion = page.locator("#candyCompanion");
  await expect(companion).toBeVisible();
  await expect(companion.locator(".candy-mascot")).toBeVisible();
  await expect(page.locator("#companionName")).toHaveText("Gumdrop");
  await test.info().attach("candy-world-desktop", { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
  await test.info().attach("candy-companion-detail", { body: await companion.screenshot({ animations: "disabled" }), contentType: "image/png" });

  await page.locator("#themeBtn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "ocean");
  await expect(companion).toBeHidden();

  for (let i = 0; i < 4; i += 1) await page.locator("#themeBtn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "candy");
  await expect(companion).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  const boardBox = await page.locator(".board-stage").boundingBox();
  const companionBox = await companion.boundingBox();
  expect(boardBox).not.toBeNull();
  expect(companionBox).not.toBeNull();
  expect(companionBox.y).toBeGreaterThanOrEqual(boardBox.y + boardBox.height - 1);
  expect(companionBox.x).toBeGreaterThanOrEqual(0);
  expect(companionBox.x + companionBox.width).toBeLessThanOrEqual(376);
  await test.info().attach("candy-world-mobile", { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
});


test("Candy World companion scales through all five stages on desktop and mobile", async ({ page }) => {
  const grid = [
    [2, 0, 0, 0],
    [0, 4, 0, 0],
    [0, 0, 8, 0],
    [0, 0, 0, 16]
  ];
  const stages = [
    { score: 0, name: "Gumdrop", stage: "1", desktop: 104, mobile: 58 },
    { score: 256, name: "Jellybean", stage: "2", desktop: 112, mobile: 64 },
    { score: 1024, name: "Bonbon", stage: "3", desktop: 122, mobile: 70 },
    { score: 4096, name: "Lolli", stage: "4", desktop: 136, mobile: 76 },
    { score: 12000, name: "Prism", stage: "5", desktop: 150, mobile: 82 }
  ];
  const creature = page.locator("#companionCreature");
  const companion = page.locator("#candyCompanion");

  for (const item of stages) {
    await restoreDeterministicRound(page, grid, item.score);
    await expect(companion).toHaveAttribute("data-stage", item.stage);
    await expect(page.locator("#companionName")).toHaveText(item.name);
    await expect.poll(
      () => creature.evaluate((node) => Number.parseFloat(getComputedStyle(node).width)),
      { message: `desktop companion stage ${item.stage} width`, timeout: 1500 }
    ).toBe(item.desktop);
    await test.info().attach(`candy-companion-desktop-stage-${item.stage}`, {
      body: await companion.screenshot({ animations: "disabled" }),
      contentType: "image/png"
    });
  }

  await page.setViewportSize({ width: 375, height: 812 });
  for (const item of stages) {
    await restoreDeterministicRound(page, grid, item.score);
    await expect(companion).toHaveAttribute("data-stage", item.stage);
    await expect.poll(
      () => creature.evaluate((node) => Number.parseFloat(getComputedStyle(node).width)),
      { message: `mobile companion stage ${item.stage} width`, timeout: 1500 }
    ).toBe(item.mobile);
    const boardBox = await page.locator(".board-stage").boundingBox();
    const companionBox = await companion.boundingBox();
    expect(companionBox.y).toBeGreaterThanOrEqual(boardBox.y + boardBox.height - 1);
    expect(companionBox.x + companionBox.width).toBeLessThanOrEqual(376);
    await test.info().attach(`candy-companion-mobile-stage-${item.stage}`, {
      body: await companion.screenshot({ animations: "disabled" }),
      contentType: "image/png"
    });
  }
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

test("6x6 board keeps long-value tiles inside its grid on desktop and mobile", async ({ page }) => {
  await page.getByLabel("Grid size").selectOption("6");
  const board = page.locator("#board");
  await expect(board.locator(".cell")).toHaveCount(36);
  const lastCell = board.locator(".cell").last();
  await lastCell.evaluate((cell) => {
    cell.dataset.value = "16384";
    cell.textContent = "16384";
  });

  const desktop = await page.evaluate(() => {
    const boardRect = document.querySelector("#board").getBoundingClientRect();
    const cellRect = document.querySelector("#board .cell:last-child").getBoundingClientRect();
    return {
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      boardRight: boardRect.right,
      cellRight: cellRect.right,
      columns: getComputedStyle(document.querySelector("#board")).gridTemplateColumns.trim().split(" ").length
    };
  });
  expect(desktop.columns).toBe(6);
  expect(desktop.cellRight).toBeLessThanOrEqual(desktop.boardRight + 0.5);
  expect(desktop.page).toBeLessThanOrEqual(desktop.viewport);

  await page.setViewportSize({ width: 375, height: 812 });
  const mobile = await page.evaluate(() => {
    const boardRect = document.querySelector("#board").getBoundingClientRect();
    const cellRect = document.querySelector("#board .cell:last-child").getBoundingClientRect();
    return {
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      boardRight: boardRect.right,
      cellRight: cellRect.right
    };
  });
  expect(mobile.cellRight).toBeLessThanOrEqual(mobile.boardRight + 0.5);
  expect(mobile.page).toBeLessThanOrEqual(mobile.viewport);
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

test("a real TouchEvent swipe moves the board in a mobile browser context", async ({ page }) => {
  const singleTileBoard = [
    [2, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ];
  await restoreDeterministicRound(page, singleTileBoard);
  await page.locator("#pauseBtn").click();

  await page.evaluate(() => {
    const board = document.querySelector("#board");
    const start = new Touch({
      identifier: 1,
      target: board,
      clientX: 80,
      clientY: 80
    });
    board.dispatchEvent(new TouchEvent("touchstart", {
      touches: [start],
      targetTouches: [start],
      changedTouches: [start],
      bubbles: true,
      cancelable: true
    }));

    const end = new Touch({
      identifier: 1,
      target: board,
      clientX: 132,
      clientY: 82
    });
    board.dispatchEvent(new TouchEvent("touchend", {
      touches: [],
      targetTouches: [],
      changedTouches: [end],
      bubbles: true,
      cancelable: true
    }));
  });

  await expect(page.locator("#steps")).toHaveText("1");
  const cells = await page.locator("#board .cell").allTextContents();
  expect(cells.slice(0, 4)).toEqual(["", "", "", "2"]);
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

test("Timed mode uses a wall-clock deadline and pause preserves the remaining time", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T12:00:00Z") });
  await page.getByLabel("Game mode").selectOption("Timed");
  await expect(page.locator("#modeStatus")).toContainText("Mode: Timed | Time Left: 120s");

  await page.clock.fastForward(2100);
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 118s");
  await page.locator("#pauseBtn").click();
  const pausedStatus = await page.locator("#modeStatus").textContent();
  await page.clock.fastForward(5000);
  await expect(page.locator("#modeStatus")).toHaveText(pausedStatus);

  await page.locator("#pauseBtn").click();
  await page.clock.fastForward(1100);
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 117s");
});

test("Steps mode updates its move budget and Daily mode enforces a reproducible 4x4 board", async ({ page }) => {
  await page.getByLabel("Grid size").selectOption("6");
  await page.getByLabel("Game mode").selectOption("Steps");
  await expect(page.locator("#board .cell")).toHaveCount(36);
  await expect(page.locator("#modeStatus")).toContainText("Remaining Moves: 30");

  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate((node) => Number(node.textContent) > 0)) break;
  }
  await expect(page.locator("#steps")).toHaveText("1");
  await expect(page.locator("#modeStatus")).toContainText("Remaining Moves: 29");

  await page.getByLabel("Game mode").selectOption("Daily");
  await expect(page.locator("#board .cell")).toHaveCount(16);
  await expect(page.locator("#gridSize")).toHaveValue("4");
  const firstDailyBoard = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );
  await page.locator("#restartBtn").click();
  const restartedDailyBoard = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );
  expect(restartedDailyBoard).toEqual(firstDailyBoard);
  await expect(page.locator("#modeStatus")).toContainText("Mode: Daily");
});

test("a restored full checkerboard settles as game over with no valid moves", async ({ page }) => {
  const checkerboard = [
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ];
  await restoreDeterministicRound(page, checkerboard);
  await expect(page.locator("#gameOverModal")).toBeVisible();
  await expect(page.locator("#finalReason")).toHaveText("No more valid moves");
  await expect(page.locator("#finalSteps")).toHaveText("0");
});

test("reaching 2048 triggers the milestone but keeps the round playable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const nearVictory = [
    [1024, 1024, 0, 0],
    [2, 4, 8, 16],
    [4, 8, 16, 32],
    [8, 16, 32, 64]
  ];
  await restoreDeterministicRound(page, nearVictory);
  await expect(page.locator("#pauseMask")).toBeVisible();
  await page.locator("#pauseBtn").click();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#board .cell").filter({ hasText: "2048" })).toHaveCount(1);
  await expect(page.locator("#gameOverModal")).toBeHidden();
  await expect(page.locator("#pauseBtn")).toBeEnabled();
});

test("Steps mode settles the round on exactly the 30th successful move", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByLabel("Grid size").selectOption("6");
  await page.getByLabel("Game mode").selectOption("Steps");
  await expect(page.locator("#modeStatus")).toContainText("Remaining Moves: 30");

  const directions = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"];
  for (let targetStep = 1; targetStep <= 30; targetStep += 1) {
    const before = Number(await page.locator("#steps").textContent());
    let moved = false;
    for (const direction of directions) {
      await page.keyboard.press(direction);
      const after = Number(await page.locator("#steps").textContent());
      if (after > before) {
        moved = true;
        if (after < 30) await expect(page.locator("#pauseBtn")).toBeEnabled();
        break;
      }
    }
    expect(moved, `Expected at least one valid direction for move ${targetStep}`).toBeTruthy();
    await expect(page.locator("#steps")).toHaveText(String(targetStep));
  }

  await expect(page.locator("#gameOverModal")).toBeVisible();
  await expect(page.locator("#finalReason")).toHaveText("Step limit reached");
  await expect(page.locator("#finalSteps")).toHaveText("30");
  await expect(page.locator("#pauseBtn")).toBeDisabled();
});

test("Hammer and Freeze charges, frozen state and Undo remain consistent in a live browser round", async ({ page }) => {
  const occupiedIndex = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.findIndex((cell) => Number(cell.textContent) > 0)
  );
  expect(occupiedIndex).toBeGreaterThanOrEqual(0);
  const firstOccupiedCell = page.locator("#board .cell").nth(occupiedIndex);
  await expect(firstOccupiedCell).toBeVisible();
  const initialHammerLabel = await page.locator("#hammerBtn").textContent();
  const initialFreezeLabel = await page.locator("#freezeBtn").textContent();

  await page.locator("#freezeBtn").click();
  await firstOccupiedCell.click();
  await expect(page.locator("#freezeBtn")).toContainText("(1)");
  await expect(firstOccupiedCell).toHaveClass(/frozen/);
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("#freezeBtn")).toHaveText(initialFreezeLabel);
  await expect(firstOccupiedCell).not.toHaveClass(/frozen/);

  await page.locator("#hammerBtn").click();
  await firstOccupiedCell.click();
  await expect(page.locator("#hammerBtn")).toContainText("(1)");
  await expect(firstOccupiedCell).toHaveText("");
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("#hammerBtn")).toHaveText(initialHammerLabel);
  await expect(firstOccupiedCell).not.toHaveText("");
});

test("the owning tab fails closed when another tab clears localStorage", async ({ page, context }) => {
  const writer = await context.newPage();
  await writer.goto("/");
  await expect(writer.locator("#board .cell")).toHaveCount(16);
  await expect(writer.locator(".session-ownership-notice")).toContainText("read-only");

  await writer.evaluate(() => localStorage.clear());

  await expect(page.locator(".session-ownership-notice")).toContainText(
    "Browser storage was cleared or replaced in another tab"
  );
  await expect(page.locator("#pauseBtn")).toBeDisabled();
  await expect(page.locator("#restartBtn")).toBeDisabled();
  await writer.close();
});

test("the owning tab fails closed when another tab removes a canonical save key", async ({ page, context }) => {
  const writer = await context.newPage();
  await writer.goto("/");
  await expect(writer.locator(".session-ownership-notice")).toContainText("read-only");

  await writer.evaluate(() => localStorage.removeItem("remix2048_active_session_v1"));

  await expect(page.locator(".session-ownership-notice")).toContainText(
    "A critical save key changed in another tab"
  );
  await expect(page.locator("#pauseBtn")).toBeDisabled();
  await writer.close();
});

test("the owning tab fails closed when another tab overwrites canonical progress", async ({ page, context }) => {
  const writer = await context.newPage();
  await writer.goto("/");
  await expect(writer.locator(".session-ownership-notice")).toContainText("read-only");

  await writer.evaluate(() => localStorage.setItem("remix2048_progress_v2", "external-mutation"));

  await expect(page.locator(".session-ownership-notice")).toContainText(
    "A critical save key changed in another tab"
  );
  await expect(page.locator("#pauseBtn")).toBeDisabled();
  await writer.close();
});

test("four concurrent tabs serialize ownership and prevent competing game writes", async ({ page, context }) => {
  await expect(page.locator("#pauseBtn")).toBeEnabled();
  await page.close();

  const tabs = await Promise.all(Array.from({ length: 4 }, () => context.newPage()));
  await Promise.all(tabs.map((tab) => tab.goto("/")));
  for (const tab of tabs) {
    await expect(tab.locator("#board .cell")).toHaveCount(16);
  }

  await expect.poll(async () => {
    const enabled = await Promise.all(tabs.map((tab) => tab.locator("#pauseBtn").isEnabled()));
    return enabled.filter(Boolean).length;
  }).toBe(1);

  const enabled = await Promise.all(tabs.map((tab) => tab.locator("#pauseBtn").isEnabled()));
  const ownerIndex = enabled.findIndex(Boolean);
  const owner = tabs[ownerIndex];
  const observers = tabs.filter((_, index) => index !== ownerIndex);
  await expect(owner.locator(".session-ownership-notice")).toHaveCount(0);
  for (const observer of observers) {
    await expect(observer.locator(".session-ownership-notice")).toContainText("read-only");
    await expect(observer.locator("#pauseBtn")).toBeDisabled();
    await expect(observer.locator("#restartBtn")).toBeDisabled();
    await expect(observer.locator("#gridSize")).toBeDisabled();
  }

  const beforeObserverActions = await owner.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    steps: document.querySelector("#steps").textContent
  }));
  for (const observer of observers) {
    await observer.keyboard.press("ArrowLeft");
    await observer.evaluate(() => document.getElementById("restartBtn").click());
  }
  const afterObserverActions = await owner.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    steps: document.querySelector("#steps").textContent
  }));
  expect(afterObserverActions).toEqual(beforeObserverActions);

  if (await owner.locator("#pauseBtn").textContent() === "Resume") {
    await owner.locator("#pauseBtn").click();
  }
  await owner.bringToFront();
  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await owner.keyboard.press(direction);
    if (await owner.locator("#steps").textContent() !== "0") break;
  }
  await expect(owner.locator("#steps")).toHaveText("1");
  for (const observer of observers) {
    await expect.poll(() => observer.locator("#steps").textContent()).toBe("1");
  }

  await Promise.all(tabs.map((tab) => tab.close()));
});

test("Timed mode expires in the browser and commits one completed round", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-02T03:00:00Z") });
  await page.getByLabel("Game mode").selectOption("Timed");
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 120s");
  await page.clock.fastForward(120000);

  await expect(page.locator("#gameOverModal")).toBeVisible();
  await expect(page.locator("#finalReason")).toHaveText("Time is up");
  const committed = await page.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope && envelope.data && envelope.data.stats.games,
      historyMode: envelope && envelope.data && envelope.data.history[0] && envelope.data.history[0].mode,
      journal: localStorage.getItem("remix2048_pending_completion_v1"),
      active: localStorage.getItem("remix2048_active_session_v1"),
      backup: localStorage.getItem("remix2048_active_session_backup_v1")
    };
  });
  expect(committed.games).toBe(1);
  expect(committed.historyMode).toBe("Timed");
  expect(committed.journal).toBeNull();
  expect(committed.active).toBeNull();
  expect(committed.backup).toBeNull();
});

test("a pending Timed completion journal recovers exactly once across reloads", async ({ page }) => {
  const completion = {
    id: "phase72-timed-recovery-once",
    at: "2026-12-02T03:10:00.000Z",
    score: 640,
    mode: "Timed",
    size: 4,
    moves: 12,
    highestTile: 64,
    bestCombo: 2,
    merges: 8,
    tasksCompleted: 1,
    dailySeed: null
  };
  await page.evaluate((record) => {
    window.name = JSON.stringify({ remix2048Fixture: true, pendingCompletion: record });
  }, completion);
  await page.reload();
  await expect(page.locator("#toast")).toContainText("A previously pending round has been recovered.");
  const firstRecovery = await page.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope.data.stats.games,
      totalScore: envelope.data.stats.totalScore,
      historyCount: envelope.data.history.length,
      completedIds: envelope.data.completedRoundIds,
      journal: localStorage.getItem("remix2048_pending_completion_v1")
    };
  });
  expect(firstRecovery.games).toBe(1);
  expect(firstRecovery.totalScore).toBe(640);
  expect(firstRecovery.historyCount).toBe(1);
  expect(firstRecovery.completedIds).toContain(completion.id);
  expect(firstRecovery.journal).toBeNull();

  await page.reload();
  const secondRecovery = await page.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope.data.stats.games,
      totalScore: envelope.data.stats.totalScore,
      historyCount: envelope.data.history.length,
      journal: localStorage.getItem("remix2048_pending_completion_v1")
    };
  });
  expect(secondRecovery.games).toBe(1);
  expect(secondRecovery.totalScore).toBe(640);
  expect(secondRecovery.historyCount).toBe(1);
  expect(secondRecovery.journal).toBeNull();
});

test("quota exhaustion during round completion preserves the journal and recovers exactly once in a new tab", async ({ page, context }) => {
  const completion = {
    id: "phase93-quota-round-completion",
    at: "2026-12-03T08:00:00.000Z",
    score: 920,
    mode: "Classic",
    size: 4,
    moves: 18,
    highestTile: 128,
    bestCombo: 3,
    merges: 11,
    tasksCompleted: 1,
    dailySeed: null
  };

  await page.evaluate((record) => {
    window.name = JSON.stringify({ remix2048Fixture: true, pendingCompletion: record });
  }, completion);
  await page.addInitScript(() => {
    const usedKey = "__remix2048_round_commit_quota_used";
    const alreadyUsed = sessionStorage.getItem(usedKey) === "true";
    if (alreadyUsed) return;
    sessionStorage.setItem(usedKey, "true");

    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "remix2048_progress_v2") {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".session-ownership-notice")).toContainText(
    "A previous round is still being finalized because browser storage could not be verified"
  );

  const blocked = await page.evaluate(() => ({
    journal: JSON.parse(localStorage.getItem("remix2048_pending_completion_v1") || "null"),
    progress: localStorage.getItem("remix2048_progress_v2")
  }));
  expect(blocked.journal).toEqual(completion);
  expect(blocked.progress).toBeNull();

  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("/");
  await expect(reopened.locator("#toast")).toContainText(
    "A previously pending round has been recovered."
  );

  const recovered = await reopened.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope && envelope.data.stats.games,
      totalScore: envelope && envelope.data.stats.totalScore,
      completedIds: envelope && envelope.data.completedRoundIds,
      journal: localStorage.getItem("remix2048_pending_completion_v1")
    };
  });
  expect(recovered.games).toBe(1);
  expect(recovered.totalScore).toBe(920);
  expect(recovered.completedIds).toContain(completion.id);
  expect(recovered.journal).toBeNull();

  await reopened.reload({ waitUntil: "domcontentloaded" });
  const afterSecondReload = await reopened.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope.data.stats.games,
      historyCount: envelope.data.history.length,
      journal: localStorage.getItem("remix2048_pending_completion_v1")
    };
  });
  expect(afterSecondReload.games).toBe(1);
  expect(afterSecondReload.historyCount).toBe(1);
  expect(afterSecondReload.journal).toBeNull();
  await reopened.close();
});

test("a full browser restart recovers a pending completion exactly once from the persistent profile", async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "remix2048-restart-"));
  const completion = {
    id: "phase96-browser-restart-recovery",
    at: "2026-12-03T09:30:00.000Z",
    score: 1440,
    mode: "Classic",
    size: 4,
    moves: 22,
    highestTile: 256,
    bestCombo: 4,
    merges: 14,
    tasksCompleted: 1,
    dailySeed: null
  };
  let persistentContext = null;

  try {
    // A persistent context gives this test a real browser profile on disk.
    // Closing it shuts down the browser process; the next launch reuses that profile.
    persistentContext = await chromium.launchPersistentContext(userDataDir, { headless: true });
    const firstPage = await persistentContext.newPage();
    await firstPage.goto("http://127.0.0.1:4173/");
    await expect(firstPage.locator("#board .cell")).toHaveCount(16);
    await expect(firstPage.locator("#pauseBtn")).toBeEnabled();

    const beforeRestart = await firstPage.evaluate((record) => {
      const active = localStorage.getItem("remix2048_active_session_v1");
      if (!active) throw new Error("The active round was not persisted before restart.");
      // Seed the known-good recovery slot to model a round that has already
      // survived at least one save cycle before the browser process exits.
      if (!localStorage.getItem("remix2048_active_session_backup_v1")) {
        localStorage.setItem("remix2048_active_session_backup_v1", active);
      }
      const activeBackup = localStorage.getItem("remix2048_active_session_backup_v1");
      localStorage.setItem("remix2048_pending_completion_v1", JSON.stringify(record));
      return { active, activeBackup };
    }, completion);

    await persistentContext.close();
    persistentContext = null;

    // Re-launch a new browser process with the exact same on-disk user profile.
    persistentContext = await chromium.launchPersistentContext(userDataDir, { headless: true });
    const restartedPage = await persistentContext.newPage();
    await restartedPage.goto("http://127.0.0.1:4173/");
    await expect.poll(() => restartedPage.evaluate(() => {
      const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
      const journal = localStorage.getItem("remix2048_pending_completion_v1");
      return Boolean(envelope && envelope.data.completedRoundIds.includes("phase96-browser-restart-recovery") && journal === null);
    })).toBe(true);

    const recovered = await restartedPage.evaluate(() => {
      const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
      return {
        games: envelope.data.stats.games,
        totalScore: envelope.data.stats.totalScore,
        historyCount: envelope.data.history.length,
        completionCount: envelope.data.completedRoundIds.filter((id) => id === "phase96-browser-restart-recovery").length,
        journal: localStorage.getItem("remix2048_pending_completion_v1"),
        active: localStorage.getItem("remix2048_active_session_v1"),
        activeBackup: localStorage.getItem("remix2048_active_session_backup_v1")
      };
    });

    expect(recovered.games).toBe(1);
    expect(recovered.totalScore).toBe(1440);
    expect(recovered.historyCount).toBe(1);
    expect(recovered.completionCount).toBe(1);
    expect(recovered.journal).toBeNull();
    expect(recovered.active).toBeTruthy();
    expect(recovered.activeBackup).toBeNull();
    expect(recovered.active).not.toBe(beforeRestart.active);
    expect(recovered.activeBackup).not.toBe(beforeRestart.activeBackup);

    await restartedPage.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => restartedPage.evaluate(() => {
      const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
      return {
        games: envelope.data.stats.games,
        historyCount: envelope.data.history.length,
        completionCount: envelope.data.completedRoundIds.filter((id) => id === "phase96-browser-restart-recovery").length,
        journal: localStorage.getItem("remix2048_pending_completion_v1")
      };
    })).toEqual({
      games: 1,
      historyCount: 1,
      completionCount: 1,
      journal: null
    });
  } finally {
    if (persistentContext) await persistentContext.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test("cleared site data starts a clean profile without resurrecting stale progress", async ({ page }) => {
  const completion = {
    id: "phase93-site-data-cleared",
    at: "2026-12-03T08:20:00.000Z",
    score: 1280,
    mode: "Classic",
    size: 4,
    moves: 20,
    highestTile: 256,
    bestCombo: 3,
    merges: 14,
    tasksCompleted: 1,
    dailySeed: null
  };
  await page.evaluate((record) => {
    window.name = JSON.stringify({ remix2048Fixture: true, pendingCompletion: record });
  }, completion);
  await page.reload({ waitUntil: "domcontentloaded" });

  const beforeClear = await page.evaluate(() => {
    const envelope = JSON.parse(localStorage.getItem("remix2048_progress_v2") || "null");
    return {
      games: envelope && envelope.data.stats.games,
      journal: localStorage.getItem("remix2048_pending_completion_v1")
    };
  });
  expect(beforeClear.games).toBe(1);
  expect(beforeClear.journal).toBeNull();

  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(page.locator("#board .cell")).toHaveCount(16);
  await expect(page.locator("#localStats .progress-stat").first().locator("strong")).toHaveText("0");
  await expect(page.locator("#progressSaveNotice")).toBeHidden();

  const afterClear = await page.evaluate(() => ({
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup"),
    journal: localStorage.getItem("remix2048_pending_completion_v1"),
    activeSession: localStorage.getItem("remix2048_active_session_v1")
  }));
  expect(afterClear.progress).toBeNull();
  expect(afterClear.progressBackup).toBeNull();
  expect(afterClear.journal).toBeNull();
  expect(afterClear.activeSession).not.toBeNull();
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
test("a Service Worker controller replacement reload preserves the active round", async ({ page }) => {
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

  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate((node) => Number(node.textContent) > 0)) break;
  }
  await expect(page.locator("#steps")).toHaveText("1");
  const boardBeforeUpdate = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );

  const navigation = page.waitForNavigation({ waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
  });
  await navigation;

  await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
  await expect(page.locator("#steps")).toHaveText("1");
  await expect(page.locator("#pauseBtn")).toHaveText("Resume");
  const boardAfterUpdate = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );
  expect(boardAfterUpdate).toEqual(boardBeforeUpdate);

  await page.locator("#pauseBtn").click();
  await expect(page.locator("#pauseBtn")).toHaveText("Pause");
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
    // Reload recovery intentionally pauses an interrupted round; resume it before input.
    if ((await page.locator("#pauseBtn").textContent()).trim() === "Resume") {
      await page.locator("#pauseBtn").click();
    }
    await expect(page.locator("#pauseBtn")).toHaveText("Pause");

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate((node) => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const boardBeforeOfflineReload = await page.locator("#board .cell").evaluateAll((cells) =>
      cells.map((cell) => cell.textContent)
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
    await expect(page.locator("#pauseBtn")).toHaveText("Resume");
    await expect(page.locator("#steps")).toHaveText("1");
    const boardAfterOfflineReload = await page.locator("#board .cell").evaluateAll((cells) =>
      cells.map((cell) => cell.textContent)
    );
    expect(boardAfterOfflineReload).toEqual(boardBeforeOfflineReload);
    await page.locator("#pauseBtn").click();
    await expect(page.locator("#pauseBtn")).toHaveText("Pause");
  } finally {
    await context.setOffline(false);
  }
});

test("a second tab is read-only, receives live previews, and can acquire ownership after the owner closes", async ({ page }) => {
  await expect(page.locator("#pauseBtn")).toBeEnabled();
  await expect(page.locator(".session-ownership-notice")).toHaveCount(0);

  const observerPromise = page.waitForEvent("popup");
  await page.evaluate(() => window.open(window.location.href, "_blank"));
  const observer = await observerPromise;
  await observer.waitForLoadState("domcontentloaded");
  await expect(observer.locator("#board .cell")).toHaveCount(16);
  await expect(observer.locator(".session-ownership-notice")).toContainText("another tab controls this game. This tab is read-only.");
  await expect(observer.locator("#pauseBtn")).toBeDisabled();
  await expect(observer.locator("#restartBtn")).toBeDisabled();
  await expect(observer.locator("#gridSize")).toBeDisabled();

  const initialObserverSteps = await observer.locator("#steps").textContent();
  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").textContent() !== "0") break;
  }
  await expect(page.locator("#steps")).toHaveText("1");
  await expect.poll(() => observer.locator("#steps").textContent()).toBe("1");
  expect(initialObserverSteps).toBe("0");

  await page.close();
  await observer.reload();
  await expect(observer.locator(".session-ownership-notice")).toHaveCount(0);
  await expect(observer.locator("#pauseBtn")).toBeEnabled();
  await expect(observer.locator("#restartBtn")).toBeEnabled();
  await expect(observer.locator("#steps")).toHaveText("1");
  await observer.close();
});

test("a read-only observer cannot import a backup or overwrite the owning tab saves", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  const ownerBefore = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));

  const observerPromise = page.waitForEvent("popup");
  await page.evaluate(() => window.open(window.location.href, "_blank"));
  const observer = await observerPromise;
  await observer.waitForLoadState("domcontentloaded");
  await expect(observer.locator(".session-ownership-notice")).toContainText("read-only");

  await observer.evaluate(() => { window.confirm = () => true; });
  await observer.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(observer.locator("#saveImportStatus")).toContainText(
    "This tab does not own the active game"
  );

  const ownerAfter = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(ownerAfter).toEqual(ownerBefore);
  await observer.close();
});

test("Timed mode persists on freeze and reconciles the absolute deadline on resume", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T12:00:00Z") });
  await page.getByLabel("Game mode").selectOption("Timed");
  await page.clock.fastForward(2100);
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 118s");

  await page.evaluate(() => document.dispatchEvent(new Event("freeze")));
  const frozenSnapshot = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("remix2048_active_session_v1"))
  );
  expect(frozenSnapshot.modeName).toBe("Timed");
  expect(frozenSnapshot.state.remainingTime).toBe(118);

  await page.clock.fastForward(5000);
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 118s");

  await page.evaluate(() => document.dispatchEvent(new Event("resume")));
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 113s");
  const resumedSnapshot = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("remix2048_active_session_v1"))
  );
  expect(resumedSnapshot.state.remainingTime).toBe(113);

  await page.clock.fastForward(1100);
  await expect(page.locator("#modeStatus")).toContainText("Time Left: 112s");
});

test("simulated BFCache pagehide/pageshow events reacquire ownership without resetting the active round", async ({ page }) => {
  for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await page.keyboard.press(direction);
    if (await page.locator("#steps").evaluate((node) => Number(node.textContent) > 0)) break;
  }
  await expect(page.locator("#steps")).toHaveText("1");
  const boardBefore = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

  await expect(page.locator("#pauseBtn")).toBeEnabled();
  await expect(page.locator("#steps")).toHaveText("1");
  const boardAfter = await page.locator("#board .cell").evaluateAll((cells) =>
    cells.map((cell) => cell.textContent)
  );
  expect(boardAfter).toEqual(boardBefore);
  await expect(page.locator(".session-ownership-notice")).toHaveCount(0);
});

test("failed portable import write restores all four prior canonical slots in the browser", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  const before = await page.evaluate(() => {
    const progress = localStorage.getItem("remix2048_progress_v2");
    const progressBackup = localStorage.getItem("remix2048_progress_v2_backup");
    localStorage.setItem("remix2048_active_session_v1", "previous-active-primary");
    localStorage.setItem("remix2048_active_session_backup_v1", "previous-active-backup");
    return {
      active: "previous-active-primary",
      activeBackup: "previous-active-backup",
      progress,
      progressBackup
    };
  });
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (key, value) {
      if (!failed && key === "remix2048_progress_v2_backup") {
        failed = true;
        throw new Error("Injected one-shot browser storage write failure");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(page.locator("#saveImportStatus")).toContainText(
    "The app restored the previous saves"
  );

  const after = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(after).toEqual(before);
});

test("incomplete portable import rollback is explicitly reported in the browser", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  const before = await page.evaluate(() => {
    const progress = localStorage.getItem("remix2048_progress_v2");
    const progressBackup = localStorage.getItem("remix2048_progress_v2_backup");
    localStorage.setItem("remix2048_active_session_v1", "previous-active-primary");
    localStorage.setItem("remix2048_active_session_backup_v1", "previous-active-backup");
    return { progress, progressBackup };
  });
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    let importWriteFailed = false;
    let rollbackWriteFailed = false;
    Storage.prototype.setItem = function (key, value) {
      if (key === "remix2048_progress_v2_backup" && !importWriteFailed) {
        importWriteFailed = true;
        throw new Error("Injected import write failure");
      }
      if (key === "remix2048_active_session_v1" && importWriteFailed && !rollbackWriteFailed) {
        rollbackWriteFailed = true;
        throw new Error("Injected persistent rollback write failure");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(page.locator("#saveImportStatus")).toContainText(
    "could not fully restore the previous saves"
  );

  const after = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(after.active).not.toBe("previous-active-primary");
  expect(after.active).toBeTruthy();
  expect(after.activeBackup).toBe("previous-active-backup");
  expect(after.progress).toBe(before.progress);
  expect(after.progressBackup).toBe(before.progressBackup);
});


test("rollback read failure is reported even when prior values are restored in the browser", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  const before = await page.evaluate(() => {
    localStorage.setItem("remix2048_active_session_v1", "previous-active-primary");
    localStorage.setItem("remix2048_active_session_backup_v1", "previous-active-backup");
    return {
      active: localStorage.getItem("remix2048_active_session_v1"),
      activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
      progress: localStorage.getItem("remix2048_progress_v2"),
      progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
    };
  });
  await page.evaluate(() => {
    const originalGetItem = Storage.prototype.getItem;
    const originalSetItem = Storage.prototype.setItem;
    let importWriteFailed = false;
    let rollbackReadFailed = false;
    Storage.prototype.setItem = function (key, value) {
      if (key === "remix2048_progress_v2_backup" && !importWriteFailed) {
        importWriteFailed = true;
        throw new Error("Injected import write failure");
      }
      return originalSetItem.call(this, key, value);
    };
    Storage.prototype.getItem = function (key) {
      if (key === "remix2048_active_session_v1" && importWriteFailed && !rollbackReadFailed) {
        rollbackReadFailed = true;
        throw new Error("Injected rollback read failure");
      }
      return originalGetItem.call(this, key);
    };
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(page.locator("#saveImportStatus")).toContainText(
    "could not fully restore the previous saves"
  );

  const after = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(after).toEqual(before);
});

test("quota exhaustion during portable import restores prior canonical saves in the browser", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  const before = await page.evaluate(() => {
    localStorage.setItem("remix2048_active_session_v1", "prior-session");
    localStorage.setItem("remix2048_active_session_backup_v1", "prior-session-backup");
    return {
      active: localStorage.getItem("remix2048_active_session_v1"),
      activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
      progress: localStorage.getItem("remix2048_progress_v2"),
      progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
    };
  });
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    let quotaThrown = false;
    Storage.prototype.setItem = function (key, value) {
      if (!quotaThrown && key === "remix2048_progress_v2_backup") {
        quotaThrown = true;
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(page.locator("#saveImportStatus")).toContainText(
    "The app restored the previous saves"
  );

  const after = await page.evaluate(() => ({
    active: localStorage.getItem("remix2048_active_session_v1"),
    activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
    progress: localStorage.getItem("remix2048_progress_v2"),
    progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(after).toEqual(before);
});

test("unavailable canonical storage is disclosed and blocks portable import without changing saves", async ({ page }) => {
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  await page.addInitScript(() => {
    const originalGetItem = Storage.prototype.getItem;
    window.__remix2048OriginalGetItem = originalGetItem;
    Storage.prototype.getItem = function (key) {
      if (key === "remix2048_progress_v2") {
        throw new DOMException("Storage access is denied.", "SecurityError");
      }
      return originalGetItem.call(this, key);
    };
  });
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(page.locator("#progressSaveNotice")).toBeVisible();
  await expect(page.locator("#progressSaveNotice")).toContainText(
    "Storage unavailable: the browser could not read the local save safely"
  );

  const beforeImport = await page.evaluate(() => {
    const read = (key) => window.__remix2048OriginalGetItem.call(localStorage, key);
    return {
      active: read("remix2048_active_session_v1"),
      activeBackup: read("remix2048_active_session_backup_v1"),
      progress: read("remix2048_progress_v2"),
      progressBackup: read("remix2048_progress_v2_backup")
    };
  });

  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  await page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#saveImportInput").setInputFiles(backupPath);
  await expect(page.locator("#saveImportStatus")).toContainText(
    "Current saves could not be read safely. Nothing was imported."
  );

  const after = await page.evaluate(() => {
    const read = (key) => window.__remix2048OriginalGetItem.call(localStorage, key);
    return {
      active: read("remix2048_active_session_v1"),
      activeBackup: read("remix2048_active_session_backup_v1"),
      progress: read("remix2048_progress_v2"),
      progressBackup: read("remix2048_progress_v2_backup")
    };
  });
  expect(after).toEqual(beforeImport);
});

test("portable export refuses damaged canonical progress without changing either copy", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("remix2048_progress_v2", "{damaged-primary");
    localStorage.setItem("remix2048_progress_v2_backup", "{damaged-backup");
    localStorage.setItem("remix2048_stats_v1", JSON.stringify({
      games: 3, totalMoves: 14, bestScore: 2048, bestTile: 2048,
      totalScore: 4096, bestCombo: 2, totalMerges: 5
    }));
    localStorage.setItem("remix2048_history_v1", "[]");
    localStorage.setItem("remix2048_achievements_v1", "[]");
  });
  await page.reload();
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();

  await page.locator("#saveExportBtn").click();
  await expect(page.locator("#saveImportStatus")).toContainText(
    "Existing personal progress copies are invalid. Export was stopped to avoid creating an incomplete backup."
  );

  const copies = await page.evaluate(() => ({
    primary: localStorage.getItem("remix2048_progress_v2"),
    backup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(copies).toEqual({
    primary: "{damaged-primary",
    backup: "{damaged-backup"
  });
});

test("valid portable backup restores damaged canonical progress and survives reload", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("remix2048_stats_v1", JSON.stringify({
      games: 3, totalMoves: 14, bestScore: 2048, bestTile: 2048,
      totalScore: 4096, bestCombo: 2, totalMerges: 5
    }));
    localStorage.setItem("remix2048_history_v1", JSON.stringify([{
      at: "2026-12-02T10:00:00.000Z", mode: "Classic", size: 4, score: 2048,
      highestTile: 2048, moves: 14, bestCombo: 2, merges: 5, tasksCompleted: 0
    }]));
    localStorage.setItem("remix2048_achievements_v1", "[]");
    localStorage.removeItem("remix2048_progress_v2");
    localStorage.removeItem("remix2048_progress_v2_backup");
  });
  await page.reload();

  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  const exportDownload = page.waitForEvent("download");
  await page.locator("#saveExportBtn").click();
  const backupDownload = await exportDownload;
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();

  await page.evaluate(() => {
    localStorage.setItem("remix2048_progress_v2", "{damaged-primary");
    localStorage.setItem("remix2048_progress_v2_backup", "{damaged-backup");
  });
  await page.reload();
  await expect(page.locator("#progressSaveNotice")).toContainText("read-only");

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("summary").filter({ hasText: "Local save protection" }).click();
  await page.locator("#saveImportInput").setInputFiles(backupPath);

  await expect(page.locator("#progressSaveNotice")).toContainText("Verified local save");
  await expect(page.locator("#localStats .progress-stat").first()).toContainText("3");

  const restored = await page.evaluate(() => ({
    primary: JSON.parse(localStorage.getItem("remix2048_progress_v2")),
    backup: JSON.parse(localStorage.getItem("remix2048_progress_v2_backup"))
  }));
  expect(restored.primary).toEqual(restored.backup);
  expect(restored.primary.data.stats.games).toBe(3);
  expect(restored.primary.data.stats.bestScore).toBe(2048);
  expect(restored.primary.data.history).toHaveLength(1);

  await page.reload();
  await expect(page.locator("#progressSaveNotice")).toContainText("Verified local save");
  await expect(page.locator("#localStats .progress-stat").first()).toContainText("3");
  const afterReload = await page.evaluate(() => JSON.parse(localStorage.getItem("remix2048_progress_v2")));
  expect(afterReload).toEqual(restored.primary);
});

test("damaged canonical progress remains read-only and points to portable backup recovery", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("remix2048_progress_v2", "{damaged-primary");
    localStorage.setItem("remix2048_progress_v2_backup", "{damaged-backup");
    localStorage.setItem("remix2048_stats_v1", JSON.stringify({
      games: 3, totalMoves: 14, bestScore: 2048, bestTile: 2048,
      totalScore: 4096, bestCombo: 2, totalMerges: 5
    }));
    localStorage.setItem("remix2048_history_v1", "[]");
    localStorage.setItem("remix2048_achievements_v1", "[]");
  });

  await page.reload();
  const notice = page.locator("#progressSaveNotice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("read-only");
  await expect(notice).toContainText("Local save protection below");
  await expect(page.locator("#saveImportInput")).toHaveAttribute("accept", "application/json,.json");
  await expect(page.locator("#localStats .progress-stat").first()).toContainText("3");

  const canonicalCopies = await page.evaluate(() => ({
    primary: localStorage.getItem("remix2048_progress_v2"),
    backup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(canonicalCopies).toEqual({
    primary: "{damaged-primary",
    backup: "{damaged-backup"
  });

  await page.locator("#saveImportInput").setInputFiles({
    name: "invalid-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}")
  });
  await expect(page.locator("#saveImportStatus")).toContainText(
    "This file is invalid, corrupted, or uses an unsupported backup version."
  );

  const copiesAfterRejectedImport = await page.evaluate(() => ({
    primary: localStorage.getItem("remix2048_progress_v2"),
    backup: localStorage.getItem("remix2048_progress_v2_backup")
  }));
  expect(copiesAfterRejectedImport).toEqual(canonicalCopies);
});


test("Candy World 2048 merge renders the ultimate crown prism on desktop and mobile", async ({ page }) => {
  const nearVictory = [
    [1024, 1024, 0, 0],
    [2, 4, 8, 16],
    [4, 8, 16, 32],
    [8, 16, 32, 64]
  ];
  await restoreDeterministicRound(page, nearVictory);
  await page.locator("#pauseBtn").click();
  await page.keyboard.press("ArrowLeft");

  const ultimate = page.locator('#board .cell[data-value="2048"]');
  await expect(ultimate).toHaveCount(1);
  await expect.poll(() => ultimate.evaluate((node) => getComputedStyle(node).clipPath)).not.toBe("none");
  await expect.poll(() => ultimate.evaluate((node) => getComputedStyle(node).animationName)).toBe("candy-ultimate-crown");
  await expect(page.locator(".board-stage")).toHaveClass(/candy-ultimate-burst/);
  await test.info().attach("candy-world-2048-ultimate-desktop", {
    body: await page.locator(".board-stage").screenshot({ animations: "disabled" }),
    contentType: "image/png"
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(ultimate).toBeVisible();
  const tileBox = await ultimate.boundingBox();
  const boardBox = await page.locator("#board").boundingBox();
  expect(tileBox).not.toBeNull();
  expect(boardBox).not.toBeNull();
  expect(tileBox.x).toBeGreaterThanOrEqual(boardBox.x);
  expect(tileBox.x + tileBox.width).toBeLessThanOrEqual(boardBox.x + boardBox.width + 1);
  await test.info().attach("candy-world-2048-ultimate-mobile", {
    body: await page.locator(".board-stage").screenshot({ animations: "disabled" }),
    contentType: "image/png"
  });
});


test("mobile game action and power-tool controls stay inside a 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();

  const dimensions = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const row = document.querySelector(".action-row");
    const groups = Array.from(document.querySelectorAll(".action-group"));
    const powerTools = document.querySelector(".action-group.power-tools");
    const buttons = Array.from(powerTools.querySelectorAll(".action-button"));
    const rect = (element) => {
      const box = element.getBoundingClientRect();
      return { left: box.left, right: box.right, width: box.width };
    };
    return {
      viewport,
      page: document.documentElement.scrollWidth,
      row: rect(row),
      groups: groups.map(rect),
      powerTools: rect(powerTools),
      buttons: buttons.map(rect)
    };
  });

  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.row.right).toBeLessThanOrEqual(dimensions.viewport + 0.5);
  expect(dimensions.powerTools.right).toBeLessThanOrEqual(dimensions.viewport + 0.5);
  expect(dimensions.powerTools.width).toBeLessThanOrEqual(dimensions.row.width + 0.5);
  for (const button of dimensions.buttons) {
    expect(button.right).toBeLessThanOrEqual(dimensions.viewport + 0.5);
    expect(button.width).toBeLessThanOrEqual(dimensions.powerTools.width + 0.5);
  }
});
