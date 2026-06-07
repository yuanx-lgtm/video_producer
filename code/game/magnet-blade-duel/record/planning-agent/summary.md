# Planning and Work-Split Summary

- Date: 2026-06-01
- Game: magnet-blade-duel
- Mode: user gameplay feedback implementation
- Goal: update shield, heavy blade, and rupture blade rules while preserving the existing portrait canvas pipeline and recording protocol.

## Active Fixed Sub-Agents

- Component Development Sub-Agent: inactive. Existing `code/component/` APIs cover arena, orbit blade, collision, rendering, seeded randomness, and hit primitives. The requested behavior is game-specific.
- Audio and Music Sub-Agent: active. Owns SFX cue additions for shield blocks, heavy stacked knockback, and rupture launch while retaining `../../../assets/bgm.mp3`.
- Character and Skill Sub-Agent: active. Owns blade data policy and skill-facing combat variation: guard one-hit block, heavy stack trigger, rupture availability once a fighter is at 20 HP or lower.
- Main Scene and Game Logic Sub-Agent: active. Owns combat integration, spawn gating, telemetry events, visual labels, validation, and final consistency.

## File Ownership

- Audio and Music Sub-Agent: `code/game/magnet-blade-duel/audio.js`, `record/audio-agent/summary.md`.
- Character and Skill Sub-Agent: `code/game/magnet-blade-duel/characters.js`, `code/game/magnet-blade-duel/blades/guard.js`, `code/game/magnet-blade-duel/blades/heavy.js`, `code/game/magnet-blade-duel/blades/rupture.js`, `record/character-skill-agent/summary.md`.
- Main Scene and Game Logic Sub-Agent: `code/game/magnet-blade-duel/combat.js`, `code/game/magnet-blade-duel/rendering.js`, `record/scene-logic-agent/summary.md`.
- Component Development Sub-Agent: record only, no component source changes planned.
- Coding Coordinator Agent: integrates all changed files and writes `record/coding-coordinator/summary.md`.

## Integration Contracts

- Game code continues importing shared components only through `../../component/index.js`.
- Guard block consumes one defender `guard` blade, applies no HP damage for that hostile hit, emits `blade:guard-block`, and keeps telemetry HP accurate.
- Heavy stack only triggers ready heavy blades owned by the attacker. Multiple ready heavy blades combine into one impact with amplified knockback, consume all participating heavy blades, and emit heavy count in telemetry.
- Rupture blades are removed from random spawn weights until at least one fighter has `hp <= 20`. A rupture contact hit has an 80% seeded chance to launch the defender out of bounds and immediately settle via `rupture-ringout`.
- Audio hooks must be optional-safe and never block gameplay if browser autoplay is restricted.

## Integration Order

1. Apply blade/character spawn policy.
2. Apply combat resolution rules and telemetry event details.
3. Add audio cues and rendering text updates.
4. Write active sub-agent records and coordinator summary.
5. Run the required game test command.

## Risks

- Shield blocking can desync if damage is applied before guard consumption; combat must resolve block before mutating HP.
- Heavy stacked hits can over-amplify speed; existing `limitSpeed` remains the final clamp.
- Rupture ringout must remain seed-deterministic; the 80% roll must use the existing game `random`.
- Telemetry should expose block, stacked heavy, and rupture launch events without changing recording markers.
