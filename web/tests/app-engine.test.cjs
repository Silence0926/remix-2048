"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "app.js");
const source = fs.readFileSync(appPath, "utf8");
const sandbox = {
  window: { addEventListener() {} },
  document: {},
  navigator: {},
  Date,
  URLSearchParams,
  localStorage: {
    values: new Map(),
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null; },
    setItem(key, value) { this.values.set(key, String(value)); }
  },
  console
};
vm.runInNewContext(source + "\nglobalThis.__Remix2048Web = Remix2048Web;\nglobalThis.__RNG = RNG;\nglobalThis.__bindServiceWorkerRefresh = bindServiceWorkerRefresh;\nglobalThis.__prefersReducedMotion = prefersReducedMotion;\nglobalThis.__getWebLocksManager = getWebLocksManager;\nglobalThis.__SessionLockCoordinator = SessionLockCoordinator;", sandbox);

const Game = sandbox.__Remix2048Web;
const RNGClass = sandbox.__RNG;
const SessionLockCoordinator = sandbox.__SessionLockCoordinator;

function makeGame(grid, frozenCells = {}) {
  const game = Object.create(Game.prototype);
  game.size = grid.length;
  game.grid = grid.map((row) => row.slice());
  game.frozenCells = { ...frozenCells };
  return game;
}

test("a pair merges once and awards the merged tile value", () => {
  const game = makeGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = game.buildMove("left");
  assert.deepEqual(Array.from(result.newGrid[0]), [4, 0, 0, 0]);
  assert.equal(result.moveBaseScore, 4);
  assert.equal(result.mergedInMove, 1);
  assert.equal(result.moved, true);
});

test("four equal tiles form two pairs, not a cascading 8 tile", () => {
  const game = makeGame([[2, 2, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = game.buildMove("left");
  assert.deepEqual(Array.from(result.newGrid[0]), [4, 4, 0, 0]);
  assert.equal(result.moveBaseScore, 8);
  assert.equal(result.mergedInMove, 2);
});

test("a newly merged tile cannot merge again in the same move", () => {
  const game = makeGame([[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = game.buildMove("left");
  assert.deepEqual(Array.from(result.newGrid[0]), [4, 4, 0, 0]);
  assert.equal(result.moveBaseScore, 4);
  assert.equal(result.mergedInMove, 1);
});

test("right movement compresses and merges toward the right edge", () => {
  const game = makeGame([[2, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = game.buildMove("right");
  assert.deepEqual(Array.from(result.newGrid[0]), [0, 0, 0, 4]);
});

test("up and down movement operate on columns", () => {
  const grid = [[2, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0]];
  const up = makeGame(grid).buildMove("up");
  const down = makeGame(grid).buildMove("down");
  assert.deepEqual(up.newGrid.map((row) => row[0]), [4, 0, 0, 0]);
  assert.deepEqual(down.newGrid.map((row) => row[0]), [0, 0, 0, 4]);
});

test("a frozen tile splits a row into independent movement segments", () => {
  const game = makeGame(
    [[2, 8, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    { "0,1": 2 }
  );
  const left = game.buildMove("left");
  const right = game.buildMove("right");
  assert.deepEqual(Array.from(left.newGrid[0]), [2, 8, 4, 0]);
  assert.deepEqual(Array.from(right.newGrid[0]), [2, 8, 0, 4]);
});

test("a direction that cannot change the board is a no-op", () => {
  const game = makeGame([[2, 4, 8, 16], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = game.buildMove("left");
  assert.equal(result.moved, false);
  assert.deepEqual(result.newGrid.map((row) => Array.from(row)), game.grid);
});

test("game over is false while a movable empty cell exists", () => {
  const game = makeGame([[2, 4, 8, 16], [4, 8, 16, 2], [8, 16, 2, 4], [16, 2, 4, 0]]);
  assert.equal(game.checkGameOver(), false);
});

test("game over is true on a full checkerboard with no equal neighbors", () => {
  const game = makeGame([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]);
  assert.equal(game.checkGameOver(), true);
});

test("the seeded random generator produces repeatable sequences", () => {
  const a = new RNGClass(123456);
  const b = new RNGClass(123456);
  assert.deepEqual(
    Array.from({ length: 8 }, () => a.nextInt()),
    Array.from({ length: 8 }, () => b.nextInt())
  );
});

test("the random generator can restore its exact state", () => {
  const rng = new RNGClass(98765);
  rng.nextInt();
  const saved = rng.getState();
  const expected = rng.nextInt();
  rng.setState(saved);
  assert.equal(rng.nextInt(), expected);
});


test("Web Locks capability detection handles missing, valid and throwing navigator access", () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(sandbox, "navigator");
  assert.equal(sandbox.__getWebLocksManager(), null);
  sandbox.navigator = { locks: { request() {} } };
  assert.equal(sandbox.__getWebLocksManager(), sandbox.navigator.locks);
  Object.defineProperty(sandbox, "navigator", {
    configurable: true,
    get() { throw new Error("restricted browser capability"); }
  });
  assert.equal(sandbox.__getWebLocksManager(), null);
  Object.defineProperty(sandbox, "navigator", originalDescriptor);
});

test("storage helpers preserve values and safely handle blocked storage", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.storageGet("missing", "fallback"), "fallback");
  assert.equal(game.storageSet("theme", "ocean"), true);
  assert.equal(game.storageGet("theme"), "ocean");

  sandbox.localStorage = {
    getItem() { throw new Error("storage blocked"); },
    setItem() { throw new Error("storage blocked"); }
  };
  assert.equal(game.storageGet("blocked", "safe fallback"), "safe fallback");
  assert.equal(game.storageSet("blocked", "value"), false);
});

function makeStatefulGame(grid) {
  const game = makeGame(grid);
  game.score = 40;
  game.comboStreak = 2;
  game.gameOver = false;
  game.maxTile = 8;
  game.maxComboStreak = 2;
  game.totalMerges = 3;
  game.stepsTaken = 5;
  game.bestMoveScore = 12;
  game.bestMoveTurn = 4;
  game.modeName = "Timed";
  game.remainingTime = 73;
  game.tasks = [{ type: "reach_score", target_score: 100, reward: 50, done: false, failed: false }];
  game.tasksCompleted = 0;
  game.hammerUses = 1;
  game.freezeUses = 2;
  game.selectedTool = "freeze";
  game.frozenCells = { "1,1": 2 };
  game.dailySeed = "20261129";
  game.rng = new RNGClass(4567);
  game.milestonesReached = new Set([8]);
  game.refs = { mode: { value: "Timed" } };
  return game;
}

test("a state snapshot restores gameplay, task, tool, freeze and RNG state", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const snapshot = game.snapshotState();
  const expectedRng = snapshot.rngState;

  game.grid[0][0] = 128;
  game.score = 999;
  game.comboStreak = 0;
  game.tasks[0].done = true;
  game.hammerUses = 0;
  game.freezeUses = 0;
  game.frozenCells = {};
  game.rng.nextInt();
  game.milestonesReached.clear();

  game.restoreState(snapshot);
  assert.deepEqual(game.grid.map((row) => Array.from(row)), snapshot.grid);
  assert.equal(game.score, 40);
  assert.equal(game.comboStreak, 2);
  assert.equal(game.tasks[0].done, false);
  assert.equal(game.hammerUses, 1);
  assert.equal(game.freezeUses, 2);
  assert.deepEqual({ ...game.frozenCells }, { "1,1": 2 });
  assert.equal(game.rng.getState(), expectedRng);
  assert.deepEqual(Array.from(game.milestonesReached), [8]);
  assert.equal(game.refs.mode.value, "Timed");
});

test("undo restores the previous board and clears the one-step undo slot", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const before = game.snapshotState();
  game.grid[0][0] = 4;
  game.score = 44;
  game.lastState = before;
  game.isPaused = false;
  game.isAnimating = false;
  game.stopTimer = () => {};
  game.startTimer = () => { game.timerRestarted = true; };
  game.renderAll = () => {};

  game.undoMove();
  assert.deepEqual(game.grid.map((row) => Array.from(row)), before.grid);
  assert.equal(game.score, before.score);
  assert.equal(game.lastState, null);
  assert.equal(game.timerRestarted, true);
});

test("undo is blocked while paused or while an animation is active", () => {
  for (const state of [{ isPaused: true, isAnimating: false }, { isPaused: false, isAnimating: true }]) {
    const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    game.lastState = game.snapshotState();
    game.isPaused = state.isPaused;
    game.isAnimating = state.isAnimating;
    game.renderAll = () => { throw new Error("render should not run"); };
    game.undoMove();
    assert.ok(game.lastState);
  }
});

test("frozen-cell duration decreases only when the game processes a successful move", () => {
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.frozenCells = { "0,1": 3, "1,1": 1 };
  game.tickFrozenCells();
  assert.deepEqual({ ...game.frozenCells }, { "0,1": 2 });
});

test("a completed task awards its reward exactly once", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.tasks = [{ type: "double_merge_total", target: 1, progress: 0, reward: 200, done: false, failed: false }];
  game.score = 10;
  game.tasksCompleted = 0;
  game.toast = () => {};
  game.evaluateTasks(4, 2);
  game.evaluateTasks(4, 2);
  assert.equal(game.tasks[0].progress, 1);
  assert.equal(game.tasks[0].done, true);
  assert.equal(game.tasksCompleted, 1);
  assert.equal(game.score, 210);
});

test("a no-op move does not consume a step, expire freezes or spawn a tile", () => {
  const game = makeStatefulGame([[2, 4, 8, 16], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.stepsTaken = 7;
  game.lastState = null;
  game.snapshotState = () => ({ marker: true });
  game.applyMoveResults(
    { moved: false, newGrid: game.grid, mergedInMove: 0, mergeHappened: false, moveBaseScore: 0 },
    game.snapshotState()
  );
  assert.equal(game.stepsTaken, 7);
  assert.equal(game.lastState, null);
});

test("timed mode decrements once per tick and ends at zero", () => {
  let tick;
  let cleared = null;
  sandbox.setInterval = (callback, delay) => {
    assert.equal(delay, 1000);
    tick = callback;
    return 77;
  };
  sandbox.clearInterval = (id) => { cleared = id; };

  const game = Object.create(Game.prototype);
  game.timerId = null;
  game.gameOver = false;
  game.modeName = "Timed";
  game.isPaused = false;
  game.remainingTime = 1;
  game.renderModeStatus = () => {};
  game.endGame = (reason) => {
    game.endReason = reason;
    game.gameOver = true;
    game.stopTimer();
  };

  game.startTimer();
  assert.equal(game.timerId, 77);
  const originalNow = Date.now;
  const startedAt = originalNow();
  Date.now = () => startedAt + 1000;
  try { tick(); } finally { Date.now = originalNow; }
  assert.equal(game.remainingTime, 0);
  assert.equal(game.endReason, "Time is up");
  assert.equal(game.timerId, null);
  assert.equal(cleared, 77);
});

test("a timer tick while paused stops the timer without changing remaining time", () => {
  let tick;
  let cleared = null;
  sandbox.setInterval = (callback) => { tick = callback; return 88; };
  sandbox.clearInterval = (id) => { cleared = id; };

  const game = Object.create(Game.prototype);
  game.timerId = null;
  game.gameOver = false;
  game.modeName = "Timed";
  game.isPaused = true;
  game.remainingTime = 42;
  game.renderModeStatus = () => { throw new Error("paused timer should not render"); };

  game.startTimer();
  tick();
  assert.equal(game.remainingTime, 42);
  assert.equal(game.timerId, null);
  assert.equal(cleared, 88);
});

test("Phase 56: hiding the document reconciles and saves Timed mode, then stops background polling", () => {
  const calls = [];
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    modeName: "Timed",
    gameOver: false,
    isPaused: false,
    sessionOwnership: "owner",
    timerId: 123,
    syncTimedClock() { calls.push("sync"); },
    saveActiveSession() { calls.push("save"); },
    stopTimer() { calls.push("stop"); this.timerId = null; },
    startTimer() { calls.push("start"); this.timerId = 456; }
  });
  sandbox.document.visibilityState = "hidden";
  assert.equal(game.handleVisibilityChange(), true);
  assert.deepEqual(calls, ["sync", "save", "stop"]);
  assert.equal(game.timerId, null);
});

test("Phase 56: showing the document reconciles the absolute deadline and restarts one timer", () => {
  const calls = [];
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    modeName: "Timed",
    gameOver: false,
    isPaused: false,
    sessionOwnership: "owner",
    timerId: null,
    syncTimedClock() { calls.push("sync"); },
    saveActiveSession() { calls.push("save"); },
    stopTimer() { calls.push("stop"); this.timerId = null; },
    startTimer() { calls.push("start"); this.timerId = 456; }
  });
  sandbox.document.visibilityState = "visible";
  assert.equal(game.handleVisibilityChange(), true);
  assert.deepEqual(calls, ["sync", "save", "start"]);
  assert.equal(game.timerId, 456);
});

test("stopping a running timer clears its interval exactly once", () => {
  let cleared = [];
  sandbox.clearInterval = (id) => { cleared.push(id); };
  const game = Object.create(Game.prototype);
  game.timerId = 99;
  game.stopTimer();
  game.stopTimer();
  assert.deepEqual(cleared, [99]);
  assert.equal(game.timerId, null);
});


test("a remaining Hammer charge prevents game over when a breakable tile can recover the board", () => {
  const game = makeGame([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]);
  game.hammerUses = 1;
  assert.equal(game.checkGameOver(), false);

  game.hammerUses = 0;
  assert.equal(game.checkGameOver(), true);
});

test("Hammer does not prevent game over when every occupied tile is frozen", () => {
  const game = makeGame([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]);
  game.hammerUses = 2;
  game.frozenCells = Object.fromEntries(
    Array.from({ length: 4 }, (_, r) =>
      Array.from({ length: 4 }, (_, c) => [`${r},${c}`, 2])
    ).flat()
  );
  assert.equal(game.checkGameOver(), true);
});


test("Daily mode restart reproduces the same board, tasks and RNG state for the same date", () => {
  const game = Object.create(Game.prototype);
  game.modeName = "Daily";
  game.size = 4;
  game.makeDailySeed = () => 20261129;

  const createDailyRound = () => {
    game.resetRng();
    game.grid = Array.from({ length: 4 }, () => Array(4).fill(0));
    game.frozenCells = {};
    game.generateTasks();
    game.spawnNewTile();
    game.spawnNewTile();
    return {
      seed: game.dailySeed,
      grid: game.grid.map((row) => row.slice()),
      tasks: JSON.parse(JSON.stringify(game.tasks)),
      rngState: game.rng.getState()
    };
  };

  assert.deepEqual(createDailyRound(), createDailyRound());
});

test("ending a round more than once records progression only once", () => {
  const calls = { progress: 0, leaderboard: 0, refresh: 0, render: 0 };
  const classList = { add() {}, remove() {} };
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    gameOver: false,
    isPaused: false,
    timerId: null,
    score: 120,
    bestScore: 100,
    maxTile: 32,
    maxComboStreak: 2,
    stepsTaken: 9,
    tasksCompleted: 1,
    tasks: [{}, {}],
    refs: {
      pauseMask: { classList },
      finalReason: { textContent: "" },
      finalScore: { textContent: "" },
      finalTile: { textContent: "" },
      finalCombo: { textContent: "" },
      finalSteps: { textContent: "" },
      finalTasks: { textContent: "" },
      gameOverModal: { classList },
      playAgainBtn: { focus() {} }
    }
  });
  game.playSound = () => {};
  game.toast = () => {};
  game.createRoundCompletionRecord = () => ({ id: "endgame-idempotency", at: "2026-11-29T10:00:00.000Z", score: 120, mode: "Classic", size: 4, moves: 9, highestTile: 32, bestCombo: 2, merges: 1, tasksCompleted: 1 });
  game.stopTimer = () => {};
  game.storageSet = () => true;
  game.recordLocalProgress = () => { calls.progress += 1; return true; };
  game.recordLeaderboardResult = () => { calls.leaderboard += 1; };
  game.refreshOnlineLeaderboards = () => { calls.refresh += 1; };
  game.renderAll = () => { calls.render += 1; };

  game.endGame("No more valid moves");
  game.endGame("Duplicate end event");

  assert.deepEqual(calls, { progress: 1, leaderboard: 1, refresh: 1, render: 1 });
  assert.equal(game.refs.finalReason.textContent, "No more valid moves");
});


test("restarting from pause clears the pause overlay and resumes the new round", () => {
  let pauseOverlayHidden = false;
  let spawned = 0;
  const game = Object.create(Game.prototype);
  game.modeName = "Classic";
  game.timeLimit = 120;
  game.refs = {
    gridSize: { value: "4" },
    pauseMask: { classList: { add(name) { if (name === "hidden") pauseOverlayHidden = true; } } },
    gameOverModal: { classList: { add() {} } }
  };
  game.milestonesReached = new Set([8]);
  game.isPaused = true;
  game.stopTimer = () => {};
  game.resetRng = () => {};
  game.generateTasks = () => {};
  game.spawnNewTile = () => { spawned += 1; };
  game.createBoard = () => {};
  game.renderAll = () => {};
  game.refreshOnlineLeaderboards = () => {};

  game.restartGame();

  assert.equal(game.isPaused, false);
  assert.equal(pauseOverlayHidden, true);
  assert.equal(spawned, 2);
  assert.equal(game.lastState, null);
});


test("Hammer use can be undone with its tile and charge restored", () => {
  let finishAnimation;
  sandbox.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 260);
    finishAnimation = callback;
    return 1;
  };
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.modeName = "Classic";
  game.refs.mode.value = "Classic";
  game.hammerUses = 1;
  game.selectedTool = "hammer";
  game.getCellNode = () => ({ classList: { add() {}, remove() {} } });
  game.renderAll = () => {};
  game.renderTools = () => {};
  game.playSound = () => {};

  game.useHammer(0, 0);
  assert.equal(game.grid[0][0], 0);
  assert.equal(game.hammerUses, 0);
  assert.equal(game.isAnimating, true);

  finishAnimation();
  game.undoMove();

  assert.equal(game.grid[0][0], 2);
  assert.equal(game.hammerUses, 1);
  assert.equal(game.isAnimating, false);
  assert.equal(game.lastState, null);
});

test("Freeze use can be undone with its duration and charge restored", () => {
  let finishAnimation;
  sandbox.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 420);
    finishAnimation = callback;
    return 1;
  };
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.modeName = "Classic";
  game.refs.mode.value = "Classic";
  game.freezeUses = 1;
  game.selectedTool = "freeze";
  game.getCellNode = () => ({ classList: { add() {}, remove() {} } });
  game.renderAll = () => {};
  game.playSound = () => {};

  game.useFreeze(0, 0);
  assert.equal(game.isFrozen(0, 0), true);
  assert.equal(game.frozenCells["0,0"], 3);
  assert.equal(game.freezeUses, 0);

  game.undoMove();
  finishAnimation();

  assert.equal(game.isFrozen(0, 0), false);
  assert.equal(game.frozenCells["1,1"], 2);
  assert.equal(game.freezeUses, 1);
  assert.equal(game.lastState, null);
});


test("Timed-mode undo restores the board without refunding elapsed time", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const previous = game.snapshotState();
  game.lastState = previous;
  game.score = 44;
  game.remainingTime = 51;
  game.stopTimer = () => { game.timerStopped = true; };
  game.startTimer = () => { game.timerRestarted = true; };
  game.renderAll = () => {};

  game.undoMove();

  assert.equal(game.score, previous.score);
  assert.equal(game.remainingTime, 51);
  assert.equal(game.timerStopped, true);
  assert.equal(game.timerRestarted, true);
  assert.equal(game.lastState, null);
});

test("undo cannot restore a round after game over", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const previous = game.snapshotState();
  game.lastState = previous;
  game.gameOver = true;
  game.renderAll = () => { throw new Error("game-over undo must not render"); };

  game.undoMove();

  assert.equal(game.lastState, previous);
  assert.equal(game.gameOver, true);
});


test("a stale move-animation callback cannot unlock a restarted round", () => {
  let finishAnimation;
  sandbox.window.matchMedia = () => ({ matches: false });
  sandbox.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 260);
    finishAnimation = callback;
    return 1;
  };
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.animationGeneration = 4;
  const classes = new Set();
  const node = { classList: { add: (...names) => names.forEach((name) => classes.add(name)), remove: (...names) => names.forEach((name) => classes.delete(name)) }, get offsetWidth() { return 1; } };
  game.getCellNode = () => node;
  game.renderTools = () => {};
  game.renderBoard = () => { game.renderedStaleBoard = true; };
  game.refs.combo = { parentElement: { classList: { remove() {}, add() {} }, get offsetWidth() { return 1; } } };

  game.animateMoveFeedback([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], [0, 0]);
  assert.equal(game.isAnimating, true);
  game.animationGeneration += 1;
  game.isAnimating = true;

  finishAnimation();

  assert.equal(game.isAnimating, true);
  assert.equal(game.renderedStaleBoard, undefined);
});

test("a stale Hammer callback cannot unlock a restarted round", () => {
  let finishAnimation;
  sandbox.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 260);
    finishAnimation = callback;
    return 1;
  };
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.animationGeneration = 7;
  game.hammerUses = 1;
  game.selectedTool = "hammer";
  game.getCellNode = () => ({ classList: { add() {}, remove() {} } });
  game.renderAll = () => {};
  game.renderTools = () => { game.renderToolsCalled = true; };
  game.playSound = () => {};

  game.useHammer(0, 0);
  assert.equal(game.isAnimating, true);
  game.animationGeneration += 1;
  game.isAnimating = true;

  finishAnimation();

  assert.equal(game.isAnimating, true);
  assert.equal(game.renderToolsCalled, undefined);
});

