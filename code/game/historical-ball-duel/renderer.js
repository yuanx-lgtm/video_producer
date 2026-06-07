import {
  clamp,
  drawBattleArena,
  drawBattleBar,
  drawSkillEffect,
  drawSettlementBanner,
} from "../../component/index.js";
import {
  drawAssassinHitZone,
  drawPoisonFieldEffect,
  SKILL_HANDLERS,
} from "./skills/handlers.js";

export function renderGame(context, state, options = {}) {
  const width = options.width ?? 720;
  const height = options.height ?? 1280;

  context.clearRect(0, 0, width, height);
  drawBackdrop(context, width, height);

  const shakeX = state.shake > 0 ? Math.sin(state.frame * 1.7) * state.shake : 0;
  const shakeY = state.shake > 0 ? Math.cos(state.frame * 1.2) * state.shake : 0;
  context.save();
  context.translate(shakeX, shakeY);
  drawArena(context, state);
  drawSkills(context, state);
  for (const effect of state.effects) drawEffect(context, effect);
  for (const fighter of state.fighters) drawFighterOverlays(context, fighter);
  for (const fighter of state.fighters) drawFighter(context, fighter);
  context.restore();

  drawHud(context, state, width);
  if (state.ended) {
    drawSettlement(context, state, width, height);
    state.settlementRendered = true;
    options.onSettlementRendered?.(state);
  }
}

