# Candy World v11 Live Preview Verification — 2026-12-10

## Deployment identity
- Preview URL: https://silence0926.github.io/remix-2048/candy-world-preview/
- GitHub Actions workflow: `Publish Candy World review route`
- Successful run: https://github.com/Silence0926/remix-2048/actions/runs/48484319902 (run #38)
- Result: `success`; deploy-preview job completed successfully.
- Workflow input selected Candy World branch: `work/candy-world-visual-v11`
- Live `preview-build.json` returned HTTP 200 and reported:
  - `source_branch`: `work/candy-world-visual-v11`
  - `source_commit`: `54e01cccda92fc6fb3a2b88b93b0baf68c2e3a77`
  - `production_root`: `redesign/visual-foundation`
  - `legacy_route`: `/legacy/`
  - `preview_route`: `/candy-world-preview/`
  - `user_visual_acceptance`: `pending`
  - `production_release`: `false`

## Live desktop smoke inspection
- Loaded the deployed preview at a 1440 × 900 viewport.
- Document title: `2048 Remix — A little puzzle break`.
- Active theme: `candy`; companion stage attribute initialized to `1`.
- Candy scene container exists and both scene accent elements are present.
- The initial board rendered 16 cells and two starting value-2 tiles.
- Four arrow-key inputs were dispatched during the smoke run. This run did not capture a before/after board-state assertion, so it is not counted as a verified gameplay pass.
- No JavaScript console errors were collected by this smoke script.
- Document scroll width was 1425px at a 1440px viewport (no horizontal overflow).

## Status / limitations
- Deployment identity and successful Pages publication are verified.
- The desktop page and v11 scene markup are verified live.
- Full gameplay interaction, mobile viewport, theme switching, tile-tier visual comparison, companion evolution, ambient animation, and reduced-motion behavior still require dedicated live acceptance.
- Automated CI passed earlier for v11 app code: browser acceptance 53/53 and Chromium, Firefox, WebKit compatibility. Those CI results do not replace visual acceptance.
- No production release was performed. PR #34 remains open and unmerged; user visual sign-off is pending.