test("a terminal move does not start an animation after render detects game over", () => {
  const game = Object.create(Game.prototype);
  game.grid = [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  game.size = 4;
  game.score = 0;
  game.stepsTaken = 0;
  game.totalMerges = 0;
  game.comboStreak = 0;
  game.maxComboStreak = 0;
  game.bestMoveScore = 0;
  game.bestMoveTurn = 0;
  game.modeName = "Classic";
  game.gameOver = false;
  game.getComboMultiplier = () => 1;
  game.playSound = () => {};
  game.evaluateTasks = () => {};
  game.tickFrozenCells = () => {};
  game.spawnNewTile = () => [0, 1];
  game.renderAll = () => { game.gameOver = true; };
  game.animateMoveFeedback = () => { game.animationStartedAfterGameOver = true; };

  game.applyMoveResults({
    moved: true,
    newGrid: [[0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    mergedInMove: 0,
    mergeHappened: false,
    moveBaseScore: 0
  }, {
    grid: [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
  });

  assert.equal(game.animationStartedAfterGameOver, undefined);
});

test("a queued timer callback from the previous round cannot decrement the restarted round", () => {
  const intervals = [];
  const cleared = [];
  sandbox.setInterval = (callback, delay) => {
    intervals.push({ callback, delay, id: intervals.length + 1 });
    return intervals.length;
  };
  sandbox.clearInterval = (id) => { cleared.push(id); };

  const game = Object.create(Game.prototype);
  Object.assign(game, {
    timerGeneration: 0,
    timerId: null,
    gameOver: false,
    modeName: "Timed",
    isPaused: false,
    remainingTime: 20,
    renderModeStatus() {}
  });

  game.startTimer();
  const oldCallback = intervals[0].callback;
  game.stopTimer();
  game.remainingTime = 20;
  game.startTimer();
  const newCallback = intervals[1].callback;

  oldCallback();
  assert.equal(game.remainingTime, 20);
  assert.equal(game.timerId, 2);

  const originalNow = Date.now;
  const startedAt = originalNow();
  Date.now = () => startedAt + 1000;
  try { newCallback(); } finally { Date.now = originalNow; }
  assert.equal(game.remainingTime, 19);
  assert.deepEqual(cleared, [1]);
});

test("a queued timer callback after game over cannot mutate the finished round", () => {
  let callback;
  sandbox.setInterval = (fn) => { callback = fn; return 77; };
  sandbox.clearInterval = () => {};

  const game = Object.create(Game.prototype);
  Object.assign(game, {
    timerGeneration: 0,
    timerId: null,
    gameOver: false,
    modeName: "Timed",
    isPaused: false,
    remainingTime: 1,
    renderModeStatus() {},
    endGame() { this.gameOver = true; this.stopTimer(); }
  });

  game.startTimer();
  const originalNow = Date.now;
  const startedAt = originalNow();
  Date.now = () => startedAt + 1000;
  try { callback(); } finally { Date.now = originalNow; }
  assert.equal(game.remainingTime, 0);
  assert.equal(game.gameOver, true);

  const finishedTime = game.remainingTime;
  callback();
  assert.equal(game.remainingTime, finishedTime);
});

function makeEventBindingGame() {
  const handlers = {};
  const makeElement = (name) => ({
    addEventListener(type, callback, options) {
      (handlers[name + ":" + type] ||= []).push({ callback, options });
    }
  });
  const names = ["gridSize", "mode", "restartBtn", "playAgainBtn", "undoBtn", "pauseBtn", "muteBtn", "hammerBtn", "freezeBtn", "themeBtn", "installBtn", "playerName", "board"];
  const game = Object.create(Game.prototype);
  game.refs = Object.fromEntries(names.map((name) => [name, makeElement(name)]));
  game.gameOver = false;
  game.touchStart = null;
  game.move = (direction) => { game.moves = (game.moves || []).concat(direction); };
  game.activateHammer = () => {};
  game.activateFreeze = () => {};
  game.undoMove = () => {};
  game.restartGame = () => {};
  game.togglePause = () => {};
  game.toggleMute = () => {};
  game.rotateTheme = () => {};
  game.installApp = () => {};
  game.updatePlayerName = () => {};
  sandbox.window.addEventListener = (type, callback) => {
    (handlers["window:" + type] ||= []).push({ callback });
  };
  game.bindEvents();
  return { game, handlers };
}

test("touchcancel clears the pending swipe origin", () => {
  const { game, handlers } = makeEventBindingGame();
  handlers["board:touchstart"][0].callback({
    touches: [{}],
    changedTouches: [{ clientX: 10, clientY: 20 }]
  });
  assert.equal(game.touchStart.x, 10);
  assert.equal(game.touchStart.y, 20);

  handlers["board:touchcancel"][0].callback({});
  assert.equal(game.touchStart, null);
});

test("a multi-touch end clears the pending origin and cannot create a later phantom swipe", () => {
  const { game, handlers } = makeEventBindingGame();
  handlers["board:touchstart"][0].callback({
    touches: [{}],
    changedTouches: [{ clientX: 10, clientY: 20 }]
  });
  handlers["board:touchend"][0].callback({
    changedTouches: [{ clientX: 40, clientY: 20 }, { clientX: 40, clientY: 30 }],
    cancelable: true,
    preventDefault() {}
  });
  assert.equal(game.touchStart, null);

  handlers["board:touchend"][0].callback({
    changedTouches: [{ clientX: 80, clientY: 20 }],
    cancelable: true,
    preventDefault() {}
  });
  assert.deepEqual(game.moves || [], []);
});

test("a recognized swipe cancels native click while a normal tap remains eligible", () => {
  const { game, handlers } = makeEventBindingGame();
  let prevented = false;
  handlers["board:touchstart"][0].callback({
    touches: [{}],
    changedTouches: [{ clientX: 10, clientY: 10 }]
  });
  handlers["board:touchend"][0].callback({
    changedTouches: [{ clientX: 70, clientY: 12 }],
    cancelable: true,
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.deepEqual(game.moves, ["right"]);

  const clickHandler = handlers["board:click"][0];
  let clickPrevented = false;
  let propagationStopped = false;
  clickHandler.callback({
    detail: 1,
    preventDefault() { clickPrevented = true; },
    stopPropagation() { propagationStopped = true; }
  });
  assert.equal(clickPrevented, true);
  assert.equal(propagationStopped, true);

  game.suppressBoardClickUntil = 0;
  clickPrevented = false;
  propagationStopped = false;
  clickHandler.callback({
    detail: 1,
    preventDefault() { clickPrevented = true; },
    stopPropagation() { propagationStopped = true; }
  });
  assert.equal(clickPrevented, false);
  assert.equal(propagationStopped, false);
});


test("tool, undo and pause controls are disabled while an animation is active", () => {
  const game = Object.create(Game.prototype);
  const makeButton = () => ({ disabled: false, textContent: "", classList: { toggle() {} }, setAttribute() {} });
  game.refs = { hammerBtn: makeButton(), freezeBtn: makeButton(), pauseBtn: makeButton(), muteBtn: makeButton(), undoBtn: makeButton(), toolStatus: { textContent: "" } };
  Object.assign(game, { hammerUses: 1, freezeUses: 1, isPaused: false, isMuted: false, isAnimating: true, gameOver: false, selectedTool: null, frozenCells: {}, lastState: {} });

  game.renderTools();
  for (const name of ["hammerBtn", "freezeBtn", "undoBtn", "pauseBtn"]) {
    assert.equal(game.refs[name].disabled, true, name + " should be disabled during animation");
  }

  game.isAnimating = false;
  game.renderTools();
  for (const name of ["hammerBtn", "freezeBtn", "undoBtn", "pauseBtn"]) {
    assert.equal(game.refs[name].disabled, false, name + " should be re-enabled after animation");
  }
});

test("move animation refreshes control availability at start and completion", () => {
  let finishAnimation;
  sandbox.window.matchMedia = () => ({ matches: false });
  sandbox.window.setTimeout = (callback, delay) => { assert.equal(delay, 260); finishAnimation = callback; return 1; };
  const game = makeStatefulGame([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const node = { classList: { add() {}, remove() {} }, get offsetWidth() { return 1; } };
  game.getCellNode = () => node;
  game.refs.combo = { parentElement: { classList: { remove() {}, add() {} }, get offsetWidth() { return 1; } } };
  game.renderBoard = () => {};
  game.controlRefreshes = 0;
  game.renderTools = () => { game.controlRefreshes += 1; };

  game.animateMoveFeedback(
    [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    [0, 0]
  );

  assert.equal(game.isAnimating, true);
  assert.equal(game.controlRefreshes, 1);
  finishAnimation();
  assert.equal(game.isAnimating, false);
  assert.equal(game.controlRefreshes, 2);
});


test("an old Freeze timeout cannot clear a newer Freeze effect on the same cell after Undo", () => {
  const callbacks = [];
  sandbox.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 420);
    callbacks.push(callback);
    return callbacks.length;
  };
  const classes = new Set();
  const target = {
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); }
    }
  };
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.modeName = "Classic";
  game.refs.mode.value = "Classic";
  game.freezeUses = 1;
  game.selectedTool = "freeze";
  game.getCellNode = () => target;
  game.renderAll = () => {};
  game.playSound = () => {};

  game.useFreeze(0, 0);
  assert.equal(classes.has("tile-freeze"), true);
  game.undoMove();
  game.useFreeze(0, 0);
  assert.equal(callbacks.length, 2);

  callbacks[0]();
  assert.equal(classes.has("tile-freeze"), true, "the stale callback must not clear the newer effect");
  callbacks[1]();
  assert.equal(classes.has("tile-freeze"), false, "the current callback clears its own effect");
});


test("Hammer cannot mutate the round while paused, animating or after game over", () => {
  for (const state of [{ isPaused: true }, { isAnimating: true }, { gameOver: true }]) {
    const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    Object.assign(game, { isPaused: false, isAnimating: false, gameOver: false }, state);
    game.hammerUses = 1;
    game.selectedTool = "hammer";
    game.lastState = null;
    game.getCellNode = () => { throw new Error("blocked Hammer must not access a tile"); };
    game.renderAll = () => { throw new Error("blocked Hammer must not render"); };

    game.useHammer(0, 0);

    assert.equal(game.grid[0][0], 2);
    assert.equal(game.hammerUses, 1);
    assert.equal(game.lastState, null);
  }
});

test("Freeze cannot mutate the round while paused, animating or after game over", () => {
  for (const state of [{ isPaused: true }, { isAnimating: true }, { gameOver: true }]) {
    const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    Object.assign(game, { isPaused: false, isAnimating: false, gameOver: false }, state);
    game.freezeUses = 1;
    game.selectedTool = "freeze";
    game.lastState = null;
    game.renderAll = () => { throw new Error("blocked Freeze must not render"); };

    game.useFreeze(0, 0);

    assert.equal(game.isFrozen(0, 0), false);
    assert.equal(game.freezeUses, 1);
    assert.equal(game.lastState, null);
  }
});


test("Undo rolls back a completed task reward and replay awards it exactly once", () => {
  const game = makeStatefulGame([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.modeName = "Classic";
  game.refs.mode.value = "Classic";
  game.score = 40;
  game.tasks = [{ type: "reach_score", target_score: 44, reward: 50, done: false, failed: false }];
  game.tasksCompleted = 0;
  game.playSound = () => {};
  game.toast = () => {};
  game.spawnNewTile = () => null;
  game.renderAll = () => {};
  game.animateMoveFeedback = () => {};

  const merge = {
    moved: true,
    newGrid: [[4, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    mergedInMove: 1,
    mergeHappened: true,
    moveBaseScore: 4
  };

  game.applyMoveResults(merge, game.snapshotState());
  assert.equal(game.score, 96, "base merge score plus one task reward");
  assert.equal(game.tasks[0].done, true);
  assert.equal(game.tasksCompleted, 1);

  game.undoMove();
  assert.equal(game.score, 40);
  assert.equal(game.tasks[0].done, false);
  assert.equal(game.tasksCompleted, 0);
  assert.equal(game.totalMerges, 3);
  assert.equal(game.stepsTaken, 5);
  assert.equal(game.lastState, null);

  game.applyMoveResults(merge, game.snapshotState());
  assert.equal(game.score, 96, "replaying the move grants the task reward once again");
  assert.equal(game.tasks[0].done, true);
  assert.equal(game.tasksCompleted, 1);
});


test("local statistics sanitize corrupt, negative, missing and non-finite values", () => {
  const game = Object.create(Game.prototype);
  sandbox.localStorage = { values: new Map([
    ["remix2048_stats_v1", JSON.stringify({ games: -4, totalMoves: "12", bestScore: "NaN", bestTile: "Infinity", totalScore: -1, bestCombo: "3.8", totalMerges: null })],
    ["remix2048_best", "240"]
  ]), getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }, setItem(key, value) { this.values.set(key, String(value)); }, removeItem(key) { this.values.delete(key); } };
  assert.deepEqual({ ...game.getLocalStats() }, { games: 0, totalMoves: 12, bestScore: 240, bestTile: 0, totalScore: 0, bestCombo: 3, totalMerges: 0 });
});

test("malformed local statistics fall back safely and legacy best score is retained", () => {
  const game = Object.create(Game.prototype);
  sandbox.localStorage = { values: new Map([["remix2048_stats_v1", "{broken"], ["remix2048_best", "512"]]), getItem(key) { return this.values.has(key) ? this.values.get(key) : null; } };
  assert.deepEqual({ ...game.getLocalStats() }, { games: 0, totalMoves: 0, bestScore: 512, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 });
  assert.equal(game.readNonNegativeInteger("Infinity", 7), 7);
});

test("local history rejects malformed rows and normalizes numeric fields", () => {
  const game = Object.create(Game.prototype);
  sandbox.localStorage = { values: new Map([["remix2048_history_v1", JSON.stringify([
    null, "bad", { at: "not-a-date", mode: "Daily", size: 4 },
    { at: "2026-11-29T00:00:00.000Z", mode: "Unknown", size: 4 },
    { at: "2026-11-29T00:00:00.000Z", mode: "Daily", size: 4, score: -9, moves: "5", highestTile: "NaN" }
  ])]]), getItem(key) { return this.values.has(key) ? this.values.get(key) : null; } };
  assert.deepEqual(JSON.parse(JSON.stringify(game.getLocalHistory())), [{
    at: "2026-11-29T00:00:00.000Z", score: 0, mode: "Daily", size: 4, moves: 5,
    highestTile: 0, bestCombo: 0, merges: 0, tasksCompleted: 0
  }]);
});

test("unlocked achievements discard unknown ids and duplicate entries", () => {
  const game = Object.create(Game.prototype);
  sandbox.localStorage = { values: new Map([["remix2048_achievements_v1", JSON.stringify(["first-round", "unknown", "first-round", 42, "daily-finish"])]]), getItem(key) { return this.values.has(key) ? this.values.get(key) : null; } };
  assert.deepEqual(Array.from(game.getUnlockedAchievements()), ["first-round", "daily-finish"]);
});

test("legacy best score parsing rejects invalid and negative values", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.readNonNegativeInteger("not-a-number", 0), 0);
  assert.equal(game.readNonNegativeInteger("-20", 0), 0);
  assert.equal(game.readNonNegativeInteger("1024", 0), 1024);
});

test("unified progression commit failure leaves legacy records unchanged", () => {
  const originalStats = JSON.stringify({ games: 2, totalMoves: 10, bestScore: 50, bestTile: 8, totalScore: 80, bestCombo: 1, totalMerges: 3 });
  const originalHistory = JSON.stringify([{ at: "2026-11-28T00:00:00.000Z", score: 40, mode: "Classic", size: 4, moves: 5 }]);
  const values = new Map([
    ["remix2048_stats_v1", originalStats],
    ["remix2048_history_v1", originalHistory],
    ["remix2048_achievements_v1", JSON.stringify(["first-round"])]
  ]);
  let writes = 0;
  const game = Object.create(Game.prototype);
  Object.assign(game, { score: 100, stepsTaken: 7, totalMerges: 2, maxComboStreak: 2, maxTile: 16, grid: [[16, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], tasksCompleted: 1, modeName: "Classic", size: 4, toast() {}, playSound() {} });
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    writes += 1;
    if (key === "remix2048_progress_v2") return false;
    values.set(key, String(value));
    return true;
  };
  const completion = { id: "failed-commit", at: "2026-11-29T10:00:00.000Z", score: 100, mode: "Classic", size: 4, moves: 7, highestTile: 16, bestCombo: 2, merges: 2, tasksCompleted: 1 };
  assert.equal(game.recordLocalProgress(completion), false);
  assert.equal(writes, 1);
  assert.equal(values.has("remix2048_progress_v2"), false);
  assert.equal(values.get("remix2048_stats_v1"), originalStats);
  assert.equal(values.get("remix2048_history_v1"), originalHistory);
});

test("successful progression writes sanitized stats, history and achievements consistently", () => {
  const values = new Map([["remix2048_best", "80"]]);
  const game = Object.create(Game.prototype);
  Object.assign(game, { score: 100, stepsTaken: 4, totalMerges: 2, maxComboStreak: 3, maxTile: 512, grid: [[512, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], tasksCompleted: 1, modeName: "Daily", size: 4, toast() {}, playSound() {} });
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  const completion = { id: "successful-round", at: "2026-11-29T10:00:00.000Z", score: 100, mode: "Daily", size: 4, moves: 4, highestTile: 512, bestCombo: 3, merges: 2, tasksCompleted: 1 };
  assert.equal(game.recordLocalProgress(completion), true);
  const stats = JSON.parse(values.get("remix2048_stats_v1"));
  const history = JSON.parse(values.get("remix2048_history_v1"));
  const achievements = JSON.parse(values.get("remix2048_achievements_v1"));
  assert.equal(stats.games, 1);
  assert.equal(stats.bestScore, 100);
  assert.equal(stats.bestTile, 512);
  assert.equal(stats.totalMerges, 2);
  assert.equal(history.length, 1);
  assert.equal(history[0].mode, "Daily");
  assert.ok(achievements.includes("first-round"));
  assert.ok(achievements.includes("tile-512"));
  assert.ok(achievements.includes("combo-3"));
  assert.ok(achievements.includes("daily-finish"));
});


function makeActiveSession(modeName = "Classic", savedAt = Date.now()) {
  return {
    version: 1,
    savedAt,
    size: 4,
    modeName,
    state: {
      grid: [[4, 0, 0, 0], [0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
      score: 4, comboStreak: 1, gameOver: false, maxTile: 4, maxComboStreak: 1,
      totalMerges: 1, stepsTaken: 2, bestMoveScore: 4, bestMoveTurn: 2,
      modeName, remainingTime: 90, tasks: [{ type: "reach_score", target_score: 900, reward: 150, done: false, failed: false }], tasksCompleted: 0,
      hammerUses: 2, freezeUses: 1, selectedTool: null, frozenCells: { "1,1": 2 },
      dailySeed: null, rngState: 12345, milestonesReached: [4]
    }
  };
}

function makeRecoveryGame(values = new Map()) {
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    refs: {
      gridSize: { value: "4" },
      mode: { value: "Classic" },
      pauseMask: { classList: { add() {}, remove() {} } },
      gameOverModal: { classList: { add() {} } }
    },
    rng: { setState(value) { this.state = value; } },
    animationGeneration: 0,
    stopTimer() {},
    createBoard() { this.boardCreated = true; },
    renderAll() { this.rendered = true; },
    refreshOnlineLeaderboards() { this.leaderboardsRefreshed = true; },
    toast(message) { this.lastToast = message; },
    storageGet(key) { return values.has(key) ? values.get(key) : null; },
    storageSet(key, value) { values.set(key, String(value)); return true; },
    storageRemove(key) { values.delete(key); return true; }
  });
  return game;
}

test("active-session schema accepts a valid saved round", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.validateActiveSession(makeActiveSession()), true);
});

test("active-session checksum detects valid-shape data corruption", () => {
  const game = Object.create(Game.prototype);
  const session = makeActiveSession();
  session.checksum = game.checksumProgressPayload(session);
  assert.equal(game.validateActiveSession(session), true);
  session.state.score += 1;
  assert.equal(game.validateActiveSession(session), false);
});

test("active-session recovery falls back to the intact backup when primary checksum fails", () => {
  const game = makeRecoveryGame();
  const backup = makeActiveSession();
  backup.checksum = game.checksumProgressPayload(backup);
  const primary = { ...backup, state: { ...backup.state, score: 999 } };
  game.storageGet = (key) => key === "remix2048_active_session_v1"
    ? JSON.stringify(primary)
    : key === "remix2048_active_session_backup_v1" ? JSON.stringify(backup) : null;
  const writes = new Map();
  game.storageSet = (key, value) => { writes.set(key, String(value)); return true; };
  assert.equal(game.restoreActiveSession(), true);
  assert.equal(game.score, 4);
  assert.equal(JSON.parse(writes.get("remix2048_active_session_v1")).checksum, backup.checksum);
});

test("legacy active-session snapshots without a checksum remain readable", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.validateActiveSession(makeActiveSession()), true);
});

test("active-session recovery rejects corrupt schemas and clears the invalid save", () => {
  const values = new Map([["remix2048_active_session_v1", JSON.stringify({ ...makeActiveSession(), state: { grid: [[2]] } })]]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
});

test("active-session restore fails closed when primary storage read is denied", () => {
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(makeActiveSession())]]);
  const game = makeRecoveryGame(values);
  game.storageGet = (key) => {
    if (key === "remix2048_active_session_v1") { game.lastStorageReadSucceeded = false; return null; }
    game.lastStorageReadSucceeded = true;
    return values.get(key) ?? null;
  };
  game.showSessionOwnershipNotice = () => {};
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(game.boardCreated, undefined);
});

test("active-session restore fails closed when backup storage read is denied", () => {
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(makeActiveSession())]]);
  const game = makeRecoveryGame(values);
  game.storageGet = (key) => {
    if (key === "remix2048_active_session_backup_v1") { game.lastStorageReadSucceeded = false; return null; }
    game.lastStorageReadSucceeded = true;
    return values.get(key) ?? null;
  };
  game.showSessionOwnershipNotice = () => {};
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(game.boardCreated, undefined);
});

test("active-session recovery restores a round paused and clears transient undo state", () => {
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(makeActiveSession())]]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), true);
  assert.equal(game.size, 4);
  assert.equal(game.modeName, "Classic");
  assert.equal(game.score, 4);
  assert.equal(game.stepsTaken, 2);
  assert.equal(game.isPaused, true);
  assert.equal(game.isAnimating, false);
  assert.equal(game.lastState, null);
  assert.equal(game.boardCreated, true);
  assert.equal(game.rendered, true);
  assert.equal(game.leaderboardsRefreshed, true);
  assert.equal(game.refs.pauseMask.classList !== undefined, true);
});

test("timed-session recovery deducts elapsed wall-clock time", () => {
  const session = makeActiveSession("Timed", Date.now() - 5000);
  session.state.remainingTime = 90;
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(session)]]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), true);
  assert.ok(game.remainingTime <= 85 && game.remainingTime >= 84);
  assert.equal(game.isPaused, true);
});

test("expired timed sessions are discarded instead of granting free time", () => {
  const session = makeActiveSession("Timed", Date.now() - 120000);
  session.state.remainingTime = 60;
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(session)]]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
});

test("active-session save writes a versioned snapshot and terminal rounds remove it", () => {
  const values = new Map();
  const game = makeRecoveryGame(values);
  Object.assign(game, {
    gameOver: false, grid: [[2, 0, 0, 0]], size: 4, modeName: "Classic",
    snapshotState() { return makeActiveSession().state; }
  });
  assert.equal(game.saveActiveSession(), true);
  const saved = JSON.parse(values.get("remix2048_active_session_v1"));
  assert.equal(saved.version, 1);
  assert.equal(typeof saved.checksum, "string");
  assert.equal(saved.checksum, game.checksumProgressPayload(Object.fromEntries(
    Object.entries(saved).filter(([key]) => key !== "checksum")
  )));
  assert.equal(saved.modeName, "Classic");
  game.gameOver = true;
  assert.equal(game.saveActiveSession(), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
});


test("active-session schema rejects unknown or malformed task payloads", () => {
  const game = Object.create(Game.prototype);
  const session = makeActiveSession();
  session.state.tasks = [{ type: "script", reward: 999, done: false, failed: false }];
  assert.equal(game.validateActiveSession(session), false);
});

test("active-session schema rejects invalid frozen-cell coordinates and durations", () => {
  const game = Object.create(Game.prototype);
  const session = makeActiveSession();
  session.state.frozenCells = { "9,9": 2 };
  assert.equal(game.validateActiveSession(session), false);
  session.state.frozenCells = { "1,1": 9 };
  assert.equal(game.validateActiveSession(session), false);
});

test("active-session schema rejects invalid tile values and task counters", () => {
  const game = Object.create(Game.prototype);
  const session = makeActiveSession();
  session.state.grid[0][0] = 3;
  assert.equal(game.validateActiveSession(session), false);
  session.state.grid[0][0] = 4;
  session.state.tasksCompleted = 1;
  assert.equal(game.validateActiveSession(session), false);
});


test("active-session schema rejects timestamps implausibly far in the future", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.validateActiveSession(makeActiveSession("Classic", Date.now() + 3600000)), false);
});


test("timed clock reconciles elapsed wall time after a throttled background interval", () => {
  const originalNow = Date.now;
  let now = originalNow();
  Date.now = () => now;
  try {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      modeName: "Timed", isPaused: false, gameOver: false,
      timerDeadline: now + 10000, remainingTime: 10,
      renderModeStatus() {}, endGame() { this.gameOver = true; }
    });
    now += 8000;
    game.syncTimedClock();
    assert.equal(game.remainingTime, 2);
    assert.equal(game.gameOver, false);
  } finally {
    Date.now = originalNow;
  }
});

test("timed clock ends the round when a background tab returns after its deadline", () => {
  const originalNow = Date.now;
  let now = originalNow();
  Date.now = () => now;
  try {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      modeName: "Timed", isPaused: false, gameOver: false,
      timerDeadline: now + 1000, remainingTime: 1,
      renderModeStatus() {},
      endGame(reason) { this.gameOver = true; this.endReason = reason; }
    });
    now += 35000;
    game.syncTimedClock();
    assert.equal(game.remainingTime, 0);
    assert.equal(game.gameOver, true);
    assert.equal(game.endReason, "Time is up");
  } finally {
    Date.now = originalNow;
  }
});

const serviceWorkerPath = path.join(__dirname, "..", "service-worker.js");
const serviceWorkerSource = fs.readFileSync(serviceWorkerPath, "utf8");

function makeServiceWorkerHarness(existingCaches = []) {
  const handlers = {};
  const deleted = [];
  let claimed = false;
  const sandboxWorker = {
    URL,
    self: {
      addEventListener(name, callback) { handlers[name] = callback; },
      skipWaiting() {},
      location: { origin: "https://example.test" },
      registration: { scope: "https://example.test/remix-2048/" },
      clients: { claim() { claimed = true; return Promise.resolve(); } }
    },
    caches: {
      async keys() { return existingCaches.slice(); },
      async delete(name) { deleted.push(name); return true; },
      async open() {
        return {
          async match() { return null; },
          async put() {}
        };
      }
    },
    fetch: async () => { throw new Error("offline"); },
    Response
  };
  vm.runInNewContext(serviceWorkerSource, sandboxWorker);
  return { handlers, deleted, sandboxWorker, get claimed() { return claimed; } };
}

test("service worker activation deletes only obsolete Remix 2048 caches", async () => {
  const harness = makeServiceWorkerHarness([
    "remix2048-web-v4", "another-app-cache", "remix2048-web-v2"
  ]);
  let activation;
  harness.handlers.activate({ waitUntil(promise) { activation = promise; } });
  await activation;
  assert.deepEqual(harness.deleted, ["remix2048-web-v4", "remix2048-web-v2"]);
  assert.equal(harness.claimed, true);
});

