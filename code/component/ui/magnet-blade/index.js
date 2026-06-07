function withContext(ctx, draw) {
  ctx.save();
  try {
    draw();
  } finally {
    ctx.restore();
  }
}

function alphaColor(color, alpha) {
  if (!color.startsWith("#") || color.length !== 7) return color;
  const r = Number.parseInt(color.slice(1, 3), 16);
  const g = Number.parseInt(color.slice(3, 5), 16);
  const b = Number.parseInt(color.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function drawCircleArena(ctx, arena, options = {}) {
  const {
    fill = "#111a22",
    rim = "#e7d7a5",
    inner = "rgba(255, 255, 255, 0.08)",
    danger = "rgba(255, 122, 50, 0.18)",
  } = options;

  withContext(ctx, () => {
    const gradient = ctx.createRadialGradient(arena.x, arena.y, arena.radius * 0.1, arena.x, arena.y, arena.radius);
    gradient.addColorStop(0, "#203242");
    gradient.addColorStop(0.66, fill);
    gradient.addColorStop(1, "#06090d");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(arena.x, arena.y, arena.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rim;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = danger;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(arena.x, arena.y, arena.radius - 17, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = inner;
    ctx.lineWidth = 1;
    for (let r = 96; r < arena.radius; r += 96) {
      ctx.beginPath();
      ctx.arc(arena.x, arena.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 16; i += 1) {
      const angle = i / 16 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(arena.x, arena.y);
      ctx.lineTo(arena.x + Math.cos(angle) * arena.radius, arena.y + Math.sin(angle) * arena.radius);
      ctx.stroke();
    }
  });
}

export function drawSquareArena(ctx, arena, options = {}) {
  const {
    fill = "#111a22",
    rim = "#e7d7a5",
    inner = "rgba(255, 255, 255, 0.08)",
    danger = "rgba(255, 122, 50, 0.18)",
    cornerRadius = 18,
  } = options;
  const r = Math.min(cornerRadius, arena.width / 2, arena.height / 2);

  function squarePath(inset = 0, radiusOffset = 0) {
    const left = arena.left + inset;
    const top = arena.top + inset;
    const width = arena.width - inset * 2;
    const height = arena.height - inset * 2;
    const radius = Math.max(0, r - radiusOffset);
    ctx.beginPath();
    ctx.moveTo(left + radius, top);
    ctx.lineTo(left + width - radius, top);
    ctx.quadraticCurveTo(left + width, top, left + width, top + radius);
    ctx.lineTo(left + width, top + height - radius);
    ctx.quadraticCurveTo(left + width, top + height, left + width - radius, top + height);
    ctx.lineTo(left + radius, top + height);
    ctx.quadraticCurveTo(left, top + height, left, top + height - radius);
    ctx.lineTo(left, top + radius);
    ctx.quadraticCurveTo(left, top, left + radius, top);
    ctx.closePath();
  }

  withContext(ctx, () => {
    const gradient = ctx.createRadialGradient(arena.x, arena.y, arena.width * 0.08, arena.x, arena.y, arena.width * 0.72);
    gradient.addColorStop(0, "#203242");
    gradient.addColorStop(0.66, fill);
    gradient.addColorStop(1, "#06090d");
    ctx.fillStyle = gradient;
    squarePath();
    ctx.fill();

    ctx.strokeStyle = rim;
    ctx.lineWidth = 8;
    ctx.stroke();

    squarePath(17, 8);
    ctx.strokeStyle = danger;
    ctx.lineWidth = 18;
    ctx.stroke();

    squarePath();
    ctx.clip();
    ctx.strokeStyle = inner;
    ctx.lineWidth = 1;
    for (let x = arena.left + 96; x < arena.right; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, arena.top);
      ctx.lineTo(x, arena.bottom);
      ctx.stroke();
    }
    for (let y = arena.top + 96; y < arena.bottom; y += 96) {
      ctx.beginPath();
      ctx.moveTo(arena.left, y);
      ctx.lineTo(arena.right, y);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
    ctx.beginPath();
    ctx.moveTo(arena.left, arena.top);
    ctx.lineTo(arena.right, arena.bottom);
    ctx.moveTo(arena.right, arena.top);
    ctx.lineTo(arena.left, arena.bottom);
    ctx.stroke();
  });
}

export function drawDuelist(ctx, fighter, options = {}) {
  const hitFlash = Math.max(0, fighter.hitFlash ?? 0);
  withContext(ctx, () => {
    ctx.translate(fighter.x, fighter.y);
    ctx.rotate(Math.atan2(fighter.vy || 0, fighter.vx || 1));
    ctx.shadowColor = fighter.color;
    ctx.shadowBlur = 18 + hitFlash * 18;
    ctx.fillStyle = alphaColor(fighter.color, 0.26);
    ctx.beginPath();
    ctx.arc(0, 0, fighter.radius + 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = hitFlash > 0 ? "#ffffff" : fighter.color;
    ctx.beginPath();
    ctx.arc(0, 0, fighter.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff6dd";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#0a1018";
    ctx.beginPath();
    ctx.arc(9, -7, 4, 0, Math.PI * 2);
    ctx.arc(9, 7, 4, 0, Math.PI * 2);
    ctx.fill();

    if (options.label) {
      ctx.rotate(-Math.atan2(fighter.vy || 0, fighter.vx || 1));
      ctx.font = "800 18px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(options.label, 0, fighter.radius + 28);
    }
  });
}

export function drawSpinningBlade(ctx, blade, options = {}) {
  const visual = options.visual ?? blade.visual ?? {};
  const {
    x = blade.x,
    y = blade.y,
    angle = blade.angle ?? 0,
    color = blade.color ?? "#9aa3ad",
    neutral = false,
    scale = visual.orbitScale ?? 1,
    timer = null,
  } = options;
  const type = blade.type ?? "guard";
  const shape = visual.shape ?? type;
  const length = (shape === "heavy" ? 48 : shape === "rupture" ? 32 : shape === "deflect" ? 40 : shape === "seeker" ? 42 : shape === "blink" ? 36 : 34) * scale;
  const width = (shape === "heavy" ? 16 : shape === "rupture" ? 11 : shape === "deflect" ? 8 : shape === "seeker" ? 10 : shape === "blink" ? 14 : 12) * scale;
  const core = visual.coreColor ?? (shape === "rupture" ? "#ff8b2f" : shape === "seeker" ? "#b7ff5a" : color);

  withContext(ctx, () => {
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = core;
    ctx.shadowBlur = shape === "rupture" || shape === "seeker" ? 18 : neutral ? 6 : 12;
    ctx.fillStyle = neutral ? (visual.neutralColor ?? "#8c949d") : core;
    ctx.strokeStyle = shape === "rupture" ? "#fff0b8" : "#f7fbff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (shape === "heavy") {
      ctx.moveTo(length, 0);
      ctx.lineTo(length * 0.16, width * 1.05);
      ctx.lineTo(-length * 0.82, width * 0.72);
      ctx.lineTo(-length * 0.62, 0);
      ctx.lineTo(-length * 0.82, -width * 0.72);
      ctx.lineTo(length * 0.16, -width * 1.05);
    } else if (shape === "deflect") {
      ctx.moveTo(length * 0.92, -width * 0.35);
      ctx.quadraticCurveTo(length * 0.18, -width * 1.8, -length * 0.88, -width * 0.42);
      ctx.lineTo(-length * 0.56, width * 0.5);
      ctx.quadraticCurveTo(length * 0.1, width * 1.62, length, width * 0.18);
    } else if (shape === "rupture") {
      ctx.moveTo(length, 0);
      ctx.lineTo(length * 0.12, width * 0.72);
      ctx.lineTo(-length * 0.35, width * 1.15);
      ctx.lineTo(-length * 0.18, width * 0.18);
      ctx.lineTo(-length, 0);
      ctx.lineTo(-length * 0.18, -width * 0.18);
      ctx.lineTo(-length * 0.35, -width * 1.15);
      ctx.lineTo(length * 0.12, -width * 0.72);
    } else if (shape === "seeker") {
      ctx.moveTo(length, 0);
      ctx.lineTo(length * 0.24, width * 1.25);
      ctx.lineTo(-length * 0.54, width * 0.58);
      ctx.lineTo(-length * 0.88, width * 1.18);
      ctx.lineTo(-length * 0.64, 0);
      ctx.lineTo(-length * 0.88, -width * 1.18);
      ctx.lineTo(-length * 0.54, -width * 0.58);
      ctx.lineTo(length * 0.24, -width * 1.25);
    } else if (shape === "blink") {
      ctx.moveTo(length * 0.9, -width * 0.9);
      ctx.lineTo(length * 0.18, -width * 0.12);
      ctx.lineTo(length * 0.48, -width * 0.12);
      ctx.lineTo(-length * 0.74, width * 1.08);
      ctx.lineTo(-length * 0.2, width * 0.04);
      ctx.lineTo(-length * 0.52, width * 0.04);
    } else {
      ctx.moveTo(length, 0);
      ctx.lineTo(width * 0.25, width);
      ctx.lineTo(-length * 0.72, width * 0.52);
      ctx.lineTo(-length, 0);
      ctx.lineTo(-length * 0.72, -width * 0.52);
      ctx.lineTo(width * 0.25, -width);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (shape === "heavy") {
      ctx.strokeStyle = alphaColor("#ffffff", 0.86);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(length * 0.38, 0);
      ctx.lineTo(-length * 0.5, 0);
      ctx.stroke();
    }
    if (shape === "deflect") {
      ctx.strokeStyle = "#99f5ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, length * 0.64, -0.7, 0.7);
      ctx.moveTo(length * 0.12, -width * 1.38);
      ctx.lineTo(length * 0.3, -width * 0.68);
      ctx.lineTo(-length * 0.42, -width * 0.2);
      ctx.stroke();
    }
    if (shape === "guard") {
      ctx.strokeStyle = alphaColor("#ffffff", 0.65);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, length * 0.54, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (shape === "rupture") {
      ctx.fillStyle = "#fff0b8";
      ctx.beginPath();
      ctx.arc(0, 0, 4 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 210, 104, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, length * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (shape === "seeker") {
      ctx.strokeStyle = alphaColor("#ffffff", 0.78);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(length * 0.12, 0);
      ctx.lineTo(-length * 0.38, 0);
      ctx.stroke();
      ctx.strokeStyle = alphaColor(core, 0.8);
      ctx.beginPath();
      ctx.arc(length * 0.2, 0, width * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (shape === "blink") {
      ctx.strokeStyle = alphaColor("#ffffff", 0.78);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(length * 0.55, -width * 1.25);
      ctx.lineTo(length * 0.22, -width * 1.7);
      ctx.moveTo(-length * 0.44, width * 1.26);
      ctx.lineTo(-length * 0.12, width * 1.7);
      ctx.stroke();
    }
    if (timer !== null) {
      drawBladeTimer(ctx, { x: 0, y: 0, radius: length * 0.72, progress: timer, color: core });
    }
  });
}

export function drawBladeTimer(ctx, timer) {
  withContext(ctx, () => {
    ctx.strokeStyle = alphaColor(timer.color ?? "#ffffff", 0.78);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(timer.x, timer.y, timer.radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, timer.progress)));
    ctx.stroke();
  });
}

export function drawBladeOrbit(ctx, fighter, positions, options = {}) {
  withContext(ctx, () => {
    ctx.strokeStyle = alphaColor(fighter.color, options.alpha ?? 0.24);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(fighter.x, fighter.y, options.radius ?? 62, 0, Math.PI * 2);
    ctx.stroke();

    for (const item of positions) {
      const ratio = item.blade.duration > 0 ? item.blade.remaining / item.blade.duration : 0;
      const flash = ratio < 0.22 && Math.floor((item.blade.remaining ?? 0) * 9) % 2 === 0;
      if (flash) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(item.x, item.y, 25, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawSpinningBlade(ctx, item.blade, {
        x: item.x,
        y: item.y,
        angle: item.angle + Math.PI / 2,
        color: fighter.color,
        timer: ratio,
      });
    }
  });
}

export function drawImpactParticles(ctx, particles) {
  for (const particle of particles) {
    withContext(ctx, () => {
      const t = Math.max(0, Math.min(1, particle.life / particle.maxLife));
      ctx.globalAlpha = t;
      ctx.strokeStyle = particle.color ?? "#ffffff";
      ctx.lineWidth = particle.width ?? 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(particle.x, particle.y);
      ctx.lineTo(particle.x - particle.vx * 0.045, particle.y - particle.vy * 0.045);
      ctx.stroke();
    });
  }
}
