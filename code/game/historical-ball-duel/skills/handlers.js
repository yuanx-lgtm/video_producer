import {
  clamp,
  distance,
  drawSkillEffect,
  drawSkillWarning,
  normalizeVector,
} from "../../../component/index.js";

export const SKILL_HANDLERS = Object.freeze({
  slash: Object.freeze({
    resolve({ state, skill, audio, runtime }) {
      const { source, target, multiplier } = skill;
      const empowered = skill.empowered;
      const mechanics = skill.mechanics;
      audio.skill(skill);

      const slashRadius = mechanics.radius ?? (empowered ? 184 : 146);
      const hit = distance(source.position, target.position) < slashRadius + 16;
      state.effects.push(runtime.createEffect("slash", source.position.x, source.position.y, 0.46, source.accent, slashRadius, {
        angle: Math.atan2(target.position.y - source.position.y, target.position.x - source.position.x) - Math.PI * 0.7,
      }));
      if (hit) {
        runtime.damageFighter(state, target, mechanics.damage ?? 13 * multiplier, source, "skill:slash");
        runtime.impulseAway(target, source.position, mechanics.knockback ? mechanics.knockback * 2.6 : 310 * multiplier);
        runtime.gainEnergy(state, source, 17);
        state.shake = Math.max(state.shake, empowered ? 11 : 6);
      }
    },

    draw(context, skill, progress) {
      const angle = Math.atan2(skill.target.position.y - skill.source.position.y, skill.target.position.x - skill.source.position.x);
      const radius = skill.mechanics?.radius ?? (skill.empowered ? 184 : 146);
      drawSkillWarning(context, {
        x: skill.source.position.x,
        y: skill.source.position.y,
        radius,
        progress,
        color: skill.source.accent,
        label: skill.empowered ? "强" : "",
        lineWidth: skill.empowered ? 6 : 4,
      });
      drawSkillEffect(context, {
        x: skill.source.position.x,
        y: skill.source.position.y,
        radius: radius * 0.97,
        progress: 1 - progress * 0.45,
        color: skill.source.accent,
        type: "slash",
        empowered: skill.empowered,
        angle: angle - Math.PI * 0.7,
      });
    },
  }),

  bagua: Object.freeze({
    resolve({ state, skill, audio, runtime }) {
      const { source, mechanics, empowered } = skill;
      audio.skill(skill);
      const baguaRadius = mechanics.radius ?? (empowered ? 235 : 178);
      state.effects.push(runtime.createEffect("bagua", skill.targetPoint.x, skill.targetPoint.y, skill.active, source.accent, baguaRadius));
      state.shake = Math.max(state.shake, empowered ? 9 : 4);
    },

    update({ state, skill, dt, runtime }) {
      if (!skill.resolved || skill.time >= skill.warning + skill.active) return;
      applyBaguaPull(skill, dt);
      applyBaguaTickDamage(state, skill, runtime);
    },

    draw(context, skill, progress) {
      const radius = skill.mechanics?.radius ?? (skill.empowered ? 235 : 178);
      drawBagua(context, skill.targetPoint.x, skill.targetPoint.y, radius, progress);
    },
  }),

  charge: Object.freeze({
    onQueue({ state, skill, runtime }) {
      const source = skill.source;
      const target = skill.target;
      const dashDirection = normalizeVector({
        x: target.position.x - source.position.x,
        y: target.position.y - source.position.y,
      });
      source.charging = {
        direction: dashDirection,
        speed: Math.max(source.speed * 1.7, 390),
        time: Math.min(0.26, skill.warning * 0.58),
        damage: 0,
        wallBonusDamage: 0,
        sourceSkillId: null,
        preSkill: true,
      };
      state.effects.push(runtime.createEffect("charge", source.position.x, source.position.y, 0.28, source.accent, 118, {
        angle: Math.atan2(dashDirection.y, dashDirection.x),
        empowered: skill.empowered,
      }));
    },

    resolve({ state, skill, audio, runtime }) {
      const { source, target, mechanics, empowered, multiplier } = skill;
      audio.skill(skill);
      const direction = normalizeVector({
        x: target.position.x - source.position.x,
        y: target.position.y - source.position.y,
      });
      source.charging = {
        direction,
        speed: mechanics.chargeSpeed ?? (empowered ? 560 : 440),
        time: source.skillData?.activeMs ? source.skillData.activeMs / 1000 : empowered ? 0.58 : 0.48,
        damage: mechanics.damage ?? 14 * multiplier,
        wallBonusDamage: mechanics.wallBonusDamage ?? 8 * multiplier,
        sourceSkillId: `${state.frame}:${source.playerId}`,
      };
      state.effects.push(runtime.createEffect("charge", source.position.x, source.position.y, 0.56, source.accent, empowered ? 245 : 178, {
        angle: Math.atan2(direction.y, direction.x),
        empowered,
      }));
    },

    draw(context, skill, progress) {
      drawChargeLane(context, skill, progress);
    },
  }),

  assassin: Object.freeze({
    onQueue({ state, skill, runtime }) {
      const { source, target, mechanics, empowered } = skill;
      source.interruptedSkill = null;
      if (empowered || mechanics.blinkExecution) return;
      startAssassinBurst(state, source, target, mechanics, runtime, empowered);
    },

    resolve({ state, skill, audio, runtime }) {
      const { source, target, mechanics, empowered } = skill;
      audio.skill(skill);

      if (source.interruptedSkill === skill.type || source.hp <= 0 || target.hp <= 0) {
        state.effects.push(runtime.createEffect("smoke", source.position.x, source.position.y, 0.26, source.accent, 72));
        return;
      }

      const guaranteedHit = empowered || mechanics.blinkExecution;
      if (guaranteedHit) {
        blinkToAssassinHitZone(state, source, target, mechanics, runtime);
      }

      const hitRadius = mechanics.radius ?? (empowered ? 148 : 112);
      const hit = guaranteedHit || distance(source.position, target.position) < hitRadius + target.radius;
      const zoneResult = resolveAssassinZoneDamage(state, source, target, mechanics, {
        consume: hit,
        forceHit: empowered || mechanics.forceZoneHit,
        missMultiplier: mechanics.zoneMissMultiplier ?? 0.8,
        reason: "skill:assassin",
      });
      const baseDamage = mechanics.baseDamage ?? mechanics.damage ?? (empowered ? 31 : 24);
      const damage = baseDamage * zoneResult.multiplier;
      state.effects.push(runtime.createEffect("stab", source.position.x, source.position.y, 0.34, source.accent, hitRadius, {
        angle: Math.atan2(target.position.y - source.position.y, target.position.x - source.position.x),
        empowered,
        zoneHit: zoneResult.hit,
      }));

      if (hit) {
        runtime.damageFighter(state, target, damage, source, "skill:assassin", {
          ignoreAssassinZone: true,
        });
        runtime.impulseAway(target, source.position, mechanics.knockback ?? (empowered ? 180 : 90));
        runtime.gainEnergy(state, source, empowered ? 0 : 20);
        state.shake = Math.max(state.shake, empowered ? 15 : 7);
        runtime.emit(state, "skill:hit", {
          skill: "assassin",
          sourceId: source.playerId,
          targetId: target.playerId,
          damage: round(damage),
          zoneHit: zoneResult.hit,
          zoneMultiplier: round(zoneResult.multiplier),
          empowered,
        });
      }
    },

    draw(context, skill, progress) {
      const from = skill.source.position;
      const to = skill.target.position;
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const length = Math.min(360, distance(from, to));
      const zone = skill.target.assassinHitZone;
      context.save();
      if (zone?.sourceId === skill.source.playerId) {
        drawAssassinHitZone(context, skill.target, zone, progress);
      }
      context.translate(from.x, from.y);
      context.rotate(angle);
      context.globalAlpha *= skill.empowered ? 1 : 0.82;
      context.lineWidth = skill.empowered ? 7 : 5;
      context.beginPath();
      context.moveTo(0, -10);
      context.quadraticCurveTo(length * 0.48 * progress, -34, length * progress, 0);
      context.quadraticCurveTo(length * 0.48 * progress, 34, 0, 10);
      context.closePath();
      context.fill();
      context.globalAlpha *= 1.35;
      context.stroke();
      context.beginPath();
      context.moveTo(length * progress, 0);
      context.lineTo(length * progress - 28, -18);
      context.moveTo(length * progress, 0);
      context.lineTo(length * progress - 28, 18);
      context.stroke();
      context.restore();
    },
  }),

  poison: Object.freeze({
    resolve({ state, skill, audio, runtime }) {
      const { source, mechanics, empowered } = skill;
      audio.skill(skill);
      const radius = mechanics.radius ?? (empowered ? 330 : 132);
      const duration = mechanics.duration ?? skill.active ?? 2.5;
      const field = {
        type: "poison",
        sourceId: source.playerId,
        source,
        x: skill.targetPoint.x,
        y: skill.targetPoint.y,
        radius,
        duration,
        age: 0,
        color: source.accent,
        mechanics,
        empowered,
        healAccumulator: 0,
        pulseSeed: (state.frame % 97) / 97,
      };
      state.effects.push(field);
      state.shake = Math.max(state.shake, empowered ? 8 : 3);
    },

    draw(context, skill, progress) {
      const radius = skill.mechanics?.radius ?? (skill.empowered ? 330 : 132);
      drawPoisonCloud(context, skill.targetPoint.x, skill.targetPoint.y, radius, progress, skill.empowered);
    },
  }),
});