test("service worker returns a 503 for a missing offline asset instead of the app shell", async () => {
  const harness = makeServiceWorkerHarness();
  let responsePromise;
  harness.handlers.fetch({
    request: { method: "GET", mode: "no-cors", url: "https://example.test/remix-2048/styles.css" },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  const response = await responsePromise;
  assert.equal(response.status, 503);
  assert.match(await response.text(), /not available in the app cache/);
});

test("service worker leaves dynamic API requests to the network without caching them", () => {
  const harness = makeServiceWorkerHarness();
  let intercepted = false;
  harness.handlers.fetch({
    request: { method: "GET", mode: "cors", url: "https://example.test/api/leaderboard?mode=daily" },
    respondWith() { intercepted = true; },
    waitUntil() {}
  });
  assert.equal(intercepted, false);
});

test("service worker does not intercept cross-origin resources", () => {
  const harness = makeServiceWorkerHarness();
  let intercepted = false;
  harness.handlers.fetch({
    request: { method: "GET", mode: "cors", url: "https://cdn.example.net/library.js" },
    respondWith() { intercepted = true; },
    waitUntil() {}
  });
  assert.equal(intercepted, false);
});


test("pause input cannot overwrite game-over state when the timed deadline has expired", () => {
  const originalNow = Date.now;
  const now = originalNow();
  Date.now = () => now;
  try {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      modeName: "Timed", isPaused: false, isAnimating: false, gameOver: false,
      timerDeadline: now - 1, remainingTime: 1,
      renderModeStatus() {},
      endGame() { this.gameOver = true; this.isPaused = false; },
      stopTimer() {}
    });
    game.togglePause();
    assert.equal(game.gameOver, true);
    assert.equal(game.isPaused, false);
  } finally {
    Date.now = originalNow;
  }
});


test("the initial Service Worker claim does not reload a fresh game", () => {
  let controllerChange;
  let reloads = 0;
  const serviceWorker = {
    controller: null,
    addEventListener(name, callback) {
      assert.equal(name, "controllerchange");
      controllerChange = callback;
    }
  };
  sandbox.__bindServiceWorkerRefresh(serviceWorker, () => { reloads += 1; });
  controllerChange();
  assert.equal(reloads, 0);
  // Once the initial claim has completed, a subsequent controller replacement
  // is an update and must reload the page exactly once.
  serviceWorker.controller = {};
  controllerChange();
  controllerChange();
  assert.equal(reloads, 1);
});

test("an already-controlled page reloads once when its Service Worker changes", () => {
  let controllerChange;
  let reloads = 0;
  const serviceWorker = {
    controller: {},
    addEventListener(name, callback) {
      assert.equal(name, "controllerchange");
      controllerChange = callback;
    }
  };
  sandbox.__bindServiceWorkerRefresh(serviceWorker, () => { reloads += 1; });
  controllerChange();
  controllerChange();
  assert.equal(reloads, 1);
});


test("storage removal failures are contained without crashing the game", () => {
  const game = Object.create(Game.prototype);
  sandbox.localStorage = {
    getItem() { return null; },
    setItem() {},
    removeItem() { throw new Error("storage is read-only"); }
  };
  assert.equal(game.storageRemove("remix2048_active_session_v1"), false);
});

test("active-session quota failures produce one warning and preserve gameplay", () => {
  const game = Object.create(Game.prototype);
  let warnings = 0;
  Object.assign(game, {
    gameOver: false, grid: [[2, 0, 0, 0]], size: 4, modeName: "Classic",
    sessionSaveWarningShown: false,
    snapshotState() { return makeActiveSession().state; },
    storageSet() { return false; },
    toast() { warnings += 1; }
  });
  assert.equal(game.saveActiveSession(), false);
  assert.equal(game.sessionSaveWarningShown, true);
  assert.equal(warnings, 1);
  assert.equal(game.gameOver, false);
  game.saveActiveSession();
  assert.equal(warnings, 1);
});


function makeExclusiveLockManager() {
  let owner = null;
  const waiters = [];
  return {
    request(name, options, callback) {
      assert.equal(name, "remix2048-active-session-v1");
      assert.equal(options.mode, "exclusive");
      assert.equal(options.ifAvailable, true);
      return new Promise((resolve, reject) => {
        const grant = () => {
          if (owner) {
            callback(null).then(resolve, reject);
            return;
          }
          owner = true;
          Promise.resolve(callback({ name })).then(() => {
            owner = false;
            const next = waiters.shift();
            if (next) next();
            resolve();
          }, reject);
        };
        grant();
      });
    },
    get isLocked() { return owner; }
  };
}

test("only one concurrent tab can acquire the active-session Web Lock", async () => {
  const lockManager = makeExclusiveLockManager();
  const first = new SessionLockCoordinator(lockManager);
  const second = new SessionLockCoordinator(lockManager);
  const firstAcquired = await first.acquire();
  const secondAcquired = await second.acquire();
  assert.equal(firstAcquired, true);
  assert.equal(secondAcquired, false);
  assert.equal(first.state, "owner");
  assert.equal(second.state, "observer");
  assert.equal(lockManager.isLocked, true);
  first.release();
});

test("releasing the active-session lock allows a later tab to acquire it", async () => {
  const lockManager = makeExclusiveLockManager();
  const first = new SessionLockCoordinator(lockManager);
  const second = new SessionLockCoordinator(lockManager);
  assert.equal(await first.acquire(), true);
  assert.equal(first.release(), true);
  assert.equal(first.state, "released");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await second.acquire(), true);
  assert.equal(second.state, "owner");
  second.release();
});

test("session lock coordinator fails closed when Web Locks are unavailable", async () => {
  const coordinator = new SessionLockCoordinator(null);
  assert.equal(await coordinator.acquire(), false);
  assert.equal(coordinator.state, "unsupported");
  assert.equal(coordinator.release(), false);
});

test("session ownership mutation guard rejects observer and released tabs", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "observer";
  assert.equal(game.canMutateSession(), false);
  game.sessionOwnership = "released";
  assert.equal(game.canMutateSession(), false);
  game.sessionOwnership = "owner";
  assert.equal(game.canMutateSession(), true);
});


test("observer tabs cannot write or remove the active-session snapshot", () => {
  const game = Object.create(Game.prototype);
  let writes = 0;
  let removals = 0;
  Object.assign(game, {
    sessionOwnership: "observer",
    gameOver: false,
    grid: [[2, 0, 0, 0]],
    size: 4,
    modeName: "Classic",
    storageSet() { writes += 1; return true; },
    storageRemove() { removals += 1; return true; },
    storageGet() { throw new Error("observer must not read/restore the writable snapshot"); }
  });
  assert.equal(game.saveActiveSession(), false);
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(writes, 0);
  assert.equal(removals, 0);
});


test("observer preview rejects malformed and out-of-order messages", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "observer";
  game.sessionPreviewLastAt = 200;
  game.activePreviewOwnerId = "owner-a";
  game.sessionPreviewLastRevision = 4;
  game.validateActiveSession = () => true;
  assert.equal(game.handleSessionPreviewMessage({ type: "session-preview", protocol: 1, ownerId: "owner-a", revision: 5, sentAt: 199 }), false);
  assert.equal(game.handleSessionPreviewMessage({ type: "session-preview", protocol: 2, ownerId: "owner-a", revision: 5, sentAt: 201 }), false);
  assert.equal(game.handleSessionPreviewMessage({ type: "session-preview", protocol: 1, ownerId: "owner-a", revision: 5, sentAt: 201, size: 99, modeName: "Classic", state: {} }), false);
  assert.equal(game.handleSessionPreviewMessage({ type: "session-preview", protocol: 1, ownerId: "old-owner", revision: 5, sentAt: 201, size: 4, modeName: "Classic", state: {} }), false);
  assert.equal(game.handleSessionPreviewMessage({ type: "session-preview", protocol: 1, ownerId: "owner-a", revision: 4, sentAt: 201, size: 4, modeName: "Classic", state: {} }), false);
  assert.equal(game.sessionPreviewLastAt, 200);
});

test("observer preview applies a valid owner snapshot without enabling mutation", () => {
  const game = Object.create(Game.prototype);
  const disabled = { classList: { toggle() {} } };
  game.sessionOwnership = "observer";
  game.sessionPreviewLastAt = 0;
  game.sessionPreviewLastRevision = -1;
  game.activePreviewOwnerId = "owner-a";
  game.sessionOwnershipNotice = { textContent: "" };
  game.showSessionOwnershipNotice = (message) => { game.sessionOwnershipNotice.textContent = message; };
  game.refs = {
    gridSize: { value: "" }, mode: { value: "" },
    pauseMask: disabled, gameOverModal: { classList: { add() {} } }
  };
  game.validateActiveSession = () => true;
  game.restoreState = (state) => { game.grid = state.grid; game.score = state.score; };
  for (const method of ["createBoard", "renderStats", "renderBoard", "renderTasks",
    "renderTools", "renderModeStatus", "renderLeaderboard", "renderLocalProgress"]) {
    game[method] = () => {};
  }
  const message = {
    type: "session-preview", protocol: 1, ownerId: "owner-a", revision: 1, sentAt: 500, size: 4, modeName: "Classic",
    state: { grid: Array.from({ length: 4 }, () => [0, 0, 0, 0]), score: 128 },
    isPaused: false, isAnimating: false, gameOver: false
  };
  assert.equal(game.handleSessionPreviewMessage(message), true);
  assert.equal(game.score, 128);
  assert.equal(game.sessionPreviewLastAt, 500);
  assert.equal(game.sessionPreviewLastRevision, 1);
  assert.equal(game.canMutateSession(), false);
  assert.match(game.sessionOwnershipNotice.textContent, /read-only/i);
});

test("only the owner can publish a live session preview", () => {
  const game = Object.create(Game.prototype);
  let sent = 0;
  game.sessionOwnership = "observer";
  game.sessionOwnershipChannel = { postMessage() { sent += 1; } };
  assert.equal(game.publishSessionPreview(), false);
  assert.equal(sent, 0);
  game.sessionOwnership = "owner";
  game.gameOver = true;
  assert.equal(game.publishSessionPreview(), true);
  assert.equal(sent, 1);
});


test("observer accepts a new owner epoch and rejects delayed messages from the previous owner", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "observer";
  game.sessionPreviewLastRevision = 9;
  game.sessionPreviewLastAt = 900;
  game.activePreviewOwnerId = "owner-old";
  assert.equal(game.handleSessionPreviewMessage({
    type: "owner-present", protocol: 1, ownerId: "owner-new", sentAt: 1000
  }), true);
  assert.equal(game.sessionPreviewLastRevision, -1);
  assert.equal(game.handleSessionPreviewMessage({
    type: "owner-releasing", protocol: 1, ownerId: "owner-old", sentAt: 1001
  }), false);
  assert.equal(game.activePreviewOwnerId, "owner-new");
});

test("pagehide releases and announces only an actual owner", () => {
  const owner = Object.create(Game.prototype);
  const messages = [];
  let released = 0;
  Object.assign(owner, {
    sessionOwnership: "owner",
    sessionOwnerId: "owner-1",
    ownershipInitGeneration: 2,
    sessionOwnershipChannel: { postMessage(message) { messages.push(message); } },
    sessionCoordinator: { release() { released += 1; } },
    persistBeforeSuspension() { return true; }
  });
  assert.equal(owner.handlePageHide(), true);
  assert.equal(released, 1);
  assert.equal(owner.sessionOwnership, "released");
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "owner-releasing");
  assert.equal(messages[0].ownerId, "owner-1");

  const observer = Object.create(Game.prototype);
  let observerMessages = 0;
  Object.assign(observer, {
    sessionOwnership: "observer",
    sessionOwnershipChannel: { postMessage() { observerMessages += 1; } }
  });
  assert.equal(observer.handlePageHide(), false);
  assert.equal(observerMessages, 0);
});

test("suspension persists the timed wall-clock state and stops the interval", () => {
  const game = Object.create(Game.prototype);
  const calls = [];
  Object.assign(game, {
    sessionOwnership: "owner",
    modeName: "Timed",
    isPaused: false,
    gameOver: false,
    syncTimedClock() { calls.push("sync"); },
    saveActiveSession() { calls.push("save"); },
    stopTimer() { calls.push("stop"); }
  });
  assert.equal(game.persistBeforeSuspension(), true);
  assert.deepEqual(calls, ["sync", "save", "stop"]);
});

test("BFCache pageshow reacquires ownership only for a persisted released page", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "released";
  let attempts = 0;
  game.initializeSessionOwnership = () => { attempts += 1; };
  assert.equal(game.handlePageShow({ persisted: false }), false);
  assert.equal(game.handlePageShow({ persisted: true }), true);
  assert.equal(attempts, 1);
  game.sessionOwnership = "observer";
  assert.equal(game.handlePageShow({ persisted: true }), false);
  assert.equal(attempts, 1);
});


test("late observer handshake announces the owner epoch before its snapshot", () => {
  const game = Object.create(Game.prototype);
  const messages = [];
  Object.assign(game, {
    sessionOwnership: "owner",
    sessionOwnerId: "owner-live",
    sessionOwnershipChannel: { postMessage(message) { messages.push(message); } },
    publishSessionPreview() {
      messages.push({ type: "session-preview", ownerId: this.sessionOwnerId });
      return true;
    }
  });
  assert.equal(game.sendOwnerHandshake(), true);
  assert.deepEqual(messages.map((message) => message.type), ["owner-present", "session-preview"]);
  assert.equal(messages[0].ownerId, messages[1].ownerId);
});

test("timed session resumes its deadline clock after a browser freeze", () => {
  const game = Object.create(Game.prototype);
  const calls = [];
  Object.assign(game, {
    sessionOwnership: "owner",
    modeName: "Timed",
    gameOver: false,
    isPaused: false,
    timerId: null,
    syncTimedClock() { calls.push("sync"); },
    startTimer() { calls.push("start"); this.timerId = 1; },
    saveActiveSession() { calls.push("save"); },
    publishSessionPreview() { calls.push("preview"); }
  });
  assert.equal(game.resumeAfterSuspension(), true);
  assert.deepEqual(calls, ["sync", "start", "save", "preview"]);
});

test("observer and paused owner cannot restart a frozen timed clock", () => {
  const game = Object.create(Game.prototype);
  let starts = 0;
  Object.assign(game, {
    sessionOwnership: "observer",
    modeName: "Timed",
    gameOver: false,
    isPaused: false,
    startTimer() { starts += 1; }
  });
  assert.equal(game.resumeAfterSuspension(), false);
  game.sessionOwnership = "owner";
  game.isPaused = true;
  assert.equal(game.resumeAfterSuspension(), false);
  assert.equal(starts, 0);
});


test("active-session recovery falls back to a valid backup when the primary is corrupt", () => {
  const backup = makeActiveSession();
  const values = new Map([
    ["remix2048_active_session_v1", "{corrupt-json"],
    ["remix2048_active_session_backup_v1", JSON.stringify(backup)]
  ]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), true);
  assert.equal(game.score, backup.state.score);
  assert.match(game.lastToast, /Recovered your previous round from a backup save/);
  assert.doesNotThrow(() => JSON.parse(values.get("remix2048_active_session_v1")));
});

test("invalid active-session data blocks recovery when either cleanup fails", () => {
  const values = new Map([
    ["remix2048_active_session_v1", "{broken"],
    ["remix2048_active_session_backup_v1", JSON.stringify({ version: 99 })]
  ]);
  const game = makeRecoveryGame(values);
  game.storageRemove = (key) => key === "remix2048_active_session_backup_v1" ? false : (values.delete(key), true);
  game.showSessionOwnershipNotice = () => {};
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(values.has("remix2048_active_session_backup_v1"), true);
});

test("active-session recovery clears both slots only when neither copy is valid", () => {
  const values = new Map([
    ["remix2048_active_session_v1", "{broken"],
    ["remix2048_active_session_backup_v1", JSON.stringify({ version: 99 })]
  ]);
  const game = makeRecoveryGame(values);
  assert.equal(game.restoreActiveSession(), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
});

test("active-session save does not overwrite primary when its read is unavailable", () => {
  const previous = JSON.stringify(makeActiveSession());
  const values = new Map([["remix2048_active_session_v1", previous]]);
  const game = makeRecoveryGame(values);
  game.storageGet = () => { game.lastStorageReadSucceeded = false; return null; };
  Object.assign(game, {
    gameOver: false, grid: [[2, 0, 0, 0]], size: 4, modeName: "Classic",
    sessionOwnership: "owner", toast() {},
    snapshotState() { return makeActiveSession().state; }
  });
  assert.equal(game.saveActiveSession(), false);
  assert.equal(values.get("remix2048_active_session_v1"), previous);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
});

test("active-session save does not overwrite primary when backup preservation fails", () => {
  const previous = JSON.stringify(makeActiveSession());
  const values = new Map([["remix2048_active_session_v1", previous]]);
  const game = makeRecoveryGame(values);
  game.storageSet = (key, value) => key === "remix2048_active_session_backup_v1" ? false : (values.set(key, String(value)), true);
  Object.assign(game, {
    gameOver: false, grid: [[2, 0, 0, 0]], size: 4, modeName: "Classic",
    sessionOwnership: "owner", toast() {},
    snapshotState() { return makeActiveSession().state; }
  });
  assert.equal(game.saveActiveSession(), false);
  assert.equal(values.get("remix2048_active_session_v1"), previous);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
});

test("failed primary save preserves the previous known-good backup", () => {
  const previous = makeActiveSession();
  const values = new Map([["remix2048_active_session_v1", JSON.stringify(previous)]]);
  const game = makeRecoveryGame(values);
  game.storageSet = (key, value) => {
    if (key === "remix2048_active_session_v1") return false;
    values.set(key, String(value));
    return true;
  };
  Object.assign(game, {
    gameOver: false, grid: [[2, 0, 0, 0]], size: 4, modeName: "Classic",
    sessionOwnership: "owner",
    snapshotState() { return makeActiveSession().state; }
  });
  assert.equal(game.saveActiveSession(), false);
  assert.equal(values.get("remix2048_active_session_backup_v1"), JSON.stringify(previous));
  assert.equal(JSON.parse(values.get("remix2048_active_session_v1")).state.score, previous.state.score);
});


test("canonical progression reader distinguishes a genuinely empty store from a damaged partial store", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.storageGet = (key) => {
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };

  assert.equal(game.readUnifiedProgressEnvelope().source, "empty");
  values.set("remix2048_progress_v2", "{corrupt-primary");
  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
  values.delete("remix2048_progress_v2");
  values.set("remix2048_progress_v2_backup", "{corrupt-backup");
  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
});

test("unified progression stores a checksummed single-key snapshot and increments revision", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const payload = {
    stats: { games: 1, totalMoves: 2, bestScore: 10, bestTile: 4, totalScore: 10, bestCombo: 1, totalMerges: 1 },
    history: [{ at: "2026-11-29T00:00:00.000Z", score: 10, mode: "Classic", size: 4, moves: 2, highestTile: 4, bestCombo: 1, merges: 1, tasksCompleted: 0 }],
    achievements: ["first-round"],
    completedRoundIds: []
  };
  assert.equal(game.commitUnifiedProgress(payload), true);
  let envelope = JSON.parse(values.get("remix2048_progress_v2"));
  assert.equal(envelope.version, 2);
  assert.equal(envelope.revision, 1);
  assert.equal(envelope.checksum, game.checksumProgressPayload(payload));
  assert.deepEqual(JSON.parse(JSON.stringify(game.readUnifiedProgress())), payload);
  assert.equal(game.commitUnifiedProgress(payload), true);
  envelope = JSON.parse(values.get("remix2048_progress_v2"));
  assert.equal(envelope.revision, 2);
});

test("unified progression rejects a stale expected revision without writing", () => {
  const game = Object.create(Game.prototype);
  const payload = {
    stats: { games: 2, totalMoves: 4, bestScore: 20, bestTile: 8, totalScore: 20, bestCombo: 1, totalMerges: 2 },
    history: [], achievements: [], completedRoundIds: []
  };
  const newer = makeProgressEnvelopeForTest(game, 6, 3, ["newer-round"]);
  const olderBackup = makeProgressEnvelopeForTest(game, 5, 2, ["older-round"]);
  const values = new Map([
    ["remix2048_progress_v2", newer],
    ["remix2048_progress_v2_backup", olderBackup]
  ]);
  let writes = 0;
  game.canMutateSession = () => true;
  game.getAchievementDefinitions = () => [];
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { writes += 1; values.set(key, String(value)); return true; };

  assert.equal(game.commitUnifiedProgress(payload, 5), false);
  assert.equal(game.lastProgressCommitConflict, true);
  assert.equal(writes, 0);
  assert.equal(values.get("remix2048_progress_v2"), newer);
  assert.equal(values.get("remix2048_progress_v2_backup"), olderBackup);
});

test("unified progression detects an external primary update during backup preparation", () => {
  const game = Object.create(Game.prototype);
  const payload = {
    stats: { games: 2, totalMoves: 4, bestScore: 20, bestTile: 8, totalScore: 20, bestCombo: 1, totalMerges: 2 },
    history: [], achievements: [], completedRoundIds: []
  };
  const previous = makeProgressEnvelopeForTest(game, 5, 2, ["round-5"]);
  const backup = makeProgressEnvelopeForTest(game, 4, 1, ["round-4"]);
  const external = makeProgressEnvelopeForTest(game, 6, 3, ["external-round"]);
  const values = new Map([
    ["remix2048_progress_v2", previous],
    ["remix2048_progress_v2_backup", backup]
  ]);
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") {
      values.set(key, String(value));
      values.set("remix2048_progress_v2", external);
      return true;
    }
    values.set(key, String(value));
    return true;
  };

  assert.equal(game.commitUnifiedProgress(payload, 5), false);
  assert.equal(game.lastProgressCommitConflict, true);
  assert.equal(values.get("remix2048_progress_v2"), external,
    "external newer primary is preserved rather than overwritten");
  assert.equal(values.get("remix2048_progress_v2_backup"), previous,
    "the exact prior primary remains available as the backup");
});

test("first canonical progression commit seeds a verified backup for primary-corruption recovery", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  game.storageGet = (key) => {
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const payload = {
    stats: { games: 1, totalMoves: 3, bestScore: 64, bestTile: 8, totalScore: 64, bestCombo: 1, totalMerges: 2 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: ["first-commit-round"]
  };

  assert.equal(game.commitUnifiedProgress(payload), true);
  const primaryRaw = values.get("remix2048_progress_v2");
  assert.ok(primaryRaw);
  assert.equal(values.get("remix2048_progress_v2_backup"), primaryRaw);
  assert.equal(game.parseUnifiedProgress(primaryRaw).revision, 1);

  values.set("remix2048_progress_v2", "{corrupt-primary");
  const selected = game.readUnifiedProgressEnvelope();
  assert.equal(selected.source, "backup");
  assert.equal(selected.envelope.revision, 1);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.deepEqual(
    JSON.parse(JSON.stringify(game.readUnifiedProgress().completedRoundIds)),
    ["first-commit-round"]
  );
});

test("unified progression exposes legacy data only as degraded salvage when canonical data is corrupt", () => {
  const legacy = { games: 3, totalMoves: 8, bestScore: 64, bestTile: 16, totalScore: 120, bestCombo: 2, totalMerges: 4 };
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify({ version: 2, revision: 2, checksum: "00000000", data: { stats: {}, history: [], achievements: [], completedRoundIds: [] } })],
    ["remix2048_stats_v1", JSON.stringify(legacy)]
  ]);
  const game = Object.create(Game.prototype);
  game.canMutateSession = () => true;
  game.storageGet = (key) => {
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
  assert.equal(game.readUnifiedProgress(), null);
  assert.equal(game.getLocalStats().games, 3);
  assert.equal(game.getLocalStats().bestScore, 64);
  const before = Array.from(values.entries());
  const payload = {
    stats: { games: 4, totalMoves: 10, bestScore: 100, bestTile: 32, totalScore: 200, bestCombo: 2, totalMerges: 8 },
    history: [], achievements: [], completedRoundIds: []
  };
  assert.equal(game.commitUnifiedProgress(payload), false);
  assert.deepEqual(Array.from(values.entries()), before);
});

test("initial canonical backup seed read-back mismatch or read failure does not undo the primary commit", () => {
  for (const failureMode of ["mismatch", "read-failure"]) {
    const values = new Map();
    const game = Object.create(Game.prototype);
    game.canMutateSession = () => true;
    game.getAchievementDefinitions = () => [{ id: "first-round" }];
    game.storageGet = (key) => {
      if (key === "remix2048_progress_v2_backup" && values.has(key)) {
        if (failureMode === "mismatch") {
          game.lastStorageReadSucceeded = true;
          return "{different-backup-bytes";
        }
        game.lastStorageReadSucceeded = false;
        return null;
      }
      game.lastStorageReadSucceeded = true;
      return values.has(key) ? values.get(key) : null;
    };
    game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
    const payload = {
      stats: { games: 1, totalMoves: 2, bestScore: 8, bestTile: 4, totalScore: 8, bestCombo: 1, totalMerges: 1 },
      history: [], achievements: ["first-round"], completedRoundIds: []
    };

    assert.equal(game.commitUnifiedProgress(payload), true, failureMode);
    const primary = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
    assert.ok(primary, failureMode + " leaves a valid primary");
    assert.equal(primary.revision, 1);
    assert.ok(values.has("remix2048_progress_v2_backup"), failureMode + " attempted the backup seed");
  }
});

test("unified progression primary commit remains authoritative when backup seeding and legacy mirrors fail", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key !== "remix2048_progress_v2") return false;
    values.set(key, String(value));
    return true;
  };
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const payload = {
    stats: { games: 1, totalMoves: 0, bestScore: 1, bestTile: 2, totalScore: 1, bestCombo: 0, totalMerges: 0 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: []
  };
  assert.equal(game.commitUnifiedProgress(payload), true);
  assert.equal(values.has("remix2048_progress_v2_backup"), false, "backup failure does not invalidate the primary commit");
  assert.equal(game.readUnifiedProgress().stats.games, 1);
});

