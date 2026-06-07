import { blinkBlade } from "./blink.js";
import { guardBlade } from "./guard.js";
import { heavyBlade } from "./heavy.js";
import { ruptureBlade } from "./rupture.js";
import { seekerBlade } from "./seeker.js";

export const BLADE_ORDER = ["guard", "heavy", "seeker", "blink", "rupture"];

export const BLADE_TYPES = Object.freeze({
  guard: Object.freeze(guardBlade),
  heavy: Object.freeze(heavyBlade),
  seeker: Object.freeze(seekerBlade),
  blink: Object.freeze(blinkBlade),
  rupture: Object.freeze(ruptureBlade),
});

export function getBladeType(type) {
  return BLADE_TYPES[type] ?? BLADE_TYPES.guard;
}
