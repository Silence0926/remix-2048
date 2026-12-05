# Remix default entry and legacy preservation

## Target URL layout

After this change is reviewed, merged, and successfully deployed:

- **Default root:** multi-theme Remix from `redesign/visual-foundation:web/`
- **Legacy route:** `/legacy/`, assembled from `main:web/`
- **Old preview bookmark:** `/remix-preview/` redirects to the root Remix app.

This is an entry-point migration only. It does not merge the Remix source branch into main, change game logic, migrate IndexedDB, configure a backend, or constitute a store release.

## Deployment source and behavior

- The workflow checks out `main` for the legacy web client.
- The workflow checks out `redesign/visual-foundation` for the default Remix client.
- Pushes to either source branch that change `web/**` trigger the combined Pages deployment.
- Manual `workflow_dispatch` remains available.
- The generated artifact places Remix at the site root and legacy under `/legacy/`.

## PWA and cache isolation

The legacy app is served below `/legacy/`, so its relative manifest and service-worker paths resolve within that directory. Its service worker now uses the `remix2048-legacy-web-` cache namespace and only removes caches in that namespace. This prevents legacy activation from deleting Remix caches and vice versa.

The Remix app remains at the root and owns the root service-worker scope. Existing browser-installed copies may need a normal refresh/reopen to receive the new root worker.

## Data compatibility note

Both applications are served from the same origin. Some older legacy LocalStorage keys (including best score, player name, and API-base preference) overlap with keys used by Remix. This deployment does not automatically rewrite or delete LocalStorage. Cross-version key isolation/migration is a separate compatibility task and must be tested before claiming independent save stores.

## Required acceptance after deployment

1. Confirm the root loads Remix and `/legacy/` loads the old single-theme app.
2. Confirm `/remix-preview/` redirects to the root Remix app.
3. Confirm CSS, JavaScript, manifest, icons, and service worker load at both root and legacy paths.
4. Confirm each service worker is registered only for its own scope and cache cleanup is namespace-limited.
5. Play the root app: theme switching, keyboard/swipe, modes, grid sizes, undo, pause, save/restore, export/import.
6. Play the legacy app and confirm its core controls still work.
7. Inspect runtime network requests; no unconfigured localhost leaderboard requests.
8. Test installed-PWA update behavior and physical phone/tablet input.
9. Record the actual deployment run, browser/device, results, and defects in `docs/VERIFICATION_LOG.md`.

## Release boundary

This Draft PR changes the public website's default entry only after owner approval and merge. It does not publish to Google Play or Apple App Store, enable paid services, or alter backend/database infrastructure.
