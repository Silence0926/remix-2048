const MILESTONES = [128, 256, 512, 1024, 2048, 4096];
const TILE_COLORS = {
  0: "#d4c1a7",
  2: "#f7ecdc",
  4: "#f2e1c5",
  8: "#efbf84",
  16: "#e69f61",
  32: "#df7f58",
  64: "#d66245",
  128: "#e5c065",
  256: "#ddb457",
  512: "#d6a748",
  1024: "#ce9a3a",
  2048: "#c68d2e"
};

function prefersReducedMotion() {
  if (typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches === true;
  } catch {
    return false;
  }
}

function getWebLocksManager() {
  // Access to navigator.locks can be absent or throw in restricted contexts.
  // Never let capability detection prevent the game shell from initializing.
  try {
    if (typeof navigator === "undefined") return null;
    const lockManager = navigator.locks;
    return lockManager && typeof lockManager.request === "function" ? lockManager : null;
  } catch {
    return null;
  }
}

function hashString(input) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

class RNG {
  constructor(seedValue = Date.now()) {
    this.state = seedValue >>> 0;
    if (!this.state) this.state = 0x12345678;
  }

  nextInt() {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state;
  }

  random() {
    return this.nextInt() / 4294967296;
  }

  choice(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  sample(list, count) {
    const arr = list.slice();
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const idx = Math.floor(this.random() * arr.length);
      out.push(arr[idx]);
      arr.splice(idx, 1);
    }
    return out;
  }

  getState() {
    return this.state >>> 0;
  }

  setState(state) {
    this.state = state >>> 0;
  }
}

class SessionLockCoordinator {
  constructor(lockManager, lockName = "remix2048-active-session-v1") {
    this.lockManager = lockManager;
    this.lockName = lockName;
    this.state = "pending";
    this.releaseCurrent = null;
    this.requestPromise = null;
  }

  async acquire() {
    if (!this.lockManager || typeof this.lockManager.request !== "function") {
      this.state = "unsupported";
      return false;
    }
    if (this.state === "owner") return true;
    if (this.state === "observer" || this.state === "unsupported") return false;

    let resolveAcquired;
    const acquired = new Promise((resolve) => { resolveAcquired = resolve; });
    let releaseLock;
    const holdLock = new Promise((resolve) => { releaseLock = resolve; });

    try {
      const requestResult = this.lockManager.request(
        this.lockName,
        { mode: "exclusive", ifAvailable: true },
        async (lock) => {
          if (!lock) {
            this.state = "observer";
            resolveAcquired(false);
            return;
          }
          this.state = "owner";
          this.releaseCurrent = releaseLock;
          resolveAcquired(true);
          await holdLock;
          this.state = "released";
          this.releaseCurrent = null;
        }
      );
      this.requestPromise = Promise.resolve(requestResult).catch(() => {
        this.state = "unsupported";
        resolveAcquired(false);
      });
    } catch {
      // Some restricted browser contexts can throw before request() returns
      // its Promise. Treat this exactly like an unavailable lock capability.
      this.state = "unsupported";
      resolveAcquired(false);
    }

    return acquired;
  }

  release() {
    if (this.state !== "owner" || !this.releaseCurrent) return false;
    this.releaseCurrent();
    this.releaseCurrent = null;
    this.state = "released";
    return true;
  }
}

class Remix2048Web {
  constructor() {
    this.refs = {
      main: document.getElementById("appMain"),
      score: document.getElementById("score"),
      combo: document.getElementById("combo"),
      steps: document.getElementById("steps"),
      best: document.getElementById("best"),
      bestContext: document.getElementById("bestContext"),
      gridSize: document.getElementById("gridSize"),
      mode: document.getElementById("mode"),
      board: document.getElementById("board"),
      tasks: document.getElementById("tasks"),
      toolStatus: document.getElementById("toolStatus"),
      modeStatus: document.getElementById("modeStatus"),
      pauseMask: document.getElementById("pauseMask"),
      toast: document.getElementById("toast"),
      restartBtn: document.getElementById("restartBtn"),
      undoBtn: document.getElementById("undoBtn"),
      pauseBtn: document.getElementById("pauseBtn"),
      muteBtn: document.getElementById("muteBtn"),
      installBtn: document.getElementById("installBtn"),
      storageProtectBtn: document.getElementById("storageProtectBtn"),
      storageProtectStatus: document.getElementById("storageProtectStatus"),
      storageEstimateStatus: document.getElementById("storageEstimateStatus"),
      saveExportBtn: document.getElementById("saveExportBtn"),
      saveImportInput: document.getElementById("saveImportInput"),
      saveImportStatus: document.getElementById("saveImportStatus"),
      hammerBtn: document.getElementById("hammerBtn"),
      freezeBtn: document.getElementById("freezeBtn"),
      themeBtn: document.getElementById("themeBtn"),
      dailyBoard: document.getElementById("dailyBoard"),
      allTimeBoard: document.getElementById("allTimeBoard"),
      playerName: document.getElementById("playerName"),
      cloudStatus: document.getElementById("cloudStatus"),
      gameOverModal: document.getElementById("gameOverModal"),
      gameOverTitle: document.getElementById("gameOverTitle"),
      finalReason: document.getElementById("finalReason"),
      finalScore: document.getElementById("finalScore"),
      finalTile: document.getElementById("finalTile"),
      finalCombo: document.getElementById("finalCombo"),
      finalSteps: document.getElementById("finalSteps"),
      finalTasks: document.getElementById("finalTasks"),
      playAgainBtn: document.getElementById("playAgainBtn"),
      localStats: document.getElementById("localStats"),
      progressSaveNotice: document.getElementById("progressSaveNotice"),
      personalRecords: document.getElementById("personalRecords"),
      achievementList: document.getElementById("achievementList"),
      gameHistory: document.getElementById("gameHistory")
    };

    this.themes = ["candy", "ocean", "forest", "sunset", "neon"];
    const savedTheme = this.storageGet("remix2048_theme");
    this.themeIndex = Math.max(0, this.themes.indexOf(savedTheme));

    this.size = 4;
    this.grid = [];
    this.score = 0;
    this.bestScore = this.readNonNegativeInteger(this.storageGet("remix2048_best"), 0);
    this.comboStreak = 0;
    this.maxComboStreak = 0;
    this.maxTile = 0;
    this.totalMerges = 0;
    this.stepsTaken = 0;
    this.bestMoveScore = 0;
    this.bestMoveTurn = 0;
    this.lastComboMultiplier = 1;
    this.gameOver = false;
    this.isPaused = false;
    this.isMuted = this.storageGet("remix2048_muted_v1") === "true";
    this.isAnimating = false;
    this.animationGeneration = 0;
    this.timerGeneration = 0;
    this.audioContext = null;

    this.modeName = "Classic";
    this.timeLimit = 120;
    this.remainingTime = this.timeLimit;
    this.stepsLimit = 30;
    this.timerId = null;
    this.timerDeadline = null;
    this.dailySeed = null;

    this.tasks = [];
    this.tasksCompleted = 0;

    this.hammerUses = 2;
    this.freezeUses = 2;
    this.selectedTool = null;
    this.frozenCells = {};

    this.lastState = null;
    this.milestonesReached = new Set();

    this.rng = new RNG();
    this.deferredInstallPrompt = null;
    this.apiBase = this.resolveApiBase();
    this.cloudReachable = false;
    this.lastCloudFetchAt = 0;
    this.onlineDailyBoard = [];
    this.onlineAllTimeBoard = [];
    this.playerName = this.storageGet("remix2048_player_name") || "Player";
    this.clientId = this.getOrCreateClientId();

    this.touchStart = null;
    this.sessionOwnership = "pending";
    this.sessionLockRelease = null;
    this.sessionCoordinator = null;
    this.sessionOwnershipChannel = null;
    this.sessionOwnershipNotice = null;
    this.sessionOwnerId = null;
    this.activePreviewOwnerId = null;
    this.sessionPreviewRevision = 0;
    this.sessionPreviewLastRevision = -1;
    this.ownershipInitGeneration = 0;

    this.refs.playerName.value = this.playerName;
    this.bindEvents();
    this.refreshStorageProtectionStatus();
    this.documentVisibilityHandler = () => this.handleVisibilityChange();
    document.addEventListener("visibilitychange", this.documentVisibilityHandler);
    document.addEventListener("resume", () => this.resumeAfterSuspension());
    window.addEventListener("pagehide", () => this.handlePageHide());
    window.addEventListener("pageshow", (event) => this.handlePageShow(event));
    document.addEventListener("freeze", () => this.persistBeforeSuspension());
    this.applyTheme();
    this.bindInstallPrompt();
    this.initializeSessionOwnership();
  }

  initializeSessionOwnership() {
    // Coalesce lifecycle-triggered calls while one ownership attempt is still
    // pending. Competing coordinators can otherwise make the newer attempt an
    // observer, then force the stale owner to release, leaving no active owner.
    if (this.ownershipInitializationPromise) return this.ownershipInitializationPromise;
    const generation = ++this.ownershipInitGeneration;
    const attempt = this.initializeSessionOwnershipForGeneration(generation);
    let tracked;
    tracked = attempt.finally(() => {
      if (this.ownershipInitializationPromise === tracked) {
        this.ownershipInitializationPromise = null;
      }
    });
    this.ownershipInitializationPromise = tracked;
    return tracked;
  }

  async initializeSessionOwnershipForGeneration(generation) {
    const coordinator = new SessionLockCoordinator(getWebLocksManager());
    this.sessionCoordinator = coordinator;
    const ownsSession = await coordinator.acquire();
    if (generation !== this.ownershipInitGeneration) {
      // Release the exact coordinator that acquired the lock. A later lifecycle
      // callback may already have replaced this.sessionCoordinator.
      if (ownsSession) coordinator.release();
      return false;
    }
    this.sessionOwnership = coordinator.state;

    if (typeof BroadcastChannel === "function" && !this.sessionOwnershipChannel) {
      try {
        this.sessionOwnershipChannel = new BroadcastChannel("remix2048-session-v1");
        this.sessionOwnershipChannel.addEventListener("message", (event) => {
          const message = event.data;
          if (this.sessionOwnership === "owner" && message && message.type === "observer-ready" && message.protocol === 1) {
            this.sendOwnerHandshake();
            return;
          }
          if (this.sessionOwnership !== "observer") return;
          this.handleSessionPreviewMessage(message);
        });
      } catch {
        this.sessionOwnershipChannel = null;
      }
    }

    if (!ownsSession) {
      this.sessionOwnerId = null;
      this.activePreviewOwnerId = null;
      this.sessionPreviewLastRevision = -1;
      this.showSessionOwnershipNotice(
        this.sessionOwnership === "unsupported"
          ? "This browser cannot safely coordinate multiple game tabs. Please use a browser with Web Locks support."
          : (typeof BroadcastChannel === "function"
            ? "Another tab owns the active game. This tab is read-only; close the other tab, then reload this page to take ownership."
            : "Another tab owns the active game. This tab is read-only. Live board preview is unavailable in this browser; close the other tab, then reload this page to take ownership.")
      );
      if (this.sessionOwnershipChannel) {
        this.postSessionMessage({ type: "observer-ready", protocol: 1 });
      }
      return false;
    }

    this.sessionOwnerId = this.createSessionOwnerId();
    this.activePreviewOwnerId = this.sessionOwnerId;
    this.sessionPreviewRevision = 0;
    if (this.sessionOwnershipChannel) {
      this.postSessionMessage({
        type: "owner-present", protocol: 1, ownerId: this.sessionOwnerId, sentAt: Date.now()
      });
    }
    this.bindStorageOwnershipListener();

    if (this.sessionOwnershipNotice) this.sessionOwnershipNotice.classList.add("hidden");
    this.sessionRecoveryBlocked = false;
    const recoveryReady = this.recoverPendingRoundCompletion();
    if (!recoveryReady || this.sessionRecoveryBlocked) {
      this.sessionRecoveryBlocked = true;
      this.stopTimer();
      this.showSessionOwnershipNotice("A previous round is still being finalized because browser storage could not be verified. Keep this tab open and reload after storage becomes available; no saved board will be restored yet.");
      return false;
    }
    const restored = this.restoreActiveSession();
    if (!restored && !this.sessionRecoveryBlocked) this.restartGame();
    if (!this.sessionRecoveryBlocked) this.publishSessionPreview();
    return !this.sessionRecoveryBlocked;
  }

  bindStorageOwnershipListener() {
    if (this.storageOwnershipHandler) return false;
    this.storageOwnershipHandler = (event) => {
      let isLocalStorageEvent = true;
      try {
        isLocalStorageEvent = !event.storageArea || event.storageArea === window.localStorage;
      } catch {
        isLocalStorageEvent = true;
      }
      if (!isLocalStorageEvent) return;

      const activeKeys = [this.getActiveSessionKey(), this.getActiveSessionBackupKey()];
      const canonicalKeys = [
        ...activeKeys,
        this.getLocalProgressKey(),
        this.getLocalProgressBackupKey(),
        this.getPendingCompletionKey()
      ];
      const isClearEvent = event.key === null;
      const isCanonicalMutation = canonicalKeys.includes(event.key);

      if (this.sessionOwnership === "owner" && (isClearEvent || isCanonicalMutation)) {
        this.blockSessionRecovery(
          isClearEvent
            ? "Browser storage was cleared or replaced in another tab. This game is now read-only; reload only after checking or restoring a validated backup."
            : "A critical save key changed in another tab. This game is now read-only to prevent overwriting externally changed progress. Check or restore a validated backup before reloading."
        );
        return;
      }

      if (this.sessionOwnership !== "owner" && activeKeys.includes(event.key)) {
        this.showSessionOwnershipNotice("The active round changed in another tab. This tab remains read-only.");
      }
    };
    window.addEventListener("storage", this.storageOwnershipHandler);
    return true;
  }

