(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Remix2048ProgressStorage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_DB_NAME = "remix2048-player-data-prototype";
  const DB_VERSION = 1;
  const STORE = "records";
  const MIGRATION_VERSION = 1;
  const transactionErrors = new WeakMap();

  class StorageError extends Error {
    constructor(code, operation, cause, message) {
      super(message || code);
      this.name = "StorageError";
      this.code = code;
      this.operation = operation;
      if (cause !== undefined) this.cause = cause;
    }
  }

  function fail(code, operation, cause, message) {
    return new StorageError(code, operation, cause, message);
  }

  function requestError(error, operation) {
    if (error && error.name === "QuotaExceededError") {
      return fail("STORAGE_QUOTA_EXCEEDED", operation, error);
    }
    return fail("STORAGE_WRITE_FAILED", operation, error);
  }

  function validateSnapshot(snapshot, operation) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      throw fail("STORAGE_INVALID_DATA", operation, null, "A validated snapshot object is required.");
    }
  }

  function validateJsonData(value, operation) {
    const ancestors = new WeakSet();
    function visit(item) {
      if (item === null || typeof item === "string" || typeof item === "boolean") return;
      if (typeof item === "number") {
        if (!Number.isFinite(item)) throw new TypeError("Completion numbers must be finite.");
        return;
      }
      if (typeof item !== "object") throw new TypeError("Completion data must contain only JSON-compatible values.");
      if (ancestors.has(item)) throw new TypeError("Cyclic completion data is not supported.");
      const prototype = Object.getPrototypeOf(item);
      if (Array.isArray(item)) {
        if (prototype !== Array.prototype) throw new TypeError("Completion arrays must be ordinary arrays.");
        if (Object.getOwnPropertySymbols(item).length) {
          throw new TypeError("Symbol completion keys are not supported.");
        }
        const ownNames = Object.getOwnPropertyNames(item);
        for (const key of ownNames) {
          if (key === "length") continue;
          const index = Number(key);
          if (!Number.isInteger(index) || index < 0 || String(index) !== key || index >= item.length) {
            throw new TypeError("Custom array properties are not supported.");
          }
        }
        ancestors.add(item);
        for (let index = 0; index < item.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(item, String(index));
          if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") || !descriptor.enumerable) {
            throw new TypeError("Sparse arrays and array accessors are not supported.");
          }
          visit(descriptor.value);
        }
        ancestors.delete(item);
        return;
      }
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError("Completion objects must be plain objects.");
      }
      ancestors.add(item);
      for (const key of Reflect.ownKeys(item)) {
        if (typeof key !== "string") {
          throw new TypeError("Symbol completion keys are not supported.");
        }
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") || !descriptor.enumerable) {
          throw new TypeError("Completion accessors and non-enumerable properties are not supported.");
        }
        visit(descriptor.value);
      }
      ancestors.delete(item);
    }
    try {
      visit(value);
      stableStringify(value);
    } catch (error) {
      throw fail("STORAGE_INVALID_DATA", operation, error);
    }
  }

  function stableStringify(value) {
    const ancestors = new WeakSet();
    function normalize(item) {
      if (item === null || typeof item !== "object") return item;
      if (ancestors.has(item)) throw new TypeError("Cyclic completion data is not supported.");
      ancestors.add(item);
      let normalized;
      if (Array.isArray(item)) {
        normalized = item.map(normalize);
      } else {
        normalized = Object.create(null);
        for (const key of Object.keys(item).sort()) normalized[key] = normalize(item[key]);
      }
      ancestors.delete(item);
      return normalized;
    }
    return JSON.stringify(normalize(value));
  }

  function validateOwner(owner, validate, operation) {
    if (!owner || typeof owner.ownerId !== "string" || !owner.ownerId ||
        typeof owner.sessionEpoch !== "string" || !owner.sessionEpoch) {
      throw fail("STORAGE_NOT_OWNER", operation, null, "A valid owner token is required.");
    }
    let valid = false;
    try { valid = validate(owner) === true; }
    catch (error) { throw fail("STORAGE_NOT_OWNER", operation, error); }
    if (!valid) throw fail("STORAGE_NOT_OWNER", operation);
  }

  function makeTransactionPromise(tx, operation) {
    return new Promise((resolve, reject) => {
      let settled = false;
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      tx.onabort = () => {
        if (settled) return;
        settled = true;
        reject(transactionErrors.get(tx) || fail(
          tx.error && tx.error.name === "QuotaExceededError" ? "STORAGE_QUOTA_EXCEEDED" : "STORAGE_WRITE_FAILED",
          operation,
          tx.error || undefined
        ));
      };
      tx.onerror = () => {
        if (settled) return;
        settled = true;
        reject(transactionErrors.get(tx) || fail("STORAGE_WRITE_FAILED", operation, tx.error || undefined));
      };
    });
  }

  function createProgressStorage(options = {}) {
    const indexedDBImpl = Object.prototype.hasOwnProperty.call(options, "indexedDB")
      ? options.indexedDB
      : (typeof indexedDB !== "undefined" ? indexedDB : null);
    const databaseName = options.databaseName || DEFAULT_DB_NAME;
    const validateOwnerToken = typeof options.validateOwner === "function"
      ? options.validateOwner
      : () => false;
    const validateMigrationLease = typeof options.validateMigrationLease === "function"
      ? options.validateMigrationLease
      : () => false;
    const validateRecords = typeof options.validateRecords === "function"
      ? options.validateRecords
      : null;
    const integrityApi = options.progressIntegrity ||
      (typeof globalThis !== "undefined" ? globalThis.Remix2048ProgressIntegrity : null);
    const hasIntegrityApi = integrityApi &&
      typeof integrityApi.createProgressIntegrity === "function" &&
      typeof integrityApi.verifyProgressIntegrity === "function";
    const BroadcastChannelImpl = Object.prototype.hasOwnProperty.call(options, "BroadcastChannel")
      ? options.BroadcastChannel
      : (typeof BroadcastChannel !== "undefined" ? BroadcastChannel : null);
    const onStateChange = typeof options.onStateChange === "function"
      ? options.onStateChange
      : () => {};
    const onLifecycleEvent = typeof options.onLifecycleEvent === "function"
      ? options.onLifecycleEvent
      : () => {};
    const blockedTimeoutMs = Number.isFinite(options.blockedTimeoutMs)
      ? Math.max(0, options.blockedTimeoutMs)
      : 10000;

    let db = null;
    let state = "uninitialized";
    let closed = false;
    let checkpointQueue = Promise.resolve();
    let latestQueuedSequence = new Map();
    let latestCommittedSequence = new Map();
    const subscribers = new Set();
    let broadcastChannel = null;
    const instanceId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "storage-instance-" + Math.random().toString(36).slice(2);

    function connectBroadcastChannel() {
      if (broadcastChannel || !BroadcastChannelImpl) return;
      try {
        broadcastChannel = new BroadcastChannelImpl("remix2048-storage:" + databaseName);
        broadcastChannel.onmessage = event => {
          const message = event && event.data;
          if (!message || message.protocol !== 1 || message.type !== "commit" ||
              message.databaseName !== databaseName || message.senderId === instanceId ||
              typeof message.operation !== "string") return;
          notifySubscribers({
            type: "remote-commit",
            operation: message.operation,
            databaseName,
            requiresRefresh: true
          });
        };
      } catch {
        broadcastChannel = null;
      }
    }

    function broadcastCommit(operation) {
      if (!broadcastChannel) return;
      try {
        broadcastChannel.postMessage({
          protocol: 1,
          type: "commit",
          databaseName,
          senderId: instanceId,
          operation
        });
      } catch {
        try { broadcastChannel.close(); } catch {}
        broadcastChannel = null;
      }
    }

    function notifySubscribers(event) {
      for (const listener of subscribers) {
        try { listener(event); } catch {}
      }
    }

    function setState(next) {
      state = next;
      try { onStateChange(next); } catch {}
    }

    function requireOpen(operation) {
      if (state === "versionchange") throw fail("STORAGE_VERSION_CHANGED", operation);
      if (closed || !db) throw fail("STORAGE_CLOSED", operation);
    }

    function open() {
      if (closed) return Promise.reject(fail("STORAGE_CLOSED", "open"));
      if (db) return Promise.resolve({ status: "opened", schemaVersion: db.version });
      if (!indexedDBImpl || typeof indexedDBImpl.open !== "function") {
        setState("unavailable");
        return Promise.reject(fail("STORAGE_UNAVAILABLE", "open"));
      }
      setState("opening");
      return new Promise((resolve, reject) => {
        let request;
        let blockedTimer = null;
        let blocked = false;
        let timedOut = false;
        try { request = indexedDBImpl.open(databaseName, DB_VERSION); }
        catch (error) {
          setState("failed");
          reject(fail("STORAGE_UNAVAILABLE", "open", error));
          return;
        }
        const clearBlockedTimer = () => {
          if (blockedTimer !== null) clearTimeout(blockedTimer);
          blockedTimer = null;
        };
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
        };
        request.onblocked = () => {
          blocked = true;
          setState("blocked");
          try { onStateChange("blocked"); } catch {}
          blockedTimer = setTimeout(() => {
            if (!db) {
              timedOut = true;
              setState("blocked");
              reject(fail("STORAGE_BLOCKED", "open"));
            }
          }, blockedTimeoutMs);
        };
        request.onerror = () => {
          clearBlockedTimer();
          setState("failed");
          const cause = request.error || undefined;
          if (cause && cause.name === "VersionError") {
            reject(fail("STORAGE_VERSION_MISMATCH", "open", cause));
            return;
          }
          reject(fail(blocked ? "STORAGE_BLOCKED" : "STORAGE_UNAVAILABLE", "open", cause));
        };
        request.onsuccess = () => {
          clearBlockedTimer();
          if (closed || timedOut) {
            request.result.close();
            reject(fail("STORAGE_CLOSED", "open"));
            return;
          }
          db = request.result;
          db.onversionchange = event => {
            const connection = db;
            if (!connection) return;
            db = null;
            try { connection.close(); } catch {}
            setState("versionchange");
            const lifecycleEvent = {
              type: "versionchange",
              oldVersion: event.oldVersion,
              newVersion: event.newVersion,
              databaseName,
              action: "connection-closed"
            };
            try { onLifecycleEvent(lifecycleEvent); } catch {}
          };
          connectBroadcastChannel();
          setState("ready");
          resolve({ status: "opened", schemaVersion: db.version });
        };
      });
    }

    function readRecords(operation) {
      requireOpen(operation);
      return new Promise((resolve, reject) => {
        let tx;
        try { tx = db.transaction(STORE, "readonly"); }
        catch (error) { reject(fail("STORAGE_READ_FAILED", operation, error)); return; }
        const done = makeTransactionPromise(tx, operation).catch(error => {
          throw fail("STORAGE_READ_FAILED", operation, error);
        });
        const keysRequest = tx.objectStore(STORE).getAllKeys();
        const valuesRequest = tx.objectStore(STORE).getAll();
        let keys;
        let values;
        let keysReady = false;
        let valuesReady = false;
        let settled = false;
        const finish = () => {
          if (!keysReady || !valuesReady || settled) return;
          settled = true;
          done.then(() => resolve(Object.fromEntries(keys.map((key, index) => [key, values[index]]))), reject);
        };
        keysRequest.onsuccess = () => { keys = keysRequest.result; keysReady = true; finish(); };
        valuesRequest.onsuccess = () => { values = valuesRequest.result; valuesReady = true; finish(); };
        keysRequest.onerror = valuesRequest.onerror = () => {
          if (settled) return;
          settled = true;
          try { tx.abort(); } catch {}
          reject(fail("STORAGE_READ_FAILED", operation, keysRequest.error || valuesRequest.error || undefined));
        };
      });
    }

    async function verifyProgressPair(records, key) {
      if (!Object.prototype.hasOwnProperty.call(records, key)) return { status: "missing" };
      const descriptorKey = key === "progress" ? "progressIntegrity" : "progressBackupIntegrity";
      if (!Object.prototype.hasOwnProperty.call(records, descriptorKey)) return { status: "legacy-unverified" };
      if (!hasIntegrityApi) return { status: "unavailable" };
      try {
        const valid = await integrityApi.verifyProgressIntegrity(records[key], records[descriptorKey]);
        return { status: valid ? "verified" : "mismatch" };
      } catch (error) { return { status: "invalid", error }; }
    }

    async function inspectIntegrity() {
      const records = await readRecords("inspectIntegrity");
      const [primary, backup] = await Promise.all([
        verifyProgressPair(records, "progress"), verifyProgressPair(records, "progressBackup")
      ]);
      const domain = classifyRecords(records);
      let status = domain.status;
      let source = "progress";
      if (primary.status === "mismatch" || primary.status === "invalid") {
        if (backup.status === "verified" && domain.status !== "invalid") { status = "recoverable"; source = "progressBackup"; }
        else status = "invalid";
      } else if (primary.status === "missing" && backup.status === "verified" && domain.status !== "invalid") {
        status = "recoverable"; source = "progressBackup";
      } else if (primary.status === "legacy-unverified" || primary.status === "unavailable" || backup.status === "unavailable") {
        if (domain.status !== "invalid") status = "unverified";
      }
      const legacy = primary.status === "legacy-unverified" ||
        (primary.status === "missing" && backup.status === "legacy-unverified");
      return { ...domain, status, source,
        integrity: primary.status === "verified" ? "verified" : legacy ? "legacy-unverified" : primary.status,
        progressIntegrity: primary, backupIntegrity: backup, records };
    }

    function classifyRecords(records) {
      if (Object.keys(records).length === 0) {
        return { status: "empty", integrity: "empty" };
      }
      if (!validateRecords) {
        return { status: "unverified", integrity: "unverified" };
      }
      try {
        const verdict = validateRecords(records);
        if (verdict === true) return { status: "valid", integrity: "verified" };
        if (verdict === false) return { status: "invalid", integrity: "invalid" };
        if (verdict && typeof verdict === "object" &&
            ["valid", "recoverable", "invalid"].includes(verdict.status)) {
          return {
            status: verdict.status,
            integrity: verdict.status === "valid" ? "verified" : verdict.status,
            validation: verdict
          };
        }
        return { status: "unverified", integrity: "unverified" };
      } catch {
        return { status: "invalid", integrity: "invalid" };
      }
    }

    function inspect() {
      return readRecords("inspect").then(records => ({ ...classifyRecords(records), records }));
    }

    function inspectVerified() {
      if (!hasIntegrityApi) return Promise.reject(fail("STORAGE_UNAVAILABLE", "inspectVerified", null,
        "The SHA-256 integrity module is not available."));
      return inspectIntegrity();
    }

    function readRecoveryState() {
      return readRecords("readRecoveryState").then(records => {
        const presence = {};
        for (const key of [
          "progress",
          "progressBackup",
          "activeSession",
          "activeSessionBackup",
          "pendingCompletion",
          "migrationMetadata"
        ]) {
          presence[key] = Object.prototype.hasOwnProperty.call(records, key);
        }
        return {
          ...classifyRecords(records),
          records,
          presence
        };
      });
    }

    function subscribe(listener) {
      if (typeof listener !== "function") {
        throw fail("STORAGE_INVALID_DATA", "subscribe", null, "A notification callback is required.");
      }
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    }

    function readProgress() {
      return readRecords("readProgress").then(records => {
        if (records.progress === undefined) return { status: "empty" };
        const progress = records.progress;
        if (!progress || typeof progress !== "object" || Array.isArray(progress) ||
            !Number.isSafeInteger(progress.revision) || progress.revision < 0) return { status: "invalid", progress };
        return { status: "found", progress, revision: progress.revision };
      });
    }

    async function readVerifiedProgress() {
      if (!hasIntegrityApi) throw fail("STORAGE_UNAVAILABLE", "readVerifiedProgress", null,
        "The SHA-256 integrity module is not available.");
      const records = await readRecords("readVerifiedProgress");
      if (records.progress === undefined && records.progressBackup === undefined) return { status: "empty", integrity: "empty" };
      const [primary, backup] = await Promise.all([
        verifyProgressPair(records, "progress"), verifyProgressPair(records, "progressBackup")
      ]);
      const valid = record => record && typeof record === "object" && !Array.isArray(record) &&
        Number.isSafeInteger(record.revision) && record.revision >= 0;
      const domainValid = record => {
        if (!valid(record) || !validateRecords) return false;
        try {
          const verdict = validateRecords({ progress: record });
          return verdict === true || Boolean(verdict && verdict.status === "valid");
        } catch { return false; }
      };
      if (primary.status === "verified" && valid(records.progress) && domainValid(records.progress))
        return { status: "found", progress: records.progress, revision: records.progress.revision, integrity: "verified" };
      if (primary.status === "legacy-unverified" && valid(records.progress) && domainValid(records.progress))
        return { status: "found", progress: records.progress, revision: records.progress.revision, integrity: "legacy-unverified" };
      if (backup.status === "verified" && valid(records.progressBackup) && domainValid(records.progressBackup))
        return { status: "recoverable", progress: records.progressBackup, revision: records.progressBackup.revision,
          integrity: "verified", source: "progressBackup" };
      if (["mismatch", "invalid"].includes(primary.status) || ["mismatch", "invalid"].includes(backup.status))
        return { status: "invalid", integrity: "invalid", primaryIntegrity: primary.status, backupIntegrity: backup.status };
      return { status: "unverified", integrity: "unverified", primaryIntegrity: primary.status, backupIntegrity: backup.status };
    }

    function writeTransaction(operation, queueRequests) {
      requireOpen(operation);
      return new Promise((resolve, reject) => {
        let tx;
        try { tx = db.transaction(STORE, "readwrite"); }
        catch (error) { reject(fail("STORAGE_WRITE_FAILED", operation, error)); return; }
        const done = makeTransactionPromise(tx, operation);
        const context = { result: undefined };
        try {
          queueRequests(tx, context);
        } catch (error) {
          try { tx.abort(); } catch {}
          reject(error instanceof StorageError ? error : fail("STORAGE_WRITE_FAILED", operation, error));
          return;
        }
        done.then(() => {
          notifySubscribers({ type: "committed", operation, result: context.result });
          broadcastCommit(operation);
          resolve(context.result);
        }, reject);
      });
    }

    function checkpointActiveSession(snapshot, owner, sequence) {
      validateSnapshot(snapshot, "checkpointActiveSession");
      validateOwner(owner, validateOwnerToken, "checkpointActiveSession");
      if (!Number.isSafeInteger(sequence) || sequence < 1) {
        return Promise.reject(fail("STORAGE_INVALID_DATA", "checkpointActiveSession", null, "A positive safe checkpoint sequence is required."));
      }
      const epochKey = owner.sessionEpoch;
      const queuedMax = latestQueuedSequence.get(epochKey) || 0;
      if (sequence <= queuedMax) {
        return Promise.reject(fail("STORAGE_STALE_CHECKPOINT", "checkpointActiveSession"));
      }
      latestQueuedSequence.set(epochKey, sequence);

      const task = checkpointQueue.then(() => writeTransaction("checkpointActiveSession", (tx, context) => {
        validateOwner(owner, validateOwnerToken, "checkpointActiveSession");
        const store = tx.objectStore(STORE);
        const currentRequest = store.get("activeSession");
        currentRequest.onsuccess = () => {
          try {
            validateOwner(owner, validateOwnerToken, "checkpointActiveSession");
            const current = currentRequest.result;
            if (current && current.sessionEpoch === epochKey && sequence <= current.sequence) {
              throw fail("STORAGE_STALE_CHECKPOINT", "checkpointActiveSession");
            }
            if (current && current.snapshot) store.put(current, "activeSessionBackup");
            store.put({
              snapshot,
              sequence,
              sessionEpoch: epochKey,
              ownerId: owner.ownerId,
              committedAt: new Date().toISOString()
            }, "activeSession");
            context.result = { status: "committed", sequence, sessionEpoch: epochKey };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "checkpointActiveSession"));
            try { tx.abort(); } catch {}
          }
        };
        currentRequest.onerror = () => { try { tx.abort(); } catch {} };
      })).then(result => {
        latestCommittedSequence.set(
          epochKey,
          Math.max(latestCommittedSequence.get(epochKey) || 0, sequence)
        );
        return result;
      }, error => {
        if (latestQueuedSequence.get(epochKey) === sequence) {
          latestQueuedSequence.set(epochKey, latestCommittedSequence.get(epochKey) || 0);
        }
        throw error;
      });
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function prepareCompletion(completion, owner) {
      validateSnapshot(completion, "prepareCompletion");
      validateOwner(owner, validateOwnerToken, "prepareCompletion");
      if (typeof completion.completionId !== "string" || !completion.completionId ||
          !Number.isSafeInteger(completion.expectedRevision) || completion.expectedRevision < 0) {
        return Promise.reject(fail("STORAGE_INVALID_DATA", "prepareCompletion"));
      }
      try { validateJsonData(completion, "prepareCompletion"); }
      catch (error) { return Promise.reject(error); }
      const task = checkpointQueue.then(() => writeTransaction("prepareCompletion", (tx, context) => {
        validateOwner(owner, validateOwnerToken, "prepareCompletion");
        const store = tx.objectStore(STORE);
        const currentRequest = store.get("pendingCompletion");
        currentRequest.onsuccess = () => {
          try {
            validateOwner(owner, validateOwnerToken, "prepareCompletion");
            const current = currentRequest.result;
            if (current) {
              let samePayload = false;
              try { samePayload = stableStringify(current) === stableStringify(completion); }
              catch (error) { throw fail("STORAGE_INVALID_DATA", "prepareCompletion", error); }
              if (current.completionId !== completion.completionId || !samePayload) {
                throw fail("STORAGE_CONFLICT", "prepareCompletion", null, "A different completion payload is already pending.");
              }
            }
            if (!current) store.put(completion, "pendingCompletion");
            context.result = { status: current ? "already-prepared" : "prepared", completionId: completion.completionId };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "prepareCompletion"));
            try { tx.abort(); } catch {}
          }
        };
        currentRequest.onerror = () => { try { tx.abort(); } catch {} };
      }));
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function finalizeCompletion(completion, owner) {
      validateSnapshot(completion, "finalizeCompletion");
      validateOwner(owner, validateOwnerToken, "finalizeCompletion");
      if (typeof completion.completionId !== "string" || !completion.completionId ||
          !completion.progress || typeof completion.progress !== "object" || Array.isArray(completion.progress) ||
          !Number.isSafeInteger(completion.expectedRevision) || completion.expectedRevision < 0) {
        return Promise.reject(fail("STORAGE_INVALID_DATA", "finalizeCompletion"));
      }
      try { validateJsonData(completion, "finalizeCompletion"); }
      catch (error) { return Promise.reject(error); }
      const integrityPreparation = hasIntegrityApi
        ? readRecords("prepareFinalizeCompletionIntegrity").then(async records => {
          const current = records.progress;
          if (current && (current.lastCompletionId === completion.completionId ||
              (Array.isArray(current.completedRoundIds) && current.completedRoundIds.includes(completion.completionId)))) {
            return { alreadyApplied: true };
          }
          const revision = current === undefined ? 0 : current && current.revision;
          if (!Number.isSafeInteger(revision) || revision < 0 || revision !== completion.expectedRevision)
            throw fail("STORAGE_CONFLICT", "finalizeCompletion", null, "Progress changed before integrity preparation.");
          const next = { ...completion.progress, lastCompletionId: completion.completionId, revision: revision + 1 };
          return { nextIntegrity: await integrityApi.createProgressIntegrity(next),
            backupIntegrity: current === undefined ? null : await integrityApi.createProgressIntegrity(current),
            sourceProgress: current === undefined ? null : stableStringify(current) };
        }) : Promise.resolve(null);
      const task = Promise.all([checkpointQueue, integrityPreparation]).then(([, preparedIntegrity]) =>
        writeTransaction("finalizeCompletion", (tx, context) => {
        validateOwner(owner, validateOwnerToken, "finalizeCompletion");
        const store = tx.objectStore(STORE);
        const pendingRequest = store.get("pendingCompletion");
        const progressRequest = store.get("progress");
        let pendingReady = false, progressReady = false, pending, progress;
        const apply = () => {
          if (!pendingReady || !progressReady) return;
          try {
            validateOwner(owner, validateOwnerToken, "finalizeCompletion");
            if (progress && progress.lastCompletionId === completion.completionId) {
              store.delete("activeSession");
              store.delete("activeSessionBackup");
              store.delete("pendingCompletion");
              context.result = { status: "already-completed", completionId: completion.completionId, progress };
              return;
            }
            let samePendingPayload = false;
            try { samePendingPayload = pending !== undefined && stableStringify(pending) === stableStringify(completion); }
            catch (error) { throw fail("STORAGE_INVALID_DATA", "finalizeCompletion", error); }
            if (!pending || pending.completionId !== completion.completionId || !samePendingPayload) {
              throw fail("STORAGE_CONFLICT", "finalizeCompletion", null, "The pending completion journal does not match the completion payload.");
            }
            const currentRevision = progress === undefined ? 0
              : (progress && typeof progress === "object" && !Array.isArray(progress) ? progress.revision : null);
            if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
              throw fail("STORAGE_INVALID_DATA", "finalizeCompletion", null, "The current progress revision is invalid.");
            }
            if (currentRevision !== completion.expectedRevision) {
              throw fail("STORAGE_CONFLICT", "finalizeCompletion", null, "Progress changed after the completion journal was prepared.");
            }
            if (preparedIntegrity) {
              const currentSnapshot = progress === undefined ? null : stableStringify(progress);
              if (currentSnapshot !== preparedIntegrity.sourceProgress) {
                throw fail("STORAGE_CONFLICT", "finalizeCompletion", null,
                  "Progress content changed during asynchronous integrity preparation.");
              }
            }
            if (progress !== undefined) {
              store.put(progress, "progressBackup");
              if (preparedIntegrity && preparedIntegrity.backupIntegrity)
                store.put(preparedIntegrity.backupIntegrity, "progressBackupIntegrity");
            }
            const nextProgress = {
              ...(completion.progress || {}),
              lastCompletionId: completion.completionId,
              revision: Math.max(0, Number(progress && progress.revision) || 0) + 1
            };
            store.put(nextProgress, "progress");
            if (preparedIntegrity) store.put(preparedIntegrity.nextIntegrity, "progressIntegrity");
            store.delete("activeSession");
            store.delete("activeSessionBackup");
            store.delete("pendingCompletion");
            context.result = { status: "committed", completionId: completion.completionId, progress: nextProgress };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "finalizeCompletion"));
            try { tx.abort(); } catch {}
          }
        };
        pendingRequest.onsuccess = () => { pending = pendingRequest.result; pendingReady = true; apply(); };
        progressRequest.onsuccess = () => { progress = progressRequest.result; progressReady = true; apply(); };
        pendingRequest.onerror = progressRequest.onerror = () => { try { tx.abort(); } catch {} };
      })).catch(error => {
        if (error instanceof StorageError && error.code === "STORAGE_WRITE_FAILED") throw error;
        throw error;
      });
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function acknowledgeAlreadyAppliedCompletion(completionId, owner) {
      if (typeof completionId !== "string" || !completionId || completionId.length > 128) {
        return Promise.reject(fail("STORAGE_INVALID_DATA", "acknowledgeAlreadyAppliedCompletion"));
      }
      validateOwner(owner, validateOwnerToken, "acknowledgeAlreadyAppliedCompletion");
      const task = checkpointQueue.then(() => writeTransaction("acknowledgeAlreadyAppliedCompletion", (tx, context) => {
        validateOwner(owner, validateOwnerToken, "acknowledgeAlreadyAppliedCompletion");
        const store = tx.objectStore(STORE);
        const pendingRequest = store.get("pendingCompletion");
        const progressRequest = store.get("progress");
        const activeRequest = store.get("activeSession");
        const activeBackupRequest = store.get("activeSessionBackup");
        let pendingReady = false, progressReady = false, activeReady = false, activeBackupReady = false;
        let pending, progress, active, activeBackup;
        const apply = () => {
          if (!pendingReady || !progressReady || !activeReady || !activeBackupReady) return;
          try {
            validateOwner(owner, validateOwnerToken, "acknowledgeAlreadyAppliedCompletion");
            if (pending !== undefined && (!pending || pending.completionId !== completionId)) {
              throw fail("STORAGE_CONFLICT", "acknowledgeAlreadyAppliedCompletion", null,
                "A different or invalid completion journal is pending.");
            }
            if (pending === undefined && (active !== undefined || activeBackup !== undefined)) {
              throw fail("STORAGE_CONFLICT", "acknowledgeAlreadyAppliedCompletion", null,
                "Active-session records exist without the matching completion journal.");
            }
            const alreadyApplied = !!progress && (
              progress.lastCompletionId === completionId ||
              (Array.isArray(progress.completedRoundIds) && progress.completedRoundIds.includes(completionId))
            );
            if (!alreadyApplied) {
              throw fail("STORAGE_CONFLICT", "acknowledgeAlreadyAppliedCompletion", null,
                "The current progress does not contain this completion ID.");
            }
            store.delete("pendingCompletion");
            store.delete("activeSession");
            store.delete("activeSessionBackup");
            context.result = {
              status: pending === undefined ? "already-clean" : "cleaned",
              completionId,
              progress
            };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "acknowledgeAlreadyAppliedCompletion"));
            try { tx.abort(); } catch {}
          }
        };
        pendingRequest.onsuccess = () => {
          pending = pendingRequest.result;
          pendingReady = true;
          apply();
        };
        progressRequest.onsuccess = () => {
          progress = progressRequest.result;
          progressReady = true;
          apply();
        };
        activeRequest.onsuccess = () => {
          active = activeRequest.result;
          activeReady = true;
          apply();
        };
        activeBackupRequest.onsuccess = () => {
          activeBackup = activeBackupRequest.result;
          activeBackupReady = true;
          apply();
        };
        pendingRequest.onerror = progressRequest.onerror = activeRequest.onerror = activeBackupRequest.onerror =
          () => { try { tx.abort(); } catch {} };
      }));
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function replaceSaveState(snapshot, owner, expectedState) {
      validateSnapshot(snapshot, "replaceSaveState");
      validateOwner(owner, validateOwnerToken, "replaceSaveState");
      if (!snapshot.progress || typeof snapshot.progress !== "object" || Array.isArray(snapshot.progress)) {
        return Promise.reject(fail("STORAGE_INVALID_DATA", "replaceSaveState"));
      }
      try {
        validateJsonData(snapshot, "replaceSaveState");
        validateJsonData(expectedState, "replaceSaveState");
      } catch (error) {
        return Promise.reject(error);
      }
      const integrityPreparation = hasIntegrityApi
        ? readRecords("prepareReplaceSaveStateIntegrity").then(async currentRecords => {
          let sameSnapshot = false;
          try { sameSnapshot = stableStringify(currentRecords) === stableStringify(expectedState); }
          catch (error) { throw fail("STORAGE_INVALID_DATA", "replaceSaveState", error); }
          if (!sameSnapshot) throw fail("STORAGE_CONFLICT", "replaceSaveState", null,
            "The canonical save snapshot changed before integrity preparation.");
          const current = currentRecords.progress;
          const revision = current === undefined ? 0 : current && current.revision;
          if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER)
            throw fail("STORAGE_INVALID_DATA", "replaceSaveState", null, "The current progress revision is invalid or exhausted.");
          const next = { ...snapshot.progress, revision: revision + 1 };
          return { revision: revision + 1, nextIntegrity: await integrityApi.createProgressIntegrity(next),
            backupIntegrity: current === undefined ? null : await integrityApi.createProgressIntegrity(current) };
        }) : Promise.resolve(null);
      const task = Promise.all([checkpointQueue, integrityPreparation]).then(([, preparedIntegrity]) =>
        writeTransaction("replaceSaveState", (tx, context) => {
        validateOwner(owner, validateOwnerToken, "replaceSaveState");
        const store = tx.objectStore(STORE);
        const keysRequest = store.getAllKeys();
        const valuesRequest = store.getAll();
        let keysReady = false, valuesReady = false, keys, values;
        const apply = () => {
          if (!keysReady || !valuesReady) return;
          try {
            validateOwner(owner, validateOwnerToken, "replaceSaveState");
            const currentRecords = Object.fromEntries(keys.map((key, index) => [key, values[index]]));
            let sameSnapshot = false;
            try { sameSnapshot = stableStringify(currentRecords) === stableStringify(expectedState); }
            catch (error) { throw fail("STORAGE_INVALID_DATA", "replaceSaveState", error); }
            if (!sameSnapshot) {
              throw fail("STORAGE_CONFLICT", "replaceSaveState", null, "The canonical save snapshot changed before import.");
            }
            if (currentRecords.pendingCompletion !== undefined) {
              throw fail("STORAGE_CONFLICT", "replaceSaveState", null, "A pending completion must be recovered before import.");
            }
            const currentProgress = currentRecords.progress;
            const currentRevision = currentProgress === undefined ? 0
              : (currentProgress && typeof currentProgress === "object" && !Array.isArray(currentProgress)
                ? currentProgress.revision
                : null);
            if (!Number.isSafeInteger(currentRevision) || currentRevision < 0 ||
                currentRevision >= Number.MAX_SAFE_INTEGER) {
              throw fail("STORAGE_INVALID_DATA", "replaceSaveState", null, "The current progress revision is invalid or exhausted.");
            }
            const nextRevision = currentRevision + 1;
            if (preparedIntegrity && nextRevision !== preparedIntegrity.revision) {
              throw fail("STORAGE_CONFLICT", "replaceSaveState", null, "Progress revision changed during integrity preparation.");
            }
            if (currentProgress !== undefined) {
              store.put(currentProgress, "progressBackup");
              if (preparedIntegrity && preparedIntegrity.backupIntegrity)
                store.put(preparedIntegrity.backupIntegrity, "progressBackupIntegrity");
            } else if (preparedIntegrity) {
              store.delete("progressBackupIntegrity");
            }
            store.put({ ...snapshot.progress, revision: nextRevision }, "progress");
            if (preparedIntegrity) store.put(preparedIntegrity.nextIntegrity, "progressIntegrity");
            for (const key of ["activeSession", "activeSessionBackup", "pendingCompletion"]) {
              if (snapshot[key] === undefined || snapshot[key] === null) store.delete(key);
              else store.put(snapshot[key], key);
            }
            context.result = { status: "committed", revision: nextRevision };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "replaceSaveState"));
            try { tx.abort(); } catch {}
          }
        };
        keysRequest.onsuccess = () => { keys = keysRequest.result; keysReady = true; apply(); };
        valuesRequest.onsuccess = () => { values = valuesRequest.result; valuesReady = true; apply(); };
        keysRequest.onerror = valuesRequest.onerror = () => { try { tx.abort(); } catch {} };
      }));
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function migrateValidatedSnapshot(snapshot, sourceFingerprint, migrationLease) {
      validateSnapshot(snapshot, "migrateValidatedSnapshot");
      if (!snapshot.progress || typeof snapshot.progress !== "object" ||
          typeof sourceFingerprint !== "string" || !sourceFingerprint ||
          !migrationLease) {
        return Promise.reject(fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot"));
      }
      try { validateJsonData(snapshot, "migrateValidatedSnapshot"); }
      catch (error) { return Promise.reject(fail("STORAGE_INVALID_DATA", "migrateValidatedSnapshot", error)); }
      let leaseValid = false;
      try { leaseValid = validateMigrationLease(migrationLease, sourceFingerprint) === true; }
      catch (error) { return Promise.reject(fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot", error)); }
      if (!leaseValid) return Promise.reject(fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot"));
      const migratedRevision = Number.isSafeInteger(snapshot.progress.revision) && snapshot.progress.revision >= 0
        ? snapshot.progress.revision : 1;
      const migratedProgress = { ...snapshot.progress, revision: migratedRevision };
      const integrityPreparation = hasIntegrityApi
        ? integrityApi.createProgressIntegrity(migratedProgress) : Promise.resolve(null);
      const task = Promise.all([checkpointQueue, integrityPreparation]).then(([, progressIntegrity]) =>
        writeTransaction("migrateValidatedSnapshot", (tx, context) => {
        const store = tx.objectStore(STORE);
        const metadataRequest = store.get("migrationMetadata");
        const keysRequest = store.getAllKeys();
        let metadataReady = false, keysReady = false, metadata, keys;
        const apply = () => {
          if (!metadataReady || !keysReady) return;
          try {
            if (validateMigrationLease(migrationLease, sourceFingerprint) !== true) {
              throw fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot", null, "Migration lease is no longer valid.");
            }
            if (metadata && metadata.version >= MIGRATION_VERSION) {
              if (metadata.sourceFingerprint !== sourceFingerprint) {
                throw fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot", null, "Migration source fingerprint changed.");
              }
              context.result = { status: "already-migrated" };
              return;
            }
            if (keys.length !== 0) {
              throw fail("STORAGE_MIGRATION_REFUSED", "migrateValidatedSnapshot", null,
                "The target database is not empty; migration will not overwrite existing records.");
            }
            store.put(migratedProgress, "progress");
            if (progressIntegrity) store.put(progressIntegrity, "progressIntegrity");
            if (snapshot.activeSession !== undefined && snapshot.activeSession !== null) store.put(snapshot.activeSession, "activeSession");
            if (snapshot.activeSessionBackup !== undefined && snapshot.activeSessionBackup !== null) store.put(snapshot.activeSessionBackup, "activeSessionBackup");
            if (snapshot.pendingCompletion !== undefined && snapshot.pendingCompletion !== null) store.put(snapshot.pendingCompletion, "pendingCompletion");
            store.put({
              version: MIGRATION_VERSION,
              sourceFingerprint,
              migratedAt: new Date().toISOString()
            }, "migrationMetadata");
            context.result = { status: "migrated" };
          } catch (error) {
            transactionErrors.set(tx, error instanceof StorageError ? error : requestError(error, "migrateValidatedSnapshot"));
            try { tx.abort(); } catch {}
          }
        };
        metadataRequest.onsuccess = () => { metadata = metadataRequest.result; metadataReady = true; apply(); };
        keysRequest.onsuccess = () => { keys = keysRequest.result; keysReady = true; apply(); };
        metadataRequest.onerror = keysRequest.onerror = () => { try { tx.abort(); } catch {} };
      }));
      checkpointQueue = task.catch(() => {});
      return task;
    }

    function close() {
      if (closed) return;
      closed = true;
      if (db) db.close();
      db = null;
      if (broadcastChannel) {
        try { broadcastChannel.close(); } catch {}
        broadcastChannel = null;
      }
      setState("closed");
      subscribers.clear();
      latestQueuedSequence.clear();
      latestCommittedSequence.clear();
    }

    return Object.freeze({
      open,
      inspect,
      inspectVerified,
      readRecoveryState,
      subscribe,
      readProgress,
      readVerifiedProgress,
      checkpointActiveSession,
      prepareCompletion,
      finalizeCompletion,
      acknowledgeAlreadyAppliedCompletion,
      replaceSaveState,
      migrateValidatedSnapshot,
      close,
      getStatus: () => state
    });
  }

  return Object.freeze({ createProgressStorage, StorageError, DEFAULT_DB_NAME, DB_VERSION });
});
