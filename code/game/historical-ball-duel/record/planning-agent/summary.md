# Planning and Work-Split Summary

Date: 2026-06-02
Mode: feedback implementation
Game: historical-ball-duel

## Goal
Apply user feedback for Bian Que while preserving the existing duel architecture: Bian Que's poison-cloud skill should spawn at a seeded random arena position instead of under his own feet.

## Fixed Sub-Agent Split
- Component Development Sub-Agent: inactive. Existing shared components and imports through `../../component/index.js` are sufficient; the requested behavior is game-specific targeting logic.
- Audio and Music Sub-Agent: inactive for code, active for verification. Existing poison skill cue remains meaningful; no new BGM or SFX routing is needed.
- Character and Skill Sub-Agent: active. Owns Bian Que skill targeting metadata in `characters/bian-que.js`.
- Main Scene and Game Logic Sub-Agent: active. Owns seeded random target-point selection, warning/effect alignment, telemetry continuity, and validation in `main.js`.

## File Ownership
- Character and Skill Sub-Agent: `code/game/historical-ball-duel/characters/bian-que.js`, `code/game/historical-ball-duel/record/character-skill-agent/summary.md`.
- Main Scene and Game Logic Sub-Agent: `code/game/historical-ball-duel/main.js`, `code/game/historical-ball-duel/record/scene-logic-agent/summary.md`.
- Audio and Music Sub-Agent: `code/game/historical-ball-duel/record/audio-agent/summary.md`.
- Component Development Sub-Agent: `code/game/historical-ball-duel/record/component-agent/summary.md`.
- Coding Coordinator: `code/game/historical-ball-duel/record/coding-coordinator/summary.md`.

## Shared Interfaces
- Bian Que skill targeting uses a game-local `random-arena-field` mode while keeping `kind: "poison"` and existing mechanics.
- Main scene computes `skill.targetPoint` before queuing the warning so warning, poison effect, and telemetry share the same seeded point.
- Random target selection uses `state.random`, arena bounds, and a caster-footprint clearance rule; if strict clearance cannot be found, the farthest sampled arena point is used.
- Audio remains routed through `audio.skill(skill)` and existing poison cues.
- Telemetry events remain compatible; `skill:warning.payload.at` reports the chosen random arena position.

## Integration Order
1. Mark Bian Que's poison targeting as random arena placement rather than caster anchoring.
2. Add a scene helper that picks a seeded random arena point outside the caster's own footprint.
3. Route poison skill queueing through the helper while preserving warning/effect/telemetry alignment.
4. Refresh active and inactive sub-agent records plus coordinator summary.
5. Run syntax checks and the required game test command.

## Risks
- Random poison placement must use the existing seeded random source so recordings stay reproducible.
- The selected point must stay inside the arena and avoid the caster's current ball footprint.
- Warning, resolved field, and `skill:warning` telemetry must all refer to the same point.
- Existing recording signals must remain unchanged: `__GAME_READY__`, `__GAME_COMPLETE__`, `__GAME_TELEMETRY__`, and `game:end`.
