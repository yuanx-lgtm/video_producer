import { spawn } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, "..", "..");
export const schedulerDir = path.join(rootDir, "outputs", "scheduler");
export const schedulerLogsDir = path.join(schedulerDir, "logs");
export const schedulerConfigPath = path.join(schedulerDir, "config.json");
export const schedulerStatePath = path.join(schedulerDir, "state.json");
export const schedulerLogPath = path.join(schedulerLogsDir, "scheduler.log");

export const defaultSchedulerConfig = {
  enabled: true,
  tickSeconds: 30,
  jobs: {
    dailyIdeas: {
      label: "Daily Ideas",
      enabled: true,
      type: "daily",
      time: "09:00",
      script: "daily:ideas"
    },
    demoApproved: {
      label: "Approved Demo Poll",
      enabled: true,
      type: "interval",
      intervalMinutes: 10,
      script: "demo:run-approved"
    },
    videosRecord: {
      label: "Video Recording",
      enabled: true,
      type: "daily",
      time: "10:30",
      script: "videos:record-and-capture"
    },
    feedbackFix: {
      label: "Feedback Fix Poll",
      enabled: true,
      type: "interval",
      intervalMinutes: 10,
      script: "feedback:fix"
    },
    dailyReport: {
      label: "Daily Report Summary",
      enabled: false,
      type: "daily",
      time: "11:00",
      script: "daily:report"
    }
  }
};

