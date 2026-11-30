"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const webRoot = path.join(__dirname, "..");
const manifestPath = path.join(webRoot, "manifest.webmanifest");
const htmlPath = path.join(webRoot, "index.html");
const appPath = path.join(webRoot, "app.js");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const html = fs.readFileSync(htmlPath, "utf8");
const appSource = fs.readFileSync(appPath, "utf8");

test("PWA manifest declares a stable app identity, relative scope and standalone display", () => {
  assert.equal(manifest.id, "./");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.name, "2048 Remix");
  assert.equal(manifest.short_name, "2048 Remix");
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"\s*\/>/);
  assert.match(html, new RegExp('<meta name="theme-color" content="' + manifest.theme_color.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"'));
});

test("PWA manifest icons exist, declare their intrinsic dimensions and remain install-purpose assets", () => {
  assert.ok(Array.isArray(manifest.icons));
  for (const icon of manifest.icons) {
    const iconPath = path.resolve(webRoot, icon.src);
    assert.ok(iconPath.startsWith(webRoot + path.sep), "icon must remain inside the web app");
    assert.ok(fs.existsSync(iconPath), icon.src + " exists");
    const svg = fs.readFileSync(iconPath, "utf8");
    const size = Number(icon.sizes.split("x")[0]);
    assert.equal(icon.type, "image/svg+xml");
    assert.equal(icon.purpose, "any");
    assert.match(svg, new RegExp('viewBox="0 0 ' + size + " " + size + '"'));
  }
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"));
});

test("Service Worker precache list contains every local manifest icon and the manifest itself", () => {
  const worker = fs.readFileSync(path.join(webRoot, "service-worker.js"), "utf8");
  const assetsMatch = worker.match(/const ASSETS = \[([\s\S]*?)\];/);
  assert.ok(assetsMatch, "app-shell asset allowlist exists");
  const assets = Array.from(assetsMatch[1].matchAll(/"([^"]+)"/g), (match) => match[1]);
  assert.ok(assets.includes("./manifest.webmanifest"));
  for (const icon of manifest.icons) {
    assert.ok(assets.includes(icon.src), icon.src + " is precached");
  }
  for (const asset of assets) {
    const resolved = path.resolve(webRoot, asset);
    assert.ok(resolved.startsWith(webRoot + path.sep) || resolved === webRoot, asset + " remains in app root");
    assert.ok(fs.existsSync(resolved), asset + " exists for install precache");
  }
});

function loadGamePrototype() {
  const sandbox = {
    window: { addEventListener() {} },
    document: {},
    navigator: {},
    Date,
    URLSearchParams,
    localStorage: { getItem() { return null; }, setItem() {} },
    console
  };
  vm.runInNewContext(appSource + "\nglobalThis.__Remix2048Web = Remix2048Web;", sandbox);
  return sandbox.__Remix2048Web;
}

function makeInstallHarness(promptEvent) {
  const Game = loadGamePrototype();
  const game = Object.create(Game.prototype);
  const messages = [];
  const hidden = [];
  game.deferredInstallPrompt = promptEvent;
  game.toast = (message) => messages.push(message);
  game.refs = { installBtn: { classList: { add(name) { hidden.push(name); } } } };
  return { game, messages, hidden };
}

test("PWA install flow consumes the browser prompt once and handles acceptance", async () => {
  let promptCalls = 0;
  const harness = makeInstallHarness({
    prompt() { promptCalls += 1; },
    userChoice: Promise.resolve({ outcome: "accepted" })
  });
  await harness.game.installApp();
  assert.equal(promptCalls, 1);
  assert.equal(harness.game.deferredInstallPrompt, null);
  assert.deepEqual(harness.messages, ["Install started"]);
  assert.deepEqual(harness.hidden, ["hidden"]);
});

test("PWA install flow handles dismissal without reporting a successful install", async () => {
  const harness = makeInstallHarness({
    prompt() {},
    userChoice: Promise.resolve({ outcome: "dismissed" })
  });
  await harness.game.installApp();
  assert.deepEqual(harness.messages, []);
  assert.equal(harness.game.deferredInstallPrompt, null);
  assert.deepEqual(harness.hidden, ["hidden"]);
});

test("PWA install flow contains synchronous prompt exceptions and rejected userChoice promises", async () => {
  const synchronous = makeInstallHarness({
    prompt() { throw new Error("prompt unavailable"); },
    userChoice: Promise.resolve({ outcome: "accepted" })
  });
  await assert.doesNotReject(() => synchronous.game.installApp());
  assert.deepEqual(synchronous.messages, ["Install prompt could not be opened. Try your browser's install menu."]);
  assert.equal(synchronous.game.deferredInstallPrompt, null);

  const rejected = makeInstallHarness({
    prompt() {},
    userChoice: Promise.reject(new Error("userChoice unavailable"))
  });
  await assert.doesNotReject(() => rejected.game.installApp());
  assert.deepEqual(rejected.messages, ["Install prompt could not be opened. Try your browser's install menu."]);
  assert.equal(rejected.game.deferredInstallPrompt, null);
});

test("PWA install flow safely handles missing or already-consumed prompt events", async () => {
  const harness = makeInstallHarness(null);
  await assert.doesNotReject(() => harness.game.installApp());
  assert.deepEqual(harness.messages, ["Install not available in this browser now"]);
  assert.deepEqual(harness.hidden, []);
});