function drawBackdrop(context, width, height) {
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#241819");
  gradient.addColorStop(0.55, "#16161a");
  gradient.addColorStop(1, "#101115");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.globalAlpha = 0.22;
  context.strokeStyle = "#dcc08c";
  context.lineWidth = 1;
  for (let y = 112; y < height; y += 72) {
    context.beginPath();
    context.moveTo(34, y);
    context.lineTo(width - 34, y + Math.sin(y) * 8);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawArena(context, state) {
  drawBattleArena(context, state.arena, {
    radius: 38,
    fill: "#211b17",
    stroke: "#b99155",
    strokeWidth: 8,
    gridColor: "rgba(234, 217, 168, 0.16)",
    gridSize: 76,
  });
}

function drawSkills(context, state) {
  for (const skill of state.activeSkills) {
    const progress = skill.warning > 0 ? clamp(skill.time / skill.warning, 0, 1) : 1;
    context.save();
    context.globalAlpha = skill.resolved ? 0.14 : 0.25 + progress * 0.45;
    context.strokeStyle = skill.source.accent;
    context.fillStyle = skill.source.accent;
    context.lineWidth = skill.empowered ? 6 : 4;
    SKILL_HANDLERS[skill.type]?.draw?.(context, skill, progress);
    context.restore();
  }
}

function drawFighter(context, fighter) {
  const low = fighter.hp <= 25;
  const pulse = low ? 1 + Math.sin(fighter.lowHpPulse * 16) * 0.06 : 1;
  const radius = fighter.radius * pulse;

  context.save();
  context.translate(fighter.position.x, fighter.position.y);

  if (fighter.empowered) {
    context.globalAlpha = 0.72;
    context.strokeStyle = fighter.accent;
    context.lineWidth = 5;
    context.beginPath();
    context.arc(0, 0, radius + 16 + Math.sin(fighter.lowHpPulse * 6) * 4, 0, Math.PI * 2);
    context.stroke();
  }

  context.shadowColor = fighter.color;
  context.shadowBlur = fighter.empowered ? 28 : 14;
  const gradient = context.createRadialGradient(-12, -18, 6, 0, 0, radius);
  gradient.addColorStop(0, "#fff3cf");
  gradient.addColorStop(0.24, fighter.accent);
  gradient.addColorStop(1, fighter.color);
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.fill();
  context.shadowBlur = 0;
  context.lineWidth = 5;
  context.strokeStyle = low ? "#ffede0" : "#1f1712";
  context.stroke();

  context.fillStyle = "#111014";
  context.font = "700 48px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(fighter.label, 0, 1);
  context.restore();
}

function drawFighterOverlays(context, fighter) {
  if (!fighter.assassinHitZone) return;
  drawAssassinHitZone(context, fighter, fighter.assassinHitZone, 1);
}

function drawHud(context, state, width) {
  context.save();
  context.fillStyle = "rgba(15, 14, 16, 0.78)";
  roundRect(context, 38, 36, 644, 136, 24);
  context.fill();
  drawTimer(context, state, width);
  drawFighterHud(context, state.fighters[0], 62, 58, false);
  drawFighterHud(context, state.fighters[1], 420, 58, true);
  context.restore();
}

function drawTimer(context, state, width) {
  context.fillStyle = "#f6e0b5";
  context.font = "800 34px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(Math.ceil(state.timer.remaining).toString().padStart(2, "0"), width / 2, 86);
}

function drawFighterHud(context, fighter, x, y, alignRight) {
  const labelX = alignRight ? x + 218 : x;
  context.fillStyle = fighter.accent;
  context.font = "800 28px system-ui, sans-serif";
  context.textAlign = alignRight ? "right" : "left";
  context.textBaseline = "top";
  context.fillText(`${fighter.label} ${fighter.name}`, labelX, y - 2);
  drawBar(
    context,
    x,
    y + 38,
    220,
    18,
    fighter.hp / fighter.maxHp,
    "#d94343",
    "#351719",
    `${Math.ceil(fighter.hp)}/${fighter.maxHp}`,
  );
  drawBar(context, x, y + 61, 220, 10, fighter.energy / fighter.maxEnergy, fighter.empowered ? "#ffe073" : "#4aa3ff", "#152133");
  drawPoisonStatus(context, fighter, x, y + 78, alignRight);
}

function drawPoisonStatus(context, fighter, x, y, alignRight) {
  if (!fighter.poisoned) return;

  const width = 82;
  const height = 16;
  const left = alignRight ? x + 220 - width : x;
  const label = `中毒 ${Math.ceil(fighter.poisoned.remaining)}s`;

  context.save();
  context.fillStyle = "rgba(90, 205, 112, 0.18)";
  roundRect(context, left, y, width, height, 7);
  context.fill();
  context.strokeStyle = "rgba(183, 243, 106, 0.68)";
  context.lineWidth = 1;
  roundRect(context, left, y, width, height, 7);
  context.stroke();
  context.fillStyle = "#d9ff9e";
  context.font = "800 12px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, left + width / 2, y + height / 2 + 0.5);
  context.restore();
}

function drawBar(context, x, y, width, height, ratio, fill, track, label = "") {
  drawBattleBar(context, {
    x,
    y,
    width,
    height,
    value: clamp(ratio, 0, 1),
    max: 1,
    fill,
    background: track,
    border: "rgba(255, 244, 208, 0.35)",
    borderWidth: 1,
    glow: ratio >= 1,
    label,
    align: "center",
    labelColor: "#fff9e8",
    font: "800 13px system-ui, sans-serif",
  });
}

function drawEffect(context, effect) {
  const progress = clamp(effect.age / effect.duration, 0, 1);
  context.save();
  context.globalAlpha = (1 - progress) * effect.alpha;
  context.strokeStyle = effect.color;
  context.fillStyle = effect.color;
  context.lineWidth = effect.type === "winner" ? 9 : 4;

  if (effect.type === "slash") {
    drawSkillEffect(context, {
      x: effect.x,
      y: effect.y,
      radius: effect.radius,
      progress,
      color: effect.color,
      type: "slash",
      empowered: effect.radius > 180,
      angle: effect.angle ?? 0,
    });
  } else if (effect.type === "bagua") {
    drawSkillEffect(context, {
      x: effect.x,
      y: effect.y,
      radius: effect.radius,
      progress,
      color: effect.color,
      type: "pull",
      empowered: effect.radius > 200,
    });
  } else if (effect.type === "charge") {
    drawSkillEffect(context, {
      x: effect.x,
      y: effect.y,
      radius: effect.radius,
      progress,
      color: effect.color,
      type: "charge",
      empowered: effect.empowered,
      angle: effect.angle ?? 0,
    });
  } else if (effect.type === "poison") {
    context.globalAlpha = (1 - progress * 0.18) * effect.alpha;
    drawPoisonFieldEffect(context, effect, progress);
  } else {
    drawSkillEffect(context, {
      x: effect.x,
      y: effect.y,
      radius: effect.radius,
      progress,
      color: effect.color,
      type: "burst",
      empowered: effect.type === "winner",
    });
  }
  context.restore();
}

function drawSettlement(context, state, width, height) {
  const winner = state.winner;
  drawSettlementBanner(context, {
    canvasWidth: width,
    canvasHeight: height,
    title: `${winner.label} 胜`,
    subtitle: state.reason === "ko" ? "击破取胜" : "血量领先",
    color: winner.accent,
    progress: clamp(1 - state.freeze / 1.2, 0, 1),
  });
}

function roundRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}
