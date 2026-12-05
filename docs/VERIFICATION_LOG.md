# Verification Log

## 2026-12-05 — Multi-theme Remix public preview deployment

- **Repository:** `Silence0926/remix-2048`
- **Deployment PR:** [#19](https://github.com/Silence0926/remix-2048/pull/19)
- **Merge commit:** `75cdbd9536e550a1dc8afb49b831ed8906bc8347`
- **Preview source branch:** `redesign/visual-foundation`
- **Preview source SHA:** `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`
- **Workflow run:** [47498836653](https://github.com/Silence0926/remix-2048/actions/runs/47498836653)
- **Workflow result:** completed / success
- **Deployment time:** 2026-12-05 08:23:21–08:23:40 UTC

### Published URLs

The GitHub Pages deployment job evaluated its environment URL as `https://silence0926.github.io/remix-2048/`.

- **Legacy/default version:** https://silence0926.github.io/remix-2048/
- **Multi-theme Remix preview:** https://silence0926.github.io/remix-2048/remix-preview/

### Evidence verified from the deployment job log

1. Checked out `main` at merge commit `75cdbd9536e550a1dc8afb49b831ed8906bc8347`.
2. Checked out `redesign/visual-foundation` at `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`.
3. Created `_site/remix-preview`.
4. Copied `main:web/.` into the Pages root.
5. Copied `redesign/visual-foundation:web/.` into `_site/remix-preview/`.
6. Uploaded the combined Pages artifact successfully (artifact ID `15923542707`).
7. `actions/deploy-pages@v4` created the deployment for the merge commit and reported success.
8. The job log evaluated the GitHub Pages environment URL as `https://silence0926.github.io/remix-2048/`.

### Live HTTP/content fetch checks

Fresh live page fetches were run against both published routes:

| Target | HTTP result | Content evidence |
|---|---:|---|
| Legacy root | 200 | Title: `2048 Remix Web`; legacy game UI content returned |
| Remix preview | 200 | Title: `2048 Remix — A little puzzle break`; multi-theme UI content returned |

Fresh live fetches of the Remix preview's following resources also returned HTTP 200:

- `styles.css`
- `app.js`
- `config.js`
- `manifest.webmanifest`
- `service-worker.js`
- `privacy.html`
- `terms.html`

Source inspection confirmed that the Remix runtime defines the five theme identifiers `candy`, `ocean`, `forest`, `sunset`, and `neon`; the stylesheet includes corresponding theme styles. The manifest uses relative `./` scope and start URL, and the service worker uses scope-relative app-shell asset paths.

### Local-only leaderboard guard inspection

- Live `config.js` defaults `window.REMIX2048_API_BASE` to an empty string.
- `app.js` resolves the API base from an explicit query override, saved local setting, or runtime global; otherwise it remains empty.
- Both cloud leaderboard fetch and score submission return early when `this.apiBase` is empty.
- Static source inspection found no hard-coded `localhost` or `127.0.0.1` URL in the Remix `app.js`.
- This verifies the no-config guard in source; a browser network trace during interactive play is still required to prove runtime network behavior.

### Results and limits

- **PR merge:** confirmed.
- **Workflow execution:** passed.
- **Artifact upload:** passed.
- **Artifact contains both legacy root and Remix preview paths:** confirmed from the archive listing in the job log.
- **GitHub Pages deployment action:** reported success.
- **Live HTTP fetch of both routes:** passed (200).
- **Live HTTP fetch of core Remix assets and legal pages:** passed (200).
- **Five theme identifiers and corresponding styles:** confirmed by source inspection.
- **No-config local-only leaderboard guard:** confirmed by source inspection.
- **Browser-executed gameplay and theme switching:** pending. A content fetch does not execute or interact with the page as a real browser would.
- **Browser network trace:** pending.
- **Physical-device touch acceptance:** pending.

Do not mark interactive gameplay acceptance complete until a real browser session has exercised it.

## 2026-12-05 — Deployment follow-up prepared

- Added a workflow trigger for pushes to `redesign/visual-foundation` that change `web/**`, so subsequent Remix web updates can redeploy the preview automatically after this follow-up is approved and merged.
- Kept the `main` deployment trigger and manual `workflow_dispatch`.
- Updated `docs/REMIX_PUBLIC_PREVIEW.md` with the actual environment-reported URLs and deployment evidence.
- Follow-up branch: `release/remix-deployment-followup`.
- Pull request: [#20](https://github.com/Silence0926/remix-2048/pull/20), Draft / open / unmerged.
- The follow-up has not been merged; production branch behavior remains unchanged until owner approval.

## Remaining acceptance work

1. Open the Remix preview in a normal browser and play several rounds.
2. Exercise all five themes: Candy World, Ocean Dream, Forest Garden, Sunset Dream, and Neon Arcade.
3. Exercise keyboard movement, swipe/touch input, undo, pause/resume, grid sizes, modes, and local save/restore.
4. Test export/import and refresh/reopen persistence.
5. Inspect browser network activity: no unconfigured localhost leaderboard calls and no unexpected cloud requests.
6. Repeat on a physical phone/tablet; automated touch-event dispatch is not a substitute.
7. Record actual browser/device, test steps, results, and defects here before claiming acceptance.
