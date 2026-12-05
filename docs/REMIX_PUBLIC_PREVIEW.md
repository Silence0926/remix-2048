# Multi-theme Remix Public Preview

## Purpose

Make the multi-theme Remix build usable for real-world acceptance while preserving the existing main-branch web entry as the legacy/default version.

## URL layout

After the deployment workflow is approved, merged, and successfully run:

- Existing version remains at the GitHub Pages site root: `/`
- Multi-theme Remix preview is served at: `/remix-preview/`

The exact Pages hostname is supplied by the GitHub Pages deployment environment; do not assume a URL until a successful deployment reports it.

## Source of truth

- Legacy/default web app: `main:web/`
- Multi-theme Remix preview: `redesign/visual-foundation:web/`

The preview workflow copies both source trees into one Pages artifact. It does not merge the runtime source branches and does not change either source branch.

## Safety and release boundaries

- This is a public preview, not a production launch or store release.
- No database migration, cloud leaderboard activation, or production API configuration is included.
- The Remix app keeps its local-only leaderboard behavior when no API base URL is configured.
- The existing main-branch site root is retained in the generated artifact.
- A successful merge of the workflow change will publish the combined Pages artifact; therefore merge/deployment requires owner approval.

## Validation still required after deployment

1. Confirm the reported Pages URL and both routes.
2. Verify the preview loads all CSS, JavaScript, icons, manifest, and service worker under the `/remix-preview/` path.
3. Verify the root legacy app remains available.
4. Exercise theme switching, grid sizes, modes, local save/restore, export/import, and mobile input.
5. Confirm no unconfigured localhost leaderboard requests and no unexpected cloud requests.
6. Record the deployment run ID, deployed commit SHA, and browser/device results in `docs/VERIFICATION_LOG.md`.

## Status

Prepared as a Draft PR only. No merge or public deployment has been performed.
