# Component Registry

Shared game components live under `code/component/`.

Components are grouped into two categories:

- `utils/`: pure logic helpers with no rendering or DOM dependency.
- `ui/`: visual, canvas, DOM, HUD, animation, or interaction components.

Game code should import shared components only through:

```js
import { createSeededRandom } from "../../component/index.js";
```

## Utils Components

### `createSeededRandom(seed)`

Creates a deterministic random number generator from any seed string.

```js
const random = createSeededRandom("demo-seed");

const value = random(); // 0 <= value < 1
const x = random.range(0, 720);
const count = random.int(1, 5);
const mutation = random.pick(["magnet", "turbo", "giant"]);
```

Use this for repeatable gameplay, randomized character traits, lightweight roguelike modifiers, material settings, pickups, and recording-safe variations.

Source: `utils/seeded-random/index.js`

### `createArenaBounds(options)`

Builds a normalized rectangular arena with `left`, `top`, `right`, `bottom`, `width`, and `height` fields.

Source: `utils/battle-primitives/index.js`

### `createCrownPickup(options)`, `launchCrown(crown, origin, random, options)`, `updateCrownPickup(crown, deltaSeconds, arena, options)`

Small deterministic pickup helpers for crown-style contested objects. The update helper moves an unheld crown, applies wall bounces, and returns touched wall sides.

Source: `utils/battle-primitives/index.js`

### `createScoreTimer(durationSeconds)`, `updateScoreTimer(timer, deltaSeconds)`

Mutable countdown helpers for recording-safe game timers.

Source: `utils/battle-primitives/index.js`

### `createMutationScheduler(options)`, `shouldTriggerMutation(scheduler, elapsed)`, `advanceMutationScheduler(scheduler, random)`

Lightweight deterministic scheduling helpers for temporary arena or character mutations.

Source: `utils/battle-primitives/index.js`

### Tile grid helpers

`createTileGrid(arena, options)` creates a deterministic rectangular tile model from arena bounds. It returns `{ cols, rows, tileWidth, tileHeight, tiles }`; each tile has `{ index, col, row, x, y, width, height, cx, cy, mutation, active, intensity }`.

`pickMutationTiles(grid, random, options)` selects a deterministic subset of tile indices using the supplied seeded random function. Options include `count`, `centerBias`, and `as: "tiles"` when callers need tile objects instead of indices.

`applyTileMutation(grid, tileIndices, mutation, options)` marks selected tile indices or tile objects as active and stores `mutation`, `intensity`, and optional `until`.

`clearTileMutations(grid)` resets every tile to inactive mutation state.

`getTileAtPoint(grid, point)` returns the tile containing `{ x, y }`, or `null` when the point is outside the grid.

Source: `utils/tile-grid/index.js`

### Lane track helpers

`createLaneTrack(arena, options)` creates a stable vertical lane model from arena bounds without touching the DOM. It accepts arena fields such as `{ left, top, right, bottom }`, `{ x, y, width, height }`, or a mix of those. Options include `laneCount` (or `lanes`) and optional `padding` as a number or `{ x, y, left, right, top, bottom }`.

The returned track includes `{ laneCount, left, top, right, bottom, width, height, laneWidth, laneCenters, lanes, bounds }`. `laneCenters` is an array of lane center x positions. Each lane has `{ index, center, cx, left, right, top, bottom, width, height, bounds }`.

`getLaneCenter(track, laneIndex)` returns the clamped lane center x position.

`clampLaneIndex(track, laneIndex)` clamps any numeric lane index to the track range.

`approachValue(current, target, maxDelta)` moves a value toward a target by at most `maxDelta` without overshooting, which is useful for deterministic lane snapping and visual drift.

Source: `utils/lane-track/index.js`

### `clamp(value, min, max)`, `distance(a, b)`, `normalizeVector(vector)`

Shared math helpers for canvas games.

Source: `utils/battle-primitives/index.js`

### Magnet blade duel helpers

`createCircleArena(options)` creates a circular arena model with center, radius, safe padding, bounds, and `innerRadius`.

`createSquareArena(options)` creates a square arena model with center, size, safe padding, outer bounds, inner bounds, width, and height. It also keeps `radius`/`innerRadius` compatibility fields based on half-size.

