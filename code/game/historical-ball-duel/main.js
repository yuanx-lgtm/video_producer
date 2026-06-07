import {
  clamp,
  createArenaBounds,
  createScoreTimer,
  createSeededRandom,
  distance,
  normalizeVector,
  updateScoreTimer,
} from "../../component/index.js";
import { CHARACTER_LIST, DUEL_RULES } from "./character-registry.js";
import {
  resolveAssassinZoneDamage,
  updateAssassinHitZone,
  updatePoisonFieldEffect,
} from "./skills/handlers.js";
import { renderGame } from "./renderer.js";
import { updateSkills } from "./skill-scheduler.js";

const WIDTH = 720;
const HEIGHT = 1280;
const FIXED_STEP = 1 / 60;
const MAX_ACCUMULATED = 0.08;
const EMPOWER_MULTIPLIER = DUEL_RULES.empoweredSkillMultiplier;
const MOVEMENT_SPEED_MULTIPLIER = 1.2;
const WALL_RESTITUTION = 0.78;
const WALL_MIN_REBOUND_SPEED = 180;

const AUDIO_FALLBACK = {
  hit() {},
  skill() {},
  end() {},
};

const SKILL_RUNTIME = Object.freeze({
  createEffect,
  damageFighter,
  emit,
  gainEnergy,
  impulseAway,
});

const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(window.location.search);

window.__GAME_READY__ = false;
window.__GAME_COMPLETE__ = false;
window.__GAME_TELEMETRY__ = {
  status: "booting",
  elapsed: 0,
  duration: 60,
  endReason: null,
  winner: null,
  score: {},
  events: [],
  summary: "Booting historical-ball-duel.",
};
window.getGameSnapshot = () => structuredCloneSafe(window.__GAME_TELEMETRY__);

bootstrap();

async function bootstrap() {
  const audioContract = await loadAudio();
  const game = createGame({
    canvas,
    characterContract: CHARACTER_LIST,
    audio: audioContract,
    params,
  });
  window.historicalBallDuel = game;
  game.start();
}

async function loadAudio() {
  try {
    const module = await import("./audio.js");
    const contract = module.createAudio?.() ?? module.createAudioController?.() ?? module.audio ?? module.default ?? {};
    return createAudioAdapter(contract);
  } catch {
    return AUDIO_FALLBACK;
  }
}

function createAudioAdapter(contract = {}) {
  let unlockInstalled = false;

  function tryStartAudio() {
    contract.unlockAudio?.().catch?.(() => {});
  }

  function installUnlockRetry() {
    if (unlockInstalled || typeof window === "undefined") return;
    unlockInstalled = true;
    const retry = () => tryStartAudio();
    for (const eventName of ["pointerdown", "touchstart", "keydown", "mousedown"]) {
      window.addEventListener(eventName, retry, { passive: true });
    }
    window.addEventListener("focus", retry, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) retry();
    });
  }

  return {
    init() {
      contract.init?.();
      installUnlockRetry();
      tryStartAudio();
      requestAnimationFrame(tryStartAudio);
    },
    hit(event = {}) {
      tryStartAudio();
      if (event.type === "wall-slam") {
        contract.playWallSlam?.(1.1);
        return;
      }
      contract.playCollision?.(0.9);
    },
    skill(skill = {}) {
      tryStartAudio();
      if (skill.type === "poison") {
        contract.playPoison?.(skill.empowered ? 1.25 : 0.95) ?? contract.playSkill?.(0.85);
        return;
      }
      if (skill.type === "assassin" && skill.empowered) {
        contract.playBlink?.(1.25) ?? contract.playEmpoweredSkill?.(1.15);
        return;
      }
      if (skill.empowered) {
        contract.playEmpoweredSkill?.(1.15);
        return;
      }
      contract.playSkill?.(0.92);
    },
    end(event = {}) {
      tryStartAudio();
      contract.playEnd?.(event.reason === "ko" ? 1.1 : 0.9);
    },
  };
}

