import { handleDesignAction, renderDesigns, saveDailyRunConfig, saveDesignForm, syncDailyRunWeightInput } from "./modules/designs.js";
import { renderLayout } from "./modules/layout.js";
import { renderLogs } from "./modules/logs.js";
import { renderOverview } from "./modules/overview.js";
import { handleSchedulerAction, renderScheduler } from "./modules/scheduler.js";
import { handleTaskAction, renderTasks } from "./modules/tasks.js";
import { api, escapeHtml } from "./modules/ui.js";
import { handleVideoDeleteAction, handleVideoFeedbackAction, renderVideos, saveVideoConfig } from "./modules/videos.js";

const state = {
  data: null,
  selectedDate: null,
  activeTab: "overview",
  expandedDesigns: new Set(),
  expandedVideoGroups: new Set(),
  designTextDrafts: new Map(),
  designTextSourceKeys: new Map(),
  dirtyDesignTextIds: new Set()
};

const refreshIntervalMs = 3000;
let refreshInFlight = false;

renderLayout();

const els = {
  dateSelect: document.querySelector("#dateSelect"),
  refreshButton: document.querySelector("#refreshButton"),
  statusBadge: document.querySelector("#statusBadge"),
  overviewTab: document.querySelector("#overviewTab"),
  designsTab: document.querySelector("#designsTab"),
  videosTab: document.querySelector("#videosTab"),
  tasksTab: document.querySelector("#tasksTab"),
  schedulerTab: document.querySelector("#schedulerTab"),
  logsTab: document.querySelector("#logsTab"),
  overviewSummary: document.querySelector("#overviewSummary"),
  overviewDetails: document.querySelector("#overviewDetails"),
  designSummary: document.querySelector("#designSummary"),
  designList: document.querySelector("#designList"),
  videoConfigSection: document.querySelector("#videoConfigSection"),
  videoCaptureStatus: document.querySelector("#videoCaptureStatus"),
  videosList: document.querySelector("#videosList"),
  logsList: document.querySelector("#logsList"),
  videoSummary: document.querySelector("#videoSummary"),
  dailyRunConfig: document.querySelector("#dailyRunConfig"),
  taskSummary: document.querySelector("#taskSummary"),
  taskList: document.querySelector("#taskList"),
  schedulerSummary: document.querySelector("#schedulerSummary"),
  schedulerJobs: document.querySelector("#schedulerJobs"),
  schedulerLogs: document.querySelector("#schedulerLogs"),
  schedulerEnabled: document.querySelector("#schedulerEnabled"),
  startSchedulerButton: document.querySelector("#startSchedulerButton"),
  stopSchedulerButton: document.querySelector("#stopSchedulerButton"),
  saveSchedulerConfigButton: document.querySelector("#saveSchedulerConfigButton"),
  logsSummary: document.querySelector("#logsSummary"),
  saveVideoConfigButton: document.querySelector("#saveVideoConfigButton"),
  videoCountPerGame: document.querySelector("#videoCountPerGame"),
  videoDurationSec: document.querySelector("#videoDurationSec"),
  gameConfigList: document.querySelector("#gameConfigList"),
  designDialog: document.querySelector("#designDialog"),
  designForm: document.querySelector("#designForm")
};

function currentDay() {
  return state.data?.days?.find((day) => day.date === state.selectedDate) ?? null;
}

function setStatus(text) {
  els.statusBadge.textContent = text;
}

function hasActiveWork() {
  const days = state.data?.days ?? [];
  return days.some((day) => (day.tasks?.events ?? []).some((task) => task.status === "running" || task.status === "queued"));
}

function collapseKey(type, id) {
  return `${state.selectedDate || "none"}:${type}:${id}`;
}

function isCollapsed(type, id) {
  const store = type === "design" ? state.expandedDesigns : state.expandedVideoGroups;
  return !store.has(collapseKey(type, id));
}

function toggleCollapsed(type, id) {
  const store = type === "design" ? state.expandedDesigns : state.expandedVideoGroups;
  const key = collapseKey(type, id);
  if (store.has(key)) store.delete(key);
  else store.add(key);
}

function collapseButtonFromClick(event, root) {
  const button = event.target.closest("button[data-collapse-type]");
  if (button && root.contains(button)) return button;

  const head = event.target.closest(".collapsible-head");
  if (!head || !root.contains(head)) return null;
  if (event.target.closest("a, button, input, select, textarea")) return null;
  return head.querySelector("button[data-collapse-type]");
}

function context() {
  return {
    els,
    state,
    currentDay,
    isCollapsed,
    setStatus,
    loadState
  };
}

async function loadState() {
  setStatus("Loading");
  state.data = await api("/api/state");
  if (!state.selectedDate) {
    state.selectedDate = state.data.dates[0] ?? "";
  }
  render();
  setStatus("Ready");
}

