import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCodexExecArgs, codexModelForAgent, errorTextFromError, exitCodeFromError, runCodexExec } from "../lib/codex-exec.mjs";
import { parseCategoryWeights, readCategoryPreference, supportedIdeaTypes } from "../lib/category-preferences.mjs";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai, writeJson } from "../lib/daily-utils.mjs";
import { readPromptSection, renderPromptTemplate } from "../lib/prompt-template.mjs";

const date = getArgValue("date", todayInShanghai());
const count = Number(getArgValue("count", "5"));
const categoryWeightsArg = getArgValue("category-weights", process.env.DAILY_IDEA_CATEGORY_WEIGHTS ?? "");
const root = process.cwd();
const envPrefix = "LLM_IDEA_AGENT";
const codexModel = codexModelForAgent(envPrefix);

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

async function listDirsIfExists(dirPath) {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

async function listRecentIdeaSummaries(limit = 20) {
  const outputsDir = path.join(root, "outputs");
  let dates = [];
  try {
    const entries = await readdir(outputsDir, { withFileTypes: true });
    dates = entries
      .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name))
      .map((entry) => entry.name)
      .sort()
      .reverse();
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }

  const summaries = [];
  for (const outputDate of dates) {
    const payload = await readJson(path.join(outputsDir, outputDate, "ideas", "ideas.json"), null);
    for (const idea of payload?.ideas ?? []) {
      summaries.push({
        date: outputDate,
        id: idea.id,
        ideaType: idea.ideaType,
        title: idea.title,
        coreRule: idea.coreRule,
        endCondition: idea.endCondition
      });
      if (summaries.length >= limit) return summaries;
    }
  }
  return summaries;
}

