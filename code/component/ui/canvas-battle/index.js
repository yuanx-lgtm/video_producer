function withContext(ctx, draw) {
  ctx.save();
  try {
    draw();
  } finally {
    ctx.restore();
  }
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function colorWithAlpha(color, alpha) {
  if (color.startsWith("rgba(") || color.startsWith("hsla(")) return color;
  if (color.startsWith("#") && (color.length === 7 || color.length === 4)) {
    const hex = color.length === 4
      ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
      : color;
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return color;
}

export function drawBattleArena(ctx, arena, options = {}) {
  const {
    radius = 34,
    fill = "#17212f",
    stroke = "#d7b56d",
    strokeWidth = 4,
    gridColor = "rgba(255, 255, 255, 0.07)",
    gridSize = 72,
    vignette = true,
  } = options;

  withContext(ctx, () => {
    roundedRect(ctx, arena.left, arena.top, arena.width, arena.height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.clip();

    ctx.lineWidth = 1;
    ctx.strokeStyle = gridColor;
    for (let x = arena.left + gridSize; x < arena.right; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, arena.top);
      ctx.lineTo(x, arena.bottom);
      ctx.stroke();
    }
    for (let y = arena.top + gridSize; y < arena.bottom; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(arena.left, y);
      ctx.lineTo(arena.right, y);
      ctx.stroke();
    }

    if (vignette) {
      const gradient = ctx.createRadialGradient(
        arena.left + arena.width / 2,
        arena.top + arena.height / 2,
        arena.width * 0.15,
        arena.left + arena.width / 2,
        arena.top + arena.height / 2,
        arena.height * 0.62,
      );
      gradient.addColorStop(0, "rgba(255, 255, 255, 0.03)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0.34)");
      ctx.fillStyle = gradient;
      ctx.fillRect(arena.left, arena.top, arena.width, arena.height);
    }
  });
}

export function drawBattleBar(ctx, bar, options = {}) {
  const {
    x,
    y,
    width,
    height,
    value,
    max = 1,
    fill = "#e84f4f",
    background = "rgba(255, 255, 255, 0.16)",
    border = "rgba(255, 255, 255, 0.72)",
    borderWidth = 1,
    radius = Math.floor(height / 2),
    label = "",
    labelColor = "#ffffff",
    font = "600 18px sans-serif",
    align = "left",
    glow = false,
  } = bar;
  const percent = clamp01(max <= 0 ? 0 : value / max);

  withContext(ctx, () => {
    roundedRect(ctx, x, y, width, height, radius);
    ctx.fillStyle = background;
    ctx.fill();

    if (percent > 0) {
      const fillWidth = Math.max(height, width * percent);
      roundedRect(ctx, x, y, Math.min(width, fillWidth), height, radius);
      if (glow) {
        ctx.shadowColor = fill;
        ctx.shadowBlur = options.glowBlur ?? 12;
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    if (borderWidth > 0) {
      roundedRect(ctx, x, y, width, height, radius);
      ctx.lineWidth = borderWidth;
      ctx.strokeStyle = border;
      ctx.stroke();
    }

    if (label) {
      ctx.font = font;
      ctx.textBaseline = "middle";
      ctx.textAlign = align;
      ctx.fillStyle = labelColor;
      const labelX = align === "right" ? x + width - 8 : align === "center" ? x + width / 2 : x + 8;
      ctx.fillText(label, labelX, y + height / 2);
    }
  });
}

export function drawBattleHud(ctx, fighters, options = {}) {
  const {
    canvasWidth = 720,
    top = 44,
    margin = 46,
    barWidth = 250,
    healthHeight = 20,
    energyHeight = 10,
    gap = 8,
  } = options;

  fighters.slice(0, 2).forEach((fighter, index) => {
    const align = index === 0 ? "left" : "right";
    const x = index === 0 ? margin : canvasWidth - margin - barWidth;
    const y = top;
    const color = fighter.color ?? (index === 0 ? "#e65a4f" : "#4f9de6");
    const label = fighter.label ?? fighter.name ?? fighter.id ?? "";

    drawBattleBar(ctx, {
      x,
      y,
      width: barWidth,
      height: healthHeight,
      value: fighter.hp ?? fighter.health ?? 0,
      max: fighter.maxHp ?? fighter.maxHealth ?? 100,
      fill: color,
      background: "rgba(255, 255, 255, 0.14)",
      label,
      align,
      font: "700 16px sans-serif",
      glow: (fighter.hp ?? 100) <= (fighter.maxHp ?? 100) * 0.25,
    });

    drawBattleBar(ctx, {
      x,
      y: y + healthHeight + gap,
      width: barWidth,
      height: energyHeight,
      value: fighter.energy ?? 0,
      max: fighter.maxEnergy ?? 100,
      fill: fighter.empowered ? "#ffd866" : "#57d7ff",
      background: "rgba(255, 255, 255, 0.1)",
      border: fighter.empowered ? "#fff0a6" : "rgba(255, 255, 255, 0.36)",
      glow: fighter.empowered,
    });
  });
}

export function drawSkillWarning(ctx, warning, options = {}) {
  const {
    x,
    y,
    radius = 64,
    progress = 0,
    color = "#ffd866",
    label = "",
    lineWidth = 4,
  } = warning;
  const pulse = 0.72 + clamp01(progress) * 0.28;

  withContext(ctx, () => {
    ctx.globalAlpha = options.alpha ?? 0.9;
    ctx.strokeStyle = colorWithAlpha(color, 0.85);
    ctx.fillStyle = colorWithAlpha(color, 0.14);
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(x, y, radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, radius * pulse, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(progress));
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth + 2;
    ctx.stroke();

    if (label) {
      ctx.font = "700 18px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, x, y);
    }
  });
}

export function drawSkillEffect(ctx, effect, options = {}) {
  const {
    x,
    y,
    radius = 72,
    progress = 0,
    color = "#ffffff",
    type = "burst",
    empowered = false,
    angle = 0,
  } = effect;
  const t = clamp01(progress);
  const scale = empowered ? 1.35 : 1;

  withContext(ctx, () => {
    ctx.globalAlpha = 1 - t * 0.65;
    ctx.strokeStyle = color;
    ctx.fillStyle = colorWithAlpha(color, empowered ? 0.2 : 0.12);
    ctx.lineWidth = empowered ? 7 : 4;

    if (type === "slash") {
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, radius * scale, angle - 0.15 * Math.PI, angle + 1.18 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.68 * scale, angle + 0.04 * Math.PI, angle + 1.02 * Math.PI);
      ctx.stroke();
      ctx.lineWidth = empowered ? 4 : 2;
      for (let i = 0; i < 5; i += 1) {
        const slashAngle = angle + 0.16 * Math.PI + i * 0.22 * Math.PI;
        const inner = radius * (0.32 + t * 0.2) * scale;
        const outer = radius * (0.88 + t * 0.16) * scale;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(slashAngle) * inner, y + Math.sin(slashAngle) * inner);
        ctx.lineTo(x + Math.cos(slashAngle) * outer, y + Math.sin(slashAngle) * outer);
        ctx.stroke();
      }
    } else if (type === "pull") {
      ctx.lineCap = "round";
      for (let i = 0; i < 8; i += 1) {
        const angle = i * Math.PI / 4 + t * Math.PI;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * radius * 0.2, y + Math.sin(angle) * radius * 0.2);
        ctx.lineTo(x + Math.cos(angle) * radius * scale, y + Math.sin(angle) * radius * scale);
        ctx.stroke();
      }
      ctx.lineWidth = empowered ? 5 : 3;
      for (let i = 0; i < 8; i += 1) {
        const markAngle = i * Math.PI / 4 - t * Math.PI * 0.65;
        const markRadius = radius * (0.62 + Math.sin(t * Math.PI) * 0.12) * scale;
        ctx.save();
        ctx.translate(x + Math.cos(markAngle) * markRadius, y + Math.sin(markAngle) * markRadius);
        ctx.rotate(markAngle + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(-10, -7);
        ctx.lineTo(10, -7);
        ctx.moveTo(-10, 0);
        ctx.lineTo(4, 0);
        ctx.moveTo(-10, 7);
        ctx.lineTo(10, 7);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.45 + t * 0.35) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (type === "charge") {
      ctx.lineCap = "round";
      ctx.translate(x, y);
      ctx.rotate(angle);
      const length = radius * (0.9 + t * 0.7) * scale;
      const width = radius * (0.22 + (1 - t) * 0.18) * scale;
      ctx.beginPath();
      ctx.moveTo(-length * 0.34, -width);
      ctx.lineTo(length * 0.66, 0);
      ctx.lineTo(-length * 0.34, width);
      ctx.stroke();
      ctx.fill();
      ctx.lineWidth = empowered ? 5 : 3;
      for (let i = 0; i < 4; i += 1) {
        const yOffset = (i - 1.5) * width * 0.56;
        ctx.beginPath();
        ctx.moveTo(-length * (0.48 + t * 0.35), yOffset);
        ctx.lineTo(-length * (0.12 + t * 0.18), yOffset * 0.45);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.45 + t * 0.75) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  });
}

export function drawSettlementBanner(ctx, settlement, options = {}) {
  const {
    canvasWidth = 720,
    canvasHeight = 1280,
    title = "WIN",
    subtitle = "",
    color = "#ffd866",
    progress = 1,
  } = settlement;
  const t = clamp01(progress);

  withContext(ctx, () => {
    ctx.fillStyle = `rgba(0, 0, 0, ${0.24 + t * 0.26})`;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.strokeStyle = colorWithAlpha(color, 0.62);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(canvasWidth / 2, canvasHeight / 2 - 40, 80 + t * 180, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.font = options.titleFont ?? "900 76px sans-serif";
    ctx.fillText(title, canvasWidth / 2, canvasHeight / 2 - 42);

    if (subtitle) {
      ctx.fillStyle = "#ffffff";
      ctx.font = options.subtitleFont ?? "700 28px sans-serif";
      ctx.fillText(subtitle, canvasWidth / 2, canvasHeight / 2 + 36);
    }
  });
}
