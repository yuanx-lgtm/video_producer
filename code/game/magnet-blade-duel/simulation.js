import {
  createOrbitBlade,
  isBodyOutsideSquare,
  keepBodyInSquare,
  refreshOrbitSlots,
  resolveBodyCollision,
  updateOrbitBlades,
} from "../../component/index.js";
import { getBladeType } from "./blades/index.js";
import { MAX_BLADES, MAX_FIGHTER_SPEED, MAX_NEUTRAL_BLADES, MIN_WALL_BOUNCE_SPEED } from "./config.js";
import { pickBladeType, tuneBladeForOwner } from "./characters.js";
import { processContactBladeHit, processOrbitHits, updateProjectiles } from "./combat.js";
import { addEffect, createBurst, createShatter, updateEffects, updateParticles } from "./effects.js";
import { pushEvent, updateTelemetry } from "./telemetry.js";

export function spawnNeutralBlade(context, forceType = null) {
  const { state, random } = context;
  if (state.neutralBlades.length >= MAX_NEUTRAL_BLADES) return;
  const type = forceType || pickBladeType(random, state);
  const def = getBladeType(type);
  const margin = 52;
  const durationRange = def.duration;
  const blade = {
    id: `neutral-${state.bladeCounter += 1}`,
    type,
    x: random.range(state.arena.innerLeft + margin, state.arena.innerRight - margin),
    y: random.range(state.arena.innerTop + margin, state.arena.innerBottom - margin),
    angle: random.range(0, Math.PI * 2),
    spin: random.pick([-1, 1]),
    bob: random.range(0, Math.PI * 2),
    duration: random.range(durationRange[0], durationRange[1]),
    color: def.color,
    visual: def.visual,
  };
  state.neutralBlades.push(blade);
  state.recentBladeTypes.push(type);
  if (state.recentBladeTypes.length > 4) state.recentBladeTypes.shift();
  pushEvent(state, "blade:spawn", { bladeType: type });
}

export function captureBlade(context, fighter, neutral) {
  const { state, random, audio } = context;
  const def = getBladeType(neutral.type);
  if (def.instant && neutral.type === "blink") {
    triggerBlinkBlade(context, fighter, neutral, def);
    return;
  }
  const captured = tuneBladeForOwner(createOrbitBlade({
    id: `blade-${state.bladeCounter += 1}`,
    type: neutral.type,
    ownerId: fighter.id,
    color: fighter.color,
    duration: neutral.duration,
    spin: neutral.spin,
  }), fighter);
  captured.visual = def.visual;
  if (fighter.blades.length >= MAX_BLADES) {
    const removed = fighter.blades.shift();
    createShatter(state, random, audio, fighter.x, fighter.y, fighter.color, 10);
    pushEvent(state, "blade:overflow-shatter", { owner: fighter.label, bladeType: removed.type });
  }
  fighter.blades.push(captured);
  refreshOrbitSlots(fighter.blades, MAX_BLADES);
  createBurst(state, random, neutral.x, neutral.y, fighter.color, 10, 180);
  audio.playSfx("capture", { pitch: neutral.type === "rupture" ? 1.28 : 1 });
  pushEvent(state, "blade:capture", { owner: fighter.label, bladeType: neutral.type, blades: fighter.blades.length });
}

function triggerBlinkBlade(context, fighter, neutral, def) {
  const { state, random, audio } = context;
  const target = state.fighters.find((candidate) => candidate.id !== fighter.id);
  if (!target) return;
  const targetSpeed = Math.hypot(target.vx, target.vy) || 1;
  const front = {
    x: target.vx / targetSpeed,
    y: target.vy / targetSpeed,
  };
  const distance = def.blinkDistance ?? 78;
  fighter.x = target.x + front.x * distance;
  fighter.y = target.y + front.y * distance;
  keepBodyInSquare(fighter, state.arena, { restitution: 0.92 });
  fighter.hitFlash = 1;
  state.shake = Math.max(state.shake, 13);
  createBurst(state, random, neutral.x, neutral.y, fighter.color, 14, 310);
  createBurst(state, random, fighter.x, fighter.y, def.color, 16, 360);
  addEffect(state, "charge", fighter.x, fighter.y, def.color, 70, Math.atan2(front.y, front.x), true);
  audio.playSfx("capture", { pitch: 1.42 });
  pushEvent(state, "blade:blink", { owner: fighter.label, target: target.label });
}

