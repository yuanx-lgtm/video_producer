# Character and Skill Summary

- Date: 2026-06-01
- Goal: implement the requested blade rule changes: shield blocks one attack, heavy blades stack knockback, rupture appears only at low HP and has an 80% direct ringout chance.

## Files Touched

- `code/game/magnet-blade-duel/characters.js`
- `code/game/magnet-blade-duel/blades/guard.js`
- `code/game/magnet-blade-duel/blades/heavy.js`
- `code/game/magnet-blade-duel/blades/rupture.js`
- `code/game/magnet-blade-duel/combat.js`
- `code/game/magnet-blade-duel/record/character-skill-agent/summary.md`

## Character and Skill Mechanics

- Guard blade now acts as a one-hit shield: the defender consumes one ready `guard` blade and takes 0 damage from that hostile blade or projectile hit.
- Heavy blade now supports stack triggering: when a ready heavy blade hits, all ready heavy blades on the attacker participate, amplifying knockback and slightly amplifying damage/recoil, then all participating heavy blades are consumed.
- Rupture blade spawn weight is zero until at least one fighter reaches `hp <= 20`.
- Rupture contact hit uses the existing seeded random stream for an 80% direct ringout roll. On success, the defender is forced outside the arena and the game settles with `rupture-ringout`.

## Randomness and Telemetry Effects

- Rupture 80% chance uses `random()` from the game context, so same seed remains reproducible.
- New events include `blade:guard-block`, `blade:rupture-roll`, and richer `blade:hit` fields: `heavyCount`, `blocked`, and `ruptureRingout`.

## Integration Hooks

Main combat resolution owns HP mutation and velocity updates so shield blocks cannot apply damage before being consumed. Existing `limitSpeed()` in simulation continues clamping stacked heavy knockback.
