(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Remix2048LegacyCompletionAdapter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function fail(code, message) {
    const error = new Error(message);
    error.code = code;
    throw error;
  }

  function requireRead(read, name) {
    if (!read || read.ok !== true) fail("LEGACY_READ_UNAVAILABLE", name + " could not be read safely.");
    if (read.value !== null && typeof read.value !== "string") {
      fail("LEGACY_READ_INVALID", name + " must be a string or null.");
    }
    return read.value;
  }

  function createLegacyCompletionAdapter(game) {
    if (!game || typeof game !== "object") throw new TypeError("A Remix2048Web-compatible domain instance is required.");
    const required = [
      "parseUnifiedProgress", "validateProgressPayload", "validatePendingCompletion",
      "readNonNegativeInteger", "normalizePersonalRecords", "updatePersonalRecords",
      "getAchievementDefinitions"
    ];
    const missing = required.filter(name => typeof game[name] !== "function");
    if (missing.length) throw new TypeError("Missing application domain methods: " + missing.join(", "));

    function selectEnvelope(primaryRaw, backupRaw) {
      const primary = game.parseUnifiedProgress(primaryRaw);
      const backup = game.parseUnifiedProgress(backupRaw);
      if (!primary) {
        if (backup) return { envelope: backup, source: "backup" };
        if (primaryRaw !== null || backupRaw !== null) {
          fail("LEGACY_PROGRESS_INVALID", "Canonical progress exists but neither primary nor backup copy is valid.");
        }
        return { envelope: null, source: "empty" };
      }
      if (!backup) return { envelope: primary, source: "primary" };
      return backup.revision > primary.revision
        ? { envelope: backup, source: "backup" }
        : { envelope: primary, source: "primary" };
    }

    function prepare(input) {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        fail("LEGACY_INPUT_INVALID", "A migration input object is required.");
      }
      const primaryRaw = requireRead(input.primaryProgress, "Primary progress");
      const backupRaw = requireRead(input.backupProgress, "Backup progress");
      const legacyBestRaw = requireRead(input.legacyBest, "Legacy best score");
      const completionRaw = requireRead(input.pendingCompletion, "Pending completion journal");
      if (completionRaw === null) fail("LEGACY_COMPLETION_MISSING", "There is no pending completion to convert.");

      let round;
      try { round = JSON.parse(completionRaw); }
      catch { fail("LEGACY_COMPLETION_INVALID", "The pending completion journal is not valid JSON."); }
      if (game.validatePendingCompletion(round) !== true) {
        fail("LEGACY_COMPLETION_INVALID", "The pending completion journal failed application validation.");
      }

      const selected = selectEnvelope(primaryRaw, backupRaw);
      let current, expectedRevision;
      if (selected.envelope) {
        current = cloneJson(selected.envelope.data);
        expectedRevision = selected.envelope.revision;
      } else {
        const legacy = input.legacyProgress;
        if (!legacy || legacy.ok !== true || !legacy.value || typeof legacy.value !== "object" ||
            Array.isArray(legacy.value)) {
          fail("LEGACY_PROGRESS_UNAVAILABLE", "Legacy progress could not be read and normalized safely.");
        }
        current = cloneJson(legacy.value);
        if (game.validateProgressPayload(current, 3) !== true) {
          fail("LEGACY_PROGRESS_INVALID", "The normalized legacy progress payload failed application validation.");
        }
        expectedRevision = 0;
      }

      const preservedLegacyBest = game.readNonNegativeInteger(legacyBestRaw, 0);
      current.stats.bestScore = Math.max(current.stats.bestScore, preservedLegacyBest);
      // Keep the pre-completion base separately: migration must persist this
      // revision first, then finalize the pending round in its own transaction.
      const baseProgress = cloneJson(current);

      if (current.completedRoundIds.includes(round.id)) {
        return {
          status: "already-applied",
          source: selected.source,
          completionId: round.id,
          expectedRevision,
          baseProgress,
          progress: current,
          round: cloneJson(round),
          requiresJournalCleanup: true
        };
      }

      const stats = { ...current.stats };
      stats.games += 1;
      stats.totalMoves += round.moves;
      stats.totalScore += round.score;
      stats.bestScore = Math.max(stats.bestScore, round.score);
      stats.bestTile = Math.max(stats.bestTile, round.highestTile);
      stats.bestCombo = Math.max(stats.bestCombo, round.bestCombo);
      stats.totalMerges += round.merges;

      const history = [{
        at: round.at,
        score: round.score,
        mode: round.mode,
        size: round.size,
        moves: round.moves,
        highestTile: round.highestTile,
        bestCombo: round.bestCombo,
        merges: round.merges,
        tasksCompleted: round.tasksCompleted
      }, ...current.history].slice(0, 20);

      const unlocked = new Set(current.achievements);
      game.getAchievementDefinitions().forEach(item => {
        if (!unlocked.has(item.id) && item.unlocked(stats, history)) unlocked.add(item.id);
      });

      const completedRoundIds = [...current.completedRoundIds, round.id].slice(-500);
      const records = game.updatePersonalRecords(
        game.normalizePersonalRecords(current.records),
        round
      );
      const progress = {
        stats,
        history,
        achievements: Array.from(unlocked),
        completedRoundIds,
        records
      };
      if (game.validateProgressPayload(progress, 3) !== true) {
        fail("LEGACY_RESULT_INVALID", "The transformed progress payload failed application validation.");
      }

      return {
        status: "prepared",
        source: selected.source,
        baseProgress,
        completion: {
          completionId: round.id,
          expectedRevision,
          progress,
          round: cloneJson(round)
        }
      };
    }

    return Object.freeze({ prepare });
  }

  return Object.freeze({ createLegacyCompletionAdapter });
});
