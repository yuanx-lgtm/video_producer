import {
  appendSchedulerLog,
  ensureSchedulerDirs,
  isJobDue,
  readSchedulerConfig,
  readSchedulerState,
  runSchedulerJob,
  stopCurrentSchedulerJob,
  writeSchedulerConfig,
  writeSchedulerState
} from "./scheduler-utils.mjs";

const startedAt = new Date().toISOString();

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function initialize() {
  await ensureSchedulerDirs();
  await writeSchedulerConfig(await readSchedulerConfig());
  await writeSchedulerState({
    running: true,
    pid: process.pid,
    startedAt,
    lastHeartbeatAt: startedAt,
    currentJob: null
  });
  await appendSchedulerLog(`scheduler started pid=${process.pid}`);
}

async function shutdown(signal) {
  await appendSchedulerLog(`scheduler stopping signal=${signal}`);
  await stopCurrentSchedulerJob(signal);
  await writeSchedulerState({
    running: false,
    pid: null,
    stoppedAt: new Date().toISOString(),
    currentJob: null
  });
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM").catch(() => process.exit(0)));
process.on("SIGINT", () => shutdown("SIGINT").catch(() => process.exit(0)));

await initialize();

while (true) {
  const config = await readSchedulerConfig();
  const state = await readSchedulerState();
  await writeSchedulerState({
    running: true,
    pid: process.pid,
    lastHeartbeatAt: new Date().toISOString()
  });

  if (config.enabled && !state.currentJob) {
    for (const [jobId, job] of Object.entries(config.jobs ?? {})) {
      const latestState = await readSchedulerState();
      if (latestState.currentJob) break;
      if (!isJobDue(jobId, job, latestState.jobs?.[jobId] ?? {})) continue;
      try {
        await runSchedulerJob(jobId, { source: "scheduler" });
      } catch (error) {
        await appendSchedulerLog(`job ${jobId} failed: ${error.message}`);
      }
    }
  }

  await sleep(Math.max(5, Number(config.tickSeconds ?? 30)) * 1000);
}
