import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { createServer } from "node:http";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  readJson,
  todayInShanghai,
  updateManifest,
  writeJson
} from "../lib/daily-utils.mjs";

const execFileAsync = promisify(execFile);
const date = getArgValue("date", todayInShanghai());
const planArg = getArgValue("plan", null);
const root = process.cwd();
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ffmpegTimeoutMs = Number(process.env.FFMPEG_TIMEOUT_MS ?? 60 * 1000);
const captureRunStartedAt = new Date().toISOString();
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "video-agent.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

async function writeCaptureStatus(patch) {
  const statusPath = path.join(dailyDir(date), "video-capture-status.json");
  const now = new Date().toISOString();
  await writeJson(statusPath, {
    date,
    ...patch,
    pid: process.pid,
    runStartedAt: captureRunStartedAt,
    updatedAt: now
  });
}

async function startStaticServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      if (!url.pathname.startsWith("/files/")) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const relative = decodeURIComponent(url.pathname.slice("/files/".length));
      const filePath = path.resolve(root, relative);
      if (!filePath.startsWith(root)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      const info = await stat(filePath).catch((error) => {
        if (error?.code === "ENOENT") return null;
        throw error;
      });
      if (!info?.isFile()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "content-type": mimeTypes[path.extname(filePath)] ?? "application/octet-stream" });
      createReadStream(filePath)
        .on("error", (error) => {
          if (!res.headersSent) res.writeHead(500);
          res.end(error.message);
        })
        .pipe(res);
    } catch (error) {
      res.writeHead(500);
      res.end(error.message);
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function gameHttpUrl(task, baseUrl) {
  const url = new URL(`/files/${task.gamePath}`, baseUrl);
  url.searchParams.set("seed", task.seed);
  url.searchParams.set("duration", String(task.durationSec));
  return url.toString();
}

function captureTimeoutMs(task) {
  return Number(process.env.VIDEO_CAPTURE_TASK_TIMEOUT_MS ?? Math.max(90, Number(task.durationSec ?? 60) + 60) * 1000);
}

function withTimeout(promise, timeoutMs, message) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

async function recordCanvas(page, task, baseUrl) {
  await page.goto(gameHttpUrl(task, baseUrl));
  await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 15000 });

  return await page.evaluate(async ({ durationSec }) => {
    const canvas = document.querySelector("canvas");
    if (!canvas) {
      throw new Error("No canvas found");
    }
    if (typeof canvas.captureStream !== "function") {
      throw new Error("Canvas captureStream is unavailable");
    }
    if (typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is unavailable");
    }

    const stream = canvas.captureStream(30);
    if (window.__GAME_AUDIO_STREAM__?.getAudioTracks) {
      for (const track of window.__GAME_AUDIO_STREAM__.getAudioTracks()) {
        stream.addTrack(track);
      }
    }
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
      ? "video/webm;codecs=vp9,opus"
      : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });

    recorder.start(1000);
    const startedAt = performance.now();

    await new Promise((resolve) => {
      const tick = () => {
        const timedOut = performance.now() - startedAt > (durationSec + 4) * 1000;
        if (window.__GAME_COMPLETE__ === true || timedOut) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    });

    recorder.stop();
    await stopped;
    for (const track of stream.getTracks()) {
      track.stop();
    }

    const blob = new Blob(chunks, { type: "video/webm" });
    const buffer = await blob.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buffer));
    const snapshot = typeof window.getGameSnapshot === "function"
      ? window.getGameSnapshot()
      : window.__GAME_TELEMETRY__;
    return {
      bytes,
      snapshot
    };
  }, { durationSec: task.durationSec });
}

function writeStreamChunk(stream, chunk) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      stream.off("drain", onDrain);
      reject(error);
    };
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    stream.once("error", onError);
    if (stream.write(chunk)) {
      stream.off("error", onError);
      resolve();
    } else {
      stream.once("drain", onDrain);
    }
  });
}

function closeWriteStream(stream) {
  return new Promise((resolve, reject) => {
    stream.once("error", reject);
    stream.end(resolve);
  });
}