test("unified progression rejects malformed history and invalid achievement payloads", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const stats = { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 };
  assert.equal(game.validateProgressPayload({ stats, history: [null], achievements: [], completedRoundIds: [] }), false);
  assert.equal(game.validateProgressPayload({ stats, history: [], achievements: ["unknown"], completedRoundIds: [] }), false);
});


test("unified progression falls back to the last verified backup when primary checksum is damaged", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const payload = {
    stats: { games: 4, totalMoves: 12, bestScore: 128, bestTile: 32, totalScore: 300, bestCombo: 2, totalMerges: 8 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: []
  };
  const envelope = { version: 2, revision: 4, checksum: game.checksumProgressPayload(payload), data: payload };
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify({ ...envelope, checksum: "bad-checksum" })],
    ["remix2048_progress_v2_backup", JSON.stringify(envelope)]
  ]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  assert.deepEqual(JSON.parse(JSON.stringify(game.readUnifiedProgress())), payload);
  assert.equal(game.getLocalStats().games, 4);
});

test("unified progression commit preserves a verified previous envelope before replacement", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const oldPayload = {
    stats: { games: 1, totalMoves: 1, bestScore: 2, bestTile: 2, totalScore: 2, bestCombo: 0, totalMerges: 0 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: []
  };
  const oldEnvelope = { version: 2, revision: 1, checksum: game.checksumProgressPayload(oldPayload), data: oldPayload };
  const values = new Map([["remix2048_progress_v2", JSON.stringify(oldEnvelope)]]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  assert.equal(game.commitUnifiedProgress({
    stats: { ...oldPayload.stats, games: 2 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: []
  }), true);
  assert.equal(values.get("remix2048_progress_v2_backup"), JSON.stringify(oldEnvelope));
  assert.equal(JSON.parse(values.get("remix2048_progress_v2")).revision, 2);
});


test("round completion commit is idempotent for the same completion ID", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  const completion = {
    id: "round-test-001", at: "2026-11-29T10:00:00.000Z", score: 120,
    mode: "Classic", size: 4, moves: 8, highestTile: 16,
    bestCombo: 2, merges: 3, tasksCompleted: 1
  };
  assert.equal(game.recordLocalProgress(completion), true);
  const first = game.readUnifiedProgress();
  assert.equal(first.stats.games, 1);
  assert.equal(game.recordLocalProgress(completion), true);
  const second = game.readUnifiedProgress();
  assert.equal(second.stats.games, 1);
  assert.equal(second.history.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(second.completedRoundIds)), ["round-test-001"]);
});

function makeProgressEnvelopeForTest(game, revision, games = 0, completedRoundIds = []) {
  const payload = {
    stats: { games, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [],
    achievements: [],
    completedRoundIds
  };
  return JSON.stringify({
    version: 2,
    revision,
    checksum: game.checksumProgressPayload(payload),
    data: payload
  });
}

function makePendingCompletionForTest(id) {
  return {
    id, at: "2026-11-29T10:05:00.000Z", score: 90,
    mode: "Timed", size: 4, moves: 6, highestTile: 8,
    bestCombo: 1, merges: 2, tasksCompleted: 0
  };
}

test("combined recovery: corrupt primary plus valid backup commits pending completion from backup", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_progress_v2", "{corrupt");
  values.set("remix2048_progress_v2_backup", makeProgressEnvelopeForTest(game, 5, 3));
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-backup-01")));

  assert.equal(game.recoverPendingRoundCompletion(), true);
  const primary = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  const backup = game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup"));
  assert.equal(primary.revision, 6);
  assert.equal(primary.data.stats.games, 4);
  assert.equal(backup.revision, 5);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});

test("combined recovery: both corrupt canonical copies block stale legacy migration and preserve pending journal", () => {
  const values = new Map([
    ["remix2048_progress_v2", "{corrupt-primary"],
    ["remix2048_progress_v2_backup", "{corrupt-backup"],
    ["remix2048_stats_v1", JSON.stringify({ games: 3, totalMoves: 8, bestScore: 64, bestTile: 16, totalScore: 120, bestCombo: 2, totalMerges: 4 })],
    ["remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-both-corrupt"))]
  ]);
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => {
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  const originalPrimary = values.get("remix2048_progress_v2");
  const originalBackup = values.get("remix2048_progress_v2_backup");
  const originalJournal = values.get("remix2048_pending_completion_v1");

  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
  assert.equal(game.getLocalStats().games, 3, "legacy stats remain available as degraded salvage");
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_progress_v2"), originalPrimary);
  assert.equal(values.get("remix2048_progress_v2_backup"), originalBackup);
  assert.equal(values.get("remix2048_pending_completion_v1"), originalJournal);
});

test("combined recovery: denied backup write leaves valid primary and pending journal untouched", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") return false;
    values.set(key, String(value));
    return true;
  };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  const original = makeProgressEnvelopeForTest(game, 7, 2);
  values.set("remix2048_progress_v2", original);
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-denied-backup")));

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_progress_v2"), original);
  assert.equal(values.has("remix2048_progress_v2_backup"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(game.readUnifiedProgress().stats.games, 2);
});

test("combined recovery: preserved backup survives a failed primary write", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2") return false;
    values.set(key, String(value));
    return true;
  };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  const original = makeProgressEnvelopeForTest(game, 4, 1);
  values.set("remix2048_progress_v2", original);
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-primary-failure")));

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_progress_v2"), original);
  assert.equal(values.get("remix2048_progress_v2_backup"), original);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
});

test("combined recovery: failed journal cleanup after commit is idempotent on next startup", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => key === "remix2048_pending_completion_v1" ? false : values.delete(key);
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-cleanup-failure")));

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(game.readUnifiedProgress().completedRoundIds.filter((id) => id === "matrix-cleanup-failure").length, 1);
});

test("combined recovery: a retry after backup succeeds but primary write fails commits exactly once", () => {
  const values = new Map();
  let denyPrimaryOnce = true;
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2" && denyPrimaryOnce) {
      denyPrimaryOnce = false;
      return false;
    }
    values.set(key, String(value));
    return true;
  };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_progress_v2", makeProgressEnvelopeForTest(game, 9, 6));
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("matrix-retry-once")));

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.readUnifiedProgress().stats.games, 6);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(game.readUnifiedProgress().stats.games, 7);
  assert.equal(game.readUnifiedProgress().completedRoundIds.filter((id) => id === "matrix-retry-once").length, 1);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});

test("pending recovery does not even read the journal from an observer tab", () => {
  let reads = 0;
  const game = Object.create(Game.prototype);
  game.canMutateSession = () => false;
  game.storageGet = () => { reads += 1; return JSON.stringify(makePendingCompletionForTest("observer-must-not-read")); };
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(reads, 0);
});

test("pending completion recovery commits once and removes its journal", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  const completion = {
    id: "pending-round-02", at: "2026-11-29T10:05:00.000Z", score: 90,
    mode: "Timed", size: 4, moves: 6, highestTile: 8,
    bestCombo: 1, merges: 2, tasksCompleted: 0
  };
  values.set("remix2048_pending_completion_v1", JSON.stringify(completion));
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
});

test("invalid pending completion records are discarded without changing progression", () => {
  const values = new Map([["remix2048_pending_completion_v1", JSON.stringify({ id: "bad" })]]);
  const game = Object.create(Game.prototype);
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.get(key) || null;
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});



test("pending completion recovery keeps journal and blocks restore when primary active save cannot be removed", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.sessionOwnership = "owner";
  game.showSessionOwnershipNotice = () => {};
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => key === "remix2048_active_session_v1" ? false : values.delete(key);
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_active_session_v1", "stale-primary");
  values.set("remix2048_active_session_backup_v1", "stale-backup");
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("cleanup-primary-denied")));
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.has("remix2048_active_session_v1"), true);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(game.canMutateSession(), false);
});

test("pending completion recovery keeps journal and blocks restore when backup active save cannot be removed", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.sessionOwnership = "owner";
  game.showSessionOwnershipNotice = () => {};
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => key === "remix2048_active_session_backup_v1" ? false : values.delete(key);
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_active_session_v1", "stale-primary");
  values.set("remix2048_active_session_backup_v1", "stale-backup");
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("cleanup-backup-denied")));
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), true);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(game.canMutateSession(), false);
});

test("pending completion recovery retry clears both saves before deleting journal and never double-counts", () => {
  const values = new Map();
  let denyBackupOnce = true;
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.sessionOwnership = "owner";
  game.showSessionOwnershipNotice = () => {};
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => {
    if (key === "remix2048_active_session_backup_v1" && denyBackupOnce) {
      denyBackupOnce = false;
      return false;
    }
    values.delete(key); return true;
  };
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_active_session_v1", "stale-primary");
  values.set("remix2048_active_session_backup_v1", "stale-backup");
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("cleanup-retry-once")));
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(game.readUnifiedProgress().completedRoundIds.filter((id) => id === "cleanup-retry-once").length, 1);
});

test("pending journal is removed only after both active-session removals are verified", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.toast = () => {};
  game.playSound = () => {};
  values.set("remix2048_active_session_v1", "stale-primary");
  values.set("remix2048_active_session_backup_v1", "stale-backup");
  values.set("remix2048_pending_completion_v1", JSON.stringify(makePendingCompletionForTest("cleanup-order")));
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});


test("invalid completion journal clears stale active-session saves before startup can restore", () => {
  const values = new Map();
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "owner";
  game.showSessionOwnershipNotice = () => {};
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageRemove = (key) => { values.delete(key); return true; };
  game.stopTimer = () => {};
  game.toast = () => {};
  values.set("remix2048_active_session_v1", "stale-primary");
  values.set("remix2048_active_session_backup_v1", "stale-backup");
  values.set("remix2048_pending_completion_v1", JSON.stringify({ id: "invalid" }));
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});

test("observer cannot inspect pending journal or clear active-session saves", () => {
  let reads = 0, removals = 0;
  const game = Object.create(Game.prototype);
  game.canMutateSession = () => false;
  game.storageGet = () => { reads += 1; return "pending"; };
  game.storageRemove = () => { removals += 1; return true; };
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(reads, 0);
  assert.equal(removals, 0);
});

test("storage wrappers contain getItem, setItem and removeItem failures", () => {
  const game = Object.create(Game.prototype);
  const original = sandbox.localStorage;
  sandbox.localStorage = {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); },
    removeItem() { throw new Error("SecurityError"); }
  };
  assert.equal(game.storageGet("key", "fallback"), "fallback");
  assert.equal(game.storageSet("key", "value"), false);
  assert.equal(game.storageRemove("key"), false);
  sandbox.localStorage = original;
});

test("storage wrappers contain a throwing localStorage property getter", () => {
  const game = Object.create(Game.prototype);
  const descriptor = Object.getOwnPropertyDescriptor(sandbox, "localStorage");
  Object.defineProperty(sandbox, "localStorage", {
    configurable: true,
    get() { throw new Error("Storage access blocked"); }
  });
  assert.equal(game.storageGet("key", "fallback"), "fallback");
  assert.equal(game.storageSet("key", "value"), false);
  assert.equal(game.storageRemove("key"), false);
  Object.defineProperty(sandbox, "localStorage", descriptor);
});


test("canonical progression read failure blocks commits instead of treating records as missing", () => {
  const game = Object.create(Game.prototype);
  const original = sandbox.localStorage;
  const values = new Map();
  let writes = 0;
  sandbox.localStorage = {
    getItem(key) {
      if (key === "remix2048_progress_v2") throw new Error("SecurityError");
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) { writes += 1; values.set(key, String(value)); }
  };
  const payload = {
    stats: { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [], achievements: [], completedRoundIds: []
  };
  assert.equal(game.commitUnifiedProgress(payload), false);
  assert.equal(writes, 0);
  assert.equal(game.readUnifiedProgressEnvelope().source, "unavailable");
  sandbox.localStorage = original;
});

test("backup read failure blocks progression replacement even when primary is readable", () => {
  const game = Object.create(Game.prototype);
  const original = sandbox.localStorage;
  const payload = {
    stats: { games: 2, totalMoves: 4, bestScore: 20, bestTile: 8, totalScore: 30, bestCombo: 1, totalMerges: 2 },
    history: [], achievements: [], completedRoundIds: []
  };
  const envelope = { version: 2, revision: 4, checksum: game.checksumProgressPayload(payload), data: payload };
  const primaryRaw = JSON.stringify(envelope);
  let writes = 0;
  sandbox.localStorage = {
    getItem(key) {
      if (key === "remix2048_progress_v2") return primaryRaw;
      if (key === "remix2048_progress_v2_backup") throw new Error("SecurityError");
      return null;
    },
    setItem() { writes += 1; }
  };
  const next = { ...payload, stats: { ...payload.stats, games: 3 } };
  assert.equal(game.commitUnifiedProgress(next), false);
  assert.equal(writes, 0);
  sandbox.localStorage = original;
});

test("pending completion remains intact when canonical progress cannot be read", () => {
  const game = Object.create(Game.prototype);
  const original = sandbox.localStorage;
  const pending = { id: "read-blocked-pending", at: "2026-11-29T10:00:00.000Z", score: 30, mode: "Classic", size: 4, moves: 3, highestTile: 8, bestCombo: 1, merges: 1, tasksCompleted: 0 };
  const values = new Map([["remix2048_pending_completion_v1", JSON.stringify(pending)]]);
  game.canMutateSession = () => true;
  game.toast = () => {};
  game.playSound = () => {};
  sandbox.localStorage = {
    getItem(key) {
      if (key === "remix2048_progress_v2" || key === "remix2048_progress_v2_backup") throw new Error("SecurityError");
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.has("remix2048_progress_v2"), false);
  sandbox.localStorage = original;
});

test("pending completion remains intact when legacy migration reads are denied", () => {
  const game = Object.create(Game.prototype);
  const original = sandbox.localStorage;
  const pending = { id: "legacy-read-blocked", at: "2026-11-29T10:00:00.000Z", score: 30, mode: "Classic", size: 4, moves: 3, highestTile: 8, bestCombo: 1, merges: 1, tasksCompleted: 0 };
  const values = new Map([["remix2048_pending_completion_v1", JSON.stringify(pending)]]);
  game.canMutateSession = () => true;
  game.toast = () => {};
  game.playSound = () => {};
  sandbox.localStorage = {
    getItem(key) {
      if (key === "remix2048_stats_v1") throw new Error("SecurityError");
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.has("remix2048_progress_v2"), false);
  assert.equal(game.getLocalStats().games, 0);
  sandbox.localStorage = original;
});

test("progression commit continues from the verified backup revision after primary corruption", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const payload = {
    stats: { games: 4, totalMoves: 12, bestScore: 128, bestTile: 32, totalScore: 300, bestCombo: 2, totalMerges: 8 },
    history: [],
    achievements: ["first-round"],
    completedRoundIds: []
  };
  const backup = { version: 2, revision: 7, checksum: game.checksumProgressPayload(payload), data: payload };
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify({ ...backup, checksum: "corrupt" })],
    ["remix2048_progress_v2_backup", JSON.stringify(backup)]
  ]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const next = { ...payload, stats: { ...payload.stats, games: 5 } };
  assert.equal(game.commitUnifiedProgress(next), true);
  const committed = JSON.parse(values.get("remix2048_progress_v2"));
  assert.equal(committed.revision, 8);
  assert.equal(JSON.parse(values.get("remix2048_progress_v2_backup")).revision, 7);
  assert.equal(game.readUnifiedProgress().stats.games, 5);
});

test("progression selects the highest verified revision when backup is newer than primary", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const makePayload = (games) => ({
    stats: { games, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [], achievements: ["first-round"], completedRoundIds: []
  });
  const primaryPayload = makePayload(2);
  const backupPayload = makePayload(3);
  const envelope = (revision, data) => ({
    version: 2, revision, checksum: game.checksumProgressPayload(data), data
  });
  const primary = envelope(2, primaryPayload);
  const backup = envelope(3, backupPayload);
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify(primary)],
    ["remix2048_progress_v2_backup", JSON.stringify(backup)]
  ]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  assert.equal(game.readUnifiedProgress().stats.games, 3);
  assert.equal(game.commitUnifiedProgress(makePayload(4)), true);
  assert.equal(JSON.parse(values.get("remix2048_progress_v2")).revision, 4);
  assert.equal(values.get("remix2048_progress_v2_backup"), JSON.stringify(backup));
});

test("progression revision exhaustion fails closed instead of wrapping to one", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const payload = {
    stats: { games: 1, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [], achievements: ["first-round"], completedRoundIds: []
  };
  const envelope = {
    version: 2, revision: Number.MAX_SAFE_INTEGER,
    checksum: game.checksumProgressPayload(payload), data: payload
  };
  const values = new Map([["remix2048_progress_v2", JSON.stringify(envelope)]]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  assert.equal(game.commitUnifiedProgress(payload), false);
  assert.equal(JSON.parse(values.get("remix2048_progress_v2")).revision, Number.MAX_SAFE_INTEGER);
});



test("canonical progression commit does not overwrite primary when preservation reread fails", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const data = {
    stats: { games: 1, totalMoves: 2, bestScore: 10, bestTile: 4, totalScore: 10, bestCombo: 1, totalMerges: 1 },
    history: [], achievements: ["first-round"], completedRoundIds: ["old-round"]
  };
  const envelope = { version: 2, revision: 4, checksum: game.checksumProgressPayload(data), data };
  const raw = JSON.stringify(envelope);
  let primaryReads = 0, writes = 0;
  game.storageGet = (key) => {
    if (key === "remix2048_progress_v2") {
      primaryReads += 1;
      if (primaryReads === 2) { game.lastStorageReadSucceeded = false; return null; }
      game.lastStorageReadSucceeded = true;
      return raw;
    }
    game.lastStorageReadSucceeded = true;
    return null;
  };
  game.storageSet = () => { writes += 1; return true; };
  const next = { ...data, stats: { ...data.stats, games: 2 } };
  assert.equal(game.commitUnifiedProgress(next), false);
  assert.equal(writes, 0);
});

test("canonical progression commit verifies backup bytes before replacing primary", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const data = {
    stats: { games: 1, totalMoves: 2, bestScore: 10, bestTile: 4, totalScore: 10, bestCombo: 1, totalMerges: 1 },
    history: [], achievements: ["first-round"], completedRoundIds: ["old-round"]
  };
  const envelope = { version: 2, revision: 4, checksum: game.checksumProgressPayload(data), data };
  const raw = JSON.stringify(envelope);
  const values = new Map([["remix2048_progress_v2", raw]]);
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.get(key) ?? null; };
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") return true;
    values.set(key, String(value));
    return true;
  };
  const next = { ...data, stats: { ...data.stats, games: 2 } };
  assert.equal(game.commitUnifiedProgress(next), false);
  assert.equal(values.get("remix2048_progress_v2"), raw);
});

test("progression commit preserves the only verified primary when backup write fails", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [{ id: "first-round" }];
  const oldPayload = {
    stats: { games: 2, totalMoves: 4, bestScore: 20, bestTile: 8, totalScore: 30, bestCombo: 1, totalMerges: 2 },
    history: [], achievements: ["first-round"], completedRoundIds: []
  };
  const oldEnvelope = {
    version: 2, revision: 9,
    checksum: game.checksumProgressPayload(oldPayload), data: oldPayload
  };
  const oldRaw = JSON.stringify(oldEnvelope);
  const values = new Map([["remix2048_progress_v2", oldRaw]]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") return false;
    values.set(key, String(value));
    return true;
  };
  const nextPayload = { ...oldPayload, stats: { ...oldPayload.stats, games: 3 } };
  assert.equal(game.commitUnifiedProgress(nextPayload), false);
  assert.equal(values.get("remix2048_progress_v2"), oldRaw);
  assert.equal(values.has("remix2048_progress_v2_backup"), false);
});

test("observer ownership blocks direct Hammer, Freeze and Undo engine calls", () => {
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.sessionOwnership = "observer";
  game.sessionRecoveryBlocked = false;
  game.hammerUses = 1;
  game.freezeUses = 1;
  game.lastState = game.snapshotState();
  game.renderAll = () => {};
  game.renderTools = () => {};
  game.getCellNode = () => ({ classList: { add() {}, remove() {} } });

  const originalGrid = game.grid.map((row) => row.slice());
  const originalFrozen = { ...game.frozenCells };
  const originalUndo = game.lastState;
  game.useHammer(0, 0);
  game.useFreeze(0, 0);
  game.undoMove();

  assert.deepEqual(game.grid, originalGrid);
  assert.equal(game.hammerUses, 1);
  assert.equal(game.freezeUses, 1);
  assert.deepEqual(game.frozenCells, originalFrozen);
  assert.equal(game.lastState, originalUndo);
});


test("observer ownership blocks Timed-mode clock mutation and timer creation", () => {
  const game = makeStatefulGame([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  game.sessionOwnership = "observer";
  game.sessionRecoveryBlocked = false;
  game.modeName = "Timed";
  game.isPaused = false;
  game.gameOver = false;
  game.remainingTime = 37;
  game.timerDeadline = Date.now() + 5000;
  game.timerId = null;
  game.renderModeStatus = () => { throw new Error("observer must not render timer mutation"); };

  game.syncTimedClock();
  game.startTimer();

  assert.equal(game.remainingTime, 37);
  assert.equal(game.timerId, null);
});

test("Phase 57: storage ownership listener is installed only once across repeated lock reacquisition", () => {
  const game = Object.create(Game.prototype);
  const originalAdd = sandbox.window.addEventListener;
  const listeners = [];
  sandbox.window.addEventListener = (type, handler) => {
    if (type === "storage") listeners.push(handler);
  };
  try {
    game.sessionOwnership = "owner";
    let notices = 0;
    game.getActiveSessionKey = () => "active-round";
    game.showSessionOwnershipNotice = () => { notices += 1; };

    assert.equal(game.bindStorageOwnershipListener(), true);
    assert.equal(game.bindStorageOwnershipListener(), false);
    assert.equal(listeners.length, 1);

    game.sessionOwnership = "observer";
    listeners[0]({ key: "active-round" });
    assert.equal(notices, 1);
    listeners[0]({ key: "unrelated-key" });
    assert.equal(notices, 1);
  } finally {
    sandbox.window.addEventListener = originalAdd;
  }
});

test("runtime BroadcastChannel postMessage failure disables advisory messaging without throwing", () => {
  const game = Object.create(Game.prototype);
  let closed = 0;
  game.sessionOwnership = "owner";
  game.sessionOwnershipChannel = {
    postMessage() { throw new Error("InvalidStateError: channel is closed"); },
    close() { closed += 1; }
  };

  assert.equal(game.postSessionMessage({ type: "session-preview" }), false);
  assert.equal(game.sessionOwnershipChannel, null);
  assert.equal(game.sessionOwnership, "owner");
  assert.equal(closed, 1);
  assert.doesNotThrow(() => game.postSessionMessage({ type: "owner-releasing" }));
});

test("runtime BroadcastChannel failure does not disable the Web Locks owner", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "owner";
  game.sessionOwnershipChannel = { postMessage() { throw new Error("channel closed"); } };
  game.sessionCoordinator = { state: "owner" };

  game.postSessionMessage({ type: "owner-present" });

  assert.equal(game.canMutateSession(), true);
  assert.equal(game.sessionOwnership, "owner");
  assert.equal(game.sessionCoordinator.state, "owner");
});

test("Web Locks synchronous request failures degrade to unsupported instead of rejecting", async () => {
  const coordinator = new SessionLockCoordinator({
    request() { throw new Error("SecurityError: Web Locks unavailable in this context"); }
  });
  assert.equal(await coordinator.acquire(), false);
  assert.equal(coordinator.state, "unsupported");
});

test("Web Locks asynchronous request rejection degrades to unsupported", async () => {
  const coordinator = new SessionLockCoordinator({
    request() { return Promise.reject(new Error("Web Locks request rejected")); }
  });
  assert.equal(await coordinator.acquire(), false);
  assert.equal(coordinator.state, "unsupported");
});

test("missing Web Locks capability fails closed without creating a writable owner", async () => {
  const coordinator = new SessionLockCoordinator(null);
  assert.equal(await coordinator.acquire(), false);
  assert.equal(coordinator.state, "unsupported");
});

test("missing Web Audio API leaves sound playback as a harmless no-op", () => {
  const game = Object.create(Game.prototype);
  game.isMuted = false;
  game.audioContext = null;
  const originalAudioContext = sandbox.window.AudioContext;
  const originalWebkitAudioContext = sandbox.window.webkitAudioContext;
  delete sandbox.window.AudioContext;
  delete sandbox.window.webkitAudioContext;
  try {
    assert.doesNotThrow(() => game.playSound("merge"));
    assert.equal(game.audioContext, null);
  } finally {
    sandbox.window.AudioContext = originalAudioContext;
    sandbox.window.webkitAudioContext = originalWebkitAudioContext;
  }
});

test("client identity generation falls back when crypto.randomUUID is unavailable", () => {
  const game = Object.create(Game.prototype);
  const values = new Map();
  game.storageGet = (key) => values.get(key) ?? null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const originalCrypto = sandbox.window.crypto;
  delete sandbox.window.crypto;
  try {
    const id = game.getOrCreateClientId();
    assert.match(id, /^web-[0-9a-f]+$/);
    assert.equal(values.get("remix2048_client_id"), id);
  } finally {
    sandbox.window.crypto = originalCrypto;
  }
});

test("Phase 58: concurrent ownership initialization is coalesced into one writable owner", async () => {
  let held = false;
  let requests = 0;
  const lockManager = {
    request(name, options, callback) {
      requests += 1;
      assert.equal(name, "remix2048-active-session-v1");
      assert.equal(options.ifAvailable, true);
      if (held) return Promise.resolve().then(() => callback(null));
      held = true;
      return Promise.resolve(callback({ name })).then(() => { held = false; });
    }
  };
  const originalLocks = sandbox.navigator.locks;
  sandbox.navigator.locks = lockManager;
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    ownershipInitGeneration: 0,
    ownershipInitializationPromise: null,
    sessionCoordinator: null,
    sessionOwnershipChannel: null,
    sessionOwnershipNotice: null,
    sessionOwnership: "pending",
    sessionRecoveryBlocked: false,
    showSessionOwnershipNotice() {},
    createSessionOwnerId() { return "phase58-owner"; },
    recoverPendingRoundCompletion() { return true; },
    restoreActiveSession() { return true; },
    publishSessionPreview() { return true; },
    bindStorageOwnershipListener() { return true; }
  });

  try {
    const firstInitialization = game.initializeSessionOwnership();
    const secondInitialization = game.initializeSessionOwnership();
    assert.equal(firstInitialization, secondInitialization);
    await Promise.all([firstInitialization, secondInitialization]);

    assert.equal(game.ownershipInitGeneration, 1);
    assert.equal(requests, 1, "only one Web Lock request should be issued");
    assert.equal(game.sessionOwnership, "owner");
    assert.equal(held, true, "the active initialization must retain the Web Lock");
    assert.equal(game.sessionRecoveryBlocked, false);
  } finally {
    if (game.sessionCoordinator) game.sessionCoordinator.release();
    sandbox.navigator.locks = originalLocks;
  }
});



