import { writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCodexExecArgs, codexModelForAgent, runCodexExec } from "../lib/codex-exec.mjs";
import {
  dailyDir,
  ensureDailyDirs,
  getArgValue,
  readJson,
  todayInShanghai,
  updateManifest,
  writeJson
} from "../lib/daily-utils.mjs";
import { readPromptSection, renderPromptTemplate } from "../lib/prompt-template.mjs";

const date = getArgValue("date", todayInShanghai());
const engine = getArgValue("engine", process.env.VIDEO_DESCRIPTIONS_ENGINE ?? "llm");
const allowFallback = !process.argv.includes("--no-fallback");
const root = process.cwd();
const envPrefix = "LLM_VIDEO_DESCRIPTION_AGENT";
const codexModel = codexModelForAgent(envPrefix);

function relative(filePath) {
  return path.relative(root, filePath);
}

function buildVideoReview(snapshot) {
  const events = snapshot?.events ?? [];
  const scoreEvents = events.filter((event) => event.type === "score");
  const collisionEvents = events.filter((event) => event.type === "collision");
  const leadEvents = events.filter((event) => event.type === "lead_change");
  const complete = events.filter((event) => event.type === "complete").at(-1);
  const firstScores = scoreEvents.slice(0, 3).map((event) => `${event.t}s ${event.message}`);
  const lateScores = scoreEvents.slice(-3).map((event) => `${event.t}s ${event.message}`);

  const opening = firstScores.length
    ? `The run starts with quick energy collection: ${firstScores.join(" ")}`
    : "The run starts slowly, with the balls circling before the first clear scoring moment.";

  const momentumParts = [];
  if (leadEvents.length > 0) {
    momentumParts.push(`${leadEvents.length} lead change${leadEvents.length === 1 ? "" : "s"} kept the duel readable.`);
  }
  if (collisionEvents.length > 0) {
    momentumParts.push(`${collisionEvents.length} collision burst${collisionEvents.length === 1 ? "" : "s"} added visual impact.`);
  }
  if (lateScores.length > 0) {
    momentumParts.push(`Late scoring moments: ${lateScores.join(" ")}`);
  }

  const momentum = momentumParts.length
    ? momentumParts.join(" ")
    : "The middle section has limited telemetry highlights and may need stronger scoring or collision pacing.";

  const ending = complete
    ? `${complete.t}s ${complete.message} Ended by ${snapshot?.endReason ?? "unknown reason"}.`
    : snapshot?.summary ?? "No clear ending event was captured.";

  const score = snapshot?.score ?? {};
  const values = Object.values(score);
  const margin = values.length >= 2 ? Math.abs(values[0] - values[1]) : 0;
  const screeningNote = margin <= 1
    ? "Good candidate for upload review: close final score creates tension."
    : collisionEvents.length >= 5
      ? "Good visual energy from repeated collisions; review pacing before upload."
      : "Usable, but may need stronger comeback or collision moments for better retention.";

  return {
    opening,
    momentum,
    ending,
    screeningNote
  };
}

function buildDescription(task, review) {
  const snapshot = task.telemetrySnapshot;
  const events = snapshot?.events ?? [];
  const important = events
    .filter((event) => ["score", "lead_change", "complete"].includes(event.type))
    .slice(-8);

  return [
    `# ${task.id} Description`,
    "",
    `- Game: \`${task.templateId}\``,
    `- Seed: \`${task.seed}\``,
    `- Status: \`${snapshot?.status ?? "unknown"}\``,
    `- Summary: ${snapshot?.summary ?? "No summary available."}`,
    `- Winner: ${snapshot?.winner ?? "none"}`,
    `- End reason: ${snapshot?.endReason ?? "none"}`,
    `- Score: ${JSON.stringify(snapshot?.score ?? {})}`,
    "",
    "## Review",
    "",
    `- Opening: ${review.opening}`,
    `- Momentum: ${review.momentum}`,
    `- Ending: ${review.ending}`,
    `- Screening note: ${review.screeningNote}`,
    "",
    "## Key Events",
    "",
    ...(important.length
      ? important.map((event) => `- ${event.t}s [${event.type}] ${event.message}`)
      : ["- No key events captured."]),
    ""
  ].join("\n");
}

