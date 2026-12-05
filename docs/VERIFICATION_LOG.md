# Verification Log

## 2026-12-05 — Multi-theme Remix public-preview preparation

- **Purpose:** Prepare a directly usable public preview of the multi-theme Remix version while preserving the existing main-branch web app.
- **Repository:** `Silence0926/remix-2048`
- **Target PR:** [#19](https://github.com/Silence0926/remix-2048/pull/19)
- **Target branch:** `release/remix-public-preview`
- **Base branch:** `main`
- **Base SHA:** `b167c0b4d4688b62c1d34570e1f755adb7884cc7`
- **Preview source branch:** `redesign/visual-foundation`
- **Preview source SHA:** `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`
- **Preview workflow commit:** `639d5f85313fee4279964f5a9463ca39110b695f`
- **Documentation commit:** `1779febbbde4cf7f926303e15b6f499e446b5338`

### Checks performed

1. Confirmed the main branch contains the existing web app under `main:web/`.
2. Confirmed the multi-theme candidate contains its own web app under `redesign/visual-foundation:web/`.
3. Confirmed the Pages workflow previously uploaded only the main-branch `web/` directory and did not publish the redesign branch.
4. Reviewed both web trees and the redesign service worker's relative asset paths. The preview is assembled under `/remix-preview/`; relative app-shell assets and service-worker scope are intended to remain within that subpath.
5. Added a combined Pages artifact workflow that retains the main-branch site at the root and copies the multi-theme candidate into `/remix-preview/`.
6. Confirmed the redesign runtime config defaults to an empty API base URL; cloud leaderboard calls remain disabled/local-only until explicitly configured.

### Result

- **Source/layout review:** completed.
- **Workflow execution:** not run.
- **GitHub Pages deployment:** not performed.
- **Browser acceptance of deployed preview:** pending.
- **Physical-device acceptance:** pending.
- **CI run IDs:** none returned for this PR commit at the time of recording.

### Risks and limitations

- Merging PR #19 will trigger a public GitHub Pages deployment of the combined site.
- The exact Pages hostname and successful route availability must be taken from the deployment result, not guessed.
- This preview does not activate a backend, migrate storage, enable cloud leaderboards, or constitute a production/store release.
- Existing legacy root content is copied from `main:web/`; the new candidate is copied from `redesign/visual-foundation:web/`.
- Any future updates to the redesign branch must be followed by a Pages deployment to refresh the preview.

### Next steps

1. Owner reviews and approves PR #19.
2. After merge, verify the Pages deployment and both root and `/remix-preview/` routes.
3. Run live browser checks and record deployment run ID, deployed SHA, browser/device results, defects, and fixes here.
4. Begin real-use feedback and iterate on the Remix candidate while preparing production and Google Play requirements.
