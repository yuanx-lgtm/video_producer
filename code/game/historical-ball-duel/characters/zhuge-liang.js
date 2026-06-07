import { DUEL_RULES } from "../game-rules.js";
import { createSkill } from "./skill-factory.js";

export default Object.freeze({
  id: "zhuge-liang",
  name: "Zhuge Liang",
  displayName: "诸葛亮",
  dynasty: "Three Kingdoms",
  label: "诸",
  color: "#2980b9",
  accentColor: "#ecf0f1",
  maxHealth: DUEL_RULES.maxHealth,
  maxEnergy: DUEL_RULES.maxEnergy,
  empowerEnergyThreshold: 78,
  radius: 40,
  movement: Object.freeze({
    speed: 188,
    turnRate: 0.14,
    aggression: 0.52,
  }),
  collision: Object.freeze({
    damage: DUEL_RULES.collisionDamage,
    energyGain: DUEL_RULES.collisionEnergyGain,
    knockback: 56,
  }),
  skill: createSkill({
    id: "bagua-snare",
    kind: "bagua",
    name: "Bagua Snare",
    shortName: "Snare",
    description: "Places a Bagua field that pulls the opponent toward the center.",
    cooldownMs: 8000,
    range: 210,
    castRangePadding: 150,
    windupMs: 0,
    activeMs: 2000,
    base: {
      damage: 6,
      pullStrength: 520,
      radius: 154,
      tickInterval: 0.6,
      initialTick: true,
    },
    empoweredBase: {
      damage: 10,
      radius: 385,
      tickInterval: 0.32,
      initialTick: true,
    },
    empoweredFields: ["damage", "radius"],
    targeting: {
      type: "ground-field",
      anchorsOnTarget: true,
      requiresLineOfSight: false,
    },
    telegraph: {
      shape: "bagua-circle",
      color: "#ecf0f1",
      pulseCount: 3,
    },
    feedback: {
      hitEffect: "blue-white-trigram-vortex",
      screenShake: 0.08,
      empoweredScale: 2.5,
    },
    event: "skill:zhuge-liang:bagua-snare",
  }),
});
