import {
  clamp,
  drawBattleBar,
  drawBladeOrbit,
  drawDuelist,
  drawImpactParticles,
  drawSettlementBanner,
  drawSquareArena,
  drawSkillEffect,
  drawSpinningBlade,
  getOrbitBladePosition,
} from "../../component/index.js";
import { BLADE_TYPES } from "./blades/index.js";
import { BLADE_LEGEND, HEIGHT, MAX_BLADES, ORBIT_RADIUS, WIDTH } from "./config.js";

export function drawGame(ctx, state, visualRandom) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const shakeX = state.shake > 0 ? visualRandom.range(-state.shake, state.shake) : 0;
  const shakeY = state.shake > 0 ? visualRandom.range(-state.shake, state.shake) : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawBackground(ctx);
  drawSquareArena(ctx, state.arena);

  for (const blade of state.neutralBlades) {
    const pulse = Math.sin(blade.bob) * 3;
    drawSpinningBlade(ctx, blade, {
      x: blade.x,
      y: blade.y + pulse,
      angle: blade.angle,
      neutral: true,
      color: blade.color,
      scale: blade.visual?.orbitScale ?? (blade.type === "rupture" ? 1.08 : 1),
    });
    if (blade.visual?.warning) drawRuptureWarning(ctx, state, blade);
  }

  drawProjectiles(ctx, state);

  for (const fighter of state.fighters) {
    const positions = fighter.blades.map((blade) => ({ blade, ...getOrbitBladePosition(fighter, blade, state.elapsed, { orbitRadius: ORBIT_RADIUS }) }));
    drawBladeOrbit(ctx, fighter, positions, { radius: ORBIT_RADIUS });
  }

  for (const fighter of state.fighters) drawDuelist(ctx, fighter, { label: fighter.label });
  drawImpactParticles(ctx, state.particles);
  for (const effect of state.effects) {
    drawSkillEffect(ctx, {
      ...effect,
      progress: effect.age / effect.duration,
    });
  }
  drawHud(ctx, state);
  if (state.status === "settled") drawSettlement(ctx, state);
  ctx.restore();
}

function drawProjectiles(ctx, state) {
  for (const projectile of state.projectiles) {
    ctx.save();
    const trail = Math.min(64, 22 + projectile.age * 120);
    ctx.strokeStyle = `${projectile.color}aa`;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(projectile.x - Math.cos(projectile.angle) * trail, projectile.y - Math.sin(projectile.angle) * trail);
    ctx.lineTo(projectile.x, projectile.y);
    ctx.stroke();
    drawSpinningBlade(ctx, { type: "seeker", color: projectile.color, angle: projectile.angle, spin: 1, visual: projectile.blade.visual }, {
      x: projectile.x,
      y: projectile.y,
      color: projectile.color,
      scale: projectile.blade.visual?.projectileScale ?? 0.78,
    });
    ctx.restore();
  }
}

function drawBackground(ctx) {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, "#121924");
  gradient.addColorStop(0.5, "#071018");
  gradient.addColorStop(1, "#101215");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  for (let y = 92; y < HEIGHT; y += 72) ctx.fillRect(0, y, WIDTH, 1);
}

function drawRuptureWarning(ctx, state, blade) {
  ctx.save();
  ctx.strokeStyle = "rgba(255, 139, 47, 0.55)";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(blade.x, blade.y, 42 + Math.sin(state.elapsed * 9) * 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHud(ctx, state) {
  ctx.fillStyle = "#f7fbff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 42px sans-serif";
  ctx.fillText("磁刃吸附乱斗", WIDTH / 2, 48);
  ctx.font = "700 20px sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.fillText(`${Math.max(0, state.duration - state.elapsed).toFixed(1)}s`, WIDTH / 2, 88);

  const [red, blue] = state.fighters;
  drawBattleBar(ctx, {
    x: 54,
    y: 112,
    width: 270,
    height: 26,
    value: red.hp,
    max: red.maxHp,
    fill: red.color,
    label: `${red.label} 生命 ${Math.round(red.hp)}`,
    font: "800 16px sans-serif",
    glow: red.hitFlash > 0,
  });
  drawBattleBar(ctx, {
    x: 396,
    y: 112,
    width: 270,
    height: 26,
    value: blue.hp,
    max: blue.maxHp,
    fill: blue.color,
    label: `${blue.label} 生命 ${Math.round(blue.hp)}`,
    align: "right",
    font: "800 16px sans-serif",
    glow: blue.hitFlash > 0,
  });

  drawBladePips(ctx, red, 56, 154);
  drawBladePips(ctx, blue, 522, 154);
  drawBladeLegend(ctx, state);
}

function drawBladePips(ctx, fighter, x, y) {
  for (let i = 0; i < MAX_BLADES; i += 1) {
    const blade = fighter.blades[i];
    ctx.save();
    ctx.translate(x + i * 34, y);
    ctx.fillStyle = blade ? fighter.color : "rgba(255,255,255,0.13)";
    ctx.strokeStyle = blade && blade.type === "rupture" ? "#ff9a2e" : "rgba(255,255,255,0.48)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (blade) {
      ctx.fillStyle = "#071018";
      ctx.font = "800 10px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(BLADE_TYPES[blade.type].label[0], 0, 0);
    }
    ctx.restore();
  }
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBladeLegend(ctx, state) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 16px sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.fillText("磁刃类型", WIDTH / 2, 1066);
  for (const item of BLADE_LEGEND) {
    const def = BLADE_TYPES[item.type];
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.fillStyle = "rgba(5, 10, 16, 0.68)";
    ctx.strokeStyle = item.type === "rupture" ? "rgba(255, 154, 46, 0.82)" : item.type === "seeker" ? "rgba(183, 255, 90, 0.76)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    roundedRectPath(ctx, -62, -30, 124, 80, 8);
    ctx.fill();
    ctx.stroke();
    drawSpinningBlade(ctx, { type: item.type, color: def.color, angle: state.elapsed * 2.2, spin: 1, visual: def.visual }, {
      x: 0,
      y: -9,
      color: def.color,
      scale: 0.58,
    });
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#f7fbff";
    ctx.font = "900 15px sans-serif";
    ctx.fillText(def.shortLabel ?? item.label, 0, 21);
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "700 11px sans-serif";
    ctx.fillText(def.description ?? item.note, 0, 39);
    ctx.restore();
  }
  ctx.restore();
}

function drawSettlement(ctx, state) {
  const progress = clamp((state.elapsed - state.endedAt) / 1.2, 0, 1);
  drawSettlementBanner(ctx, {
    title: `${state.winner.label}获胜`,
    subtitle: state.endReason === "rupture-ringout" ? "崩界出场" : state.endReason === "hp-zero" ? "生命归零" : "时间优势",
    color: state.winner.color,
    progress,
    canvasWidth: WIDTH,
    canvasHeight: HEIGHT,
  });
}
