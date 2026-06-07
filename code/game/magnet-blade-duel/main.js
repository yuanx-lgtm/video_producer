import { createSeededRandom } from "../../component/index.js";
import { createGameAudio } from "./audio.js";
import { HEIGHT, WIDTH } from "./config.js";
import { drawGame } from "./rendering.js";
import { updateGame, spawnNeutralBlade } from "./simulation.js";
import { createInitialState } from "./state.js";
import { installRecordingProtocol } from "./telemetry.js";

const params = new URLSearchParams(window.location.search);
const seed = params.get("seed") || "magnet-blade-duel";
const durationParam = Number(params.get("duration") || 60);
const duration = Number.isFinite(durationParam) && durationParam > 1000 ? durationParam / 1000 : durationParam || 60;
const random = createSeededRandom(seed);
const visualRandom = createSeededRandom(`${seed}:visual`);
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const audio = createGameAudio();
const state = createInitialState({ seed, duration, random });
const context = { state, random, audio };

// Recording protocol markers are installed in telemetry.js:
// __GAME_READY__, __GAME_COMPLETE__, __GAME_TELEMETRY__, getGameSnapshot.
canvas.width = WIDTH;
canvas.height = HEIGHT;

let lastTime = performance.now();

function loop(now) {
  const deltaSeconds = Math.min(0.033, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  updateGame(context, deltaSeconds);
  drawGame(ctx, state, visualRandom);
  requestAnimationFrame(loop);
}

function start() {
  for (let i = 0; i < 3; i += 1) spawnNeutralBlade(context, i === 1 ? "seeker" : null);
  installRecordingProtocol(state);
  audio.initialize();
  requestAnimationFrame(loop);
}

window.addEventListener("pointerdown", () => audio.initialize(), { once: true });
window.addEventListener("keydown", () => audio.initialize(), { once: true });
start();
