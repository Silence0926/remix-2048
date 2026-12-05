# Multi-theme Remix Public Preview

## Purpose

Make the multi-theme Remix build usable for real-world acceptance while preserving the existing main-branch web entry as the legacy/default version.

## Published URL layout

The GitHub Pages deployment environment reported the site URL as:

- Legacy/default version: https://silence0926.github.io/remix-2048/
- Multi-theme Remix preview: https://silence0926.github.io/remix-2048/remix-preview/

The route layout was published by deployment run [47498836653](https://github.com/Silence0926/remix-2048/actions/runs/47498836653), deploying commit `75cdbd9536e550a1dc8afb49b831ed8906bc8347`.

## Source of truth

- Legacy/default web app: `main:web/`
- Multi-theme Remix preview: `redesign/visual-foundation:web/`

The preview workflow copies both source trees into one Pages artifact. It does not merge the runtime source branches and does not change either source branch.

## Deployment behavior

- Pushes to `main` that change `web/**` or this workflow redeploy the combined site.
- Pushes to `redesign/visual-foundation` that change `web/**` also redeploy the combined site, so the public preview tracks accepted updates to the Remix source branch.
- `workflow_dispatch` remains available for manual deployment.
- The legacy root and Remix preview are assembled into one Pages artifact.

## Safety and release boundaries

- This is a public preview, not a production launch or store release.
- No database migration, cloud leaderboard activation, or production API configuration is included.
- The Remix app keeps its local-only leaderboard behavior when no API base URL is configured.
- The existing main-branch site root is retained in the generated artifact.

## Validation status

1. **Deployment environment URL:** confirmed from the successful GitHub Actions job log.
2. **Artifact layout:** confirmed from the upload log; both root legacy files and `remix-preview/` files were included.
3. **Pages deployment:** reported success by GitHub Actions.
4. **Live browser route loading and runtime behavior:** pending independent browser acceptance.
5. **Physical-device acceptance:** pending.

See `docs/VERIFICATION_LOG.md` for the run ID, deployed SHA, and detailed evidence.
