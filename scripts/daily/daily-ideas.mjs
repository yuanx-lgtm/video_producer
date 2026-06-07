import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  makeSeed,
  readJson,
  seededPick,
  todayInShanghai,
  updateManifest,
  writeJson
} from "../lib/daily-utils.mjs";
import { parseCategoryWeights, readCategoryPreference, supportedIdeaTypes } from "../lib/category-preferences.mjs";

const date = getArgValue("date", todayInShanghai());
const count = Number(getArgValue("count", "5"));
const engine = getArgValue("engine", process.env.DAILY_IDEAS_ENGINE ?? "llm");
const categoryWeightsArg = getArgValue("category-weights", process.env.DAILY_IDEA_CATEGORY_WEIGHTS ?? "");
const allowFallback = !process.argv.includes("--no-fallback");
const root = process.cwd();
const defaultIdeasPath = path.join(root, "scripts", "daily", "default-ideas.json");

async function loadDefaultIdeaSource() {
  const source = await readJson(defaultIdeasPath, null);
  if (!source || !Array.isArray(source.baseRules) || source.baseRules.length === 0) {
    throw new Error(`Invalid default idea source: ${path.relative(root, defaultIdeasPath)}`);
  }
  return {
    visualHooks: [],
    satisfyingPoints: [],
    risks: [],
    difficulties: ["medium"],
    tokenCosts: ["medium"],
    productionFits: ["medium"],
    randomness: ["初始位置", "初始速度", "道具刷新节奏", "颜色主题"],
    ...source
  };
}

function ideasForCategory(rules, type, needed, usedIds) {
  const candidates = rules.filter((rule) => rule.ideaType === type && !usedIds.has(rule.id));
  return candidates.slice(0, needed);
}

async function buildIdeas(categoryPreference) {
  const source = await loadDefaultIdeaSource();
  const seed = makeSeed(date);
  const rotated = [...source.baseRules].sort((a, b) => {
    return makeSeed(`${date}:${a.id}`) - makeSeed(`${date}:${b.id}`);
  });

  const usedIds = new Set();
  const selected = [];
  for (const type of supportedIdeaTypes) {
    const picked = ideasForCategory(rotated, type, categoryPreference.targetCounts[type] ?? 0, usedIds);
    for (const rule of picked) {
      selected.push(rule);
      usedIds.add(rule.id);
    }
  }

  if (selected.length < Math.min(count, rotated.length)) {
    for (const rule of rotated) {
      if (selected.length >= Math.min(count, rotated.length)) break;
      if (usedIds.has(rule.id)) continue;
      selected.push(rule);
      usedIds.add(rule.id);
    }
  }

  return selected.slice(0, Math.min(count, selected.length)).map((rule, index) => {
    const ideaSeed = seed + index * 17;
    return {
      id: `${rule.id}-${date.replaceAll("-", "")}`,
      ideaType: rule.ideaType ?? "relaxation",
      title: rule.title,
      coreRule: rule.coreRule,
      endCondition: rule.endCondition,
      visualHook: seededPick(source.visualHooks, ideaSeed, 1),
      satisfyingPoint: seededPick(source.satisfyingPoints, ideaSeed, 2),
      randomness: source.randomness,
      reusableComponents: rule.reusableComponents,
      estimatedDifficulty: seededPick(source.difficulties, ideaSeed, 3),
      estimatedTokenCost: seededPick(source.tokenCosts, ideaSeed, 4),
      productionFit: seededPick(source.productionFits, ideaSeed, 5),
      risk: seededPick(source.risks, ideaSeed, 6)
    };
  });
}

function normalizeIdea(idea) {
  return {
    id: String(idea.id ?? "").trim(),
    ideaType: String(idea.ideaType ?? "relaxation").trim(),
    title: String(idea.title ?? "").trim(),
    coreRule: String(idea.coreRule ?? "").trim(),
    endCondition: String(idea.endCondition ?? "").trim(),
    visualHook: String(idea.visualHook ?? "").trim(),
    satisfyingPoint: String(idea.satisfyingPoint ?? "").trim(),
    randomness: Array.isArray(idea.randomness) ? idea.randomness.map(String).filter(Boolean) : [],
    reusableComponents: Array.isArray(idea.reusableComponents) ? idea.reusableComponents.map(String).filter(Boolean) : [],
    estimatedDifficulty: String(idea.estimatedDifficulty ?? "medium").trim(),
    estimatedTokenCost: String(idea.estimatedTokenCost ?? "medium").trim(),
    productionFit: String(idea.productionFit ?? "medium").trim(),
    risk: String(idea.risk ?? "").trim()
  };
}

