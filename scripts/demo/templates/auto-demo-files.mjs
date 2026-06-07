function jsonForJs(value) {
  return JSON.stringify(value, null, 2).replaceAll("</script", "<\\/script");
}

export function buildAutoDemoFiles(brief) {
  return {
    "index.html": indexHtml(brief),
    "styles.css": stylesCss(),
    "main.js": mainJs(brief)
  };
}

function indexHtml(brief) {
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${brief.title}</title>
    <link rel="stylesheet" href="./styles.css">
  </head>
  <body>
    <main class="stage">
      <canvas id="gameCanvas" width="720" height="1280" aria-label="${brief.title}"></canvas>
    </main>
    <script type="module" src="./main.js"></script>
  </body>
</html>
`;
}

function stylesCss() {
  return `html,
body {
  margin: 0;
  min-height: 100%;
  background: #101418;
  font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.stage {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background:
    linear-gradient(135deg, rgba(247, 183, 49, 0.18), transparent 34%),
    linear-gradient(315deg, rgba(40, 199, 111, 0.16), transparent 36%),
    #101418;
}

canvas {
  width: min(100vw, 56.25vh);
  height: min(177.777vw, 100vh);
  display: block;
  background: #151b22;
}
`;
}

function mainJs(brief) {
  return `import {
  clamp,
  createArenaBounds,
  createScoreTimer,
  createSeededRandom,
  drawBattleArena,
  drawBattleBar,
  drawSettlementBanner,
  distance,
  normalizeVector,
  updateScoreTimer
} from "../../component/index.js";

const DESIGN = ${jsonForJs({
  gameId: brief.gameId,
  title: brief.title,
  coreRule: brief.coreRule,
  endCondition: brief.endCondition,
  viewerHook: brief.viewerHook,
  satisfyingPoint: brief.satisfyingPoint
})};

const params = new URLSearchParams(window.location.search);
const seed = params.get("seed") || DESIGN.gameId + "-auto-demo";
const durationSec = Number(params.get("duration") || ${brief.durationSec});
const random = createSeededRandom(seed);
const canvas = document.querySelector("#gameCanvas");
const ctx = canvas.getContext("2d");
const arena = createArenaBounds({ left: 54, top: 176, right: 666, bottom: 1148 });
const timer = createScoreTimer(durationSec);
const events = [];
const sparks = [];
let shake = 0;
let ended = false;

const palette = [
  ["#f25f5c", "#2ec4b6", "#ffe066"],
  ["#ff7f50", "#4d96ff", "#f6f7d7"],
  ["#ef476f", "#06d6a0", "#ffd166"],
  ["#c77dff", "#80ffdb", "#f4f1de"]
][Math.floor(random.range(0, 4))];

const players = [
  makePlayer("A", "Red", palette[0], arena.left + 130, arena.top + 160),
  makePlayer("B", "Blue", palette[1], arena.right - 130, arena.bottom - 160)
];

let target = makeTarget();

function makePlayer(id, label, color, x, y) {
  return {
    id,
    label,
    color,
    x,
    y,
    vx: random.range(-90, 90),
    vy: random.range(-90, 90),
    radius: random.range(32, 42),
    score: 0,
    streak: 0,
    energy: 28
  };
}

function makeTarget() {
  return {
    x: random.range(arena.left + 70, arena.right - 70),
    y: random.range(arena.top + 80, arena.bottom - 80),
    radius: random.range(20, 30),
    value: random.int(6, 13),
    pulse: 0
  };
}

function pushEvent(type, payload = {}) {
  const event = {
    type,
    t: Number(timer.elapsed.toFixed(2)),
    ...payload
  };
  events.push(event);
  if (events.length > 140) events.shift();
  window.dispatchEvent(new CustomEvent("game:event", { detail: event }));
}

function summaryText() {
  const winner = players[0].score === players[1].score
    ? "draw"
    : players[0].score > players[1].score ? players[0].label : players[1].label;
  return DESIGN.title + " demo: " + players[0].label + " " + players[0].score + " vs " + players[1].score + " " + players[1].label + ", winner " + winner + ".";
}

function updateTelemetry(status = "running", endReason = null) {
  const winner = players[0].score === players[1].score
    ? "draw"
    : players[0].score > players[1].score ? players[0].label : players[1].label;
  window.__GAME_TELEMETRY__ = {
    status,
    gameId: DESIGN.gameId,
    title: DESIGN.title,
    seed,
    elapsedSec: Number(timer.elapsed.toFixed(2)),
    durationSec,
    endReason,
    winner,
    score: {
      Red: players[0].score,
      Blue: players[1].score
    },
    events: [...events],
    summary: summaryText()
  };
  window.__GAME_STATUS__ = window.__GAME_TELEMETRY__;
}

function spawnSparks(x, y, color, count = 10) {
  for (let index = 0; index < count; index += 1) {
    const angle = random.range(0, Math.PI * 2);
    const speed = random.range(90, 320);
    sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: random.range(0.35, 0.8),
      age: 0,
      color
    });
  }
}

