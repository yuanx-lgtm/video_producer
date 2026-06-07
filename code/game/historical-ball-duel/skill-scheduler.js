import { clamp, distance } from "../../component/index.js";
import { SKILL_HANDLERS } from "./skills/handlers.js";
import { queueChaseSkill, updatePendingChaseSkill } from "./skills/chase-scheduler.js";

export function updateSkills(state, dt, audio, runtime, options = {}) {
  const [a, b] = state.fighters;
  updatePendingChaseSkill(state, a, b, runtime);
  updatePendingChaseSkill(state, b, a, runtime);
  maybeQueueSkill(state, a, b, runtime, options);
  maybeQueueSkill(state, b, a, runtime, options);

  for (const skill of state.activeSkills) {
    skill.time += dt;
    if (!skill.resolved && skill.time >= skill.warning) {
      skill.resolved = true;
      resolveSkill(state, skill, audio, runtime);
    }
    SKILL_HANDLERS[skill.type]?.update?.({ state, skill, dt, runtime });
  }

  state.activeSkills = state.activeSkills.filter((skill) => skill.time < skill.warning + skill.active);
}

function maybeQueueSkill(state, source, target, runtime, options) {
  if (source.skillCooldown > 0 || source.charging || source.pendingChaseSkill || source.hp <= 0) return;
  const gap = distance(source.position, target.position);
  const range = source.skillData?.range ?? 180;
  const castRange = range + (source.skillData?.castRangePadding ?? 0);
  const castChase = source.skillData?.castChase;
  const chaseCanTrigger = Boolean(castChase && gap >= castChase.triggerDistance && source.chaseCooldown === 0);
  const wantsSkill = gap < castRange || chaseCanTrigger;
  if (!wantsSkill) return;

  const empowered = source.empowered;
  const multiplier = empowered ? options.empowerMultiplier ?? 1 : 1;
  const mechanics = getSkillMechanics(source, multiplier);

  if (source.empowered) {
    source.empowered = false;
    source.energy = 0;
    runtime.emit(state, "energy:consume", { sourceId: source.playerId, multiplier: options.empowerMultiplier ?? 1 });
  }

  if (castChase && gap >= castRange && chaseCanTrigger) {
    queueChaseSkill(
      state,
      source,
      target,
      gap,
      castChase,
      {
        type: source.skill,
        targetId: target.playerId,
        multiplier,
        empowered,
        mechanics,
      },
      getNextSkillCooldown(source, state),
      runtime,
    );
    return;
  }

  const skill = {
    type: source.skill,
    sourceId: source.playerId,
    targetId: target.playerId,
    source,
    target,
    time: 0,
    warning: 0.58,
    active: 0.42,
    multiplier,
    empowered,
    origin: { x: source.position.x, y: source.position.y },
    mechanics,
    nextTickAt: 0,
    resolved: false,
  };
  skill.targetPoint = resolveSkillTargetPoint(state, skill);
  skill.warning = source.skillData?.windupMs != null ? source.skillData.windupMs / 1000 : skill.warning;
  if (skill.type === "assassin" && skill.empowered && skill.mechanics.blinkExecution) {
    skill.warning = 0;
  }
  skill.active = source.skillData?.activeMs ? source.skillData.activeMs / 1000 : skill.active;
  skill.nextTickAt = skill.warning + (skill.mechanics.initialTick ? 0 : skill.mechanics.tickInterval ?? 0.6);

  source.skillCooldown = getNextSkillCooldown(source, state);
  state.activeSkills.push(skill);
  state.effects.push(runtime.createEffect("warning", skill.targetPoint.x, skill.targetPoint.y, 0.65, source.accent, 90));
  SKILL_HANDLERS[skill.type]?.onQueue?.({ state, skill, runtime });
  runtime.emit(state, "skill:warning", {
    sourceId: source.playerId,
    targetId: target.playerId,
    skill: source.skill,
    empowered: skill.empowered,
    at: roundedPoint(skill.targetPoint),
  });
}

function resolveSkill(state, skill, audio, runtime) {
  const { source, target, multiplier } = skill;
  const empowered = skill.empowered;
  SKILL_HANDLERS[skill.type]?.resolve?.({ state, skill, audio, runtime });

  runtime.emit(state, "skill:cast", {
    sourceId: source.playerId,
    targetId: target.playerId,
    skill: skill.type,
    empowered,
    multiplier,
  });
}

function resolveSkillTargetPoint(state, skill) {
  const targeting = skill.source.skillData?.targeting ?? {};
  if (skill.type === "poison" && targeting.placement === "random-arena") {
    return randomArenaSkillPoint(state, skill.source);
  }
  if (skill.type === "poison" && targeting.anchorsOnCaster) {
    return { x: skill.source.position.x, y: skill.source.position.y };
  }
  return { x: skill.target.position.x, y: skill.target.position.y };
}

function randomArenaSkillPoint(state, source) {
  const margin = source.radius;
  const bounds = {
    left: state.arena.left + margin,
    right: state.arena.right - margin,
    top: state.arena.top + margin,
    bottom: state.arena.bottom - margin,
  };
  const minimumClearance = source.radius + 18;
  let farthest = null;

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const point = {
      x: state.random.range(bounds.left, bounds.right),
      y: state.random.range(bounds.top, bounds.bottom),
    };
    const gap = distance(point, source.position);
    if (!farthest || gap > farthest.gap) farthest = { ...point, gap };
    if (gap > minimumClearance) return point;
  }

  return farthest
    ? { x: farthest.x, y: farthest.y }
    : { x: clamp(source.position.x + minimumClearance, bounds.left, bounds.right), y: source.position.y };
}

function getNextSkillCooldown(source, state) {
  const baseCooldown = source.cooldown + state.random.range(-0.35, 0.45);
  const mechanics = source.skillData?.base ?? {};
  if (source.skill !== "poison") return baseCooldown;
  const hpRatio = clamp(source.hp / source.maxHp, 0, 1);
  const lowScale = mechanics.cooldownLowHpScale ?? 0.48;
  const fullScale = mechanics.cooldownFullHpScale ?? 1;
  return Math.max(1.8, baseCooldown * (lowScale + (fullScale - lowScale) * hpRatio));
}

function getSkillMechanics(source, multiplier) {
  if (multiplier > 1 && source.skillData?.empowered) {
    return { ...source.skillData.empowered };
  }
  const base = source.skillData?.base ?? {};
  if (Object.keys(base).length > 0) return { ...base };
  return {};
}

function roundedPoint(point) {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}