async function recordCanvasToFile(page, task, baseUrl, webmPath) {
  const stream = createWriteStream(webmPath);
  let chunkCount = 0;
  let byteCount = 0;

  await page.exposeBinding("__writeVideoChunk", async (_source, chunkBase64) => {
    const chunk = Buffer.from(chunkBase64, "base64");
    chunkCount += 1;
    byteCount += chunk.length;
    await writeStreamChunk(stream, chunk);
    return { chunkCount, byteCount };
  });

  try {
    await page.goto(gameHttpUrl(task, baseUrl));
    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 15000 });

    const snapshot = await page.evaluate(async ({ durationSec }) => {
      const canvas = document.querySelector("canvas");
      if (!canvas) {
        throw new Error("No canvas found");
      }
      if (typeof canvas.captureStream !== "function") {
        throw new Error("Canvas captureStream is unavailable");
      }
      if (typeof MediaRecorder === "undefined") {
        throw new Error("MediaRecorder is unavailable");
      }

      const blobToBase64 = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? "");
          resolve(result.includes(",") ? result.slice(result.lastIndexOf(",") + 1) : result);
        };
        reader.onerror = () => reject(reader.error ?? new Error("Failed to read recording chunk"));
        reader.readAsDataURL(blob);
      });

      const stream = canvas.captureStream(30);
      if (window.__GAME_AUDIO_STREAM__?.getAudioTracks) {
        for (const track of window.__GAME_AUDIO_STREAM__.getAudioTracks()) {
          stream.addTrack(track);
        }
      }
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 });
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size <= 0) return;
        chunks.push(event.data);
      };

      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = () => reject(recorder.error ?? new Error("MediaRecorder failed"));
      });

      recorder.start(1000);
      const startedAt = performance.now();

      await new Promise((resolve) => {
        const tick = () => {
          const timedOut = performance.now() - startedAt > (durationSec + 4) * 1000;
          if (window.__GAME_COMPLETE__ === true || timedOut) {
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        tick();
      });

      recorder.stop();
      await stopped;
      for (const track of stream.getTracks()) {
        track.stop();
      }
      for (const chunk of chunks) {
        await window.__writeVideoChunk(await blobToBase64(chunk));
      }

      return typeof window.getGameSnapshot === "function"
        ? window.getGameSnapshot()
        : window.__GAME_TELEMETRY__;
    }, { durationSec: task.durationSec });

    await closeWriteStream(stream);
    return { snapshot, chunkCount, byteCount };
  } catch (error) {
    stream.destroy();
    throw error;
  }
}

async function convertToMp4(webmPath, mp4Path) {
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    webmPath,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    mp4Path
  ], { timeout: ffmpegTimeoutMs });
}

async function createPreview(mp4Path, previewPath) {
  await execFileAsync("ffmpeg", [
    "-y",
    "-ss",
    "2",
    "-i",
    mp4Path,
    "-frames:v",
    "1",
    previewPath
  ], { timeout: ffmpegTimeoutMs });
}

async function deleteRawVideo(webmPath) {
  try {
    await unlink(webmPath);
    return { deleted: true, warning: null };
  } catch (error) {
    if (error?.code === "ENOENT") return { deleted: false, warning: null };
    const warning = `raw webm cleanup failed: ${error.message}`;
    await appendLog(warning);
    return { deleted: false, warning };
  }
}

function buildDescription(task, snapshot) {
  const review = buildVideoReview(snapshot);
  const events = snapshot?.events ?? [];
  const important = events
    .filter((event) => ["score", "lead_change", "complete"].includes(event.type))
    .slice(-8);

  return [
    `# ${task.id} Description`,
    "",
    `- Game: \`${task.templateId}\``,
    `- Seed: \`${task.seed}\``,
    `- Status: \`${snapshot?.status ?? "unknown"}\``,
    `- Summary: ${snapshot?.summary ?? "No summary available."}`,
    `- Winner: ${snapshot?.winner ?? "none"}`,
    `- End reason: ${snapshot?.endReason ?? "none"}`,
    `- Score: ${JSON.stringify(snapshot?.score ?? {})}`,
    "",
    "## Review",
    "",
    `- Opening: ${review.opening}`,
    `- Momentum: ${review.momentum}`,
    `- Ending: ${review.ending}`,
    `- Screening note: ${review.screeningNote}`,
    "",
    "## Key Events",
    "",
    ...(important.length
      ? important.map((event) => `- ${event.t}s [${event.type}] ${event.message}`)
      : ["- No key events captured."]),
    ""
  ].join("\n");
}

