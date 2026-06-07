import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { dailyDir, ensureDailyDirs, getArgValue, todayInShanghai, updateManifest, writeJson } from "../lib/daily-utils.mjs";

const execFileAsync = promisify(execFile);
const date = getArgValue("date", todayInShanghai());
const gameId = getArgValue("game", "");
const root = process.cwd();
const maxFeedbackRounds = 5;

if (!gameId) {
  console.error("Missing --game <game-id>");
  process.exit(1);
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function nodeCheck(filePath) {
  await execFileAsync(process.execPath, ["--check", filePath], { cwd: root });
}

function requiredTestCases(spec) {
  return [
    {
      id: "spec-present",
      title: "Game spec exists",
      source: "code/game/<game-id>/spec.md",
      expectation: "Testing Agent has a stable source for expected behavior."
    },
    {
      id: "required-files",
      title: "Required game files exist",
      expectation: "index.html, main.js, styles.css, and component public entry are present."
    },
    {
      id: "syntax-check",
      title: "JavaScript syntax check passes",
      expectation: "Game and component entry parse successfully."
    },
    {
      id: "component-boundary",
      title: "Component dependency boundary is respected",
      expectation: "Game imports components only through code/component/index.js."
    },
    {
      id: "recording-protocol",
      title: "Recording protocol is exposed",
      expectation: "Game exposes ready, complete, telemetry, and getGameSnapshot signals."
    },
    {
      id: "acceptance-criteria",
      title: "Spec acceptance criteria are testable",
      expectation: spec.includes("## Acceptance Criteria")
        ? "Acceptance criteria section is present."
        : "Spec must include an Acceptance Criteria section."
    }
  ];
}

async function feedbackRound(feedbackDir) {
  if (!(await exists(feedbackDir))) return 1;
  const files = await readdir(feedbackDir);
  const rounds = files
    .map((file) => file.match(/^round-(\d+)\.json$/)?.[1])
    .filter(Boolean)
    .map(Number);
  return rounds.length === 0 ? 1 : Math.max(...rounds) + 1;
}

async function writeTestFeedback({ failures, reportPath }) {
  const feedbackDir = path.join(dailyDir(date), "test-feedback", gameId);
  await mkdir(feedbackDir, { recursive: true });
  const round = await feedbackRound(feedbackDir);
  const status = round >= maxFeedbackRounds ? "blocked" : "fix_requested";
  const feedbackPath = path.join(feedbackDir, `round-${round}.json`);
  const payload = {
    type: "test_feedback",
    date,
    gameId,
    round,
    maxRounds: maxFeedbackRounds,
    status,
    targetAgent: "coding-agent",
    createdAt: new Date().toISOString(),
    reportPath: path.relative(root, reportPath),
    failures,
    note: "This is Testing Agent bug feedback, not user gameplay feedback."
  };
  await writeJson(feedbackPath, payload);
  return payload;
}

async function appendLog(message) {
  const logPath = path.join(dailyDir(date), "logs", "testing-agent.log");
  await writeFile(logPath, `[${new Date().toISOString()}] ${message}\n`, { flag: "a" });
}

await ensureDailyDirs(date);

const gameDir = path.join(root, "code", "game", gameId);
const specPath = path.join(gameDir, "spec.md");
const mainPath = path.join(gameDir, "main.js");
const componentPath = path.join(root, "code", "component", "index.js");
const testDir = path.join(dailyDir(date), "tests", gameId);
await mkdir(testDir, { recursive: true });

const failures = [];
const spec = (await exists(specPath)) ? await readFile(specPath, "utf8") : "";
const testCases = requiredTestCases(spec);
await writeJson(path.join(testDir, "test-cases.json"), {
  date,
  gameId,
  generatedAt: new Date().toISOString(),
  specPath: path.relative(root, specPath),
  cases: testCases
});

for (const filePath of [
  path.join(gameDir, "index.html"),
  mainPath,
  path.join(gameDir, "styles.css"),
  componentPath,
  specPath
]) {
  if (!(await exists(filePath))) {
    failures.push(`Missing required file: ${path.relative(root, filePath)}`);
  }
}

if (await exists(mainPath)) {
  try {
    await nodeCheck(mainPath);
  } catch (error) {
    failures.push(`JavaScript syntax check failed for ${path.relative(root, mainPath)}: ${error.message}`);
  }

  const source = await readFile(mainPath, "utf8");
  const illegalImport = source.match(/from\s+["']\.\.\/\.\.\/component\/(?!index\.js["'])[^"']+["']/);
  if (illegalImport) {
    failures.push(`Game imports component internals: ${illegalImport[0]}`);
  }

  for (const marker of ["__GAME_READY__", "__GAME_COMPLETE__", "__GAME_TELEMETRY__", "getGameSnapshot"]) {
    if (!source.includes(marker)) {
      failures.push(`Missing recording protocol marker: ${marker}`);
    }
  }
}

if (await exists(componentPath)) {
  try {
    await nodeCheck(componentPath);
  } catch (error) {
    failures.push(`JavaScript syntax check failed for ${path.relative(root, componentPath)}: ${error.message}`);
  }
}

if (!spec.includes("## Acceptance Criteria")) {
  failures.push("Spec must include an Acceptance Criteria section.");
}

const status = failures.length === 0 ? "passed" : "failed";
const reportPath = path.join(testDir, "report.md");
const report = [
  `# ${gameId} Testing Agent Report`,
  "",
  `- Status: \`${status}\``,
  `- Spec: \`${path.relative(root, specPath)}\``,
  `- Test cases: \`${path.relative(root, path.join(testDir, "test-cases.json"))}\``,
  "",
  "## Results",
  "",
  failures.length === 0 ? "- All MVP checks passed." : failures.map((failure) => `- ${failure}`).join("\n"),
  "",
  "## Reproduce",
  "",
  "```bash",
  `npm run game:test -- --game ${gameId} --date=${date}`,
  "```",
  ""
].join("\n");
await writeFile(reportPath, report, "utf8");

let testFeedback = null;
if (failures.length > 0) {
  testFeedback = await writeTestFeedback({ failures, reportPath });
}

await updateManifest(date, {
  demo: {
    templateId: gameId,
    status: failures.length === 0 ? "testing_passed" : testFeedback.status === "blocked" ? "blocked" : "test_feedback",
    gameSpecPath: path.relative(root, specPath),
    testReportPath: path.relative(root, reportPath),
    testFeedbackPath: testFeedback ? `outputs/${date}/test-feedback/${gameId}/round-${testFeedback.round}.json` : null
  }
});

await appendLog(`${gameId} ${status}; report ${path.relative(root, reportPath)}`);

if (failures.length > 0) {
  console.error(`Testing Agent failed for ${gameId}`);
  console.error(`Report: ${path.relative(root, reportPath)}`);
  console.error(`Feedback: outputs/${date}/test-feedback/${gameId}/round-${testFeedback.round}.json`);
  process.exit(1);
}

console.log(`Testing Agent passed for ${gameId}`);
console.log(`Report: ${path.relative(root, reportPath)}`);
