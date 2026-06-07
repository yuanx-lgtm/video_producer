import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { ensureDailyDirs, readJson, writeJson } from "../lib/daily-utils.mjs";
import { readLlmStatus } from "../lib/llm-status.mjs";
import { automationsDir, exists, nowIso, outputsDir, rootDir, safeSegment, sendError, sendJson } from "./common.mjs";

function taskEventsPath(date) {
  return path.join(outputsDir, date, "tasks", "task-events.json");
}

export async function readTaskEvents(date) {
  return await readJson(taskEventsPath(date), []);
}

export async function appendTaskEvent(date, event) {
  await ensureDailyDirs(date);
  const filePath = taskEventsPath(date);
  await mkdir(path.dirname(filePath), { recursive: true });
  const current = await readJson(filePath, []);
  const next = [
    ...current,
    {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      date,
      createdAt: nowIso(),
      ...event
    }
  ];
  await writeJson(filePath, next);
  return next[next.length - 1];
}

export async function updateTaskEvent(date, taskId, patch) {
  const filePath = taskEventsPath(date);
  const current = await readJson(filePath, []);
  const next = current.map((event) =>
    event.id === taskId
      ? {
          ...event,
          ...patch,
          updatedAt: nowIso()
        }
      : event
  );
  await writeJson(filePath, next);
  return next.find((event) => event.id === taskId) ?? null;
}

export async function deleteTaskEvent(date, taskId) {
  const filePath = taskEventsPath(date);
  const current = await readJson(filePath, []);
  const target = current.find((event) => event.id === taskId) ?? null;
  if (!target) return { deleted: false, reason: "not_found" };

  const stopped = await stopTaskProcess(date, target);
  const next = current.filter((event) => event.id !== taskId);
  await writeJson(filePath, next);
  await deleteTaskLlmStatus(date, taskId);
  return { deleted: true, task: target, stopped };
}

function taskLockKeys(date, task) {
  if (Array.isArray(task.lockKeys) && task.lockKeys.length > 0) return task.lockKeys;
  const keys = [`date:${date}`];
  const target = String(task.target ?? "").split("/")[0];
  if (target) keys.push(`game:${target}`);
  return keys;
}

function hasLockConflict(date, task, lockedKeys) {
  return taskLockKeys(date, task).some((key) => lockedKeys.has(key));
}

let queueDispatching = false;
let queueDispatchRequested = false;

export async function runDashboardTaskQueue(date) {
  if (queueDispatching) {
    queueDispatchRequested = true;
    return;
  }
  queueDispatching = true;
  try {
    do {
      queueDispatchRequested = false;
      const events = await readTaskEvents(date);
      const lockedKeys = new Set();
      for (const event of events) {
        if (event.source === "dashboard" && event.status === "running") {
          for (const key of taskLockKeys(date, event)) lockedKeys.add(key);
        }
      }

      for (const event of events) {
        if (event.source !== "dashboard" || event.status !== "queued") continue;
        const runnerType = taskRunnerType(event);
        if (!runnerType || hasLockConflict(date, event, lockedKeys)) continue;

        const task = await updateTaskEvent(date, event.id, {
          status: "running",
          eta: runnerType === "demo-workflow"
            ? "正在启动 demo 推进流水线"
            : "正在启动 LLM Coding、LLM Testing 和验证视频录制"
        });
        for (const key of taskLockKeys(date, task ?? event)) lockedKeys.add(key);
        if (runnerType === "demo-workflow") runDemoWorkflowTask(date, event.id);
        if (runnerType === "feedback-fix") runFeedbackAgentTask(date, event.id);
      }
    } while (queueDispatchRequested);
  } finally {
    queueDispatching = false;
  }
}