export function updatePoisonFieldEffect(state, field, dt, runtime) {
  applyPoisonField(state, field, dt, runtime);
}

export function drawPoisonFieldEffect(context, field, progress) {
  drawPoisonCloud(context, field.x, field.y, field.radius, 1, field.empowered, progress, field.pulseSeed ?? 0);
}

export function updateAssassinHitZone(state, fighter, dt) {
  const source = findAssassinSource(state, fighter);
  if (!source || fighter.hp <= 0) {
    fighter.assassinHitZone = null;
    fighter.assassinHitZoneRefreshTimer = 0;
    return;
  }

  if (!fighter.assassinHitZone && fighter.assassinHitZoneRefreshTimer > 0) {
    fighter.assassinHitZoneRefreshTimer = Math.max(0, fighter.assassinHitZoneRefreshTimer - dt);
    if (fighter.assassinHitZoneRefreshTimer > 0) return;
  }

  if (!fighter.assassinHitZone) {
    createAssassinHitZone(state, fighter, source, getAssassinZoneMechanics(source), false);
    return;
  }

  const zone = fighter.assassinHitZone;
  if (zone.sourceId !== source.playerId) {
    createAssassinHitZone(state, fighter, source, getAssassinZoneMechanics(source), false);
  }
}

export function drawAssassinHitZone(context, fighter, zone, progress = 1) {
  const radius = fighter.radius + 34;
  const arc = zone.arc ?? Math.PI * 2 / 3;
  const alpha = 0.36;
  const start = zone.angle - arc / 2;
  const end = zone.angle + arc / 2;

  context.save();
  context.translate(fighter.position.x, fighter.position.y);
  context.globalAlpha *= alpha * clamp(progress + 0.15, 0.15, 1);
  context.fillStyle = zone.color ?? "#8ef5d0";
  context.strokeStyle = zone.color ?? "#8ef5d0";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(0, 0);
  context.arc(0, 0, radius, start, end);
  context.closePath();
  context.fill();
  context.globalAlpha *= 1.8;
  context.beginPath();
  context.arc(0, 0, radius, start, end);
  context.stroke();
  context.restore();
}