async function refreshState({ quiet = false } = {}) {
  if (refreshInFlight) return;
  refreshInFlight = true;
  try {
    if (!quiet) setStatus("Loading");
    state.data = await api("/api/state");
    if (!state.selectedDate) {
      state.selectedDate = state.data.dates[0] ?? "";
    }
    render();
    setStatus(quiet ? "Live" : "Ready");
  } catch (error) {
    setStatus("Error");
    if (!quiet) window.alert(error.message);
  } finally {
    refreshInFlight = false;
  }
}

function shouldAutoRefresh() {
  if (state.activeTab === "tasks" && hasActiveWork()) return true;
  if (state.activeTab === "videos") {
    return currentDay()?.videoCaptureStatus?.status === "running";
  }
  return false;
}

function renderDateSelect() {
  els.dateSelect.innerHTML = state.data.dates
    .map((date) => `<option value="${escapeHtml(date)}">${escapeHtml(date)}</option>`)
    .join("");
  els.dateSelect.value = state.selectedDate;
  els.dateSelect.disabled = state.data.dates.length === 0;
}

function renderTabs() {
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === state.activeTab);
  });
  els.overviewTab.classList.toggle("active", state.activeTab === "overview");
  els.designsTab.classList.toggle("active", state.activeTab === "designs");
  els.videosTab.classList.toggle("active", state.activeTab === "videos");
  els.tasksTab.classList.toggle("active", state.activeTab === "tasks");
  els.schedulerTab.classList.toggle("active", state.activeTab === "scheduler");
  els.logsTab.classList.toggle("active", state.activeTab === "logs");
}

function render() {
  const ctx = context();
  renderDateSelect();
  renderTabs();
  renderOverview(ctx);
  renderDesigns(ctx);
  renderVideos(ctx);
  renderTasks(ctx);
  renderScheduler(ctx);
  renderLogs(ctx);
}

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.activeTab = button.dataset.tab;
    render();
  });
});

els.dateSelect.addEventListener("change", () => {
  state.selectedDate = els.dateSelect.value;
  render();
});

els.refreshButton.addEventListener("click", () => {
  refreshState().catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.saveVideoConfigButton.addEventListener("click", () => {
  saveVideoConfig(context()).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.videoConfigSection.addEventListener("click", (event) => {
  const collapseButton = collapseButtonFromClick(event, els.videoConfigSection);
  if (!collapseButton) return;
  toggleCollapsed(collapseButton.dataset.collapseType, collapseButton.dataset.collapseId);
  renderVideos(context());
});

els.videosList.addEventListener("click", (event) => {
  const collapseButton = collapseButtonFromClick(event, els.videosList);
  if (collapseButton) {
    toggleCollapsed(collapseButton.dataset.collapseType, collapseButton.dataset.collapseId);
    renderVideos(context());
    return;
  }

  const button = event.target.closest("button[data-video-action]");
  if (!button) return;
  const action = button.dataset.videoAction;
  const handler = action === "delete-video" ? handleVideoDeleteAction : handleVideoFeedbackAction;
  handler(context(), button).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.designList.addEventListener("click", (event) => {
  const collapseButton = collapseButtonFromClick(event, els.designList);
  if (collapseButton) {
    toggleCollapsed(collapseButton.dataset.collapseType, collapseButton.dataset.collapseId);
    renderDesigns(context());
    return;
  }

  const button = event.target.closest("button[data-design-action]");
  if (!button) return;
  handleDesignAction(context(), button.dataset.designAction, button.dataset.date, button.dataset.game).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.designList.addEventListener("input", (event) => {
  const editor = event.target.closest("textarea[data-design-editor]");
  if (!editor) return;
  const key = `${state.selectedDate || "none"}:${editor.dataset.game}`;
  state.designTextDrafts.set(key, editor.value);
  state.dirtyDesignTextIds.add(key);
});

els.taskList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-task-action]");
  if (!button) return;
  handleTaskAction(context(), button).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.dailyRunConfig.addEventListener("input", (event) => {
  const input = event.target.closest("[data-category-weight]");
  if (!input) return;
  syncDailyRunWeightInput(els.dailyRunConfig, input);
});

els.dailyRunConfig.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-daily-run-config-action]");
  if (!button) return;
  saveDailyRunConfig(context()).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.startSchedulerButton.addEventListener("click", () => {
  handleSchedulerAction(context(), "start").catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.stopSchedulerButton.addEventListener("click", () => {
  handleSchedulerAction(context(), "stop").catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.saveSchedulerConfigButton.addEventListener("click", () => {
  handleSchedulerAction(context(), "save").catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.schedulerJobs.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-scheduler-action]");
  if (!button) return;
  handleSchedulerAction(context(), button.dataset.schedulerAction, button).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

els.designForm.addEventListener("submit", (event) => {
  event.preventDefault();
  saveDesignForm(context()).catch((error) => {
    setStatus("Error");
    window.alert(error.message);
  });
});

setInterval(() => {
  if (!state.data || !shouldAutoRefresh()) return;
  refreshState({ quiet: true });
}, refreshIntervalMs);

loadState().catch((error) => {
  setStatus("Error");
  document.querySelector(".content").insertAdjacentHTML(
    "beforeend",
    `<div class="empty">Failed to load dashboard: ${escapeHtml(error.message)}</div>`
  );
});
