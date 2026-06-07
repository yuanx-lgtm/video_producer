import { execFile } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  readJson,
  todayInShanghai,
  updateManifest,
  writeJson
} from "../lib/daily-utils.mjs";

const execFileAsync = promisify(execFile);
const date = getArgValue("date", todayInShanghai());
const taskId = getArgValue("task-id", "");
const skipVideo = process.argv.includes("--skip-video");
const refineSpec = process.argv.includes("--refine-spec");
const root = process.cwd();

function gameIdFromIdeaId(ideaId) {
  return String(ideaId ?? "").replace(/-\d{8}$/, "");
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "demo-run-approved.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

function phaseLabel(phase) {
  const labels = {
    selecting_idea: "选择当天推荐玩法",
    preparing_spec: "准备游戏规格",
    spec_refinement_running: "游戏规则细化 Agent 执行中",
    spec_refinement_done: "游戏规则细化 Agent 已完成",
    llm_coding_running: "LLM Coding Agent 执行中",
    llm_coding_done: "LLM Coding Agent 已完成",
    testing_running: "Testing Agent 验证中",
    recording_running: "录制验证视频",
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
  await writeJson(
    taskEventsPath,
    events.map((event) =>
      event.id === taskId
        ? {
            ...event,
            currentPhase: phase,
            currentPhaseLabel: phaseLabel(phase),
            eta: extra.eta ?? event.eta,
            detail: extra.detail ?? event.detail,
            updatedAt: now
          }
        : event
    )
  );
}

function mergeIdeaEdits(idea, overrides) {
  return {
    ...idea,
    ...(overrides?.edits?.[idea.id] ?? {})
  };
}

async function selectIdea() {
  const ideasPath = path.join(dailyDir(date), "ideas", "ideas.json");
  const overridesPath = path.join(dailyDir(date), "ideas", "idea-overrides.json");
  const approvalPath = path.join(dailyDir(date), "approvals", "approval.json");
  const ideasPayload = await readJson(ideasPath, null);
  const overrides = await readJson(overridesPath, { edits: {}, deletedIdeaIds: [] });
  const approval = await readJson(approvalPath, null);

  if (!ideasPayload?.ideas?.length) {
    return { idea: null, approval, source: "missing_ideas" };
  }

  const deleted = new Set(overrides.deletedIdeaIds ?? []);
  const activeIdeas = ideasPayload.ideas.filter((idea) => !deleted.has(idea.id));
  const targetIdeaId = approval?.status === "approved"
    ? approval.ideaId
    : ideasPayload.recommendedIdeaId;
  const selected = activeIdeas.find((idea) => idea.id === targetIdeaId) ?? activeIdeas[0] ?? null;

  return {
    idea: selected ? mergeIdeaEdits(selected, overrides) : null,
    approval,
    source: approval?.status === "approved" ? "approval" : "recommended_idea"
  };
}

function designBriefFromIdea(idea, source) {
  const gameId = gameIdFromIdeaId(idea.id);
  const now = new Date().toISOString();
  return {
    ideaId: idea.id,
    gameId,
    title: idea.title ?? gameId,
    status: "coding_ready",
    source: "llm_coding_demo",
    autoDemo: false,
    selectedBy: source,
    createdAt: now,
    updatedAt: now,
    durationSec: 60,
    coreRule: idea.coreRule ?? "一个简单规则驱动的 2D 解压向自动演示。",
    endCondition: idea.endCondition ?? "60 秒后按得分或完成度进入结算画面。",
    viewerHook: idea.visualHook ?? "开场立即展示目标、运动主体和持续反馈。",
    satisfyingPoint: idea.satisfyingPoint ?? "通过连续碰撞、收集和结算反馈形成可筛选样片。",
    randomParameters: Array.isArray(idea.randomness) && idea.randomness.length
      ? idea.randomness
      : ["初始位置", "初始速度", "目标刷新位置", "颜色主题"],
    fixedParameters: [
      "720x1280 竖屏 Canvas",
      "60 秒自动运行 coded demo",
      "同 seed 下过程可复现",
      "输出标准事件流供 Video Agent 判断结束"
    ],
    visualFeedback: [
      "每次收集或碰撞都有可见反馈",
      "领先、进度和倒计时在画面顶部展示",
      "结束时展示胜者和一句过程摘要"
    ],
    cameraPlan: "固定竖屏镜头，主体始终处于安全区域，轻微震动用于强化关键事件。",
    componentPlan: {
      reusableComponents: Array.isArray(idea.reusableComponents) && idea.reusableComponents.length
        ? idea.reusableComponents
        : ["arena", "seeded-random", "score-timer"],
      gameLocalLogic: [
        "根据 idea 文案生成最小原型玩法",
        "维护自动运行、得分、目标刷新和结束结算",
        "输出 telemetry 事件流供录屏与视频描述使用"
      ]
    },
    acceptanceCriteria: [
      "页面能在浏览器中直接运行并显示 720x1280 Canvas",
      "游戏代码只通过 code/component/index.js 依赖基础组件",
      "同 seed 下初始布局和关键随机序列稳定",
      "游戏过程持续产生运动、收集、碰撞或进度反馈",
      "达到结束条件后设置 __GAME_COMPLETE__ 并输出 game:end 事件",
      "game 目录中沉淀 spec.md，供后续 Testing Agent 或 Feedback Fix 使用"
    ],
    userReview: {
      required: false,
      note: "默认由 LLM Coding Agent 实现初始 demo 并录制验证视频；后续深度迭代走 Feedback/Fix 流程。"
    }
  };
}

function listMarkdown(title, items) {
  return [`## ${title}`, "", ...(items ?? []).map((item) => `- ${item}`), ""].join("\n");
}

function designMarkdown(brief) {
  return [
    `# ${brief.title} Coded Demo Design`,
    "",
    `- Idea: \`${brief.ideaId}\``,
    `- Game: \`${brief.gameId}\``,
    `- Status: \`${brief.status}\``,
    `- Source: \`${brief.selectedBy}\``,
    `- Duration: ${brief.durationSec} seconds`,
    "",
    "## Core Rule",
    "",
    brief.coreRule,
    "",
    "## End Condition",
    "",
    brief.endCondition,
    "",
    "## Viewer Hook",
    "",
    brief.viewerHook,
    "",
    "## Satisfying Point",
    "",
    brief.satisfyingPoint,
    "",
    listMarkdown("Random Parameters", brief.randomParameters),
    listMarkdown("Fixed Parameters", brief.fixedParameters),
    listMarkdown("Visual Feedback", brief.visualFeedback),
    "## Camera Plan",
    "",
    brief.cameraPlan,
    "",
    "## Component Plan",
    "",
    "Reusable components:",
    "",
    ...brief.componentPlan.reusableComponents.map((item) => `- \`${item}\``),
    "",
    "Game-local logic:",
    "",
    ...brief.componentPlan.gameLocalLogic.map((item) => `- ${item}`),
    "",
    listMarkdown("Acceptance Criteria", brief.acceptanceCriteria)
  ].join("\n");
}

function specMarkdown(brief) {
  return [
    `# ${brief.title} Spec`,
    "",
    `- Game: \`${brief.gameId}\``,
    `- Source design: \`outputs/${date}/designs/${brief.gameId}/design-brief.md\``,
    `- Duration: ${brief.durationSec} seconds`,
    "",
    "## Rule",
    "",
    brief.coreRule,
    "",
    "## End Condition",
    "",
    brief.endCondition,
    "",
    "## Recording Protocol",
    "",
    "- Set `window.__GAME_READY__ = true` after canvas and state initialization.",
    "- Set `window.__GAME_COMPLETE__ = true` when recording should stop.",
    "- Keep `window.__GAME_TELEMETRY__` updated with status, elapsed time, duration, score, events, winner, end reason, and summary.",
    "- Expose `window.getGameSnapshot = () => window.__GAME_TELEMETRY__`.",
    "- Dispatch `game:event` for important events and `game:end` when finished.",
    "",
    listMarkdown("Acceptance Criteria", brief.acceptanceCriteria)
  ].join("\n");
}

async function writeDesignFiles(brief) {
  const designDir = path.join(dailyDir(date), "designs", brief.gameId);
  await mkdir(designDir, { recursive: true });
  await writeJson(path.join(designDir, "design-brief.json"), brief);
  await writeFile(path.join(designDir, "design-brief.md"), `${designMarkdown(brief)}\n`, "utf8");
  await writeFile(path.join(designDir, "idea-design.md"), `${designMarkdown(brief)}\n`, "utf8");
}

async function prepareGameWorkspace(brief) {
  const gameDir = path.join(root, "code", "game", brief.gameId);
  await mkdir(gameDir, { recursive: true });
  const specPath = path.join(gameDir, "spec.md");
  await writeFile(specPath, `${specMarkdown(brief)}\n`, "utf8");
  return {
    gameDir,
    specPath
  };
}

async function updateGameRegistry(brief) {
  const registryPath = path.join(root, "code", "game", "README.md");
  const row = `| \`${brief.gameId}\` | ${brief.title} | coded demo | \`code/game/${brief.gameId}/index.html\` | ${brief.coreRule} |`;
  const header = [
    "# Game Registry",
    "",
    "每个游戏都放在独立目录中。新增游戏时需要登记入口、状态和核心规则，方便 Video Agent、Testing Agent 和人工 review 查找。",
    "",
    "| Game ID | Title | Status | Entry | Core Rule |",
    "| --- | --- | --- | --- | --- |"
  ].join("\n");

  const current = await readFile(registryPath, "utf8").catch((error) => {
    if (error?.code === "ENOENT") return `${header}\n`;
    throw error;
  });
  const lines = current.trimEnd().split("\n");
  const filtered = lines.filter((line) => !line.startsWith(`| \`${brief.gameId}\` |`));
  await writeFile(registryPath, `${filtered.join("\n")}\n${row}\n`, "utf8");
}

async function runNodeCheck(filePath) {
  await execFileAsync(process.execPath, ["--check", filePath], { cwd: root });
}

async function verifyGameImports(gameId) {
  const mainPath = path.join(root, "code", "game", gameId, "main.js");
  const source = await readFile(mainPath, "utf8");
  const illegalImport = source.match(/from\s+["']\.\.\/\.\.\/component\/(?!index\.js["'])[^"']+["']/);
  if (illegalImport) {
    throw new Error(`Game imports component internals: ${illegalImport[0]}`);
  }
}

async function runInitialCodingAgent(brief) {
  await updateTaskPhase("llm_coding_running", {
    eta: `LLM Coding Agent 正在实现 ${brief.gameId}`,
    detail: "根据当天推荐 idea、design brief 和 spec 生成可运行游戏代码。"
  });
  const codingTimeoutMs = Number(process.env.LLM_CODING_AGENT_TIMEOUT_MS ?? 60 * 60 * 1000);
  const args = [
    "scripts/agents/llm-coding-agent.mjs",
    "--mode",
    "initial-demo",
    "--game",
    brief.gameId,
    "--date",
    date
  ];
  if (taskId) {
    args.push("--task-id", taskId);
  }
  await execFileAsync(process.execPath, args, {
    cwd: root,
    env: {
      ...process.env,
      LLM_CODING_AGENT_TIMEOUT_MS: String(codingTimeoutMs)
    },
    maxBuffer: 1024 * 1024 * 20,
    timeout: codingTimeoutMs + 60 * 1000
  });
  await updateTaskPhase("llm_coding_done", {
    eta: "LLM Coding Agent 已完成，正在验证代码"
  });
  return `outputs/${date}/demos/${brief.gameId}/initial-demo-report.md`;
}

async function refineGameSpec(brief) {
  if (!refineSpec) return null;
  await updateTaskPhase("spec_refinement_running", {
    eta: `游戏规则细化 Agent 正在细化 ${brief.gameId} 的 spec`,
    detail: "根据简单 idea 生成更可执行的 MDA 规则 spec，后续 Coding Agent 会基于该 spec 开发。"
  });
  const specTimeoutMs = Number(process.env.LLM_GAME_RULE_AGENT_TIMEOUT_MS ?? 8 * 60 * 1000);
  const args = [
    "scripts/agents/llm-game-rule-agent.mjs",
    "--game",
    brief.gameId,
    "--date",
    date
  ];
  if (taskId) {
    args.push("--task-id", taskId);
  }
  await execFileAsync(process.execPath, args, {
    cwd: root,
    env: {
      ...process.env,
      LLM_GAME_RULE_AGENT_TIMEOUT_MS: String(specTimeoutMs)
    },
    maxBuffer: 1024 * 1024 * 10,
    timeout: specTimeoutMs + 60 * 1000
  });
  await updateTaskPhase("spec_refinement_done", {
    eta: "游戏规则 spec 已细化，正在启动 Coding Agent"
  });
  return `outputs/${date}/specs/${brief.gameId}/game-rule-report.md`;
}

async function verifyCodedGame(brief) {
  const gameDir = path.join(root, "code", "game", brief.gameId);
  const requiredFiles = [
    path.join(gameDir, "index.html"),
    path.join(gameDir, "main.js"),
    path.join(gameDir, "styles.css"),
    path.join(gameDir, "spec.md"),
    path.join(root, "code", "component", "index.js")
  ];

  for (const filePath of requiredFiles) {
    if (!(await exists(filePath))) {
      throw new Error(`Missing required file after coding: ${path.relative(root, filePath)}`);
    }
  }

  await updateTaskPhase("testing_running", {
    eta: `正在运行 ${brief.gameId} 的 Testing Agent`
  });
  await runNodeCheck(path.join(gameDir, "main.js"));
  await runNodeCheck(path.join(root, "code", "component", "index.js"));
  await verifyGameImports(brief.gameId);
  await execFileAsync(process.execPath, ["scripts/game/test-game.mjs", "--game", brief.gameId, "--date", date], {
    cwd: root,
    maxBuffer: 1024 * 1024 * 10
  });
}

async function writeReport(brief, codingReportPath) {
  const reportDir = path.join(dailyDir(date), "demos", brief.gameId);
  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "report.md");
  const report = [
    `# ${brief.gameId} Coded Demo Report`,
    "",
    `- Idea: \`${brief.ideaId}\``,
    `- Status: \`demo_ready\``,
    `- Game path: \`code/game/${brief.gameId}/index.html\``,
    `- Game spec: \`code/game/${brief.gameId}/spec.md\``,
    `- Design brief: \`outputs/${date}/designs/${brief.gameId}/design-brief.json\``,
    `- Coding report: \`${codingReportPath}\``,
    `- Test report: \`outputs/${date}/tests/${brief.gameId}/report.md\``,
    "",
    "## Next Step",
    "",
    "在 Dashboard 查看验证视频。如果需要深化玩法或修复体验问题，直接在 Videos 中提交反馈并启动 feedback/fix 流程。",
    ""
  ].filter(Boolean).join("\n");
  await writeFile(reportPath, report, "utf8");
  return reportPath;
}

async function writeRecordingPlan(brief) {
  const durationSec = Math.max(5, Math.min(180, Number(brief.durationSec ?? 60)));
  const id = `${brief.gameId}-coded-demo-001`;
  const task = {
    id,
    templateId: brief.gameId,
    seed: `${date}-${id}`,
    durationSec,
    status: "queued",
    gamePath: `code/game/${brief.gameId}/index.html`,
    gameUrl: `/files/code/game/${brief.gameId}/index.html?seed=${encodeURIComponent(`${date}-${id}`)}&duration=${durationSec}`,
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
  };
  const planPath = path.join(dailyDir(date), "video-recording-plan.json");
  await writeJson(planPath, {
    date,
    generatedAt: new Date().toISOString(),
    source: "llm_coded_demo",
    config: {
      date,
      countPerGame: 1,
      durationSec,
      games: [brief.gameId]
    },
    availableGames: [
      {
        gameId: brief.gameId,
        path: `code/game/${brief.gameId}/index.html`
      }
    ],
    tasks: [task]
  });
  await updateManifest(date, {
    production: {
      requestedCount: 1,
      successCount: 0,
      failureCount: 0,
      plannedCount: 1,
      status: "planned",
      configSource: "llm_coded_demo",
      configPath: null,
      planPath: path.relative(root, planPath),
      videos: [task]
    }
  });
  return planPath;
}

async function recordDemo(brief) {
  const planPath = await writeRecordingPlan(brief);
  await appendLog(`created coded demo recording plan: ${path.relative(root, planPath)}`);
  await execFileAsync(process.execPath, ["scripts/videos/videos-capture.mjs", "--date", date], {
    cwd: root,
    maxBuffer: 1024 * 1024 * 20,
    timeout: Number(process.env.VIDEO_CAPTURE_TIMEOUT_MS ?? 3 * 60 * 1000)
  });
  await execFileAsync(process.execPath, ["scripts/videos/videos-refresh-descriptions.mjs", "--date", date], {
    cwd: root,
    maxBuffer: 1024 * 1024 * 10
  });
}

await ensureDailyDirs(date);
await updateTaskPhase("selecting_idea", { eta: "正在选择当天推荐 idea" });

try {
  const { idea, approval, source } = await selectIdea();
  if (!idea) {
    await appendLog("no ideas found; run daily:ideas first");
    console.log(`No ideas found for ${date}; run npm run daily:ideas first.`);
    process.exit(0);
  }

  const brief = designBriefFromIdea(idea, source);
  await updateTaskPhase("preparing_spec", {
    eta: `正在准备 ${brief.gameId} 的 design/spec`
  });
  await writeDesignFiles(brief);
  await prepareGameWorkspace(brief);
  await updateGameRegistry(brief);
  const specRefinementReportPath = await refineGameSpec(brief);
  await updateManifest(date, {
    approval: approval ?? null,
    demo: {
      templateId: brief.gameId,
      status: "coding",
      source,
      autoDemo: false,
      codingEngine: "llm-coding-agent",
      gamePath: `code/game/${brief.gameId}/index.html`,
      gameSpecPath: `code/game/${brief.gameId}/spec.md`,
      specRefinementReportPath,
      designBriefPath: `outputs/${date}/designs/${brief.gameId}/design-brief.json`,
      designMarkdownPath: `outputs/${date}/designs/${brief.gameId}/design-brief.md`
    }
  });
  await appendLog(`prepared coded demo workspace for ${brief.gameId}; source=${source}`);

  const codingReportPath = await runInitialCodingAgent(brief);
  await verifyCodedGame(brief);
  const reportPath = await writeReport(brief, codingReportPath);
  await updateManifest(date, {
    approval: approval ?? null,
    demo: {
      templateId: brief.gameId,
      status: "demo_ready",
      source,
      autoDemo: false,
      codingEngine: "llm-coding-agent",
      gamePath: `code/game/${brief.gameId}/index.html`,
      gameSpecPath: `code/game/${brief.gameId}/spec.md`,
      specRefinementReportPath,
      designBriefPath: `outputs/${date}/designs/${brief.gameId}/design-brief.json`,
      designMarkdownPath: `outputs/${date}/designs/${brief.gameId}/design-brief.md`,
      codingReportPath,
      testReportPath: `outputs/${date}/tests/${brief.gameId}/report.md`,
      reportPath: path.relative(root, reportPath)
    }
  });
  await appendLog(`coded demo ready for ${brief.gameId}; source=${source}; coding=${codingReportPath}`);

  if (!skipVideo) {
    await updateTaskPhase("recording_running", {
      eta: `正在录制 ${brief.gameId} 的验证视频`
    });
    await recordDemo(brief);
    await appendLog(`coded demo video recorded for ${brief.gameId}`);
  }

  await updateTaskPhase("completed", {
    eta: "已完成，验证视频可在 Videos 中查看"
  });
  console.log(`Coded demo workflow completed for ${brief.gameId}`);
  console.log(`Report: ${path.relative(root, reportPath)}`);
} catch (error) {
  const errorText = [
    error.message || String(error),
    error.stderr ? `stderr:\n${error.stderr}` : "",
    error.stdout ? `stdout:\n${error.stdout}` : ""
  ].filter(Boolean).join("\n\n");
  await updateTaskPhase("failed", {
    eta: "失败，请查看 demo/video 日志",
    detail: errorText.slice(0, 2000)
  });
  await updateManifest(date, {
    demo: {
      status: "blocked",
      error: errorText.slice(0, 4000)
    }
  });
  await appendLog(`blocked: ${errorText}`);
  console.error(errorText);
  process.exit(1);
}
