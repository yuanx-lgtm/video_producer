import { BLADE_TYPES } from "./blades/index.js";

export { BLADE_TYPES };

export const DUELIST_DEFS = [
  {
    id: "red",
    label: "红方",
    color: "#ff4e62",
    accent: "#ffd1d8",
    baseSpeed: 276,
    radius: 31,
    maxHp: 100,
    trait: "重刃击退 +8%",
    heavyKnockbackScale: 1.08,
  },
  {
    id: "blue",
    label: "蓝方",
    color: "#43a7ff",
    accent: "#d7efff",
    baseSpeed: 286,
    radius: 30,
    maxHp: 100,
    trait: "追踪刃速度 +8%",
    seekerSpeedScale: 1.08,
  },
];

export function createDuelist(def, random, arena, angleOffset = 0) {
  const spawnRadius = random.range(110, Math.min(235, (arena.innerRadius ?? arena.radius ?? 260) - def.radius - 12));
  const angle = angleOffset + random.range(-0.36, 0.36);
  const velocityAngle = angle + Math.PI * 0.5 + random.range(-0.55, 0.55);
  const speed = def.baseSpeed + random.range(-22, 30);
  const x = arena.x + Math.cos(angle) * spawnRadius;
  const y = arena.y + Math.sin(angle) * spawnRadius;
  const left = (arena.innerLeft ?? arena.left ?? -Infinity) + def.radius;
  const right = (arena.innerRight ?? arena.right ?? Infinity) - def.radius;
  const top = (arena.innerTop ?? arena.top ?? -Infinity) + def.radius;
  const bottom = (arena.innerBottom ?? arena.bottom ?? Infinity) - def.radius;
  return {
    ...def,
    x: Math.min(right, Math.max(left, x)),
    y: Math.min(bottom, Math.max(top, y)),
    vx: Math.cos(velocityAngle) * speed,
    vy: Math.sin(velocityAngle) * speed,
    hp: def.maxHp,
    blades: [],
    radius: def.radius,
    hitFlash: 0,
    lastHitAt: -99,
  };
}

export function pickBladeType(random, state) {
  const lastTwoRuptures = state.recentBladeTypes.slice(-2).every((type) => type === "rupture");
  const progress = state.duration > 0 ? state.elapsed / state.duration : 0;
  const entries = Object.entries(BLADE_TYPES)
    .map(([type, def]) => {
      const unlockHpThreshold = def.unlockHpThreshold ?? 0;
      const hpUnlocked = unlockHpThreshold <= 0 || state.fighters.some((fighter) => fighter.hp <= unlockHpThreshold);
      if (!hpUnlocked) return [type, 0];
      if (lastTwoRuptures && type === "rupture") return [type, 0];
      const lateWeight = def.lateWeight ?? def.weight;
      const lateStartsAt = def.lateGameStartsAt ?? 1;
      const lateT = lateStartsAt >= 1 ? 0 : Math.max(0, Math.min(1, (progress - lateStartsAt) / (1 - lateStartsAt)));
      return [type, def.weight + (lateWeight - def.weight) * lateT];
    });
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let cursor = random.range(0, total);
  for (const [type, weight] of entries) {
    cursor -= weight;
    if (cursor <= 0) return type;
  }
  return "guard";
}

export function tuneBladeForOwner(blade, owner) {
  if (blade.type === "heavy" && owner.heavyKnockbackScale) {
    blade.knockbackScale = owner.heavyKnockbackScale;
  }
  if (blade.type === "seeker" && owner.seekerSpeedScale) {
    blade.projectileSpeedScale = owner.seekerSpeedScale;
  }
  return blade;
}

export function getBladeHitProfile(blade) {
  const base = BLADE_TYPES[blade.type] ?? BLADE_TYPES.guard;
  return {
    ...base,
    knockback: base.knockback * (blade.knockbackScale ?? 1),
    deflect: base.deflect * (blade.deflectScale ?? 1),
    projectileSpeed: base.projectileSpeed === undefined ? undefined : base.projectileSpeed * (blade.projectileSpeedScale ?? 1),
  };
}
