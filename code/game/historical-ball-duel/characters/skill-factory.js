import { DUEL_RULES } from "../game-rules.js";

export function createSkill({
  id,
  kind,
  name,
  shortName,
  description,
  cooldownMs,
  range,
  castRangePadding = 0,
  windupMs,
  activeMs,
  base,
  empoweredBase = null,
  empoweredFields = null,
  targeting,
  telegraph,
  feedback,
  castChase = null,
  event,
}) {
  return Object.freeze({
    id,
    kind,
    name,
    shortName,
    description,
    cooldownMs,
    range,
    castRangePadding,
    windupMs,
    activeMs,
    base: Object.freeze({ ...base }),
    empowered: Object.freeze(createEmpoweredMechanics(base, { empoweredBase, empoweredFields })),
    targeting: Object.freeze({ ...targeting }),
    telegraph: Object.freeze({ ...telegraph }),
    feedback: Object.freeze({ ...feedback }),
    castChase: castChase ? Object.freeze({ ...castChase }) : null,
    event,
  });
}

function createEmpoweredMechanics(base, { empoweredBase, empoweredFields }) {
  if (empoweredBase) {
    return { ...base, ...empoweredBase };
  }

  if (Array.isArray(empoweredFields)) {
    return Object.fromEntries(
      Object.entries(base).map(([key, value]) => [
        key,
        empoweredFields.includes(key) && typeof value === "number"
          ? roundMechanic(value * DUEL_RULES.empoweredSkillMultiplier)
          : value,
      ]),
    );
  }

  return scaleMechanics(base, DUEL_RULES.empoweredSkillMultiplier);
}

function scaleMechanics(mechanics, multiplier) {
  return Object.fromEntries(
    Object.entries(mechanics).map(([key, value]) => [
      key,
      typeof value === "number" ? roundMechanic(value * multiplier) : value,
    ]),
  );
}

function roundMechanic(value) {
  return Math.round(value * 1000) / 1000;
}