function validateIdeaPayload(payload) {
  const allowedLevel = new Set(["low", "medium", "high"]);
  const allowedIdeaType = new Set(supportedIdeaTypes);
  if (!payload || !Array.isArray(payload.ideas)) {
    return { ok: false, reason: "missing ideas array" };
  }

  const ideas = payload.ideas.slice(0, Math.min(Math.max(count, 1), 5)).map(normalizeIdea);
  for (const idea of ideas) {
    if (!idea.id || !/^[a-z0-9-]+$/.test(idea.id)) {
      return { ok: false, reason: `invalid id: ${idea.id}` };
    }
    if (!idea.title || !idea.coreRule || !idea.endCondition || !idea.visualHook || !idea.satisfyingPoint) {
      return { ok: false, reason: `missing required text fields: ${idea.id}` };
    }
    if (!allowedIdeaType.has(idea.ideaType)) {
      return { ok: false, reason: `invalid ideaType: ${idea.id}` };
    }
    if (idea.randomness.length === 0 || idea.reusableComponents.length === 0) {
      return { ok: false, reason: `missing randomness or components: ${idea.id}` };
    }
    if (!allowedLevel.has(idea.estimatedDifficulty) || !allowedLevel.has(idea.estimatedTokenCost) || !allowedLevel.has(idea.productionFit)) {
      return { ok: false, reason: `invalid level fields: ${idea.id}` };
    }
  }

  if (ideas.length === 0) return { ok: false, reason: "no ideas returned" };

  const recommendedIdeaId = ideas.some((idea) => idea.id === payload.recommendedIdeaId)
    ? payload.recommendedIdeaId
    : ideas[0].id;
  return {
    ok: true,
    payload: {
      date,
      generatedAt: payload.generatedAt ?? new Date().toISOString(),
      engine: payload.engine ?? "llm",
      recommendedIdeaId,
      ideas
    }
  };
}

function runNodeScript(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", (error) => {
      reject(Object.assign(error, {
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8")
      }));
    });
    child.on("close", (code) => {
      const result = {
        code,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8")
      };
      if (code === 0) resolve(result);
      else reject(Object.assign(new Error(`script exited with code ${code}`), result));
    });
  });
}

async function buildIdeasWithLlm(categoryPreference) {
  const ideaArgs = [
    path.join("scripts", "agents", "llm-idea-agent.mjs"),
    "--date",
    date,
    "--count",
    String(count)
  ];
  if (categoryWeightsArg) ideaArgs.push("--category-weights", categoryWeightsArg);

  await runNodeScript(ideaArgs);

  const llmResultPath = path.join(dailyDir(date), "ideas", "llm-ideas-result.json");
  const validation = validateIdeaPayload(await readJson(llmResultPath, null));
  if (!validation.ok) {
    throw new Error(`LLM ideas failed validation: ${validation.reason}`);
  }
  return {
    ...validation.payload,
    categoryWeights: categoryPreference.weights,
    categoryTargetCounts: categoryPreference.targetCounts
  };
}

