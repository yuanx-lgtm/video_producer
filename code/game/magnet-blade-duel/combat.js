import {
  clamp,
  getOrbitBladePosition,
  normalizeVector,
  refreshOrbitSlots,
} from "../../component/index.js";
import { MAX_BLADES, ORBIT_RADIUS, SEEKER_PROJECTILE_RADIUS } from "./config.js";
import { getBladeHitProfile } from "./characters.js";
import { addEffect, createBurst, createShatter } from "./effects.js";
import { pushEvent } from "./telemetry.js";

export function consumeBlade(context, attacker, blade, x = attacker.x, y = attacker.y, options = {}) {
  const { state, random, audio } = context;
  const index = attacker.blades.indexOf(blade);
  if (index === -1) return;
  attacker.blades.splice(index, 1);
  refreshOrbitSlots(attacker.blades, MAX_BLADES);
  if (options.shatter !== false) createShatter(state, random, audio, x, y, attacker.color, 8);
  pushEvent(state, "blade:consumed", { owner: attacker.label, bladeType: blade.type, blades: attacker.blades.length });
}

export function launchSeekerProjectile(context, attacker, defender, blade, position, profile) {
  const { state, audio } = context;
  const dx = defender.x - position.x;
  const dy = defender.y - position.y;
  const distance = Math.hypot(dx, dy) || 1;
  const speed = profile.projectileSpeed ?? 540;
  const projectile = {
    id: `projectile-${state.bladeCounter += 1}`,
    blade: { ...blade, cooldown: 0 },
    ownerId: attacker.id,
    targetId: defender.id,
    x: position.x,
    y: position.y,
    vx: dx / distance * speed,
    vy: dy / distance * speed,
    angle: Math.atan2(dy, dx),
    color: attacker.color,
    age: 0,
    life: 1.25,
    speed,
  };
  consumeBlade(context, attacker, blade, position.x, position.y, { shatter: false });
  state.projectiles.push(projectile);
  audio.playSfx("seek", { pitch: attacker.id === "blue" ? 1.08 : 0.96, minGap: 0.08 });
  addEffect(state, "charge", position.x, position.y, attacker.color, 50, projectile.angle, true);
  pushEvent(state, "blade:seek-launch", { owner: attacker.label, target: defender.label, bladeType: blade.type });
}

function getReadyHeavyStack(attacker, selectedBlade) {
  if (selectedBlade.type !== "heavy") return [selectedBlade];
  const stack = attacker.blades.filter((candidate) => candidate.type === "heavy" && candidate.cooldown <= 0);
  return stack.length ? stack : [selectedBlade];
}

function consumeDefenderGuard(context, defender, attackType) {
  const { state, random, audio } = context;
  const guard = defender.blades.find((blade) => blade.type === "guard" && blade.cooldown <= 0);
  if (!guard) return null;
  const index = defender.blades.indexOf(guard);
  defender.blades.splice(index, 1);
  refreshOrbitSlots(defender.blades, MAX_BLADES);
  defender.hitFlash = 1;
  defender.lastHitAt = state.elapsed;
  state.shake = Math.max(state.shake, 12);
  audio.playSfx("block", { minGap: 0.06 });
  addEffect(state, "burst", defender.x, defender.y, defender.color, 78, 0, true);
  createBurst(state, random, defender.x, defender.y, defender.color, 13, 210);
  pushEvent(state, "blade:guard-block", {
    owner: defender.label,
    blockedType: attackType,
    hp: Math.max(0, Math.round(defender.hp)),
    blades: defender.blades.length,
  });
  return guard;
}

function applyResolvedBladeHit(attacker, defender, blade, profile, options = {}) {
  const fromAttacker = normalizeVector({ x: defender.x - attacker.x, y: defender.y - attacker.y });
  const deflect = profile.deflect ?? 0;
  const tangent = { x: -fromAttacker.y, y: fromAttacker.x };
  const direction = {
    x: fromAttacker.x + tangent.x * deflect * (blade.spin || 1),
    y: fromAttacker.y + tangent.y * deflect * (blade.spin || 1),
  };
  const normalized = normalizeVector(direction);
  const damage = Math.max(1, (profile.damage ?? 5) * (options.damageMultiplier ?? 1));
  const knockback = (profile.knockback ?? 120) * (options.knockbackMultiplier ?? 1);
  const recoil = (profile.recoil ?? 18) * (options.recoilMultiplier ?? 1);

  defender.hp = Math.max(0, (defender.hp ?? 0) - damage);
  defender.vx = (defender.vx ?? 0) + normalized.x * knockback;
  defender.vy = (defender.vy ?? 0) + normalized.y * knockback;
  attacker.vx = (attacker.vx ?? 0) - normalized.x * recoil;
  attacker.vy = (attacker.vy ?? 0) - normalized.y * recoil;
  blade.cooldown = profile.cooldown ?? 0.64;

  return {
    damage,
    knockback,
    guardReduction: 0,
    direction: normalized,
    rupture: blade.type === "rupture",
  };
}