// Phase 38 — persistence and recovery stress tests.

function makePhase38StressGame(initialEntries = []) {
  const values = new Map(initialEntries);
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.sessionOwnership = "owner";
  game.sessionRecoveryBlocked = false;
  game.showSessionOwnershipNotice = () => {};
  game.toast = () => {};
  game.playSound = () => {};
  game.storageGet = (key) => {
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = (key, value) => {
    values.set(key, String(value));
    return true;
  };
  game.storageRemove = (key) => {
    values.delete(key);
    return true;
  };
  return { game, values };
}

function makePhase38Completion(id, score = 10) {
  return {
    id,
    at: "2026-11-29T12:00:00.000Z",
    score,
    mode: "Classic",
    size: 4,
    moves: 3,
    highestTile: 8,
    bestCombo: 1,
    merges: 2,
    tasksCompleted: 0
  };
}

test("Phase 38: repeated completion cycles remain idempotent and retain bounded history", () => {
  const { game } = makePhase38StressGame();
  for (let index = 1; index <= 35; index += 1) {
    const completion = makePhase38Completion("stress-round-" + index, index * 10);
    assert.equal(game.recordLocalProgress(completion), true);
    if (index % 3 === 0) assert.equal(game.recordLocalProgress(completion), true);
  }

  const progress = game.readUnifiedProgress();
  assert.equal(progress.stats.games, 35);
  assert.equal(progress.history.length, 20);
  assert.equal(progress.history[0].score, 350);
  assert.equal(progress.history[19].score, 160);
  assert.equal(progress.completedRoundIds.length, 35);
  assert.equal(new Set(progress.completedRoundIds).size, 35);
});

test("Phase 38: completion ledger retains the newest 500 IDs and exposes its documented replay horizon", () => {
  const { game } = makePhase38StressGame();
  for (let index = 0; index <= 500; index += 1) {
    assert.equal(game.recordLocalProgress(makePhase38Completion("bounded-round-" + index, index)), true);
  }

  let progress = game.readUnifiedProgress();
  assert.equal(progress.stats.games, 501);
  assert.equal(progress.completedRoundIds.length, 500);
  assert.equal(progress.completedRoundIds[0], "bounded-round-1");
  assert.equal(progress.completedRoundIds[499], "bounded-round-500");
  assert.equal(progress.history.length, 20);

  // Idempotency is intentionally bounded: an ID pruned after 500 later rounds
  // can no longer be recognized if an extremely stale journal is replayed.
  assert.equal(game.recordLocalProgress(makePhase38Completion("bounded-round-0", 0)), true);
  progress = game.readUnifiedProgress();
  assert.equal(progress.stats.games, 502);
  assert.equal(progress.completedRoundIds.at(-1), "bounded-round-0");
  assert.equal(progress.completedRoundIds.length, 500);
});

test("Phase 38: duplicate completion is checked against the highest conflicting envelope revision", () => {
  const { game, values } = makePhase38StressGame();
  const lower = makeProgressEnvelopeForTest(game, 7, 4, []);
  const higher = makeProgressEnvelopeForTest(game, 8, 5, ["conflict-already-committed"]);
  values.set("remix2048_progress_v2", lower);
  values.set("remix2048_progress_v2_backup", higher);
  const originalPrimary = values.get("remix2048_progress_v2");
  const originalBackup = values.get("remix2048_progress_v2_backup");
  let writes = 0;
  game.storageSet = () => { writes += 1; return true; };

  assert.equal(game.recordLocalProgress(makePhase38Completion("conflict-already-committed")), true);
  assert.equal(game.readUnifiedProgress().stats.games, 5);
  assert.equal(values.get("remix2048_progress_v2"), originalPrimary);
  assert.equal(values.get("remix2048_progress_v2_backup"), originalBackup);
  assert.equal(writes, 0);
});

test("Phase 38: checksum-corrupt primary falls back to a valid backup for duplicate detection", () => {
  const { game, values } = makePhase38StressGame();
  const validBackup = makeProgressEnvelopeForTest(game, 11, 9, ["backup-duplicate"]);
  const parsed = JSON.parse(makeProgressEnvelopeForTest(game, 10, 8, []));
  parsed.checksum = "invalid-checksum";
  values.set("remix2048_progress_v2", JSON.stringify(parsed));
  values.set("remix2048_progress_v2_backup", validBackup);

  assert.equal(game.recordLocalProgress(makePhase38Completion("backup-duplicate")), true);
  assert.equal(game.readUnifiedProgress().stats.games, 9);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup")).revision, 11);
});

test("Phase 38: two corrupt canonical copies preserve legacy salvage but block automatic migration", () => {
  const legacyHistory = Array.from({ length: 25 }, (_, index) => ({
    at: "2026-11-" + String(29 - Math.floor(index / 24)).padStart(2, "0") + "T10:00:00.000Z",
    score: index,
    mode: "Classic",
    size: 4,
    moves: index,
    highestTile: 8,
    bestCombo: 1,
    merges: 1,
    tasksCompleted: 0
  }));
  const { game, values } = makePhase38StressGame([
    ["remix2048_progress_v2", "{broken-primary"],
    ["remix2048_progress_v2_backup", "{broken-backup"],
    ["remix2048_stats_v1", JSON.stringify({
      games: 7, totalMoves: 70, bestScore: 100, bestTile: 32,
      totalScore: 400, bestCombo: 2, totalMerges: 20
    })],
    ["remix2048_history_v1", JSON.stringify(legacyHistory)],
    ["remix2048_achievements_v1", "[]"],
    ["remix2048_pending_completion_v1", JSON.stringify(makePhase38Completion("legacy-recovery", 50))]
  ]);

  const originalPrimary = values.get("remix2048_progress_v2");
  const originalBackup = values.get("remix2048_progress_v2_backup");
  const originalJournal = values.get("remix2048_pending_completion_v1");
  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
  assert.equal(game.getLocalStats().games, 7, "legacy statistics remain available as degraded salvage");
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_progress_v2"), originalPrimary);
  assert.equal(values.get("remix2048_progress_v2_backup"), originalBackup);
  assert.equal(values.get("remix2048_pending_completion_v1"), originalJournal);
});

test("Phase 38: simultaneous canonical read failures preserve the journal and all active saves", () => {
  const completion = makePhase38Completion("simultaneous-read-fault");
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  let writes = 0;
  let removals = 0;
  game.storageGet = (key) => {
    if (key === "remix2048_progress_v2" || key === "remix2048_progress_v2_backup") {
      game.lastStorageReadSucceeded = false;
      return null;
    }
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = () => { writes += 1; return false; };
  game.storageRemove = () => { removals += 1; return false; };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.get("remix2048_active_session_v1"), "active-primary");
  assert.equal(values.get("remix2048_active_session_backup_v1"), "active-backup");
  assert.equal(writes, 0);
  assert.equal(removals, 0);
});

test("Phase 38: simultaneous backup and primary write failures preserve the canonical record and journal", () => {
  const seedGame = gamePlaceholderForPhase38();
  const original = makeProgressEnvelopeForTest(seedGame, 12, 6);
  const { game, values } = makePhase38StressGame([
    ["remix2048_progress_v2", original],
    ["remix2048_pending_completion_v1", JSON.stringify(makePhase38Completion("simultaneous-write-fault"))],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  let primaryWriteAttempts = 0;
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") return false;
    if (key === "remix2048_progress_v2") primaryWriteAttempts += 1;
    return false;
  };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_progress_v2"), original);
  assert.equal(values.has("remix2048_progress_v2_backup"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.get("remix2048_active_session_v1"), "active-primary");
  assert.equal(values.get("remix2048_active_session_backup_v1"), "active-backup");
  assert.equal(primaryWriteAttempts, 0);
});

test("Phase 38: staged active-save and journal cleanup faults recover across repeated retries exactly once", () => {
  const completion = makePhase38Completion("staged-cleanup-retry");
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  let denyBackupRemovalOnce = true;
  let denyJournalRemovalOnce = true;
  game.storageRemove = (key) => {
    if (key === "remix2048_active_session_backup_v1" && denyBackupRemovalOnce) {
      denyBackupRemovalOnce = false;
      return false;
    }
    if (key === "remix2048_pending_completion_v1" && denyJournalRemovalOnce) {
      denyJournalRemovalOnce = false;
      return false;
    }
    values.delete(key);
    return true;
  };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.has("remix2048_active_session_backup_v1"), true);

  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);

  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), true);
  const progress = game.readUnifiedProgress();
  assert.equal(progress.stats.games, 1);
  assert.equal(progress.completedRoundIds.filter((id) => id === completion.id).length, 1);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});

test("Phase 38: observer cannot call persistence mutators directly", () => {
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", "pending"],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  game.sessionOwnership = "observer";
  let reads = 0, writes = 0, removals = 0;
  game.storageGet = () => { reads += 1; return "unexpected"; };
  game.storageSet = () => { writes += 1; return true; };
  game.storageRemove = () => { removals += 1; return true; };
  const payload = {
    stats: { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [], achievements: [], completedRoundIds: []
  };

  assert.equal(game.recordLocalProgress(makePhase38Completion("observer-call")), false);
  assert.equal(game.commitUnifiedProgress(payload), false);
  assert.equal(game.clearActiveSessionSaves(), false);
  assert.equal(game.removePendingCompletionJournal(), false);
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  assert.equal(removals, 0);
  assert.equal(values.get("remix2048_active_session_v1"), "active-primary");
});

test("Phase 38: recovery-blocked owner cannot call persistence mutators directly", () => {
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", "pending"],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  game.sessionRecoveryBlocked = true;
  let reads = 0, writes = 0, removals = 0;
  game.storageGet = () => { reads += 1; return "unexpected"; };
  game.storageSet = () => { writes += 1; return true; };
  game.storageRemove = () => { removals += 1; return true; };
  const payload = {
    stats: { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
    history: [], achievements: [], completedRoundIds: []
  };

  assert.equal(game.recordLocalProgress(makePhase38Completion("blocked-call")), false);
  assert.equal(game.commitUnifiedProgress(payload), false);
  assert.equal(game.clearActiveSessionSaves(), false);
  assert.equal(game.removePendingCompletionJournal(), false);
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  assert.equal(removals, 0);
  assert.equal(values.get("remix2048_active_session_backup_v1"), "active-backup");
});

function gamePlaceholderForPhase38() {
  return Object.create(Game.prototype);
}


test("Phase 38 follow-up: API resolution defaults to local-only without an explicit endpoint", () => {
  const game = Object.create(Game.prototype);
  const originalLocation = sandbox.window.location;
  const originalApiBase = sandbox.window.REMIX2048_API_BASE;
  sandbox.window.location = { search: "" };
  sandbox.window.REMIX2048_API_BASE = "";
  game.storageGet = () => null;
  try {
    assert.equal(game.resolveApiBase(), "");
  } finally {
    sandbox.window.location = originalLocation;
    sandbox.window.REMIX2048_API_BASE = originalApiBase;
  }
});

test("Phase 38 follow-up: local-only mode skips all remote leaderboard requests", async () => {
  const game = Object.create(Game.prototype);
  game.apiBase = "";
  let requests = 0;
  let status = "";
  let renders = 0;
  const originalFetch = sandbox.fetch;
  sandbox.fetch = () => {
    requests += 1;
    throw new Error("remote request must remain disabled");
  };
  game.setCloudStatus = (message) => { status = message; };
  game.renderLeaderboard = () => { renders += 1; };
  try {
    await game.refreshOnlineLeaderboards(true);
    await game.submitOnlineScore({ score: 100 });
    assert.deepEqual(Array.from(await game.fetchCloudBoard("all")), []);
    assert.equal(requests, 0);
    assert.equal(status, "local only");
    assert.equal(renders, 1);
  } finally {
    if (originalFetch === undefined) delete sandbox.fetch;
    else sandbox.fetch = originalFetch;
  }
});


test("Phase 39: the document includes a non-interactive decorative theme scene", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /class="theme-scene" aria-hidden="true"/);
  for (const ornament of ["scene-orb-one", "scene-orb-two", "scene-accent-one", "scene-accent-two"]) {
    assert.match(html, new RegExp('class="[^"]*' + ornament + '[^"]*"'));
  }
});

test("Phase 39: every theme has its own environment, board material and tile surface", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  for (const theme of ["candy", "ocean", "forest", "sunset", "neon"]) {
    assert.ok(css.includes('html[data-theme="' + theme + '"] body'), theme + " environment background");
    assert.ok(css.includes('html[data-theme="' + theme + '"] .scene-orb-one'), theme + " scenery");
    assert.ok(css.includes('html[data-theme="' + theme + '"] .board'), theme + " board material");
    assert.ok(css.includes('html[data-theme="' + theme + '"] .cell[data-value]'), theme + " tile material");
    assert.ok(css.includes('html[data-theme="' + theme + '"] .cell.tile-merge'), theme + " merge animation");
    assert.ok(css.includes('html[data-theme="' + theme + '"] .cell.tile-spawn'), theme + " spawn animation");
  }
});

test("Phase 39: theme scenery is decorative and does not capture pointer input", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  assert.match(css, /\.theme-scene\s*\{[^}]*pointer-events:\s*none/s);
  assert.match(css, /\.theme-scene\s*\{[^}]*z-index:\s*0/s);
});


test("Phase 40: each theme selects a distinct synthesized sound profile", () => {
  const originalAudioContext = sandbox.window.AudioContext;
  const originalWebkitAudioContext = sandbox.window.webkitAudioContext;
  const captured = [];
  class FakeAudioContext {
    constructor() {
      this.state = "running";
      this.currentTime = 10;
      this.destination = {};
      this.oscillators = [];
      captured.push(this);
    }
    resume() { return Promise.resolve(); }
    createOscillator() {
      const oscillator = {
        type: "",
        frequency: { setValueAtTime(value, time) { oscillator.frequencyValue = value; oscillator.frequencyTime = time; } },
        connect() {},
        start(time) { oscillator.startTime = time; },
        stop(time) { oscillator.stopTime = time; }
      };
      this.oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      const gain = {
        gain: {
          setValueAtTime(value, time) { gain.initial = { value, time }; },
          exponentialRampToValueAtTime(value, time) {
            if (!gain.ramps) gain.ramps = [];
            gain.ramps.push({ value, time });
          }
        },
        connect() {}
      };
      return gain;
    }
  }

  sandbox.window.AudioContext = FakeAudioContext;
  sandbox.window.webkitAudioContext = undefined;
  try {
    const cases = [
      { theme: "candy", type: "triangle", semitones: 2, spacing: 0.062, duration: 0.115, volume: 0.055 },
      { theme: "ocean", type: "sine", semitones: -5, spacing: 0.105, duration: 0.190, volume: 0.040 },
      { theme: "forest", type: "triangle", semitones: -2, spacing: 0.085, duration: 0.155, volume: 0.046 },
      { theme: "sunset", type: "sine", semitones: 4, spacing: 0.092, duration: 0.170, volume: 0.044 },
      { theme: "neon", type: "square", semitones: 7, spacing: 0.045, duration: 0.095, volume: 0.028 }
    ];

    cases.forEach((profile, index) => {
      const game = Object.create(Game.prototype);
      game.isMuted = false;
      game.audioContext = null;
      game.themes = ["candy", "ocean", "forest", "sunset", "neon"];
      game.themeIndex = index;
      game.playSound("merge");
      const context = captured[index];
      assert.equal(context.oscillators.length, 2, profile.theme + " note count");
      const first = context.oscillators[0];
      const second = context.oscillators[1];
      assert.equal(first.type, profile.type, profile.theme + " oscillator timbre");
      assert.ok(Math.abs(first.frequencyValue - 520 * Math.pow(2, profile.semitones / 12)) < 0.000001,
        profile.theme + " pitch register");
      assert.ok(Math.abs(second.startTime - first.startTime - profile.spacing) < 0.000001,
        profile.theme + " rhythm spacing");
      assert.ok(Math.abs(first.stopTime - first.startTime - profile.duration - 0.008) < 0.000001,
        profile.theme + " note duration");
    });
  } finally {
    sandbox.window.AudioContext = originalAudioContext;
    sandbox.window.webkitAudioContext = originalWebkitAudioContext;
  }
});

test("Phase 40: theme sound profiles respect mute and missing Web Audio", () => {
  const originalAudioContext = sandbox.window.AudioContext;
  const game = Object.create(Game.prototype);
  game.isMuted = true;
  game.audioContext = null;
  game.themes = ["candy", "ocean", "forest", "sunset", "neon"];
  game.themeIndex = 4;
  try {
    sandbox.window.AudioContext = class { constructor() { throw new Error("muted sound must not initialize audio"); } };
    assert.doesNotThrow(() => game.playSound("merge"));
    game.isMuted = false;
    sandbox.window.AudioContext = undefined;
    sandbox.window.webkitAudioContext = undefined;
    assert.doesNotThrow(() => game.playSound("merge"));
  } finally {
    sandbox.window.AudioContext = originalAudioContext;
  }
});


test("Phase 41: every theme has a distinct high-value tile progression and 2048 finish", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  for (const theme of ["candy", "ocean", "forest", "sunset", "neon"]) {
    for (const value of ["128", "256", "512", "1024", "2048"]) {
      assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\] \\.cell\\[data-value="' + value + '"\\]'),
        theme + " high-value tile " + value);
    }
    assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\] \\.result-card'));
    assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\] \\.result-score'));
    assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\] \\.achievement\\.unlocked'));
    assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\] \\.toast'));
  }
});

test("Phase 41: small-screen result surfaces respect viewport and safe-area constraints", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  assert.match(css, /\.result-card\s*\{[^}]*max-height:\s*calc\(100vh\s*-\s*40px\)/s);
  assert.match(css, /\.modal\s*\{[^}]*safe-area-inset-top/s);
  assert.match(css, /@media\s*\(max-width:\s*620px\)[\s\S]*?\.result-card\s*\{[^}]*100dvh/s);
  assert.match(css, /@media\s*\(max-width:\s*360px\)[\s\S]*?\.hud\s*\{[^}]*repeat\(2,minmax\(0,1fr\)\)/s);
});

test("Phase 41: reduced-motion preference suppresses result and feedback animation", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.result-card,.modal,.toast,.stat-combo,.achievement,.cell\[data-value\]\s*\{[^}]*animation:\s*none\s*!important/s);
});


test("Phase 42: secondary text and task status colors meet WCAG AA contrast", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  const themes = [
    ["candy", "#75616d", "#fff8f2"],
    ["ocean", "#4c6d7b", "#effaff"],
    ["forest", "#5c7055", "#f4f8ee"],
    ["sunset", "#805c64", "#fff5ef"],
    ["neon", "#a1a8ce", "#101326"]
  ];
  const luminance = (hex) => {
    const channels = hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255);
    const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const ratio = (a, b) => {
    const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  for (const [theme, foreground, background] of themes) {
    assert.ok(ratio(foreground, background) >= 4.5, theme + " secondary text contrast");
    assert.match(css, new RegExp('html\\[data-theme="' + theme + '"\\]'));
  }
  assert.ok(ratio("#356c42", "#fff8f2") >= 4.5, "completed task contrast");
  assert.ok(ratio("#984444", "#fff8f2") >= 4.5, "failed task contrast");
});

test("Phase 42: board tiles expose values, coordinates and frozen state to assistive technology", () => {
  const game = Object.create(Game.prototype);
  assert.equal(game.getCellAccessibleLabel(0, 0, 1, false), "Empty cell, row 1, column 2");
  assert.equal(game.getCellAccessibleLabel(8, 2, 3, false), "8 tile, row 3, column 4");
  assert.equal(game.getCellAccessibleLabel(16, 1, 0, true), "16 tile, row 2, column 1, frozen");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /id="board" class="board" role="group"[^>]*aria-describedby="boardKeyboardHint"/);
  assert.match(html, /id="boardKeyboardHint"/);
});

test("Phase 42: game-over dialog declares its accessible name, description and hidden state", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const app = fs.readFileSync(appPath, "utf8");
  assert.match(html, /role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="gameOverTitle" aria-describedby="finalReason"/);
  assert.match(app, /this\.refs\.main\.inert = true/);
  assert.match(app, /this\.refs\.main\.inert = false/);
  assert.match(app, /this\.refs\.gameOverModal\.setAttribute\("aria-hidden", "false"\)/);
  assert.match(app, /this\.refs\.gameOverModal\.addEventListener\("keydown"/);
  assert.match(app, /event\.key === "Escape"/);
});

test("Phase 59: restarting from the result dialog returns keyboard focus to the board", () => {
  const game = Object.create(Game.prototype);
  let focused = false;
  Object.assign(game, {
    modeName: "Classic",
    size: 4,
    timeLimit: 120,
    stepsLimit: 30,
    refs: {
      gridSize: { value: "4" },
      gameOverModal: {
        classList: { contains: (name) => name === "hidden" ? false : false, add() {} },
        setAttribute() {}
      },
      main: { inert: true },
      pauseMask: { classList: { add() {} } },
      board: { focus() { focused = true; } }
    },
    milestonesReached: new Set(),
    canMutateSession: () => true,
    stopTimer() {},
    resetRng() {},
    generateTasks() {},
    spawnNewTile() {},
    createBoard() {},
    renderAll() {},
    refreshOnlineLeaderboards() {}
  });

  game.restartGame();
  assert.equal(game.refs.main.inert, false);
  assert.equal(focused, true);
});

test("Phase 59: a fresh round does not steal focus from the page on initial startup", () => {
  const game = Object.create(Game.prototype);
  let focused = false;
  Object.assign(game, {
    modeName: "Classic",
    size: 4,
    timeLimit: 120,
    stepsLimit: 30,
    refs: {
      gridSize: { value: "4" },
      gameOverModal: {
        classList: { contains: (name) => name === "hidden", add() {} },
        setAttribute() {},
        classListAdd: undefined
      },
      main: { inert: false },
      pauseMask: { classList: { add() {} } },
      board: { focus() { focused = true; } }
    },
    milestonesReached: new Set(),
    canMutateSession: () => true,
    stopTimer() {},
    resetRng() {},
    generateTasks() {},
    spawnNewTile() {},
    createBoard() {},
    renderAll() {},
    refreshOnlineLeaderboards() {}
  });

  game.restartGame();
  assert.equal(focused, false);
});

