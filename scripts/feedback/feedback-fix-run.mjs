import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai, updateManifest, writeJson } from "../lib/daily-utils.mjs";
import { llmStatusRelativePath, writeLlmStatus } from "../lib/llm-status.mjs";

const execFileAsync = promisify(execFile);
const date = getArgValue("date", todayInShanghai());
const taskId = getArgValue("task-id", "");
const root = process.cwd();

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "game-feedback-agent.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

function phaseLabel(phase) {
  const labels = {
    feedback_queue_refresh: "刷新反馈修复队列",
    feedback_coding_running: "LLM Coding Agent 修复中",
    feedback_testing_running: "LLM Testing Agent 验证中",
    deterministic_test_running: "确定性测试中",
    recording_validation: "录制修复验证视频",
    completed: "已完成",
    failed: "失败"
  };
  return labels[phase] ?? phase;
}

async function updateTaskPhase(phase, extra = {}) {
  if (!taskId) return;
  const taskEventsPath = path.join(dailyDir(date), "tasks", "task-events.json");
  const events = await readJson(taskEventsPath, []);
  const now = new Date().toISOString();
  const next = events.map((event) =>
    event.id === taskId
      ? {
          ...event,
          currentPhase: phase,
          currentPhaseLabel: phaseLabel(phase),
          llmStatusPath: llmStatusRelativePath(date, taskId),
          eta: extra.eta ?? event.eta,
          detail: extra.detail ?? event.detail,
          updatedAt: now
        }
      : event
  );
  await writeJson(taskEventsPath, next);
}

async function writeValidationPlan(item) {
  const id = `${item.gameId}-feedback-${Date.now()}`;
  const planPath = path.join(dailyDir(date), "feedback", item.gameId, `${item.videoId}-validation-plan.json`);
  await mkdir(path.dirname(planPath), { recursive: true });
  const plan = {
    date,
    generatedAt: new Date().toISOString(),
    source: "feedback_fix_validation",
    config: {
      date,
      countPerGame: 1,
      durationSec: 30,
      games: [item.gameId]
    },
    tasks: [
      {
        id,
        templateId: item.gameId,
        seed: `${date}-${id}`,
        durationSec: 30,
        status: "queued",
        gamePath: `code/game/${item.gameId}/index.html`,
        gameUrl: `/files/code/game/${item.gameId}/index.html?seed=${encodeURIComponent(`${date}-${id}`)}&duration=30`,
        telemetryRequired: true,
        telemetryContract: {
          readyFlag: "__GAME_READY__",
          completeFlag: "__GAME_COMPLETE__",
          snapshotFunction: "getGameSnapshot",
          expectedFields: ["status", "elapsedSec", "durationSec", "endReason", "winner", "score", "events", "summary"]
        },
        descriptionPath: null,
        videoPath: null,
        previewPath: null,
        error: null
      }
    ]
  };
  await writeJson(planPath, plan);
  return path.relative(root, planPath);
}

async function updateFeedbackItem(item, patch) {
  const feedbackPath = path.join(dailyDir(date), "feedback", item.gameId, `${item.videoId}.json`);
  const current = await readJson(feedbackPath, item);
  if (item.feedbackId && Array.isArray(current.history)) {
    const now = new Date().toISOString();
    const history = current.history.map((entry) => entry.id === item.feedbackId
      ? { ...entry, ...patch, updatedAt: now }
      : entry);
    const selected = history.find((entry) => entry.id === item.feedbackId) ?? item;
    const next = {
      ...current,
      text: selected.text ?? current.text,
      priority: selected.priority ?? current.priority,
      status: selected.status ?? current.status,
      fixBriefPath: selected.fixBriefPath ?? current.fixBriefPath,
      fixRequestedAt: selected.fixRequestedAt ?? current.fixRequestedAt,
      history,
      updatedAt: now
    };
    await writeJson(feedbackPath, next);
    return next;
  }
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString()
  };
  await writeJson(feedbackPath, next);
  return next;
}

await ensureDailyDirs(date);
await updateTaskPhase("feedback_queue_refresh", {
  eta: "正在刷新反馈修复队列"
});
await execFileAsync(process.execPath, ["scripts/feedback/feedback-run.mjs", "--date", date], { cwd: root });

const queuePath = path.join(dailyDir(date), "feedback", "fix-queue.json");
const queue = await readJson(queuePath, { items: [] });
const items = (queue.items ?? []).filter((item) => item.status === "fix_requested");

if (items.length === 0) {
  console.log("No fix requests to process.");
  process.exit(0);
}

