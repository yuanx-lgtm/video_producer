import { writeFile } from "node:fs/promises";
import path from "node:path";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  readJson,
  todayInShanghai
} from "../lib/daily-utils.mjs";

const date = getArgValue("date", todayInShanghai());
await ensureDailyDirs(date);

const manifestPath = path.join(dailyDir(date), "manifest.json");
const summaryPath = path.join(dailyDir(date), "daily-summary.json");
const manifest = await readJson(manifestPath, {
  date,
  ideas: null,
  approval: null,
  demo: null,
  production: {
    requestedCount: 0,
    successCount: 0,
    failureCount: 0,
    videos: []
  }
});

const summary = {
  date,
  generatedAt: new Date().toISOString(),
  ideas: manifest.ideas?.count ?? 0,
  recommendedIdeaId: manifest.ideas?.recommendedIdeaId ?? null,
  approvedDemo: manifest.approval?.ideaId ?? null,
  demoStatus: manifest.demo?.status ?? null,
  videosRequested: manifest.production?.requestedCount ?? 0,
  videosSucceeded: manifest.production?.successCount ?? 0,
  videosFailed: manifest.production?.failureCount ?? 0,
  manifestPath: path.relative(process.cwd(), manifestPath),
  dashboard: "Run `npm run dashboard` and open the printed local URL."
};

await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
console.log(`Daily summary written: ${path.relative(process.cwd(), summaryPath)}`);
console.log("Dashboard: run `npm run dashboard`");
