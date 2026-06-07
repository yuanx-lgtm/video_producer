import { api, escapeHtml, formatLocalDateTime, pill, summaryCard } from "./ui.js";

export function tasksShell() {
  return `
    <section id="tasksTab" class="tab-panel">
      <div class="section-head">
        <div>
          <h3>Tasks</h3>
          <p>Inspect running, queued, scheduled, and recently completed local agent tasks.</p>
        </div>
      </div>
      <div id="taskSummary" class="summary-grid"></div>
      <div id="taskList" class="cards"></div>
    </section>`;
}

function isRetryableTask(task) {
  if (task.source && task.source !== "dashboard") return false;
  return task.status === "failed" && (
    task.taskType === "demo-workflow" ||
    task.taskType === "feedback-fix" ||
    task.name === "启动设计批准后的 Demo 流水线" ||
    task.name === "运行游戏反馈修复流水线" ||
    task.name === "Run Game Feedback Agent for ball-duel-arena" ||
    task.name === "Run Feedback Fix Pipeline for ball-duel-arena"
  );
}

function taskActions(task, date) {
  const retryButton = isRetryableTask(task)
    ? `<button class="secondary-button" data-task-action="retry" data-date="${escapeHtml(date)}" data-task-id="${escapeHtml(task.id)}">Retry</button>`
    : "";
  return `
    <div class="card-actions task-actions">
      ${retryButton}
      <button class="secondary-button danger-button" data-task-action="delete" data-date="${escapeHtml(date)}" data-task-id="${escapeHtml(task.id)}">Delete</button>
    </div>`;
}

function fileLink(label, filePath) {
  if (!filePath) return "";
  const url = `/files/${String(filePath).split("/").map(encodeURIComponent).join("/")}`;
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
}

function llmStatusBlock(task) {
  const status = task.llmStatus;
  if (!status && !task.currentPhaseLabel) return "";

  const files = status?.files ?? {};
  const links = [
    fileLink("prompt", files.promptPath),
    fileLink("stdout", files.stdoutPath),
    fileLink("stderr", files.stderrPath),
    fileLink("report", files.reportPath)
  ].filter(Boolean);

  return `
    <section class="llm-status-block">
      <div class="llm-status-head">
        <strong>LLM 当前状态</strong>
        ${status?.status ? pill(status.status, status.status === "failed" ? "bad" : status.status === "completed" ? "good" : "warn") : ""}
      </div>
      ${task.currentPhaseLabel ? `<p><strong>流水线阶段:</strong> ${escapeHtml(task.currentPhaseLabel)}</p>` : ""}
      ${status?.agent || status?.action ? `<p><strong>${escapeHtml(status.agent ?? "LLM")}</strong>${status.action ? ` · ${escapeHtml(status.action)}` : ""}</p>` : ""}
      ${status?.stage ? `<p class="muted">阶段 ${escapeHtml(status.stage)}</p>` : ""}
      ${status?.summary ? `<p>${escapeHtml(status.summary)}</p>` : ""}
      ${status?.updatedAt ? `<p class="muted">LLM 更新时间 ${escapeHtml(formatLocalDateTime(status.updatedAt))}</p>` : ""}
      ${links.length > 0 ? `<div class="llm-status-links">${links.join("")}</div>` : ""}
    </section>`;
}