export function updateGame(context, deltaSeconds) {
  const { state, random, audio } = context;
  if (state.status !== "running") {
    state.elapsed += deltaSeconds;
    updateEffects(state, deltaSeconds);
    if (state.endedAt !== null && state.elapsed - state.endedAt > 2.8) {
      window.__GAME_COMPLETE__ = true;
    }
    updateTelemetry(state);
    return;
  }

  state.elapsed += deltaSeconds;
  state.spawnClock += deltaSeconds;
  state.shake = Math.max(0, state.shake - deltaSeconds * 34);

  if (state.spawnClock >= state.nextSpawnIn) {
    state.spawnClock = 0;
    spawnNeutralBlade(context);
    state.nextSpawnIn = random.range(2.15, 3.35);
  }

  updateFighters(context, deltaSeconds);
  resolveFighterCollision(context);
  updateNeutralBlades(context, deltaSeconds);
  expireCapturedBlades(context, deltaSeconds);
  processOrbitHits(context);
  updateProjectiles(context, deltaSeconds);
  updateEffects(state, deltaSeconds);
  updateParticles(state, deltaSeconds);
  checkPendingRingout(context);
  checkHpEnd(context);
  checkDurationEnd(context);
  updateTelemetry(state);
}

function updateFighters(context, deltaSeconds) {
  const { state, audio } = context;
  for (const fighter of state.fighters) {
    fighter.x += fighter.vx * deltaSeconds;
    fighter.y += fighter.vy * deltaSeconds;
    fighter.hitFlash = Math.max(0, fighter.hitFlash - deltaSeconds * 3.4);
    if (fighter.ruptureLaunch) {
      updateRuptureLaunch(context, fighter, deltaSeconds);
    } else {
      const wall = keepBodyInSquare(fighter, state.arena, { restitution: 0.97 });
      if (wall) {
        ensureMinimumWallBounceSpeed(fighter, wall.normal);
        state.shake = Math.max(state.shake, 3);
        audio.playSfx("wall", { minGap: 0.09 });
        addEffect(state, "charge", fighter.x, fighter.y, fighter.color, 45, Math.atan2(wall.normal.y, wall.normal.x));
        pushEvent(state, "wall:bounce", { fighter: fighter.label });
      }
    }
    limitSpeed(fighter);
  }
}

function updateRuptureLaunch(context, fighter, deltaSeconds) {
  const { state } = context;
  fighter.ruptureLaunch -= deltaSeconds;
  if (isBodyOutsideSquare(fighter, state.arena, fighter.radius * 0.45)) {
    endGame(context, state.fighters.find((candidate) => candidate.id !== fighter.id), "rupture-ringout");
  } else if (fighter.ruptureLaunch <= 0) {
    fighter.ruptureLaunch = 0;
    keepBodyInSquare(fighter, state.arena, { restitution: 0.9 });
  }
}

function limitSpeed(fighter) {
  const speed = Math.hypot(fighter.vx, fighter.vy);
  if (speed > MAX_FIGHTER_SPEED) {
    fighter.vx = fighter.vx / speed * MAX_FIGHTER_SPEED;
    fighter.vy = fighter.vy / speed * MAX_FIGHTER_SPEED;
  }
}

function ensureMinimumWallBounceSpeed(fighter, normal) {
  const speed = Math.hypot(fighter.vx, fighter.vy);
  if (speed >= MIN_WALL_BOUNCE_SPEED) return;
  const direction = speed > 0
    ? { x: fighter.vx / speed, y: fighter.vy / speed }
    : { x: -normal.x, y: -normal.y };
  fighter.vx = direction.x * MIN_WALL_BOUNCE_SPEED;
  fighter.vy = direction.y * MIN_WALL_BOUNCE_SPEED;
}