function buildVideoReview(snapshot) {
  const events = snapshot?.events ?? [];
  const scoreEvents = events.filter((event) => event.type === "score");
  const collisionEvents = events.filter((event) => event.type === "collision");
  const leadEvents = events.filter((event) => event.type === "lead_change");
  const complete = events.findLast?.((event) => event.type === "complete") ?? events.filter((event) => event.type === "complete").at(-1);
  const firstScores = scoreEvents.slice(0, 3).map((event) => `${event.t}s ${event.message}`);
  const lateScores = scoreEvents.slice(-3).map((event) => `${event.t}s ${event.message}`);

  const opening = firstScores.length
    ? `The run starts with quick energy collection: ${firstScores.join(" ")}`
    : "The run starts slowly, with the balls circling before the first clear scoring moment.";

  const momentumParts = [];
  if (leadEvents.length > 0) {
    momentumParts.push(`${leadEvents.length} lead change${leadEvents.length === 1 ? "" : "s"} kept the duel readable.`);
  }
  if (collisionEvents.length > 0) {
    momentumParts.push(`${collisionEvents.length} collision burst${collisionEvents.length === 1 ? "" : "s"} added visual impact.`);
  }
  if (lateScores.length > 0) {
    momentumParts.push(`Late scoring moments: ${lateScores.join(" ")}`);
  }

  const momentum = momentumParts.length
    ? momentumParts.join(" ")
    : "The middle section has limited telemetry highlights and may need stronger scoring or collision pacing.";

  const ending = complete
    ? `${complete.t}s ${complete.message} Ended by ${snapshot?.endReason ?? "unknown reason"}.`
    : snapshot?.summary ?? "No clear ending event was captured.";

  const score = snapshot?.score ?? {};
  const values = Object.values(score);
  const margin = values.length >= 2 ? Math.abs(values[0] - values[1]) : 0;
  const screeningNote = margin <= 1
    ? "Good candidate for upload review: close final score creates tension."
    : collisionEvents.length >= 5
      ? "Good visual energy from repeated collisions; review pacing before upload."
      : "Usable, but may need stronger comeback or collision moments for better retention.";

  return {
    opening,
    momentum,
    ending,
    screeningNote
  };
}

async function captureTask(browser, task, baseUrl) {
  const page = await browser.newPage({
    viewport: { width: 720, height: 1280 },
    deviceScaleFactor: 1
  });

  const videoDir = path.join(dailyDir(date), "videos", task.templateId);
  const previewDir = path.join(dailyDir(date), "previews", task.templateId);
  const descriptionDir = path.join(dailyDir(date), "descriptions", task.templateId);
  await Promise.all([videoDir, previewDir, descriptionDir].map((dir) => mkdir(dir, { recursive: true })));

  const webmPath = path.join(videoDir, `${task.id}.webm`);
  const mp4Path = path.join(videoDir, `${task.id}.mp4`);
  const previewPath = path.join(previewDir, `${task.id}.png`);
  const descriptionPath = path.join(descriptionDir, `${task.id}.md`);
  let rawCleanup = { deleted: false, warning: null };

  try {
    const timeoutMs = captureTimeoutMs(task);
    await writeCaptureStatus({
      status: "running",
      stage: "recording",
      taskId: task.id,
      templateId: task.templateId,
      seed: task.seed,
      durationSec: task.durationSec,
      taskStartedAt: new Date().toISOString(),
      taskFinishedAt: null,
      error: null
    });
    const { snapshot, chunkCount, byteCount } = await withTimeout(
      recordCanvasToFile(page, task, baseUrl, webmPath),
      timeoutMs,
      `Recording timed out after ${Math.round(timeoutMs / 1000)}s`
    );
    await writeCaptureStatus({
      status: "running",
      stage: "post_processing",
      taskId: task.id,
      templateId: task.templateId,
      chunksWritten: chunkCount,
      bytesWritten: byteCount
    });
    await withTimeout(
      (async () => {
        await convertToMp4(webmPath, mp4Path);
        await createPreview(mp4Path, previewPath);
        await writeFile(descriptionPath, buildDescription(task, snapshot), "utf8");
        rawCleanup = await deleteRawVideo(webmPath);
      })(),
      timeoutMs,
      `Post-processing timed out after ${Math.round(timeoutMs / 1000)}s`
    );
    await appendLog(`captured ${task.id}: ${snapshot?.summary ?? "no summary"}${rawCleanup.deleted ? "; deleted raw webm" : ""}`);
    await writeCaptureStatus({
      status: "running",
      stage: "task_completed",
      taskId: task.id,
      templateId: task.templateId,
      taskFinishedAt: new Date().toISOString(),
      lastVideoPath: path.relative(root, mp4Path),
      rawVideoDeleted: rawCleanup.deleted,
      cleanupWarning: rawCleanup.warning,
      error: null
    });

    return {
      ...task,
      status: "success",
      videoPath: path.relative(root, mp4Path),
      rawVideoPath: rawCleanup.deleted ? null : path.relative(root, webmPath),
      rawVideoDeleted: rawCleanup.deleted,
      previewPath: path.relative(root, previewPath),
      descriptionPath: path.relative(root, descriptionPath),
      review: buildVideoReview(snapshot),
      telemetrySnapshot: snapshot,
      cleanupWarning: rawCleanup.warning,
      error: null
    };
  } catch (error) {
    await appendLog(`failed ${task.id}: ${error.message}`);
    await writeCaptureStatus({
      status: "running",
      stage: "task_failed",
      taskId: task.id,
      templateId: task.templateId,
      taskFinishedAt: new Date().toISOString(),
      error: error.message
    });
    return {
      ...task,
      status: "failed",
      error: error.message
    };
  } finally {
    await page.close().catch(() => {});
  }
}

