import { DUEL_RULES } from "../game-rules.js";
import { createSkill } from "./skill-factory.js";

export default Object.freeze({
  id: "xiang-yu",
  name: "Xiang Yu",
  displayName: "项羽",
  dynasty: "Chu-Han Contention",
  label: "项",
  color: "#7f1d1d",
  accentColor: "#f39c12",
  maxHealth: DUEL_RULES.maxHealth,
  maxEnergy: DUEL_RULES.maxEnergy,
  radius: 44,
  movement: Object.freeze({
    speed: 232,
    turnRate: 0.08,
    aggression: 0.9,
  }),
  collision: Object.freeze({
    damage: DUEL_RULES.collisionDamage,
    energyGain: DUEL_RULES.collisionEnergyGain,
    knockback: 96,
  }),
  skill: createSkill({
    id: "overlord-push",
    kind: "charge",
    name: "Overlord Push",
    shortName: "Push",
    description: "Pushes the opponent away and deals bonus damage when they hit the wall.",
    cooldownMs: 7000,
    range: 245,
    castRangePadding: 280,
    windupMs: 360,
    activeMs: 540,
    base: {
      damage: 14,
      chargeSpeed: 430,
      knockback: 176,
      wallBonusDamage: 8,
    },
    targeting: {
      type: "linear-push",
      locksDirectionOnCast: true,
      wallPinEnabled: true,
    },
    telegraph: {
      shape: "forward-lane",
      color: "#f39c12",
      pulseCount: 2,
    },
    feedback: {
      hitEffect: "orange-impact-burst",
      wallHitEffect: "wall-crack-flash",
      screenShake: 0.22,
      empoweredScale: 2.5,
    },
    event: "skill:xiang-yu:overlord-push",
  }),
});
