# Candy World v11 — visual iteration record

Date: 2026-12-09  
Base: `preview/theme-candy-visual`  
Implementation branch: `work/candy-world-visual-v11`

## Why this pass exists

The live v10 audit found that the 128 and 512 tiles relied too heavily on palette differences, while the environment was mostly static decorative gradients. This pass targets those concrete gaps without changing game rules.

## Changes

### Value-tier material identity

- **128:** cut sugar-crystal treatment with a faceted radial surface and a lilac shell.
- **256:** pressed confection / layered wafer treatment with directional striping and a warm rose shell.
- **512:** blue hard-candy crystal treatment with a radial cut pattern and deeper bevel.
- **1024:** premium gold sugar-crystal treatment with a stronger metallic highlight and grounded bevel.
- **2048:** opalescent prism treatment with a crown-like lower profile, brighter multi-colour facets and a stronger halo.

The value remains text content in the existing cell. These rules alter only presentation; no grid values or game-state code are changed.

### Living Candy World atmosphere

- Added two low-opacity drifting sugar-cloud forms using CSS pseudo-elements on the existing decorative scene.
- Added slow floating motion to the existing candy accents and large scene orbs.
- Ambient intensity increases at later companion stages; the board remains the primary focal area.
- All new ambient motion is disabled under `prefers-reduced-motion: reduce`.
- No JavaScript timers, canvas, DOM mutation, or per-frame game-loop work was added.

## Explicitly unchanged

- Scoring, merge rules, random tile spawning, board dimensions, input handling, undo/restart, persistence, and service-worker behavior.
- Production root and legacy routes. This branch targets only the Candy preview base.

## Verification status

- Source change committed; **CI has not yet been run for this branch**.
- Visual screenshot review and live preview deployment are pending.
- No physical-device test is claimed.
- User visual sign-off is pending.
- No merge or production release is authorized by this change.

## Acceptance checklist for the next pass

1. Confirm 128 / 256 / 512 / 1024 / 2048 are distinguishable at desktop and narrow mobile widths.
2. Confirm numerals remain legible at all supported board sizes.
3. Confirm clouds and floating accents are subtle, do not obscure controls, and do not distract from the board.
4. Confirm reduced-motion mode removes all newly added ambient motion.
5. Re-run logic, browser acceptance, and Chromium / Firefox / WebKit checks on the exact PR head.
6. Deploy only through the isolated Candy preview workflow after validation, then inspect the live build.

## CI results (exact PR head)

Commit: `d36c4752597777d8bc22bd564755343bf3b7f163`

- Browser Acceptance Tests — run [48311407750](https://github.com/Silence0926/remix-2048/actions/runs/48311407750): **SUCCESS**, 53/53 tests passed. The suite includes the Candy World 2048 ultimate-tile rendering acceptance case on desktop and mobile.
- Cross-browser Compatibility — run [48311407714](https://github.com/Silence0926/remix-2048/actions/runs/48311407714): **SUCCESS**. Chromium 1/1, Firefox 1/1, WebKit 1/1 smoke tests passed.
- The acceptance report artifact is available from run 48311407750 (artifact ID `16289475947`).

Important boundary: these automated tests validate gameplay and browser-engine compatibility, not subjective material quality, ambient motion aesthetics, or a physical handset. The v11 CSS still requires screenshot/live-preview inspection before visual acceptance.
