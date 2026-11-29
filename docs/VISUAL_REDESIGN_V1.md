# 2048 Remix — Visual Foundation V1

This branch introduces the first visual redesign foundation while preserving the existing game engine and legacy score compatibility.

## Visual direction

The interface is organized around the board as the primary focus. The player sees round score, personal best, combo and steps above the board; game actions and tools sit immediately below it. Tasks and tips are secondary content.

## Themes

Theme selection cycles through five complete color systems and persists in local storage:

- Candy World — warm pastel pink and peach.
- Ocean Dream — airy aqua and blue.
- Forest Garden — botanical green.
- Sunset Dream — warm coral and lavender.
- Neon Arcade — dark indigo with luminous accents.

Tile colors are now driven by data-value attributes and theme CSS rather than hard-coded inline styles.

## Asset strategy

The visual foundation intentionally uses CSS gradients, shadows, typography and simple geometric marks. This keeps the first release lightweight and avoids depending on large raster images. Future theme illustrations or decorative assets can be added as optimized SVG or generated image assets when they provide clear value.

## Compatibility notes

- Existing game mechanics, controls, game modes, local storage keys, and legacy leaderboard DOM hooks remain in place.
- Legacy leaderboard controls are moved into a collapsed disclosure section rather than deleted.
- The PWA cache version is incremented to avoid stale styling after deployment.
- This is Phase 1 (visual foundation), not the completed animation and experience redesign.

## Phase 2 — Initial feedback animations

- Changed tiles receive a subtle pop animation.
- Newly spawned tiles use a spring-like scale-in.
- Merge destinations receive a brighter scale pulse and ring accent.
- The combo statistic receives a short pulse when a merge occurs.
- Reduced-motion preferences shorten the animation lock and CSS motion is minimized by the stylesheet.

These are first-pass feedback animations. Full directional movement interpolation and dedicated hammer/freeze effects remain in the next iteration.

## Phase 3 — Round results and tool effects

- Replaced the browser-native `alert()` game-over summary with a branded, accessible dialog.
- Added a replay action that starts a fresh round without changing the existing mode or grid selection behavior.
- Added a brief break/flash effect for Hammer and a frost pulse for Freeze.
- Kept the existing score-record compatibility calls unchanged in this phase.
