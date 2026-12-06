# Candy World — Accepted Visual & Experience Specification

**Status:** All 10 visual review items accepted by the user; implementation in progress.
**Repository:** `Silence0926/remix-2048`
**Review branch:** `preview/theme-candy-visual`
**Production:** Unchanged. This specification is not merge approval.

## Product objective

Deliver a genuinely playable 2048 experience whose Candy World theme is a cohesive, recognizable confectionery environment. It must be more than a recolored conventional 2048 board. The legacy game remains available as fallback; the Remix multi-theme game remains the intended default after acceptance.

## Accepted visual direction

| Area | Accepted direction |
|---|---|
| Tile silhouettes | Mixed confectionery forms: jelly bonbons, gummy pieces, lollipops, faceted candy gems |
| Numerals | Tier-aware candy typography with immediate high-contrast readability |
| Materials | Tangible depth, thickness, bevels, layered edges, highlights, reflections and material-specific response |
| Value progression | Multi-dimensional rarity progression; 1024 premium and 2048 unmistakably legendary |
| Board | Dimensional candy tray, polished layered rim; board remains the visual focus |
| Environment | Animated candy sky / kingdom / stage with floating candies, clouds, sparkles and ambient light |
| Spawn | Distinct elastic pop, squash-and-stretch and attractive particles; never delay input |
| Merge | Visible two-to-one fusion choreography, impact beat and tier-escalating spectacle |
| Combo / records | Combo multiplier, tiered particles, companion reaction and world response; new records get special treatment |
| End states | Distinct victory, defeat, new-record and 2048-ultimate sequences; celebratory yet skippable |

## Companion system

- A small original candy creature inhabits a peripheral area beside the board.
- Its growth is driven by the current run's score / milestone progression, not by lifetime score alone.
- Growth stages must be visually legible and increasingly impressive; the final stage should feel earned.
- It has idle movement, combo reactions, milestone reactions, victory celebration and gentle defeat encouragement.
- It must never cover the board, obscure tile values, intercept input, or break narrow-screen layouts.
- If a layout cannot safely place it beside the board, it may move to a compact status area below / above the board.

## Score-reactive world

- Ambient candy elements (floating sweets, clouds, sparkles and light) animate continuously but subtly.
- World presentation evolves at score milestones, with clear but restrained stage changes.
- Combo and record moments can trigger short localized bursts / lighting changes.
- Ambient motion and milestone effects must respect reduced-motion preferences and avoid competing with tile readability.

## Motion and performance contract

- Spawn and merge effects are material- and tier-aware.
- Animation must not make a move feel unresponsive. Input should not be held solely to wait for decorative effects.
- Particle counts, blur, shadows and continuous animations must be bounded for mobile devices.
- Respect `prefers-reduced-motion`; retain state feedback without requiring animation.
- Effects must not cause layout shifts or alter board geometry.

## End-state contract

- Victory: grand candy-world celebration with companion and environmental response.
- Defeat: gentle, encouraging presentation; restart remains immediately accessible.
- New record: visually distinct milestone celebration.
- 2048 ultimate merge: unique premium evolution / reward moment, distinct from ordinary merge.
- All sequences are brief or skippable; game controls remain accessible.

## Verification matrix

| Verification | Required evidence |
|---|---|
| Existing game rules | Automated regression suite passes; merge, spawn, undo, restart, save/load unchanged |
| Theme selection | Candy theme can be selected and remains distinct from other themes |
| Visual implementation | Actual rendered branch preview inspected, not inferred from CSS source |
| Keyboard | Arrow keys / supported shortcuts work |
| Touch | Swipe works on mobile viewport; no scroll / gesture conflict |
| Responsive layout | Desktop, tablet and narrow mobile; companion never overlaps board |
| Accessibility | Reduced motion, contrast, focus visibility and readable numerals |
| Performance | No excessive particle accumulation or long blocking animation |
| Production safety | Review branch only; no merge or deployment without explicit user acceptance |

## Current known baseline / limitations

The existing review PR has dimensional tile CSS and spawn / merge effects, but the complete companion, score-reactive environment, full combo presentation, and distinct end-state sequences are not yet verified as implemented. Browser rendering and real touch-device acceptance are also pending. Do not report these as complete until tested.

## Release gate

Deliver a stable playable preview and show it to the user. Only after explicit visual acceptance may the work be considered for merging. Production branch and deployment remain unchanged until separate explicit approval.