function truncate(value, limit = 16000) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit)}\n...[truncated]` : text;
}

async function buildPrompt({ categoryPreference, componentReadme, gameReadme, existingComponents, existingGames, recentIdeas, resultPath, reportPath }) {
  const dateSuffix = date.replaceAll("-", "");
  const template = await readPromptSection(root, "idea-agent.md", "main");
  return renderPromptTemplate(template, {
    ideaCount: Math.min(Math.max(count, 1), 5),
    categoryPolicy: categoryPreference.policyText,
    categoryWeights: JSON.stringify(categoryPreference.weights),
    categoryTargetCounts: JSON.stringify(categoryPreference.targetCounts),
    dateSuffix,
    resultPath,
    reportPath,
    jsonShape: JSON.stringify(
      {
        date,
        generatedAt: "ISO timestamp",
        engine: "llm",
        recommendedIdeaId: `example-${dateSuffix}`,
        ideas: [
          {
            id: `example-${dateSuffix}`,
            ideaType: "battle",
            title: "中文标题",
            coreRule: "核心玩法规则",
            endCondition: "游戏如何结束",
            visualHook: "画面看点",
            satisfyingPoint: "解压点",
            randomness: ["随机项 1", "随机项 2"],
            randomnessDesign: "随机性来自角色特性、技能组合或轻量 roguelike 元素",
            reusableComponents: ["ball", "arena"],
            estimatedDifficulty: "low",
            estimatedTokenCost: "medium",
            productionFit: "high",
            risk: "主要风险"
          }
        ]
      },
      null,
      2
    ),
    existingComponents: existingComponents.join("\n"),
    existingGames: existingGames.join("\n"),
    componentReadme: truncate(componentReadme),
    gameReadme: truncate(gameReadme),
    recentIdeas: truncate(JSON.stringify(recentIdeas, null, 2))
  });
}

function normalizeIdea(idea) {
  return {
    id: String(idea.id ?? "").trim(),
    ideaType: String(idea.ideaType ?? "").trim(),
    title: String(idea.title ?? "").trim(),
    coreRule: String(idea.coreRule ?? "").trim(),
    endCondition: String(idea.endCondition ?? "").trim(),
    visualHook: String(idea.visualHook ?? "").trim(),
    satisfyingPoint: String(idea.satisfyingPoint ?? "").trim(),
    randomness: Array.isArray(idea.randomness) ? idea.randomness.map(String).filter(Boolean) : [],
    randomnessDesign: String(idea.randomnessDesign ?? "").trim(),
    reusableComponents: Array.isArray(idea.reusableComponents) ? idea.reusableComponents.map(String).filter(Boolean) : [],
    estimatedDifficulty: String(idea.estimatedDifficulty ?? "medium").trim(),
    estimatedTokenCost: String(idea.estimatedTokenCost ?? "medium").trim(),
    productionFit: String(idea.productionFit ?? "medium").trim(),
    risk: String(idea.risk ?? "").trim()
  };
}

function validatePayload(payload) {
  const allowedLevel = new Set(["low", "medium", "high"]);
  const allowedIdeaType = new Set(supportedIdeaTypes);
  if (!payload || !Array.isArray(payload.ideas)) {
    return { ok: false, reason: "Missing ideas array." };
  }
  const suffix = `-${date.replaceAll("-", "")}`;
  const ideas = payload.ideas.slice(0, Math.min(Math.max(count, 1), 5)).map(normalizeIdea);
  for (const idea of ideas) {
    if (!idea.id || !idea.id.endsWith(suffix) || !/^[a-z0-9-]+$/.test(idea.id)) {
      return { ok: false, reason: `Invalid idea id: ${idea.id}` };
    }
    if (!allowedIdeaType.has(idea.ideaType)) {
      return { ok: false, reason: `Idea ${idea.id} has invalid ideaType: ${idea.ideaType}` };
    }
    if (!idea.title || !idea.coreRule || !idea.endCondition || !idea.visualHook || !idea.satisfyingPoint) {
      return { ok: false, reason: `Idea ${idea.id} is missing required text fields.` };
    }
    if (idea.randomness.length === 0 || idea.reusableComponents.length === 0) {
      return { ok: false, reason: `Idea ${idea.id} is missing randomness or reusableComponents.` };
    }
    if (!idea.randomnessDesign) {
      return { ok: false, reason: `Idea ${idea.id} is missing randomnessDesign.` };
    }
    if (!allowedLevel.has(idea.estimatedDifficulty) || !allowedLevel.has(idea.estimatedTokenCost) || !allowedLevel.has(idea.productionFit)) {
      return { ok: false, reason: `Idea ${idea.id} has invalid level fields.` };
    }
  }
  if (ideas.length === 0) return { ok: false, reason: "No valid ideas returned." };
  for (const type of supportedIdeaTypes) {
    const expected = categoryPreference.targetCounts[type] ?? 0;
    const actual = ideas.filter((idea) => idea.ideaType === type).length;
    if (actual < expected) {
      return { ok: false, reason: `Expected at least ${expected} ${type} ideas, got ${actual}.` };
    }
  }
  const recommendedIdeaId = ideas.some((idea) => idea.id === payload.recommendedIdeaId)
    ? payload.recommendedIdeaId
    : ideas[0].id;
  return {
    ok: true,
    payload: {
      date,
      generatedAt: payload.generatedAt ?? new Date().toISOString(),
      engine: "llm",
      categoryWeights: categoryPreference.weights,
      categoryTargetCounts: categoryPreference.targetCounts,
      recommendedIdeaId,
      ideas
    }
  };
}

await ensureDailyDirs(date);
const categoryPreference = await readCategoryPreference(root, count, parseCategoryWeights(categoryWeightsArg));

const ideasDir = path.join(dailyDir(date), "ideas");
await mkdir(ideasDir, { recursive: true });

const resultPath = path.join(ideasDir, "llm-ideas-result.json");
const reportPath = path.join(ideasDir, "llm-ideas-report.md");
const promptPath = path.join(ideasDir, "llm-ideas-prompt.md");
const stdoutPath = path.join(ideasDir, "llm-ideas-stdout.log");
const stderrPath = path.join(ideasDir, "llm-ideas-stderr.log");

const prompt = await buildPrompt({
  categoryPreference,
  componentReadme: await readTextIfExists(path.join(root, "code", "component", "README.md")),
  gameReadme: await readTextIfExists(path.join(root, "code", "game", "README.md")),
  existingComponents: await listDirsIfExists(path.join(root, "code", "component")),
  existingGames: await listDirsIfExists(path.join(root, "code", "game")),
  recentIdeas: await listRecentIdeaSummaries(),
  resultPath: relative(resultPath),
  reportPath: relative(reportPath)
});

await writeFile(promptPath, prompt, "utf8");

const args = buildCodexExecArgs({ root, model: codexModel });

try {
  const result = await runCodexExec({
    root,
    envPrefix,
    args,
    input: prompt,
    timeoutMs: Number(process.env.LLM_IDEA_AGENT_TIMEOUT_MS ?? 8 * 60 * 1000)
  });
  await writeFile(stdoutPath, result.stdout ?? "", "utf8");
  await writeFile(stderrPath, result.stderr ?? "", "utf8");
} catch (error) {
  await writeFile(stdoutPath, error.stdout ?? "", "utf8");
  await writeFile(stderrPath, errorTextFromError(error), "utf8");
  console.error("LLM Idea Agent failed to run.");
  console.error(errorTextFromError(error));
  console.error(`Prompt: ${relative(promptPath)}`);
  console.error(`stderr: ${relative(stderrPath)}`);
  process.exit(exitCodeFromError(error));
}

const payload = await readJson(resultPath, null);
const validation = validatePayload(payload);
if (!validation.ok) {
  await writeJson(path.join(ideasDir, "llm-ideas-invalid.json"), {
    date,
    reason: validation.reason,
    payload
  });
  console.error(`LLM Idea Agent wrote invalid ideas: ${validation.reason}`);
  process.exit(2);
}

await writeJson(resultPath, validation.payload);
console.log(`LLM Idea Agent generated ${validation.payload.ideas.length} ideas for ${date}`);
console.log(`Recommended: ${validation.payload.recommendedIdeaId}`);
console.log(`Result: ${relative(resultPath)}`);
