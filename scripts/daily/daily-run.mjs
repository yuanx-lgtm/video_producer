import { spawn } from "node:child_process";
import path from "node:path";
import { appendTaskEvent, updateTaskEvent } from "../dashboard/tasks.mjs";
import { getArgValue, readJson, dailyDir, todayInShanghai } from "../lib/daily-utils.mjs";

const root = process.cwd();
const date = getArgValue("date", todayInShanghai());
const engine = getArgValue("engine", process.env.DAILY_IDEAS_ENGINE ?? "llm");
const count = getArgValue("count", "5");
const categoryWeights = getArgValue("category-weights", process.env.DAILY_IDEA_CATEGORY_WEIGHTS ?? "");
const skipVideo = process.argv.includes("--skip-video");
const noFallback = process.argv.includes("--no-fallback");

function gameIdFromIdeaId(ideaId) {
  return String(ideaId ?? "").replace(/-\d{8}$/, "");
}

async function selectedTargetGameId() {
  const ideasPath = path.join(dailyDir(date), "ideas", "ideas.json");
  const approvalPath = path.join(dailyDir(date), "approvals", "approval.json");
  const ideasPayload = await readJson(ideasPath, null);
  const approval = await readJson(approvalPath, null);
  const ideaId = approval?.status === "approved"
    ? approval.ideaId
    : ideasPayload?.recommendedIdeaId;
  return ideaId ? gameIdFromIdeaId(ideaId) : "";
}

function runNodeScript(scriptPath, args = []) {
  return new Promise((resolve, reject) => {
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
      reject(new Error(`${scriptPath} failed with ${reason}`));
    });
  });
}

async function createDailyRunTask() {
  return await appendTaskEvent(date, {
    name: "daily:run 自动 Demo 流水线",
    status: "running",
    source: "daily:run",
    taskType: "demo-workflow",
    attempt: 1,
    eta: "正在生成玩法候选",
    nextStep: "daily:run 会继续运行 Idea、规则细化、Coding、Testing 和录制 gate。",
    lockKeys: [`date:${date}`],
    currentPhase: "ideas_running",
    currentPhaseLabel: "Idea Agent 执行中",
    detail: `engine=${engine}, count=${count}${skipVideo ? ", skip video" : ""}`
  });
}

async function updateDailyRunTask(taskId, patch) {
  if (!taskId) return null;
  return await updateTaskEvent(date, taskId, patch);
}

const ideaArgs = ["--date", date, "--engine", engine, "--count", count];
if (noFallback) ideaArgs.push("--no-fallback");
if (categoryWeights) ideaArgs.push("--category-weights", categoryWeights);

const demoArgs = ["--date", date];
demoArgs.push("--refine-spec");
if (skipVideo) demoArgs.push("--skip-video");

const task = await createDailyRunTask();

try {
  await runNodeScript(path.join("scripts", "daily", "daily-ideas.mjs"), ideaArgs);
  const target = await selectedTargetGameId();
  await updateDailyRunTask(task.id, {
    eta: target ? `正在启动 ${target} 的 demo 推进流水线` : "正在启动 demo 推进流水线",
    target,
    lockKeys: target ? [`date:${date}`, `game:${target}`] : [`date:${date}`],
    currentPhase: "demo_workflow_running",
    currentPhaseLabel: "Demo 流水线执行中"
  });

  await runNodeScript(path.join("scripts", "demo", "demo-run-approved.mjs"), [...demoArgs, "--task-id", task.id]);
  await updateDailyRunTask(task.id, {
    eta: "正在生成 daily report",
    currentPhase: "daily_report_running",
    currentPhaseLabel: "Daily Report 生成中"
  });

  await runNodeScript(path.join("scripts", "daily", "daily-report.mjs"), ["--date", date]);
  await updateDailyRunTask(task.id, {
    status: "completed",
    eta: skipVideo ? "已完成，未录制验证视频" : "已完成，验证视频可在 Videos 中查看",
    currentPhase: "completed",
    currentPhaseLabel: "已完成",
    finishedAt: new Date().toISOString()
  });
} catch (error) {
  await updateDailyRunTask(task.id, {
    status: "failed",
    eta: "失败，请查看任务详情和日志",
    detail: error.message || String(error),
    currentPhase: "failed",
    currentPhaseLabel: "失败",
    finishedAt: new Date().toISOString()
  });
  throw error;
}