test("Phase 42: interactive tile and game controls expose accessible state", () => {
  const app = fs.readFileSync(appPath, "utf8");
  assert.match(app, /node\.setAttribute\("aria-label", this\.getCellAccessibleLabel/);
  assert.match(app, /this\.refs\.pauseBtn\.setAttribute\("aria-pressed"/);
  assert.match(app, /this\.refs\.hammerBtn\.setAttribute\("aria-pressed"/);
  assert.match(app, /this\.refs\.freezeBtn\.setAttribute\("aria-pressed"/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), /id="score" aria-live="polite"/);
});


test("Phase 43: reduced-motion detection safely degrades when matchMedia is absent or throws", () => {
  const original = sandbox.window.matchMedia;
  try {
    sandbox.window.matchMedia = undefined;
    assert.equal(sandbox.__prefersReducedMotion(), false);
    sandbox.window.matchMedia = () => { throw new Error("media query unavailable"); };
    assert.equal(sandbox.__prefersReducedMotion(), false);
    sandbox.window.matchMedia = () => ({ matches: true });
    assert.equal(sandbox.__prefersReducedMotion(), true);
    sandbox.window.matchMedia = () => ({ matches: false });
    assert.equal(sandbox.__prefersReducedMotion(), false);
  } finally {
    sandbox.window.matchMedia = original;
  }
});

test("Phase 43: missing reduced-motion support does not prevent the animation policy from resolving", () => {
  const original = sandbox.window.matchMedia;
  try {
    sandbox.window.matchMedia = undefined;
    assert.doesNotThrow(() => sandbox.__prefersReducedMotion());
  } finally {
    sandbox.window.matchMedia = original;
  }
});

test("Phase 43: Web Audio resume failures and non-Promise return values are contained", () => {
  const originalAudioContext = sandbox.window.AudioContext;
  const originalWebkitAudioContext = sandbox.window.webkitAudioContext;
  class FakeAudioContext {
    constructor(resumeBehavior) {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
      this.resume = resumeBehavior;
    }
    createOscillator() {
      return {
        type: "",
        frequency: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {}
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}
      };
    }
  }
  const game = Object.create(Game.prototype);
  game.isMuted = false;
  game.themes = ["candy"];
  game.themeIndex = 0;
  try {
    game.audioContext = new FakeAudioContext(() => { throw new Error("resume denied"); });
    assert.doesNotThrow(() => game.playSound("merge"));
    game.audioContext = new FakeAudioContext(() => undefined);
    assert.doesNotThrow(() => game.playSound("merge"));
  } finally {
    sandbox.window.AudioContext = originalAudioContext;
    sandbox.window.webkitAudioContext = originalWebkitAudioContext;
  }
});


test("Phase 49: pending or observer sessions reject mode changes without mutating game state", () => {
  for (const ownership of ["pending", "observer", "unsupported"]) {
    const game = Object.create(Game.prototype);
    game.sessionOwnership = ownership;
    game.sessionRecoveryBlocked = false;
    game.modeName = "Classic";
    game.size = 4;
    game.refs = {
      mode: { value: "Timed" },
      gridSize: { value: "6" }
    };
    let restarts = 0;
    game.restartGame = () => { restarts += 1; };

    game.changeMode();
    assert.equal(game.modeName, "Classic", ownership + " must not change modeName");
    assert.equal(game.refs.mode.value, "Classic", ownership + " mode selector is restored");
    assert.equal(game.refs.gridSize.value, "4", ownership + " size selector is restored");
    assert.equal(restarts, 0, ownership + " must not restart a game");
  }
});

test("Phase 49: pending or observer sessions reject size changes and restore the authoritative size", () => {
  for (const ownership of ["pending", "observer", "unsupported"]) {
    const game = Object.create(Game.prototype);
    game.sessionOwnership = ownership;
    game.sessionRecoveryBlocked = false;
    game.size = 5;
    game.refs = { gridSize: { value: "6" } };
    let restarts = 0;
    game.restartGame = () => { restarts += 1; };

    game.changeSize();
    assert.equal(game.size, 5, ownership + " must preserve the active size");
    assert.equal(game.refs.gridSize.value, "5", ownership + " size selector is restored");
    assert.equal(restarts, 0, ownership + " must not restart a game");
  }
});

test("Phase 49: an owning session can still change mode and size", () => {
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "owner";
  game.sessionRecoveryBlocked = false;
  game.modeName = "Classic";
  game.size = 4;
  game.refs = { mode: { value: "Timed" }, gridSize: { value: "5" } };
  let restarts = 0;
  game.restartGame = () => { restarts += 1; };

  game.changeMode();
  assert.equal(game.modeName, "Timed");
  assert.equal(restarts, 1);
  game.changeSize();
  assert.equal(restarts, 2);
});

// Phase 50 — session lifecycle and recovery stress audit.

test("Phase 50: Web Lock ownership remains exclusive across 32 rapid handoff rounds", async () => {
  let held = false;
  let acquisitions = 0;
  const lockManager = {
    request(name, options, callback) {
      assert.equal(name, "remix2048-active-session-v1");
      assert.equal(options.mode, "exclusive");
      assert.equal(options.ifAvailable, true);
      const lock = held ? null : { name };
      if (lock) {
        held = true;
        acquisitions += 1;
      }
      return Promise.resolve().then(() => callback(lock)).finally(() => {
        if (lock) held = false;
      });
    }
  };

  for (let round = 0; round < 32; round += 1) {
    const contenders = Array.from({ length: 8 }, () => new SessionLockCoordinator(lockManager));
    const results = await Promise.all(contenders.map((coordinator) => coordinator.acquire()));
    assert.equal(results.filter(Boolean).length, 1, `round ${round} must have exactly one owner`);
    const ownerIndex = results.findIndex(Boolean);
    assert.equal(contenders[ownerIndex].state, "owner");
    assert.ok(results.every((owned, index) =>
      owned ? contenders[index].state === "owner" : contenders[index].state === "observer"
    ));
    assert.equal(contenders[ownerIndex].release(), true);
    await contenders[ownerIndex].requestPromise;
    assert.equal(held, false, `round ${round} must release its lock`);
  }

  assert.equal(acquisitions, 32);
});

test("Phase 50: a released coordinator can reacquire after a complete lock handoff", async () => {
  let held = false;
  const lockManager = {
    request(name, options, callback) {
      const lock = held ? null : { name };
      if (lock) held = true;
      return Promise.resolve().then(() => callback(lock)).finally(() => {
        if (lock) held = false;
      });
    }
  };
  const coordinator = new SessionLockCoordinator(lockManager);

  assert.equal(await coordinator.acquire(), true);
  assert.equal(coordinator.release(), true);
  await coordinator.requestPromise;
  assert.equal(coordinator.state, "released");

  assert.equal(await coordinator.acquire(), true);
  assert.equal(coordinator.state, "owner");
  assert.equal(coordinator.release(), true);
  await coordinator.requestPromise;
  assert.equal(held, false);
});

test("Phase 50: pagehide releases ownership even when the final persistence attempt fails", () => {
  const game = Object.create(Game.prototype);
  let released = 0;
  let announcements = 0;
  Object.assign(game, {
    sessionOwnership: "owner",
    sessionOwnerId: "owner-save-failure",
    ownershipInitGeneration: 4,
    sessionCoordinator: { release() { released += 1; } },
    sessionOwnershipChannel: { postMessage(message) {
      assert.equal(message.type, "owner-releasing");
      announcements += 1;
    } },
    persistBeforeSuspension() { return false; }
  });

  assert.equal(game.handlePageHide(), true);
  assert.equal(released, 1, "the browser lifecycle must not retain a lock after pagehide");
  assert.equal(announcements, 1);
  assert.equal(game.sessionOwnership, "released");
  assert.equal(game.ownershipInitGeneration, 5);
});

test("Phase 50: Timed mode reconciles a long system-sleep gap against its absolute deadline", () => {
  const originalNow = Date.now;
  let now = originalNow();
  Date.now = () => now;
  try {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      sessionOwnership: "owner",
      sessionRecoveryBlocked: false,
      modeName: "Timed",
      isPaused: false,
      gameOver: false,
      timerDeadline: now + 90 * 1000,
      remainingTime: 90,
      renderModeStatus() {},
      publishSessionPreview() {},
      endGame(reason) { this.gameOver = true; this.endReason = reason; }
    });

    now += 3 * 60 * 60 * 1000;
    game.syncTimedClock();
    assert.equal(game.remainingTime, 0);
    assert.equal(game.gameOver, true);
    assert.equal(game.endReason, "Time is up");
  } finally {
    Date.now = originalNow;
  }
});

// Phase 51 — persistence fault injection at each completion commit boundary.

test("Phase 51: primary progression write failure after successful backup preservation keeps journal and active saves", () => {
  const completion = makePhase38Completion("phase51-primary-write-failure");
  const seed = gamePlaceholderForPhase38();
  const original = makeProgressEnvelopeForTest(seed, 6, 3);
  const { game, values } = makePhase38StressGame([
    ["remix2048_progress_v2", original],
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2") return false;
    values.set(key, String(value));
    return true;
  };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(values.get("remix2048_progress_v2"), original);
  assert.equal(values.get("remix2048_progress_v2_backup"), original);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);
  assert.equal(values.get("remix2048_active_session_v1"), "active-primary");
  assert.equal(values.get("remix2048_active_session_backup_v1"), "active-backup");
  assert.equal(game.readUnifiedProgress().stats.games, 3);
});

test("Phase 51: journal removal that reports success but leaves bytes blocks recovery", () => {
  const completion = makePhase38Completion("phase51-silent-journal-remove");
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  game.storageRemove = (key) => {
    if (key === "remix2048_pending_completion_v1") return true;
    values.delete(key);
    return true;
  };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.sessionRecoveryBlocked, true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);

  game.sessionRecoveryBlocked = false;
  game.storageRemove = (key) => { values.delete(key); return true; };
  assert.equal(game.recoverPendingRoundCompletion(), true);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  assert.equal(game.readUnifiedProgress().completedRoundIds.filter((id) => id === completion.id).length, 1);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
});

test("Phase 51: three restart-equivalent recovery attempts commit one completion exactly once", () => {
  const completion = makePhase38Completion("phase51-three-restarts");
  const { game, values } = makePhase38StressGame([
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "active-primary"],
    ["remix2048_active_session_backup_v1", "active-backup"]
  ]);
  let denyJournalRemoval = true;
  game.storageRemove = (key) => {
    if (key === "remix2048_pending_completion_v1" && denyJournalRemoval) return false;
    values.delete(key);
    return true;
  };

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(game.readUnifiedProgress().stats.games, 1);
  denyJournalRemoval = false;
  game.sessionRecoveryBlocked = false;
  assert.equal(game.recoverPendingRoundCompletion(), true);

  const progress = game.readUnifiedProgress();
  assert.equal(progress.stats.games, 1);
  assert.equal(progress.completedRoundIds.filter((id) => id === completion.id).length, 1);
  assert.equal(values.has("remix2048_pending_completion_v1"), false);
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);
});

test("Phase 52: maximum retained progression payload remains explicitly bounded", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  const stats = {
    games: Number.MAX_SAFE_INTEGER,
    totalMoves: Number.MAX_SAFE_INTEGER,
    bestScore: Number.MAX_SAFE_INTEGER,
    bestTile: Number.MAX_SAFE_INTEGER,
    totalScore: Number.MAX_SAFE_INTEGER,
    bestCombo: Number.MAX_SAFE_INTEGER,
    totalMerges: Number.MAX_SAFE_INTEGER
  };
  const history = Array.from({ length: 20 }, (_, index) => ({
    at: "2026-11-30T12:34:56.789Z",
    score: Number.MAX_SAFE_INTEGER,
    mode: "Classic",
    size: 6,
    moves: Number.MAX_SAFE_INTEGER,
    highestTile: Number.MAX_SAFE_INTEGER,
    bestCombo: Number.MAX_SAFE_INTEGER,
    merges: Number.MAX_SAFE_INTEGER,
    tasksCompleted: Number.MAX_SAFE_INTEGER
  }));
  const completedRoundIds = Array.from({ length: 500 }, (_, index) =>
    String(index).padStart(3, "0") + "-" + "x".repeat(124)
  );
  const payload = { stats, history, achievements: [], completedRoundIds };
  assert.equal(game.validateProgressPayload(payload), true);

  const envelope = {
    version: 2,
    revision: Number.MAX_SAFE_INTEGER,
    checksum: game.checksumProgressPayload(payload),
    data: payload
  };
  const serialized = JSON.stringify(envelope);
  assert.ok(serialized.length < 80000, "maximum retained envelope should remain below 80,000 UTF-16 code units");
  assert.equal(game.parseUnifiedProgress(serialized).data.completedRoundIds.length, 500);
});

test("Phase 52: progression rejects records beyond each retention boundary", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  const stats = {
    games: 0, totalMoves: 0, bestScore: 0, bestTile: 0,
    totalScore: 0, bestCombo: 0, totalMerges: 0
  };
  const base = { stats, history: [], achievements: [], completedRoundIds: [] };

  assert.equal(game.validateProgressPayload({
    ...base,
    history: Array.from({ length: 21 }, () => ({
      at: "2026-11-30T12:00:00.000Z", score: 0, mode: "Classic", size: 4,
      moves: 0, highestTile: 0, bestCombo: 0, merges: 0, tasksCompleted: 0
    }))
  }), false);
  assert.equal(game.validateProgressPayload({
    ...base,
    completedRoundIds: Array.from({ length: 501 }, (_, index) => "round-" + index)
  }), false);
  assert.equal(game.validateProgressPayload({
    ...base,
    completedRoundIds: ["x".repeat(129)]
  }), false);
});


test("Phase 60: pause overlay visibility is mirrored into the accessibility tree", () => {
  const classes = new Set(["hidden"]);
  const attributes = {};
  const game = Object.create(Game.prototype);
  game.refs = {
    pauseMask: {
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); }
      },
      setAttribute(name, value) { attributes[name] = value; }
    }
  };

  game.setPauseMaskVisible(true);
  assert.equal(classes.has("hidden"), false);
  assert.equal(attributes["aria-hidden"], "false");

  game.setPauseMaskVisible(false);
  assert.equal(classes.has("hidden"), true);
  assert.equal(attributes["aria-hidden"], "true");
});

test("Phase 60: pause overlay starts hidden from assistive technology and narrow layouts can wrap", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  assert.match(html, /id="pauseMask" class="pause-mask hidden" aria-hidden="true"/);
  assert.match(css, /input:focus-visible\s*\{[^}]*outline:/s);
  assert.match(css, /@media\s*\(max-width:390px\)\s*\{[^}]*\.topbar\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.match(css, /\.top-actions\s*\{[^}]*flex-shrink:\s*0/s);
});


test("Phase 61: Steps-mode final move keeps the step-limit completion reason on a terminal board", () => {
  const game = makeStatefulGame([
    [2, 4, 8, 16],
    [4, 8, 16, 2],
    [8, 16, 2, 4],
    [16, 2, 4, 8]
  ]);
  game.modeName = "Steps";
  game.stepsLimit = 30;
  game.stepsTaken = 29;
  game.tasks = [];
  game.playSound = () => {};
  game.evaluateTasks = () => {};
  game.tickFrozenCells = () => { throw new Error("final step must not advance frozen durations"); };
  game.spawnNewTile = () => { throw new Error("final step must not spawn another tile"); };
  game.checkGameOver = () => true;
  game.endReason = null;
  game.endGame = function (reason) {
    if (this.gameOver) return;
    this.gameOver = true;
    this.endReason = reason;
  };
  game.renderAll = function () {
    if (!this.gameOver && this.checkGameOver()) this.endGame("No more valid moves");
  };

  game.applyMoveResults({
    moved: true,
    newGrid: game.grid.map((row) => row.slice()),
    mergedInMove: 0,
    mergeHappened: false,
    moveBaseScore: 0
  }, game.snapshotState());

  assert.equal(game.stepsTaken, 30);
  assert.equal(game.gameOver, true);
  assert.equal(game.endReason, "Step limit reached");
});


// Phase 63 — executable regression guards for the documented balance rules.
test("Phase 63: combo multiplier follows the documented +0.2 curve and caps at 2.5", () => {
  const game = Object.create(Game.prototype);
  const expected = [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.5, 2.5, 2.5];
  for (let streak = 0; streak < expected.length; streak += 1) {
    game.comboStreak = streak;
    assert.ok(Math.abs(game.getComboMultiplier() - expected[streak]) < 1e-12,
      `unexpected multiplier at streak ${streak}`);
  }
});

test("Phase 63: combo increments once per merge-producing move and resets on a non-merge move", () => {
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    size: 4, grid: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
    score: 0, comboStreak: 0, maxComboStreak: 0, totalMerges: 0,
    stepsTaken: 0, bestMoveScore: 0, bestMoveTurn: 0, modeName: "Classic",
    stepsLimit: 30, gameOver: false, tasks: [], tasksCompleted: 0
  });
  game.playSound = () => {};
  game.evaluateTasks = () => {};
  game.tickFrozenCells = () => {};
  game.spawnNewTile = () => null;
  game.renderAll = () => {};
  game.animateMoveFeedback = () => {};
  game.toast = () => {};

  const previous = { grid: game.grid.map((row) => row.slice()) };
  const merge = (base, count) => ({
    moved: true, newGrid: game.grid.map((row) => row.slice()),
    mergeHappened: count > 0, mergedInMove: count, moveBaseScore: base
  });

  game.applyMoveResults(merge(8, 2), previous);
  assert.equal(game.comboStreak, 1, "two merges in one move still count as one combo step");
  assert.equal(game.score, 9);

  game.applyMoveResults(merge(4, 1), previous);
  assert.equal(game.comboStreak, 2);
  assert.equal(game.score, 14);

  game.applyMoveResults(merge(0, 0), previous);
  assert.equal(game.comboStreak, 0, "a successful move without a merge resets the streak");

  game.applyMoveResults(merge(8, 1), previous);
  assert.equal(game.comboStreak, 1, "the next merge restarts at the first multiplier tier");
  assert.equal(game.score, 23);
});

test("Phase 63: a double-merge task counts qualifying turns, not individual merges", () => {
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    tasks: [{ type: "double_merge_total", target: 4, progress: 0, reward: 200, done: false, failed: false }],
    tasksCompleted: 0, stepsTaken: 0, score: 0
  });
  game.toast = () => {};

  game.evaluateTasks(0, 3);
  assert.equal(game.tasks[0].progress, 1);
  game.evaluateTasks(0, 2);
  assert.equal(game.tasks[0].progress, 2);
  game.evaluateTasks(0, 1);
  assert.equal(game.tasks[0].progress, 2);
  game.evaluateTasks(0, 2);
  assert.equal(game.tasks[0].progress, 3);
  assert.equal(game.tasksCompleted, 0);
});

test("Phase 63: Freeze duration decreases only when the successful-move tick is applied", () => {
  const game = Object.create(Game.prototype);
  game.frozenCells = { "0,0": 3, "0,1": 1 };
  game.tickFrozenCells();
  assert.deepEqual({ ...game.frozenCells }, { "0,0": 2 });
  game.tickFrozenCells();
  assert.deepEqual({ ...game.frozenCells }, { "0,0": 1 });
  game.tickFrozenCells();
  assert.deepEqual({ ...game.frozenCells }, {});
});

test("Phase 63: tile spawn uses the documented 90% two / 10% four threshold", () => {
  const makeSpawner = (randomValue) => {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      size: 2, grid: [[0, 0], [0, 0]], frozenCells: {},
      rng: { choice: (items) => items[0], random: () => randomValue }
    });
    return game;
  };
  const two = makeSpawner(0.899999);
  two.spawnNewTile();
  assert.equal(two.grid[0][0], 2);
  const four = makeSpawner(0.9);
  four.spawnNewTile();
  assert.equal(four.grid[0][0], 4);
});


// Phase 65 — version-3 personal-record schema and migration guards.
test("Phase 65: empty personal records contain exactly nine mode/size categories", () => {
  const game = Object.create(Game.prototype);
  const records = game.createEmptyPersonalRecords();
  assert.equal(game.validatePersonalRecords(records), true);
  assert.deepEqual(Array.from(Object.keys(records.byModeSize)).sort(), Array.from(game.getPersonalRecordKeys()).sort());
  assert.deepEqual(Array.from(records.dailyByDate), []);
});

test("Phase 65: mode/size records are isolated and ties do not replace the original record", () => {
  const game = Object.create(Game.prototype);
  let records = game.createEmptyPersonalRecords();
  const round = (mode, size, score, at) => ({
    mode, size, score, at, highestTile: 128, moves: 20, bestCombo: 3, dailySeed: null
  });
  records = game.updatePersonalRecords(records, round("Classic", 4, 500, "2026-12-01T10:00:00.000Z"));
  records = game.updatePersonalRecords(records, round("Classic", 5, 700, "2026-12-01T10:01:00.000Z"));
  records = game.updatePersonalRecords(records, round("Timed", 4, 300, "2026-12-01T10:02:00.000Z"));
  records = game.updatePersonalRecords(records, round("Classic", 4, 500, "2026-12-01T10:03:00.000Z"));
  assert.equal(records.byModeSize["Classic:4"].score, 500);
  assert.equal(records.byModeSize["Classic:4"].at, "2026-12-01T10:00:00.000Z");
  assert.equal(records.byModeSize["Classic:5"].score, 700);
  assert.equal(records.byModeSize["Timed:4"].score, 300);
  assert.equal(records.byModeSize["Timed:5"], null);
});

test("Phase 65: Daily records are isolated by seed date and retain only the latest 30 dates", () => {
  const game = Object.create(Game.prototype);
  let records = game.createEmptyPersonalRecords();
  const daily = (date, score, at = "2026-12-01T10:00:00.000Z") => ({
    mode: "Daily", size: 4, dailySeed: date, score, at, highestTile: 256, moves: 18, bestCombo: 4
  });
  records = game.updatePersonalRecords(records, daily(20261201, 900));
  records = game.updatePersonalRecords(records, daily(20261201, 850));
  records = game.updatePersonalRecords(records, daily(20261201, 950, "2026-12-01T11:00:00.000Z"));
  records = game.updatePersonalRecords(records, daily(20261202, 400));
  assert.equal(records.dailyByDate.find((record) => record.date === 20261201).score, 950);
  assert.equal(records.dailyByDate.find((record) => record.date === 20261202).score, 400);

  records = game.createEmptyPersonalRecords();
  for (let day = 1; day <= 31; day += 1) {
    records = game.updatePersonalRecords(records, daily(20260100 + day, day));
  }
  assert.equal(records.dailyByDate.length, 30);
  assert.equal(records.dailyByDate[0].date, 20260131);
  assert.equal(records.dailyByDate.at(-1).date, 20260102);
  assert.equal(game.validatePersonalRecords(records), true);
});

test("Phase 65: personal-record validation rejects duplicate dates and impossible calendar seeds", () => {
  const game = Object.create(Game.prototype);
  const records = game.createEmptyPersonalRecords();
  const entry = { date: 20260230, score: 10, at: "2026-02-28T10:00:00.000Z", highestTile: 4, moves: 2, bestCombo: 1 };
  records.dailyByDate = [entry];
  assert.equal(game.validatePersonalRecords(records), false);
  records.dailyByDate = [
    { ...entry, date: 20260228 },
    { ...entry, date: 20260228 }
  ];
  assert.equal(game.validatePersonalRecords(records), false);
  records.dailyByDate = [];
  records.byModeSize["Classic:4"] = { score: -1, at: "2026-12-01T10:00:00.000Z", highestTile: 2, moves: 1, bestCombo: 0 };
  assert.equal(game.validatePersonalRecords(records), false);
});

test("Phase 65: version-2 envelopes remain readable and version-3 commits preserve the exact v2 backup", () => {
  const game = Object.create(Game.prototype);
  const values = new Map();
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const v2Payload = {
    stats: { games: 2, totalMoves: 4, bestScore: 128, bestTile: 32, totalScore: 200, bestCombo: 2, totalMerges: 5 },
    history: [],
    achievements: [],
    completedRoundIds: []
  };
  const v2Raw = JSON.stringify({
    version: 2, revision: 7,
    checksum: game.checksumProgressPayload(v2Payload),
    data: v2Payload
  });
  values.set("remix2048_progress_v2", v2Raw);
  assert.equal(game.parseUnifiedProgress(v2Raw).version, 2);

  const v3Payload = { ...v2Payload, records: game.createEmptyPersonalRecords() };
  assert.equal(game.commitUnifiedProgress(v3Payload), true);
  assert.equal(values.get("remix2048_progress_v2_backup"), v2Raw);
  const committed = JSON.parse(values.get("remix2048_progress_v2"));
  assert.equal(committed.version, 3);
  assert.equal(committed.revision, 8);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup")).version, 2);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2")).version, 3);
  assert.equal(game.readUnifiedProgress().records.byModeSize["Classic:4"], null);
});

test("Phase 65: new Daily completion journals preserve the exact local-date seed", () => {
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    modeName: "Daily", dailySeed: 20261201, size: 4, grid: [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    score: 20, maxTile: 2, stepsTaken: 3, maxComboStreak: 1, totalMerges: 1, tasksCompleted: 0,
    createSessionOwnerId: () => "phase65-round"
  });
  const completion = game.createRoundCompletionRecord();
  assert.equal(completion.dailySeed, 20261201);
  assert.equal(game.validatePendingCompletion(completion), true);
  assert.equal(game.isValidDailySeed(20260230), false);
  assert.equal(game.isValidDailySeed(20261201), true);
});


test("Phase 65: completed-round progression commits global stats and category records atomically and idempotently", () => {
  const values = new Map([["remix2048_best", "450"]]);
  const game = Object.create(Game.prototype);
  game.canMutateSession = () => true;
  game.getAchievementDefinitions = () => [];
  game.toast = () => {};
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const completion = {
    id: "phase65-atomic-record", at: "2026-12-01T13:00:00.000Z",
    score: 600, mode: "Classic", size: 5, moves: 22, highestTile: 128,
    bestCombo: 3, merges: 8, tasksCompleted: 1, dailySeed: null
  };

  assert.equal(game.recordLocalProgress(completion), true);
  const envelope = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  assert.equal(envelope.version, 3);
  assert.equal(envelope.data.stats.games, 1);
  assert.equal(envelope.data.stats.bestScore, 600);
  assert.equal(envelope.data.records.byModeSize["Classic:5"].score, 600);
  assert.equal(values.get("remix2048_best"), "600");

  assert.equal(game.recordLocalProgress(completion), true);
  const afterReplay = game.readUnifiedProgress();
  assert.equal(afterReplay.stats.games, 1);
  assert.equal(afterReplay.records.byModeSize["Classic:5"].score, 600);
});

