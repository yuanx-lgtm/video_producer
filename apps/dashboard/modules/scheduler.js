import { api, escapeHtml, formatLocalDateTime, summaryCard } from "./ui.js";

export function schedulerShell() {
  return `
    <section id="schedulerTab" class="tab-panel">
      <div class="section-head">
        <div>
          <h3>Scheduler</h3>
          <p>Control the local always-on scheduler process for recurring production jobs.</p>
        </div>
        <div class="card-actions no-margin">
          <button id="startSchedulerButton" class="primary-button">Start</button>
          <button id="stopSchedulerButton" class="secondary-button">Stop</button>
          <button id="saveSchedulerConfigButton" class="secondary-button">Save Config</button>
        </div>
      </div>
      <div id="schedulerSummary" class="summary-grid"></div>
      <section class="panel-block">
        <label class="toggle">
          <input id="schedulerEnabled" type="checkbox">
          <span>Scheduler enabled</span>
        </label>
        <div id="schedulerJobs" class="scheduler-jobs"></div>
      </section>
      <section class="panel-block">
        <div class="section-head compact">
          <div>
            <h3>Recent Scheduler Log</h3>
          </div>
        </div>
        <pre id="schedulerLogs" class="json-block"></pre>
      </section>
    </section>`;
}

function jobStateLabel(jobState) {
  if (!jobState?.status) return "never run";
  if (jobState.status === "running") return "running";
  if (jobState.status === "completed") return "completed";
  if (jobState.status === "failed") return "failed";
  return jobState.status;
}

function schedulerJobCard(jobId, job, jobState = {}) {
  const scheduleControl = job.type === "daily"
    ? `
      <label>
        <span>Time</span>
        <input data-scheduler-job="${escapeHtml(jobId)}" data-scheduler-field="time" type="time" value="${escapeHtml(job.time ?? "09:00")}">
      </label>`
    : `
      <label>
        <span>Interval minutes</span>
        <input data-scheduler-job="${escapeHtml(jobId)}" data-scheduler-field="intervalMinutes" type="number" min="1" max="1440" value="${escapeHtml(job.intervalMinutes ?? 10)}">
      </label>`;

  return `
    <article class="scheduler-job" data-job-id="${escapeHtml(jobId)}">
      <div class="scheduler-job-top">
        <div>
          <label class="toggle">
            <input data-scheduler-job="${escapeHtml(jobId)}" data-scheduler-field="enabled" type="checkbox" ${job.enabled ? "checked" : ""}>
            <span>${escapeHtml(job.label ?? jobId)}</span>
          </label>
          <div class="idea-meta">
            <span class="pill">${escapeHtml(job.script)}</span>
            <span class="pill">${escapeHtml(job.type)}</span>
            <span class="pill">${escapeHtml(jobStateLabel(jobState))}</span>
          </div>
        </div>
        <div class="card-actions no-margin">
          <button class="secondary-button" data-scheduler-action="run" data-job-id="${escapeHtml(jobId)}">Run Now</button>
        </div>
      </div>
      <div class="config-grid scheduler-job-grid">
        ${scheduleControl}
        <label>
          <span>Last started</span>
          <input value="${escapeHtml(jobState.lastStartedAt ? formatLocalDateTime(jobState.lastStartedAt) : "never")}" disabled>
        </label>
        <label>
          <span>Last finished</span>
          <input value="${escapeHtml(jobState.lastFinishedAt ? formatLocalDateTime(jobState.lastFinishedAt) : "never")}" disabled>
        </label>
      </div>
      ${jobState.lastError ? `<p class="muted">${escapeHtml(jobState.lastError)}</p>` : ""}
    </article>`;
}