  createSessionOwnerId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return `owner-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  postSessionMessage(message) {
    if (!this.sessionOwnershipChannel) return false;
    try {
      this.sessionOwnershipChannel.postMessage(message);
      return true;
    } catch {
      // BroadcastChannel is advisory only. If it fails after initialization,
      // disable this channel without disturbing Web Locks ownership or gameplay.
      try {
        if (typeof this.sessionOwnershipChannel.close === "function") {
          this.sessionOwnershipChannel.close();
        }
      } catch {
        // Channel teardown is best-effort; ownership remains governed by Web Locks.
      }
      this.sessionOwnershipChannel = null;
      return false;
    }
  }

  sendOwnerHandshake() {
    if (this.sessionOwnership !== "owner" || !this.sessionOwnershipChannel || !this.sessionOwnerId) return false;
    this.postSessionMessage({
      type: "owner-present", protocol: 1, ownerId: this.sessionOwnerId, sentAt: Date.now()
    });
    return this.publishSessionPreview();
  }

  handleVisibilityChange() {
    if (this.modeName !== "Timed" || this.gameOver || this.isPaused) return false;
    this.syncTimedClock();
    if (this.gameOver || this.sessionOwnership !== "owner") return false;
    this.saveActiveSession();
    if (document.visibilityState === "visible") {
      if (!this.timerId) this.startTimer();
    } else {
      // The absolute deadline continues to advance while hidden. Stop polling
      // in the background; visibility restoration reconciles the deadline.
      this.stopTimer();
    }
    return true;
  }

  resumeAfterSuspension() {
    if (this.sessionOwnership !== "owner" || this.gameOver || this.isPaused) return false;
    if (this.modeName === "Timed") {
      this.syncTimedClock();
      if (!this.gameOver && !this.timerId) this.startTimer();
      if (!this.gameOver) this.saveActiveSession();
    }
    this.publishSessionPreview();
    return true;
  }

  persistBeforeSuspension() {
    if (this.sessionOwnership !== "owner") return false;
    if (this.isImportingSaveBackup) {
      this.stopTimer();
      return true;
    }
    if (this.modeName === "Timed" && !this.isPaused && !this.gameOver) this.syncTimedClock();
    if (!this.gameOver) this.saveActiveSession();
    this.stopTimer();
    return true;
  }

  handlePageHide() {
    if (this.sessionOwnership !== "owner") return false;
    // A confirmed import has already replaced the canonical storage slots.
    // Do not let the outgoing in-memory round overwrite that imported state.
    if (this.isImportingSaveBackup) this.stopTimer();
    else this.persistBeforeSuspension();
    if (this.sessionOwnershipChannel && this.sessionOwnerId) {
      this.postSessionMessage({
        type: "owner-releasing", protocol: 1, ownerId: this.sessionOwnerId, sentAt: Date.now()
      });
    }
    if (this.sessionCoordinator) this.sessionCoordinator.release();
    this.sessionOwnership = "released";
    this.ownershipInitGeneration += 1;
    return true;
  }

  handlePageShow(event) {
    if (!event || !event.persisted || this.sessionOwnership !== "released") return false;
    this.initializeSessionOwnership();
    return true;
  }

  showSessionOwnershipNotice(message) {
    if (!this.sessionOwnershipNotice) {
      const notice = document.createElement("div");
      notice.className = "session-ownership-notice";
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      this.refs.board.parentNode.insertBefore(notice, this.refs.board);
      this.sessionOwnershipNotice = notice;
    }
    this.sessionOwnershipNotice.textContent = message;
    this.sessionOwnershipNotice.classList.remove("hidden");
    [this.refs.gridSize, this.refs.mode, this.refs.restartBtn, this.refs.undoBtn,
      this.refs.pauseBtn, this.refs.hammerBtn, this.refs.freezeBtn, this.refs.playAgainBtn]
      .filter(Boolean).forEach((control) => { control.disabled = true; });
    this.refs.board.setAttribute("aria-disabled", "true");
  }

  canMutateSession() {
    // Objects created by isolated engine tests predate browser ownership setup.
    // Real app instances always initialize this field to "pending" in the constructor.
    const ownsSession = this.sessionOwnership === "owner" || this.sessionOwnership === undefined;
    return ownsSession && this.sessionRecoveryBlocked !== true && this.isImportingSaveBackup !== true;
  }

  publishSessionPreview() {
    if (this.sessionOwnership !== "owner" || !this.sessionOwnershipChannel) return false;
    if (this.gameOver) {
      this.postSessionMessage({
        type: "round-ended", protocol: 1, ownerId: this.sessionOwnerId, sentAt: Date.now()
      });
      return true;
    }
    const payload = {
      type: "session-preview",
      protocol: 1,
      ownerId: this.sessionOwnerId,
      revision: ++this.sessionPreviewRevision,
      sentAt: Date.now(),
      size: this.size,
      modeName: this.modeName,
      state: this.snapshotState(),
      isPaused: this.isPaused,
      isAnimating: this.isAnimating,
      gameOver: this.gameOver
    };
    try {
      this.postSessionMessage(payload);
      return true;
    } catch {
      return false;
    }
  }

  handleSessionPreviewMessage(message) {
    if (!message || message.protocol !== 1) return false;
    if (message.type === "owner-present") {
      if (typeof message.ownerId !== "string" || !message.ownerId) return false;
      if (this.activePreviewOwnerId !== message.ownerId) {
        this.activePreviewOwnerId = message.ownerId;
        this.sessionPreviewLastRevision = -1;
        this.sessionPreviewLastAt = 0;
      }
      return true;
    }
    if (message.type === "owner-releasing" || message.type === "round-ended") {
      if (!message.ownerId || message.ownerId !== this.activePreviewOwnerId) return false;
      this.sessionPreviewAvailable = false;
      if (message.type === "round-ended") {
        this.sessionOwnershipNotice.textContent = "The other tab has finished its round. Reload this page after it closes to start a new game.";
      } else {
        this.sessionOwnershipNotice.textContent = "The other tab is closing. Reload this page to request game control.";
      }
      return true;
    }
    if (message.type !== "session-preview") return false;
    if (!message.ownerId || message.ownerId !== this.activePreviewOwnerId ||
      !Number.isSafeInteger(message.revision) || message.revision <= this.sessionPreviewLastRevision) return false;
    if (!Number.isFinite(message.sentAt) || message.sentAt < (this.sessionPreviewLastAt || 0)) return false;
    if (!Number.isInteger(message.size) || message.size < 3 || message.size > 8 ||
      !["Classic", "Timed", "Steps", "Daily"].includes(message.modeName) ||
      !this.validateActiveSession({
        version: 1,
        savedAt: message.sentAt,
        size: message.size,
        modeName: message.modeName,
        state: message.state
      })) return false;

    this.sessionPreviewLastAt = message.sentAt;
    this.sessionPreviewLastRevision = message.revision;
    this.sessionPreviewAvailable = true;
    this.size = message.size;
    this.modeName = message.modeName;
    this.restoreState(message.state);
    this.gameOver = Boolean(message.gameOver);
    this.isPaused = Boolean(message.isPaused);
    this.isAnimating = false;
    this.lastState = null;
    this.selectedTool = null;
    this.refs.gridSize.value = String(this.size);
    this.refs.mode.value = this.modeName;
    this.setPauseMaskVisible(this.isPaused);
    this.refs.gameOverModal.classList.add("hidden");
    this.createBoard();
    this.renderStats();
    this.renderBoard();
    this.renderTasks();
    this.renderTools();
    this.renderModeStatus();
    this.renderLeaderboard();
    this.renderLocalProgress();
    this.showSessionOwnershipNotice("Live preview: another tab controls this game. This tab is read-only.");
    return true;
  }


  createSaveBackupPayload() {
    if (!this.canMutateSession()) throw new Error("This tab does not own the active game. Close the other game tab and reload before managing saves.");
    const primaryRaw = this.storageGet(this.getActiveSessionKey());
    if (this.lastStorageReadSucceeded === false) throw new Error("The current round save could not be read safely.");
    const backupRaw = this.storageGet(this.getActiveSessionBackupKey());
    if (this.lastStorageReadSucceeded === false) throw new Error("The backup round save could not be read safely.");

    const primary = this.parseActiveSession(primaryRaw);
    const backup = this.parseActiveSession(backupRaw);
    if ((primaryRaw || backupRaw) && !primary && !backup) {
      throw new Error("Both saved-round copies are invalid. Export was stopped to avoid creating an incomplete backup.");
    }
    const activeSession = primary || backup || null;

    const selected = this.readUnifiedProgressEnvelope();
    if (selected && selected.source === "unavailable") throw new Error("Personal progress could not be read safely.");
    let progression = selected && selected.envelope;
    if (!progression) {
      // Do not mistake damaged canonical progress for a first-run/legacy-only
      // profile. Exporting an empty fallback would silently omit recoverable data.
      const primaryProgressRaw = this.storageGet(this.getLocalProgressKey());
      if (this.lastStorageReadSucceeded === false) throw new Error("Personal progress could not be read safely.");
      const backupProgressRaw = this.storageGet(this.getLocalProgressBackupKey());
      if (this.lastStorageReadSucceeded === false) throw new Error("Personal progress backup could not be read safely.");
      if (primaryProgressRaw || backupProgressRaw) {
        throw new Error("Existing personal progress copies are invalid. Export was stopped to avoid creating an incomplete backup.");
      }
      const legacy = this.buildLegacyProgressPayload();
      if (this.lastStorageReadSucceeded === false) {
        throw new Error("Legacy personal progress could not be read safely. Export was stopped to avoid creating an incomplete backup.");
      }
      const legacyData = legacy || {
        stats: { games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0 },
        history: [], achievements: [], completedRoundIds: [], records: this.createEmptyPersonalRecords()
      };
      progression = {
        version: 3,
        revision: 1,
        checksum: this.checksumProgressPayload(legacyData),
        data: legacyData
      };
    }
    const payload = {
      format: "remix2048-save-backup",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      activeSession,
      progression
    };
    payload.checksum = this.checksumProgressPayload(payload);
    return payload;
  }

  exportSaveBackup() {
    try {
      const backup = this.createSaveBackupPayload();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "2048-remix-save-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Backup exported. Keep the file somewhere separate from this browser.";
      return true;
    } catch (error) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = error.message || "The save backup could not be exported.";
      return false;
    }
  }

  validateSaveBackup(backup) {
    if (!backup || typeof backup !== "object" || Array.isArray(backup) ||
      backup.format !== "remix2048-save-backup" || backup.schemaVersion !== 1 ||
      typeof backup.exportedAt !== "string" || Number.isNaN(Date.parse(backup.exportedAt)) ||
      typeof backup.checksum !== "string") return false;
    const { checksum, ...payload } = backup;
    if (this.checksumProgressPayload(payload) !== checksum) return false;
    if (backup.activeSession !== null && !this.validateActiveSession(backup.activeSession)) return false;
    const envelope = backup.progression;
    if (!envelope || typeof envelope !== "object" || ![2, 3].includes(envelope.version) ||
      !Number.isSafeInteger(envelope.revision) || envelope.revision < 1 ||
      typeof envelope.checksum !== "string" ||
      !this.validateProgressPayload(envelope.data, envelope.version) ||
      this.checksumProgressPayload(envelope.data) !== envelope.checksum) return false;
    return true;
  }

  async handleSaveImportSelection(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return false;
    if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Checking backup file…";
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("This backup file is larger than the 2 MB safety limit.");
      const backup = JSON.parse(await file.text());
      if (!this.validateSaveBackup(backup)) throw new Error("This file is invalid, corrupted, or uses an unsupported backup version.");
      const stats = backup.progression.data.stats;
      const active = backup.activeSession ? "An unfinished " + backup.activeSession.modeName + " round is included." : "No unfinished round is included.";
      const summary = "Import personal progress (" + stats.games + " completed rounds, best score " + stats.bestScore + ")? " + active + " This replaces the current local progress and active round.";
      if (!window.confirm(summary)) {
        if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Import cancelled. Your current saves were not changed.";
        return false;
      }
      if (!this.importSaveBackup(backup)) return false;
      this.isImportingSaveBackup = true;
      this.showSessionOwnershipNotice("Backup restored. Reloading the game to activate the imported save…");
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Backup restored. Reloading the game…";
      window.location.reload();
      return true;
    } catch (error) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = error.message || "The backup could not be imported.";
      return false;
    } finally {
      if (event && event.target) event.target.value = "";
    }
  }

  importSaveBackup(backup) {
    if (!this.canMutateSession()) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "This tab does not own the active game. Close the other game tab and reload before importing.";
      return false;
    }
    if (!this.validateSaveBackup(backup)) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "The backup failed integrity or compatibility checks. Current saves were not changed.";
      return false;
    }
    const pending = this.storageGet(this.getPendingCompletionKey());
    if (this.lastStorageReadSucceeded === false || pending !== null) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "A round-completion recovery is pending or browser storage is unavailable. Finish recovery before importing.";
      return false;
    }

    const keys = [this.getActiveSessionKey(), this.getActiveSessionBackupKey(),
      this.getLocalProgressKey(), this.getLocalProgressBackupKey()];
    const previous = {};
    for (const key of keys) {
      previous[key] = this.storageGet(key);
      if (this.lastStorageReadSucceeded === false) {
        if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Current saves could not be read safely. Nothing was imported.";
        return false;
      }
    }
    const current = this.readUnifiedProgressEnvelope();
    if (current && current.source === "unavailable") {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "Current progress could not be verified. Nothing was imported.";
      return false;
    }
    // Revalidate the exact transaction snapshot immediately before the first write.
    // localStorage has no atomic compare-and-swap; Web Locks coordinate app tabs,
    // while these checks fail closed if another writer changed any save slot.
    for (const key of keys) {
      const latest = this.storageGet(key);
      if (this.lastStorageReadSucceeded === false || latest !== previous[key]) {
        if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent =
          "A save changed in another tab while the import was being prepared. Nothing was imported; reload and review the latest save.";
        return false;
      }
    }
    const latestPending = this.storageGet(this.getPendingCompletionKey());
    if (this.lastStorageReadSucceeded === false || latestPending !== pending) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent =
        "A round-completion record changed while the import was being prepared. Nothing was imported; recover the latest round first.";
      return false;
    }

    const revision = current && current.envelope ? current.envelope.revision + 1 : 1;
    if (!Number.isSafeInteger(revision)) {
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = "The local progress revision is exhausted. Nothing was imported.";
      return false;
    }
    const source = backup.progression;
    const envelope = {
      version: source.version,
      revision,
      checksum: this.checksumProgressPayload(source.data),
      data: source.data
    };
    const activeRaw = backup.activeSession ? JSON.stringify(backup.activeSession) : null;
    const progressRaw = JSON.stringify(envelope);
    const next = {
      [this.getActiveSessionKey()]: activeRaw,
      [this.getActiveSessionBackupKey()]: activeRaw,
      [this.getLocalProgressKey()]: progressRaw,
      [this.getLocalProgressBackupKey()]: progressRaw
    };
    let committed = true;
    let conflictDetected = false;
    for (const key of keys) {
      const beforeWrite = this.storageGet(key);
      if (this.lastStorageReadSucceeded === false || beforeWrite !== previous[key]) {
        committed = false;
        conflictDetected = true;
        break;
      }
      const ok = next[key] === null ? this.storageRemove(key) : this.storageSet(key, next[key]);
      if (!ok) { committed = false; break; }
      const actual = this.storageGet(key);
      if (this.lastStorageReadSucceeded === false || actual !== next[key]) { committed = false; break; }
    }
    if (!committed) {
      let rollbackSucceeded = true;
      for (const key of keys) {
        let actualBeforeRollback = this.storageGet(key);
        if (this.lastStorageReadSucceeded === false) {
          rollbackSucceeded = false;
          // Retry a transient read failure once. If the value remains unreadable,
          // leave it untouched rather than risk overwriting an external writer.
          actualBeforeRollback = this.storageGet(key);
          if (this.lastStorageReadSucceeded === false) continue;
        }
        if (actualBeforeRollback === previous[key]) continue;
        if (actualBeforeRollback !== next[key]) {
          // A third-party value is neither our transaction's value nor the
          // original snapshot. Never overwrite it during rollback.
          rollbackSucceeded = false;
          conflictDetected = true;
          continue;
        }
        const restored = previous[key] === null ? this.storageRemove(key) : this.storageSet(key, previous[key]);
        if (!restored) {
          rollbackSucceeded = false;
          continue;
        }
        const actual = this.storageGet(key);
        if (this.lastStorageReadSucceeded === false || actual !== previous[key]) rollbackSucceeded = false;
      }
      if (this.refs.saveImportStatus) this.refs.saveImportStatus.textContent = conflictDetected
        ? (rollbackSucceeded
          ? "Another tab changed a save during import. The app preserved the external value and restored its own writes. Reload and review the latest save before retrying."
          : "Another tab changed a save during import, and rollback could not be fully verified. External values were not overwritten. Keep this tab open and restore a validated backup before continuing.")
        : (rollbackSucceeded
          ? "Import could not be verified. The app restored the previous saves; check storage availability before trying again."
          : "Import could not be verified, and the app could not fully restore the previous saves. Some local save data may be incomplete. Keep this tab open and restore a validated backup before continuing.");
      return false;
    }

    // Legacy mirrors are compatibility copies; the validated unified envelope is canonical.
    this.storageSet("remix2048_stats_v1", JSON.stringify(source.data.stats));
    this.storageSet("remix2048_history_v1", JSON.stringify(source.data.history));
    this.storageSet("remix2048_achievements_v1", JSON.stringify(source.data.achievements));
    this.storageSet("remix2048_best", String(source.data.stats.bestScore));
    return true;
  }

  getActiveSessionKey() {
    return "remix2048_active_session_v1";
  }

  getActiveSessionBackupKey() {
    return "remix2048_active_session_backup_v1";
  }

  clearActiveSessionSaves() {
    if (!this.canMutateSession()) return false;
    const primaryRemoved = this.storageRemove(this.getActiveSessionKey());
    const backupRemoved = this.storageRemove(this.getActiveSessionBackupKey());
    if (!primaryRemoved || !backupRemoved) return false;
    const primary = this.storageGet(this.getActiveSessionKey());
    const primaryReadable = this.lastStorageReadSucceeded !== false;
    const backup = this.storageGet(this.getActiveSessionBackupKey());
    const backupReadable = this.lastStorageReadSucceeded !== false;
    return primaryReadable && backupReadable && primary === null && backup === null;
  }

  removePendingCompletionJournal() {
    if (!this.canMutateSession()) return false;
    if (!this.storageRemove(this.getPendingCompletionKey())) return false;
    const remaining = this.storageGet(this.getPendingCompletionKey());
    return this.lastStorageReadSucceeded !== false && remaining === null;
  }

  blockSessionRecovery(message) {
    this.sessionRecoveryBlocked = true;
    this.stopTimer();
    if (this.sessionOwnership === "owner") this.showSessionOwnershipNotice(message ||
      "Round recovery is blocked until browser storage can be verified. The saved board will not be restored.");
    return false;
  }

  parseActiveSession(raw) {
    if (typeof raw !== "string" || !raw) return null;
    try {
      const session = JSON.parse(raw);
      return this.validateActiveSession(session) ? session : null;
    } catch {
      return null;
    }
  }

  validateActiveSession(session) {
    if (!session || typeof session !== "object" || Array.isArray(session) || session.version !== 1) return false;
    if (session.checksum !== undefined) {
      if (typeof session.checksum !== "string") return false;
      const { checksum, ...payload } = session;
      if (this.checksumProgressPayload(payload) !== checksum) return false;
    }
    if (!Number.isInteger(session.size) || session.size < 3 || session.size > 6) return false;
    if (!["Classic", "Timed", "Steps", "Daily"].includes(session.modeName)) return false;
    if (session.modeName === "Daily" && session.size !== 4) return false;
    if (!Number.isFinite(session.savedAt) || session.savedAt <= 0 || session.savedAt > Date.now() + 60000) return false;

    const state = session.state;
    if (!state || typeof state !== "object" || Array.isArray(state)) return false;
    if (!Array.isArray(state.grid) || state.grid.length !== session.size) return false;
    const validNumber = (value) => Number.isSafeInteger(value) && value >= 0;
    if (!state.grid.every((row) => Array.isArray(row) && row.length === session.size &&
      row.every((tile) => validNumber(tile) && (tile === 0 || Number.isInteger(Math.log2(tile)))))) return false;

    const numericFields = ["score", "comboStreak", "maxTile", "maxComboStreak", "totalMerges", "stepsTaken",
      "bestMoveScore", "bestMoveTurn", "remainingTime", "tasksCompleted", "hammerUses", "freezeUses", "rngState"];
    if (!numericFields.every((key) => validNumber(state[key]))) return false;
    if (state.rngState === 0 || state.remainingTime > 86400 || state.hammerUses > 2 || state.freezeUses > 2) return false;
    if (state.gameOver !== false || state.modeName !== session.modeName) return false;
    if (!Array.isArray(state.tasks) || state.tasks.length < 1 || state.tasks.length > 2) return false;
    const validTask = (task) => {
      if (!task || typeof task !== "object" || Array.isArray(task) ||
        typeof task.done !== "boolean" || typeof task.failed !== "boolean" ||
        !validNumber(task.reward)) return false;
      if (task.type === "tile_in_steps") {
        return [64, 128, 256].includes(task.target_tile) && [8, 10, 12].includes(task.max_steps) &&
          [180, 220, 260].includes(task.reward);
      }
      if (task.type === "double_merge_total") {
        return [2, 3, 4].includes(task.target) && validNumber(task.progress) &&
          task.progress <= task.target && [200, 240, 280].includes(task.reward);
      }
      if (task.type === "reach_score") {
        return [900, 1200, 1600].includes(task.target_score) && [150, 200, 250].includes(task.reward);
      }
      return false;
    };
    if (!state.tasks.every(validTask) || state.tasks.filter((task) => task.done).length !== state.tasksCompleted ||
      state.tasksCompleted > state.tasks.length) return false;
    if (state.selectedTool !== null && !["hammer", "freeze"].includes(state.selectedTool)) return false;
    if (!state.frozenCells || typeof state.frozenCells !== "object" || Array.isArray(state.frozenCells)) return false;
    for (const [key, duration] of Object.entries(state.frozenCells)) {
      const match = /^(\d+),(\d+)$/.exec(key);
      if (!match || Number(match[1]) >= session.size || Number(match[2]) >= session.size ||
        !Number.isInteger(duration) || duration < 1 || duration > 3) return false;
    }
    if (!Array.isArray(state.milestonesReached) || !state.milestonesReached.every(validNumber)) return false;
    if (state.dailySeed !== null && typeof state.dailySeed !== "string") return false;
    return true;
  }

  saveActiveSession() {
    if (!this.canMutateSession()) return false;
    if (this.gameOver || !Array.isArray(this.grid) || !this.grid.length) {
      this.clearActiveSessionSaves();
      return false;
    }
    const session = {
      version: 1,
      savedAt: Date.now(),
      size: this.size,
      modeName: this.modeName,
      state: this.snapshotState()
    };
    // New snapshots carry an integrity checksum. Older v1 snapshots without
    // one remain readable for backward compatibility.
    session.checksum = this.checksumProgressPayload(session);
    const serialized = JSON.stringify(session);
    const previousRaw = this.storageGet(this.getActiveSessionKey());
    if (this.lastStorageReadSucceeded === false) {
      this.warnActiveSessionSaveFailure("Current round could not be saved because browser storage could not be read safely.");
      return false;
    }
    const previousSession = this.parseActiveSession(previousRaw);
    // Never replace a known-good primary unless its exact bytes have first
    // been preserved and verified in the backup slot.
    if (previousSession) {
      if (!this.storageSet(this.getActiveSessionBackupKey(), previousRaw)) {
        this.warnActiveSessionSaveFailure("Current round was not overwritten because its previous save could not be backed up.");
        return false;
      }
      const backupRaw = this.storageGet(this.getActiveSessionBackupKey());
      if (this.lastStorageReadSucceeded === false || backupRaw !== previousRaw) {
        this.warnActiveSessionSaveFailure("Current round was not overwritten because its backup could not be verified.");
        return false;
      }
    }
    if (!this.storageSet(this.getActiveSessionKey(), serialized)) {
      this.warnActiveSessionSaveFailure("Current round could not be saved in this browser.");
      return false;
    }
    const verified = this.storageGet(this.getActiveSessionKey());
    if (this.lastStorageReadSucceeded === false || verified !== serialized) {
      this.warnActiveSessionSaveFailure("Current round save could not be verified. The previous backup was retained.");
      return false;
    }
    return true;
  }

  warnActiveSessionSaveFailure(message) {
    if (this.sessionSaveWarningShown) return false;
    this.sessionSaveWarningShown = true;
    this.toast(message);
    return true;
  }

  restoreActiveSession() {
    if (!this.canMutateSession()) return false;
    const primaryRaw = this.storageGet(this.getActiveSessionKey());
    if (this.lastStorageReadSucceeded === false) {
      return this.blockSessionRecovery("The primary saved round could not be read. Recovery is blocked rather than starting a new round over unknown data.");
    }
    const backupRaw = this.storageGet(this.getActiveSessionBackupKey());
    if (this.lastStorageReadSucceeded === false) {
      return this.blockSessionRecovery("The backup saved round could not be read. Recovery is blocked rather than starting a new round over unknown data.");
    }
    if (!primaryRaw && !backupRaw) return false;
    let session = this.parseActiveSession(primaryRaw);
    let recoveredFromBackup = false;
    if (!session) {
      session = this.parseActiveSession(backupRaw);
      recoveredFromBackup = Boolean(session);
    }
    if (!session) {
      if (!this.clearActiveSessionSaves()) {
        return this.blockSessionRecovery("Saved-round data is invalid, but browser storage could not safely clear both copies. Recovery is blocked.");
      }
      return false;
    }
    if (recoveredFromBackup) {
      // Best-effort repair. The backup remains intact if this write fails.
      this.storageSet(this.getActiveSessionKey(), JSON.stringify(session));
    }

    const state = JSON.parse(JSON.stringify(session.state));
    if (session.modeName === "Timed") {
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() - session.savedAt) / 1000));
      state.remainingTime = Math.max(0, state.remainingTime - elapsedSeconds);
      if (state.remainingTime <= 0) {
        if (!this.clearActiveSessionSaves()) {
          return this.blockSessionRecovery("The saved timed round has expired, but its saved copies could not be cleared. Recovery is blocked.");
        }
        return false;
      }
    }

    this.stopTimer();
    this.animationGeneration += 1;
    this.size = session.size;
    this.modeName = session.modeName;
    this.refs.gridSize.value = String(this.size);
    this.refs.mode.value = this.modeName;
    this.restoreState(state);
    this.gameOver = false;
    this.isPaused = true;
    this.isAnimating = false;
    this.selectedTool = null;
    this.lastState = null;
    this.setPauseMaskVisible(true);
    this.refs.gameOverModal.classList.add("hidden");
    this.createBoard();
    this.renderAll();
    this.refreshOnlineLeaderboards(true);
    this.toast(recoveredFromBackup
      ? "Recovered your previous round from a backup save. Resume when ready."
      : "Your previous round has been restored. Resume when ready.");
    return true;
  }

  getStorageManager() {
    try {
      return typeof navigator !== "undefined" && navigator.storage ? navigator.storage : null;
    } catch {
      return null;
    }
  }

  async refreshStorageProtectionStatus() {
    const button = this.refs.storageProtectBtn;
    const status = this.refs.storageProtectStatus;
    const estimateStatus = this.refs.storageEstimateStatus;
    if (!button || !status) return false;

    const manager = this.getStorageManager();
    if (!manager) {
      button.disabled = true;
      status.textContent = "This browser does not expose storage persistence controls. Local saves remain browser-managed.";
      if (estimateStatus) estimateStatus.textContent = "";
      return false;
    }

    let persisted = false;
    let persistenceStatusKnown = false;
    try {
      if (typeof manager.persisted === "function") {
        persisted = await manager.persisted();
        persistenceStatusKnown = true;
      }
    } catch {
      // A failed capability check must not interfere with gameplay or local saves.
    }

    this.storagePersistenceGranted = persisted === true;
    if (this.storagePersistenceGranted) {
      status.textContent = "Browser reports persistent storage for this site. This reduces automatic eviction risk; users can still clear site data.";
      button.textContent = "Protection active";
      button.disabled = true;
    } else {
      status.textContent = persistenceStatusKnown
        ? "Best-effort storage: the browser may clear site data. You can request protection."
        : "Could not verify storage protection status. You can still request protection if your browser supports it.";
      button.textContent = "Request protection";
      button.disabled = typeof manager.persist !== "function";
    }

    if (estimateStatus) {
      if (typeof manager.estimate === "function") {
        try {
          const estimate = await manager.estimate();
          const usage = Number(estimate && estimate.usage);
          const quota = Number(estimate && estimate.quota);
          if (Number.isFinite(usage) && usage >= 0 && Number.isFinite(quota) && quota > 0) {
            const toMb = (bytes) => (bytes / (1024 * 1024)).toFixed(1);
            estimateStatus.textContent = `Estimated storage use: ${toMb(usage)} MB / ${toMb(quota)} MB. Figures are approximate.`;
          } else {
            estimateStatus.textContent = "Browser storage usage estimate is unavailable.";
          }
        } catch {
          estimateStatus.textContent = "Browser storage usage estimate is unavailable.";
        }
      } else {
        estimateStatus.textContent = "";
      }
    }
    return true;
  }

  async requestStorageProtection() {
    const button = this.refs.storageProtectBtn;
    const status = this.refs.storageProtectStatus;
    if (!button || !status || button.disabled) return false;

    const manager = this.getStorageManager();
    if (!manager || typeof manager.persist !== "function") {
      status.textContent = "This browser cannot request persistent storage protection.";
      button.disabled = true;
      return false;
    }

    button.disabled = true;
    status.textContent = "Requesting storage protection from your browser…";
    let granted = false;
    let requestFailed = false;
    try {
      granted = await manager.persist() === true;
    } catch {
      requestFailed = true;
    }

    await this.refreshStorageProtectionStatus();
    if (requestFailed) {
      status.textContent = "The browser could not complete the storage protection request. Your local saves are unchanged.";
      return false;
    }
    if (!granted) {
      status.textContent = "Protection was not granted. Your local saves remain browser-managed and may be cleared.";
      return false;
    }
    if (!this.storagePersistenceGranted) {
      status.textContent = "The browser accepted the request, but persistent storage could not be confirmed. Your saves may still be cleared.";
      return false;
    }
    status.textContent = "Storage protection granted by your browser. Users can still clear site data.";
    return true;
  }

  storageGet(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      this.lastStorageReadSucceeded = true;
      return value === null ? fallback : value;
    } catch {
      this.lastStorageReadSucceeded = false;
      return fallback;
    }
  }

  storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  storageRemove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  readNonNegativeInteger(value, fallback = 0) {
    const parsed = typeof value === "number" ? value : Number(value);
    const integer = Math.floor(parsed);
    return Number.isFinite(parsed) && integer >= 0 && Number.isSafeInteger(integer) ? integer : fallback;
  }

  bindEvents() {
    this.refs.gridSize.addEventListener("change", () => this.changeSize());
    this.refs.mode.addEventListener("change", () => this.changeMode());

    this.refs.restartBtn.addEventListener("click", () => this.restartGame());
    this.refs.playAgainBtn.addEventListener("click", () => this.restartGame());
    if (this.refs.gameOverModal && this.refs.gameOverModal.addEventListener) this.refs.gameOverModal.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(this.refs.gameOverModal.querySelectorAll("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])"))
        .filter((element) => !element.closest(".hidden"));
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    this.refs.undoBtn.addEventListener("click", () => this.undoMove());
    this.refs.pauseBtn.addEventListener("click", () => this.togglePause());
    this.refs.muteBtn.addEventListener("click", () => this.toggleMute());
    this.refs.hammerBtn.addEventListener("click", () => this.activateHammer());
    this.refs.freezeBtn.addEventListener("click", () => this.activateFreeze());
    this.refs.themeBtn.addEventListener("click", () => this.rotateTheme());
    this.refs.installBtn.addEventListener("click", () => this.installApp());
    if (this.refs.storageProtectBtn) {
      this.refs.storageProtectBtn.addEventListener("click", () => this.requestStorageProtection());
    }
    if (this.refs.saveExportBtn) this.refs.saveExportBtn.addEventListener("click", () => this.exportSaveBackup());
    if (this.refs.saveImportInput) this.refs.saveImportInput.addEventListener("change", (event) => this.handleSaveImportSelection(event));
    this.refs.playerName.addEventListener("change", () => this.updatePlayerName());
    this.refs.playerName.addEventListener("blur", () => this.updatePlayerName());

    window.addEventListener("keydown", (event) => {
      if (this.gameOver || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target && event.target.closest && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", "h", "f", "u", "r", "p", "m"].includes(key)) {
        event.preventDefault();
      }
      if (key === "arrowup") this.move("up");
      if (key === "arrowdown") this.move("down");
      if (key === "arrowleft") this.move("left");
      if (key === "arrowright") this.move("right");
      if (key === "h") this.activateHammer();
      if (key === "f") this.activateFreeze();
      if (key === "u") this.undoMove();
      if (key === "r") this.restartGame();
      if (key === "p") this.togglePause();
      if (key === "m") this.toggleMute();
    });

    // Suppress the synthetic click some browsers dispatch after a swipe.
    this.refs.board.addEventListener("click", (event) => {
      if (event.detail === 0 || Date.now() >= (this.suppressBoardClickUntil || 0)) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);

    this.refs.board.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1 || event.changedTouches.length !== 1) {
        this.touchStart = null;
        return;
      }
      const touch = event.changedTouches[0];
      this.touchStart = { x: touch.clientX, y: touch.clientY };
    }, { passive: true });

    this.refs.board.addEventListener("touchend", (event) => {
      const start = this.touchStart;
      this.touchStart = null;
      if (!start || event.changedTouches.length !== 1) return;

      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < 28 && Math.abs(dy) < 28) return;

      // touchend must be non-passive so a recognized swipe can cancel its native click.
      if (event.cancelable) event.preventDefault();
      this.suppressBoardClickUntil = Date.now() + 700;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.move(dx > 0 ? "right" : "left");
      } else {
        this.move(dy > 0 ? "down" : "up");
      }
    }, { passive: false });

    this.refs.board.addEventListener("touchcancel", () => {
      this.touchStart = null;
    }, { passive: true });
  }

  updatePlayerName() {
    const cleaned = (this.refs.playerName.value || "").trim().slice(0, 18);
    this.playerName = cleaned || "Player";
    this.refs.playerName.value = this.playerName;
    this.storageSet("remix2048_player_name", this.playerName);
  }

  getOrCreateClientId() {
    const key = "remix2048_client_id";
    const existing = this.storageGet(key);
    if (existing) return existing;

    let randomPart = "";
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      randomPart = window.crypto.randomUUID();
    } else {
      randomPart = `${Date.now()}-${Math.floor(Math.random() * 0xffffffff).toString(16)}`;
    }

    const id = `web-${hashString(randomPart).toString(16)}`;
    this.storageSet(key, id);
    return id;
  }

  resolveApiBase() {
    const fromQuery = new URLSearchParams(window.location.search).get("api");
    const fromStorage = this.storageGet("remix2048_api_base");
    const fromGlobal = window.REMIX2048_API_BASE;
    const picked = (fromQuery || fromStorage || fromGlobal || "").trim();
    const normalized = picked.replace(/\/$/, "");

    if (fromQuery) {
      this.storageSet("remix2048_api_base", normalized);
    }

    return normalized;
  }

  setCloudStatus(message, ok = false) {
    this.refs.cloudStatus.textContent = `Cloud: ${message}`;
    this.refs.cloudStatus.style.color = ok ? "#2f8f57" : "#7a4f41";
  }

  bindInstallPrompt() {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.deferredInstallPrompt = event;
      this.refs.installBtn.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      this.deferredInstallPrompt = null;
      this.refs.installBtn.classList.add("hidden");
    });
  }

  async installApp() {
    const installPrompt = this.deferredInstallPrompt;
    if (!installPrompt || typeof installPrompt.prompt !== "function") {
      this.toast("Install not available in this browser now");
      return;
    }

    // The browser's install prompt is single-use. Clear it before awaiting so
    // repeated clicks cannot attempt to consume the same event twice.
    this.deferredInstallPrompt = null;
    try {
      await installPrompt.prompt();
      const outcome = await installPrompt.userChoice;
      if (outcome && outcome.outcome === "accepted") {
        this.toast("Install started");
      }
    } catch {
      this.toast("Install prompt could not be opened. Try your browser's install menu.");
    } finally {
      if (this.refs.installBtn && this.refs.installBtn.classList) {
        this.refs.installBtn.classList.add("hidden");
      }
    }
  }

  applyTheme() {
    const name = this.themes[this.themeIndex] || "candy";
    document.documentElement.dataset.theme = name;
    this.storageSet("remix2048_theme", name);
    const labels = { candy: "Candy World", ocean: "Ocean Dream", forest: "Forest Garden", sunset: "Sunset Dream", neon: "Neon Arcade" };
    this.refs.themeBtn.innerHTML = "✦ <span>" + labels[name] + "</span>";
    this.refs.themeBtn.setAttribute("aria-label", "Current theme: " + labels[name] + ". Click to change theme.");
  }

  rotateTheme() {
    this.themeIndex = (this.themeIndex + 1) % this.themes.length;
    this.applyTheme();
    this.toast("Theme: " + this.themes[this.themeIndex]);
  }

  makeDailySeed() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return Number(`${y}${m}${day}`);
  }

  resetRng() {
    if (this.modeName === "Daily") {
      this.dailySeed = this.makeDailySeed();
      this.rng = new RNG(hashString(`daily-${this.dailySeed}-size-${this.size}`));
    } else {
      this.dailySeed = null;
      this.rng = new RNG(Date.now() ^ Math.floor(Math.random() * 0xffffffff));
    }
  }

  restartGame() {
    if (!this.canMutateSession()) return;
    const returningFromGameOver = !!(this.refs.gameOverModal && this.refs.gameOverModal.classList &&
      typeof this.refs.gameOverModal.classList.contains === "function" &&
      !this.refs.gameOverModal.classList.contains("hidden"));
    this.stopTimer();
    this.animationGeneration += 1;

    const selectedSize = Number(this.refs.gridSize.value);
    this.size = this.modeName === "Daily" ? 4 : selectedSize;
    if (this.modeName === "Daily") this.refs.gridSize.value = "4";

    this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(0));
    this.score = 0;
    this.comboStreak = 0;
    this.maxComboStreak = 0;
    this.maxTile = 0;
    this.totalMerges = 0;
    this.stepsTaken = 0;
    this.bestMoveScore = 0;
    this.bestMoveTurn = 0;
    this.lastComboMultiplier = 1;
    this.gameOver = false;
    this.isPaused = false;
    this.isAnimating = false;
    this.setPauseMaskVisible(false);
    this.refs.gameOverModal.classList.add("hidden");
    if (this.refs.gameOverModal.setAttribute) this.refs.gameOverModal.setAttribute("aria-hidden", "true");
    if (this.refs.main) this.refs.main.inert = false;
    this.tasksCompleted = 0;
    this.hammerUses = 2;
    this.freezeUses = 2;
    this.selectedTool = null;
    this.frozenCells = {};
    this.lastState = null;
    this.milestonesReached.clear();

    this.remainingTime = this.timeLimit;
    this.timerDeadline = null;

    this.resetRng();
    this.generateTasks();
    this.spawnNewTile();
    this.spawnNewTile();

    if (this.modeName === "Timed") this.startTimer();

    this.createBoard();
    this.renderAll();
    this.refreshOnlineLeaderboards(true);
    // Return keyboard focus to the game surface after dismissing the result dialog.
    if (returningFromGameOver && this.refs.board && typeof this.refs.board.focus === "function") {
      this.refs.board.focus();
    }
  }

  changeSize() {
    if (!this.canMutateSession()) {
      // A control can emit change while Web Locks ownership is still pending.
      // Restore the authoritative game size instead of leaving a staged UI value.
      this.refs.gridSize.value = String(this.size);
      return;
    }
    this.restartGame();
  }

  changeMode() {
    if (!this.canMutateSession()) {
      // Do not mutate modeName before the session lock has been acquired.
      this.refs.mode.value = this.modeName;
      this.refs.gridSize.value = String(this.size);
      return;
    }
    this.modeName = this.refs.mode.value;
    if (this.modeName === "Daily") {
      this.size = 4;
      this.refs.gridSize.value = "4";
    }
    this.restartGame();
  }

  getComboMultiplier() {
    return Math.min(2.5, 1 + this.comboStreak * 0.2);
  }

  createBoard() {
    this.refs.board.style.gridTemplateColumns = `repeat(${this.size}, 1fr)`;
    this.refs.board.innerHTML = "";
    for (let r = 0; r < this.size; r += 1) {
      for (let c = 0; c < this.size; c += 1) {
        const cell = document.createElement("button");
        cell.className = "cell";
        cell.type = "button";
        cell.setAttribute("aria-label", this.getCellAccessibleLabel(0, r, c, false));
        cell.dataset.row = String(r);
        cell.dataset.col = String(c);
        cell.addEventListener("click", () => this.onCellClick(r, c));
        this.refs.board.appendChild(cell);
      }
    }
  }

  getCellNode(r, c) {
    const index = r * this.size + c;
    return this.refs.board.children[index];
  }

  getCellAccessibleLabel(value, row, column, frozen) {
    const position = `row ${row + 1}, column ${column + 1}`;
    if (value === 0) return `Empty cell, ${position}`;
    return `${value} tile, ${position}${frozen ? ", frozen" : ""}`;
  }

  keyForPos(r, c) {
    return `${r},${c}`;
  }

  isFrozen(r, c) {
    return this.frozenCells[this.keyForPos(r, c)] !== undefined;
  }

  spawnNewTile() {
    const empty = [];
    for (let r = 0; r < this.size; r += 1) {
      for (let c = 0; c < this.size; c += 1) {
        if (this.grid[r][c] === 0 && !this.isFrozen(r, c)) empty.push([r, c]);
      }
    }
    if (!empty.length) return null;
    const [r, c] = this.rng.choice(empty);
    this.grid[r][c] = this.rng.random() < 0.9 ? 2 : 4;
    return [r, c];
  }

  processSegment(segment) {
    const arr = segment.filter((v) => v !== 0);
    while (arr.length < segment.length) arr.push(0);

    let gained = 0;
    let mergedCount = 0;
    for (let i = 0; i < arr.length - 1; i += 1) {
      if (arr[i] !== 0 && arr[i] === arr[i + 1]) {
        arr[i] *= 2;
        gained += arr[i];
        mergedCount += 1;
        arr[i + 1] = 0;
      }
    }

    const final = arr.filter((v) => v !== 0);
    while (final.length < segment.length) final.push(0);

    return { final, gained, mergedCount };
  }

  processLineWithLocks(lineValues, lockMask) {
    const result = lineValues.slice();
    let gained = 0;
    let merged = 0;

    let start = 0;
    while (start < lineValues.length) {
      if (lockMask[start]) {
        start += 1;
        continue;
      }

      let end = start;
      while (end < lineValues.length && !lockMask[end]) end += 1;

      const seg = lineValues.slice(start, end);
      const out = this.processSegment(seg);
      for (let i = start; i < end; i += 1) {
        result[i] = out.final[i - start];
      }
      gained += out.gained;
      merged += out.mergedCount;
      start = end;
    }

    return {
      result,
      moved: result.some((v, idx) => v !== lineValues[idx]),
      gained,
      merged
    };
  }

  buildMove(direction) {
    let moved = false;
    let mergeHappened = false;
    let moveBaseScore = 0;
    let mergedInMove = 0;

    const newGrid = this.grid.map((row) => row.slice());

    if (direction === "left" || direction === "right") {
      for (let r = 0; r < this.size; r += 1) {
        const row = this.grid[r].slice();
        let line = row;
        let lockMask = [];

        if (direction === "left") {
          lockMask = row.map((_, c) => this.isFrozen(r, c));
        } else {
          line = row.slice().reverse();
          lockMask = row.map((_, i) => this.isFrozen(r, this.size - 1 - i));
        }

        const out = this.processLineWithLocks(line, lockMask);
        const final = direction === "left" ? out.result : out.result.slice().reverse();

        newGrid[r] = final;
        moveBaseScore += out.gained;
        mergedInMove += out.merged;
        if (out.merged > 0) mergeHappened = true;
        if (final.some((v, i) => v !== this.grid[r][i])) moved = true;
      }
    } else {
      for (let c = 0; c < this.size; c += 1) {
        const col = this.grid.map((row) => row[c]);
        let line = col;
        let lockMask = [];

        if (direction === "up") {
          lockMask = col.map((_, r) => this.isFrozen(r, c));
        } else {
          line = col.slice().reverse();
          lockMask = col.map((_, i) => this.isFrozen(this.size - 1 - i, c));
        }

        const out = this.processLineWithLocks(line, lockMask);
        const final = direction === "up" ? out.result : out.result.slice().reverse();

        for (let r = 0; r < this.size; r += 1) {
          newGrid[r][c] = final[r];
        }

        moveBaseScore += out.gained;
        mergedInMove += out.merged;
        if (out.merged > 0) mergeHappened = true;
        if (final.some((v, i) => v !== col[i])) moved = true;
      }
    }

    return { newGrid, moved, mergeHappened, moveBaseScore, mergedInMove };
  }

  tickFrozenCells() {
    const next = {};
    Object.entries(this.frozenCells).forEach(([key, turns]) => {
      if (turns - 1 > 0) next[key] = turns - 1;
    });
    this.frozenCells = next;
  }

  canMoveDirection(dir) {
    return this.buildMove(dir).moved;
  }

  checkGameOver() {
    for (let r = 0; r < this.size; r += 1) {
      for (let c = 0; c < this.size; c += 1) {
        if (this.grid[r][c] === 0 && !this.isFrozen(r, c)) return false;
      }
    }

    // A remaining Hammer charge is a valid recovery action when a breakable tile exists.
    if (this.hammerUses > 0) {
      for (let r = 0; r < this.size; r += 1) {
        for (let c = 0; c < this.size; c += 1) {
          if (this.grid[r][c] > 0 && !this.isFrozen(r, c)) return false;
        }
      }
    }

    return !["left", "right", "up", "down"].some((d) => this.canMoveDirection(d));
  }

  buildTaskPool() {
    return [
      {
        type: "tile_in_steps",
        target_tile: this.rng.choice([64, 128, 256]),
        max_steps: this.rng.choice([8, 10, 12]),
        reward: this.rng.choice([180, 220, 260]),
        done: false,
        failed: false
      },
      {
        type: "double_merge_total",
        target: this.rng.choice([2, 3, 4]),
        progress: 0,
        reward: this.rng.choice([200, 240, 280]),
        done: false,
        failed: false
      },
      {
        type: "reach_score",
        target_score: this.rng.choice([900, 1200, 1600]),
        reward: this.rng.choice([150, 200, 250]),
        done: false,
        failed: false
      }
    ];
  }

  generateTasks() {
    const pool = this.buildTaskPool();
    this.tasks = this.rng.sample(pool, this.rng.choice([1, 2]));
  }

  taskText(task) {
    if (task.type === "tile_in_steps") return `Reach ${task.target_tile} in ${task.max_steps} steps`;
    if (task.type === "double_merge_total") return `Trigger ${task.target} double-merges (${task.progress}/${task.target})`;
    if (task.type === "reach_score") return `Reach score ${task.target_score}`;
    return "Unknown task";
  }

  taskStatus(task) {
    if (task.done) return "done";
    if (task.failed) return "failed";
    return "running";
  }

  completeTask(task) {
    task.done = true;
    this.tasksCompleted += 1;
    this.score += task.reward;
    this.toast(`Task complete +${task.reward}`);
  }

  evaluateTasks(highestTile, mergedCount) {
    this.tasks.forEach((task) => {
      if (task.done || task.failed) return;
      if (task.type === "tile_in_steps") {
        if (highestTile >= task.target_tile && this.stepsTaken <= task.max_steps) this.completeTask(task);
        else if (this.stepsTaken > task.max_steps) task.failed = true;
      }
      if (task.type === "double_merge_total") {
        if (mergedCount >= 2) task.progress += 1;
        if (task.progress >= task.target) this.completeTask(task);
      }
      if (task.type === "reach_score") {
        if (this.score >= task.target_score) this.completeTask(task);
      }
    });
  }

  snapshotState() {
    return {
      grid: this.grid.map((r) => r.slice()),
      score: this.score,
      comboStreak: this.comboStreak,
      gameOver: this.gameOver,
      maxTile: this.maxTile,
      maxComboStreak: this.maxComboStreak,
      totalMerges: this.totalMerges,
      stepsTaken: this.stepsTaken,
      bestMoveScore: this.bestMoveScore,
      bestMoveTurn: this.bestMoveTurn,
      modeName: this.modeName,
      remainingTime: this.remainingTime,
      tasks: JSON.parse(JSON.stringify(this.tasks)),
      tasksCompleted: this.tasksCompleted,
      hammerUses: this.hammerUses,
      freezeUses: this.freezeUses,
      selectedTool: this.selectedTool,
      frozenCells: { ...this.frozenCells },
      dailySeed: this.dailySeed,
      rngState: this.rng.getState(),
      milestonesReached: Array.from(this.milestonesReached)
    };
  }

  restoreState(s) {
    this.grid = s.grid.map((r) => r.slice());
    this.score = s.score;
    this.comboStreak = s.comboStreak;
    this.gameOver = s.gameOver;
    this.maxTile = s.maxTile;
    this.maxComboStreak = s.maxComboStreak;
    this.totalMerges = s.totalMerges || 0;
    this.stepsTaken = s.stepsTaken;
    this.bestMoveScore = s.bestMoveScore;
    this.bestMoveTurn = s.bestMoveTurn;
    this.modeName = s.modeName;
    this.refs.mode.value = s.modeName;
    this.remainingTime = s.remainingTime;
    this.tasks = JSON.parse(JSON.stringify(s.tasks));
    this.tasksCompleted = s.tasksCompleted;
    this.hammerUses = s.hammerUses;
    this.freezeUses = s.freezeUses;
    this.selectedTool = s.selectedTool;
    this.frozenCells = { ...s.frozenCells };
    this.dailySeed = s.dailySeed;
    this.rng.setState(s.rngState);
    this.milestonesReached = new Set(s.milestonesReached || []);
  }

  applyMoveResults(move, previousState) {
    if (!move.moved) return;

    this.lastState = previousState;
    const previousGrid = previousState.grid.map((r) => r.slice());

    this.grid = move.newGrid.map((r) => r.slice());
    this.stepsTaken += 1;
    this.totalMerges += move.mergedInMove;

    let comboBonus = 0;
    if (move.mergeHappened) {
      this.comboStreak += 1;
      comboBonus = Math.floor(move.moveBaseScore * (this.getComboMultiplier() - 1));
    } else {
      this.comboStreak = 0;
    }

    this.maxComboStreak = Math.max(this.maxComboStreak, this.comboStreak);
    const gainedTotal = move.moveBaseScore + comboBonus;
    if (move.mergedInMove > 0) this.playSound(this.comboStreak >= 2 ? "combo" : "merge");
    else this.playSound("spawn");
    this.score += gainedTotal;

    if (gainedTotal > this.bestMoveScore) {
      this.bestMoveScore = gainedTotal;
      this.bestMoveTurn = this.stepsTaken;
    }

    const highestTile = Math.max(...this.grid.flat());
    this.evaluateTasks(highestTile, move.mergedInMove);

    if (this.modeName === "Steps" && this.stepsTaken >= this.stepsLimit) {
      // Let endGame render the final board after recording the authoritative
      // step-limit reason; renderAll() can otherwise end the round first with
      // the generic no-moves reason when the final board is also terminal.
      this.endGame("Step limit reached");
      return;
    }

    // Show the score feedback before renderAll(). Rendering also persists the
    // active round; if storage fails, its recovery warning must take priority
    // over the transient score toast rather than being immediately overwritten.
    if (gainedTotal > 0) {
      const comboText = comboBonus > 0 ? ` (Combo +${comboBonus})` : "";
      this.toast(`+${gainedTotal}${comboText}`);
    }

    this.tickFrozenCells();
    const spawned = this.spawnNewTile();
    this.renderAll();
    // A terminal board must not start a fresh move animation behind the results dialog.
    if (!this.gameOver) this.animateMoveFeedback(previousGrid, this.grid, spawned);
  }

  move(direction) {
    if (!this.canMutateSession() || this.gameOver || this.isAnimating || this.isPaused) return;
    const previous = this.snapshotState();
    const move = this.buildMove(direction);
    this.applyMoveResults(move, previous);
  }

  activateHammer() {
    if (!this.canMutateSession() || this.gameOver || this.isPaused || this.isAnimating || this.hammerUses <= 0) return;
    this.selectedTool = this.selectedTool === "hammer" ? null : "hammer";
    this.renderTools();
  }

  activateFreeze() {
    if (!this.canMutateSession() || this.gameOver || this.isPaused || this.isAnimating || this.freezeUses <= 0) return;
    this.selectedTool = this.selectedTool === "freeze" ? null : "freeze";
    this.renderTools();
  }

  onCellClick(r, c) {
    if (!this.canMutateSession() || this.gameOver || this.isPaused || this.isAnimating) return;
    if (this.selectedTool === "hammer") this.useHammer(r, c);
    if (this.selectedTool === "freeze") this.useFreeze(r, c);
  }

  useHammer(r, c) {
    if (!this.canMutateSession() || this.gameOver || this.isPaused || this.isAnimating || this.hammerUses <= 0) return;
    if (this.isFrozen(r, c)) {
      this.selectedTool = null;
      this.renderTools();
      this.toast("Frozen tile cannot be broken now");
      return;
    }
    if (this.grid[r][c] === 0) {
      this.selectedTool = null;
      this.renderTools();
      return;
    }
    this.lastState = this.snapshotState();
    const target = this.getCellNode(r, c);
    target.classList.add("tile-break");
    this.playSound("hammer");
    this.isAnimating = true;
    this.grid[r][c] = 0;
    this.hammerUses -= 1;
    this.selectedTool = null;
    this.renderAll();
    const generation = this.animationGeneration;
    window.setTimeout(() => {
      target.classList.remove("tile-break");
      if (generation !== this.animationGeneration) return;
      this.isAnimating = false;
      this.renderTools();
    }, 260);
  }

  useFreeze(r, c) {
    if (!this.canMutateSession() || this.gameOver || this.isPaused || this.isAnimating || this.freezeUses <= 0) return;
    if (this.grid[r][c] === 0) {
      this.selectedTool = null;
      this.renderTools();
      this.toast("Pick a non-empty tile to freeze");
      return;
    }
    if (this.isFrozen(r, c)) {
      this.selectedTool = null;
      this.renderTools();
      return;
    }
    this.lastState = this.snapshotState();
    this.frozenCells[this.keyForPos(r, c)] = 3;
    this.playSound("freeze");
    this.freezeUses -= 1;
    this.selectedTool = null;
    this.renderAll();
    const target = this.getCellNode(r, c);
    target.classList.add("tile-freeze");
    // An older Freeze effect on the same cell must not clear a newer one.
    if (!this.freezeAnimationTokens) this.freezeAnimationTokens = new WeakMap();
    const token = (this.freezeAnimationTokens.get(target) || 0) + 1;
    this.freezeAnimationTokens.set(target, token);
    window.setTimeout(() => {
      if (this.freezeAnimationTokens.get(target) !== token) return;
      target.classList.remove("tile-freeze");
    }, 420);
  }

  undoMove() {
    if (!this.canMutateSession() || !this.lastState || this.isPaused || this.isAnimating || this.gameOver) return;
    const currentRemainingTime = this.remainingTime;
    if (this.modeName === "Timed") this.stopTimer();
    this.restoreState(this.lastState);
    this.lastState = null;
    if (this.modeName === "Timed") {
      // Undo restores the board, not elapsed wall-clock time.
      this.remainingTime = currentRemainingTime;
      this.startTimer();
    }
    this.renderAll();
  }

  togglePause() {
    if (!this.canMutateSession() || this.gameOver || this.isAnimating) return;
    if (!this.isPaused && this.modeName === "Timed") this.syncTimedClock();
    if (this.gameOver) return;
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      this.stopTimer();
      this.timerDeadline = null;
    } else if (this.modeName === "Timed") this.startTimer();
    this.renderTools();
    this.renderModeStatus();
    this.setPauseMaskVisible(this.isPaused);
    this.saveActiveSession();
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.storageSet("remix2048_muted_v1", String(this.isMuted));
    this.renderTools();
    if (!this.isMuted) this.playSound("toggle");
  }

  playSound(kind) {
    if (this.isMuted) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!this.audioContext) this.audioContext = new AudioContextClass();
      const context = this.audioContext;
      if (context.state === "suspended" && typeof context.resume === "function") {
        Promise.resolve(context.resume()).catch(() => {});
      }
      const patterns = {
        toggle: [660], spawn: [420], merge: [520, 680], combo: [520, 660, 820],
        hammer: [300, 180], freeze: [740, 920], achievement: [660, 830, 1040], gameOver: [440, 330, 220]
      };
      // Each visual theme has a matching sound identity: timbre, pitch register,
      // rhythm spacing, envelope and loudness change together, not just pitch.
      const profiles = {
        candy:  { type: "triangle", semitones: 2,  spacing: 0.062, duration: 0.115, volume: 0.055, attack: 0.009 },
        ocean:  { type: "sine",     semitones: -5, spacing: 0.105, duration: 0.190, volume: 0.040, attack: 0.025 },
        forest: { type: "triangle", semitones: -2, spacing: 0.085, duration: 0.155, volume: 0.046, attack: 0.014 },
        sunset: { type: "sine",     semitones: 4,  spacing: 0.092, duration: 0.170, volume: 0.044, attack: 0.018 },
        neon:   { type: "square",   semitones: 7,  spacing: 0.045, duration: 0.095, volume: 0.028, attack: 0.006 }
      };
      const themeName = (this.themes && this.themes[this.themeIndex]) || "candy";
      const profile = profiles[themeName] || profiles.candy;
      const notes = patterns[kind] || [440];
      const pitchScale = Math.pow(2, profile.semitones / 12);
      const now = context.currentTime;
      notes.forEach((baseFrequency, index) => {
        const start = now + index * profile.spacing;
        const end = start + profile.duration;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = profile.type;
        oscillator.frequency.setValueAtTime(baseFrequency * pitchScale, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(profile.volume, start + profile.attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(end + 0.008);
      });
    } catch (error) {
      // Audio is optional; gameplay must continue if the browser blocks it.
    }
  }

  startTimer() {
    if (!this.canMutateSession()) return;
    this.stopTimer();
    if (!Number.isFinite(this.timerDeadline)) {
      this.timerDeadline = Date.now() + Math.max(0, this.remainingTime) * 1000;
    }
    const generation = this.timerGeneration;
    this.timerId = setInterval(() => {
      // A queued callback from a stopped/restarted round must not touch the new timer.
      if (generation !== this.timerGeneration) return;
      if (this.gameOver || this.modeName !== "Timed" || this.isPaused) {
        this.stopTimer();
        return;
      }
      this.syncTimedClock();
      if (!this.gameOver) this.saveActiveSession();
    }, 1000);
  }

  syncTimedClock() {
    if (!this.canMutateSession() || this.modeName !== "Timed" || this.isPaused || this.gameOver ||
        !Number.isFinite(this.timerDeadline)) return;
    this.remainingTime = Math.max(0, Math.ceil((this.timerDeadline - Date.now()) / 1000));
    this.renderModeStatus();
    this.publishSessionPreview();
    if (this.remainingTime === 0) this.endGame("Time is up");
  }

  stopTimer() {
    this.timerGeneration = (this.timerGeneration || 0) + 1;
    if (!this.timerId) return;
    clearInterval(this.timerId);
    this.timerId = null;
  }

  checkMilestones() {
    const highest = Math.max(...this.grid.flat());
    if (highest > this.maxTile) this.maxTile = highest;

    MILESTONES.forEach((m) => {
      if (highest >= m && !this.milestonesReached.has(m)) {
        this.milestonesReached.add(m);
        this.toast(`Milestone reached: ${m}`);
      }
    });
  }

  endGame(reason = "") {
    if (!this.canMutateSession() || this.gameOver) return;
    this.gameOver = true;
    this.playSound("gameOver");
    this.isPaused = false;
    this.setPauseMaskVisible(false);
    this.stopTimer();

    const isNewRecord = this.score > this.bestScore;
    this.bestScore = Math.max(this.bestScore, this.score);
    const completion = this.createRoundCompletionRecord();
    this.pendingRoundCompletion = completion;
    const pendingSaved = this.storageSet(this.getPendingCompletionKey(), JSON.stringify(completion));
    // Never commit progression without first creating the recovery journal.
    const progressSaved = pendingSaved ? this.recordLocalProgress(completion) : false;
    if (!progressSaved) {
      this.toast(pendingSaved
        ? "Round finished, but progress is pending. Keep this browser data; recovery will retry next time."
        : "Round finished, but the completion journal could not be saved. Progress was not committed.");
    }
    this.recordLeaderboardResult();
    this.refreshOnlineLeaderboards(true);
    this.renderAll();

    if (this.refs.gameOverModal && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme === "candy") {
      this.refs.gameOverModal.dataset.outcome = isNewRecord ? "record" : "defeat";
      if (this.refs.gameOverTitle) this.refs.gameOverTitle.textContent = isNewRecord ? "A Sweet New Record!" : "Every Candy Counts!";
      const panel = document.getElementById("candyCompanion");
      if (panel) {
        panel.classList.remove("companion-cheer");
        panel.dataset.mood = "comfort";
        const message = document.getElementById("companionMessage");
        if (message) message.textContent = isNewRecord ? "We did it! What a sparkling record!" : "That was a lovely adventure. Let's try again!";
      }
    } else if (this.refs.gameOverTitle) {
      this.refs.gameOverTitle.textContent = "Nice run!";
    }
    this.refs.finalReason.textContent = reason || "Every move counts. Ready for another round?";
    this.refs.finalScore.textContent = this.score.toLocaleString();
    this.refs.finalTile.textContent = String(this.maxTile);
    this.refs.finalCombo.textContent = "x" + (1 + Math.min(this.maxComboStreak, 7) * 0.2).toFixed(1);
    this.refs.finalSteps.textContent = String(this.stepsTaken);
    this.refs.finalTasks.textContent = this.tasksCompleted + " / " + this.tasks.length;
    if (this.refs.main) this.refs.main.inert = true;
    if (this.refs.gameOverModal.setAttribute) this.refs.gameOverModal.setAttribute("aria-hidden", "false");
    this.refs.gameOverModal.classList.remove("hidden");
    this.refs.playAgainBtn.focus();
    const activeSavesCleared = this.clearActiveSessionSaves();
    if (!activeSavesCleared) {
      this.blockSessionRecovery("The round is finished, but browser storage could not clear both saved-board copies. Do not reload yet; recovery is blocked to prevent reopening the completed round.");
    } else if (pendingSaved && progressSaved) {
      if (!this.removePendingCompletionJournal()) {
        this.blockSessionRecovery("The round is finished and its board copies are cleared, but the completion journal could not be verified as removed. Recovery is temporarily blocked.");
      }
    } else if (pendingSaved && !progressSaved) {
      this.blockSessionRecovery("The finished round is safely cleared, but its progress journal still needs recovery. Reload this page when storage is available.");
    } else if (!pendingSaved) {
      this.sessionRecoveryBlocked = false;
    }
    if (this.sessionOwnershipChannel) this.postSessionMessage({
      type: "round-ended", protocol: 1, ownerId: this.sessionOwnerId, sentAt: Date.now()
    });
  }

  getLocalProgressKey() {
    return "remix2048_progress_v2";
  }

  checksumProgressPayload(payload) {
    const input = JSON.stringify(payload);
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  validateProgressPayload(payload, envelopeVersion = payload && payload.records ? 3 : 2) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
    const stats = payload.stats;
    if (!stats || typeof stats !== "object" || Array.isArray(stats)) return false;
    const statKeys = ["games", "totalMoves", "bestScore", "bestTile", "totalScore", "bestCombo", "totalMerges"];
    if (!statKeys.every((key) => Number.isSafeInteger(stats[key]) && stats[key] >= 0)) return false;
    if (!Array.isArray(payload.history) || payload.history.length > 20) return false;
    const validHistory = payload.history.every((round) => round && typeof round === "object" &&
      !Array.isArray(round) && typeof round.at === "string" && !Number.isNaN(Date.parse(round.at)) &&
      ["Classic", "Timed", "Steps", "Daily"].includes(round.mode) &&
      Number.isInteger(round.size) && round.size >= 3 && round.size <= 6 &&
      ["score", "moves", "highestTile", "bestCombo", "merges", "tasksCompleted"]
        .every((key) => Number.isSafeInteger(round[key]) && round[key] >= 0));
    if (!validHistory) return false;
    if (!Array.isArray(payload.completedRoundIds) || payload.completedRoundIds.length > 500 ||
      new Set(payload.completedRoundIds).size !== payload.completedRoundIds.length ||
      !payload.completedRoundIds.every((id) => typeof id === "string" && id.length > 0 && id.length <= 128)) return false;
    if (!Array.isArray(payload.achievements)) return false;
    const validIds = new Set(this.getAchievementDefinitions().map((item) => item.id));
    if (new Set(payload.achievements).size !== payload.achievements.length ||
      !payload.achievements.every((id) => typeof id === "string" && validIds.has(id))) return false;
    if (![2, 3].includes(envelopeVersion)) return false;
    if (envelopeVersion === 2 && Object.prototype.hasOwnProperty.call(payload, "records")) return false;
    if (envelopeVersion === 3 && !this.validatePersonalRecords(payload.records)) return false;
    return true;
  }

  getPersonalRecordKeys() {
    return ["Classic:4", "Classic:5", "Classic:6", "Timed:4", "Timed:5", "Timed:6", "Steps:4", "Steps:5", "Steps:6"];
  }

  createEmptyPersonalRecords() {
    return {
      byModeSize: Object.fromEntries(this.getPersonalRecordKeys().map((key) => [key, null])),
      dailyByDate: []
    };
  }

  isValidDailySeed(value) {
    if (!Number.isSafeInteger(value)) return false;
    const raw = String(value);
    if (!/^\d{8}$/.test(raw)) return false;
    const year = Number(raw.slice(0, 4));
    const month = Number(raw.slice(4, 6));
    const day = Number(raw.slice(6, 8));
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  validatePersonalRecordEntry(record) {
    return !!record && typeof record === "object" && !Array.isArray(record) &&
      typeof record.at === "string" && !Number.isNaN(Date.parse(record.at)) &&
      ["score", "highestTile", "moves", "bestCombo"]
        .every((key) => Number.isSafeInteger(record[key]) && record[key] >= 0);
  }

  validatePersonalRecords(records) {
    if (!records || typeof records !== "object" || Array.isArray(records) ||
      !records.byModeSize || typeof records.byModeSize !== "object" || Array.isArray(records.byModeSize) ||
      !Array.isArray(records.dailyByDate) || records.dailyByDate.length > 30) return false;
    const keys = this.getPersonalRecordKeys();
    if (Object.keys(records.byModeSize).length !== keys.length ||
      !keys.every((key) => Object.prototype.hasOwnProperty.call(records.byModeSize, key))) return false;
    if (!keys.every((key) => records.byModeSize[key] === null || this.validatePersonalRecordEntry(records.byModeSize[key]))) return false;
    const dates = new Set();
    return records.dailyByDate.every((record) => {
      if (!this.validatePersonalRecordEntry(record) || !this.isValidDailySeed(Number(record.date))) return false;
      const date = String(record.date);
      if (dates.has(date)) return false;
      dates.add(date);
      return true;
    });
  }

  normalizePersonalRecords(records) {
    if (!records) return this.createEmptyPersonalRecords();
    if (!this.validatePersonalRecords(records)) return this.createEmptyPersonalRecords();
    return {
      byModeSize: Object.fromEntries(this.getPersonalRecordKeys().map((key) => [
        key, records.byModeSize[key] ? { ...records.byModeSize[key] } : null
      ])),
      dailyByDate: records.dailyByDate.map((record) => ({ ...record }))
        .sort((a, b) => Number(b.date) - Number(a.date)).slice(0, 30)
    };
  }

  updatePersonalRecords(records, completion) {
    const next = this.normalizePersonalRecords(records);
    const entry = {
      score: completion.score,
      at: completion.at,
      highestTile: completion.highestTile,
      moves: completion.moves,
      bestCombo: completion.bestCombo
    };
    if (completion.mode === "Daily") {
      if (!this.isValidDailySeed(completion.dailySeed)) return next;
      const date = String(completion.dailySeed);
      const index = next.dailyByDate.findIndex((record) => String(record.date) === date);
      const current = index >= 0 ? next.dailyByDate[index] : null;
      if (!current || entry.score > current.score) {
        const dailyEntry = { date: Number(completion.dailySeed), ...entry };
        if (index >= 0) next.dailyByDate[index] = dailyEntry;
        else next.dailyByDate.push(dailyEntry);
      }
      next.dailyByDate.sort((a, b) => Number(b.date) - Number(a.date));
      next.dailyByDate = next.dailyByDate.slice(0, 30);
      return next;
    }
    if (!["Classic", "Timed", "Steps"].includes(completion.mode) || ![4, 5, 6].includes(completion.size)) return next;
    const key = `${completion.mode}:${completion.size}`;
    const current = next.byModeSize[key];
    if (!current || entry.score > current.score) next.byModeSize[key] = entry;
    return next;
  }

  getLocalPersonalRecords() {
    const unified = this.readUnifiedProgress();
    if (unified) return this.normalizePersonalRecords(unified.records);
    const legacy = this.buildLegacyProgressPayload();
    return legacy ? this.normalizePersonalRecords(legacy.records) : this.createEmptyPersonalRecords();
  }

  getCurrentPersonalRecord() {
    const records = this.getLocalPersonalRecords();
    if (this.modeName === "Daily") {
      const seed = this.dailySeed || this.makeDailySeed();
      return records.dailyByDate.find((record) => Number(record.date) === seed) || null;
    }
    if (!["Classic", "Timed", "Steps"].includes(this.modeName) || ![4, 5, 6].includes(this.size)) return null;
    return records.byModeSize[`${this.modeName}:${this.size}`] || null;
  }

  getCurrentPersonalRecordLabel() {
    if (this.modeName === "Daily") return `Daily · ${this.dailySeed || this.makeDailySeed()}`;
    return `${this.modeName} · ${this.size}×${this.size}`;
  }

  getLocalProgressBackupKey() {
    return "remix2048_progress_v2_backup";
  }

  parseUnifiedProgress(raw) {
    if (typeof raw !== "string" || !raw) return null;
    try {
      const envelope = JSON.parse(raw);
      if (!envelope || ![2, 3].includes(envelope.version) || !Number.isSafeInteger(envelope.revision) ||
        envelope.revision < 1 || typeof envelope.checksum !== "string" ||
        !this.validateProgressPayload(envelope.data, envelope.version) ||
        this.checksumProgressPayload(envelope.data) !== envelope.checksum) return null;
      return envelope;
    } catch {
      return null;
    }
  }

  readUnifiedProgressEnvelope() {
    const primaryRaw = this.storageGet(this.getLocalProgressKey());
    if (this.lastStorageReadSucceeded === false) return { envelope: null, source: "unavailable" };
    const backupRaw = this.storageGet(this.getLocalProgressBackupKey());
    if (this.lastStorageReadSucceeded === false) return { envelope: null, source: "unavailable" };

    const snapshot = { primaryRaw, backupRaw };
    const primary = this.parseUnifiedProgress(primaryRaw);
    const backup = this.parseUnifiedProgress(backupRaw);
    if (!primary) {
      if (backup) return { envelope: backup, source: "backup", ...snapshot };
      return primaryRaw !== null || backupRaw !== null
        ? { envelope: null, source: "invalid", ...snapshot }
        : { envelope: null, source: "empty", ...snapshot };
    }
    if (!backup) {
      return { envelope: primary, source: "primary", ...snapshot };
    }
    if (backup.revision > primary.revision) return { envelope: backup, source: "backup", ...snapshot };
    return { envelope: primary, source: "primary", ...snapshot };
  }

  readUnifiedProgress() {
    const selected = this.readUnifiedProgressEnvelope();
    return selected && selected.envelope ? selected.envelope.data : null;
  }

  buildLegacyProgressPayload() {
    const legacyBestRaw = this.storageGet("remix2048_best");
    if (this.lastStorageReadSucceeded === false) return null;
    const statsRaw = this.storageGet("remix2048_stats_v1");
    if (this.lastStorageReadSucceeded === false) return null;
    const historyRaw = this.storageGet("remix2048_history_v1");
    if (this.lastStorageReadSucceeded === false) return null;
    const achievementsRaw = this.storageGet("remix2048_achievements_v1");
    if (this.lastStorageReadSucceeded === false) return null;

    const legacyBest = this.readNonNegativeInteger(legacyBestRaw, 0);
    let stats = {};
    let history = [];
    let achievements = [];
    try {
      const parsed = JSON.parse(statsRaw || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stats = parsed;
    } catch {}
    try {
      const parsed = JSON.parse(historyRaw || "[]");
      if (Array.isArray(parsed)) history = parsed;
    } catch {}
    try {
      const parsed = JSON.parse(achievementsRaw || "[]");
      if (Array.isArray(parsed)) achievements = parsed;
    } catch {}

    const normalizedStats = {
      games: this.readNonNegativeInteger(stats.games),
      totalMoves: this.readNonNegativeInteger(stats.totalMoves),
      bestScore: Math.max(this.readNonNegativeInteger(stats.bestScore), legacyBest),
      bestTile: this.readNonNegativeInteger(stats.bestTile),
      totalScore: this.readNonNegativeInteger(stats.totalScore),
      bestCombo: this.readNonNegativeInteger(stats.bestCombo),
      totalMerges: this.readNonNegativeInteger(stats.totalMerges)
    };
    const normalizedHistory = history.filter((round) => {
      if (!round || typeof round !== "object" || Array.isArray(round)) return false;
      if (typeof round.at !== "string" || Number.isNaN(Date.parse(round.at))) return false;
      if (!["Classic", "Timed", "Steps", "Daily"].includes(round.mode)) return false;
      const size = this.readNonNegativeInteger(round.size, -1);
      return size >= 3 && size <= 6;
    }).slice(0, 20).map((round) => ({
      at: round.at,
      score: this.readNonNegativeInteger(round.score),
      mode: round.mode,
      size: this.readNonNegativeInteger(round.size),
      moves: this.readNonNegativeInteger(round.moves),
      highestTile: this.readNonNegativeInteger(round.highestTile),
      bestCombo: this.readNonNegativeInteger(round.bestCombo),
      merges: this.readNonNegativeInteger(round.merges),
      tasksCompleted: this.readNonNegativeInteger(round.tasksCompleted)
    }));
    const validIds = new Set(this.getAchievementDefinitions().map((item) => item.id));
    const normalizedAchievements = Array.from(new Set(achievements.filter(
      (id) => typeof id === "string" && validIds.has(id)
    )));
    return { stats: normalizedStats, history: normalizedHistory, achievements: normalizedAchievements, completedRoundIds: [], records: this.createEmptyPersonalRecords() };
  }

  commitUnifiedProgress(payload, expectedRevision = null) {
    this.lastProgressCommitConflict = false;
    const envelopeVersion = payload && Object.prototype.hasOwnProperty.call(payload, "records") ? 3 : 2;
    if (!this.canMutateSession() || !this.validateProgressPayload(payload, envelopeVersion)) return false;
    const selected = this.readUnifiedProgressEnvelope();
    if (selected && ["unavailable", "invalid"].includes(selected.source)) return false;
    const previous = selected && selected.envelope ? selected.envelope : null;
    const currentRevision = previous ? previous.revision : 0;
    if (expectedRevision !== null && expectedRevision !== currentRevision) {
      this.lastProgressCommitConflict = true;
      return false;
    }
    if (previous && previous.revision >= Number.MAX_SAFE_INTEGER) {
      // Do not wrap a monotonic revision counter and make new data appear older.
      return false;
    }

    const primaryKey = this.getLocalProgressKey();
    const backupKey = this.getLocalProgressBackupKey();
    const expectedPrimaryRaw = selected.primaryRaw;
    const expectedBackupRaw = selected.backupRaw;
    const readCanonicalPair = () => {
      const primaryRaw = this.storageGet(primaryKey);
      if (this.lastStorageReadSucceeded === false) return null;
      const backupRaw = this.storageGet(backupKey);
      if (this.lastStorageReadSucceeded === false) return null;
      return { primaryRaw, backupRaw };
    };
    const initialPair = readCanonicalPair();
    if (!initialPair) return false;
    if (initialPair.primaryRaw !== expectedPrimaryRaw || initialPair.backupRaw !== expectedBackupRaw) {
      this.lastProgressCommitConflict = true;
      return false;
    }

    const revision = currentRevision + 1;
    let expectedBackupAfterPreparation = expectedBackupRaw;
    if (previous && selected.source === "primary") {
      // Preserve the exact primary snapshot observed by this transaction.
      const previousRaw = expectedPrimaryRaw;
      const verifiedPrevious = this.parseUnifiedProgress(previousRaw);
      if (!verifiedPrevious || verifiedPrevious.revision !== previous.revision) return false;
      if (!this.storageSet(backupKey, previousRaw)) return false;
      const verifiedBackup = this.storageGet(backupKey);
      if (this.lastStorageReadSucceeded === false || verifiedBackup !== previousRaw) return false;
      expectedBackupAfterPreparation = previousRaw;
    }

    // Recheck both slots after backup preparation. This catches an external
    // writer that changed the primary while this commit was preserving its base.
    const beforeCommit = readCanonicalPair();
    if (!beforeCommit) return false;
    if (beforeCommit.primaryRaw !== expectedPrimaryRaw ||
      beforeCommit.backupRaw !== expectedBackupAfterPreparation) {
      this.lastProgressCommitConflict = true;
      return false;
    }

    const envelope = {
      version: envelopeVersion,
      revision,
      checksum: this.checksumProgressPayload(payload),
      data: payload
    };
    const serializedEnvelope = JSON.stringify(envelope);
    if (!this.storageSet(primaryKey, serializedEnvelope)) return false;
    const committedPrimary = this.storageGet(primaryKey);
    if (this.lastStorageReadSucceeded === false || committedPrimary !== serializedEnvelope ||
      !this.parseUnifiedProgress(committedPrimary)) {
      this.lastProgressCommitConflict = true;
      return false;
    }

    if (!previous) {
      // Seed the first backup only if no other writer has created one meanwhile.
      const currentBackup = this.storageGet(backupKey);
      if (this.lastStorageReadSucceeded === false) return true;
      if (currentBackup === expectedBackupRaw) {
        if (this.storageSet(backupKey, serializedEnvelope)) {
          const backupReadback = this.storageGet(backupKey);
          if (this.lastStorageReadSucceeded === false || backupReadback !== serializedEnvelope) {
            // The verified primary remains authoritative.
          }
        }
      }
    }
    this.storageSet("remix2048_stats_v1", JSON.stringify(payload.stats));
    this.storageSet("remix2048_history_v1", JSON.stringify(payload.history));
    this.storageSet("remix2048_achievements_v1", JSON.stringify(payload.achievements));
    this.storageSet("remix2048_best", String(payload.stats.bestScore));
    return true;
  }

  getLocalStats() {
    const selected = this.readUnifiedProgressEnvelope();
    if (selected && selected.envelope) return selected.envelope.data.stats;
    const legacy = selected && selected.source !== "unavailable"
      ? this.buildLegacyProgressPayload()
      : null;
    return legacy ? legacy.stats : {
      games: 0, totalMoves: 0, bestScore: 0, bestTile: 0, totalScore: 0, bestCombo: 0, totalMerges: 0
    };
  }

  getLocalHistory() {
    const selected = this.readUnifiedProgressEnvelope();
    if (selected && selected.envelope) return selected.envelope.data.history;
    const legacy = selected && selected.source !== "unavailable"
      ? this.buildLegacyProgressPayload()
      : null;
    return legacy ? legacy.history : [];
  }

  getUnlockedAchievements() {
    const selected = this.readUnifiedProgressEnvelope();
    if (selected && selected.envelope) return selected.envelope.data.achievements;
    const legacy = selected && selected.source !== "unavailable"
      ? this.buildLegacyProgressPayload()
      : null;
    return legacy ? legacy.achievements : [];
  }

  getAchievementDefinitions() {
    return [
      { id: "first-round", icon: "🌱", title: "First Steps", detail: "Finish your first round.", unlocked: (s, h) => s.games >= 1 },
      { id: "tile-512", icon: "🧩", title: "Getting Bigger", detail: "Create a 512 tile.", unlocked: (s, h) => s.bestTile >= 512 },
      { id: "tile-1024", icon: "✨", title: "Four Digits", detail: "Create a 1024 tile.", unlocked: (s, h) => s.bestTile >= 1024 },
      { id: "tile-2048", icon: "🏆", title: "The Classic", detail: "Reach the 2048 tile.", unlocked: (s, h) => s.bestTile >= 2048 },
      { id: "combo-3", icon: "🔥", title: "On a Roll", detail: "Reach a 3-merge streak in one round.", unlocked: (s, h) => s.bestCombo >= 3 },
      { id: "merges-50", icon: "🔗", title: "Merge Enthusiast", detail: "Complete 50 merges across all rounds.", unlocked: (s, h) => s.totalMerges >= 50 },
      { id: "daily-finish", icon: "📅", title: "Daily Visitor", detail: "Finish a Daily challenge.", unlocked: (s, h) => h.some((row) => row.mode === "Daily") }
    ];
  }

  getPendingCompletionKey() {
    return "remix2048_pending_completion_v1";
  }

  createRoundCompletionRecord() {
    const id = this.createSessionOwnerId();
    const boardTiles = Array.isArray(this.grid) ? this.grid.flat() : [];
    const roundTile = Math.max(this.readNonNegativeInteger(this.maxTile), ...boardTiles.map((tile) => this.readNonNegativeInteger(tile)));
    return {
      id,
      at: new Date().toISOString(),
      score: this.readNonNegativeInteger(this.score),
      mode: ["Classic", "Timed", "Steps", "Daily"].includes(this.modeName) ? this.modeName : "Classic",
      size: Math.min(6, Math.max(3, this.readNonNegativeInteger(this.size, 4))),
      moves: this.readNonNegativeInteger(this.stepsTaken),
      highestTile: roundTile,
      bestCombo: this.readNonNegativeInteger(this.maxComboStreak),
      merges: this.readNonNegativeInteger(this.totalMerges),
      tasksCompleted: this.readNonNegativeInteger(this.tasksCompleted),
      dailySeed: this.modeName === "Daily" && this.isValidDailySeed(this.dailySeed) ? this.dailySeed : null
    };
  }

  validatePendingCompletion(record) {
    return !!record && typeof record === "object" && !Array.isArray(record) &&
      typeof record.id === "string" && record.id.length > 0 && record.id.length <= 128 &&
      typeof record.at === "string" && !Number.isNaN(Date.parse(record.at)) &&
      ["Classic", "Timed", "Steps", "Daily"].includes(record.mode) &&
      Number.isInteger(record.size) && record.size >= 3 && record.size <= 6 &&
      ["score", "moves", "highestTile", "bestCombo", "merges", "tasksCompleted"]
        .every((key) => Number.isSafeInteger(record[key]) && record[key] >= 0) &&
      (record.dailySeed === undefined || record.dailySeed === null || this.isValidDailySeed(record.dailySeed));
  }

  recoverPendingRoundCompletion() {
    if (!this.canMutateSession()) return false;
    this.sessionRecoveryBlocked = false;
    const raw = this.storageGet(this.getPendingCompletionKey());
    if (this.lastStorageReadSucceeded === false) {
      return this.blockSessionRecovery("A pending round could not be checked because browser storage is unavailable. The saved board is locked to prevent stale recovery.");
    }
    if (!raw) return true;

    let record;
    try {
      record = JSON.parse(raw);
    } catch {
      if (!this.clearActiveSessionSaves() || !this.removePendingCompletionJournal()) {
        return this.blockSessionRecovery("An invalid completion journal was found and the old board could not be safely invalidated. Recovery remains blocked.");
      }
      this.toast("An invalid pending progress record was discarded after clearing old round saves.");
      return true;
    }
    if (!this.validatePendingCompletion(record)) {
      if (!this.clearActiveSessionSaves() || !this.removePendingCompletionJournal()) {
        return this.blockSessionRecovery("An invalid completion journal was found and the old board could not be safely invalidated. Recovery remains blocked.");
      }
      this.toast("An invalid pending progress record was discarded after clearing old round saves.");
      return true;
    }

    // The journal stays authoritative until progression is committed and both
    // active-session slots have been removed and verified.
    if (!this.recordLocalProgress(record)) {
      return this.blockSessionRecovery("A previous round is still awaiting progress recovery. Storage could not verify the commit, so the old board will not be restored.");
    }
    if (!this.clearActiveSessionSaves()) {
      return this.blockSessionRecovery("The round result is recorded, but an old active-session save could not be cleared. Recovery is blocked to prevent reopening the finished round.");
    }
    if (!this.removePendingCompletionJournal()) {
      return this.blockSessionRecovery("The old board was cleared, but the completion journal could not be verified as removed. Recovery is temporarily blocked.");
    }
    this.toast("A previously pending round has been recovered.");
    return true;
  }

  recordLocalProgress(completion = this.pendingRoundCompletion) {
    if (!this.canMutateSession() || !this.validatePendingCompletion(completion)) return false;
    const selected = this.readUnifiedProgressEnvelope();
    if (selected && selected.source === "unavailable") {
      this.toast("Progress storage could not be read. The pending round was kept for recovery.");
      return false;
    }
    if (selected && selected.source === "invalid") {
      this.toast("Both canonical progress copies are invalid. Legacy data is available only for manual recovery; the pending round was kept unchanged.");
      return false;
    }
    const legacy = !selected || selected.source === "empty" ? this.buildLegacyProgressPayload() : null;
    if ((!selected || selected.source === "empty") && !legacy) {
      this.toast("Legacy progress could not be read. The pending round was kept for recovery.");
      return false;
    }
    const current = selected && selected.envelope ? selected.envelope.data : legacy;
    // The legacy best-score key remains a compatibility record. During a v2/v3
    // canonical session it should never be overwritten by a stale lower mirror.
    let preservedLegacyBest = 0;
    if (selected) {
      const legacyBestRaw = this.storageGet("remix2048_best");
      if (this.lastStorageReadSucceeded === false) {
        this.toast("The legacy best score could not be verified. The pending round was kept for recovery.");
        return false;
      }
      preservedLegacyBest = this.readNonNegativeInteger(legacyBestRaw, 0);
    }
    if (current.completedRoundIds.includes(completion.id)) {
      // The caller owns journal cleanup and must wait until active-session
      // primary and backup snapshots have both been invalidated.
      return true;
    }
    const stats = {
      ...current.stats,
      bestScore: Math.max(current.stats.bestScore, preservedLegacyBest)
    };
    const roundScore = completion.score;
    const roundMoves = completion.moves;
    const roundMerges = completion.merges;
    const roundCombo = completion.bestCombo;
    const roundTile = completion.highestTile;
    const roundTasks = completion.tasksCompleted;

    stats.games += 1;
    stats.totalMoves += roundMoves;
    stats.totalScore += roundScore;
    stats.bestScore = Math.max(stats.bestScore, roundScore);
    stats.bestTile = Math.max(stats.bestTile, roundTile);
    stats.bestCombo = Math.max(stats.bestCombo, roundCombo);
    stats.totalMerges += roundMerges;

    const history = [{
      at: completion.at,
      score: roundScore,
      mode: completion.mode,
      size: completion.size,
      moves: roundMoves,
      highestTile: roundTile,
      bestCombo: roundCombo,
      merges: roundMerges,
      tasksCompleted: roundTasks
    }, ...current.history].slice(0, 20);

    const unlocked = new Set(current.achievements);
    const newlyUnlocked = [];
    this.getAchievementDefinitions().forEach((item) => {
      if (!unlocked.has(item.id) && item.unlocked(stats, history)) {
        unlocked.add(item.id);
        newlyUnlocked.push(item);
      }
    });

    const completedRoundIds = [...current.completedRoundIds, completion.id].slice(-500);
    const previousRecords = this.normalizePersonalRecords(current.records);
    const records = this.updatePersonalRecords(previousRecords, completion);
    let newRecordLabel = null;
    if (completion.mode === "Daily" && this.isValidDailySeed(completion.dailySeed)) {
      const previous = previousRecords.dailyByDate.find((record) => Number(record.date) === completion.dailySeed);
      if (!previous || completion.score > previous.score) newRecordLabel = `Daily · ${completion.dailySeed}`;
    } else if (["Classic", "Timed", "Steps"].includes(completion.mode) && [4, 5, 6].includes(completion.size)) {
      const key = `${completion.mode}:${completion.size}`;
      const previous = previousRecords.byModeSize[key];
      if (!previous || completion.score > previous.score) newRecordLabel = `${completion.mode} · ${completion.size}×${completion.size}`;
    }
    const payload = { stats, history, achievements: Array.from(unlocked), completedRoundIds, records };
    const expectedRevision = selected && selected.envelope ? selected.envelope.revision : 0;
    if (!this.commitUnifiedProgress(payload, expectedRevision)) {
      this.toast(this.lastProgressCommitConflict
        ? "Progress changed in another tab before this result could be saved. The pending round was kept for recovery; reload after reviewing the latest save."
        : "Progress could not be saved. Check browser storage space.");
      return false;
    }
    // Keep the pending journal until the caller has verified active-session cleanup.
    this.pendingRoundCompletion = null;
    if (newRecordLabel) this.toast("New personal best: " + newRecordLabel);
    newlyUnlocked.forEach((item) => this.toast("Achievement unlocked: " + item.title));
    if (newlyUnlocked.length) this.playSound("achievement");
    return true;
  }

  renderPersonalRecords() {
    if (!this.refs.personalRecords) return;
    const records = this.getLocalPersonalRecords();
    this.refs.personalRecords.innerHTML = "";
    const append = (label, record) => {
      const item = document.createElement("div");
      item.className = "personal-record-row";
      const name = document.createElement("span");
      name.textContent = label;
      const value = document.createElement("strong");
      value.textContent = record ? Number(record.score).toLocaleString() : "—";
      const detail = document.createElement("small");
      detail.textContent = record ? `Tile ${record.highestTile} · ${record.moves} moves` : "No record yet";
      item.append(name, value, detail);
      this.refs.personalRecords.appendChild(item);
    };
    ["Classic", "Timed", "Steps"].forEach((mode) => {
      [4, 5, 6].forEach((size) => append(`${mode} · ${size}×${size}`, records.byModeSize[`${mode}:${size}`]));
    });
    const today = this.dailySeed || this.makeDailySeed();
    const daily = records.dailyByDate.find((record) => Number(record.date) === today) || null;
    append(`Daily · ${today}`, daily);
    const note = document.createElement("p");
    note.className = "personal-record-note";
    note.textContent = "Mode and board-size records start from this feature's introduction. Earlier rounds are not backfilled.";
    this.refs.personalRecords.appendChild(note);
  }

  renderProgressSaveNotice() {
    const notice = this.refs.progressSaveNotice;
    if (!notice) return;
    const selected = this.readUnifiedProgressEnvelope();
    let state = "verified";
    let message = "Verified local save: your progress is loaded from the canonical save.";
    if (selected.source === "backup") {
      state = "backup";
      message = "Verified recovery copy active: the primary save was unavailable or invalid, so progress is loaded from the validated backup copy.";
    } else if (selected.source === "invalid") {
      state = "recovery";
      const legacy = this.buildLegacyProgressPayload();
      const hasLegacyReference = Boolean(legacy && (
        legacy.stats.games || legacy.stats.totalMoves || legacy.stats.bestScore ||
        legacy.stats.bestTile || legacy.history.length || legacy.achievements.length
      ));
      message = hasLegacyReference
        ? "Recovery reference only: the canonical save copies are damaged. The progress shown below comes from older compatibility data and may be incomplete or out of date. It is read-only. Open Local save protection below to import a validated backup and restore a trusted save."
        : "Save recovery needed: the canonical save copies are damaged and no older progress reference was found. Current progress cannot be verified. Open Local save protection below to import a validated backup.";
    } else if (selected.source === "unavailable") {
      state = "unavailable";
      message = "Storage unavailable: the browser could not read the local save safely. Progress cannot be verified or updated until storage access is restored.";
    } else if (selected.source === "empty") {
      const legacy = this.buildLegacyProgressPayload();
      const hasLegacyReference = Boolean(legacy && (
        legacy.stats.games || legacy.stats.totalMoves || legacy.stats.bestScore ||
        legacy.stats.bestTile || legacy.history.length || legacy.achievements.length
      ));
      if (hasLegacyReference) {
        state = "legacy";
        message = "Older local progress detected: this profile has not yet been migrated to the canonical save format. It will be migrated after the next successfully saved completed round.";
      } else {
        notice.hidden = true;
        notice.textContent = "";
        notice.className = "progress-save-notice hidden";
        return;
      }
    }
    notice.hidden = false;
    notice.className = "progress-save-notice progress-save-notice-" + state;
    notice.textContent = message;
  }

  renderLocalProgress() {
    if (!this.refs.localStats || !this.refs.achievementList || !this.refs.gameHistory) return;
    this.renderProgressSaveNotice();
    const stats = this.getLocalStats();
    const average = stats.games ? Math.round(stats.totalScore / stats.games) : 0;
    const values = [["Rounds", stats.games], ["Moves", stats.totalMoves], ["All-time best (all modes)", stats.bestScore], ["Best tile", stats.bestTile], ["Average score", average], ["Total merges", stats.totalMerges]];
    this.refs.localStats.innerHTML = "";
    values.forEach(([label, value]) => { const item = document.createElement("div"); item.className = "progress-stat"; const name = document.createElement("span"); name.textContent = label; const number = document.createElement("strong"); number.textContent = Number(value).toLocaleString(); item.append(name, number); this.refs.localStats.appendChild(item); });
    this.renderPersonalRecords();
    const unlocked = new Set(this.getUnlockedAchievements());
    this.refs.achievementList.innerHTML = "";
    this.getAchievementDefinitions().forEach((achievement) => {
      const active = unlocked.has(achievement.id); const item = document.createElement("li"); item.className = active ? "achievement unlocked" : "achievement locked";
      const icon = document.createElement("span"); icon.className = "achievement-icon"; icon.textContent = achievement.icon;
      const copy = document.createElement("span"); copy.className = "achievement-copy"; const title = document.createElement("strong"); title.textContent = achievement.title; const detail = document.createElement("small"); detail.textContent = achievement.detail; copy.append(title, detail);
      const state = document.createElement("span"); state.className = "achievement-state"; state.textContent = active ? "Unlocked" : "Locked"; item.append(icon, copy, state); this.refs.achievementList.appendChild(item);
    });
    this.refs.gameHistory.innerHTML = "";
    const history = this.getLocalHistory();
    if (!history.length) { const empty = document.createElement("li"); empty.className = "history-empty"; empty.textContent = "Your completed rounds will appear here."; this.refs.gameHistory.appendChild(empty); return; }
    history.slice(0, 8).forEach((round) => {
      const item = document.createElement("li"); item.className = "history-row"; const date = document.createElement("time"); const parsed = new Date(round.at); date.textContent = Number.isNaN(parsed.getTime()) ? "Previous round" : parsed.toLocaleDateString();
      const summary = document.createElement("span"); summary.textContent = round.mode + " · " + round.size + "×" + round.size + " · " + round.moves + " moves";
      const score = document.createElement("strong"); score.textContent = Number(round.score || 0).toLocaleString(); item.append(date, summary, score); this.refs.gameHistory.appendChild(item);
    });
  }
  getDailyBoardKey() {
    const seed = this.dailySeed || this.makeDailySeed();
    return `remix2048_daily_${seed}`;
  }

  getAllTimeBoardKey() {
    return "remix2048_all_time_board";
  }

  readBoard(key) {
    try {
      const raw = this.storageGet(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  writeBoard(key, list) {
    this.storageSet(key, JSON.stringify(list.slice(0, 5)));
  }

  recordLeaderboardResult() {
    const nowIso = new Date().toISOString();
    const entry = {
      name: this.playerName,
      score: this.score,
      mode: this.modeName,
      size: this.size,
      steps: this.stepsTaken,
      dailySeed: this.dailySeed,
      at: nowIso,
      clientId: this.clientId
    };

    const allTime = this.readBoard(this.getAllTimeBoardKey());
    allTime.push(entry);
    allTime.sort((a, b) => b.score - a.score || a.steps - b.steps);
    this.writeBoard(this.getAllTimeBoardKey(), allTime);

    const dailyKey = this.getDailyBoardKey();
    const daily = this.readBoard(dailyKey);
    daily.push(entry);
    daily.sort((a, b) => b.score - a.score || a.steps - b.steps);
    this.writeBoard(dailyKey, daily);

    this.submitOnlineScore(entry);
  }

  mergeBoards(localRows, onlineRows) {
    const normalized = [];
    const pushRow = (row, source) => {
      const safe = {
        name: row.name || "Player",
        score: Number(row.score || 0),
        mode: row.mode || "Classic",
        size: Number(row.size || 4),
        steps: Number(row.steps || 0),
        source
      };
      normalized.push(safe);
    };

    localRows.forEach((row) => pushRow(row, "local"));
    onlineRows.forEach((row) => pushRow(row, "cloud"));

    normalized.sort((a, b) => b.score - a.score || a.steps - b.steps);
    return normalized.slice(0, 5);
  }

  async fetchCloudBoard(scope, seed = null) {
    if (!this.apiBase) return [];
    const params = new URLSearchParams({ scope });
    if (seed) params.set("seed", String(seed));
    const response = await fetch(`${this.apiBase}/leaderboard?${params.toString()}`);
    if (!response.ok) throw new Error("cloud board fetch failed");
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.entries)) return [];
    return payload.entries;
  }

  async submitOnlineScore(entry) {
    if (!this.apiBase) return;
    try {
      const response = await fetch(`${this.apiBase}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry)
      });
      if (!response.ok) throw new Error("submit failed");
      this.cloudReachable = true;
      this.setCloudStatus("online", true);
    } catch {
      this.cloudReachable = false;
      this.setCloudStatus("offline fallback", false);
    }
  }

  async refreshOnlineLeaderboards(force = false) {
    if (!this.apiBase) {
      this.onlineDailyBoard = [];
      this.onlineAllTimeBoard = [];
      this.cloudReachable = false;
      this.setCloudStatus("local only", false);
      this.renderLeaderboard();
      return;
    }
    const now = Date.now();
    if (!force && now - this.lastCloudFetchAt < 12000) return;
    this.lastCloudFetchAt = now;

    try {
      const seed = this.dailySeed || this.makeDailySeed();
      const [daily, all] = await Promise.all([
        this.fetchCloudBoard("daily", seed),
        this.fetchCloudBoard("all")
      ]);
      this.onlineDailyBoard = daily;
      this.onlineAllTimeBoard = all;
      this.cloudReachable = true;
      this.setCloudStatus("online", true);
      this.renderLeaderboard();
    } catch {
      this.cloudReachable = false;
      this.onlineDailyBoard = [];
      this.onlineAllTimeBoard = [];
      this.setCloudStatus("offline fallback", false);
      this.renderLeaderboard();
    }
  }

  renderLeaderboard() {
    const dailyLocal = this.readBoard(this.getDailyBoardKey());
    const allLocal = this.readBoard(this.getAllTimeBoardKey());
    const daily = this.mergeBoards(dailyLocal, this.onlineDailyBoard);
    const allTime = this.mergeBoards(allLocal, this.onlineAllTimeBoard);

    const fill = (target, rows) => {
      target.innerHTML = "";
      if (!rows.length) {
        const li = document.createElement("li");
        li.textContent = "No record yet";
        target.appendChild(li);
        return;
      }

      rows.slice(0, 5).forEach((row) => {
        const li = document.createElement("li");
        li.textContent = `${row.score} pts | ${row.name} | ${row.mode} ${row.size}x${row.size} | ${row.steps} steps | ${row.source}`;
        target.appendChild(li);
      });
    };

    fill(this.refs.dailyBoard, daily);
    fill(this.refs.allTimeBoard, allTime);
  }

  renderBoard() {
    for (let r = 0; r < this.size; r += 1) {
      for (let c = 0; c < this.size; c += 1) {
        const val = this.grid[r][c];
        const node = this.getCellNode(r, c);
        node.textContent = val === 0 ? "" : String(val);
        node.dataset.value = String(val);
        const frozen = this.isFrozen(r, c);
        node.setAttribute("aria-label", this.getCellAccessibleLabel(val, r, c, frozen));
        node.classList.toggle("frozen", frozen);
      }
    }
  }

  renderTasks() {
    this.refs.tasks.innerHTML = "";
    if (!this.tasks.length) {
      const li = document.createElement("li");
      li.className = "task-running";
      li.textContent = "No active tasks";
      this.refs.tasks.appendChild(li);
      return;
    }

    this.tasks.forEach((task, idx) => {
      const status = this.taskStatus(task);
      const li = document.createElement("li");
      li.className = `task-${status}`;
      li.textContent = `${idx + 1}. ${this.taskText(task)} [${status.toUpperCase()}]`;
      this.refs.tasks.appendChild(li);
    });
  }

  setPauseMaskVisible(visible) {
    const mask = this.refs.pauseMask;
    if (!mask || !mask.classList) return;
    if (visible) {
      if (typeof mask.classList.remove === "function") mask.classList.remove("hidden");
      else if (typeof mask.classList.toggle === "function") mask.classList.toggle("hidden", false);
    } else if (typeof mask.classList.add === "function") {
      mask.classList.add("hidden");
    } else if (typeof mask.classList.toggle === "function") {
      mask.classList.toggle("hidden", true);
    }
    if (typeof mask.setAttribute === "function") {
      mask.setAttribute("aria-hidden", String(!visible));
    }
  }

  renderTools() {
    this.refs.hammerBtn.textContent = `Hammer (${this.hammerUses})`;
    this.refs.freezeBtn.textContent = `Freeze (${this.freezeUses})`;
    this.refs.pauseBtn.textContent = this.isPaused ? "Resume" : "Pause";
    this.refs.pauseBtn.setAttribute("aria-pressed", String(this.isPaused));
    this.refs.hammerBtn.setAttribute("aria-pressed", String(this.selectedTool === "hammer"));
    this.refs.freezeBtn.setAttribute("aria-pressed", String(this.selectedTool === "freeze"));
    this.refs.muteBtn.textContent = this.isMuted ? "Sound Off" : "Sound On";
    this.refs.muteBtn.setAttribute("aria-label", this.isMuted ? "Enable sound" : "Mute sound");

    this.refs.hammerBtn.classList.toggle("active-tool", this.selectedTool === "hammer");
    this.refs.freezeBtn.classList.toggle("active-tool", this.selectedTool === "freeze");

    const canPlay = !this.gameOver && !this.isPaused && !this.isAnimating;
    this.refs.hammerBtn.disabled = !(canPlay && this.hammerUses > 0);
    this.refs.freezeBtn.disabled = !(canPlay && this.freezeUses > 0);
    this.refs.undoBtn.disabled = !(canPlay && this.lastState);
    this.refs.pauseBtn.disabled = this.gameOver || this.isAnimating;

    this.refs.toolStatus.textContent =
      `Active: ${this.selectedTool || "None"} | Frozen: ${Object.keys(this.frozenCells).length} | Pause: ${this.isPaused ? "Yes" : "No"} | Mute: ${this.isMuted ? "On" : "Off"}`;
  }

  renderModeStatus() {
    if (this.modeName === "Timed") {
      this.refs.modeStatus.textContent = `Mode: Timed | Time Left: ${this.remainingTime}s`;
      return;
    }
    if (this.modeName === "Steps") {
      this.refs.modeStatus.textContent = `Mode: Steps | Remaining Moves: ${Math.max(0, this.stepsLimit - this.stepsTaken)}`;
      return;
    }
    if (this.modeName === "Daily") {
      this.refs.modeStatus.textContent = `Mode: Daily | Seed: ${this.dailySeed} | Fixed Grid: 4x4`;
      return;
    }
    this.refs.modeStatus.textContent = "Mode: Classic";
  }

  renderStats() {
    this.renderCandyWorld();
    this.refs.score.textContent = String(this.score);
    this.refs.combo.textContent = `x${this.getComboMultiplier().toFixed(1)}`;
    this.refs.combo.parentElement.classList.toggle("combo-ready", this.comboStreak > 0);
    this.refs.steps.textContent = String(this.stepsTaken);
    const record = this.getCurrentPersonalRecord();
    this.refs.best.textContent = String(record ? record.score : 0);
    if (this.refs.bestContext) this.refs.bestContext.textContent = this.getCurrentPersonalRecordLabel();
  }

  renderCandyWorld() {
    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.documentElement || !document.documentElement.dataset) return;
    const panel = document.getElementById("candyCompanion");
    if (!panel || document.documentElement.dataset.theme !== "candy") return;
    const stages = [
      { min: 0, name: "Gumdrop", title: "Sweet Sprout", creature: "🍡", message: "Your little candy friend is waking up." },
      { min: 256, name: "Jellybean", title: "Jelly Buddy", creature: "🐣", message: "A little sparkle is growing inside!" },
      { min: 1024, name: "Bonbon", title: "Candy Hopper", creature: "🐰", message: "Your companion is getting brighter!" },
      { min: 4096, name: "Lolli", title: "Sugar Guardian", creature: "🐉", message: "A rare candy guardian has awakened!" },
      { min: 12000, name: "Prism", title: "Legendary Sweet Spirit", creature: "🐲", message: "The Candy Kingdom shines with you!" }
    ];
    const stageIndex = stages.reduce((best, stage, index) => this.score >= stage.min ? index : best, 0);
    const stage = stages[stageIndex];
    const next = stages[stageIndex + 1];
    panel.dataset.stage = String(stageIndex + 1);
    document.documentElement.dataset.candyStage = String(stageIndex + 1);
    const creature = document.getElementById("companionCreature");
    const name = document.getElementById("companionName");
    const message = document.getElementById("companionMessage");
    const label = document.getElementById("companionStage");
    const progress = document.getElementById("companionProgress");
    if (creature) creature.textContent = stage.creature;
    if (name) name.textContent = stage.name;
    if (message) message.textContent = stage.message;
    if (label) label.textContent = `Stage ${stageIndex + 1} · ${stage.title}`;
    if (progress) progress.style.width = next ? `${Math.max(0, Math.min(100, ((this.score - stage.min) / (next.min - stage.min)) * 100))}%` : "100%";
  }

  renderAll() {
    this.renderStats();
    this.renderBoard();
    this.renderTasks();
    this.renderTools();
    this.renderModeStatus();
    this.renderLeaderboard();
    this.renderLocalProgress();
    this.checkMilestones();
    this.publishSessionPreview();

    if (!this.gameOver && this.checkGameOver()) this.endGame("No more valid moves");
    if (this.gameOver) this.storageRemove(this.getActiveSessionKey());
    else this.saveActiveSession();
  }

  animateMoveFeedback(previousGrid, nextGrid, spawnedPos) {
    const changed = [];
    const merged = [];
    for (let r = 0; r < this.size; r += 1) {
      for (let c = 0; c < this.size; c += 1) {
        const before = previousGrid[r][c];
        const after = nextGrid[r][c];
        if (before !== after && after !== 0) {
          changed.push([r, c]);
          if (after > before && before > 0) merged.push([r, c]);
        }
      }
    }
    if (spawnedPos) changed.push(spawnedPos);
    if (!changed.length) return;
    this.isAnimating = true;
    this.renderTools();
    changed.forEach(([r, c]) => {
      const node = this.getCellNode(r, c);
      const isSpawned = spawnedPos && spawnedPos[0] === r && spawnedPos[1] === c;
      const isMerged = merged.some(([mr, mc]) => mr === r && mc === c);
      const mergedValue = isMerged ? nextGrid[r][c] : 0;
      node.classList.remove("tile-spawn", "tile-merge", "tile-pop", "merge-tier-1", "merge-tier-2", "merge-tier-3", "merge-tier-4");
      if (isMerged) node.classList.add(mergedValue >= 1024 ? "merge-tier-4" : mergedValue >= 128 ? "merge-tier-3" : mergedValue >= 16 ? "merge-tier-2" : "merge-tier-1");
      void node.offsetWidth;
      node.classList.add(isSpawned ? "tile-spawn" : (isMerged ? "tile-merge" : "tile-pop"));
    });
    if (merged.length > 0) {
      const mergedValues = merged.map(([r, c]) => nextGrid[r][c]);
      const reachedUltimate = mergedValues.includes(2048);
      if (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme === "candy") {
        const stage = typeof document.querySelector === "function" ? document.querySelector(".board-stage") : null;
        if (stage) {
          stage.classList.remove("candy-combo-burst", "candy-ultimate-burst");
          void stage.offsetWidth;
          stage.classList.add(reachedUltimate ? "candy-ultimate-burst" : "candy-combo-burst");
          window.setTimeout(() => stage.classList.remove("candy-combo-burst", "candy-ultimate-burst"), reachedUltimate ? 1000 : 520);
        }
        if (reachedUltimate) this.toast("LEGENDARY! The 2048 Sweet Spirit has awakened!");
      }
      this.refs.combo.parentElement.classList.remove("combo-active");
      void this.refs.combo.parentElement.offsetWidth;
      this.refs.combo.parentElement.classList.add("combo-active");
      const panel = document.getElementById("candyCompanion");
      if (panel && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme === "candy") {
        panel.classList.remove("companion-cheer");
        void panel.offsetWidth;
        panel.classList.add("companion-cheer");
        panel.dataset.combo = String(Math.min(merged.length, 5));
      }
    }
    // Keep the input lock short; the longer visual choreography may finish independently.
    const duration = prefersReducedMotion() ? 40 : 260;
    const generation = this.animationGeneration;
    window.setTimeout(() => {
      if (generation !== this.animationGeneration) return;
      changed.forEach(([r, c]) => {
        this.getCellNode(r, c).classList.remove("tile-spawn", "tile-merge", "tile-pop", "merge-tier-1", "merge-tier-2", "merge-tier-3", "merge-tier-4");
      });
      this.isAnimating = false;
      this.renderTools();
      this.renderBoard();
    }, duration);
  }

  toast(message) {
    this.refs.toast.textContent = message;
    this.refs.toast.classList.remove("hidden");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.refs.toast.classList.add("hidden"), 1300);
  }
}

function bindServiceWorkerRefresh(serviceWorker, reloadPage) {
  let refreshing = false;
  // The first controllerchange on an uncontrolled page is the initial install
  // claiming this client, not an update. Reloading here would immediately pause
  // a newly-created round during recovery. Only later controller changes need
  // a reload to adopt a replacement app shell.
  let initialClaimPending = !serviceWorker.controller;
  serviceWorker.addEventListener("controllerchange", () => {
    if (initialClaimPending) {
      initialClaimPending = false;
      return;
    }
    if (refreshing) return;
    refreshing = true;
    reloadPage();
  });
}

window.addEventListener("DOMContentLoaded", () => {
  try {
    if ("serviceWorker" in navigator && navigator.serviceWorker &&
        typeof navigator.serviceWorker.register === "function") {
      bindServiceWorkerRefresh(navigator.serviceWorker, () => window.location.reload());
      Promise.resolve(navigator.serviceWorker.register("./service-worker.js")).catch(() => {
        // Offline/PWA support is optional; online gameplay must still start.
      });
    }
  } catch {
    // Some restricted contexts throw synchronously while accessing or registering.
    // Offline/PWA support is optional; online gameplay must still start.
  }
  // eslint-disable-next-line no-new
  new Remix2048Web();
});