export function resolveAssassinZoneDamage(state, source, target, mechanics = null, options = {}) {
  if (!state || !source || !target || source.skill !== "assassin") {
    return { hit: false, multiplier: 1 };
  }

  const zoneMechanics = mechanics ?? getAssassinZoneMechanics(source);
  const zoneHit = Boolean(options.forceHit) || isInsideAssassinHitZone(source, target, zoneMechanics);
  const multiplier = zoneHit
    ? zoneMechanics.zoneHitMultiplier ?? 2
    : options.missMultiplier ?? 1;

  if (zoneHit && options.consume !== false) {
    clearAssassinHitZoneForRefresh(target, zoneMechanics);
  }

  if (multiplier !== 1) {
    state.effects.push({
      type: "assassin-zone-hit",
      x: target.position.x,
      y: target.position.y,
      duration: 0.28,
      color: source.accent,
      radius: target.radius + 58,
      age: 0,
      alpha: zoneHit ? 1 : 0.42,
    });
  }

  return { hit: zoneHit, multiplier };
}

function startAssassinBurst(state, source, target, mechanics, runtime, empowered) {
  const direction = normalizeVector({
    x: target.position.x - source.position.x,
    y: target.position.y - source.position.y,
  });
  source.speedBoost = mechanics.burstDuration ?? 0.5;
  source.speedBoostMultiplier = mechanics.burstMultiplier ?? (empowered ? 2.65 : 2.25);
  source.dodgeWindow = {
    remaining: mechanics.burstDuration ?? 0.5,
    chance: mechanics.dodgeChance ?? 0.6,
  };
  source.activeChase = {
    speedMultiplier: mechanics.chaseSpeedMultiplier ?? (empowered ? 1.95 : 1.72),
    attackMultiplier: 1,
    interruptOnDamage: mechanics.interruptOnDamage !== false,
  };
  source.chaseTimer = Math.max(source.chaseTimer, mechanics.chaseDuration ?? 1.35);
  source.velocity.x += direction.x * source.speed * 1.2;
  source.velocity.y += direction.y * source.speed * 1.2;
  source.interruptedSkill = null;
  state.effects.push(runtime.createEffect("afterimage", source.position.x, source.position.y, 0.5, source.accent, 110, { empowered }));
  runtime.emit(state, "skill:buff", {
    sourceId: source.playerId,
    targetId: target.playerId,
    skill: "assassin",
    buff: "burst-track",
    duration: 0.5,
    speedMultiplier: round(mechanics.burstMultiplier ?? source.speedBoostMultiplier),
    empowered,
  });
}