`keepBodyInCircle(body, arena, options)` constrains a moving circular body to a circular arena and reflects outward velocity. It returns collision metadata or `null`.

`keepBodyInSquare(body, arena, options)` constrains a moving circular body to a square arena and reflects velocity from the touched wall. It returns collision metadata with a wall normal or `null`.

`resolveBodyCollision(a, b, options)` separates two circular bodies and applies an elastic velocity exchange. It returns collision metadata or `null`.

`createOrbitBlade(options)`, `updateOrbitBlades(blades, deltaSeconds, options)`, `refreshOrbitSlots(blades, maxBlades)`, and `getOrbitBladePosition(owner, blade, time, options)` manage captured temporary orbiting blade state.

`applyBladeHit(attacker, defender, blade, options)` applies configurable damage, guard reduction, knockback, recoil, and deflection for an orbit blade hit.

`countBladesByType(blades, type)`, `isPointInCircle(point, circle, padding)`, and `isBodyOutsideSquare(body, arena, padding)` provide small helpers for blade composition, pickup checks, and square ringout checks.

Source: `utils/magnet-blade/index.js`

## UI Components

### `drawBattleArena(ctx, arena, options)`

Draws a rounded portrait battle arena with border, grid, and optional vignette. The `arena` object should match `createArenaBounds()` output.

Source: `ui/canvas-battle/index.js`

### `drawBattleBar(ctx, bar, options)`

Draws a reusable horizontal value bar for health, energy, cooldowns, or timers.

Required bar fields: `x`, `y`, `width`, `height`, `value`.

Common optional fields: `max`, `fill`, `background`, `border`, `label`, `align`, `glow`.

Source: `ui/canvas-battle/index.js`

### `drawBattleHud(ctx, fighters, options)`

Draws two fighter HUD groups with health and energy bars. Fighter objects can use `{ label, hp, maxHp, energy, maxEnergy, color, empowered }`.

Source: `ui/canvas-battle/index.js`

### `drawSkillWarning(ctx, warning, options)`

Draws a circular skill telegraph with progress arc and optional center label.

Warning fields: `x`, `y`, `radius`, `progress`, `color`, `label`.

Source: `ui/canvas-battle/index.js`

### `drawSkillEffect(ctx, effect, options)`

Draws small canvas combat effects for skill hits. Supported `type` values are `"burst"`, `"slash"`, `"pull"`, and `"charge"`; `empowered: true` renders a larger/brighter effect. Directional effects such as `"slash"` and `"charge"` can pass `angle` in radians.

Effect fields: `x`, `y`, `radius`, `progress`, `color`, `type`, `empowered`, `angle`.

Source: `ui/canvas-battle/index.js`

### `drawSettlementBanner(ctx, settlement, options)`

Draws the end-state overlay with dimming, winner ring, title, and optional subtitle.

Settlement fields: `title`, `subtitle`, `color`, `progress`, `canvasWidth`, `canvasHeight`.

Source: `ui/canvas-battle/index.js`

### Magnet blade canvas components

`drawCircleArena(ctx, arena, options)` draws a circular portrait arena with a danger rim and radial grid.

`drawSquareArena(ctx, arena, options)` draws a square portrait arena with a danger rim, grid, and diagonal guide lines. It expects the model from `createSquareArena()`.

`drawDuelist(ctx, fighter, options)` draws a moving circular fighter with direction eyes and optional label.

`drawSpinningBlade(ctx, blade, options)` draws neutral or captured blades. Supported `type` values used by this game are `guard`, `heavy`, `seeker`, `blink`, and `rupture`; each type has a distinct silhouette and interior mark so ability differences remain readable when blades are moving or owner-colored. `seeker` uses a dart profile with a targeting ring so ranged/homing attacks can be distinguished from contact blades, and `blink` uses a lightning profile for instant teleport pickups. Blade definitions can provide `visual` metadata such as `shape`, `neutralColor`, `orbitScale`, and `projectileScale`; pass it on the blade object or as `options.visual` to keep per-blade rendering details near the blade's own configuration.

`drawBladeTimer(ctx, timer)`, `drawBladeOrbit(ctx, fighter, positions, options)`, and `drawImpactParticles(ctx, particles)` render captured blade countdown rings, orbit queues, and short collision streaks.

Source: `ui/magnet-blade/index.js`
