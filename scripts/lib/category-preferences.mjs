import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readJson } from "./daily-utils.mjs";

export const supportedIdeaTypes = ["relaxation", "battle"];

export function dailyRunConfigPath(root) {
  return path.join(root, "config", "daily-run.json");
}

export function parseCategoryWeights(value) {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) return sanitizeWeights(value);

  const weights = {};
  for (const part of String(value).split(",")) {
    const [rawKey, rawValue] = part.split(/[:=]/);
    const key = rawKey?.trim();
    const number = Number(rawValue);
    if (supportedIdeaTypes.includes(key) && Number.isFinite(number)) {
      weights[key] = number;
    }
  }
  return Object.keys(weights).length > 0 ? sanitizeWeights(weights) : null;
}

export function sanitizeWeights(weights = {}) {
  const next = {};
  for (const type of supportedIdeaTypes) {
    const value = Number(weights[type] ?? 0);
    next[type] = Number.isFinite(value) && value > 0 ? value : 0;
  }
  if (Object.values(next).every((value) => value <= 0)) {
    next.relaxation = 0.5;
    next.battle = 0.5;
  }
  return next;
}

export function categoryTargetCounts(count, weights) {
  const safeCount = Math.max(1, Math.min(5, Number(count) || 5));
  const sanitized = sanitizeWeights(weights);
  const positiveTypes = supportedIdeaTypes.filter((type) => sanitized[type] > 0);
  const totalWeight = positiveTypes.reduce((sum, type) => sum + sanitized[type], 0);

  const raw = positiveTypes.map((type) => {
    const exact = safeCount * sanitized[type] / totalWeight;
    return {
      type,
      exact,
      floor: Math.floor(exact),
      fraction: exact - Math.floor(exact),
      weight: sanitized[type]
    };
  });

  const counts = Object.fromEntries(supportedIdeaTypes.map((type) => [type, 0]));
  for (const item of raw) counts[item.type] = item.floor;

  if (safeCount >= positiveTypes.length) {
    for (const item of raw) {
      if (counts[item.type] === 0) counts[item.type] = 1;
    }
  }

  while (Object.values(counts).reduce((sum, value) => sum + value, 0) > safeCount) {
    const candidates = raw
      .filter((item) => counts[item.type] > (safeCount >= positiveTypes.length ? 1 : 0))
      .sort((a, b) => a.fraction - b.fraction || a.weight - b.weight);
    if (candidates.length === 0) break;
    counts[candidates[0].type] -= 1;
  }

  while (Object.values(counts).reduce((sum, value) => sum + value, 0) < safeCount) {
    const candidates = raw.sort((a, b) => b.fraction - a.fraction || b.weight - a.weight);
    counts[candidates[0]?.type ?? positiveTypes[0]] += 1;
  }

  return counts;
}

export function categoryPolicyText({ count, weights, targetCounts }) {
  const parts = supportedIdeaTypes.map((type) => `${type}: weight ${weights[type]}, target ${targetCounts[type]}`);
  const primary = [...supportedIdeaTypes].sort((a, b) => weights[b] - weights[a])[0];
  return [
    `本次品类权重：${parts.join(" / ")}。`,
    `请尽量生成 ${count} 个候选，其中 relaxation 约 ${targetCounts.relaxation} 个，battle 约 ${targetCounts.battle} 个。`,
    `推荐优先从权重更高且 productionFit 更高的品类中选择；当前主偏好是 ${primary}。`,
    "如果权重不是 0，两类都应至少覆盖 1 个；如果某类权重为 0，可以不生成该类。"
  ].join("\n");
}

export async function readDailyRunConfig(root) {
  const configPath = dailyRunConfigPath(root);
  const config = await readJson(configPath, null);
  return {
    categoryWeights: sanitizeWeights(config?.categoryWeights)
  };
}

export async function writeDailyRunConfig(root, patch) {
  const current = await readDailyRunConfig(root);
  const next = {
    ...current,
    ...patch,
    categoryWeights: sanitizeWeights(patch.categoryWeights ?? current.categoryWeights)
  };
  const configPath = dailyRunConfigPath(root);
  await mkdir(path.dirname(configPath), { recursive: true });
  await writeFile(configPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export async function readCategoryPreference(root, count, overrideWeights = null) {
  const config = await readDailyRunConfig(root);
  const weights = sanitizeWeights(overrideWeights ?? config.categoryWeights);
  const targetCounts = categoryTargetCounts(count, weights);
  return {
    weights,
    targetCounts,
    policyText: categoryPolicyText({ count, weights, targetCounts })
  };
}