function blinkToAssassinHitZone(state, source, target, mechanics, runtime) {
  const zone = target.assassinHitZone;
  const approach = zone?.sourceId === source.playerId
    ? { x: Math.cos(zone.angle), y: Math.sin(zone.angle) }
    : normalizeVector({
        x: source.position.x - target.position.x,
        y: source.position.y - target.position.y,
      });
  const behindDistance = mechanics.blinkBehindDistance ?? 62;
  source.position.x = clamp(target.position.x + approach.x * behindDistance, state.arena.left + source.radius, state.arena.right - source.radius);
  source.position.y = clamp(target.position.y + approach.y * behindDistance, state.arena.top + source.radius, state.arena.bottom - source.radius);
  source.velocity.x = -approach.x * source.speed * 0.35;
  source.velocity.y = -approach.y * source.speed * 0.35;
  state.effects.push(runtime.createEffect("blink", source.position.x, source.position.y, 0.38, source.accent, 150, { empowered: true }));
  runtime.emit(state, "skill:blink", {
    sourceId: source.playerId,
    targetId: target.playerId,
    baseDamage: round(mechanics.baseDamage ?? 31),
    behind: true,
  });
}

function createAssassinHitZone(state, target, source, mechanics, empowered) {
  const sourceAngle = Math.atan2(source.position.y - target.position.y, source.position.x - target.position.x);
  const angle = mechanics.forceZoneHit
    ? sourceAngle
    : sourceAngle + state.random.range(-Math.PI * 0.85, Math.PI * 0.85);
  target.assassinHitZone = {
    sourceId: source.playerId,
    angle,
    arc: mechanics.hitZoneArc ?? Math.PI * 2 / 3,
    duration: mechanics.hitZoneDuration ?? 2.2,
    refreshDelay: mechanics.hitZoneRefreshDelay ?? 1,
    color: source.accent,
    empowered,
  };
  target.assassinHitZoneRefreshTimer = 0;
}

function clearAssassinHitZoneForRefresh(target, mechanics) {
  const zone = target.assassinHitZone;
  target.assassinHitZone = null;
  target.assassinHitZoneRefreshTimer = zone?.refreshDelay ?? mechanics.hitZoneRefreshDelay ?? 1;
}

function isInsideAssassinHitZone(source, target, mechanics) {
  const zone = target.assassinHitZone;
  if (!zone || zone.sourceId !== source.playerId) return false;
  const angleToSource = Math.atan2(source.position.y - target.position.y, source.position.x - target.position.x);
  const delta = Math.abs(wrapAngle(angleToSource - zone.angle));
  return delta <= (zone.arc ?? mechanics.hitZoneArc ?? Math.PI * 2 / 3) / 2;
}

function findAssassinSource(state, target) {
  return state.fighters.find((fighter) => fighter !== target && fighter.hp > 0 && fighter.skill === "assassin") ?? null;
}

function getAssassinZoneMechanics(source) {
  return source.skillData?.base ?? {};
}

function wrapAngle(angle) {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= Math.PI * 2;
  while (wrapped < -Math.PI) wrapped += Math.PI * 2;
  return wrapped;
}