function taskRunnerType(task) {
  if (task.taskType === "demo-workflow" || task.name === "启动设计批准后的 Demo 流水线") return "demo-workflow";
  if (
    task.taskType === "feedback-fix" ||
    task.name === "运行游戏反馈修复流水线" ||
    task.name === "Run Game Feedback Agent for ball-duel-arena" ||
    task.name === "Run Feedback Fix Pipeline for ball-duel-arena"
  ) {
    return "feedback-fix";
  }
  return null;
}

export async function retryTaskEvent(date, taskId) {
  const current = await readTaskEvents(date);
  const target = current.find((event) => event.id === taskId) ?? null;
  if (!target) return { retried: false, reason: "not_found" };
  if (target.source !== "dashboard") return { retried: false, reason: "not_dashboard_task", task: target };
  if (target.status !== "failed") return { retried: false, reason: "not_failed", task: target };

  const runnerType = taskRunnerType(target);
  if (!runnerType) return { retried: false, reason: "not_retryable", task: target };

  const attempt = Number(target.attempt ?? 1) + 1;
  const { id, createdAt, updatedAt, finishedAt, ...retrySource } = target;
  const task = await appendTaskEvent(date, {
    ...retrySource,
    status: "queued",
    taskType: runnerType,
    retryOf: target.retryOf ?? target.id,
    attempt,
    eta: runnerType === "demo-workflow"
      ? "已入队，等待没有冲突的任务完成后启动 demo 推进流水线"
      : "已入队，等待没有冲突的任务完成后启动反馈修复流水线",
    detail: `手动重试第 ${attempt} 次。上一轮失败信息：${target.detail ?? "无详情"}`
  });

  await runDashboardTaskQueue(date);

  return { retried: true, task };
}