await ensureDailyDirs(date);
const planPath = planArg ? path.resolve(root, planArg) : path.join(dailyDir(date), "video-recording-plan.json");
const plan = await readJson(planPath, null);

if (!plan) {
  await writeCaptureStatus({
    status: "failed",
    stage: "missing_plan",
    error: `Missing plan: ${path.relative(root, planPath)}`
  });
  console.error(`Missing plan: ${path.relative(root, planPath)}. Run npm run videos:record first.`);
  process.exit(1);
}

const queuedTasks = (plan.tasks ?? []).filter((task) => task.status === "queued");
if (queuedTasks.length === 0) {
  await writeCaptureStatus({
    status: "idle",
    stage: "no_queued_tasks",
    totalTasks: plan.tasks?.length ?? 0,
    queuedTasks: 0
  });
  console.log("No queued recording tasks.");
  process.exit(0);
}

await writeCaptureStatus({
  status: "running",
  stage: "launching_browser",
  planPath: path.relative(root, planPath),
  totalTasks: plan.tasks?.length ?? queuedTasks.length,
  queuedTasks: queuedTasks.length,
  completedTasks: (plan.tasks ?? []).filter((task) => task.status === "success").length,
  failedTasks: (plan.tasks ?? []).filter((task) => task.status === "failed").length,
  taskId: null,
  templateId: null,
  error: null
});

const browser = await withTimeout(
  chromium.launch({
    executablePath: chromePath,
    headless: true,
    ignoreDefaultArgs: ["--mute-audio"],
    args: ["--autoplay-policy=no-user-gesture-required"]
  }),
  Number(process.env.VIDEO_CAPTURE_LAUNCH_TIMEOUT_MS ?? 30 * 1000),
  "Browser launch timed out"
);
const staticServer = await startStaticServer();

const results = [];
try {
  for (const [index, task] of queuedTasks.entries()) {
    console.log(`Recording ${task.id}...`);
    await writeCaptureStatus({
      status: "running",
      stage: "starting_task",
      taskId: task.id,
      templateId: task.templateId,
      taskIndex: index + 1,
      queuedTasks: queuedTasks.length
    });
    results.push(await captureTask(browser, task, staticServer.baseUrl));
  }
} finally {
  await browser.close();
  await staticServer.close();
}

const allTasks = (plan.tasks ?? []).map((task) => results.find((result) => result.id === task.id) ?? task);
const successCount = allTasks.filter((task) => task.status === "success").length;
const failureCount = allTasks.filter((task) => task.status === "failed").length;

const nextPlan = {
  ...plan,
  capturedAt: new Date().toISOString(),
  tasks: allTasks
};
await writeJson(planPath, nextPlan);

if (planArg) {
  await updateManifest(date, {
    feedbackValidation: {
      requestedCount: allTasks.length,
      successCount,
      failureCount,
      status: failureCount > 0 ? "partial" : "recorded",
      planPath: path.relative(root, planPath),
      videos: allTasks,
      capturedAt: nextPlan.capturedAt
    }
  });
} else {
  await updateManifest(date, {
    production: {
      requestedCount: allTasks.length,
      successCount,
      failureCount,
      plannedCount: allTasks.filter((task) => task.status === "queued").length,
      status: failureCount > 0 ? "partial" : "recorded",
      configSource: plan.source,
      configPath: plan.source === "configured" ? `outputs/${date}/video-recording-config.json` : null,
      planPath: path.relative(root, planPath),
      videos: allTasks
    }
  });
}

console.log(`Recording complete. success=${successCount}, failed=${failureCount}`);
await writeCaptureStatus({
  status: failureCount > 0 ? "failed" : "completed",
  stage: "complete",
  completedAt: nextPlan.capturedAt,
  totalTasks: allTasks.length,
  completedTasks: successCount,
  failedTasks: failureCount,
  queuedTasks: allTasks.filter((task) => task.status === "queued").length,
  taskId: null,
  templateId: null,
  error: failureCount > 0 ? `${failureCount} recording task(s) failed` : null
});
if (failureCount > 0) {
  process.exit(1);
}