function updatePlayer(player, dt) {
  const toTarget = normalizeVector({ x: target.x - player.x, y: target.y - player.y });
  const wobble = random.range(-1, 1);
  player.vx += (toTarget.x * 180 + wobble * 60) * dt;
  player.vy += (toTarget.y * 180 - wobble * 60) * dt;
  const speed = Math.hypot(player.vx, player.vy);
  const maxSpeed = 280 + player.streak * 16;
  if (speed > maxSpeed) {
    player.vx = player.vx / speed * maxSpeed;
    player.vy = player.vy / speed * maxSpeed;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  bounce(player);
  player.energy = clamp(player.energy + dt * 10, 0, 100);

  if (distance(player, target) < player.radius + target.radius) {
    player.score += target.value;
    player.streak += 1;
    player.radius = clamp(player.radius + 1.4, 30, 62);
    player.energy = clamp(player.energy + 20, 0, 100);
    shake = 10;
    pushEvent("pickup", {
      actor: player.label,
      value: target.value,
      score: player.score,
      streak: player.streak
    });
    spawnSparks(target.x, target.y, player.color, 18);
    target = makeTarget();
  }
}

function bounce(player) {
  const bouncePower = 0.82;
  if (player.x - player.radius < arena.left) {
    player.x = arena.left + player.radius;
    player.vx = Math.abs(player.vx) * bouncePower;
    pushEvent("wall_bounce", { actor: player.label, wall: "left" });
  }
  if (player.x + player.radius > arena.right) {
    player.x = arena.right - player.radius;
    player.vx = -Math.abs(player.vx) * bouncePower;
    pushEvent("wall_bounce", { actor: player.label, wall: "right" });
  }
  if (player.y - player.radius < arena.top) {
    player.y = arena.top + player.radius;
    player.vy = Math.abs(player.vy) * bouncePower;
    pushEvent("wall_bounce", { actor: player.label, wall: "top" });
  }
  if (player.y + player.radius > arena.bottom) {
    player.y = arena.bottom - player.radius;
    player.vy = -Math.abs(player.vy) * bouncePower;
    pushEvent("wall_bounce", { actor: player.label, wall: "bottom" });
  }
}

function updateCollisions() {
  const a = players[0];
  const b = players[1];
  const gap = distance(a, b);
  const minGap = a.radius + b.radius;
  if (gap >= minGap || gap <= 0) return;
  const nx = (b.x - a.x) / gap;
  const ny = (b.y - a.y) / gap;
  const overlap = minGap - gap;
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;
  const impulse = 180;
  a.vx -= nx * impulse;
  a.vy -= ny * impulse;
  b.vx += nx * impulse;
  b.vy += ny * impulse;
  shake = Math.max(shake, 5);
  spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, palette[2], 8);
  pushEvent("duel_collision", { actors: [a.label, b.label], score: [a.score, b.score] });
}

function updateSparks(dt) {
  for (const spark of sparks) {
    spark.age += dt;
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.vx *= 0.94;
    spark.vy *= 0.94;
  }
  for (let index = sparks.length - 1; index >= 0; index -= 1) {
    if (sparks[index].age >= sparks[index].life) sparks.splice(index, 1);
  }
}