test("Phase 65: invalid v3 primary falls back to a valid v2 backup without losing legacy progress", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  const v2Payload = {
    stats: { games: 4, totalMoves: 12, bestScore: 256, bestTile: 64, totalScore: 500, bestCombo: 2, totalMerges: 10 },
    history: [], achievements: [], completedRoundIds: []
  };
  const v2Backup = {
    version: 2, revision: 9,
    checksum: game.checksumProgressPayload(v2Payload),
    data: v2Payload
  };
  const invalidV3 = {
    version: 3, revision: 10, checksum: "00000000",
    data: { ...v2Payload, records: { byModeSize: {}, dailyByDate: [] } }
  };
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify(invalidV3)],
    ["remix2048_progress_v2_backup", JSON.stringify(v2Backup)]
  ]);
  game.storageGet = (key) => values.has(key) ? values.get(key) : null;
  const selected = game.readUnifiedProgressEnvelope();
  assert.equal(selected.source, "backup");
  assert.equal(selected.envelope.version, 2);
  assert.equal(game.readUnifiedProgress().stats.bestScore, 256);
  assert.equal(game.getLocalPersonalRecords().byModeSize["Classic:4"], null);
});


// Phase 66 — personal-record HUD context and presentation guards.
test("Phase 66: HUD record lookup isolates the selected mode, size and Daily seed", () => {
  const game = Object.create(Game.prototype);
  const records = game.createEmptyPersonalRecords();
  records.byModeSize["Classic:5"] = { score: 800, at: "2026-12-01T10:00:00.000Z", highestTile: 256, moves: 24, bestCombo: 4 };
  records.byModeSize["Timed:5"] = { score: 300, at: "2026-12-01T10:00:00.000Z", highestTile: 64, moves: 20, bestCombo: 2 };
  records.dailyByDate = [
    { date: 20261201, score: 450, at: "2026-12-01T10:00:00.000Z", highestTile: 128, moves: 19, bestCombo: 3 },
    { date: 20261202, score: 500, at: "2026-12-02T10:00:00.000Z", highestTile: 128, moves: 18, bestCombo: 3 }
  ];
  game.getLocalPersonalRecords = () => records;
  game.modeName = "Classic";
  game.size = 5;
  assert.equal(game.getCurrentPersonalRecord().score, 800);
  game.modeName = "Timed";
  assert.equal(game.getCurrentPersonalRecord().score, 300);
  game.modeName = "Steps";
  assert.equal(game.getCurrentPersonalRecord(), null);
  game.modeName = "Daily";
  game.dailySeed = 20261201;
  assert.equal(game.getCurrentPersonalRecord().score, 450);
  assert.equal(game.getCurrentPersonalRecordLabel(), "Daily · 20261201");
});

test("Phase 66: HUD renders the active category best instead of the global aggregate", () => {
  const game = Object.create(Game.prototype);
  const classes = { toggle() {} };
  Object.assign(game, {
    score: 12, stepsTaken: 3, comboStreak: 0, modeName: "Timed", size: 6,
    refs: {
      score: { textContent: "" }, combo: { textContent: "", parentElement: { classList: classes } },
      steps: { textContent: "" }, best: { textContent: "" }, bestContext: { textContent: "" }
    },
    getComboMultiplier: () => 1,
    getCurrentPersonalRecord: () => ({ score: 777 }),
    getCurrentPersonalRecordLabel: () => "Timed · 6×6"
  });
  game.renderStats();
  assert.equal(game.refs.best.textContent, "777");
  assert.equal(game.refs.bestContext.textContent, "Timed · 6×6");
});

test("Phase 66: Progress summary keeps the all-mode global best label distinct", () => {
  const game = Object.create(Game.prototype);
  const created = [];
  const makeNode = () => ({
    className: "", textContent: "", children: [], append(...nodes) { this.children.push(...nodes); }
  });
  const oldDocument = sandbox.document;
  sandbox.document = { createElement() { const node = makeNode(); created.push(node); return node; } };
  try {
    Object.assign(game, {
      refs: {
        localStats: { innerHTML: "", children: [], appendChild(node) { this.children.push(node); } },
        achievementList: { innerHTML: "", children: [], appendChild(node) { this.children.push(node); } },
        gameHistory: { innerHTML: "", children: [], appendChild(node) { this.children.push(node); } },
        personalRecords: { innerHTML: "", children: [], appendChild(node) { this.children.push(node); } }
      },
      getLocalStats: () => ({ games: 1, totalMoves: 4, bestScore: 900, bestTile: 128, totalScore: 900, bestCombo: 2, totalMerges: 5 }),
      getLocalPersonalRecords: () => game.createEmptyPersonalRecords(),
      getUnlockedAchievements: () => [],
      getAchievementDefinitions: () => [],
      getLocalHistory: () => []
    });
    game.renderLocalProgress();
    assert.ok(game.refs.localStats.children.some((node) => node.children[0].textContent === "All-time best (all modes)"));
    assert.equal(game.refs.personalRecords.children.length, 11);
  } finally {
    sandbox.document = oldDocument;
  }
});

// Phase 67 — v3 persistence stress and recovery audit.
test("Phase 67: v2 migration fails closed when preserving the verified primary to backup is denied", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  const payload = {
    stats: { games: 3, totalMoves: 8, bestScore: 512, bestTile: 128, totalScore: 900, bestCombo: 2, totalMerges: 6 },
    history: [], achievements: [], completedRoundIds: []
  };
  const raw = JSON.stringify({ version: 2, revision: 12, checksum: game.checksumProgressPayload(payload), data: payload });
  const values = new Map([["remix2048_progress_v2", raw]]);
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.has(key) ? values.get(key) : null; };
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2_backup") return false;
    values.set(key, String(value));
    return true;
  };
  const next = { ...payload, records: game.createEmptyPersonalRecords() };
  assert.equal(game.commitUnifiedProgress(next), false);
  assert.equal(values.get("remix2048_progress_v2"), raw);
  assert.equal(values.has("remix2048_progress_v2_backup"), false);
});

test("Phase 67: v2 migration keeps both verified copies when the v3 primary write is denied", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  const payload = {
    stats: { games: 2, totalMoves: 5, bestScore: 256, bestTile: 64, totalScore: 400, bestCombo: 2, totalMerges: 4 },
    history: [], achievements: [], completedRoundIds: []
  };
  const raw = JSON.stringify({ version: 2, revision: 7, checksum: game.checksumProgressPayload(payload), data: payload });
  const values = new Map([["remix2048_progress_v2", raw]]);
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.has(key) ? values.get(key) : null; };
  game.storageSet = (key, value) => {
    if (key === "remix2048_progress_v2") return false;
    values.set(key, String(value));
    return true;
  };
  assert.equal(game.commitUnifiedProgress({ ...payload, records: game.createEmptyPersonalRecords() }), false);
  assert.equal(values.get("remix2048_progress_v2"), raw);
  assert.equal(values.get("remix2048_progress_v2_backup"), raw);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup")).version, 2);
});

test("Phase 67: a corrupt v3 primary recovers from a valid v3 backup and continues its revision", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  game.canMutateSession = () => true;
  const payload = {
    stats: { games: 9, totalMoves: 40, bestScore: 2048, bestTile: 1024, totalScore: 9000, bestCombo: 5, totalMerges: 30 },
    history: [], achievements: [], completedRoundIds: [], records: game.createEmptyPersonalRecords()
  };
  const backup = { version: 3, revision: 19, checksum: game.checksumProgressPayload(payload), data: payload };
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify({ ...backup, revision: 20, checksum: "corrupt" })],
    ["remix2048_progress_v2_backup", JSON.stringify(backup)]
  ]);
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.has(key) ? values.get(key) : null; };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const selected = game.readUnifiedProgressEnvelope();
  assert.equal(selected.source, "backup");
  assert.equal(selected.envelope.revision, 19);
  const nextPayload = { ...payload, stats: { ...payload.stats, games: 10 } };
  assert.equal(game.commitUnifiedProgress(nextPayload), true);
  const committed = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  assert.equal(committed.version, 3);
  assert.equal(committed.revision, 20);
  assert.equal(committed.data.stats.games, 10);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup")).revision, 19);
});

test("Phase 67: newest valid backup wins over an older valid primary and checksum-invalid copies are ignored", () => {
  const game = Object.create(Game.prototype);
  game.getAchievementDefinitions = () => [];
  const makeEnvelope = (revision, games) => {
    const data = {
      stats: { games, totalMoves: games, bestScore: games * 10, bestTile: 8, totalScore: games * 10, bestCombo: 1, totalMerges: games },
      history: [], achievements: [], completedRoundIds: [], records: game.createEmptyPersonalRecords()
    };
    return { version: 3, revision, checksum: game.checksumProgressPayload(data), data };
  };
  const primary = makeEnvelope(4, 4);
  const backup = makeEnvelope(6, 6);
  const values = new Map([
    ["remix2048_progress_v2", JSON.stringify(primary)],
    ["remix2048_progress_v2_backup", JSON.stringify(backup)]
  ]);
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.has(key) ? values.get(key) : null; };
  assert.equal(game.readUnifiedProgressEnvelope().source, "backup");
  assert.equal(game.readUnifiedProgress().stats.games, 6);
  values.set("remix2048_progress_v2_backup", JSON.stringify({ ...backup, checksum: "bad" }));
  assert.equal(game.readUnifiedProgressEnvelope().source, "primary");
  assert.equal(game.readUnifiedProgress().stats.games, 4);
});

test("Phase 67: Daily retention remains date-ordered across year rollover and keeps exactly the newest 30 dates", () => {
  const game = Object.create(Game.prototype);
  let records = game.createEmptyPersonalRecords();
  const start = Date.UTC(2026, 11, 2);
  for (let offset = 0; offset < 31; offset += 1) {
    const date = new Date(start + offset * 86400000);
    const seed = date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
    records = game.updatePersonalRecords(records, {
      mode: "Daily", size: 4, dailySeed: seed, score: offset + 1,
      at: date.toISOString(), highestTile: 128, moves: 20, bestCombo: 2
    });
  }
  assert.equal(records.dailyByDate.length, 30);
  assert.equal(records.dailyByDate[0].date, 20270101);
  assert.equal(records.dailyByDate.at(-1).date, 20261203);
  assert.equal(game.validatePersonalRecords(records), true);
});

test("Phase 67: canonical v2 migration preserves a higher legacy all-mode best score", () => {
  const game = Object.create(Game.prototype);
  const values = new Map([["remix2048_best", "900"]]);
  game.canMutateSession = () => true;
  game.getAchievementDefinitions = () => [];
  game.toast = () => {};
  game.storageGet = (key) => { game.lastStorageReadSucceeded = true; return values.has(key) ? values.get(key) : null; };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const oldPayload = {
    stats: { games: 5, totalMoves: 30, bestScore: 500, bestTile: 256, totalScore: 2000, bestCombo: 3, totalMerges: 20 },
    history: [], achievements: [], completedRoundIds: []
  };
  const oldRaw = JSON.stringify({ version: 2, revision: 8, checksum: game.checksumProgressPayload(oldPayload), data: oldPayload });
  values.set("remix2048_progress_v2", oldRaw);
  const completion = {
    id: "phase67-legacy-best", at: "2026-12-01T14:00:00.000Z",
    score: 600, mode: "Classic", size: 4, moves: 12, highestTile: 128,
    bestCombo: 2, merges: 6, tasksCompleted: 0, dailySeed: null
  };
  assert.equal(game.recordLocalProgress(completion), true);
  const migrated = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  assert.equal(migrated.version, 3);
  assert.equal(migrated.data.stats.bestScore, 900);
  assert.equal(values.get("remix2048_best"), "900");
  assert.equal(migrated.data.records.byModeSize["Classic:4"].score, 600);
});


test("Phase 67: denied legacy best-score read keeps the completion retryable and canonical data unchanged", () => {
  const game = Object.create(Game.prototype);
  const values = new Map();
  game.canMutateSession = () => true;
  game.getAchievementDefinitions = () => [];
  game.toast = () => {};
  const payload = {
    stats: { games: 2, totalMoves: 5, bestScore: 256, bestTile: 64, totalScore: 400, bestCombo: 2, totalMerges: 4 },
    history: [], achievements: [], completedRoundIds: ["older-round"], records: game.createEmptyPersonalRecords()
  };
  const envelope = { version: 3, revision: 9, checksum: game.checksumProgressPayload(payload), data: payload };
  values.set("remix2048_progress_v2", JSON.stringify(envelope));
  const before = values.get("remix2048_progress_v2");
  game.storageGet = (key) => {
    if (key === "remix2048_best") {
      game.lastStorageReadSucceeded = false;
      return null;
    }
    game.lastStorageReadSucceeded = true;
    return values.has(key) ? values.get(key) : null;
  };
  game.storageSet = (key, value) => { values.set(key, String(value)); return true; };
  const completion = {
    id: "phase67-legacy-read-denied", at: "2026-12-01T15:00:00.000Z",
    score: 300, mode: "Classic", size: 4, moves: 10, highestTile: 64,
    bestCombo: 2, merges: 4, tasksCompleted: 0, dailySeed: null
  };
  assert.equal(game.recordLocalProgress(completion), false);
  assert.equal(values.get("remix2048_progress_v2"), before);
});


function makeBackupTestGame(storageValues = new Map()) {
  sandbox.localStorage = {
    values: storageValues,
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null; },
    setItem(key, value) { this.values.set(key, String(value)); },
    removeItem(key) { this.values.delete(key); }
  };
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "owner";
  game.sessionRecoveryBlocked = false;
  game.refs = { saveImportStatus: { textContent: "" } };
  return game;
}

test("save backup export prefers the valid primary active round when both copies are valid", () => {
  const primary = makeActiveSession("Classic", Date.now());
  primary.state.score = 128;
  const backup = makeActiveSession("Classic", Date.now() - 1000);
  backup.state.score = 64;
  const values = new Map([
    ["remix2048_active_session_v1", JSON.stringify(primary)],
    ["remix2048_active_session_backup_v1", JSON.stringify(backup)]
  ]);
  const game = makeBackupTestGame(values);
  const exported = game.createSaveBackupPayload();
  assert.equal(exported.activeSession.state.score, 128);
});

test("save backup export falls back to the valid active-round backup when primary is corrupt", () => {
  const backup = makeActiveSession("Classic", Date.now() - 1000);
  backup.state.score = 256;
  const values = new Map([
    ["remix2048_active_session_v1", "{corrupt-primary"],
    ["remix2048_active_session_backup_v1", JSON.stringify(backup)]
  ]);
  const game = makeBackupTestGame(values);
  const exported = game.createSaveBackupPayload();
  assert.equal(exported.activeSession.state.score, 256);
  assert.equal(game.validateSaveBackup(exported), true);
});

test("save backup export refuses to omit an unfinished round when both active copies are invalid", () => {
  const values = new Map([
    ["remix2048_active_session_v1", "{corrupt-primary"],
    ["remix2048_active_session_backup_v1", JSON.stringify({ version: 99 })]
  ]);
  const game = makeBackupTestGame(values);
  assert.throws(
    () => game.createSaveBackupPayload(),
    /Both saved-round copies are invalid/
  );
});

test("save backup export creates a versioned checksum-protected package", () => {
  const game = makeBackupTestGame();
  const backup = game.createSaveBackupPayload();
  assert.equal(backup.format, "remix2048-save-backup");
  assert.equal(backup.schemaVersion, 1);
  assert.equal(backup.activeSession, null);
  assert.equal(game.validateSaveBackup(backup), true);
  const { checksum, ...payload } = backup;
  assert.equal(checksum, game.checksumProgressPayload(payload));
  assert.equal(backup.progression.version, 3);
  assert.equal(game.validateProgressPayload(backup.progression.data, 3), true);
});

test("save backup validation rejects corrupted checksums and incompatible payloads", () => {
  const game = makeBackupTestGame();
  const backup = game.createSaveBackupPayload();
  const corrupted = { ...backup, progression: { ...backup.progression, revision: 999 } };
  assert.equal(game.validateSaveBackup(corrupted), false);
  const incompatible = { ...backup, schemaVersion: 99 };
  const { checksum, ...payload } = incompatible;
  incompatible.checksum = game.checksumProgressPayload(payload);
  assert.equal(game.validateSaveBackup(incompatible), false);
});

test("Version 2 portable backups import intact and upgrade to Version 3 without losing the verified v2 backup", () => {
  const sourceGame = makeBackupTestGame();
  const source = sourceGame.createSaveBackupPayload();
  const legacyData = { ...source.progression.data };
  delete legacyData.records;
  legacyData.stats.games = 12;
  legacyData.stats.bestScore = 8192;
  const legacyEnvelope = {
    version: 2,
    revision: 7,
    checksum: sourceGame.checksumProgressPayload(legacyData),
    data: legacyData
  };
  source.progression = legacyEnvelope;
  source.activeSession = makeActiveSession("Timed");
  const { checksum, ...packagePayload } = source;
  source.checksum = sourceGame.checksumProgressPayload(packagePayload);
  assert.equal(sourceGame.validateSaveBackup(source), true);

  const game = makeBackupTestGame();
  assert.equal(game.importSaveBackup(source), true);
  const imported = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressKey()));
  const importedBackup = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressBackupKey()));
  assert.equal(imported.version, 2);
  assert.equal(imported.revision, 1);
  assert.equal(imported.data.stats.games, 12);
  assert.equal(imported.data.stats.bestScore, 8192);
  assert.equal(game.parseActiveSession(game.storageGet(game.getActiveSessionKey())).modeName, "Timed");
  assert.deepEqual(
    game.parseActiveSession(game.storageGet(game.getActiveSessionBackupKey())),
    game.parseActiveSession(game.storageGet(game.getActiveSessionKey()))
  );
  assert.equal(importedBackup.version, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(imported.data)), JSON.parse(JSON.stringify(legacyData)));
  assert.deepEqual(
    JSON.parse(JSON.stringify(game.getLocalPersonalRecords())),
    JSON.parse(JSON.stringify(game.createEmptyPersonalRecords()))
  );

  const upgradedData = { ...imported.data, records: game.createEmptyPersonalRecords() };
  assert.equal(game.commitUnifiedProgress(upgradedData), true);
  const upgraded = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressKey()));
  const preservedV2 = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressBackupKey()));
  assert.equal(upgraded.version, 3);
  assert.equal(upgraded.revision, 2);
  assert.equal(upgraded.data.stats.games, 12);
  assert.equal(upgraded.data.stats.bestScore, 8192);
  assert.equal(preservedV2.version, 2);
  assert.equal(preservedV2.revision, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(preservedV2.data)), JSON.parse(JSON.stringify(legacyData)));
});

test("save backup import replaces canonical progress and active-round copies", () => {
  const game = makeBackupTestGame();
  const backup = game.createSaveBackupPayload();
  backup.progression.data.stats.games = 7;
  backup.progression.data.stats.bestScore = 4096;
  backup.progression.checksum = game.checksumProgressPayload(backup.progression.data);
  const { checksum, ...payload } = backup;
  backup.checksum = game.checksumProgressPayload(payload);
  assert.equal(game.validateSaveBackup(backup), true);
  assert.equal(game.importSaveBackup(backup), true);
  const primary = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressKey()));
  const backupEnvelope = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressBackupKey()));
  assert.equal(primary.data.stats.games, 7);
  assert.equal(primary.data.stats.bestScore, 4096);
  assert.equal(primary.revision, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(backupEnvelope)), JSON.parse(JSON.stringify(primary)));
  assert.equal(game.storageGet(game.getActiveSessionKey()), null);
  assert.equal(game.storageGet(game.getActiveSessionBackupKey()), null);
});

test("invalid save backup import leaves all existing canonical saves untouched", () => {
  const backup = makeBackupTestGame().createSaveBackupPayload();
  const game = makeBackupTestGame(new Map([
    ["remix2048_active_session_v1", "existing-round"],
    ["remix2048_progress_v2", "existing-progress"]
  ]));
  const before = new Map(sandbox.localStorage.values);
  backup.checksum = "00000000";
  assert.equal(game.importSaveBackup(backup), false);
  assert.deepEqual(Array.from(sandbox.localStorage.values.entries()), Array.from(before.entries()));
});

test("save backup import fails closed when the local revision cannot be incremented safely", () => {
  const seedGame = makeBackupTestGame();
  const incoming = seedGame.createSaveBackupPayload();
  const currentData = incoming.progression.data;
  const currentEnvelope = {
    version: 3,
    revision: Number.MAX_SAFE_INTEGER,
    checksum: seedGame.checksumProgressPayload(currentData),
    data: currentData
  };
  const currentRaw = JSON.stringify(currentEnvelope);
  const values = new Map([
    ["remix2048_progress_v2", currentRaw],
    ["remix2048_progress_v2_backup", currentRaw],
    ["remix2048_active_session_v1", null],
    ["remix2048_active_session_backup_v1", null]
  ]);
  const game = makeBackupTestGame(values);
  const before = new Map(values);
  assert.equal(game.importSaveBackup(incoming), false);
  assert.match(game.refs.saveImportStatus.textContent, /revision is exhausted/i);
  assert.deepEqual(Array.from(values.entries()), Array.from(before.entries()));
});

test("save backup import refuses to overwrite a pending round-completion journal", () => {
  const game = makeBackupTestGame(new Map([["remix2048_pending_completion_v1", "{}"]]));
  const backup = game.createSaveBackupPayload();
  assert.equal(game.importSaveBackup(backup), false);
  assert.equal(game.refs.saveImportStatus.textContent.includes("recovery"), true);
});


test("save backup import preserves an external progression update instead of rolling it back", () => {
  const incoming = makeBackupTestGame().createSaveBackupPayload();
  const game = makeBackupTestGame();
  const currentData = game.createSaveBackupPayload().progression.data;
  const currentPrimary = JSON.stringify({
    version: 3, revision: 5,
    checksum: game.checksumProgressPayload(currentData),
    data: currentData
  });
  const currentBackup = JSON.stringify({
    version: 3, revision: 4,
    checksum: game.checksumProgressPayload(currentData),
    data: currentData
  });
  const externalPrimary = JSON.stringify({
    version: 3, revision: 6,
    checksum: game.checksumProgressPayload({
      ...currentData,
      stats: { ...currentData.stats, games: currentData.stats.games + 1 }
    }),
    data: {
      ...currentData,
      stats: { ...currentData.stats, games: currentData.stats.games + 1 }
    }
  });
  const values = new Map([
    [game.getActiveSessionKey(), "previous-active"],
    [game.getActiveSessionBackupKey(), "previous-active-backup"],
    [game.getLocalProgressKey(), currentPrimary],
    [game.getLocalProgressBackupKey(), currentBackup]
  ]);
  sandbox.localStorage.values = values;
  let injected = false;
  game.storageRemove = (key) => {
    values.delete(key);
    if (!injected && key === game.getActiveSessionKey()) {
      injected = true;
      values.set(game.getLocalProgressKey(), externalPrimary);
    }
    return true;
  };

  assert.equal(game.importSaveBackup(incoming), false);
  assert.equal(injected, true);
  assert.equal(values.get(game.getLocalProgressKey()), externalPrimary,
    "the external revision 6 remains untouched");
  assert.equal(values.get(game.getActiveSessionKey()), "previous-active",
    "the import's own active-session removal is rolled back");
  assert.equal(values.get(game.getActiveSessionBackupKey()), "previous-active-backup",
    "the import's own backup-session removal is rolled back");
  assert.equal(values.get(game.getLocalProgressBackupKey()), currentBackup);
  assert.match(game.refs.saveImportStatus.textContent, /another tab changed a save/i);
});

test("save backup import rolls back all four canonical slots when any individual write fails", () => {
  const source = makeBackupTestGame().createSaveBackupPayload();
  const keys = [
    "remix2048_active_session_v1",
    "remix2048_active_session_backup_v1",
    "remix2048_progress_v2",
    "remix2048_progress_v2_backup"
  ];

  for (const failedKey of keys) {
    const current = makeBackupTestGame();
    const currentEnvelope = {
      version: 3,
      revision: 9,
      data: current.createSaveBackupPayload().progression.data
    };
    currentEnvelope.checksum = current.checksumProgressPayload(currentEnvelope.data);
    const initial = new Map([
      [keys[0], "previous-active-primary"],
      [keys[1], "previous-active-backup"],
      [keys[2], JSON.stringify(currentEnvelope)],
      [keys[3], JSON.stringify(currentEnvelope)]
    ]);
    let failed = false;
    sandbox.localStorage = {
      values: initial,
      getItem(key) { return this.values.has(key) ? this.values.get(key) : null; },
      setItem(key, value) {
        if (!failed && key === failedKey) {
          failed = true;
          throw new Error("Injected one-shot write failure");
        }
        this.values.set(key, String(value));
      },
      removeItem(key) {
        if (!failed && key === failedKey) {
          failed = true;
          throw new Error("Injected one-shot removal failure");
        }
        this.values.delete(key);
      }
    };
    const game = Object.create(Game.prototype);
    game.sessionOwnership = "owner";
    game.sessionRecoveryBlocked = false;
    game.refs = { saveImportStatus: { textContent: "" } };
    const before = new Map(initial);

    assert.equal(game.importSaveBackup(source), false, failedKey);
    assert.equal(failed, true, failedKey);
    assert.equal(sandbox.localStorage.values.size, before.size, failedKey);
    for (const [key, value] of before) {
      assert.equal(sandbox.localStorage.values.get(key), value, failedKey + " / " + key);
    }
  }
});

