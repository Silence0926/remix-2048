# Candy World — Live Runtime Verification

**Date:** 2026-12-09  
**Repository:** `Silence0926/remix-2048`  
**Preview URL:** https://silence0926.github.io/remix-2048/candy-world-preview/  
**Implementation baseline:** `work/candy-kingdom-evolution-v10`  
**Documentation target:** `preview/theme-candy-visual`  
**Production impact:** None. This record documents isolated preview testing only; it does not authorize production promotion.

## 1. Live deployment reachability

- A fresh live-page fetch returned **HTTP 200**.
- The deployed page metadata identifies the title as **2048 Remix — A little puzzle break**.
- The rendered interface identifies the active theme as **Candy World**.
- The page exposed the game board, game actions, Candy companion, progression panels, and theme control.
- This confirms that the deployed route serves the game page. It is stronger than a successful Pages workflow alone, but does not by itself certify every browser/device combination.

## 2. Real browser gameplay smoke test

Executed in an isolated remote browser session against the deployed preview URL. This did not use or modify the user's local browser profile or saves.

| Check | Before | After | Result |
|---|---|---|---|
| Initial board | 4×4, 16 cells, two 2-tiles | — | PASS |
| Keyboard move 1 | Score 0, steps 0 | ArrowLeft | PASS |
| Keyboard move 2 | After first move | ArrowDown; score 4, steps 2 | PASS |
| Board state | Two starting tiles | Three tiles, including a newly merged 4 | PASS |
| Runtime errors | No loading/error overlay | No JavaScript errors reported by the browser session | PASS |

The two keyboard inputs changed tile positions, produced a merge, spawned a new tile, and updated the score and step counter. This establishes that the deployed page is playable through keyboard input in the tested desktop browser session.

## 3. Controls and theme switching

In the same isolated browser session:

- Grid size changed from 4×4 to 5×5 (25 cells), then 6×6 (36 cells), and back to 4×4 (16 cells).
- The theme control changed the active theme from **Candy World** to **Ocean Dream**.
- The board remained present after the theme switch.
- Undo restored the previous game state.
- Restart returned to a fresh 4×4 board with two starting tiles and score 0.

Result: **PASS** for the tested control paths.

## 4. Mobile viewport / touch smoke test

Executed in a separate isolated browser session using a simulated narrow mobile viewport of approximately 390×844.

- The 4×4 board rendered 16 cells and two starting tiles.
- The Candy companion was visible below the board; the two regions did not overlap.
- The document content width matched the 375 CSS-pixel mobile viewport width; no horizontal page scrolling was observed.
- A left swipe across the board changed the tile arrangement and advanced the step counter from 0 to 1.
- No JavaScript errors were reported by the browser session.

Result: **PASS** for the tested mobile layout and swipe path. This is simulated viewport testing, not physical-device certification.

## 5. Automated browser acceptance evidence

The implementation branch head `a7732ca10381541a98641fe8344659595f9b2ca8` has a successful browser acceptance workflow:

- Workflow run: https://github.com/Silence0926/remix-2048/actions/runs/48218388173
- Browser job: `chromium-acceptance`, completed successfully.
- Test result: **53 passed**.
- The run includes a specific test: “Candy World 2048 merge renders the ultimate crown prism on desktop and mobile”.
- Browser report artifact: `16243893081` (`remix-2048-browser-acceptance-report`).

The automated browser suite runs against the implementation checkout in CI. It is supporting evidence and must not be described as a live-site test; the live-site tests in Sections 1–4 were performed separately.

Other existing CI evidence for the implementation head:
- Logic tests: run `48218388105`, PASS.
- Cross-browser compatibility: run `48218388121`, PASS on Chromium, Firefox and WebKit.

## 6. Remaining acceptance gates

The following are **not** certified by this runtime pass:

1. User visual acceptance of tile materials, numerals, board finish, scene composition, and companion illustration.
2. Human review of the full score progression, including the companion's higher evolution stages and world-state changes.
3. Physical iOS / Android touch-device testing, browser-specific behavior, and low-end-device performance.
4. Full accessibility review, including reduced-motion behavior and assistive-technology navigation.
5. Google Play packaging, signing, privacy/data-safety declarations, store assets, and release compliance.

**Current conclusion:** The deployed Candy World preview is reachable and passed basic live desktop keyboard gameplay, control, theme-switch, undo/restart, and simulated mobile swipe checks. It is now a genuinely playable review build. It is **not yet visually accepted or release-ready**, and the production site remains unchanged.
