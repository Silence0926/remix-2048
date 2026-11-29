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
  localStorage: {
    values: new Map(),
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null; },
    setItem(key, value) { this.values.set(key, String(value)); }
  },
  console
};
vm.runInNewContext(source + "\nglobalThis.__Remix2048Web = Remix2048Web;\nglobalThis.__RNG = RNG;", sandbox);

const Game = sandbox.__Remix2048Web;
const RNGClass = sandbox.__RNG;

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
