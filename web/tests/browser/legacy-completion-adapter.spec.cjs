"use strict";

const { test, expect } = require("@playwright/test");

async function installAdapter(page) {
  await page.goto("/");
  await page.addScriptTag({ url: "/legacy-completion-adapter.js" });
  // page.evaluate runs in the browser realm; explicitly expose the test
  // domain fixture and input builder instead of relying on Node closures.
  await page.addScriptTag({
    content: `window.makeFakeGame = ${makeFakeGame.toString()};
window.makeInput = ${makeInput.toString()};
window.fixture = ${fixture.toString()};
window.round = ${round.toString()};`
  });
}

function fixture() {
  return {
    stats: { games: 4, totalMoves: 40, bestScore: 128, bestTile: 128, totalScore: 500, bestCombo: 3, totalMerges: 12 },
    history: [],
    achievements: [],
    completedRoundIds: [],
    records: { byModeSize: { "Classic:4": null }, dailyByDate: [] }
  };
}

function round(overrides = {}) {
  return {
    id: "round-2026-12-04-001",
    at: "2026-12-04T08:00:00.000Z",
    score: 256,
    mode: "Classic",
    size: 4,
    moves: 22,
    highestTile: 256,
    bestCombo: 5,
    merges: 8,
    tasksCompleted: 2,
    dailySeed: null,
    ...overrides
  };
}

function reads(primary, backup, completion, legacyBest = "150", legacyProgress = null) {
  return {
    primaryProgress: { ok: true, value: primary },
    backupProgress: { ok: true, value: backup },
    legacyBest: { ok: true, value: legacyBest },
    pendingCompletion: { ok: true, value: JSON.stringify(completion) },
    legacyProgress: legacyProgress ? { ok: true, value: legacyProgress } : null
  };
}

test("adapter converts a validated v3 completion into the normalized IndexedDB journal without writing", async ({ page }) => {
  await installAdapter(page);
  const payload = fixture();
  const result = await page.evaluate(({ payload, completion }) => {
    const game = makeFakeGame();
    const raw = game.makeEnvelope(payload, 7);
    const input = makeInput(raw, null, completion, "200");
    const before = JSON.stringify(input);
    const adapter = window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game);
    const prepared = adapter.prepare(input);
    return { prepared, unchanged: JSON.stringify(input) === before };
  }, { payload, completion: round() });
  expect(result.prepared.status).toBe("prepared");
  expect(result.prepared.source).toBe("primary");
  expect(result.prepared.completion.expectedRevision).toBe(7);
  expect(result.prepared.baseProgress.stats.games).toBe(4);
  expect(result.prepared.baseProgress.stats.bestScore).toBe(200);
  expect(result.prepared.completion.completionId).toBe("round-2026-12-04-001");
  expect(result.prepared.completion.progress.stats.games).toBe(5);
  expect(result.prepared.completion.progress.stats.bestScore).toBe(256);
  expect(result.prepared.completion.progress.stats.totalMoves).toBe(62);
  expect(result.prepared.completion.progress.history[0].score).toBe(256);
  expect(result.prepared.completion.progress.completedRoundIds).toContain("round-2026-12-04-001");
  expect(result.prepared.completion.progress.achievements).toContain("first-win");
  expect(result.unchanged).toBe(true);
});

test("adapter upgrades a validated v2 payload into the normalized v3 progress shape", async ({ page }) => {
  await installAdapter(page);
  const payload = fixture();
  delete payload.records;
  const result = await page.evaluate(({ payload, completion }) => {
    const game = makeFakeGame();
    const raw = game.makeEnvelope(payload, 2, 2);
    return window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game)
      .prepare(makeInput(raw, null, completion, "0"));
  }, { payload, completion: round() });
  expect(result.status).toBe("prepared");
  expect(result.completion.expectedRevision).toBe(2);
  expect(result.completion.progress.records.byModeSize["Classic:4"].score).toBe(256);
  expect(result.completion.progress.stats.games).toBe(5);
});

test("adapter selects the newest valid backup when the primary is corrupt", async ({ page }) => {
  await installAdapter(page);
  const older = fixture();
  older.stats.games = 2;
  const newer = fixture();
  newer.stats.games = 9;
  const result = await page.evaluate(({ older, newer, completion }) => {
    const game = makeFakeGame();
    const input = makeInput("{broken", game.makeEnvelope(newer, 12), completion, "0");
    const prepared = window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
    return prepared;
  }, { older, newer, completion: round() });
  expect(result.source).toBe("backup");
  expect(result.completion.expectedRevision).toBe(12);
  expect(result.completion.progress.stats.games).toBe(10);
});

