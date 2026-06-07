import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCodexExecArgs, codexModelForAgent, errorTextFromError, exitCodeFromError, runCodexExec } from "../lib/codex-exec.mjs";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai } from "../lib/daily-utils.mjs";
import { writeLlmStatus } from "../lib/llm-status.mjs";
import { readPromptSection, renderPromptTemplate } from "../lib/prompt-template.mjs";

const date = getArgValue("date", todayInShanghai());
const gameId = getArgValue("game", "");
const taskId = getArgValue("task-id", "");
const root = process.cwd();
const envPrefix = "LLM_GAME_RULE_AGENT";
const codexModel = codexModelForAgent(envPrefix);

if (!gameId) {
  console.error("Usage: node scripts/agents/llm-game-rule-agent.mjs --game <game-id> [--date YYYY-MM-DD] [--task-id <task-id>]");
  process.exit(1);
}

function relative(filePath) {
  return path.relative(root, filePath);
}

async function readTextIfExists(filePath) {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return "";
    throw error;
  }
}

function truncate(value, limit = 12000) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit)}\n...[truncated]` : text;
}

function gameIdFromIdeaId(ideaId) {
  return String(ideaId ?? "").replace(/-\d{8}$/, "");
}

async function readSourceIdea(designBrief) {
  const ideasPayload = await readJson(path.join(dailyDir(date), "ideas", "ideas.json"), null);
  const ideaId = designBrief?.ideaId;
  return (ideasPayload?.ideas ?? []).find((idea) => idea.id === ideaId || gameIdFromIdeaId(idea.id) === gameId) ?? null;
}

async function buildPrompt({ idea, designBrief, currentSpec, specPath, reportPath }) {
  const template = await readPromptSection(root, "game-rule-agent.md", "main");
  return renderPromptTemplate(template, {
    date,
    gameId,
    idea: truncate(JSON.stringify(idea, null, 2), 10000),
    designBrief: truncate(JSON.stringify(designBrief, null, 2), 12000),
    currentSpec: truncate(currentSpec, 12000),
    specPath: relative(specPath),
    reportPath: relative(reportPath)
  });
}

await ensureDailyDirs(date);

const specPath = path.join(root, "code", "game", gameId, "spec.md");
const designBriefPath = path.join(dailyDir(date), "designs", gameId, "design-brief.json");
const outputDir = path.join(dailyDir(date), "specs", gameId);
const promptPath = path.join(outputDir, "game-rule-prompt.md");
const stdoutPath = path.join(outputDir, "game-rule-stdout.log");
const stderrPath = path.join(outputDir, "game-rule-stderr.log");
const reportPath = path.join(outputDir, "game-rule-report.md");

await mkdir(outputDir, { recursive: true });

const designBrief = await readJson(designBriefPath, null);
if (!designBrief) {
  console.error(`Missing design brief: ${relative(designBriefPath)}`);
  process.exit(1);
}

const currentSpec = await readTextIfExists(specPath);
if (!currentSpec.trim()) {
  console.error(`Missing current spec: ${relative(specPath)}`);
  process.exit(1);
}

const prompt = await buildPrompt({
  idea: await readSourceIdea(designBrief),
  designBrief,
  currentSpec,
  specPath,
  reportPath
});

await writeFile(promptPath, prompt, "utf8");

await writeLlmStatus(date, taskId, {
  agent: "LLM Game Rule Agent",
  mode: "daily-run-spec-refinement",
  stage: "prompt_ready",
  action: "Prompt 已写入，准备细化游戏规则 spec",
  status: "running",
  gameId,
  files: {
    promptPath: relative(promptPath),
    stdoutPath: relative(stdoutPath),
    stderrPath: relative(stderrPath),
    reportPath: relative(reportPath),
    specPath: relative(specPath)
  }
});

const args = buildCodexExecArgs({ root, model: codexModel });

try {
  await writeLlmStatus(date, taskId, {
    agent: "LLM Game Rule Agent",
    mode: "daily-run-spec-refinement",
    stage: "codex_exec_running",
    action: "等待 Codex 输出细化 spec",
    status: "running",
    gameId
  });
  const result = await runCodexExec({
    root,
    envPrefix,
    args,
    input: prompt,
    timeoutMs: Number(process.env.LLM_GAME_RULE_AGENT_TIMEOUT_MS ?? 8 * 60 * 1000)
  });
  await writeFile(stdoutPath, result.stdout ?? "", "utf8");
  await writeFile(stderrPath, result.stderr ?? "", "utf8");
} catch (error) {
  await writeFile(stdoutPath, error.stdout ?? "", "utf8");
  await writeFile(stderrPath, errorTextFromError(error), "utf8");
  await writeLlmStatus(date, taskId, {
    agent: "LLM Game Rule Agent",
    mode: "daily-run-spec-refinement",
    stage: "failed",
    action: "Codex 执行失败",
    status: "failed",
    gameId,
    summary: errorTextFromError(error).slice(0, 2000),
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(reportPath),
      specPath: relative(specPath)
    }
  });
  console.error(`LLM Game Rule Agent failed for ${gameId}`);
  console.error(errorTextFromError(error));
  console.error(`Prompt: ${relative(promptPath)}`);
  console.error(`stderr: ${relative(stderrPath)}`);
  process.exit(exitCodeFromError(error));
}

const refinedSpec = await readTextIfExists(specPath);
if (!refinedSpec.includes("MDA") || !refinedSpec.includes("Recording Protocol")) {
  await writeLlmStatus(date, taskId, {
    agent: "LLM Game Rule Agent",
    mode: "daily-run-spec-refinement",
    stage: "failed",
    action: "细化 spec 缺少必要章节",
    status: "failed",
    gameId,
    summary: "Refined spec must include MDA and Recording Protocol sections."
  });
  console.error(`LLM Game Rule Agent wrote an invalid spec: ${relative(specPath)}`);
  process.exit(2);
}

await writeLlmStatus(date, taskId, {
  agent: "LLM Game Rule Agent",
  mode: "daily-run-spec-refinement",
  stage: "completed",
  action: "游戏规则 spec 已细化",
  status: "completed",
  gameId,
  files: {
    promptPath: relative(promptPath),
    stdoutPath: relative(stdoutPath),
    stderrPath: relative(stderrPath),
    reportPath: relative(reportPath),
    specPath: relative(specPath)
  }
});

console.log(`LLM Game Rule Agent refined spec for ${gameId}`);
console.log(`Spec: ${relative(specPath)}`);
console.log(`Report: ${relative(reportPath)}`);