export function runFeedbackAgentTask(date, taskId) {
  const child = spawn(process.execPath, ["scripts/feedback/feedback-fix-run.mjs", "--date", date, "--task-id", taskId], {
    cwd: rootDir,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  trackChildTask(child, date, taskId, {
    fallbackDetail: "feedback:fix exited",
    successEta: "已完成，验证视频可在 Videos 中查看"
  });
}

export function runDemoWorkflowTask(date, taskId) {
  const child = spawn(process.execPath, ["scripts/demo/demo-run-approved.mjs", "--date", date, "--task-id", taskId], {
    cwd: rootDir,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  trackChildTask(child, date, taskId, {
    fallbackDetail: "demo:run-approved exited",
    successEta: "已完成，后续产物可在对应标签页查看"
  });
}

export async function handleTaskApi(req, res, pathname) {
  const match = pathname.match(/^\/api\/tasks\/([^/]+)\/([^/]+)(?:\/(retry))?$/);
  if (!match) return false;

  const [, date, taskId, action] = match;
  if (!safeSegment(date) || !safeSegment(taskId)) {
    sendError(res, 400, "Invalid task route");
    return true;
  }

  if (action === "retry") {
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    const result = await retryTaskEvent(date, taskId);
    if (!result.retried) {
      sendError(res, result.reason === "not_found" ? 404 : 400, `Task cannot be retried: ${result.reason}`);
      return true;
    }
    sendJson(res, 200, { ok: true, task: result.task });
    return true;
  }

  if (req.method !== "DELETE") {
    sendError(res, 405, "Method not allowed");
    return true;
  }

  const result = await deleteTaskEvent(date, taskId);
  if (!result.deleted) {
    sendError(res, result.reason === "not_found" ? 404 : 400, `Task cannot be deleted: ${result.reason}`);
    return true;
  }
  sendJson(res, 200, { ok: true, task: result.task, stopped: result.stopped });
  return true;
}

function trackChildTask(child, date, taskId, { fallbackDetail, successEta }) {
  const output = [];
  updateTaskEvent(date, taskId, {
    runnerPid: child.pid,
    runnerProcessGroupId: child.pid,
    runnerStartedAt: nowIso()
  }).catch((error) => console.error(error));
  child.stdout.on("data", (chunk) => output.push(chunk.toString()));
  child.stderr.on("data", (chunk) => output.push(chunk.toString()));
  child.on("error", (error) => {
    updateTaskEvent(date, taskId, {
      status: "failed",
      finishedAt: nowIso(),
      detail: error.message,
      eta: "失败，请查看任务详情和日志"
    })
      .then(() => runDashboardTaskQueue(date))
      .catch((updateError) => console.error(updateError));
  });
  child.on("close", (code) => {
    updateTaskEvent(date, taskId, {
      status: code === 0 ? "completed" : "failed",
      finishedAt: nowIso(),
      runnerPid: null,
      runnerProcessGroupId: null,
      detail: output.join("").trim().slice(-2000) || `${fallbackDetail} with code ${code}`,
      eta: code === 0 ? successEta : "失败，请查看任务详情和日志"
    })
      .then(() => runDashboardTaskQueue(date))
      .catch((error) => console.error(error));
  });
}

function llmStatusPath(date, taskId) {
  return path.join(outputsDir, date, "llm-status", `${taskId}.json`);
}

async function deleteTaskLlmStatus(date, taskId) {
  await rm(llmStatusPath(date, taskId), { force: true }).catch((error) => {
    if (error?.code !== "ENOENT") console.error(error);
  });
}

function isPidRunning(pid) {
  if (!pid) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

function killPid(pid, signal) {
  if (!pid) return false;
  try {
    process.kill(Number(pid), signal);
    return true;
  } catch (error) {
    if (error?.code === "ESRCH") return false;
    throw error;
  }
}

function killProcessGroup(processGroupId, signal) {
  if (!processGroupId) return false;
  return killPid(-Math.abs(Number(processGroupId)), signal);
}

async function stopTaskProcess(date, task) {
  const llmStatus = await readLlmStatus(date, task.id);
  const processGroupId = task.runnerProcessGroupId ?? task.runnerPid;
  const pid = task.runnerPid ?? llmStatus?.pid;
  if (!processGroupId && !pid) {
    return { attempted: false, reason: "no_pid" };
  }

  const wasRunning = isPidRunning(pid);
  let signaled = false;
  try {
    signaled = processGroupId
      ? killProcessGroup(processGroupId, "SIGTERM")
      : killPid(pid, "SIGTERM");
  } catch (error) {
    return { attempted: true, stopped: false, reason: error.message, pid: pid ?? null, processGroupId: processGroupId ?? null };
  }

  if (signaled) {
    setTimeout(() => {
      const stillRunning = pid ? isPidRunning(pid) : false;
      if (!stillRunning) return;
      try {
        if (processGroupId) killProcessGroup(processGroupId, "SIGKILL");
        else killPid(pid, "SIGKILL");
      } catch (error) {
        console.error(error);
      }
    }, 1500).unref();
  }

  return {
    attempted: true,
    stopped: signaled,
    wasRunning,
    pid: pid ?? null,
    processGroupId: processGroupId ?? null
  };
}

async function readAutomationConfigs() {
  if (!(await exists(automationsDir))) return [];

  const entries = await readdir(automationsDir, { withFileTypes: true });
  const configs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const filePath = path.join(automationsDir, entry.name, "automation.toml");
    if (!(await exists(filePath))) continue;
    configs.push(parseAutomationToml(await readFile(filePath, "utf8")));
  }
  return configs.filter(Boolean);
}

function parseAutomationToml(raw) {
  const result = {};
  for (const line of raw.split("\n")) {
    const match = line.match(/^([a-zA-Z_]+)\s*=\s*"([^"]*)"/);
    if (match) result[match[1]] = match[2];
  }
  if (!result.id) return null;
  return {
    id: result.id,
    name: result.name ?? result.id,
    status: result.status ?? "UNKNOWN",
    rrule: result.rrule ?? "",
    prompt: result.prompt ?? ""
  };
}

function formatShanghaiDateTime(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  })
    .format(date)
    .replace(",", "");
}

function nextRunFromRrule(rrule) {
  const byHour = rrule.match(/BYHOUR=([^;]+)/)?.[1]?.split(",").map(Number).filter(Number.isFinite) ?? [];
  const byMinute = Number(rrule.match(/BYMINUTE=([^;]+)/)?.[1] ?? 0);
  if (byHour.length === 0) return null;

  const now = new Date();
  const candidates = [];
  for (let dayOffset = 0; dayOffset < 8; dayOffset += 1) {
    for (const hour of byHour) {
      const candidate = new Date(now);
      candidate.setDate(now.getDate() + dayOffset);
      candidate.setHours(hour, byMinute, 0, 0);
      if (candidate.getTime() > now.getTime()) candidates.push(candidate);
    }
  }
  candidates.sort((a, b) => a.getTime() - b.getTime());
  return candidates[0] ?? null;
}

function estimateAutomationDuration(id) {
  if (id.includes("idea")) return "约 1-3 分钟";
  if (id.includes("demo")) return "约 5-20 分钟";
  if (id.includes("video")) return "计划约 2-8 分钟，实际录制每条约 1-2 分钟";
  return "约 2-10 分钟";
}

export function statusLabel(status) {
  const labels = {
    running: "运行中",
    queued: "排队中",
    scheduled: "已计划",
    paused: "已暂停",
    completed: "已完成",
    recorded: "已录制",
    ready: "已就绪",
    failed: "失败",
    blocked: "阻塞",
    partial: "部分完成",
    planned: "已生成计划",
    design_pending_review: "设计待审批",
    design_changes_requested: "设计需修改",
    design_ready: "设计已批准",
    coding_ready: "等待 Coding Agent",
    coding: "Coding Agent 执行中",
    demo_ready: "Demo 已就绪",
    testing_passed: "测试通过",
    candidate_ready: "候选 Demo 已就绪"
  };
  return labels[status] ?? status ?? "未知";
}

function sourceLabel(source) {
  const labels = {
    "codex automation": "Codex 定时任务",
    dashboard: "Dashboard 手动触发",
    "daily:run": "daily:run",
    manifest: "本地产物状态"
  };
  return labels[source] ?? source ?? "本地任务";
}

function normalizeTaskEvent(event) {
  const next = { ...event };
  if (next.name === "Video recording config saved") {
    next.name = "保存视频录制配置";
    next.detail = next.detail ?? "已保存当天要录制的游戏模块配置。Video Agent 会按该配置生成录制计划。";
    next.nextStep = next.nextStep ?? "Video Agent 读取配置并生成录制计划。";
  }
  if (next.name === "Fix requested for ball-duel-arena") {
    next.name = "旧版修复请求记录";
    next.detail = "这是旧版 Start fix 产生的排队记录，已被新版即时修复流水线取代。";
  }
  if (next.name === "Run Game Feedback Agent for ball-duel-arena" || next.name === "Run Feedback Fix Pipeline for ball-duel-arena") {
    next.name = "运行游戏反馈修复流水线";
    next.detail = "根据用户反馈调用 LLM Coding Agent、LLM Testing Agent、确定性测试，并生成验证视频。";
  }
  if (next.name === "启动设计批准后的 Demo 流水线") {
    next.detail = next.detail ?? "设计已批准，正在继续运行 demo:run-approved。";
  }
  return {
    ...next,
    statusLabel: statusLabel(next.status),
    sourceLabel: sourceLabel(next.source)
  };
}

async function normalizeTaskEvents(date, events) {
  return await Promise.all(events.map(async (event) => {
    const normalized = normalizeTaskEvent({
      tone: taskStatusTone(event.status),
      ...event
    });
    const llmStatus = await readLlmStatus(date, event.id);
    return llmStatus ? { ...normalized, llmStatus } : normalized;
  }));
}

export function taskStatusTone(status) {
  if (status === "running") return "running";
  if (status === "queued" || status === "design_pending_review" || status === "design_changes_requested") return "queued";
  if (status === "completed" || status === "recorded" || status === "ready" || status === "design_ready" || status === "demo_ready" || status === "testing_passed" || status === "candidate_ready") return "completed";
  if (status === "failed" || status === "blocked") return "failed";
  return "scheduled";
}

export async function buildTaskState(date, day) {
  const events = await readTaskEvents(date);
  const automations = await readAutomationConfigs();
  const scheduled = automations.map((automation) => {
    const nextRun = nextRunFromRrule(automation.rrule);
    return {
      id: automation.id,
      name: automation.name,
      status: automation.status === "ACTIVE" ? "scheduled" : "paused",
      statusLabel: automation.status === "ACTIVE" ? "已计划" : "已暂停",
      tone: automation.status === "ACTIVE" ? "scheduled" : "blocked",
      source: "codex automation",
      sourceLabel: "Codex 定时任务",
      nextRunAt: nextRun ? formatShanghaiDateTime(nextRun) : "未知",
      eta: estimateAutomationDuration(automation.id),
      detail: automation.prompt
    };
  });

  const completed = [
    day?.manifest?.ideas
      ? {
          id: "ideas-completed",
          name: "玩法创意产物",
          status: "completed",
          statusLabel: "已完成",
          tone: "completed",
          source: "manifest",
          sourceLabel: "本地产物状态",
          nextRunAt: day.manifest.ideas.path,
          eta: "已完成",
          detail: `当天已生成 ${day.manifest.ideas.count ?? 0} 个玩法候选。`
        }
      : null,
    day?.manifest?.production
      ? {
          id: "production-status",
          name: "每日视频生产状态",
          status: day.manifest.production.status ?? "completed",
          statusLabel: statusLabel(day.manifest.production.status ?? "completed"),
          tone: taskStatusTone(day.manifest.production.status ?? "completed"),
          source: "manifest",
          sourceLabel: "本地产物状态",
          nextRunAt: day.videoRecordingPlan ? "录制计划已存在" : "等待录制计划",
          eta: `已成功 ${day.manifest.production.successCount ?? 0}/${day.manifest.production.requestedCount ?? 0} 条视频`
        }
      : null,
    day?.manifest?.feedback
      ? {
          id: "feedback-status",
          name: "游戏反馈修复队列",
          status: (day.manifest.feedback.fixRequestedCount ?? 0) > 0 ? "queued" : "completed",
          statusLabel: (day.manifest.feedback.fixRequestedCount ?? 0) > 0 ? "排队中" : "已完成",
          tone: (day.manifest.feedback.fixRequestedCount ?? 0) > 0 ? "queued" : "completed",
          source: "manifest",
          sourceLabel: "本地产物状态",
          nextRunAt: day.manifest.feedback.queuePath ?? "无队列文件",
          eta: `${day.manifest.feedback.fixRequestedCount ?? 0} 条待修复反馈`
        }
      : null,
    day?.manifest?.demo
      ? {
          id: "demo-status",
          name: "Demo 推进状态",
          status: day.manifest.demo.status ?? "completed",
          statusLabel: statusLabel(day.manifest.demo.status ?? "completed"),
          tone: taskStatusTone(day.manifest.demo.status ?? "completed"),
          source: "manifest",
          sourceLabel: "本地产物状态",
          nextRunAt: day.manifest.demo.designBriefPath ?? day.manifest.demo.reportPath ?? "等待产物",
          eta: day.manifest.demo.status === "design_pending_review" ? "等待你在 Game Design 标签页审批" : "已写入 manifest"
        }
      : null
  ].filter(Boolean);

  return {
    events: await normalizeTaskEvents(date, events),
    scheduled,
    completed,
    runningCount: events.filter((event) => event.status === "running").length,
    queuedCount: events.filter((event) => event.status === "queued").length,
    scheduledCount: scheduled.filter((task) => task.status === "scheduled").length
  };
}