test("adapter refuses to overwrite two invalid existing canonical progress copies", async ({ page }) => {
  await installAdapter(page);
  const result = await page.evaluate(({ completion, legacy }) => {
    const game = makeFakeGame();
    const input = makeInput("{bad-primary", "{bad-backup", completion, "0", legacy);
    try {
      window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
      return null;
    } catch (error) { return error.code; }
  }, { completion: round(), legacy: fixture() });
  expect(result).toBe("LEGACY_PROGRESS_INVALID");
});

test("adapter marks a completion already present in completedRoundIds without applying it twice", async ({ page }) => {
  await installAdapter(page);
  const payload = fixture();
  payload.completedRoundIds = ["round-2026-12-04-001"];
  const result = await page.evaluate(({ payload, completion }) => {
    const game = makeFakeGame();
    const input = makeInput(game.makeEnvelope(payload, 4), null, completion, "0");
    return window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
  }, { payload, completion: round() });
  expect(result.status).toBe("already-applied");
  expect(result.requiresJournalCleanup).toBe(true);
  expect(result.expectedRevision).toBe(4);
  expect(result.progress.stats.games).toBe(4);
});

test("adapter starts at revision zero when only validated legacy progress exists", async ({ page }) => {
  await installAdapter(page);
  const legacy = fixture();
  const result = await page.evaluate(({ completion, legacy }) => {
    const game = makeFakeGame();
    const input = makeInput(null, null, completion, "300", legacy);
    return window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
  }, { completion: round(), legacy });
  expect(result.status).toBe("prepared");
  expect(result.source).toBe("empty");
  expect(result.completion.expectedRevision).toBe(0);
  expect(result.baseProgress.stats.games).toBe(4);
  expect(result.baseProgress.stats.bestScore).toBe(300);
  expect(result.completion.progress.stats.bestScore).toBe(300);
  expect(result.completion.progress.stats.games).toBe(5);
});

test("adapter rejects unavailable reads, malformed journals, and invalid rounds", async ({ page }) => {
  await installAdapter(page);
  const result = await page.evaluate(({ completion }) => {
    const game = makeFakeGame();
    const adapter = window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game);
    const unavailable = makeInput(null, null, completion, "0", fixture());
    unavailable.primaryProgress = { ok: false, value: null };
    let readCode;
    try { adapter.prepare(unavailable); } catch (error) { readCode = error.code; }
    const malformed = makeInput(null, null, completion, "0", fixture());
    malformed.pendingCompletion.value = "{bad";
    let malformedCode;
    try { adapter.prepare(malformed); } catch (error) { malformedCode = error.code; }
    const invalidRound = makeInput(null, null, { ...completion, score: -1 }, "0", fixture());
    let roundCode;
    try { adapter.prepare(invalidRound); } catch (error) { roundCode = error.code; }
    return { readCode, malformedCode, roundCode };
  }, { completion: round() });
  expect(result).toEqual({
    readCode: "LEGACY_READ_UNAVAILABLE",
    malformedCode: "LEGACY_COMPLETION_INVALID",
    roundCode: "LEGACY_COMPLETION_INVALID"
  });
});

test("adapter requires a valid legacy payload when canonical progress is absent", async ({ page }) => {
  await installAdapter(page);
  const result = await page.evaluate(({ completion }) => {
    const game = makeFakeGame();
    const input = makeInput(null, null, completion, "0", null);
    try {
      window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
      return null;
    } catch (error) { return error.code; }
  }, { completion: round() });
  expect(result).toBe("LEGACY_PROGRESS_UNAVAILABLE");
});