export async function ensureSchedulerDirs() {
  await mkdir(schedulerLogsDir, { recursive: true });
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJson(filePath, data) {
  await ensureSchedulerDirs();
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function mergeConfig(config) {
  const next = {
    ...defaultSchedulerConfig,
    ...(config ?? {}),
    jobs: {}
  };
  for (const [id, job] of Object.entries(defaultSchedulerConfig.jobs)) {
    next.jobs[id] = {
      ...job,
      ...(config?.jobs?.[id] ?? {})
    };
  }
  return next;
}

export async function readSchedulerConfig() {
  return mergeConfig(await readJson(schedulerConfigPath, null));
}

export async function writeSchedulerConfig(config) {
  const next = mergeConfig(config);
  await writeJson(schedulerConfigPath, next);
  return next;
}

export async function readSchedulerState() {
  return await readJson(schedulerStatePath, {
    running: false,
    pid: null,
    startedAt: null,
    lastHeartbeatAt: null,
    currentJob: null,
    jobs: {}
  });
}

export async function writeSchedulerState(patch) {
  const current = await readSchedulerState();
  const next = {
    ...current,
    ...patch,
    jobs: {
      ...(current.jobs ?? {}),
      ...(patch.jobs ?? {})
    }
  };
  await writeJson(schedulerStatePath, next);
  return next;
}

export function killPid(pid, signal = "SIGTERM") {
  if (!pid) return false;
  try {
    process.kill(Number(pid), signal);
    return true;
  } catch (error) {
    if (error?.code === "ESRCH") return false;
    throw error;
  }
}

export function killProcessGroup(processGroupId, signal = "SIGTERM") {
  if (!processGroupId) return false;
  return killPid(-Math.abs(Number(processGroupId)), signal);
}

export async function markCurrentJobInterrupted(reason) {
  const state = await readSchedulerState();
  const currentJob = state.currentJob;
  if (!currentJob?.id) return null;

  const finishedAt = new Date().toISOString();
  await writeSchedulerState({
    currentJob: null,
    lastHeartbeatAt: finishedAt,
    jobs: {
      [currentJob.id]: {
        ...(state.jobs?.[currentJob.id] ?? {}),
        status: "failed",
        lastFinishedAt: finishedAt,
        lastExitCode: null,
        lastError: reason,
        lastOutput: ""
      }
    }
  });
  await appendSchedulerLog(`interrupted ${currentJob.id}: ${reason}`);
  return currentJob;
}

export async function appendSchedulerLog(message) {
  await ensureSchedulerDirs();
  await writeFile(schedulerLogPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

export async function tailSchedulerLog(limit = 80) {
  try {
    const lines = (await readFile(schedulerLogPath, "utf8")).trimEnd().split("\n");
    return lines.slice(-limit);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

export function isPidRunning(pid) {
  if (!pid) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

export async function stopCurrentSchedulerJob(signal = "SIGTERM") {
  const state = await readSchedulerState();
  const currentJob = state.currentJob;
  if (!currentJob?.id) return { attempted: false, reason: "no_current_job" };

  const processGroupId = currentJob.processGroupId ?? currentJob.pid;
  const pid = currentJob.pid;
  let signaled = false;
  try {
    signaled = processGroupId
      ? killProcessGroup(processGroupId, signal)
      : killPid(pid, signal);
  } catch (error) {
    await markCurrentJobInterrupted(`failed to stop child process: ${error.message}`);
    return { attempted: true, stopped: false, reason: error.message, pid: pid ?? null, processGroupId: processGroupId ?? null };
  }

  await markCurrentJobInterrupted(`scheduler stopped while job was running; signal=${signal}`);
  return {
    attempted: true,
    stopped: signaled,
    pid: pid ?? null,
    processGroupId: processGroupId ?? null
  };
}

export async function schedulerStatus() {
  const [config, state, logs] = await Promise.all([
    readSchedulerConfig(),
    readSchedulerState(),
    tailSchedulerLog()
  ]);
  const running = isPidRunning(state.pid);
  return {
    config,
    state: {
      ...state,
      running,
      pid: running ? state.pid : null
    },
    logs
  };
}

function shanghaiParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`
  };
}

export function isJobDue(jobId, job, jobState = {}, now = new Date()) {
  if (!job.enabled) return false;
  const parts = shanghaiParts(now);
  if (job.type === "daily") {
    return parts.time >= job.time && jobState.lastRunDate !== parts.date;
  }
  if (job.type === "interval") {
    const intervalMs = Math.max(1, Number(job.intervalMinutes ?? 10)) * 60 * 1000;
    const last = Date.parse(jobState.lastStartedAt ?? "");
    return !Number.isFinite(last) || now.getTime() - last >= intervalMs;
  }
  return false;
}

export async function runSchedulerJob(jobId, options = {}) {
  const config = await readSchedulerConfig();
  const job = config.jobs[jobId];
  if (!job) throw new Error(`Unknown scheduler job: ${jobId}`);

  const state = await readSchedulerState();
  if (state.currentJob) {
    throw new Error(`Scheduler is already running ${state.currentJob.label ?? state.currentJob.id}`);
  }

  const startedAt = new Date().toISOString();
  const currentJob = {
    id: jobId,
    label: job.label,
    script: job.script,
    source: options.source ?? "scheduler",
    startedAt
  };
  await writeSchedulerState({
    currentJob,
    jobs: {
      [jobId]: {
        ...(state.jobs?.[jobId] ?? {}),
        status: "running",
        lastStartedAt: startedAt,
        lastSource: currentJob.source
      }
    }
  });
  await appendSchedulerLog(`start ${jobId}: npm run ${job.script}`);

  return await new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", job.script], {
      cwd: rootDir,
      env: process.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const output = [];
    let settled = false;
    const heartbeat = setInterval(() => {
      writeSchedulerState({ lastHeartbeatAt: new Date().toISOString() }).catch((error) => console.error(error));
    }, 10000);
    const watchdog = setInterval(() => {
      if (settled || !child.pid || isPidRunning(child.pid)) return;
      finish(1, new Error(`Scheduler child process disappeared pid=${child.pid}`)).catch((error) => console.error(error));
    }, 15000);

    writeSchedulerState({
      currentJob: {
        ...currentJob,
        pid: child.pid,
        processGroupId: child.pid
      }
    }).catch((error) => console.error(error));

    async function finish(code, error = null) {
      if (settled) return;
      settled = true;
      clearInterval(heartbeat);
      clearInterval(watchdog);
      const finishedAt = new Date().toISOString();
      const text = output.join("").trim().slice(-4000);
      const parts = shanghaiParts(new Date());
      const exitCode = Number.isFinite(code) ? code : 1;
      const ok = exitCode === 0 && !error;
      await appendSchedulerLog(`${ok ? "done" : "failed"} ${jobId}: exit=${exitCode}${error ? `; ${error.message}` : ""}${text ? `; ${text}` : ""}`);
      await writeSchedulerState({
        currentJob: null,
        lastHeartbeatAt: finishedAt,
        jobs: {
          [jobId]: {
            status: ok ? "completed" : "failed",
            lastFinishedAt: finishedAt,
            lastExitCode: exitCode,
            lastRunDate: job.type === "daily" && ok ? parts.date : state.jobs?.[jobId]?.lastRunDate,
            lastError: error?.message,
            lastOutput: text
          }
        }
      });
      if (ok) resolve({ ok: true, code: exitCode, output: text });
      else reject(Object.assign(error ?? new Error(`Scheduler job ${jobId} exited with code ${exitCode}`), { code: exitCode, output: text }));
    }

    child.stdout.on("data", (chunk) => output.push(chunk.toString()));
    child.stderr.on("data", (chunk) => output.push(chunk.toString()));
    child.on("error", async (error) => {
      await finish(1, error);
    });
    child.on("close", async (code) => {
      await finish(code);
    });
  });
}
