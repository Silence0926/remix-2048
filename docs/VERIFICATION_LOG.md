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

### Results and limits

- **PR merge:** confirmed.
- **Workflow execution:** passed.
- **Artifact upload:** passed.
- **Artifact contains both legacy root and Remix preview paths:** confirmed from the archive listing in the job log.
- **GitHub Pages deployment action:** reported success.
- **Independent live browser loading of both URLs:** pending; the available browser/web inspection path could not retrieve the Pages response. This is not evidence that the URLs are broken.
- **Gameplay acceptance in a live browser:** pending.
- **Physical-device touch acceptance:** pending.

A successful workflow and deployment action do not, by themselves, prove that every browser runtime feature works. Do not mark live gameplay acceptance complete until it has actually been exercised.

## 2026-12-05 — Deployment follow-up prepared

- Added a workflow trigger for pushes to `redesign/visual-foundation` that change `web/**`, so subsequent Remix web updates can redeploy the preview automatically after this follow-up is approved and merged.
- Kept the `main` deployment trigger and manual `workflow_dispatch`.
- Updated `docs/REMIX_PUBLIC_PREVIEW.md` with the actual environment-reported URLs and deployment evidence.
- Follow-up branch: `release/remix-deployment-followup`.
- The follow-up has not been merged; production branch behavior remains unchanged until owner approval.

## Remaining acceptance work

1. Open both published URLs in a normal browser and confirm the legacy root and Remix preview load.
2. In Remix, exercise all five themes: Candy World, Ocean Dream, Forest Garden, Sunset Dream, and Neon Arcade.
3. Exercise keyboard movement, swipe/touch input, undo, pause/resume, grid sizes, modes, and local save/restore.
4. Test export/import and refresh/reopen persistence.
5. Inspect browser network activity: no unconfigured localhost leaderboard calls and no unexpected cloud requests.
6. Repeat on a physical phone/tablet; automated touch-event dispatch is not a substitute.
7. Record actual browser/device, test steps, results, and defects here before claiming acceptance.