function makeFakeGame() {
  return {
    checksumProgressPayload(payload) {
      const input = JSON.stringify(payload);
      let hash = 2166136261;
      for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(16).padStart(8, "0");
    },
    validateProgressPayload(payload, version) {
      return !!payload && [2, 3].includes(version) && !!payload.stats &&
        Number.isSafeInteger(payload.stats.games) &&
        Array.isArray(payload.history) && Array.isArray(payload.achievements) &&
        Array.isArray(payload.completedRoundIds) &&
        (version === 2 ? !Object.prototype.hasOwnProperty.call(payload, "records") : !!payload.records);
    },
    validatePendingCompletion(record) {
      return !!record && typeof record.id === "string" && record.id.length > 0 &&
        typeof record.at === "string" && !Number.isNaN(Date.parse(record.at)) &&
        ["Classic", "Timed", "Steps", "Daily"].includes(record.mode) &&
        Number.isInteger(record.size) && record.size >= 3 && record.size <= 6 &&
        ["score", "moves", "highestTile", "bestCombo", "merges", "tasksCompleted"]
          .every(key => Number.isSafeInteger(record[key]) && record[key] >= 0);
    },
    parseUnifiedProgress(raw) {
      if (typeof raw !== "string" || !raw) return null;
      try {
        const envelope = JSON.parse(raw);
        if (![2, 3].includes(envelope.version) || !Number.isSafeInteger(envelope.revision) ||
            !this.validateProgressPayload(envelope.data, envelope.version) ||
            this.checksumProgressPayload(envelope.data) !== envelope.checksum) return null;
        return envelope;
      } catch { return null; }
    },
    makeEnvelope(data, revision, version = 3) {
      return JSON.stringify({ version, revision, checksum: this.checksumProgressPayload(data), data });
    },
    readNonNegativeInteger(value, fallback = 0) {
      const number = Number(value);
      return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
    },
    normalizePersonalRecords(records) { return records || { byModeSize: { "Classic:4": null }, dailyByDate: [] }; },
    updatePersonalRecords(records, completion) {
      return { ...records, byModeSize: { ...records.byModeSize,
        "Classic:4": { at: completion.at, score: completion.score, highestTile: completion.highestTile,
          moves: completion.moves, bestCombo: completion.bestCombo } } };
    },
    getAchievementDefinitions() {
      return [{ id: "first-win", unlocked: stats => stats.games > 0 }];
    }
  };
}

function makeInput(primary, backup, completion, legacyBest, legacyProgress) {
  return {
    primaryProgress: { ok: true, value: primary },
    backupProgress: { ok: true, value: backup },
    legacyBest: { ok: true, value: legacyBest },
    pendingCompletion: { ok: true, value: JSON.stringify(completion) },
    legacyProgress: legacyProgress ? { ok: true, value: legacyProgress } : null
  };
}


test("adapter caps history and completed-round identifiers at the application's limits", async ({ page }) => {
  await installAdapter(page);
  const payload = fixture();
  payload.history = Array.from({ length: 20 }, (_, index) => ({
    at: `2026-11-${String(20 - index).padStart(2, "0")}T00:00:00.000Z`,
    score: index, mode: "Classic", size: 4, moves: index,
    highestTile: 2, bestCombo: 0, merges: 0, tasksCompleted: 0
  }));
  payload.completedRoundIds = Array.from({ length: 500 }, (_, index) => `old-${index}`);
  const result = await page.evaluate(({ payload, completion }) => {
    const game = makeFakeGame();
    const input = makeInput(game.makeEnvelope(payload, 21), null, completion, "0");
    return window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game).prepare(input);
  }, { payload, completion: round() });
  expect(result.completion.progress.history).toHaveLength(20);
  expect(result.completion.progress.history[0].score).toBe(256);
  expect(result.completion.progress.completedRoundIds).toHaveLength(500);
  expect(result.completion.progress.completedRoundIds).not.toContain("old-0");
  expect(result.completion.progress.completedRoundIds.at(-1)).toBe("round-2026-12-04-001");
});

test("repeated preparation from identical legacy bytes is deterministic", async ({ page }) => {
  await installAdapter(page);
  const payload = fixture();
  const result = await page.evaluate(({ payload, completion }) => {
    const game = makeFakeGame();
    const input = makeInput(game.makeEnvelope(payload, 3), null, completion, "0");
    const adapter = window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game);
    return [adapter.prepare(input), adapter.prepare(input)];
  }, { payload, completion: round() });
  expect(result[0]).toEqual(result[1]);
});


test("legacy adapter transforms a completion using the live Remix2048Web domain instance", async ({ page }) => {
  await page.route("**/app.js", async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace(
      "new Remix2048Web();",
      "window.__phase100LiveGame = new Remix2048Web();"
    );
    await route.fulfill({ response, body: source });
  });
  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.__phase100LiveGame));
  await page.addScriptTag({ url: "/legacy-completion-adapter.js" });
  const result = await page.evaluate(async () => {
    const game = window.__phase100LiveGame;
    if (game.ownershipInitializationPromise) await game.ownershipInitializationPromise;
    const legacyProgress = game.buildLegacyProgressPayload();
    const completion = {
      id: "live-domain-round",
      at: "2026-12-04T08:00:00.000Z",
      score: 320,
      mode: "Classic",
      size: 4,
      moves: 24,
      highestTile: 256,
      bestCombo: 4,
      merges: 9,
      tasksCompleted: 1,
      dailySeed: null
    };
    const input = {
      primaryProgress: { ok: true, value: null },
      backupProgress: { ok: true, value: null },
      legacyBest: { ok: true, value: null },
      pendingCompletion: { ok: true, value: JSON.stringify(completion) },
      legacyProgress: { ok: true, value: legacyProgress }
    };
    return window.Remix2048LegacyCompletionAdapter
      .createLegacyCompletionAdapter(game).prepare(input);
  });
  expect(result.status).toBe("prepared");
  expect(result.source).toBe("empty");
  expect(result.completion.expectedRevision).toBe(0);
  expect(result.completion.progress.stats.games).toBe(1);
  expect(result.completion.progress.stats.bestScore).toBe(320);
  expect(result.completion.progress.completedRoundIds).toContain("live-domain-round");
  expect(result.completion.progress.records.byModeSize["Classic:4"].score).toBe(320);
});