function forceRuptureRingout(state, defender, direction) {
  const margin = defender.radius + 34;
  const centerDx = defender.x - state.arena.x;
  const centerDy = defender.y - state.arena.y;
  const dominantX = Math.abs(direction.x) >= Math.abs(direction.y);
  if (dominantX) {
    const side = direction.x || centerDx || 1;
    defender.x = side > 0 ? state.arena.right + margin : state.arena.left - margin;
    defender.y = clamp(defender.y + direction.y * 44, state.arena.top + 20, state.arena.bottom - 20);
  } else {
    const side = direction.y || centerDy || 1;
    defender.y = side > 0 ? state.arena.bottom + margin : state.arena.top - margin;
    defender.x = clamp(defender.x + direction.x * 44, state.arena.left + 20, state.arena.right - 20);
  }
  defender.vx = direction.x * 720;
  defender.vy = direction.y * 720;
}

export function processContactBladeHit(context, attacker, defender, normal, fromBodyCollision = false, preferredBlade = null, hitPosition = null) {
  const { state, random, audio } = context;
  const blade = preferredBlade && preferredBlade.cooldown <= 0 && attacker.blades.includes(preferredBlade)
    ? preferredBlade
    : attacker.blades
      .filter((candidate) => candidate.cooldown <= 0)
      .sort((a, b) => (getBladeHitProfile(b).damage + getBladeHitProfile(b).knockback * 0.025) - (getBladeHitProfile(a).damage + getBladeHitProfile(a).knockback * 0.025))[0];
  if (!blade) return null;
  const stack = getReadyHeavyStack(attacker, blade);
  const stackCount = stack.length;
  const profile = {
    ...getBladeHitProfile(blade),
    damage: getBladeHitProfile(blade).damage * (blade.type === "heavy" ? 1 + (stackCount - 1) * 0.25 : 1),
    knockback: getBladeHitProfile(blade).knockback * (blade.type === "heavy" ? 1 + (stackCount - 1) * 0.72 : 1),
    recoil: getBladeHitProfile(blade).recoil * (blade.type === "heavy" ? 1 + (stackCount - 1) * 0.18 : 1),
  };
  const blocked = consumeDefenderGuard(context, defender, blade.type);
  const result = blocked
    ? { damage: 0, knockback: 0, guardReduction: 1, direction: normalizeVector({ x: defender.x - attacker.x, y: defender.y - attacker.y }), rupture: false }
    : applyResolvedBladeHit(attacker, defender, blade, profile);
  defender.hitFlash = 1;
  defender.lastHitAt = state.elapsed;
  state.shake = Math.max(state.shake, blade.type === "heavy" ? 15 : blade.type === "rupture" ? 22 : 10);
  audio.playSfx(blade.type === "rupture" ? "rupture" : blade.type === "heavy" ? "heavy" : "hit", { pitch: blade.type === "heavy" ? 0.82 - Math.min(0.18, (stackCount - 1) * 0.05) : 1 });
  addEffect(state, "slash", defender.x, defender.y, attacker.color, blade.type === "heavy" ? 94 + stackCount * 12 : 74, Math.atan2(normal.y, normal.x), blade.type === "heavy" || blade.type === "rupture");
  createBurst(state, random, defender.x, defender.y, attacker.color, blade.type === "heavy" ? 10 + stackCount * 4 : 7, blade.type === "rupture" ? 390 : 260 + stackCount * 45);
  let ruptureRingout = false;
  if (!blocked && blade.type === "rupture" && fromBodyCollision) {
    ruptureRingout = random() < 0.8;
    if (ruptureRingout) {
      forceRuptureRingout(state, defender, result.direction);
      defender.ruptureLaunch = 0.2;
      state.pendingRingout = { winnerId: attacker.id, loserId: defender.id };
    } else {
      defender.ruptureLaunch = 0.5;
    }
    pushEvent(state, "blade:rupture-roll", {
      owner: attacker.label,
      target: defender.label,
      success: ruptureRingout,
      chance: 0.8,
    });
  }
  for (const consumed of stack) consumeBlade(context, attacker, consumed, hitPosition?.x ?? defender.x, hitPosition?.y ?? defender.y);
  pushEvent(state, "blade:hit", {
    owner: attacker.label,
    target: defender.label,
    bladeType: blade.type,
    heavyCount: blade.type === "heavy" ? stackCount : 0,
    blocked: Boolean(blocked),
    ruptureRingout,
    damage: Number(result.damage.toFixed(1)),
    hp: Math.max(0, Math.round(defender.hp)),
  });
  return { blade, result };
}

