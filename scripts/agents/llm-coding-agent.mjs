import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCodexExecArgs, codexModelForAgent, errorTextFromError, exitCodeFromError, runCodexExec } from "../lib/codex-exec.mjs";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai } from "../lib/daily-utils.mjs";
import { writeLlmStatus } from "../lib/llm-status.mjs";
import { readPromptSection, renderPromptTemplate } from "../lib/prompt-template.mjs";

const date = getArgValue("date", todayInShanghai());
const mode = getArgValue("mode", "feedback");
const gameId = getArgValue("game", "");
const videoId = getArgValue("video", "");
const taskId = getArgValue("task-id", "");
const root = process.cwd();
const envPrefix = "LLM_CODING_AGENT";
const codexModel = codexModelForAgent(envPrefix);

if (!gameId || (mode !== "initial-demo" && !videoId)) {
  console.error("Usage: node scripts/agents/llm-coding-agent.mjs --game <game-id> [--mode initial-demo] [--video <video-id>] [--date YYYY-MM-DD] [--task-id <task-id>]");
  process.exit(1);
}

function relative(filePath) {
  return path.relative(root, filePath);
}

async function readTextIfExists(filePath) {
  try {
    return await import("node:fs/promises").then((fs) => fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return "";
    throw error;
  }
}

function truncate(value, limit = 10000) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit)}\n...[truncated]` : text;
}

function codingTimeoutMs() {
  const fallback = mode === "initial-demo" ? 60 * 60 * 1000 : 30 * 60 * 1000;
  return Number(process.env.LLM_CODING_AGENT_TIMEOUT_MS ?? fallback);
}

async function readCodingSubAgentPrompts() {
  const [planningAgentPrompt, componentAgentPrompt, audioAgentPrompt, characterSkillAgentPrompt, sceneLogicAgentPrompt] = await Promise.all([
    readPromptSection(root, path.join("coding-subagents", "planning-agent.md"), "main"),
    readPromptSection(root, path.join("coding-subagents", "component-agent.md"), "main"),
    readPromptSection(root, path.join("coding-subagents", "audio-agent.md"), "main"),
    readPromptSection(root, path.join("coding-subagents", "character-skill-agent.md"), "main"),
    readPromptSection(root, path.join("coding-subagents", "scene-logic-agent.md"), "main")
  ]);
  return {
    planningAgentPrompt,
    componentAgentPrompt,
    audioAgentPrompt,
    characterSkillAgentPrompt,
    sceneLogicAgentPrompt
  };
}

async function buildPrompt({ feedback, spec, designBrief, testReport, testFeedback }) {
  const template = await readPromptSection(root, "coding-agent.md", "feedback");
  const subAgentPrompts = await readCodingSubAgentPrompts();
  return renderPromptTemplate(template, {
    ...subAgentPrompts,
    date,
    gameId,
    videoId,
    feedbackText: feedback.text ?? "",
    spec: truncate(spec),
    designBrief: truncate(designBrief),
    testReport: truncate(testReport),
    testFeedback: truncate(JSON.stringify(testFeedback, null, 2))
  });
}

async function buildInitialDemoPrompt({ spec, designBrief, componentReadme, componentEntry }) {
  const template = await readPromptSection(root, "coding-agent.md", "initial-demo");
  const subAgentPrompts = await readCodingSubAgentPrompts();
  return renderPromptTemplate(template, {
    ...subAgentPrompts,
    date,
    gameId,
    spec: truncate(spec, 14000),
    designBrief: truncate(designBrief, 14000),
    componentReadme: truncate(componentReadme, 14000),
    componentEntry: truncate(componentEntry, 8000)
  });
}

await ensureDailyDirs(date);

const specPath = path.join(root, "code", "game", gameId, "spec.md");
const designBriefPath = path.join(dailyDir(date), "designs", gameId, "design-brief.json");
const ideaDesignPath = path.join(dailyDir(date), "designs", gameId, "idea-design.md");
const testReportPath = path.join(dailyDir(date), "tests", gameId, "report.md");
const reportDir = mode === "initial-demo"
  ? path.join(dailyDir(date), "demos", gameId)
  : path.join(dailyDir(date), "feedback", gameId);
const reportPrefix = mode === "initial-demo" ? "initial-demo" : `${videoId}-llm-coding`;

await mkdir(reportDir, { recursive: true });

const feedbackPath = path.join(dailyDir(date), "feedback", gameId, `${videoId}.json`);
const feedback = mode === "initial-demo" ? null : await readJson(feedbackPath, null);
if (mode !== "initial-demo" && !feedback) {
  console.error(`Missing feedback: ${relative(feedbackPath)}`);
  process.exit(1);
}

async function readLatestTestFeedback() {
  const feedbackDir = path.join(dailyDir(date), "test-feedback", gameId);
  try {
    const files = await readdir(feedbackDir);
    const rounds = files
      .map((file) => ({ file, round: Number(file.match(/^round-(\d+)\.json$/)?.[1] ?? 0) }))
      .filter((item) => item.round > 0)
      .sort((a, b) => b.round - a.round);
    if (rounds.length === 0) return null;
    return await readJson(path.join(feedbackDir, rounds[0].file), null);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

const spec = await readTextIfExists(specPath);
const designBriefJson = await readJson(designBriefPath, null);
const designBrief = await readTextIfExists(ideaDesignPath) || JSON.stringify(designBriefJson, null, 2);
const prompt = mode === "initial-demo"
  ? await buildInitialDemoPrompt({
    spec,
    designBrief,
    componentReadme: await readTextIfExists(path.join(root, "code", "component", "README.md")),
    componentEntry: await readTextIfExists(path.join(root, "code", "component", "index.js"))
  })
  : await buildPrompt({
    feedback,
    spec,
    designBrief,
    testReport: await readTextIfExists(testReportPath),
    testFeedback: await readLatestTestFeedback()
  });

const promptPath = path.join(reportDir, `${reportPrefix}-prompt.md`);
const stdoutPath = path.join(reportDir, `${reportPrefix}-stdout.log`);
const stderrPath = path.join(reportDir, `${reportPrefix}-stderr.log`);
const lastMessagePath = path.join(reportDir, `${reportPrefix}-report.md`);

await writeFile(promptPath, prompt, "utf8");

await writeLlmStatus(date, taskId, {
  agent: "LLM Coding Agent",
  mode,
  stage: "prompt_ready",
  action: "Prompt 已写入，准备调用 Codex",
  status: "running",
  gameId,
  videoId: videoId || null,
  files: {
    promptPath: relative(promptPath),
    stdoutPath: relative(stdoutPath),
    stderrPath: relative(stderrPath),
    reportPath: relative(lastMessagePath)
  }
});

const args = buildCodexExecArgs({
  root,
  model: codexModel,
  outputLastMessagePath: lastMessagePath
});

try {
  await writeLlmStatus(date, taskId, {
    agent: "LLM Coding Agent",
    mode,
    stage: "codex_exec_running",
    action: "等待 Codex 输出",
    status: "running",
    gameId,
    videoId: videoId || null,
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(lastMessagePath)
    }
  });
  const result = await runCodexExec({
    root,
    envPrefix,
    args,
    input: prompt,
    timeoutMs: codingTimeoutMs()
  });
  await writeLlmStatus(date, taskId, {
    agent: "LLM Coding Agent",
    mode,
    stage: "writing_logs",
    action: "Codex 已返回，正在写入 stdout/stderr",
    status: "running",
    gameId,
    videoId: videoId || null
  });
  await writeFile(stdoutPath, result.stdout ?? "", "utf8");
  await writeFile(stderrPath, result.stderr ?? "", "utf8");
  await writeLlmStatus(date, taskId, {
    agent: "LLM Coding Agent",
    mode,
    stage: "completed",
    action: "实现已完成",
    status: "completed",
    gameId,
    videoId: videoId || null,
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(lastMessagePath)
    }
  });
  console.log(`LLM Coding Agent completed for ${gameId}${videoId ? `/${videoId}` : ""}`);
  console.log(`Report: ${relative(lastMessagePath)}`);
} catch (error) {
  await writeFile(stdoutPath, error.stdout ?? "", "utf8");
  await writeFile(stderrPath, errorTextFromError(error), "utf8");
  await writeLlmStatus(date, taskId, {
    agent: "LLM Coding Agent",
    mode,
    stage: "failed",
    action: "Codex 执行失败",
    status: "failed",
    gameId,
    videoId: videoId || null,
    summary: errorTextFromError(error).slice(0, 2000),
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(lastMessagePath)
    }
  });
  console.error(`LLM Coding Agent failed for ${gameId}${videoId ? `/${videoId}` : ""}`);
  console.error(errorTextFromError(error));
  console.error(`Prompt: ${relative(promptPath)}`);
  console.error(`stderr: ${relative(stderrPath)}`);
  process.exit(exitCodeFromError(error));
}