function applyPoisonField(state, field, dt, runtime) {
  const source = field.source;
  const mechanics = field.mechanics;
  for (const fighter of state.fighters) {
    if (fighter.hp <= 0) continue;
    const inside = distance(fighter.position, field) <= field.radius + fighter.radius * 0.25;
    if (!inside) continue;

    if (fighter === source) {
      const healPerSecond = mechanics.healPerSecond ?? 6;
      const before = fighter.hp;
      fighter.hp = clamp(fighter.hp + healPerSecond * dt, 0, fighter.maxHp);
      if (Math.floor(before) !== Math.floor(fighter.hp)) {
        runtime.emit(state, "skill:heal", {
          sourceId: source.playerId,
          amount: round(fighter.hp - before),
          sourceHp: round(fighter.hp),
        });
      }
      continue;
    }

    const previousPoison = fighter.poisoned;
    fighter.poisoned = {
      sourceId: source.playerId,
      remaining: mechanics.poisonDuration ?? 2.5,
      tickInterval: mechanics.poisonTickInterval ?? 1,
      nextTick: Math.min(fighter.poisoned?.nextTick ?? mechanics.poisonTickInterval ?? 1, mechanics.poisonTickInterval ?? 1),
      damage: mechanics.poisonDamage ?? 5,
    };
    if (!previousPoison || previousPoison.sourceId !== source.playerId || previousPoison.remaining <= 0) {
      runtime.emit(state, "skill:poison-reset", {
        sourceId: source.playerId,
        targetId: fighter.playerId,
        remaining: round(fighter.poisoned.remaining),
      });
    }
  }
}