function createGame({ characterContract, audio, params }) {
  const seed = params.get("seed") || "historical-ball-duel";
  const duration = clamp(readNumberParam(params, "duration", 60), 45, 60);
  const random = createSeededRandom(seed);
  const arena = createArenaBounds({ left: 62, top: 342, right: 658, bottom: 938 });
  const timer = createScoreTimer(duration);
  const telemetry = [];
  const characters = normalizeCharacterContract(characterContract);
  const fighters = createFighters(characters, random, params, arena);
  const state = {
    seed,
    duration,
    random,
    arena,
    timer,
    fighters,
    activeSkills: [],
    effects: [],
    telemetry,
    pendingExternalEvents: [],
    ended: false,
    endEventEmitted: false,
    settlementRendered: false,
    settlementFlushQueued: false,
    winner: null,
    reason: null,
    shake: 0,
    freeze: 0,
    frame: 0,
  };
  let running = false;
  let lastTime = 0;
  let accumulator = 0;

  emit(state, "game:start", {
    seed,
    duration,
    fighters: fighters.map(publicFighter),
  });
  updateTelemetrySnapshot(state, "ready");
  window.__GAME_READY__ = true;

  function start() {
    if (running) return;
    running = true;
    audio.init?.();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function loop(now) {
    if (!running) return;
    const elapsed = Math.min(MAX_ACCUMULATED, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += elapsed;

    while (accumulator >= FIXED_STEP) {
      updateGame(state, FIXED_STEP, audio);
      accumulator -= FIXED_STEP;
    }

    renderGame(ctx, state, {
      width: WIDTH,
      height: HEIGHT,
      onSettlementRendered: flushSettlementEvents,
    });
    requestAnimationFrame(loop);
  }

  return {
    start,
    state,
    getTelemetry: () => telemetry.slice(),
    stop: () => {
      running = false;
    },
  };
}

function readNumberParam(searchParams, key, fallback) {
  const value = Number(searchParams.get(key));
  return Number.isFinite(value) ? value : fallback;
}

function normalizeCharacterContract(contract) {
  if (!Array.isArray(contract)) return CHARACTER_LIST;
  return contract.map((character, index) => {
    const fallback = CHARACTER_LIST[index % CHARACTER_LIST.length];
    return {
      ...fallback,
      id: character.id ?? fallback.id,
      label: character.label ?? fallback.label,
      name: character.displayName ?? character.name ?? fallback.displayName ?? fallback.name,
      color: character.color ?? fallback.color,
      accent: character.accent ?? character.accentColor ?? fallback.accentColor ?? fallback.accent,
      skill: character.skill?.kind ?? fallback.skill?.kind,
      skillData: character.skill,
      speed: (character.speed ?? character.movement?.speed ?? fallback.movement?.speed ?? 160) * MOVEMENT_SPEED_MULTIPLIER,
      aggression: character.movement?.aggression ?? fallback.movement?.aggression ?? 0.72,
      radius: character.radius ?? fallback.radius ?? 42,
      cooldown: character.cooldown ?? (character.skill?.cooldownMs ? character.skill.cooldownMs / 1000 : 5),
      collisionDamage: (character.collision?.damage ?? fallback.collision?.damage ?? DUEL_RULES.collisionDamage) * 0.58,
      collisionEnergyGain: character.collision?.energyGain ?? fallback.collision?.energyGain ?? DUEL_RULES.collisionEnergyGain,
      collisionKnockback: character.collision?.knockback ?? fallback.collision?.knockback ?? 165,
      maxHealth: character.maxHealth ?? fallback.maxHealth ?? DUEL_RULES.maxHealth,
      maxEnergy: character.maxEnergy ?? fallback.maxEnergy ?? DUEL_RULES.maxEnergy,
      empowerEnergyThreshold:
        character.empowerEnergyThreshold
        ?? fallback.empowerEnergyThreshold
        ?? character.maxEnergy
        ?? fallback.maxEnergy
        ?? DUEL_RULES.maxEnergy,
    };
  });
}

function createFighters(characters, random, params, arena) {
  const requested = [params.get("p1"), params.get("p2")].filter(Boolean);
  const selected = [];

  for (const id of requested) {
    const found = characters.find((character) => character.id === id || character.label === id);
    if (found && !selected.includes(found)) selected.push(found);
  }

  while (selected.length < 2) {
    const candidate = random.pick(characters);
    if (candidate && !selected.includes(candidate)) selected.push(candidate);
  }

  const spawnY = random.range(arena.top + 160, arena.bottom - 160);
  const fighters = selected.slice(0, 2).map((character, index) => {
    const side = index === 0 ? -1 : 1;
    const x = index === 0 ? arena.left + 150 : arena.right - 150;
    const y = clamp(spawnY + random.range(-180, 180) * side, arena.top + 90, arena.bottom - 90);
    return {
      ...character,
      playerId: `p${index + 1}`,
      position: { x, y },
      velocity: { x: 0, y: 0 },
      radius: character.radius ?? 42,
      hp: character.maxHealth ?? 100,
      maxHp: character.maxHealth ?? 100,
      energy: random.int(6, 16),
      maxEnergy: character.maxEnergy ?? 100,
      empowerEnergyThreshold: Math.min(character.empowerEnergyThreshold ?? character.maxEnergy ?? 100, character.maxEnergy ?? 100),
      empowered: false,
      skillCooldown: random.range(1.5, 2.5),
      hitCooldown: 0,
      invuln: 0,
      charging: null,
      speedBoost: 0,
      speedBoostMultiplier: 1,
      dodgeWindow: null,
      chaseTimer: 0,
      chaseCooldown: 0,
      activeChase: null,
      pendingChaseSkill: null,
      attackMultiplier: 1,
      lowHpPulse: 0,
      poisoned: null,
      assassinHitZone: null,
      assassinHitZoneRefreshTimer: 0,
      interruptedSkill: null,
    };
  });

  const [a, b] = fighters;
  setOpeningVelocity(a, b, random);
  setOpeningVelocity(b, a, random);
  return fighters;
}

function updateGame(state, dt, audio) {
  state.frame += 1;
  if (state.ended) {
    state.freeze = Math.max(0, state.freeze - dt);
    state.effects = state.effects.filter((effect) => updateEffect(effect, dt, state));
    return;
  }

  updateScoreTimer(state.timer, dt);
  for (const fighter of state.fighters) {
    fighter.skillCooldown = Math.max(0, fighter.skillCooldown - dt);
    fighter.hitCooldown = Math.max(0, fighter.hitCooldown - dt);
    fighter.invuln = Math.max(0, fighter.invuln - dt);
    fighter.speedBoost = Math.max(0, fighter.speedBoost - dt);
    if (fighter.dodgeWindow) {
      fighter.dodgeWindow.remaining = Math.max(0, fighter.dodgeWindow.remaining - dt);
      if (fighter.dodgeWindow.remaining === 0) fighter.dodgeWindow = null;
    }
    fighter.chaseTimer = Math.max(0, fighter.chaseTimer - dt);
    fighter.chaseCooldown = Math.max(0, fighter.chaseCooldown - dt);
    updateAssassinHitZone(state, fighter, dt);
    if (fighter.speedBoost === 0) fighter.speedBoostMultiplier = 1;
    if (fighter.chaseTimer === 0) {
      fighter.activeChase = null;
      fighter.pendingChaseSkill = null;
    }
    fighter.attackMultiplier = fighter.chaseTimer > 0 ? fighter.activeChase?.attackMultiplier ?? 0.5 : 1;
    fighter.lowHpPulse += dt;
  }

  updateAiAndMovement(state, dt);
  updateSkills(state, dt, audio, SKILL_RUNTIME, {
    empowerMultiplier: EMPOWER_MULTIPLIER,
  });
  updateStatusEffects(state, dt);
  resolveCollisions(state, audio);
  resolveArenaWalls(state, audio);
  state.effects = state.effects.filter((effect) => updateEffect(effect, dt, state));
  state.shake = Math.max(0, state.shake - dt * 18);

  const defeated = state.fighters.find((fighter) => fighter.hp <= 0);
  if (defeated) {
    endGame(state, "ko", audio);
  } else if (state.timer.complete) {
    endGame(state, "timeout", audio);
  }
}

function updateAiAndMovement(state, dt) {
  const [a, b] = state.fighters;
  steerFighter(a, b, dt);
  steerFighter(b, a, dt);
  moveFighter(a, dt);
  moveFighter(b, dt);
}

function steerFighter(fighter, target, dt) {
  if (fighter.charging || fighter.hp <= 0) return;
  const speedBoost = fighter.speedBoost > 0 ? fighter.speedBoostMultiplier : 1;
  const chaseBoost = fighter.chaseTimer > 0 ? fighter.activeChase?.speedMultiplier ?? 1 : 1;
  const boost = speedBoost * chaseBoost;

  if (fighter.chaseTimer > 0) {
    const toward = normalizeVector({
      x: target.position.x - fighter.position.x,
      y: target.position.y - fighter.position.y,
    });
    const desiredSpeed = fighter.speed * boost;
    const acceleration = fighter.speed * (fighter.aggression ?? 0.72) * 3.6;
    fighter.velocity.x += (toward.x * desiredSpeed - fighter.velocity.x) * Math.min(1, acceleration * dt / Math.max(1, fighter.speed));
    fighter.velocity.y += (toward.y * desiredSpeed - fighter.velocity.y) * Math.min(1, acceleration * dt / Math.max(1, fighter.speed));
  }

  const maxSpeed = fighter.speed * boost * 1.45;
  const currentSpeed = Math.hypot(fighter.velocity.x, fighter.velocity.y);
  if (currentSpeed > maxSpeed) {
    fighter.velocity.x = (fighter.velocity.x / currentSpeed) * maxSpeed;
    fighter.velocity.y = (fighter.velocity.y / currentSpeed) * maxSpeed;
  }
}

function moveFighter(fighter, dt) {
  if (fighter.charging) {
    fighter.charging.time -= dt;
    fighter.velocity.x = fighter.charging.direction.x * fighter.charging.speed;
    fighter.velocity.y = fighter.charging.direction.y * fighter.charging.speed;
    if (fighter.charging.time <= 0) fighter.charging = null;
  }

  fighter.position.x += fighter.velocity.x * dt;
  fighter.position.y += fighter.velocity.y * dt;
}

function updateStatusEffects(state, dt) {
  for (const fighter of state.fighters) {
    if (!fighter.poisoned || fighter.hp <= 0) continue;
    fighter.poisoned.remaining = Math.max(0, fighter.poisoned.remaining - dt);
    fighter.poisoned.nextTick -= dt;
    if (fighter.poisoned.nextTick <= 0) {
      const source = state.fighters.find((candidate) => candidate.playerId === fighter.poisoned.sourceId);
      if (source) {
        damageFighter(state, fighter, fighter.poisoned.damage, source, "status:poison", {
          ignoreInvuln: true,
          ignoreDodge: true,
        });
        gainEnergy(state, source, 5);
        gainEnergy(state, fighter, 5);
      }
      fighter.poisoned.nextTick += fighter.poisoned.tickInterval;
    }
    if (fighter.poisoned.remaining <= 0) {
      emit(state, "skill:poison-end", {
        targetId: fighter.playerId,
      });
      fighter.poisoned = null;
    }
  }
}

function resolveCollisions(state, audio) {
  const [a, b] = state.fighters;
  const gap = distance(a.position, b.position);
  const minGap = a.radius + b.radius;
  if (gap <= 0 || gap >= minGap) return;

  const normal = normalizeVector({ x: b.position.x - a.position.x, y: b.position.y - a.position.y });
  const overlap = minGap - gap;
  a.position.x -= normal.x * overlap * 0.5;
  a.position.y -= normal.y * overlap * 0.5;
  b.position.x += normal.x * overlap * 0.5;
  b.position.y += normal.y * overlap * 0.5;
  applyMutualBounce(a, b, normal);

  if (a.hitCooldown === 0 && b.hitCooldown === 0) {
    damageFighter(state, a, b.collisionDamage, b, "collision");
    damageFighter(state, b, a.collisionDamage, a, "collision");
    gainEnergy(state, a, a.collisionEnergyGain);
    gainEnergy(state, b, b.collisionEnergyGain);
    a.hitCooldown = 0.34;
    b.hitCooldown = 0.34;
    state.effects.push(createEffect("spark", (a.position.x + b.position.x) / 2, (a.position.y + b.position.y) / 2, 0.28, "#fff1a8", 50));
    state.shake = Math.max(state.shake, 5);
    audio.hit({ type: "collision", sourceId: a.playerId, targetId: b.playerId });
    emit(state, "combat:collision", {
      a: a.playerId,
      b: b.playerId,
      damage: round((a.collisionDamage + b.collisionDamage) / 2),
      elapsed: round(state.timer.elapsed),
    });
  }

  for (const source of [a, b]) {
    const target = source === a ? b : a;
    if (source.charging?.preSkill) continue;
    if (!source.charging || source.charging.sourceSkillId === target.lastChargeHit) continue;
    damageFighter(state, target, source.charging.damage, source, "skill:charge");
    impulseAway(target, source.position, 360 + source.charging.damage * 18);
    target.lastChargeHit = source.charging.sourceSkillId;
    gainEnergy(state, source, 22);
    state.effects.push(createEffect("impact", target.position.x, target.position.y, 0.36, source.accent, 88));
    state.shake = Math.max(state.shake, source.charging.damage > 20 ? 14 : 8);
    emit(state, "skill:hit", {
      skill: "charge",
      sourceId: source.playerId,
      targetId: target.playerId,
      damage: round(source.charging.damage),
    });
  }
}

function applyMutualBounce(a, b, normal) {
  const tangent = { x: -normal.y, y: normal.x };
  const aNormal = a.velocity.x * normal.x + a.velocity.y * normal.y;
  const bNormal = b.velocity.x * normal.x + b.velocity.y * normal.y;
  const aTangent = a.velocity.x * tangent.x + a.velocity.y * tangent.y;
  const bTangent = b.velocity.x * tangent.x + b.velocity.y * tangent.y;
  const centerNormal = (aNormal + bNormal) * 0.5;
  const closingSpeed = Math.max(0, aNormal - bNormal);
  const bounceSpeed = Math.max(
    260,
    closingSpeed * 0.82 + (a.collisionKnockback + b.collisionKnockback) * 0.72,
  );
  const aNextNormal = centerNormal - bounceSpeed * 0.5;
  const bNextNormal = centerNormal + bounceSpeed * 0.5;
  const tangentDamping = 0.82;

  a.velocity.x = normal.x * aNextNormal + tangent.x * aTangent * tangentDamping;
  a.velocity.y = normal.y * aNextNormal + tangent.y * aTangent * tangentDamping;
  b.velocity.x = normal.x * bNextNormal + tangent.x * bTangent * tangentDamping;
  b.velocity.y = normal.y * bNextNormal + tangent.y * bTangent * tangentDamping;
}

function resolveArenaWalls(state, audio) {
  for (const fighter of state.fighters) {
    const before = { x: fighter.position.x, y: fighter.position.y };
    const clampedX = clamp(fighter.position.x, state.arena.left + fighter.radius, state.arena.right - fighter.radius);
    const clampedY = clamp(fighter.position.y, state.arena.top + fighter.radius, state.arena.bottom - fighter.radius);
    const hitWall = clampedX !== fighter.position.x || clampedY !== fighter.position.y;
    fighter.position.x = clampedX;
    fighter.position.y = clampedY;

    if (!hitWall) continue;
    if (clampedX !== before.x) {
      const direction = clampedX <= state.arena.left + fighter.radius ? 1 : -1;
      fighter.velocity.x = direction * Math.max(Math.abs(fighter.velocity.x) * WALL_RESTITUTION, WALL_MIN_REBOUND_SPEED);
    }
    if (clampedY !== before.y) {
      const direction = clampedY <= state.arena.top + fighter.radius ? 1 : -1;
      fighter.velocity.y = direction * Math.max(Math.abs(fighter.velocity.y) * WALL_RESTITUTION, WALL_MIN_REBOUND_SPEED);
    }
    state.effects.push(createEffect("wall", fighter.position.x, fighter.position.y, 0.24, fighter.accent, 56));

    if (fighter.charging) {
      if (fighter.charging.preSkill) {
        fighter.charging = null;
        continue;
      }
      const target = state.fighters.find((candidate) => candidate !== fighter);
      if (target && distance(fighter.position, target.position) < fighter.radius + target.radius + 55) {
        damageFighter(state, target, fighter.charging.wallBonusDamage, fighter, "wall-slam");
        gainEnergy(state, fighter, 9);
        state.shake = Math.max(state.shake, 13);
        audio.hit({ type: "wall-slam", sourceId: fighter.playerId, targetId: target.playerId });
        emit(state, "skill:wall-slam", {
          sourceId: fighter.playerId,
          targetId: target.playerId,
          damage: round(fighter.charging.wallBonusDamage),
        });
      }
      fighter.charging = null;
    }
  }
}

function damageFighter(state, target, amount, source, reason, options = {}) {
  if ((!options.ignoreInvuln && target.invuln > 0) || target.hp <= 0 || state.ended) return;
  const dodgeChance = target.dodgeWindow?.chance ?? 0;
  if (!options.ignoreDodge && dodgeChance > 0 && reason !== "status:poison" && state.random() < dodgeChance) {
    target.invuln = Math.max(target.invuln, 0.16);
    target.velocity.x *= 1.18;
    target.velocity.y *= 1.18;
    state.effects.push(createEffect("dodge", target.position.x, target.position.y, 0.28, target.accent, 86));
    emit(state, "combat:dodge", {
      sourceId: source.playerId,
      targetId: target.playerId,
      reason,
      chance: round(dodgeChance),
    });
    return;
  }

  const zoneResult = options.ignoreAssassinZone
    ? { hit: false, multiplier: 1 }
    : resolveAssassinZoneDamage(state, source, target, null, {
        consume: true,
        missMultiplier: 1,
        reason,
      });
  const damage = round(amount * (source.attackMultiplier ?? 1) * zoneResult.multiplier);
  interruptDamageSensitiveSkill(state, target, source, reason, damage);
  target.hp = clamp(target.hp - damage, 0, target.maxHp);
  target.invuln = reason.startsWith("skill") || reason === "wall-slam" ? 0.1 : 0;
  emit(state, "combat:damage", {
    sourceId: source.playerId,
    targetId: target.playerId,
    reason,
    damage,
    assassinZoneHit: zoneResult.hit,
    assassinZoneMultiplier: round(zoneResult.multiplier),
    targetHp: round(target.hp),
  });
}

function interruptDamageSensitiveSkill(state, target, source, reason, damage) {
  if (damage <= 0 || !target.activeChase?.interruptOnDamage) return;
  if (target.speedBoost <= 0 && target.chaseTimer <= 0 && !target.pendingChaseSkill) return;
  target.speedBoost = 0;
  target.speedBoostMultiplier = 1;
  target.dodgeWindow = null;
  target.chaseTimer = 0;
  target.activeChase = null;
  target.pendingChaseSkill = null;
  target.interruptedSkill = target.skill;
  state.effects.push(createEffect("interrupt", target.position.x, target.position.y, 0.3, "#fff4d6", 78));
  emit(state, "skill:interrupt", {
    sourceId: source.playerId,
    targetId: target.playerId,
    skill: target.skill,
    reason,
  });
}

function gainEnergy(state, fighter, amount) {
  if (fighter.empowered) return;
  const threshold = fighter.empowerEnergyThreshold ?? fighter.maxEnergy;
  const previous = fighter.energy;
  fighter.energy = clamp(fighter.energy + amount, 0, fighter.maxEnergy);
  if (previous < threshold && fighter.energy >= threshold) {
    fighter.empowered = true;
    emit(state, "energy:full", {
      sourceId: fighter.playerId,
      label: fighter.label,
      threshold: round(threshold),
      energy: round(fighter.energy),
    });
  }
}

function impulseAway(target, origin, amount) {
  const direction = normalizeVector({
    x: target.position.x - origin.x,
    y: target.position.y - origin.y,
  });
  target.velocity.x += direction.x * amount;
  target.velocity.y += direction.y * amount;
}

function endGame(state, reason, audio) {
  if (state.ended) return;
  state.ended = true;
  state.reason = reason;
  state.freeze = 1.2;
  const [a, b] = state.fighters;
  state.winner = a.hp === b.hp ? (a.energy >= b.energy ? a : b) : a.hp > b.hp ? a : b;
  state.effects.push(createEffect("winner", state.winner.position.x, state.winner.position.y, 2.4, state.winner.accent, 360));
  state.shake = 0;
  audio.end({ winner: state.winner, reason });
  emit(state, "game:end", {
    winnerId: state.winner.playerId,
    winnerLabel: state.winner.label,
    winnerName: state.winner.name,
    reason,
    elapsed: round(state.timer.elapsed),
    remainingHp: Object.fromEntries(state.fighters.map((fighter) => [fighter.playerId, round(fighter.hp)])),
  }, { deferExternal: true });
}

function emit(state, type, payload = {}, options = {}) {
  const event = {
    type,
    game: "historical-ball-duel",
    frame: state.frame ?? 0,
    elapsed: round(state.timer?.elapsed ?? 0),
    payload,
  };
  if (options.deferExternal) {
    state.pendingExternalEvents.push(event);
    updateTelemetrySnapshot(state, "settlement");
    return event;
  }
  state.telemetry.push(event);
  updateTelemetrySnapshot(state, state.ended ? "settlement" : "running");
  publishTelemetryEvent(event);
  return event;
}

function publishTelemetryEvent(event) {
  window.dispatchEvent(new CustomEvent("historical-ball-duel:telemetry", { detail: event }));
  window.postMessage(event, "*");
  if (event.type === "game:end") {
    window.dispatchEvent(new CustomEvent("game:end", { detail: event }));
  }
  console.info(`[historical-ball-duel] ${event.type}`, event);
}

function flushSettlementEvents(state) {
  if (!state.ended || state.endEventEmitted || !state.settlementRendered) return;
  if (state.freeze > 0) return;
  if (!state.settlementFlushQueued) {
    state.settlementFlushQueued = true;
    requestAnimationFrame(() => {
      flushSettlementEvents(state);
    });
    return;
  }
  for (const event of state.pendingExternalEvents) {
    state.telemetry.push(event);
    publishTelemetryEvent(event);
  }
  state.pendingExternalEvents.length = 0;
  state.endEventEmitted = true;
  updateTelemetrySnapshot(state, "complete");
  window.__GAME_COMPLETE__ = true;
}

function updateTelemetrySnapshot(state, status = "running") {
  if (!state) return;
  const score = Object.fromEntries(
    (state.fighters ?? []).map((fighter) => [
      fighter.playerId,
      {
        id: fighter.id,
        label: fighter.label,
        hp: round(fighter.hp ?? 0),
        energy: round(fighter.energy ?? 0),
        empowerEnergyThreshold: round(fighter.empowerEnergyThreshold ?? fighter.maxEnergy ?? 0),
        empowered: Boolean(fighter.empowered),
        poisoned: fighter.poisoned
          ? {
              remaining: round(fighter.poisoned.remaining),
              damage: round(fighter.poisoned.damage),
            }
          : null,
        assassinHitZone: fighter.assassinHitZone
          ? {
              sourceId: fighter.assassinHitZone.sourceId,
              refreshTimer: 0,
            }
          : fighter.assassinHitZoneRefreshTimer > 0
            ? {
                sourceId: null,
                refreshTimer: round(fighter.assassinHitZoneRefreshTimer),
              }
            : null,
      },
    ]),
  );
  const winner = state.winner
    ? {
        playerId: state.winner.playerId,
        id: state.winner.id,
        label: state.winner.label,
        name: state.winner.name,
      }
    : null;

  window.__GAME_TELEMETRY__ = {
    status,
    elapsed: round(state.timer?.elapsed ?? 0),
    duration: state.duration,
    endReason: state.reason,
    winner,
    score,
    events: state.telemetry.slice(-80),
    summary: winner
      ? `${winner.label} wins by ${state.reason}.`
      : `${state.fighters.map((fighter) => `${fighter.label}:${Math.ceil(fighter.hp)}`).join(" vs ")} with ${Math.ceil(state.timer.remaining)}s left.`,
  };
}

function createEffect(type, x, y, duration, color, radius, extra = {}) {
  return { type, x, y, duration, color, radius, age: 0, alpha: 1, ...extra };
}

function updateEffect(effect, dt, state) {
  effect.age += dt;
  if (effect.type === "poison" && state && !state.ended) {
    updatePoisonFieldEffect(state, effect, dt, SKILL_RUNTIME);
  }
  return effect.age < effect.duration;
}

function publicFighter(fighter) {
  return {
    playerId: fighter.playerId,
    id: fighter.id,
    label: fighter.label,
    name: fighter.name,
    skill: fighter.skill,
  };
}

function setOpeningVelocity(fighter, target, random) {
  const toward = normalizeVector({
    x: target.position.x - fighter.position.x,
    y: target.position.y - fighter.position.y,
  });
  const jitter = random.range(-0.54, 0.54);
  const angle = Math.atan2(toward.y, toward.x) + jitter;
  const speed = fighter.speed * random.range(0.9, 1.12);
  fighter.velocity.x = Math.cos(angle) * speed;
  fighter.velocity.y = Math.sin(angle) * speed;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function structuredCloneSafe(value) {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}