async function buildLlmPrompt({ task, ruleReview, resultPath, descriptionPath }) {
  const template = await readPromptSection(root, "video-description-agent.md", "main");
  return renderPromptTemplate(template, {
    resultPath,
    descriptionPath,
    jsonShape: JSON.stringify(
      {
        review: {
          opening: "opening read",
          momentum: "middle pacing read",
          ending: "ending read",
          screeningNote: "upload/rework recommendation"
        }
      },
      null,
      2
    ),
    task: JSON.stringify(task, null, 2),
    ruleReview: JSON.stringify(ruleReview, null, 2)
  });
}

function normalizeLlmReview(payload, fallbackReview) {
  const review = payload?.review ?? {};
  return {
    opening: String(review.opening ?? fallbackReview.opening ?? "").trim(),
    momentum: String(review.momentum ?? fallbackReview.momentum ?? "").trim(),
    ending: String(review.ending ?? fallbackReview.ending ?? "").trim(),
    screeningNote: String(review.screeningNote ?? fallbackReview.screeningNote ?? "").trim()
  };
}

async function buildLlmDescription(task, fallbackReview) {
  const descriptionPath = path.join(root, task.descriptionPath);
  const resultPath = descriptionPath.replace(/\.md$/, "-llm-result.json");
  const prompt = await buildLlmPrompt({
    task,
    ruleReview: fallbackReview,
    resultPath: relative(resultPath),
    descriptionPath: relative(descriptionPath)
  });

  const args = buildCodexExecArgs({ root, model: codexModel });
  await runCodexExec({
    root,
    envPrefix,
    args,
    input: prompt,
    timeoutMs: Number(process.env.LLM_VIDEO_DESCRIPTION_AGENT_TIMEOUT_MS ?? 6 * 60 * 1000)
  });

  return normalizeLlmReview(await readJson(resultPath, null), fallbackReview);
}

await ensureDailyDirs(date);
const manifestPath = path.join(dailyDir(date), "manifest.json");
const manifest = await readJson(manifestPath, null);
if (!manifest?.production?.videos) {
  console.log("No videos in manifest.");
  process.exit(0);
}

const videos = [];
let fallbackReason = "";
for (const task of manifest.production.videos) {
  if (!task.telemetrySnapshot || !task.descriptionPath) {
    videos.push(task);
    continue;
  }

  const fallbackReview = buildVideoReview(task.telemetrySnapshot);
  let review = fallbackReview;
  let reviewEngine = "rule";

  if (engine !== "rule") {
    try {
      review = await buildLlmDescription(task, fallbackReview);
      reviewEngine = "llm";
    } catch (error) {
      fallbackReason = error.stderr || error.message || String(error);
      if (!allowFallback) {
        throw error;
      }
    }
  }

  const descriptionPath = path.join(root, task.descriptionPath);
  if (reviewEngine === "rule") {
    await writeFile(descriptionPath, buildDescription(task, review), "utf8");
  }
  videos.push({
    ...task,
    review,
    reviewEngine,
    reviewFallback: reviewEngine !== "llm" && engine !== "rule" ? Boolean(fallbackReason) : false,
    reviewFallbackReason: reviewEngine !== "llm" && fallbackReason ? fallbackReason.slice(0, 1000) : null
  });
}

await updateManifest(date, {
  production: {
    ...manifest.production,
    videos,
    descriptionEngine: engine,
    descriptionFallback: Boolean(fallbackReason)
  }
});

const planPath = path.join(dailyDir(date), "video-recording-plan.json");
const plan = await readJson(planPath, null);
if (plan?.tasks) {
  await writeJson(planPath, {
    ...plan,
    tasks: plan.tasks.map((task) => videos.find((video) => video.id === task.id) ?? task)
  });
}

console.log(`Refreshed video descriptions for ${date} via ${engine}${fallbackReason ? " with fallback" : ""}`);
