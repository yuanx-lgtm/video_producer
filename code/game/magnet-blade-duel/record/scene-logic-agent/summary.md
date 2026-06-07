# Main Scene and Game Logic Summary

- Date: 2026-06-01
- Goal: integrate updated blade rules into the simulation, end conditions, rendering text, and recording telemetry without changing the canvas bootstrap.

## Files Touched

- `code/game/magnet-blade-duel/combat.js`
- `code/game/magnet-blade-duel/simulation.js`
- `code/game/magnet-blade-duel/state.js`
- `code/game/magnet-blade-duel/spec.md`
- `code/game/magnet-blade-duel/record/scene-logic-agent/summary.md`

## State Model

- Added `state.pendingRingout` to let a successful rupture hit settle immediately through the main scene end path.
- Existing state fields for fighters, blades, projectiles, effects, particles, events, duration, and recording markers remain unchanged.

## Main Loop Decisions

- Combat now resolves guard blocks before HP mutation.
- Heavy contact hits consume every ready heavy blade owned by the attacker and apply a combined knockback.
- Successful rupture rolls set `pendingRingout`; `simulation.js` consumes it in the same update and calls `endGame(..., "rupture-ringout")`.

## Scoring and End Conditions

- HP-zero and duration endings remain unchanged.
- Rupture ringout still emits `game:end` with reason `rupture-ringout`.
- Shield blocks preserve HP and therefore keep score accurate.

## Telemetry Fields

Existing telemetry fields remain: `status`, `seed`, `elapsed`, `duration`, `endReason`, `winner`, `score`, `events`, and `summary`.

New event details:

- `blade:guard-block`: shield owner, blocked type, HP, remaining blade count.
- `blade:hit`: heavy stack count, blocked status, rupture ringout status, damage, HP.
- `blade:rupture-roll`: owner, target, success, chance.

## Integration Hooks

Audio receives block/heavy cue triggers from combat. Character skill policy controls rupture spawn gating through `pickBladeType()`.

## Validation

Passed: `npm run game:test -- --game magnet-blade-duel --date 2026-06-01`.
