import { spawn } from "node:child_process";
import {
  appendSchedulerLog,
  isPidRunning,
  readSchedulerConfig,
  readSchedulerState,
  rootDir,
  runSchedulerJob,
  schedulerStatus,
  stopCurrentSchedulerJob,
  writeSchedulerConfig,
  writeSchedulerState
} from "../scheduler/scheduler-utils.mjs";
import { readBody, safeSegment, sendError, sendJson } from "./common.mjs";

export async function readDashboardSchedulerState() {
  return await schedulerStatus();
}

async function startScheduler() {
  const state = await readSchedulerState();
  if (isPidRunning(state.pid)) return await schedulerStatus();

  const child = spawn(process.execPath, ["scripts/scheduler/local-scheduler.mjs"], {
    cwd: rootDir,
    detached: true,
    stdio: "ignore"
  });
  child.unref();
  await writeSchedulerState({
    running: true,
    pid: child.pid,
    startedAt: new Date().toISOString(),
    lastHeartbeatAt: new Date().toISOString()
  });
  await appendSchedulerLog(`dashboard started scheduler pid=${child.pid}`);
  return await schedulerStatus();
}

async function stopScheduler() {
  const state = await readSchedulerState();
  await stopCurrentSchedulerJob("SIGTERM");
  if (isPidRunning(state.pid)) {
    process.kill(Number(state.pid), "SIGTERM");
    await appendSchedulerLog(`dashboard stopped scheduler pid=${state.pid}`);
  }
  await writeSchedulerState({
    running: false,
    pid: null,
    stoppedAt: new Date().toISOString(),
    currentJob: null
  });
  return await schedulerStatus();
}

export async function handleSchedulerApi(req, res, pathname) {
  if (pathname === "/api/scheduler") {
    if (req.method !== "GET") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    sendJson(res, 200, await schedulerStatus());
    return true;
  }

  if (pathname === "/api/scheduler/start") {
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    sendJson(res, 200, await startScheduler());
    return true;
  }

  if (pathname === "/api/scheduler/stop") {
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    sendJson(res, 200, await stopScheduler());
    return true;
  }

  if (pathname === "/api/scheduler/config") {
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    const body = await readBody(req);
    await writeSchedulerConfig(body.config ?? body);
    sendJson(res, 200, await schedulerStatus());
    return true;
  }

  const runMatch = pathname.match(/^\/api\/scheduler\/jobs\/([^/]+)\/run$/);
  if (runMatch) {
    const [, jobId] = runMatch;
    if (!safeSegment(jobId)) {
      sendError(res, 400, "Invalid scheduler job id");
      return true;
    }
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    try {
      await runSchedulerJob(jobId, { source: "dashboard" });
    } catch (error) {
      sendError(res, 500, error.message ?? "Scheduler job failed");
      return true;
    }
    sendJson(res, 200, await schedulerStatus());
    return true;
  }

  return false;
}
