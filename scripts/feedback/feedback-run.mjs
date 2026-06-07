import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { dailyDir, ensureDailyDirs, getArgValue, readJson, todayInShanghai, updateManifest, writeJson } from "../lib/daily-utils.mjs";

const date = getArgValue("date", todayInShanghai());
const root = await ensureDailyDirs(date);
const feedbackDir = path.join(root, "feedback");
const logPath = path.join(root, "logs", "game-feedback-agent.log");

async function readFeedbackItems() {
  const items = [];
  let gameDirs = [];
  try {
    gameDirs = await readdir(feedbackDir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return items;
    throw error;
  }

  for (const gameDir of gameDirs) {
    if (!gameDir.isDirectory()) continue;
    const files = await readdir(path.join(feedbackDir, gameDir.name), { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith(".json")) continue;
      const item = await readJson(path.join(feedbackDir, gameDir.name, file.name), null);
      if (!item) continue;
      if (Array.isArray(item.history)) {
        for (const entry of item.history) {
          items.push({
            ...item,
            ...entry,
            feedbackId: entry.id,
            history: undefined
          });
        }
      } else {
        items.push(item);
      }
    }
  }

  return items;
}

function buildQueueMarkdown(items) {
  if (items.length === 0) {
    return `# Game Feedback Queue\n\nNo fix requests are waiting for ${date}.\n`;
  }

  const sections = items.map((item, index) =>
    [
      `## ${index + 1}. ${item.gameId} / ${item.videoId}`,
      ``,
      `- Priority: ${item.priority}`,
      `- Status: ${item.status}`,
      `- Fix brief: ${item.fixBriefPath ?? "not generated"}`,
      ``,
      `### Feedback`,
      ``,
      item.text
    ].join("\n")
  );

  return [`# Game Feedback Queue`, ``, `Date: ${date}`, `Pending fix requests: ${items.length}`, ``, ...sections].join("\n");
}

const allFeedback = await readFeedbackItems();
const fixRequests = allFeedback.filter((item) => item.status === "fix_requested");
const queuePath = path.join(feedbackDir, "fix-queue.md");
await writeFile(queuePath, buildQueueMarkdown(fixRequests), "utf8");

await updateManifest(date, {
  feedback: {
    submittedCount: allFeedback.length,
    fixRequestedCount: fixRequests.length,
    queuePath: path.relative(process.cwd(), queuePath),
    lastRunAt: new Date().toISOString()
  }
});

await writeJson(path.join(feedbackDir, "fix-queue.json"), {
  date,
  generatedAt: new Date().toISOString(),
  count: fixRequests.length,
  items: fixRequests
});

await writeFile(
  logPath,
  [
    `[${new Date().toISOString()}] Game Feedback Agent`,
    `date=${date}`,
    `submitted=${allFeedback.length}`,
    `fix_requested=${fixRequests.length}`,
    `queue=${path.relative(process.cwd(), queuePath)}`
  ].join("\n") + "\n",
  "utf8"
);

console.log(`Game Feedback Agent queued ${fixRequests.length} fix request(s).`);