function resolveFighterCollision(context) {
  const { state, audio } = context;
  const collision = resolveBodyCollision(state.fighters[0], state.fighters[1], { restitution: 1.05 });
  if (!collision) return;
  state.shake = Math.max(state.shake, 8);
  audio.playSfx("collide");
  addEffect(state, "burst", (state.fighters[0].x + state.fighters[1].x) / 2, (state.fighters[0].y + state.fighters[1].y) / 2, "#ffffff", 64);
  processContactBladeHit(context, state.fighters[0], state.fighters[1], collision.normal, true);
  processContactBladeHit(context, state.fighters[1], state.fighters[0], { x: -collision.normal.x, y: -collision.normal.y }, true);
  pushEvent(state, "fighter:collision", { impact: Math.round(collision.impact) });
}

function updateNeutralBlades(context, deltaSeconds) {
  const { state } = context;
  for (let i = state.neutralBlades.length - 1; i >= 0; i -= 1) {
    const blade = state.neutralBlades[i];
    blade.angle += deltaSeconds * 4.6 * blade.spin;
    blade.bob += deltaSeconds * 3;
    const captor = state.fighters.find((fighter) => Math.hypot(fighter.x - blade.x, fighter.y - blade.y) < fighter.radius + 24);
    if (captor) {
      state.neutralBlades.splice(i, 1);
      captureBlade(context, captor, blade);
    }
  }
}

function expireCapturedBlades(context, deltaSeconds) {
  const { state, random, audio } = context;
  for (const fighter of state.fighters) {
    const expired = updateOrbitBlades(fighter.blades, deltaSeconds, { maxBlades: MAX_BLADES });
    for (const blade of expired) {
      createShatter(state, random, audio, fighter.x, fighter.y, fighter.color, 6);
      pushEvent(state, "blade:expired", { owner: fighter.label, bladeType: blade.type });
    }
  }
}

function checkHpEnd(context) {
  const { state } = context;
  const loser = state.fighters.find((fighter) => fighter.hp <= 0);
  if (!loser) return;
  endGame(context, state.fighters.find((fighter) => fighter.id !== loser.id), "hp-zero");
}

function checkPendingRingout(context) {
  const { state } = context;
  if (!state.pendingRingout || state.status !== "running") return;
  const winner = state.fighters.find((fighter) => fighter.id === state.pendingRingout.winnerId);
  state.pendingRingout = null;
  if (winner) endGame(context, winner, "rupture-ringout");
}

function checkDurationEnd(context) {
  const { state } = context;
  if (state.elapsed < state.duration || state.status !== "running") return;
  const winner = state.fighters[0].hp === state.fighters[1].hp
    ? (state.fighters[0].blades.length >= state.fighters[1].blades.length ? state.fighters[0] : state.fighters[1])
    : (state.fighters[0].hp > state.fighters[1].hp ? state.fighters[0] : state.fighters[1]);
  endGame(context, winner, "duration");
}

export function endGame(context, winner, reason) {
  const { state, random, audio } = context;
  if (state.status !== "running") return;
  state.status = "settled";
  state.endedAt = state.elapsed;
  state.endReason = reason;
  state.winner = winner;
  state.shake = 24;
  audio.playSfx("end");
  for (const blade of state.neutralBlades) createShatter(state, random, audio, blade.x, blade.y, winner.color, 5);
  state.neutralBlades.length = 0;
  for (const projectile of state.projectiles) createShatter(state, random, audio, projectile.x, projectile.y, winner.color, 4);
  state.projectiles.length = 0;
  for (const fighter of state.fighters) {
    for (const blade of fighter.blades) createShatter(state, random, audio, fighter.x, fighter.y, fighter.id === winner.id ? winner.color : "#ffffff", 4);
    fighter.blades.length = 0;
  }
  pushEvent(state, "game:end", { winner: winner.label, reason });
}
