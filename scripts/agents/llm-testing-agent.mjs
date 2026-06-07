import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCodexExecArgs, codexModelForAgent, errorTextFromError, exitCodeFromError, runCodexExec } from "../lib/codex-exec.mjs";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai, writeJson } from "../lib/daily-utils.mjs";
import { writeLlmStatus } from "../lib/llm-status.mjs";
import { readPromptSection, renderPromptTemplate } from "../lib/prompt-template.mjs";

const date = getArgValue("date", todayInShanghai());
const gameId = getArgValue("game", "");
const videoId = getArgValue("video", "");
const round = Number(getArgValue("round", "1"));
const taskId = getArgValue("task-id", "");
const root = process.cwd();
const envPrefix = "LLM_TESTING_AGENT";
const codexModel = codexModelForAgent(envPrefix);
const maxFeedbackRounds = 5;

if (!gameId || !videoId) {
  console.error("Usage: node scripts/agents/llm-testing-agent.mjs --game <game-id> --video <video-id> [--round n] [--date YYYY-MM-DD] [--task-id <task-id>]");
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

async function listGameFiles() {
  const gameDir = path.join(root, "code", "game", gameId);
  try {
    const entries = await readdir(gameDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && [".js", ".html", ".css", ".md"].includes(path.extname(entry.name)))
      .map((entry) => `code/game/${gameId}/${entry.name}`)
      .sort();
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

function truncate(value, limit = 12000) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit)}\n...[truncated]` : text;
}

async function buildPrompt({ feedback, spec, designBrief, codingReport, deterministicReport, gameFiles, resultPath, reportPath }) {
  const template = await readPromptSection(root, "testing-agent.md", "main");
  return renderPromptTemplate(template, {
    resultPath,
    reportPath,
    jsonShape: JSON.stringify(
      {
        type: "llm_testing_result",
        date,
        gameId,
        videoId,
        round,
        status: "passed",
        summary: "short result",
        findings: [
          {
            severity: "low|medium|high",
            file: "path",
            issue: "what is wrong",
            expected: "what should happen",
            suggestedFix: "specific fix direction"
          }
        ],
        testCases: [
          {
            id: "case-id",
            assertion: "what was checked",
            result: "passed|failed"
          }
        ]
      },
      null,
      2
    ),
    date,
    gameId,
    videoId,
    round,
    feedbackText: feedback?.text ?? "",
    gameFiles: gameFiles.join("\n"),
    spec: truncate(spec),
    designBrief: truncate(JSON.stringify(designBrief, null, 2)),
    codingReport: truncate(codingReport),
    deterministicReport: truncate(deterministicReport)
  });
}

async function writeTestFeedbackFromResult(result, reportPath) {
  const feedbackDir = path.join(dailyDir(date), "test-feedback", gameId);
  await mkdir(feedbackDir, { recursive: true });
  const feedbackPath = path.join(feedbackDir, `round-${round}.json`);
  const failures = (result.findings ?? []).map((finding) => ({
    severity: finding.severity ?? "medium",
    file: finding.file ?? null,
    issue: finding.issue ?? "Unspecified issue",
    expected: finding.expected ?? "",
    suggestedFix: finding.suggestedFix ?? ""
  }));
  const payload = {
    type: "test_feedback",
    source: "llm_testing_agent",
    date,
    gameId,
    videoId,
    round,
    maxRounds: maxFeedbackRounds,
    status: round >= maxFeedbackRounds ? "blocked" : "fix_requested",
    targetAgent: "coding-agent",
    createdAt: new Date().toISOString(),
    reportPath: relative(reportPath),
    failures,
    note: "This is Testing Agent bug feedback, not user gameplay feedback."
  };
  await writeJson(feedbackPath, payload);
  return feedbackPath;
}

await ensureDailyDirs(date);

const feedbackPath = path.join(dailyDir(date), "feedback", gameId, `${videoId}.json`);
const testsDir = path.join(dailyDir(date), "tests", gameId);
const resultPathAbs = path.join(testsDir, "llm-testing-result.json");
const reportPathAbs = path.join(testsDir, "llm-testing-report.md");
const promptPath = path.join(testsDir, "llm-testing-prompt.md");
const stdoutPath = path.join(testsDir, "llm-testing-stdout.log");
const stderrPath = path.join(testsDir, "llm-testing-stderr.log");

await mkdir(testsDir, { recursive: true });

const prompt = await buildPrompt({
  feedback: await readJson(feedbackPath, null),
  spec: await readTextIfExists(path.join(root, "code", "game", gameId, "spec.md")),
  designBrief: await readJson(path.join(dailyDir(date), "designs", gameId, "design-brief.json"), null),
  codingReport: await readTextIfExists(path.join(dailyDir(date), "feedback", gameId, `${videoId}-llm-coding-report.md`)),
  deterministicReport: await readTextIfExists(path.join(testsDir, "report.md")),
  gameFiles: await listGameFiles(),
  resultPath: relative(resultPathAbs),
  reportPath: relative(reportPathAbs)
});

await writeFile(promptPath, prompt, "utf8");

await writeLlmStatus(date, taskId, {
  agent: "LLM Testing Agent",
  mode: "feedback-validation",
  stage: "prompt_ready",
  action: "Prompt 已写入，准备调用 Codex",
  status: "running",
  gameId,
  videoId,
  round,
  files: {
    promptPath: relative(promptPath),
    stdoutPath: relative(stdoutPath),
    stderrPath: relative(stderrPath),
    reportPath: relative(reportPathAbs)
  }
});

const args = buildCodexExecArgs({ root, model: codexModel });

try {
  await writeLlmStatus(date, taskId, {
    agent: "LLM Testing Agent",
    mode: "feedback-validation",
    stage: "codex_exec_running",
    action: "等待 Codex 输出",
    status: "running",
    gameId,
    videoId,
    round,
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(reportPathAbs)
    }
  });
  const result = await runCodexExec({
    root,
    envPrefix,
    args,
    input: prompt,
    timeoutMs: Number(process.env.LLM_TESTING_AGENT_TIMEOUT_MS ?? 8 * 60 * 1000)
  });
  await writeFile(stdoutPath, result.stdout ?? "", "utf8");
  await writeFile(stderrPath, result.stderr ?? "", "utf8");
  await writeLlmStatus(date, taskId, {
    agent: "LLM Testing Agent",
    mode: "feedback-validation",
    stage: "reading_result",
    action: "Codex 已返回，正在读取测试结果",
    status: "running",
    gameId,
    videoId,
    round
  });
} catch (error) {
  await writeFile(stdoutPath, error.stdout ?? "", "utf8");
  await writeFile(stderrPath, errorTextFromError(error), "utf8");
  await writeLlmStatus(date, taskId, {
    agent: "LLM Testing Agent",
    mode: "feedback-validation",
    stage: "failed",
    action: "Codex 执行失败",
    status: "failed",
    gameId,
    videoId,
    round,
    summary: errorTextFromError(error).slice(0, 2000),
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(reportPathAbs)
    }
  });
  console.error(`LLM Testing Agent failed to run for ${gameId}/${videoId}`);
  console.error(errorTextFromError(error));
  console.error(`Prompt: ${relative(promptPath)}`);
  console.error(`stderr: ${relative(stderrPath)}`);
  process.exit(exitCodeFromError(error));
}

const result = await readJson(resultPathAbs, null);
if (!result?.status) {
  const fallback = {
    type: "llm_testing_result",
    date,
    gameId,
    videoId,
    round,
    status: "failed",
    summary: "LLM Testing Agent did not write a valid result JSON.",
    findings: [
      {
        severity: "high",
        file: relative(resultPathAbs),
        issue: "Missing or invalid LLM testing result.",
        expected: "The testing agent must write a valid result JSON.",
        suggestedFix: "Re-run the testing agent or inspect its stdout/stderr logs."
      }
    ],
    testCases: []
  };
  await writeJson(resultPathAbs, fallback);
  await writeFile(reportPathAbs, "# LLM Testing Agent Report\n\nResult JSON was missing or invalid.\n", "utf8");
}

const finalResult = await readJson(resultPathAbs, null);
if (finalResult.status !== "passed") {
  const feedbackPathOut = await writeTestFeedbackFromResult(finalResult, reportPathAbs);
  await writeLlmStatus(date, taskId, {
    agent: "LLM Testing Agent",
    mode: "feedback-validation",
    stage: "blocking_findings",
    action: "发现阻塞问题，已写入测试反馈",
    status: "failed",
    gameId,
    videoId,
    round,
    summary: finalResult.summary ?? "LLM Testing Agent found blocking issues.",
    files: {
      promptPath: relative(promptPath),
      stdoutPath: relative(stdoutPath),
      stderrPath: relative(stderrPath),
      reportPath: relative(reportPathAbs),
      feedbackPath: relative(feedbackPathOut)
    }
  });
  console.error(`LLM Testing Agent found blocking issues for ${gameId}/${videoId}`);
  console.error(`Feedback: ${relative(feedbackPathOut)}`);
  process.exit(2);
}

await writeLlmStatus(date, taskId, {
  agent: "LLM Testing Agent",
  mode: "feedback-validation",
  stage: "completed",
  action: "测试验证通过",
  status: "completed",
  gameId,
  videoId,
  round,
  files: {
    promptPath: relative(promptPath),
    stdoutPath: relative(stdoutPath),
    stderrPath: relative(stderrPath),
    reportPath: relative(reportPathAbs)
  }
});
console.log(`LLM Testing Agent passed for ${gameId}/${videoId}`);
console.log(`Report: ${relative(reportPathAbs)}`);