const results = [];
for (const item of items) {
  await updateFeedbackItem(item, { status: "fix_requested" });
  await appendLog(`start coding fix for ${item.gameId}/${item.videoId}`);
  await updateFeedbackItem(item, { status: "coding" });

  try {
    let codingReportPath = null;
    let testPassed = false;
    let lastError = null;
    for (let round = 1; round <= 5; round += 1) {
      await updateFeedbackItem(item, {
        status: "coding",
        codingRound: round
      });

      await updateTaskPhase("feedback_coding_running", {
        eta: `LLM Coding Agent 正在修复 ${item.gameId}/${item.videoId}`,
        detail: `第 ${round} 轮 coding。`
      });
      const codingTimeoutMs = Number(process.env.LLM_CODING_AGENT_TIMEOUT_MS ?? 30 * 60 * 1000);
      await execFileAsync(process.execPath, ["scripts/agents/llm-coding-agent.mjs", "--game", item.gameId, "--video", item.videoId, "--date", date, "--task-id", taskId], {
        cwd: root,
        env: {
          ...process.env,
          LLM_CODING_AGENT_TIMEOUT_MS: String(codingTimeoutMs)
        },
        maxBuffer: 1024 * 1024 * 20,
        timeout: codingTimeoutMs + 60 * 1000
      });
      codingReportPath = `outputs/${date}/feedback/${item.gameId}/${item.videoId}-llm-coding-report.md`;

      await updateFeedbackItem(item, {
        status: "testing",
        codingRound: round,
        codingReportPath
      });

      try {
        await updateTaskPhase("feedback_testing_running", {
          eta: `LLM Testing Agent 正在验证 ${item.gameId}/${item.videoId}`,
          detail: `第 ${round} 轮 testing。`
        });
        await execFileAsync(process.execPath, ["scripts/agents/llm-testing-agent.mjs", "--game", item.gameId, "--video", item.videoId, "--round", String(round), "--date", date, "--task-id", taskId], {
          cwd: root,
          maxBuffer: 1024 * 1024 * 20,
          timeout: Number(process.env.LLM_TESTING_AGENT_TIMEOUT_MS ?? 8 * 60 * 1000)
        });

        await updateTaskPhase("deterministic_test_running", {
          eta: `正在运行 ${item.gameId} 的确定性测试`
        });
        await execFileAsync(process.execPath, ["scripts/game/test-game.mjs", "--game", item.gameId, "--date", date], {
          cwd: root,
          maxBuffer: 1024 * 1024 * 10
        });
        testPassed = true;
        break;
      } catch (error) {
        lastError = error;
        await updateFeedbackItem(item, {
          status: round >= 5 ? "blocked" : "test_feedback",
          codingRound: round,
          testFeedbackRound: round,
          lastTestError: error.message
        });
        if (round >= 5) {
          throw error;
        }
      }
    }

    if (!testPassed) {
      throw lastError ?? new Error("Testing did not pass after LLM coding rounds.");
    }

    const validationPlanPath = await writeValidationPlan(item);
    await updateTaskPhase("recording_validation", {
      eta: `正在录制 ${item.gameId}/${item.videoId} 的修复验证视频`
    });
    await updateFeedbackItem(item, {
      status: "recording_validation",
      validationPlanPath,
      codingReportPath
    });

    await execFileAsync(process.execPath, ["scripts/videos/videos-capture.mjs", "--date", date, "--plan", validationPlanPath], {
      cwd: root,
      maxBuffer: 1024 * 1024 * 10,
      timeout: Number(process.env.VIDEO_CAPTURE_TIMEOUT_MS ?? 3 * 60 * 1000)
    });

    const validationPlan = await readJson(path.join(root, validationPlanPath), null);
    const videos = validationPlan?.tasks ?? [];
    const updated = await updateFeedbackItem(item, {
      status: "fixed_ready_for_review",
      validationPlanPath,
      validationVideos: videos.map((video) => ({
        id: video.id,
        status: video.status,
        videoPath: video.videoPath,
        previewPath: video.previewPath,
        descriptionPath: video.descriptionPath,
        review: video.review
      }))
    });
    results.push(updated);
    await appendLog(`completed coding fix for ${item.gameId}/${item.videoId}; validation videos=${videos.length}`);
  } catch (error) {
    await updateTaskPhase("failed", {
      eta: "失败，请查看 LLM 状态和日志",
      detail: error.message
    });
    await writeLlmStatus(date, taskId, {
      agent: "Feedback Fix Pipeline",
      stage: "failed",
      action: "反馈修复流水线失败",
      status: "failed",
      summary: error.message
    });
    const failed = await updateFeedbackItem(item, {
      status: "failed",
      failureReason: error.message
    });
    results.push(failed);
    await appendLog(`failed coding fix for ${item.gameId}/${item.videoId}: ${error.message}`);
  }
}

await updateManifest(date, {
  feedbackFix: {
    status: results.some((item) => ["blocked", "failed"].includes(item.status)) ? "partial" : "completed",
    processedCount: results.length,
    lastRunAt: new Date().toISOString(),
    items: results.map((item) => ({
      gameId: item.gameId,
      videoId: item.videoId,
      status: item.status,
      validationPlanPath: item.validationPlanPath
    }))
  }
});

if (!results.some((item) => ["blocked", "failed"].includes(item.status))) {
  await updateTaskPhase("completed", {
    eta: "已完成，验证视频可在 Videos 中查看"
  });
}

console.log(`Feedback fix pipeline processed ${results.length} item(s).`);
if (results.some((item) => ["blocked", "failed"].includes(item.status))) {
  process.exit(1);
}
