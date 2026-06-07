import { spawn } from "node:child_process";
import { stat, writeFile } from "node:fs/promises";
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
const markPendingFailedReason = getArgValue("mark-pending-failed", null);
const root = process.cwd();
const planPath = path.join(dailyDir(date), "video-recording-plan.json");
const captureStatusPath = path.join(dailyDir(date), "video-capture-status.json");
const runStartedAt = new Date().toISOString();

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "video-agent.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

async function writeCaptureStatus(patch) {
  await writeJson(captureStatusPath, {
    date,
    ...patch,
    pid: process.pid,
    runStartedAt,
    updatedAt: new Date().toISOString()
  });
}

async function resetPreviousCaptureFailure() {
  await writeCaptureStatus({
    status: "running",
    stage: "creating_plan",
    taskId: null,
    templateId: null,
    totalTasks: 0,
    completedTasks: 0,
    failedTasks: 0,
    queuedTasks: 0,
    error: null
  });
}

async function runNodeScript(scriptPath, args = []) {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: root,
      env: process.env,
      stdio: "inherit"
    });

    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      const reason = signal ? `signal ${signal}` : `exit ${code}`;
      reject(Object.assign(new Error(`${scriptPath} failed with ${reason}`), { code, signal }));
    });
  });
}

async function markPendingTasksFailed(error) {
  const plan = await readJson(planPath, null);
  if (!plan) return;

  const failedAt = new Date().toISOString();
  const errorText = error?.message ?? "Recording capture crashed before completion";
  const nextTasks = await Promise.all((plan.tasks ?? []).map(async (task) => {
    if (task.status !== "queued" && task.status !== "running") return task;
    const recovered = await recoverCompletedTask(task);
    if (recovered) return recovered;
    return {
      ...task,
      status: "failed",
      failedAt,
      error: errorText
    };
  }));
  const successCount = nextTasks.filter((task) => task.status === "success").length;
  const failureCount = nextTasks.filter((task) => task.status === "failed").length;

  const nextPlan = {
    ...plan,
    capturedAt: plan.capturedAt ?? failedAt,
    tasks: nextTasks
  };
  await writeJson(planPath, nextPlan);
  await updateManifest(date, {
    production: {
      requestedCount: nextTasks.length,
      successCount,
      failureCount,
      plannedCount: nextTasks.filter((task) => task.status === "queued").length,
      status: successCount > 0 ? "partial" : "failed",
      configSource: plan.source,
      configPath: plan.source === "configured" ? `outputs/${date}/video-recording-config.json` : null,
      planPath: path.relative(root, planPath),
      videos: nextTasks,
      capturedAt: nextPlan.capturedAt,
      lastError: errorText
    }
  });
  await writeCaptureStatus({
    status: successCount > 0 ? "failed" : "failed",
    stage: "capture_failed",
    completedAt: failedAt,
    totalTasks: nextTasks.length,
    completedTasks: successCount,
    failedTasks: failureCount,
    queuedTasks: nextTasks.filter((task) => task.status === "queued").length,
    taskId: null,
    templateId: null,
    error: errorText
  });
  await appendLog(`marked pending recording tasks failed: ${errorText}`);
}

async function fileExists(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function recoverCompletedTask(task) {
  const videoPath = path.join(dailyDir(date), "videos", task.templateId, `${task.id}.mp4`);
  const rawVideoPath = path.join(dailyDir(date), "videos", task.templateId, `${task.id}.webm`);
  if (!(await fileExists(videoPath))) return null;

  const previewPath = path.join(dailyDir(date), "previews", task.templateId, `${task.id}.png`);
  const descriptionPath = path.join(dailyDir(date), "descriptions", task.templateId, `${task.id}.md`);
  return {
    ...task,
    status: "success",
    videoPath: path.relative(root, videoPath),
    rawVideoPath: (await fileExists(rawVideoPath)) ? path.relative(root, rawVideoPath) : null,
    previewPath: (await fileExists(previewPath)) ? path.relative(root, previewPath) : null,
    descriptionPath: (await fileExists(descriptionPath)) ? path.relative(root, descriptionPath) : null,
    recoveredAfterCrash: true,
    error: null
  };
}

await ensureDailyDirs(date);

try {
  await resetPreviousCaptureFailure();
  if (markPendingFailedReason) {
    await markPendingTasksFailed(new Error(markPendingFailedReason));
    process.exit(0);
  }
  await runNodeScript("scripts/videos/videos-record.mjs", ["--date", date]);
  await writeCaptureStatus({
    status: "running",
    stage: "starting_capture",
    planPath: path.relative(root, planPath),
    taskId: null,
    templateId: null,
    error: null
  });
  await runNodeScript("scripts/videos/videos-capture.mjs", ["--date", date]);
} catch (error) {
  await markPendingTasksFailed(error);
  throw error;
}
