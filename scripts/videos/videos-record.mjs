import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  readJson,
  todayInShanghai,
  updateManifest,
  writeJson
} from "../lib/daily-utils.mjs";

const date = getArgValue("date", todayInShanghai());
const root = process.cwd();

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "video-agent.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

async function listGames() {
  const gamesDir = path.join(root, "code", "game");
  if (!(await exists(gamesDir))) return [];

  const entries = await readdir(gamesDir, { withFileTypes: true });
  const games = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const gameId = entry.name;
    const gameDir = path.join(gamesDir, gameId);
    const indexPath = path.join(gameDir, "index.html");
    if (!(await exists(indexPath))) continue;
    const info = await stat(gameDir);
    games.push({
      gameId,
      path: `code/game/${gameId}/index.html`,
      mtimeMs: info.mtimeMs
    });
  }

  return games.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

async function loadConfig(availableGames) {
  const configPath = path.join(dailyDir(date), "video-recording-config.json");
  const config = await readJson(configPath, null);
  if (config) {
    return {
      source: "configured",
      config: {
        date,
        countPerGame: Number(config.countPerGame ?? 3),
        durationSec: Number(config.durationSec ?? 60),
        games: config.games ?? []
      }
    };
  }

  return {
    source: "default_latest_games",
    config: {
      date,
      countPerGame: 3,
      durationSec: 60,
      games: availableGames.slice(0, 3).map((game) => game.gameId)
    }
  };
}

function makeTaskId(gameId, index) {
  return `${gameId}-${String(index + 1).padStart(3, "0")}`;
}

async function createRecordingTasks(config, availableGames) {
  const available = new Map(availableGames.map((game) => [game.gameId, game]));
  const tasks = [];

  for (const gameId of config.games) {
    const game = available.get(gameId);
    for (let index = 0; index < config.countPerGame; index += 1) {
      const id = makeTaskId(gameId, index);
      if (!game) {
        tasks.push({
          id,
          templateId: gameId,
          seed: `${date}-${id}`,
          durationSec: config.durationSec,
          status: "failed",
          error: `Game not found: ${gameId}`
        });
        continue;
      }

      const gamePath = path.join(root, game.path);
      const ok = await exists(gamePath);
      tasks.push({
        id,
        templateId: gameId,
        seed: `${date}-${id}`,
        durationSec: config.durationSec,
        status: ok ? "queued" : "failed",
        gamePath: game.path,
        gameUrl: `/files/${game.path}?seed=${encodeURIComponent(`${date}-${id}`)}&duration=${config.durationSec}`,
        telemetryRequired: true,
        telemetryContract: {
          readyFlag: "__GAME_READY__",
          completeFlag: "__GAME_COMPLETE__",
          snapshotFunction: "getGameSnapshot",
          expectedFields: ["status", "elapsedSec", "durationSec", "endReason", "winner", "score", "events", "summary"]
        },
        descriptionPath: null,
        videoPath: null,
        previewPath: null,
        error: ok ? null : `Missing game HTML: ${game.path}`
      });
    }
  }

  return tasks;
}

await ensureDailyDirs(date);
const availableGames = await listGames();
const { source, config } = await loadConfig(availableGames);
const tasks = await createRecordingTasks(config, availableGames);
const successCount = tasks.filter((task) => task.status === "queued").length;
const failureCount = tasks.filter((task) => task.status === "failed").length;
const planPath = path.join(dailyDir(date), "video-recording-plan.json");

await writeJson(planPath, {
  date,
  generatedAt: new Date().toISOString(),
  source,
  config,
  availableGames,
  tasks
});

await updateManifest(date, {
  production: {
    requestedCount: tasks.length,
    successCount: 0,
    failureCount,
    plannedCount: successCount,
    status: "planned",
    configSource: source,
    configPath: source === "configured" ? `outputs/${date}/video-recording-config.json` : null,
    planPath: path.relative(root, planPath),
    videos: tasks,
    capturedAt: null,
    lastError: null
  }
});

await appendLog(`created recording plan from ${source}; tasks=${tasks.length}; queued=${successCount}; failed=${failureCount}`);
console.log(`Video recording plan created for ${date}`);
console.log(`Source: ${source}`);
console.log(`Queued tasks: ${successCount}`);
console.log(`Failed tasks: ${failureCount}`);
console.log(`Plan: ${path.relative(root, planPath)}`);
