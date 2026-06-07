# Character and Skill Summary

Date: 2026-06-02
Mode: feedback implementation
Game: historical-ball-duel

## Goal
Apply the user feedback for Bian Que: his poison-cloud skill should randomly generate in the arena and should no longer be anchored under his own feet.

## Files Touched
- `code/game/historical-ball-duel/characters/bian-que.js`
- `code/game/historical-ball-duel/record/character-skill-agent/summary.md`

## Bian Que Changes
- Updated the poison-cloud targeting metadata from caster anchoring to `placement: "random-arena"`.
- Kept `kind: "poison"`, cooldown, heal/poison values, empowered scaling, telegraph, and audio event identity unchanged.
- The skill still creates the same healing/poison field once resolved; only the target-point selection changes.

## Randomness and Telemetry
- Random placement is performed by the main scene through the existing seeded random source.
- `skill:warning` telemetry continues to report the final selected point in `payload.at`.

## Integration Hooks
- Main scene reads `source.skillData.targeting.placement === "random-arena"` and chooses a reusable `skill.targetPoint` before warning and cast resolution.
- No shared component, audio, scoring, or end-condition changes were required.
