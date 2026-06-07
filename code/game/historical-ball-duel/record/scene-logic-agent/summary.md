# Main Scene and Game Logic Summary

Date: 2026-06-02
Mode: feedback implementation
Game: historical-ball-duel

## Goal
Integrate Bian Que's random arena poison-cloud placement while preserving the existing 720x1280 canvas loop, telemetry, scoring, and recording protocol.

## Files Touched
- `code/game/historical-ball-duel/main.js`
- `code/game/historical-ball-duel/record/scene-logic-agent/summary.md`

## State and Targeting
- Added `resolveSkillTargetPoint()` to centralize queued skill target-point selection.
- Added `randomArenaSkillPoint()` for Bian Que poison placement.
- The helper samples seeded arena points inside the arena bounds and rejects positions within the caster's current ball footprint.
- If repeated samples cannot satisfy the clearance rule, the farthest sampled arena point is used as a deterministic fallback.

## Rules and End Conditions
- Poison field damage, healing, duration, empowered behavior, collisions, scoring, KO, timeout, and settlement remain unchanged.
- The selected `skill.targetPoint` is assigned before warning effects are created, so warning rendering, resolved field position, and telemetry stay aligned.

## Telemetry
- Existing telemetry fields remain intact.
- `skill:warning.payload.at` now reflects Bian Que's seeded random arena spawn point instead of the caster position.
- Recording protocol remains unchanged: `window.__GAME_READY__`, `window.__GAME_COMPLETE__`, `window.__GAME_TELEMETRY__`, and `window.getGameSnapshot`.

## Validation Notes
- `node --check code/game/historical-ball-duel/main.js` passed.
- `npm run game:test -- --game historical-ball-duel --date 2026-06-02` passed.
