import { DUEL_RULES } from "./game-rules.js";
import bianQue from "./characters/bian-que.js";
import guanYu from "./characters/guan-yu.js";
import jingKe from "./characters/jing-ke.js";
import xiangYu from "./characters/xiang-yu.js";
import zhugeLiang from "./characters/zhuge-liang.js";

export { DUEL_RULES };

export const CHARACTER_IDS = Object.freeze(["guan-yu", "zhuge-liang", "xiang-yu", "jing-ke", "bian-que"]);

export const CHARACTERS = Object.freeze({
  [guanYu.id]: guanYu,
  [zhugeLiang.id]: zhugeLiang,
  [xiangYu.id]: xiangYu,
  [jingKe.id]: jingKe,
  [bianQue.id]: bianQue,
});

export const CHARACTER_LIST = Object.freeze(CHARACTER_IDS.map((id) => CHARACTERS[id]));

export function getCharacterDefinition(id) {
  const character = CHARACTERS[id];
  if (!character) {
    throw new RangeError(`Unknown historical-ball-duel character id: ${id}`);
  }
  return character;
}

export function createCharacterState(id, overrides = {}) {
  const definition = getCharacterDefinition(id);
  return {
    id: definition.id,
    health: definition.maxHealth,
    energy: 0,
    skillCooldownRemainingMs: 0,
    isEmpowered: false,
    ...overrides,
  };
}

export function getSkillMechanics(characterId, { empowered = false } = {}) {
  const { skill } = getCharacterDefinition(characterId);
  return empowered ? skill.empowered : skill.base;
}

export function selectDuelCharacters(random = Math.random, options = {}) {
  assertRandomFunction(random);
  const pool = normalizeCharacterPool(options.pool);
  const firstIndex = randomIndex(random, pool.length);
  const first = pool[firstIndex];
  const remaining = pool.filter((id) => id !== first);
  const second = remaining[randomIndex(random, remaining.length)];

  return [getCharacterDefinition(first), getCharacterDefinition(second)];
}

export function selectCharacterByIdOrRandom(id, random = Math.random, options = {}) {
  if (id) {
    return getCharacterDefinition(id);
  }

  assertRandomFunction(random);
  const pool = normalizeCharacterPool(options.pool);
  return getCharacterDefinition(pool[randomIndex(random, pool.length)]);
}

function normalizeCharacterPool(pool = CHARACTER_IDS) {
  const uniquePool = [...new Set(pool)];
  if (uniquePool.length < 2) {
    throw new RangeError("At least two unique characters are required for a duel.");
  }

  uniquePool.forEach(getCharacterDefinition);
  return uniquePool;
}

function randomIndex(random, length) {
  return Math.min(length - 1, Math.floor(clampRandom(random()) * length));
}

function assertRandomFunction(random) {
  if (typeof random !== "function") {
    throw new TypeError("A random function returning a number in [0, 1) is required.");
  }
}

function clampRandom(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError("Random function must return a finite number.");
  }

  if (value < 0) {
    return 0;
  }

  if (value >= 1) {
    return 0.999999999999;
  }

  return value;
}