export function renderScheduler({ els, state }) {
  const scheduler = state.data?.scheduler ?? {};
  const config = scheduler.config ?? { enabled: false, jobs: {} };
  const schedulerState = scheduler.state ?? {};
  const jobs = config.jobs ?? {};
  const currentJob = schedulerState.currentJob;

  els.schedulerSummary.innerHTML = [
    summaryCard("Status", schedulerState.running ? "running" : "stopped"),
    summaryCard("PID", schedulerState.pid ?? "none"),
    summaryCard("Heartbeat", schedulerState.lastHeartbeatAt ? formatLocalDateTime(schedulerState.lastHeartbeatAt) : "none"),
    summaryCard("Current job", currentJob?.label ?? currentJob?.id ?? "idle")
  ].join("");

  els.schedulerEnabled.checked = Boolean(config.enabled);
  els.schedulerJobs.innerHTML = Object.entries(jobs)
    .map(([jobId, job]) => schedulerJobCard(jobId, job, schedulerState.jobs?.[jobId]))
    .join("");
  els.schedulerLogs.textContent = (scheduler.logs ?? []).join("\n");
  els.startSchedulerButton.disabled = Boolean(schedulerState.running);
  els.stopSchedulerButton.disabled = !schedulerState.running;
}

function configFromDom({ els, state }) {
  const current = state.data?.scheduler?.config ?? { jobs: {} };
  const next = {
    ...current,
    enabled: els.schedulerEnabled.checked,
    jobs: {}
  };

  for (const [jobId, job] of Object.entries(current.jobs ?? {})) {
    next.jobs[jobId] = { ...job };
  }

  els.schedulerJobs.querySelectorAll("[data-scheduler-job]").forEach((input) => {
    const jobId = input.dataset.schedulerJob;
    const field = input.dataset.schedulerField;
    if (!next.jobs[jobId]) return;
    if (field === "enabled") next.jobs[jobId].enabled = input.checked;
    else if (field === "intervalMinutes") next.jobs[jobId].intervalMinutes = Number(input.value);
    else next.jobs[jobId][field] = input.value;
  });

  return next;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runningSchedulerJob(status, jobId) {
  const state = status?.state ?? {};
  const currentJob = state.currentJob;
  if (currentJob?.id === jobId) return currentJob;
  if (state.jobs?.[jobId]?.status !== "running") return null;
  return {
    id: jobId,
    label: status?.config?.jobs?.[jobId]?.label,
    script: status?.config?.jobs?.[jobId]?.script
  };
}

async function waitForSchedulerJobStart(jobId, isRunFinished) {
  const startedAt = Date.now();
  while (!isRunFinished() && Date.now() - startedAt < 20000) {
    await sleep(600);
    const status = await api("/api/scheduler").catch(() => null);
    const runningJob = runningSchedulerJob(status, jobId);
    if (runningJob) return runningJob;
  }
  return null;
}

export async function handleSchedulerAction(context, action, button = null) {
  const { setStatus, loadState } = context;
  if (action === "start") {
    setStatus("Starting scheduler");
    await api("/api/scheduler/start", { method: "POST" });
  }
  if (action === "stop") {
    setStatus("Stopping scheduler");
    await api("/api/scheduler/stop", { method: "POST" });
  }
  if (action === "save") {
    setStatus("Saving scheduler");
    await api("/api/scheduler/config", {
      method: "POST",
      body: JSON.stringify({ config: configFromDom(context) })
    });
  }
  if (action === "run") {
    const jobId = button?.dataset.jobId;
    if (!jobId) return;
    setStatus("Running scheduler job");
    let runFinished = false;
    let runError = null;
    const runRequest = api(`/api/scheduler/jobs/${jobId}/run`, { method: "POST" })
      .catch((error) => {
        runError = error;
      })
      .finally(() => {
        runFinished = true;
      });
    const runningJob = await waitForSchedulerJobStart(jobId, () => runFinished);
    if (runningJob) {
      const label = runningJob.label ?? runningJob.id;
      const script = runningJob.script ? ` (${runningJob.script})` : "";
      window.alert(`Scheduler job started: ${label}${script}`);
    }
    await runRequest;
    if (runError) throw runError;
  }
  await loadState();
}
