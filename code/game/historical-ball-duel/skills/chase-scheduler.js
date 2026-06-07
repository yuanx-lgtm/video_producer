import { distance } from "../../../component/index.js";

export function queueChaseSkill(state, source, target, gap, chase, pendingSkill, cooldown, runtime) {
  source.skillCooldown = cooldown;
  source.pendingChaseSkill = pendingSkill;
  triggerSkillChase(state, source, target, gap, chase, runtime);
  runtime.emit(state, "skill:warning", {
    sourceId: source.playerId,
    targetId: target.playerId,
    skill: source.skill,
    empowered: pendingSkill.empowered,
    chase: true,
    at: roundedPoint(target.position),
  });
}

export function updatePendingChaseSkill(state, source, target, runtime) {
  const pending = source.pendingChaseSkill;
  if (!pending || source.hp <= 0 || target.hp <= 0 || source.charging) return;
  if (source.chaseTimer <= 0) {
    source.pendingChaseSkill = null;
    return;
  }

  const slashRadius = pending.mechanics.radius ?? 132;
  if (distance(source.position, target.position) > slashRadius + 16) return;

  source.pendingChaseSkill = null;
  source.chaseTimer = Math.max(source.chaseTimer, 0.18);
  state.activeSkills.push({
    type: pending.type,
    sourceId: source.playerId,
    targetId: target.playerId,
    source,
    target,
    time: 0,
    warning: 0.12,
    active: source.skillData?.activeMs ? source.skillData.activeMs / 1000 : 0.28,
    multiplier: pending.multiplier,
    empowered: pending.empowered,
    origin: { x: source.position.x, y: source.position.y },
    targetPoint: { x: target.position.x, y: target.position.y },
    mechanics: pending.mechanics,
    nextTickAt: 0,
    resolved: false,
  });
  state.effects.push(runtime.createEffect("warning", source.position.x, source.position.y, 0.24, source.accent, slashRadius));
}

function triggerSkillChase(state, fighter, target, gap, chase, runtime) {
  if (!chase || fighter.chaseTimer > 0 || fighter.chaseCooldown > 0) return;
  if (gap < chase.triggerDistance) return;

  fighter.activeChase = chase;
  fighter.chaseTimer = chase.duration;
  fighter.chaseCooldown = chase.cooldown;
  fighter.attackMultiplier = chase.attackMultiplier ?? 0.5;
  runtime.emit(state, "skill:buff", {
    sourceId: fighter.playerId,
    targetId: target.playerId,
    skill: "chase",
    buff: "speed",
    duration: round(fighter.chaseTimer),
    speedMultiplier: round(chase.speedMultiplier ?? 1),
    attackMultiplier: round(fighter.attackMultiplier),
  });
}

function roundedPoint(point) {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function round(value) {
  return Math.round(value * 100) / 100;
}
