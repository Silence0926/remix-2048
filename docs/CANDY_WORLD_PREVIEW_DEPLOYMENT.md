# Candy World Preview Deployment

## Purpose

Provide a directly playable Candy World review build inside the existing `remix-2048` GitHub Pages site. Candy World remains a theme/implementation of this repository, not a separate project.

## Route layout

| Route | Content |
|---|---|
| `/` | Existing multi-theme production game from `redesign/visual-foundation` |
| `/legacy/` | Existing legacy game from `main` |
| `/candy-world-preview/` | Review build from `implementation/candy-world-complete` |

The preview is an additional path on the existing Pages site. It does not require a new repository, GitHub account, or hosting account.

## Deployment safety

- The workflow is manual-only (`workflow_dispatch`). Pushes and pull requests do not publish a preview.
- The deployment artifact contains the existing production root and legacy route unchanged, plus the Candy World review route.
- The Candy World service worker uses the dedicated cache prefix `remix2048-candy-preview-` to avoid deleting or reading the production app's cache.
- The preview manifest retains a relative scope and start URL, so installation (if tested) remains scoped to the preview route.
- A build metadata file records the Candy World source commit and marks visual acceptance as pending.
- The preview route is not a production release and does not merge the Candy World implementation branch.

## Required approval

This workflow change is proposed in a pull request and must be reviewed and merged before it can be run from the default branch. The manual Pages deployment then updates the existing Pages site with a new preview path while retaining the existing root and legacy files. No merge or deployment is performed by this documentation change itself.

## Acceptance status

- Candy World implementation: review build available on `implementation/candy-world-complete`.
- Automated logic/browser/cross-browser checks: previously reported passing for the recorded implementation commit; rerun against the exact preview source commit before visual acceptance.
- Hosted playable route: pending workflow approval and successful Pages deployment.
- User visual acceptance: pending.
- Production release: not authorized.
