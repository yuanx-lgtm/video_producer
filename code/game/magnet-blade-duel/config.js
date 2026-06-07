import { BLADE_ORDER, BLADE_TYPES } from "./blades/index.js";

export const WIDTH = 720;
export const HEIGHT = 1280;
export const MAX_BLADES = 5;
export const MAX_NEUTRAL_BLADES = 5;
export const ORBIT_RADIUS = 66;
export const SEEKER_PROJECTILE_RADIUS = 18;
export const MAX_FIGHTER_SPEED = 470;
export const MIN_WALL_BOUNCE_SPEED = 180;

const legendXs = [68, 214, 360, 506, 652];

export const BLADE_LEGEND = BLADE_ORDER.map((type, index) => {
  const def = BLADE_TYPES[type];
  return {
    type,
    x: legendXs[index],
    y: 1116,
    label: def.visual?.legendLabel ?? def.shortLabel ?? def.label,
    note: def.visual?.legendNote ?? def.description,
  };
});
