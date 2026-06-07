import { clamp, distance, normalizeVector } from "../battle-primitives/index.js";

export function createCircleArena({
  x = 360,
  y = 668,
  radius = 474,
  safePadding = 28,
} = {}) {
  return {
    x,
    y,
    radius,
    safePadding,
    innerRadius: radius - safePadding,
    left: x - radius,
    right: x + radius,
    top: y - radius,
    bottom: y + radius,
  };
}

export function createSquareArena({
  x = 360,
  y = 668,
  size = 620,
  safePadding = 28,
} = {}) {
  const half = size / 2;
  return {
    x,
    y,
    size,
    radius: half,
    safePadding,
    innerRadius: half - safePadding,
    left: x - half,
    right: x + half,
    top: y - half,
    bottom: y + half,
    width: size,
    height: size,
    innerLeft: x - half + safePadding,
    innerRight: x + half - safePadding,
    innerTop: y - half + safePadding,
    innerBottom: y + half - safePadding,
  };
}

export function keepBodyInCircle(body, arena, options = {}) {
  const radius = body.radius ?? 20;
  const limit = (arena.innerRadius ?? arena.radius) - radius;
  const dx = body.x - arena.x;
  const dy = body.y - arena.y;
  const dist = Math.hypot(dx, dy) || 1;
  if (dist <= limit) return null;

  const normal = { x: dx / dist, y: dy / dist };
  body.x = arena.x + normal.x * limit;
  body.y = arena.y + normal.y * limit;

  const restitution = options.restitution ?? 0.96;
  const dot = (body.vx ?? 0) * normal.x + (body.vy ?? 0) * normal.y;
  if (dot > 0) {
    body.vx = (body.vx ?? 0) - (1 + restitution) * dot * normal.x;
    body.vy = (body.vy ?? 0) - (1 + restitution) * dot * normal.y;
  }
  return { normal, speed: Math.hypot(body.vx ?? 0, body.vy ?? 0) };
}

export function keepBodyInSquare(body, arena, options = {}) {
  const radius = body.radius ?? 20;
  const left = (arena.innerLeft ?? arena.left) + radius;
  const right = (arena.innerRight ?? arena.right) - radius;
  const top = (arena.innerTop ?? arena.top) + radius;
  const bottom = (arena.innerBottom ?? arena.bottom) - radius;
  const restitution = options.restitution ?? 0.96;
  let normal = null;

  if (body.x < left) {
    body.x = left;
    normal = { x: -1, y: 0 };
    if ((body.vx ?? 0) < 0) body.vx = Math.abs(body.vx ?? 0) * restitution;
  } else if (body.x > right) {
    body.x = right;
    normal = { x: 1, y: 0 };
    if ((body.vx ?? 0) > 0) body.vx = -Math.abs(body.vx ?? 0) * restitution;
  }

  if (body.y < top) {
    body.y = top;
    normal = { x: 0, y: -1 };
    if ((body.vy ?? 0) < 0) body.vy = Math.abs(body.vy ?? 0) * restitution;
  } else if (body.y > bottom) {
    body.y = bottom;
    normal = { x: 0, y: 1 };
    if ((body.vy ?? 0) > 0) body.vy = -Math.abs(body.vy ?? 0) * restitution;
  }

  if (!normal) return null;
  return { normal, speed: Math.hypot(body.vx ?? 0, body.vy ?? 0) };
}

export function resolveBodyCollision(a, b, options = {}) {
  const minDistance = (a.radius ?? 20) + (b.radius ?? 20);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  if (dist >= minDistance) return null;

  const normal = { x: dx / dist, y: dy / dist };
  const overlap = minDistance - dist;
  a.x -= normal.x * overlap * 0.5;
  a.y -= normal.y * overlap * 0.5;
  b.x += normal.x * overlap * 0.5;
  b.y += normal.y * overlap * 0.5;

  const relative = {
    x: (b.vx ?? 0) - (a.vx ?? 0),
    y: (b.vy ?? 0) - (a.vy ?? 0),
  };
  const approach = relative.x * normal.x + relative.y * normal.y;
  const restitution = options.restitution ?? 1.04;
  if (approach < 0) {
    const impulse = -(1 + restitution) * approach * 0.5;
    a.vx -= impulse * normal.x;
    a.vy -= impulse * normal.y;
    b.vx += impulse * normal.x;
    b.vy += impulse * normal.y;
  }

  return { normal, overlap, impact: Math.abs(approach) };
}