test("live legacy completion stages into an isolated IndexedDB database and finalizes exactly once", async ({ page }) => {
  await page.route("**/app.js", async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace(
      "new Remix2048Web();",
      "window.__phase100LiveGame = new Remix2048Web();"
    );
    await route.fulfill({ response, body: source });
  });
  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.__phase100LiveGame));
  await page.addScriptTag({ url: "/progress-storage.js" });
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  await page.addScriptTag({ url: "/legacy-completion-adapter.js" });

  const result = await page.evaluate(async () => {
    const game = window.__phase100LiveGame;
    if (game.ownershipInitializationPromise) await game.ownershipInitializationPromise;
    const legacyProgress = game.buildLegacyProgressPayload();
    const completionRound = {
      id: "live-idb-migration-round",
      at: "2026-12-04T08:00:00.000Z",
      score: 512,
      mode: "Classic",
      size: 4,
      moves: 30,
      highestTile: 512,
      bestCombo: 6,
      merges: 12,
      tasksCompleted: 1,
      dailySeed: null
    };
    const localBefore = JSON.stringify(Object.fromEntries(
      Array.from({ length: localStorage.length }, (_, index) => {
        const key = localStorage.key(index);
        return [key, localStorage.getItem(key)];
      })
    ));
    const prepared = window.Remix2048LegacyCompletionAdapter
      .createLegacyCompletionAdapter(game).prepare({
        primaryProgress: { ok: true, value: localStorage.getItem(game.getLocalProgressKey()) },
        backupProgress: { ok: true, value: localStorage.getItem(game.getLocalProgressBackupKey()) },
        legacyBest: { ok: true, value: localStorage.getItem("remix2048_best") },
        pendingCompletion: { ok: true, value: JSON.stringify(completionRound) },
        legacyProgress: { ok: true, value: legacyProgress }
      });
    const validateRecords = window.Remix2048ProgressRecordValidator
      .createApplicationProgressValidator(game);
    const owner = { ownerId: "legacy-adapter-test-owner", sessionEpoch: "legacy-adapter-test-epoch" };
    const lease = { token: "legacy-adapter-test-lease" };
    const fingerprint = "legacy-adapter-test-source-fingerprint";
    const databaseName = "phase100b-live-legacy-flow-" + crypto.randomUUID();
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch,
      validateMigrationLease: (candidate, source) => candidate.token === lease.token && source === fingerprint,
      validateRecords
    });
    try {
      await service.open();
      const migration = await service.migrateValidatedSnapshot({
        progress: { ...prepared.baseProgress, revision: prepared.completion.expectedRevision },
        pendingCompletion: prepared.completion
      }, fingerprint, lease);
      const staged = await service.inspect();
      const finalized = await service.finalizeCompletion(prepared.completion, owner);
      const completed = await service.inspect();
      const localAfter = JSON.stringify(Object.fromEntries(
        Array.from({ length: localStorage.length }, (_, index) => {
          const key = localStorage.key(index);
          return [key, localStorage.getItem(key)];
        })
      ));
      return {
        migration,
        stagedStatus: staged.status,
        stagedRevision: staged.records.progress.revision,
        stagedJournal: staged.records.pendingCompletion.completionId,
        finalized: finalized.status,
        completedStatus: completed.status,
        completedRevision: completed.records.progress.revision,
        completedGames: completed.records.progress.stats.games,
        completedId: completed.records.progress.lastCompletionId,
        pendingAfter: completed.records.pendingCompletion,
        localStorageUnchanged: localBefore === localAfter
      };
    } finally {
      service.close();
    }
  });

  expect(result.migration.status).toBe("migrated");
  expect(result.stagedStatus).toBe("recoverable");
  expect(result.stagedRevision).toBe(0);
  expect(result.stagedJournal).toBe("live-idb-migration-round");
  expect(result.finalized).toBe("committed");
  expect(result.completedStatus).toBe("valid");
  expect(result.completedRevision).toBe(1);
  expect(result.completedGames).toBe(1);
  expect(result.completedId).toBe("live-idb-migration-round");
  expect(result.pendingAfter).toBeUndefined();
  expect(result.localStorageUnchanged).toBe(true);
});