function taskCard(task, date, actionsEnabled = false) {
  const finishedAt = task.finishedAt ?? task.updatedAt;
  return `
    <article class="task-card ${escapeHtml(task.tone ?? task.status ?? "")}">
      <div class="task-top">
        <div>
          <h3>${escapeHtml(task.name)}</h3>
          <div class="idea-meta">
            ${pill(task.statusLabel ?? task.status ?? "未知", task.tone === "failed" ? "bad" : task.tone === "completed" ? "good" : task.tone === "queued" ? "warn" : "")}
            ${pill(task.sourceLabel ?? task.source ?? "本地任务")}
            ${task.target ? pill(task.target) : ""}
          </div>
        </div>
        <div class="task-eta">
          <span>${escapeHtml(task.nextRunAt ? "下次/位置" : "预计耗时")}</span>
          <strong>${escapeHtml(task.nextRunAt ?? task.eta ?? "未知")}</strong>
        </div>
      </div>
      ${task.eta && task.nextRunAt ? `<p><strong>预计耗时:</strong> ${escapeHtml(task.eta)}</p>` : ""}
      ${task.nextStep ? `<p><strong>下一步:</strong> ${escapeHtml(task.nextStep)}</p>` : ""}
      ${task.detail ? `<p>${escapeHtml(task.detail)}</p>` : ""}
      ${llmStatusBlock(task)}
      ${task.retryOf ? `<p class="muted">重试自 ${escapeHtml(task.retryOf)}${task.attempt ? `，第 ${escapeHtml(task.attempt)} 次` : ""}</p>` : ""}
      ${task.createdAt ? `<p class="muted">触发时间 ${escapeHtml(formatLocalDateTime(task.createdAt))}</p>` : ""}
      ${finishedAt ? `<p class="muted">最近更新时间 ${escapeHtml(formatLocalDateTime(finishedAt))}</p>` : ""}
      ${actionsEnabled ? taskActions(task, date) : ""}
    </article>`;
}

function dateValue(value) {
  const time = Date.parse(value ?? "");
  return Number.isFinite(time) ? time : 0;
}

function taskSortValue(task) {
  return Math.max(
    dateValue(task.updatedAt),
    dateValue(task.finishedAt),
    dateValue(task.createdAt),
    dateValue(task.nextRunAt)
  );
}

function sortNewestFirst(items = []) {
  return [...items].sort((a, b) => {
    const byTime = taskSortValue(b) - taskSortValue(a);
    if (byTime !== 0) return byTime;
    return String(b.id ?? "").localeCompare(String(a.id ?? ""));
  });
}

export function renderTasks({ els, currentDay, state }) {
  const day = currentDay();
  const tasks = day?.tasks ?? { events: [], scheduled: [], completed: [] };
  const allTasks = [...tasks.events, ...tasks.scheduled, ...tasks.completed];
  els.taskSummary.innerHTML = [
    summaryCard("运行中", tasks.runningCount ?? 0),
    summaryCard("排队中", tasks.queuedCount ?? 0),
    summaryCard("已计划", tasks.scheduledCount ?? 0),
    summaryCard("显示总数", allTasks.length)
  ].join("");

  if (allTasks.length === 0) {
    els.taskList.innerHTML = `<div class="empty">还没有找到任务状态。</div>`;
    return;
  }

  const sections = [
    ["手动触发任务", sortNewestFirst(tasks.events), true],
    ["后续定时任务", tasks.scheduled, false],
    ["当前产物状态", sortNewestFirst(tasks.completed), false]
  ];

  els.taskList.innerHTML = sections
    .filter(([, items]) => items.length > 0)
    .map(
      ([title, items, actionsEnabled]) => `
        <section class="task-section">
          <h3>${escapeHtml(title)}</h3>
          <div class="task-list">${items.map((task) => taskCard(task, state.selectedDate, actionsEnabled)).join("")}</div>
        </section>`
    )
    .join("");
}

export async function handleTaskAction({ setStatus, loadState }, button) {
  const action = button.dataset.taskAction;
  const date = button.dataset.date;
  const taskId = button.dataset.taskId;
  if (!date || !taskId) return;

  if (action === "delete") {
    const confirmed = window.confirm("删除这条任务记录？如果它正在运行，会同时停止对应的 LLM/流水线进程；不会删除视频、日志或其它产物文件。");
    if (!confirmed) return;
    setStatus("Stopping and deleting task");
    await api(`/api/tasks/${date}/${taskId}`, { method: "DELETE" });
    await loadState();
    return;
  }

  if (action === "retry") {
    setStatus("Retrying task");
    await api(`/api/tasks/${date}/${taskId}/retry`, { method: "POST" });
    await loadState();
  }
}