test("save backup import fails closed when a pre-import canonical slot cannot be read", () => {
  const source = makeBackupTestGame().createSaveBackupPayload();
  const initial = new Map([
    ["remix2048_active_session_v1", "previous-active"],
    ["remix2048_active_session_backup_v1", "previous-active-backup"],
    ["remix2048_progress_v2", "previous-progress"],
    ["remix2048_progress_v2_backup", "previous-progress-backup"]
  ]);
  let failed = false;
  sandbox.localStorage = {
    values: initial,
    getItem(key) {
      if (!failed && key === "remix2048_progress_v2_backup") {
        failed = true;
        throw new Error("Injected read failure");
      }
      return this.values.has(key) ? this.values.get(key) : null;
    },
    setItem(key, value) { this.values.set(key, String(value)); },
    removeItem(key) { this.values.delete(key); }
  };
  const game = Object.create(Game.prototype);
  game.sessionOwnership = "owner";
  game.sessionRecoveryBlocked = false;
  game.refs = { saveImportStatus: { textContent: "" } };
  const before = new Map(initial);

  assert.equal(game.importSaveBackup(source), false);
  assert.equal(failed, true);
  assert.deepEqual(Array.from(sandbox.localStorage.values.entries()), Array.from(before.entries()));
  assert.match(game.refs.saveImportStatus.textContent, /could not be read safely/i);
});

test("save backup import advances the local progression revision instead of reusing the file revision", () => {
  const incoming = makeBackupTestGame().createSaveBackupPayload();
  const game = makeBackupTestGame();
  const existing = game.createSaveBackupPayload().progression;
  existing.revision = 17;
  existing.checksum = game.checksumProgressPayload(existing.data);
  sandbox.localStorage.setItem(game.getLocalProgressKey(), JSON.stringify(existing));
  sandbox.localStorage.setItem(game.getLocalProgressBackupKey(), JSON.stringify(existing));

  incoming.progression.revision = 3;
  incoming.progression.checksum = game.checksumProgressPayload(incoming.progression.data);
  const { checksum, ...payload } = incoming;
  incoming.checksum = game.checksumProgressPayload(payload);

  assert.equal(game.importSaveBackup(incoming), true);
  const restored = game.parseUnifiedProgress(game.storageGet(game.getLocalProgressKey()));
  assert.equal(restored.revision, 18);
});


test("save backup import rolls back after a canonical read-back mismatch", () => {
  const source = makeBackupTestGame().createSaveBackupPayload();
  const game = makeBackupTestGame();
  const currentEnvelope = game.createSaveBackupPayload().progression;
  currentEnvelope.revision = 11;
  currentEnvelope.checksum = game.checksumProgressPayload(currentEnvelope.data);
  const keys = [
    game.getActiveSessionKey(),
    game.getActiveSessionBackupKey(),
    game.getLocalProgressKey(),
    game.getLocalProgressBackupKey()
  ];
  const initial = new Map([
    [keys[0], "old-active-primary"],
    [keys[1], "old-active-backup"],
    [keys[2], JSON.stringify(currentEnvelope)],
    [keys[3], JSON.stringify(currentEnvelope)]
  ]);
  let mismatchArmed = false;
  sandbox.localStorage = {
    values: new Map(initial),
    getItem(key) {
      if (key === keys[2] && mismatchArmed) {
        mismatchArmed = false;
        return "read-back-mismatch";
      }
      return this.values.has(key) ? this.values.get(key) : null;
    },
    setItem(key, value) {
      this.values.set(key, String(value));
      if (key === keys[2] && String(value) !== initial.get(keys[2])) mismatchArmed = true;
    },
    removeItem(key) { this.values.delete(key); }
  };
  const before = new Map(initial);

  assert.equal(game.importSaveBackup(source), false);
  for (const [key, value] of before) assert.equal(sandbox.localStorage.values.get(key), value, key);
  assert.match(game.refs.saveImportStatus.textContent, /restored the previous saves/i);
});

test("save backup import reports when a persistent rollback write failure prevents full restoration", () => {
  const source = makeBackupTestGame().createSaveBackupPayload();
  const game = makeBackupTestGame();
  const currentEnvelope = game.createSaveBackupPayload().progression;
  currentEnvelope.revision = 12;
  currentEnvelope.checksum = game.checksumProgressPayload(currentEnvelope.data);
  const keys = [
    game.getActiveSessionKey(),
    game.getActiveSessionBackupKey(),
    game.getLocalProgressKey(),
    game.getLocalProgressBackupKey()
  ];
  const initial = new Map([
    [keys[0], "old-active-primary"],
    [keys[1], "old-active-backup"],
    [keys[2], JSON.stringify(currentEnvelope)],
    [keys[3], JSON.stringify(currentEnvelope)]
  ]);
  let readBackMismatch = false;
  let primaryProgressWrites = 0;
  sandbox.localStorage = {
    values: new Map(initial),
    getItem(key) {
      if (key === keys[2] && readBackMismatch) {
        readBackMismatch = false;
        return "read-back-mismatch";
      }
      return this.values.has(key) ? this.values.get(key) : null;
    },
    setItem(key, value) {
      if (key === keys[2]) {
        primaryProgressWrites += 1;
        if (primaryProgressWrites === 1) {
          this.values.set(key, String(value));
          readBackMismatch = true;
          return;
        }
        if (primaryProgressWrites === 2) throw new Error("Persistent rollback write failure");
      }
      this.values.set(key, String(value));
    },
    removeItem(key) { this.values.delete(key); }
  };

  assert.equal(game.importSaveBackup(source), false);
  assert.notEqual(sandbox.localStorage.values.get(keys[2]), initial.get(keys[2]));
  assert.equal(sandbox.localStorage.values.get(keys[0]), initial.get(keys[0]));
  assert.equal(sandbox.localStorage.values.get(keys[1]), initial.get(keys[1]));
  assert.equal(sandbox.localStorage.values.get(keys[3]), initial.get(keys[3]));
  assert.match(game.refs.saveImportStatus.textContent, /could not fully restore/i);
});


test("save backup export refuses to hide damaged canonical progress behind an empty legacy fallback", () => {
  const values = new Map([
    ["remix2048_progress_v2", "{broken-primary"],
    ["remix2048_progress_v2_backup", "{broken-backup"]
  ]);
  const game = makeBackupTestGame(values);
  assert.throws(
    () => game.createSaveBackupPayload(),
    /Existing personal progress copies are invalid/
  );
  assert.equal(values.get("remix2048_progress_v2"), "{broken-primary");
  assert.equal(values.get("remix2048_progress_v2_backup"), "{broken-backup");
});

test("save backup export fails closed when any legacy progress key cannot be read", () => {
  const legacyKeys = [
    "remix2048_best",
    "remix2048_stats_v1",
    "remix2048_history_v1",
    "remix2048_achievements_v1"
  ];
  for (const deniedKey of legacyKeys) {
    const values = new Map([[deniedKey, "preserve-me"]]);
    const game = makeBackupTestGame(values);
    const originalStorageGet = game.storageGet.bind(game);
    game.storageGet = (key) => {
      if (key === deniedKey) {
        game.lastStorageReadSucceeded = false;
        return null;
      }
      return originalStorageGet(key);
    };
    assert.throws(
      () => game.createSaveBackupPayload(),
      /Legacy personal progress could not be read safely/
    );
    assert.equal(values.get(deniedKey), "preserve-me");
  }
});


// Phase 90 — legacy progression migration lifecycle, including reload-based recovery retries.

test("Phase 90: first completed round migrates legacy progress into a v3 canonical envelope without discarding history", () => {
  const legacyRound = {
    at: "2026-11-28T10:00:00.000Z",
    score: 512,
    mode: "Classic",
    size: 4,
    moves: 40,
    highestTile: 128,
    bestCombo: 2,
    merges: 18,
    tasksCompleted: 1
  };
  const { game, values } = makePhase38StressGame([
    ["remix2048_best", "700"],
    ["remix2048_stats_v1", JSON.stringify({
      games: 4, totalMoves: 100, bestScore: 512, bestTile: 128,
      totalScore: 1600, bestCombo: 2, totalMerges: 40
    })],
    ["remix2048_history_v1", JSON.stringify([legacyRound])],
    ["remix2048_achievements_v1", JSON.stringify(["first-round"])]
  ]);
  game.getAchievementDefinitions = () => [{ id: "first-round", unlocked: (stats) => stats.games >= 1 }];

  assert.equal(game.readUnifiedProgressEnvelope().source, "empty", "legacy-only profile has no canonical copies and has not been eagerly rewritten");
  assert.equal(game.getLocalStats().games, 4, "legacy statistics remain readable before migration");
  assert.equal(values.has("remix2048_progress_v2"), false);

  assert.equal(game.recordLocalProgress(makePhase38Completion("phase90-first-migrated-round", 900)), true);
  const canonical = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  const migrationBackup = game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup"));
  assert.equal(migrationBackup.version, 3);
  assert.equal(migrationBackup.revision, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(migrationBackup.data)), JSON.parse(JSON.stringify(canonical.data)));
  assert.equal(canonical.version, 3);
  assert.equal(canonical.revision, 1);
  assert.equal(canonical.data.stats.games, 5);
  assert.equal(canonical.data.stats.totalMoves, 103);
  assert.equal(canonical.data.stats.bestScore, 900);
  assert.equal(canonical.data.stats.bestTile, 128);
  assert.equal(canonical.data.history.length, 2);
  assert.equal(canonical.data.history[1].score, 512);
  assert.deepEqual(JSON.parse(JSON.stringify(canonical.data.achievements)), ["first-round"]);
  assert.equal(canonical.data.completedRoundIds.includes("phase90-first-migrated-round"), true);
  assert.equal(canonical.data.records.byModeSize["Classic:4"].score, 900);
  for (const key of ["remix2048_best", "remix2048_stats_v1", "remix2048_history_v1", "remix2048_achievements_v1"]) {
    assert.equal(values.has(key), true, key + " remains available as a compatibility mirror");
  }
});

test("Phase 90: observer tabs cannot read or write legacy data to perform a competing migration", () => {
  const { game } = makePhase38StressGame([
    ["remix2048_stats_v1", JSON.stringify({ games: 2 })]
  ]);
  game.sessionOwnership = "observer";
  let reads = 0;
  let writes = 0;
  const originalGet = game.storageGet;
  const originalSet = game.storageSet;
  game.storageGet = (key) => { reads += 1; return originalGet(key); };
  game.storageSet = (key, value) => { writes += 1; return originalSet(key, value); };

  assert.equal(game.recordLocalProgress(makePhase38Completion("phase90-observer-must-not-migrate")), false);
  assert.equal(reads, 0, "ownership guard runs before reading legacy or canonical storage");
  assert.equal(writes, 0, "observer cannot create canonical migration data");
});

test("Phase 90: interrupted legacy migration retries from its journal without duplicating the round", () => {
  const completion = makePhase38Completion("phase90-interrupted-migration", 700);
  const { game, values } = makePhase38StressGame([
    ["remix2048_best", "600"],
    ["remix2048_stats_v1", JSON.stringify({
      games: 4, totalMoves: 40, bestScore: 600, bestTile: 128,
      totalScore: 1800, bestCombo: 2, totalMerges: 20
    })],
    ["remix2048_history_v1", "[]"],
    ["remix2048_achievements_v1", "[]"],
    ["remix2048_pending_completion_v1", JSON.stringify(completion)],
    ["remix2048_active_session_v1", "old-active-primary"],
    ["remix2048_active_session_backup_v1", "old-active-backup"]
  ]);
  let denyJournalRemoval = true;
  const originalRemove = game.storageRemove;
  game.storageRemove = (key) => {
    if (key === game.getPendingCompletionKey() && denyJournalRemoval) return false;
    return originalRemove(key);
  };

  assert.equal(game.recoverPendingRoundCompletion(), false, "first attempt stops when journal cleanup is denied");
  assert.equal(game.sessionRecoveryBlocked, true);
  const migrated = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  assert.equal(migrated.version, 3);
  assert.equal(migrated.data.stats.games, 5);
  assert.equal(migrated.data.completedRoundIds.includes(completion.id), true);
  assert.equal(values.has("remix2048_pending_completion_v1"), true, "journal remains for retry");
  assert.equal(values.has("remix2048_active_session_v1"), false);
  assert.equal(values.has("remix2048_active_session_backup_v1"), false);

  // Recovery is retried by a fresh page instance after the blocked page is reloaded.
  const retry = makePhase38StressGame(Array.from(values.entries()));
  assert.equal(retry.game.recoverPendingRoundCompletion(), true, "reload retry completes cleanup");
  const afterRetry = retry.game.readUnifiedProgress();
  assert.equal(afterRetry.stats.games, 5, "the same completion is not counted twice");
  assert.equal(afterRetry.completedRoundIds.filter((id) => id === completion.id).length, 1);
  assert.equal(retry.values.has("remix2048_pending_completion_v1"), false);
});

test("Phase 90: failed canonical migration write preserves legacy data and keeps the completion journal retryable", () => {
  const completion = makePhase38Completion("phase90-failed-canonical-write", 300);
  const legacyStats = JSON.stringify({
    games: 3, totalMoves: 30, bestScore: 256, bestTile: 64,
    totalScore: 700, bestCombo: 1, totalMerges: 10
  });
  const { game, values } = makePhase38StressGame([
    ["remix2048_stats_v1", legacyStats],
    ["remix2048_history_v1", "[]"],
    ["remix2048_achievements_v1", "[]"],
    ["remix2048_pending_completion_v1", JSON.stringify(completion)]
  ]);
  const originalSet = game.storageSet;
  game.storageSet = (key, value) => key === game.getLocalProgressKey()
    ? false
    : originalSet(key, value);

  assert.equal(game.recoverPendingRoundCompletion(), false);
  assert.equal(values.get("remix2048_stats_v1"), legacyStats);
  assert.equal(values.has("remix2048_progress_v2"), false);
  assert.equal(values.has("remix2048_pending_completion_v1"), true);

  // A fresh page instance clears the recovery-blocked in-memory flag on reload.
  const retry = makePhase38StressGame(Array.from(values.entries()));
  assert.equal(retry.game.recoverPendingRoundCompletion(), true);
  assert.equal(retry.game.readUnifiedProgress().stats.games, 4);
  assert.equal(retry.game.readUnifiedProgress().completedRoundIds.includes(completion.id), true);
  assert.equal(retry.values.has("remix2048_pending_completion_v1"), false);
});


test("Phase 92: verified backup recovery has its own visible UI state", () => {
  const game = Object.create(Game.prototype);
  const notice = { hidden: true, textContent: "", className: "" };
  game.refs = { progressSaveNotice: notice };
  game.readUnifiedProgressEnvelope = () => ({ envelope: { revision: 7 }, source: "backup" });
  game.renderProgressSaveNotice();
  assert.equal(notice.hidden, false);
  assert.match(notice.className, /progress-save-notice-backup/);
  assert.match(notice.textContent, /Verified recovery copy active/i);
});

test("Phase 92: progress UI labels damaged canonical legacy values as recovery-only references", () => {
  const game = Object.create(Game.prototype);
  const notice = { hidden: true, textContent: "", className: "" };
  Object.assign(game, {
    refs: {
      progressSaveNotice: notice,
      localStats: { innerHTML: "", appendChild() {} },
      achievementList: { innerHTML: "", appendChild() {} },
      gameHistory: { innerHTML: "", appendChild() {} },
      personalRecords: { innerHTML: "", appendChild() {} }
    },
    readUnifiedProgressEnvelope: () => ({ envelope: null, source: "invalid" }),
    buildLegacyProgressPayload: () => ({
      stats: { games: 3, totalMoves: 30, bestScore: 512, bestTile: 128, totalScore: 900, bestCombo: 2, totalMerges: 10 },
      history: [], achievements: []
    }),
    getLocalStats: () => ({ games: 3, totalMoves: 30, bestScore: 512, bestTile: 128, totalScore: 900, bestCombo: 2, totalMerges: 10 }),
    getLocalPersonalRecords: () => ({ byModeSize: {}, dailyByDate: [] }),
    getUnlockedAchievements: () => [],
    getAchievementDefinitions: () => [],
    getLocalHistory: () => []
  });
  game.renderProgressSaveNotice();
  assert.equal(notice.hidden, false);
  assert.match(notice.className, /progress-save-notice-recovery/);
  assert.match(notice.textContent, /Recovery reference only/i);
  assert.match(notice.textContent, /read-only/i);
  assert.match(notice.textContent, /Local save protection below/i);
});

test("Phase 92: progress UI distinguishes unavailable storage from damaged-save salvage", () => {
  const game = Object.create(Game.prototype);
  const notice = { hidden: true, textContent: "", className: "" };
  game.refs = { progressSaveNotice: notice };
  game.readUnifiedProgressEnvelope = () => ({ envelope: null, source: "unavailable" });
  game.renderProgressSaveNotice();
  assert.equal(notice.hidden, false);
  assert.match(notice.className, /progress-save-notice-unavailable/);
  assert.match(notice.textContent, /Storage unavailable/i);
});

test("Phase 92: empty profiles hide the recovery notice, while legacy-only profiles are identified", () => {
  const game = Object.create(Game.prototype);
  const notice = { hidden: true, textContent: "", className: "" };
  game.refs = { progressSaveNotice: notice };
  game.readUnifiedProgressEnvelope = () => ({ envelope: null, source: "empty" });
  game.buildLegacyProgressPayload = () => ({
    stats: { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0 },
    history: [], achievements: []
  });
  game.renderProgressSaveNotice();
  assert.equal(notice.hidden, true);
  game.buildLegacyProgressPayload = () => ({
    stats: { games: 2, totalMoves: 10, bestScore: 128, bestTile: 64 },
    history: [], achievements: []
  });
  game.renderProgressSaveNotice();
  assert.equal(notice.hidden, false);
  assert.match(notice.className, /progress-save-notice-legacy/);
  assert.match(notice.textContent, /not yet been migrated/i);
});

// Phase 92 follow-up — canonical precedence, explicit damaged-save import, and revision continuity.

test("Phase 92: valid canonical progress remains authoritative over stale legacy mirrors", () => {
  const { game, values } = makePhase38StressGame();
  const schemaGame = makeBackupTestGame();
  game.getAchievementDefinitions = () => schemaGame.getAchievementDefinitions();
  const payload = schemaGame.createSaveBackupPayload().progression.data;
  payload.stats = { games: 4, totalMoves: 40, bestScore: 512, bestTile: 128, totalScore: 1200, bestCombo: 2, totalMerges: 18 };
  const envelope = {
    version: 3, revision: 12,
    checksum: game.checksumProgressPayload(payload),
    data: payload
  };
  values.set("remix2048_progress_v2", JSON.stringify(envelope));
  values.set("remix2048_progress_v2_backup", JSON.stringify(envelope));
  values.set("remix2048_stats_v1", JSON.stringify({
    games: 999, totalMoves: 9999, bestScore: 999999, bestTile: 2048,
    totalScore: 999999, bestCombo: 99, totalMerges: 999
  }));
  values.set("remix2048_history_v1", JSON.stringify([{ score: 999999 }]));
  values.set("remix2048_achievements_v1", JSON.stringify(["first-round"]));
  values.set("remix2048_best", "999999");

  assert.deepEqual(JSON.parse(JSON.stringify(game.getLocalStats())), JSON.parse(JSON.stringify(payload.stats)));
  assert.deepEqual(JSON.parse(JSON.stringify(game.getLocalHistory())), JSON.parse(JSON.stringify(payload.history)));
  assert.deepEqual(JSON.parse(JSON.stringify(game.getUnlockedAchievements())), JSON.parse(JSON.stringify(payload.achievements)));
  assert.equal(game.readUnifiedProgressEnvelope().source, "primary");
});

test("Phase 92: explicit validated portable import can replace damaged canonical copies", () => {
  const source = makeBackupTestGame().createSaveBackupPayload();
  source.progression.data.stats.games = 6;
  source.progression.data.stats.bestScore = 2048;
  source.progression.checksum = makeBackupTestGame().checksumProgressPayload(source.progression.data);
  const { checksum, ...unsigned } = source;
  source.checksum = makeBackupTestGame().checksumProgressPayload(unsigned);
  assert.equal(makeBackupTestGame().validateSaveBackup(source), true);

  const values = new Map([
    ["remix2048_progress_v2", "{damaged-primary"],
    ["remix2048_progress_v2_backup", "{damaged-backup"]
  ]);
  const game = makeBackupTestGame(values);
  assert.equal(game.readUnifiedProgressEnvelope().source, "invalid");
  assert.equal(game.importSaveBackup(source), true);

  const primaryRaw = values.get("remix2048_progress_v2");
  const backupRaw = values.get("remix2048_progress_v2_backup");
  const primary = game.parseUnifiedProgress(primaryRaw);
  const backup = game.parseUnifiedProgress(backupRaw);
  assert.ok(primary);
  assert.ok(backup);
  assert.equal(primary.revision, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(backup)), JSON.parse(JSON.stringify(primary)));
  assert.equal(primary.data.stats.games, 6);
  assert.equal(primary.data.stats.bestScore, 2048);
});

test("Phase 92: legacy migration, explicit import, and a later completion keep revisions monotonic", () => {
  const { game, values } = makePhase38StressGame([
    ["remix2048_stats_v1", JSON.stringify({
      games: 2, totalMoves: 10, bestScore: 128, bestTile: 64,
      totalScore: 300, bestCombo: 1, totalMerges: 4
    })],
    ["remix2048_history_v1", "[]"],
    ["remix2048_achievements_v1", "[]"]
  ]);

  assert.equal(game.recordLocalProgress(makePhase38Completion("phase92-migration", 256)), true);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2")).revision, 1);

  const incoming = makeBackupTestGame().createSaveBackupPayload();
  incoming.progression.data.stats.games = 20;
  incoming.progression.checksum = makeBackupTestGame().checksumProgressPayload(incoming.progression.data);
  const { checksum, ...unsigned } = incoming;
  incoming.checksum = makeBackupTestGame().checksumProgressPayload(unsigned);
  game.refs = { saveImportStatus: { textContent: "" } };
  assert.equal(game.importSaveBackup(incoming), true);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2")).revision, 2);
  assert.equal(game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup")).revision, 2);

  assert.equal(game.recordLocalProgress(makePhase38Completion("phase92-after-import", 512)), true);
  const primary = game.parseUnifiedProgress(values.get("remix2048_progress_v2"));
  const backup = game.parseUnifiedProgress(values.get("remix2048_progress_v2_backup"));
  assert.equal(primary.revision, 3);
  assert.equal(backup.revision, 2);
  assert.equal(primary.data.stats.games, 21);
  assert.equal(primary.data.completedRoundIds.includes("phase92-after-import"), true);
});


test("Candy World companion advances through five current-run score stages", () => {
  const originalDocument = sandbox.document;
  const panel = { dataset: {}, setAttribute() {}, classList: { add() {}, remove() {} } };
  const name = { textContent: "" };
  const message = { textContent: "" };
  const label = { textContent: "" };
  const progress = { style: { width: "" } };
  const elements = {
    candyCompanion: panel,
    companionCreature: panel,
    companionName: name,
    companionMessage: message,
    companionStage: label,
    companionProgress: progress
  };
  sandbox.document = {
    documentElement: { dataset: { theme: "candy" } },
    getElementById(id) { return elements[id] || null; }
  };
  try {
    const game = Object.create(Game.prototype);
    for (const [score, expectedName, expectedStage, stageNumber] of [
      [0, "Gumdrop", "Stage 1 · Sweet Sprout", 1],
      [256, "Jellybean", "Stage 2 · Jelly Buddy", 2],
      [1024, "Bonbon", "Stage 3 · Candy Hopper", 3],
      [4096, "Lolli", "Stage 4 · Sugar Guardian", 4],
      [12000, "Prism", "Stage 5 · Legendary Sweet Spirit", 5]
    ]) {
      game.score = score;
      game.renderCandyWorld();
      assert.equal(name.textContent, expectedName);
      assert.equal(label.textContent, expectedStage);
      assert.equal(panel.dataset.stage, String(Number(expectedStage.match(/Stage (\\d)/)[1])));
    }
    assert.equal(progress.style.width, "100%");
  } finally {
    sandbox.document = originalDocument;
  }
});

test("Candy World companion does not update while another theme is active", () => {
  const originalDocument = sandbox.document;
  const panel = { dataset: {}, setAttribute() {} };
  sandbox.document = {
    documentElement: { dataset: { theme: "ocean" } },
    getElementById() { return panel; }
  };
  try {
    const game = Object.create(Game.prototype);
    game.score = 12000;
    game.renderCandyWorld();
    assert.deepEqual(Object.keys(panel.dataset), []);
  } finally {
    sandbox.document = originalDocument;
  }
});