function drawPoisonCloud(context, x, y, radius, progress, empowered, ageProgress = 0, seed = 0) {
  const pulse = Math.sin((ageProgress * 5.2 + seed) * Math.PI * 2);
  const rotation = ageProgress * Math.PI * (empowered ? 1.35 : 0.95) + seed * Math.PI * 2;
  const visibleRadius = radius * progress;
  const innerColor = empowered ? "rgba(236, 255, 143, 0.22)" : "rgba(203, 255, 126, 0.18)";
  const midColor = empowered ? "rgba(74, 230, 130, 0.18)" : "rgba(57, 194, 111, 0.15)";
  const edgeColor = empowered ? "rgba(20, 103, 76, 0)" : "rgba(17, 86, 61, 0)";

  context.save();
  context.globalCompositeOperation = "lighter";
  context.globalAlpha *= empowered ? 0.78 : 0.66;
  const gradient = context.createRadialGradient(x, y, visibleRadius * 0.1, x, y, visibleRadius);
  gradient.addColorStop(0, innerColor);
  gradient.addColorStop(0.42, midColor);
  gradient.addColorStop(1, edgeColor);
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(x, y, visibleRadius * (0.98 + pulse * 0.025), 0, Math.PI * 2);
  context.fill();

  context.translate(x, y);
  context.rotate(rotation);
  context.strokeStyle = empowered ? "#e9ff88" : "#b7f36a";
  context.lineCap = "round";
  for (let index = 0; index < 5; index += 1) {
    const ringRadius = visibleRadius * (0.34 + index * 0.14 + pulse * 0.012);
    const start = index * 1.13 + ageProgress * (index % 2 === 0 ? 2.1 : -1.7);
    const arcLength = Math.PI * (0.55 + index * 0.08);
    context.globalAlpha = (empowered ? 0.82 : 0.68) * (1 - index * 0.08);
    context.lineWidth = empowered ? 6 - index * 0.45 : 4.5 - index * 0.35;
    context.beginPath();
    context.arc(0, 0, ringRadius, start, start + arcLength);
    context.stroke();
  }

  context.globalAlpha = empowered ? 0.48 : 0.38;
  context.strokeStyle = empowered ? "#f7ffd2" : "#d9ff9e";
  context.lineWidth = empowered ? 3.4 : 2.6;
  for (let spoke = 0; spoke < 12; spoke += 1) {
    const angle = (Math.PI * 2 * spoke) / 12 - rotation * 0.6;
    const wobble = Math.sin(ageProgress * 9 + spoke * 1.7 + seed) * 8;
    const inner = visibleRadius * 0.18;
    const outer = visibleRadius * (0.82 + wobble / Math.max(visibleRadius, 1));
    context.beginPath();
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    context.lineTo(Math.cos(angle + 0.08) * outer, Math.sin(angle + 0.08) * outer);
    context.stroke();
  }

  context.globalAlpha = empowered ? 0.5 : 0.36;
  context.fillStyle = empowered ? "#f0ff8c" : "#b7f36a";
  for (let mote = 0; mote < 18; mote += 1) {
    const angle = seed * 6.28 + mote * 2.399 + ageProgress * (mote % 2 === 0 ? 1.5 : -1.1);
    const orbit = visibleRadius * (0.2 + ((mote * 37) % 70) / 100);
    const moteRadius = empowered ? 2.8 + (mote % 3) : 2 + (mote % 2);
    context.beginPath();
    context.arc(Math.cos(angle) * orbit, Math.sin(angle) * orbit, moteRadius, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function applyBaguaPull(skill, dt) {
  const target = skill.target;
  const radius = skill.mechanics.radius ?? (skill.empowered ? 235 : 178);
  const gap = distance(target.position, skill.targetPoint);
  if (gap > radius) return;
  const pull = normalizeVector({
    x: skill.targetPoint.x - target.position.x,
    y: skill.targetPoint.y - target.position.y,
  });
  const force = (skill.mechanics.pullStrength ? skill.mechanics.pullStrength * 3.1 : skill.empowered ? 860 : 520) * (1 - gap / radius);
  target.velocity.x += pull.x * force * dt;
  target.velocity.y += pull.y * force * dt;
}

function applyBaguaTickDamage(state, skill, runtime) {
  const interval = skill.mechanics.tickInterval ?? 0.6;
  if (skill.time < skill.nextTickAt) return;
  skill.nextTickAt = skill.time + interval;

  const target = skill.target;
  const radius = skill.mechanics.radius ?? (skill.empowered ? 235 : 178);
  if (distance(target.position, skill.targetPoint) > radius) return;

  runtime.damageFighter(state, target, skill.mechanics.damage ?? 6, skill.source, "skill:bagua-tick", {
    ignoreInvuln: true,
  });
  runtime.gainEnergy(state, skill.source, 6);
}

function drawBagua(context, x, y, radius, progress) {
  context.lineCap = "round";
  context.beginPath();
  context.arc(x, y, radius * progress, 0, Math.PI * 2);
  context.stroke();
  for (let index = 0; index < 8; index += 1) {
    const angle = (Math.PI * 2 * index) / 8 + progress * 0.35;
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * radius * 0.28, y + Math.sin(angle) * radius * 0.28);
    context.lineTo(x + Math.cos(angle) * radius * progress, y + Math.sin(angle) * radius * progress);
    context.stroke();
    if (progress > 0.35) {
      const markRadius = radius * progress * 0.78;
      context.save();
      context.translate(x + Math.cos(angle) * markRadius, y + Math.sin(angle) * markRadius);
      context.rotate(angle + Math.PI / 2);
      context.beginPath();
      context.moveTo(-9, -6);
      context.lineTo(9, -6);
      context.moveTo(-9, 0);
      context.lineTo(3, 0);
      context.moveTo(-9, 6);
      context.lineTo(9, 6);
      context.stroke();
      context.restore();
    }
  }
}

function drawChargeLane(context, skill, progress) {
  const from = skill.source.position;
  const to = skill.targetPoint;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.min(340, distance(from, to) + 110);
  const width = (skill.empowered ? 92 : 64) * (0.6 + progress * 0.4);

  context.save();
  context.translate(from.x, from.y);
  context.rotate(angle);
  context.fillStyle = skill.source.accent;
  context.globalAlpha *= skill.empowered ? 0.32 : 0.22;
  context.beginPath();
  context.moveTo(24, -width * 0.5);
  context.lineTo(length, 0);
  context.lineTo(24, width * 0.5);
  context.closePath();
  context.fill();
  context.globalAlpha *= 2.2;
  context.strokeStyle = skill.source.accent;
  context.lineWidth = skill.empowered ? 7 : 5;
  context.beginPath();
  context.moveTo(18, 0);
  context.lineTo(length, 0);
  context.stroke();
  for (let i = 0; i < 3; i += 1) {
    const x = 62 + i * 58 + progress * 24;
    context.beginPath();
    context.moveTo(x, -width * 0.34);
    context.lineTo(x + 34, 0);
    context.lineTo(x, width * 0.34);
    context.stroke();
  }
  context.restore();
}
