(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Remix2048ProgressRecordValidator = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function stableStringify(value) {
    const ancestors = new WeakSet();
    function normalize(item) {
      if (item === null || typeof item !== "object") return item;
      if (ancestors.has(item)) throw new TypeError("Cyclic record data.");
      ancestors.add(item);
      let result;
      if (Array.isArray(item)) result = item.map(normalize);
      else {
        result = Object.create(null);
        for (const key of Object.keys(item).sort()) result[key] = normalize(item[key]);
      }
      ancestors.delete(item);
      return result;
    }
    return JSON.stringify(normalize(value));
  }

  function createProgressRecordValidator(validators = {}) {
    const validateProgressPayload = validators.validateProgressPayload;
    const validatePendingCompletion = validators.validatePendingCompletion;
    const validateActiveSession = validators.validateActiveSession;
    const required = [validateProgressPayload, validatePendingCompletion, validateActiveSession];
    if (!required.every(item => typeof item === "function")) {
      return () => ({
        status: "unverified",
        reason: "missing-domain-validator",
        missing: [
          typeof validateProgressPayload !== "function" ? "validateProgressPayload" : null,
          typeof validatePendingCompletion !== "function" ? "validatePendingCompletion" : null,
          typeof validateActiveSession !== "function" ? "validateActiveSession" : null
        ].filter(Boolean)
      });
    }

    function validateProgressRecord(record) {
      if (!isPlainObject(record) || !Number.isSafeInteger(record.revision) || record.revision < 0) {
        return { valid: false, reason: "invalid-progress-envelope" };
      }
      const payload = Object.create(null);
      for (const key of Object.keys(record)) {
        if (key !== "revision" && key !== "lastCompletionId") payload[key] = record[key];
      }
      if (record.lastCompletionId !== undefined &&
          (typeof record.lastCompletionId !== "string" || !record.lastCompletionId ||
           !Array.isArray(payload.completedRoundIds) || !payload.completedRoundIds.includes(record.lastCompletionId))) {
        return { valid: false, reason: "invalid-last-completion-id" };
      }
      const version = Object.prototype.hasOwnProperty.call(payload, "records") ? 3 : 2;
      let valid = false;
      try { valid = validateProgressPayload(payload, version) === true; } catch {}
      return valid
        ? { valid: true, revision: record.revision, lastCompletionId: record.lastCompletionId, payload }
        : { valid: false, reason: "invalid-progress-payload" };
    }

    function validateSessionRecord(record) {
      if (!isPlainObject(record) || !isPlainObject(record.snapshot) ||
          !Number.isSafeInteger(record.sequence) || record.sequence < 1 ||
          typeof record.sessionEpoch !== "string" || !record.sessionEpoch ||
          typeof record.ownerId !== "string" || !record.ownerId ||
          typeof record.committedAt !== "string" || Number.isNaN(Date.parse(record.committedAt))) {
        return { valid: false, reason: "invalid-session-envelope" };
      }
      let valid = false;
      try { valid = validateActiveSession(record.snapshot) === true; } catch {}
      return valid
        ? { valid: true, sequence: record.sequence, sessionEpoch: record.sessionEpoch, snapshot: record.snapshot }
        : { valid: false, reason: "invalid-session-snapshot" };
    }

    function invalid(reason, source) {
      return { status: "invalid", reason, source };
    }

    return function validateRecords(records) {
      if (!isPlainObject(records)) return invalid("record-map-not-object");
      const keys = Object.keys(records);
      if (keys.length === 0) return { status: "empty", reason: "no-canonical-records" };

      const hasProgress = Object.prototype.hasOwnProperty.call(records, "progress");
      const hasProgressBackup = Object.prototype.hasOwnProperty.call(records, "progressBackup");
      const primary = hasProgress ? validateProgressRecord(records.progress) : null;
      const backup = hasProgressBackup ? validateProgressRecord(records.progressBackup) : null;
      if (hasProgress && !primary.valid && hasProgressBackup && !backup.valid) {
        return invalid("both-progress-copies-invalid", "none");
      }
      if (hasProgress && !primary.valid && !hasProgressBackup) {
        return invalid(primary.reason, "progress");
      }
      if (!hasProgress && hasProgressBackup && !backup.valid) {
        return invalid(backup.reason, "progressBackup");
      }

      let progressSource = primary && primary.valid ? "progress" : null;
      let progressRecord = primary && primary.valid ? primary : null;
      let progressStatus = "valid";
      if ((!primary || !primary.valid) && backup && backup.valid) {
        progressSource = "progressBackup";
        progressRecord = backup;
        progressStatus = "recoverable";
      } else if (primary && primary.valid && backup && backup.valid) {
        if (primary.revision === backup.revision) {
          let same = false;
          try { same = stableStringify(primary.payload) === stableStringify(backup.payload); } catch {}
          if (!same) return invalid("equal-revision-progress-divergence", "progress");
        } else if (backup.revision > primary.revision) {
          progressSource = "progressBackup";
          progressRecord = backup;
          progressStatus = "recoverable";
        }
      }

      const hasActive = Object.prototype.hasOwnProperty.call(records, "activeSession");
      const hasActiveBackup = Object.prototype.hasOwnProperty.call(records, "activeSessionBackup");
      const active = hasActive ? validateSessionRecord(records.activeSession) : null;
      const activeBackup = hasActiveBackup ? validateSessionRecord(records.activeSessionBackup) : null;
      if (hasActive && !active.valid && hasActiveBackup && !activeBackup.valid) {
        return invalid("both-active-session-copies-invalid", "activeSession");
      }
      if (hasActive && !active.valid && !hasActiveBackup) {
        return invalid(active.reason, "activeSession");
      }
      if (!hasActive && hasActiveBackup && !activeBackup.valid) {
        return invalid(activeBackup.reason, "activeSessionBackup");
      }

      let activeSource = active && active.valid ? "activeSession" : null;
      let activeStatus = "valid";
      if ((!active || !active.valid) && activeBackup && activeBackup.valid) {
        activeSource = "activeSessionBackup";
        activeStatus = "recoverable";
      } else if (active && active.valid && activeBackup && activeBackup.valid &&
          active.sessionEpoch === activeBackup.sessionEpoch &&
          activeBackup.sequence > active.sequence) {
        activeSource = "activeSessionBackup";
        activeStatus = "recoverable";
      } else if (active && active.valid && activeBackup && activeBackup.valid &&
          active.sessionEpoch === activeBackup.sessionEpoch &&
          active.sequence === activeBackup.sequence) {
        let same = false;
        try { same = stableStringify(active.snapshot) === stableStringify(activeBackup.snapshot); } catch {}
        if (!same) return invalid("equal-sequence-session-divergence", "activeSession");
      }

      if (Object.prototype.hasOwnProperty.call(records, "migrationMetadata")) {
        const metadata = records.migrationMetadata;
        if (!isPlainObject(metadata) || metadata.version !== 1 ||
            typeof metadata.sourceFingerprint !== "string" || !metadata.sourceFingerprint ||
            typeof metadata.migratedAt !== "string" || Number.isNaN(Date.parse(metadata.migratedAt)) ||
            !progressRecord) {
          return invalid("invalid-migration-metadata", "migrationMetadata");
        }
      }

      let journalStatus = "none";
      if (Object.prototype.hasOwnProperty.call(records, "pendingCompletion")) {
        const journal = records.pendingCompletion;
        if (!isPlainObject(journal) || typeof journal.completionId !== "string" || !journal.completionId ||
            !Number.isSafeInteger(journal.expectedRevision) || journal.expectedRevision < 0 ||
            !isPlainObject(journal.progress) || !isPlainObject(journal.round) ||
            journal.round.id !== journal.completionId) {
          return invalid("invalid-completion-journal", "pendingCompletion");
        }
        let roundValid = false, payloadValid = false;
        try { roundValid = validatePendingCompletion(journal.round) === true; } catch {}
        const payloadVersion = Object.prototype.hasOwnProperty.call(journal.progress, "records") ? 3 : 2;
        try { payloadValid = validateProgressPayload(journal.progress, payloadVersion) === true; } catch {}
        if (!roundValid || !payloadValid || !Array.isArray(journal.progress.completedRoundIds) ||
            !journal.progress.completedRoundIds.includes(journal.completionId)) {
          return invalid("invalid-completion-payload", "pendingCompletion");
        }
        const alreadyApplied = Boolean(progressRecord &&
          (progressRecord.lastCompletionId === journal.completionId ||
           progressRecord.payload.completedRoundIds.includes(journal.completionId)));
        if (!alreadyApplied && progressRecord &&
            progressRecord.revision !== journal.expectedRevision) {
          return invalid("completion-revision-conflict", "pendingCompletion");
        }
        if (!alreadyApplied && !progressRecord && journal.expectedRevision !== 0) {
          return invalid("completion-revision-conflict", "pendingCompletion");
        }
        journalStatus = alreadyApplied ? "cleanup-required" : "finalization-required";
      }

      if (journalStatus !== "none" || progressStatus === "recoverable" || activeStatus === "recoverable") {
        return {
          status: "recoverable",
          reason: journalStatus !== "none" ? journalStatus
            : progressStatus === "recoverable" ? "progress-backup-selected" : "active-session-backup-selected",
          source: journalStatus !== "none" ? "pendingCompletion"
            : progressStatus === "recoverable" ? progressSource : activeSource
        };
      }
      return { status: "valid", reason: "all-present-records-valid", source: progressSource || activeSource || "records" };
    };
  }

  function createApplicationProgressValidator(game) {
    if (!game || typeof game !== "object") {
      throw new TypeError("A Remix2048Web instance is required.");
    }
    const required = ["validateProgressPayload", "validatePendingCompletion", "validateActiveSession"];
    const missing = required.filter(name => typeof game[name] !== "function");
    if (missing.length) {
      throw new TypeError("Missing application validators: " + missing.join(", "));
    }
    return createProgressRecordValidator({
      validateProgressPayload: game.validateProgressPayload.bind(game),
      validatePendingCompletion: game.validatePendingCompletion.bind(game),
      validateActiveSession: game.validateActiveSession.bind(game)
    });
  }

  return Object.freeze({ createProgressRecordValidator, createApplicationProgressValidator });
});
