import path from "node:path";
import { dailyDir, ensureDailyDirs, readJson, writeJson } from "./daily-utils.mjs";

function statusFilePath(date, taskId) {
  return path.join(dailyDir(date), "llm-status", `${taskId}.json`);
}

export function llmStatusRelativePath(date, taskId) {
  return `outputs/${date}/llm-status/${taskId}.json`;
}

export async function readLlmStatus(date, taskId) {
  if (!taskId) return null;
  return await readJson(statusFilePath(date, taskId), null);
}

export async function writeLlmStatus(date, taskId, patch) {
  if (!taskId) return null;
  await ensureDailyDirs(date);
  const now = new Date().toISOString();
  const current = await readJson(statusFilePath(date, taskId), null);
  const next = {
    ...(current ?? {}),
    taskId,
    date,
    startedAt: current?.startedAt ?? now,
    updatedAt: now,
    ...patch
  };
  await writeJson(statusFilePath(date, taskId), next);
  return next;
}