function update(dt) {
  if (ended) return;
  updateScoreTimer(timer, dt);
  target.pulse += dt * 5;
  for (const player of players) updatePlayer(player, dt);
  updateCollisions();
  updateSparks(dt);
  shake = Math.max(0, shake - dt * 28);

  if (timer.complete) {
    ended = true;
    window.__GAME_COMPLETE__ = true;
    updateTelemetry("ended", "timer_complete");
    pushEvent("game_end", { winner: window.__GAME_TELEMETRY__.winner, summary: window.__GAME_TELEMETRY__.summary });
    window.dispatchEvent(new CustomEvent("game:end", { detail: window.__GAME_TELEMETRY__ }));
  } else {
    updateTelemetry("running", null);
  }
}

function drawHeader() {
  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 28px Arial";
  ctx.textAlign = "center";
  ctx.fillText(DESIGN.title, 360, 58);
  ctx.font = "16px Arial";
  ctx.fillStyle = "rgba(248, 250, 252, 0.76)";
  ctx.fillText(DESIGN.coreRule.slice(0, 42), 360, 88);

  drawBattleBar(ctx, {
    x: 54,
    y: 118,
    width: 612,
    height: 18,
    value: timer.elapsed,
    max: durationSec,
    fill: palette[2],
    background: "rgba(255,255,255,0.12)",
    border: "rgba(255,255,255,0.28)"
  });
}

function drawTarget() {
  const pulse = 1 + Math.sin(target.pulse) * 0.14;
  ctx.save();
  ctx.translate(target.x, target.y);
  ctx.shadowColor = palette[2];
  ctx.shadowBlur = 24;
  ctx.fillStyle = palette[2];
  ctx.beginPath();
  ctx.arc(0, 0, target.radius * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#111827";
  ctx.font = "700 18px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(target.value), 0, 1);
  ctx.restore();
}

function drawPlayer(player) {
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.shadowColor = player.color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = player.color;
  ctx.beginPath();
  ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.beginPath();
  ctx.arc(-player.radius * 0.26, -player.radius * 0.26, player.radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#101418";
  ctx.font = "700 18px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(player.label[0], 0, 1);
  ctx.restore();
}

function drawSparks() {
  for (const spark of sparks) {
    const alpha = 1 - spark.age / spark.life;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = spark.color;
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawScores() {
  ctx.fillStyle = "rgba(16,20,24,0.74)";
  ctx.fillRect(72, 1166, 576, 64);
  ctx.font = "700 24px Arial";
  ctx.textAlign = "left";
  ctx.fillStyle = players[0].color;
  ctx.fillText(players[0].label + " " + players[0].score, 96, 1205);
  ctx.textAlign = "right";
  ctx.fillStyle = players[1].color;
  ctx.fillText(players[1].score + " " + players[1].label, 624, 1205);
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#101418";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (shake > 0) {
    ctx.translate(random.range(-shake, shake), random.range(-shake, shake));
  }
  drawBattleArena(ctx, arena, {
    fill: "#161d24",
    stroke: "rgba(255,255,255,0.34)",
    gridColor: "rgba(255,255,255,0.06)"
  });
  drawTarget();
  drawSparks();
  for (const player of players) drawPlayer(player);
  drawScores();
  ctx.restore();
  drawHeader();

  if (ended) {
    drawSettlementBanner(ctx, {
      x: 82,
      y: 516,
      width: 556,
      height: 228,
      title: window.__GAME_TELEMETRY__.winner === "draw" ? "DRAW" : window.__GAME_TELEMETRY__.winner + " WINS",
      subtitle: window.__GAME_TELEMETRY__.summary,
      color: palette[2]
    });
  }
}

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.04, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

window.__GAME_READY__ = true;
window.__GAME_COMPLETE__ = false;
window.__GAME_EVENTS__ = events;
window.getGameSnapshot = () => window.__GAME_TELEMETRY__;
pushEvent("game_start", { title: DESIGN.title, seed });
updateTelemetry("running", null);
requestAnimationFrame(frame);
`;
}