function toMarkdown(ideas, recommended, categoryPreference) {
  const lines = [
    `# ${date} Idea Agent Report`,
    "",
    `今日生成 ${ideas.length} 个玩法候选。`,
    "",
    categoryPreference.policyText,
    "",
    `推荐优先尝试：${recommended.title}（${recommended.id}）`,
    "",
    `推荐理由：${recommended.satisfyingPoint} ${recommended.risk}`,
    "",
    "## 候选列表",
    ""
  ];

  for (const [index, idea] of ideas.entries()) {
    lines.push(
      `### ${index + 1}. ${idea.title}`,
      "",
      `- id: \`${idea.id}\``,
      `- idea type: ${idea.ideaType}`,
      `- core rule: ${idea.coreRule}`,
      `- end condition: ${idea.endCondition}`,
      `- visual hook: ${idea.visualHook}`,
      `- satisfying point: ${idea.satisfyingPoint}`,
      `- randomness: ${idea.randomness.join(" / ")}`,
      `- reusable components: ${idea.reusableComponents.join(" / ")}`,
      `- difficulty: ${idea.estimatedDifficulty}`,
      `- token cost: ${idea.estimatedTokenCost}`,
      `- production fit: ${idea.productionFit}`,
      `- risk: ${idea.risk}`,
      ""
    );
  }

  lines.push(
    "## 批准方式",
    "",
    "选择一个 idea 后，在当天目录写入 approval 文件：",
    "",
    "```json",
    JSON.stringify(
      {
        ideaId: recommended.id,
        approvedAt: `${date}T09:30:00+08:00`,
        status: "approved",
        notes: "先做 60 秒 candidate demo 预览。"
      },
      null,
      2
    ),
    "```",
    ""
  );

  return `${lines.join("\n")}\n`;
}

await ensureDailyDirs(date);
const categoryPreference = await readCategoryPreference(root, count, parseCategoryWeights(categoryWeightsArg));
let payload;
let fallbackReason = "";

if (engine === "rule") {
  const ideas = await buildIdeas(categoryPreference);
  const recommended =
    ideas.find((idea) => idea.productionFit === "high" && idea.estimatedDifficulty !== "high") ??
    ideas[0];
  payload = {
    date,
    generatedAt: new Date().toISOString(),
    engine: "rule",
    categoryWeights: categoryPreference.weights,
    categoryTargetCounts: categoryPreference.targetCounts,
    recommendedIdeaId: recommended.id,
    ideas
  };
} else {
  try {
    payload = await buildIdeasWithLlm(categoryPreference);
  } catch (error) {
    fallbackReason = error.stderr || error.message || String(error);
    if (!allowFallback) {
      throw error;
    }
    const ideas = await buildIdeas(categoryPreference);
    const recommended =
      ideas.find((idea) => idea.productionFit === "high" && idea.estimatedDifficulty !== "high") ??
      ideas[0];
    payload = {
      date,
      generatedAt: new Date().toISOString(),
      engine: "rule-fallback",
      fallbackReason,
      categoryWeights: categoryPreference.weights,
      categoryTargetCounts: categoryPreference.targetCounts,
      recommendedIdeaId: recommended.id,
      ideas
    };
  }
}

const ideas = payload.ideas;
const recommended = ideas.find((idea) => idea.id === payload.recommendedIdeaId) ?? ideas[0];

const ideasPath = path.join(dailyDir(date), "ideas", "ideas.json");
const ideasMdPath = path.join(dailyDir(date), "ideas", "ideas.md");
const logPath = path.join(dailyDir(date), "logs", "idea-agent.log");

await writeJson(ideasPath, payload);
await writeFile(ideasMdPath, toMarkdown(ideas, recommended, categoryPreference), "utf8");
await writeFile(
  logPath,
  [
    `[${new Date().toISOString()}] generated ${ideas.length} ideas, recommended ${recommended.id}, engine ${payload.engine}`,
    fallbackReason ? `fallback reason: ${fallbackReason}` : ""
  ].filter(Boolean).join("\n") + "\n",
  "utf8"
);

await updateManifest(date, {
  ideas: {
    path: path.relative(process.cwd(), ideasPath),
    markdownPath: path.relative(process.cwd(), ideasMdPath),
    count: ideas.length,
    recommendedIdeaId: recommended.id,
    engine: payload.engine,
    categoryWeights: categoryPreference.weights,
    categoryTargetCounts: categoryPreference.targetCounts,
    fallback: Boolean(fallbackReason)
  }
});

console.log(`Idea Agent generated ${ideas.length} ideas for ${date} via ${payload.engine}`);
console.log(`Recommended: ${recommended.title} (${recommended.id})`);
console.log(`Report: ${path.relative(process.cwd(), ideasMdPath)}`);