export function createOrbitBlade({
  id,
  type,
  ownerId,
  color = "#ffffff",
  duration = 8,
  orbitIndex = 0,
  orbitCount = 1,
  spin = 1,
  age = 0,
} = {}) {
  return {
    id,
    type,
    ownerId,
    color,
    duration,
    remaining: duration,
    orbitIndex,
    orbitCount,
    spin,
    age,
    cooldown: 0,
    shatter: 0,
  };
}

export function updateOrbitBlades(blades, deltaSeconds, options = {}) {
  const expired = [];
  for (const blade of blades) {
    blade.age += deltaSeconds;
    blade.remaining = Math.max(0, blade.remaining - deltaSeconds);
    blade.cooldown = Math.max(0, (blade.cooldown ?? 0) - deltaSeconds);
    if (blade.remaining <= 0) expired.push(blade);
  }
  if (expired.length) {
    const expiredIds = new Set(expired.map((blade) => blade.id));
    for (let index = blades.length - 1; index >= 0; index -= 1) {
      if (expiredIds.has(blades[index].id)) blades.splice(index, 1);
    }
  }
  refreshOrbitSlots(blades, options.maxBlades ?? 5);
  return expired;
}

export function refreshOrbitSlots(blades, maxBlades = 5) {
  const count = Math.min(maxBlades, blades.length);
  blades.forEach((blade, index) => {
    blade.orbitIndex = index;
    blade.orbitCount = count;
  });
  return blades;
}

export function getOrbitBladePosition(owner, blade, time, options = {}) {
  const orbitRadius = options.orbitRadius ?? 62;
  const count = Math.max(1, blade.orbitCount ?? 1);
  const base = (blade.orbitIndex ?? 0) / count * Math.PI * 2;
  const angle = base + time * (options.spinSpeed ?? 2.35) * (blade.spin || 1);
  return {
    x: owner.x + Math.cos(angle) * orbitRadius,
    y: owner.y + Math.sin(angle) * orbitRadius,
    angle,
  };
}

export function applyBladeHit(attacker, defender, blade, options = {}) {
  const fromAttacker = normalizeVector({ x: defender.x - attacker.x, y: defender.y - attacker.y });
  const type = options.types?.[blade.type] ?? {};
  const guard = countBladesByType(defender.blades ?? [], "guard");
  const guardReduction = clamp(guard * (options.guardReduction ?? 0.09), 0, options.maxGuardReduction ?? 0.32);
  const damage = Math.max(1, (type.damage ?? 5) * (1 - guardReduction));
  const knockback = type.knockback ?? 120;
  const deflect = type.deflect ?? 0;
  const tangent = { x: -fromAttacker.y, y: fromAttacker.x };
  const direction = {
    x: fromAttacker.x + tangent.x * deflect * (blade.spin || 1),
    y: fromAttacker.y + tangent.y * deflect * (blade.spin || 1),
  };
  const normalized = normalizeVector(direction);

  defender.hp = Math.max(0, (defender.hp ?? 0) - damage);
  defender.vx = (defender.vx ?? 0) + normalized.x * knockback;
  defender.vy = (defender.vy ?? 0) + normalized.y * knockback;
  attacker.vx = (attacker.vx ?? 0) - normalized.x * (type.recoil ?? 18);
  attacker.vy = (attacker.vy ?? 0) - normalized.y * (type.recoil ?? 18);
  blade.cooldown = type.cooldown ?? 0.64;

  return {
    damage,
    knockback,
    guardReduction,
    direction: normalized,
    rupture: blade.type === "rupture",
  };
}

export function countBladesByType(blades, type) {
  return blades.filter((blade) => blade.type === type).length;
}

export function isPointInCircle(point, circle, padding = 0) {
  return distance(point, circle) <= circle.radius + padding;
}

export function isBodyOutsideSquare(body, arena, padding = 0) {
  return body.x < arena.left - padding
    || body.x > arena.right + padding
    || body.y < arena.top - padding
    || body.y > arena.bottom + padding;
}