export function processOrbitHits(context) {
  const { state } = context;
  for (const attacker of state.fighters) {
    const defender = state.fighters.find((fighter) => fighter.id !== attacker.id);
    for (const blade of [...attacker.blades]) {
      if (blade.cooldown > 0) continue;
      const position = getOrbitBladePosition(attacker, blade, state.elapsed, { orbitRadius: ORBIT_RADIUS });
      const profile = getBladeHitProfile(blade);
      if (profile.ranged && Math.hypot(position.x - defender.x, position.y - defender.y) <= (profile.range ?? 280)) {
        launchSeekerProjectile(context, attacker, defender, blade, position, profile);
        break;
      }
      const bladeRadius = blade.type === "rupture" ? 18 : blade.type === "heavy" ? 26 : 23;
      if (Math.hypot(position.x - defender.x, position.y - defender.y) < defender.radius + bladeRadius) {
        const closeBody = Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < attacker.radius + defender.radius + 62;
        processContactBladeHit(context, attacker, defender, { x: defender.x - attacker.x, y: defender.y - attacker.y }, closeBody, blade, position);
        break;
      }
    }
  }
}

export function updateProjectiles(context, deltaSeconds) {
  const { state } = context;
  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = state.projectiles[i];
    projectile.age += deltaSeconds;
    projectile.life -= deltaSeconds;
    const owner = state.fighters.find((fighter) => fighter.id === projectile.ownerId);
    const target = state.fighters.find((fighter) => fighter.id === projectile.targetId);
    if (!owner || !target || projectile.life <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    const dx = target.x - projectile.x;
    const dy = target.y - projectile.y;
    const distance = Math.hypot(dx, dy) || 1;
    const desiredVx = dx / distance * projectile.speed;
    const desiredVy = dy / distance * projectile.speed;
    const turn = Math.min(1, deltaSeconds * 5.8);
    projectile.vx += (desiredVx - projectile.vx) * turn;
    projectile.vy += (desiredVy - projectile.vy) * turn;
    projectile.x += projectile.vx * deltaSeconds;
    projectile.y += projectile.vy * deltaSeconds;
    projectile.angle = Math.atan2(projectile.vy, projectile.vx);

    if (Math.hypot(projectile.x - target.x, projectile.y - target.y) <= target.radius + SEEKER_PROJECTILE_RADIUS) {
      applyProjectileHit(context, owner, target, projectile);
      state.projectiles.splice(i, 1);
    }
  }
}

export function applyProjectileHit(context, attacker, defender, projectile) {
  const { state, random, audio } = context;
  const profile = getBladeHitProfile(projectile.blade);
  const impactOrigin = {
    x: projectile.x,
    y: projectile.y,
    vx: attacker.vx,
    vy: attacker.vy,
    blades: attacker.blades,
  };
  const blocked = consumeDefenderGuard(context, defender, projectile.blade.type);
  const result = blocked
    ? { damage: 0, knockback: 0, guardReduction: 1, direction: normalizeVector({ x: defender.x - impactOrigin.x, y: defender.y - impactOrigin.y }) }
    : applyResolvedBladeHit(impactOrigin, defender, projectile.blade, profile);
  defender.hitFlash = 1;
  defender.lastHitAt = state.elapsed;
  state.shake = Math.max(state.shake, 11);
  audio.playSfx(blocked ? "block" : "hit", { pitch: blocked ? 1.08 : 1.18 });
  addEffect(state, "slash", defender.x, defender.y, attacker.color, 72, projectile.angle, true);
  createBurst(state, random, defender.x, defender.y, attacker.color, 9, 310);
  pushEvent(state, "blade:ranged-hit", {
    owner: attacker.label,
    target: defender.label,
    bladeType: projectile.blade.type,
    blocked: Boolean(blocked),
    damage: Number(result.damage.toFixed(1)),
    hp: Math.max(0, Math.round(defender.hp)),
  });
}
