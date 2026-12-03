# Phase 79 — Cross-browser Compatibility Baseline

**Status:** Chromium / Firefox / WebKit smoke matrix added; CI validation pending.

## Objective

Expand browser-engine coverage beyond Chromium without running the full Chromium-specific acceptance suite unchanged. This phase adds a narrow compatibility baseline for the game's essential browser APIs and recovery path.

## Added files

- \`playwright.compat.config.cjs\` — independent Playwright configuration selected by \`PLAYWRIGHT_BROWSER\`.
- \`web/tests/browser-compat/cross-browser-smoke.spec.cjs\` — checks initial game rendering, Web Locks ownership availability, one real keyboard move, active-session persistence, reload, and paused recovery.
- \`.github/workflows/browser-compatibility.yml\` — GitHub Actions matrix for Chromium, Firefox, and WebKit.

## Why a separate smoke suite

The existing acceptance suite includes Chromium-specific lifecycle simulations, Service Worker update fixtures, and browser timing assumptions. Running all of those unchanged across every engine would mix product compatibility issues with tests that intentionally exercise Chromium behavior.

The new smoke suite tests a smaller, engine-neutral contract:

1. The board renders.
2. The game obtains a writable session owner.
3. A keyboard move is accepted.
4. The active round is persisted.
5. Reload restores the same move count in the paused state.

## Validation boundaries

- Playwright Chromium / Firefox / WebKit are browser-engine automation environments, not physical Android/iOS devices.
- This smoke suite does not certify installed-PWA update behavior in Safari or Firefox.
- Full Service Worker update lifecycle remains covered by the dedicated Chromium acceptance suite.
- Browser-specific failures should be triaged before adding engine-specific application code or weakening session ownership.

## Safety

- No production runtime code or storage schema changed.
- No merge, release, or production deployment.
- PR #1 remains Draft.

## Validation

- Initial test/config/workflow commits: \`7229810a6df6794c7964113bddcba90794ef1b4a\`, \`82772d7257ea9e2a2575163121370c9771a11eb9\`, \`49af1936363f1dacc8de0ba9952701a4808a6361\`.
- CI validation: pending.

## Validation result

The initial three-engine smoke matrix passed:

| Engine | Result |
|---|---:|
| Chromium | 1 passed |
| Firefox | 1 passed |
| WebKit | 1 passed |

Workflow: https://github.com/Silence0926/remix-2048/actions/runs/46814786205

This confirms the basic gameplay and active-round recovery smoke path works in all three Playwright browser engines in CI. It does not certify installed PWA updates on physical Safari/iOS or Firefox mobile.
