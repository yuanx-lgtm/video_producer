import { DUEL_RULES } from "../game-rules.js";
import { createSkill } from "./skill-factory.js";

export default Object.freeze({
  id: "guan-yu",
  name: "Guan Yu",
  displayName: "关羽",
  dynasty: "Eastern Han",
  label: "关",
  color: "#c0392b",
  accentColor: "#f4d03f",
  maxHealth: 122,
  maxEnergy: DUEL_RULES.maxEnergy,
  radius: 42,
  movement: Object.freeze({
    speed: 216,
    turnRate: 0.1,
    aggression: 0.78,
  }),
  collision: Object.freeze({
    damage: DUEL_RULES.collisionDamage,
    energyGain: DUEL_RULES.collisionEnergyGain,
    knockback: 72,
  }),
  skill: createSkill({
    id: "circular-slash",
    kind: "slash",
    name: "Circular Slash",
    shortName: "Slash",
    description: "A close circular slash that hits enemies around Guan Yu.",
    cooldownMs: 5200,
    range: 132,
    castRangePadding: 38,
    windupMs: 420,
    activeMs: 280,
    base: {
      damage: 24,
      knockback: 138,
      arcDegrees: 360,
      radius: 132,
    },
    empoweredFields: ["damage", "radius"],
    targeting: {
      type: "area-slash",
      tracksTargetDuringWindup: true,
      requiresLineOfSight: false,
    },
    telegraph: {
      shape: "slash-circle",
      color: "#f4d03f",
      pulseCount: 2,
    },
    feedback: {
      hitEffect: "gold-red-spark-ring",
      screenShake: 0.16,
      empoweredScale: 2.5,
    },
    castChase: {
      triggerDistance: 170,
      duration: 2,
      cooldown: 4.8,
      speedMultiplier: 1.35,
      attackMultiplier: 0.5,
    },
    event: "skill:guan-yu:circular-slash",
  }),
});
