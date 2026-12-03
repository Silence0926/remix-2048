(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Remix2048IndexedDB = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DB_NAME = "remix2048-indexeddb-prototype";
  const DB_VERSION = 1;
  const STORE_NAME = "records";
  const MIGRATION_VERSION = 1;
  const transactionMetadata = new WeakMap();

  function getTransactionMetadata(transaction) {
    let metadata = transactionMetadata.get(transaction);
    if (!metadata) {
      metadata = {};
      transactionMetadata.set(transaction, metadata);
    }
    return metadata;
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
    });
  }

  function transactionResult(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(getTransactionMetadata(transaction).error || transaction.error || new Error("IndexedDB transaction aborted."));
      transaction.onerror = () => reject(getTransactionMetadata(transaction).error || transaction.error || new Error("IndexedDB transaction failed."));
    });
  }

  function openDatabase(options = {}) {
    const indexedDBImpl = Object.prototype.hasOwnProperty.call(options, "indexedDB")
      ? options.indexedDB
      : (typeof indexedDB !== "undefined" ? indexedDB : null);
    const name = options.name || DB_NAME;
    const version = options.version === undefined ? DB_VERSION : options.version;
    if (!Number.isInteger(version) || version < 1) {
      return Promise.reject(new TypeError("IndexedDB version must be a positive integer."));
    }
    if (!indexedDBImpl || typeof indexedDBImpl.open !== "function") {
      return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
    }

    return new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDBImpl.open(name, version);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error("Unable to open IndexedDB."));
      request.onblocked = () => {
        if (typeof options.onBlocked === "function") {
          try { options.onBlocked(); } catch {}
        }
      };
    });
  }

  async function readRecord(db, key) {
    const tx = db.transaction(STORE_NAME, "readonly");
    const done = transactionResult(tx);
    const value = await requestResult(tx.objectStore(STORE_NAME).get(key));
    await done;
    return value === undefined ? null : value;
  }

  async function readAllRecords(db) {
    const tx = db.transaction(STORE_NAME, "readonly");
    const done = transactionResult(tx);
    const store = tx.objectStore(STORE_NAME);
    // Queue both requests while the transaction is synchronously active.
    const keysRequest = store.getAllKeys();
    const valuesRequest = store.getAll();
    const [keys, values] = await Promise.all([
      requestResult(keysRequest),
      requestResult(valuesRequest)
    ]);
    await done;
    return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  }

  async function writeActiveSession(db, snapshot) {
    if (!snapshot || typeof snapshot !== "object") throw new TypeError("A valid active-session snapshot is required.");
    const tx = db.transaction(STORE_NAME, "readwrite");
    const done = transactionResult(tx);
    const store = tx.objectStore(STORE_NAME);
    const currentRequest = store.get("activeSession");
    currentRequest.onsuccess = () => {
      try {
        if (currentRequest.result !== undefined) store.put(currentRequest.result, "activeSessionBackup");
        store.put(snapshot, "activeSession");
      } catch (error) {
        getTransactionMetadata(tx).error = error;
        try { tx.abort(); } catch {}
      }
    };
    currentRequest.onerror = () => { try { tx.abort(); } catch {} };
    await done;
    return { committed: true };
  }

  async function finalizeCompletion(db, completionId, nextProgress) {
    if (typeof completionId !== "string" || !completionId.trim()) {
      throw new TypeError("completionId must be a non-empty string.");
    }
    if (!nextProgress || typeof nextProgress !== "object" || Array.isArray(nextProgress)) {
      throw new TypeError("nextProgress must be a validated progression object.");
    }

    const tx = db.transaction(STORE_NAME, "readwrite");
    const done = transactionResult(tx);
    const store = tx.objectStore(STORE_NAME);
    const pendingRequest = store.get("pendingCompletion");
    const progressRequest = store.get("progress");
    let pendingReady = false;
    let progressReady = false;
    let pending;
    let progress;

    const apply = () => {
      if (!pendingReady || !progressReady) return;
      try {
        if (pending === undefined) {
          if (progress && progress.lastCompletionId === completionId) {
            getTransactionMetadata(tx).result = "already-completed";
          } else {
            getTransactionMetadata(tx).result = "no-pending-completion";
          }
          return;
        }
        if (!pending || pending.completionId !== completionId) {
          tx.abort();
          return;
        }
        if (progress && progress.lastCompletionId === completionId) {
          store.delete("pendingCompletion");
          store.delete("activeSession");
          store.delete("activeSessionBackup");
          getTransactionMetadata(tx).result = "already-completed";
          return;
        }
        if (progress !== undefined) store.put(progress, "progressBackup");
        store.put({ ...nextProgress, lastCompletionId: completionId }, "progress");
        store.delete("activeSession");
        store.delete("activeSessionBackup");
        store.delete("pendingCompletion");
        getTransactionMetadata(tx).result = "committed";
      } catch (error) {
        getTransactionMetadata(tx).error = error;
        try { tx.abort(); } catch {}
      }
    };

    pendingRequest.onsuccess = () => { pending = pendingRequest.result; pendingReady = true; apply(); };
    progressRequest.onsuccess = () => { progress = progressRequest.result; progressReady = true; apply(); };
    pendingRequest.onerror = () => { try { tx.abort(); } catch {} };
    progressRequest.onerror = () => { try { tx.abort(); } catch {} };
    await done;
    return { status: getTransactionMetadata(tx).result || "committed" };
  }

  async function replaceSaveState(db, snapshot) {
    if (!snapshot || typeof snapshot !== "object" || !snapshot.progress || typeof snapshot.progress !== "object") {
      throw new TypeError("A validated save snapshot with progress is required.");
    }
    const tx = db.transaction(STORE_NAME, "readwrite");
    const done = transactionResult(tx);
    const store = tx.objectStore(STORE_NAME);
    const current = store.get("progress");
    current.onsuccess = () => {
      try {
        if (current.result !== undefined) store.put(current.result, "progressBackup");
        store.put(snapshot.progress, "progress");
        if (snapshot.activeSession) store.put(snapshot.activeSession, "activeSession");
        else store.delete("activeSession");
        if (snapshot.activeSessionBackup) store.put(snapshot.activeSessionBackup, "activeSessionBackup");
        else store.delete("activeSessionBackup");
        if (snapshot.pendingCompletion) store.put(snapshot.pendingCompletion, "pendingCompletion");
        else store.delete("pendingCompletion");
      } catch (error) {
        getTransactionMetadata(tx).error = error;
        try { tx.abort(); } catch {}
      }
    };
    current.onerror = () => { try { tx.abort(); } catch {} };
    await done;
    return { committed: true };
  }

  async function migrateValidatedSnapshot(db, snapshot, sourceDigest) {
    if (!snapshot || typeof snapshot !== "object" || !snapshot.progress || typeof snapshot.progress !== "object") {
      throw new TypeError("A validated legacy snapshot with progress is required.");
    }
    if (typeof sourceDigest !== "string" || !sourceDigest.trim()) {
      throw new TypeError("A source digest is required to identify the migration input.");
    }

    const tx = db.transaction(STORE_NAME, "readwrite");
    const done = transactionResult(tx);
    const store = tx.objectStore(STORE_NAME);
    const metadataRequest = store.get("migrationMetadata");
    metadataRequest.onsuccess = () => {
      try {
        const metadata = metadataRequest.result;
        if (metadata && metadata.version >= MIGRATION_VERSION) {
          getTransactionMetadata(tx).result = "already-migrated";
          return;
        }
        const progressRequest = store.get("progress");
        progressRequest.onsuccess = () => {
          try {
            if (progressRequest.result !== undefined) {
              tx.abort();
              return;
            }
            store.put(snapshot.progress, "progress");
            if (snapshot.activeSession) store.put(snapshot.activeSession, "activeSession");
            if (snapshot.activeSessionBackup) store.put(snapshot.activeSessionBackup, "activeSessionBackup");
            if (snapshot.pendingCompletion) store.put(snapshot.pendingCompletion, "pendingCompletion");
            store.put({
              version: MIGRATION_VERSION,
              sourceDigest,
              migratedAt: new Date().toISOString()
            }, "migrationMetadata");
            getTransactionMetadata(tx).result = "migrated";
          } catch (error) {
            getTransactionMetadata(tx).error = error;
            try { tx.abort(); } catch {}
          }
        };
        progressRequest.onerror = () => { try { tx.abort(); } catch {} };
      } catch (error) {
        getTransactionMetadata(tx).error = error;
        try { tx.abort(); } catch {}
      }
    };
    metadataRequest.onerror = () => { try { tx.abort(); } catch {} };
    await done;
    return { status: getTransactionMetadata(tx).result || "migrated" };
  }

  return Object.freeze({
    DB_NAME,
    DB_VERSION,
    STORE_NAME,
    openDatabase,
    readRecord,
    readAllRecords,
    writeActiveSession,
    finalizeCompletion,
    replaceSaveState,
    migrateValidatedSnapshot
  });
});
