import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export function todayInShanghai() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(new Date());
}

export function getArgValue(name, fallback) {
  const prefix = `--${name}=`;
  const inlineMatch = process.argv.find((arg) => arg.startsWith(prefix));
  if (inlineMatch) return inlineMatch.slice(prefix.length);

  const flagIndex = process.argv.indexOf(`--${name}`);
  if (flagIndex >= 0 && process.argv[flagIndex + 1] && !process.argv[flagIndex + 1].startsWith("--")) {
    return process.argv[flagIndex + 1];
  }

  return fallback;
}

export function dailyDir(date) {
  return path.join(process.cwd(), "outputs", date);
}

export async function ensureDailyDirs(date) {
  const root = dailyDir(date);
  const dirs = [
    root,
    path.join(root, "ideas"),
    path.join(root, "approvals"),
    path.join(root, "demos"),
    path.join(root, "videos"),
    path.join(root, "previews"),
    path.join(root, "feedback"),
    path.join(root, "llm-status"),
    path.join(root, "test-feedback"),
    path.join(root, "tests"),
    path.join(root, "tasks"),
    path.join(root, "logs")
  ];

  await Promise.all(dirs.map((dir) => mkdir(dir, { recursive: true })));
  return root;
}

export async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

export async function writeJson(filePath, data) {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

export async function updateManifest(date, patch) {
  const manifestPath = path.join(dailyDir(date), "manifest.json");
  const current = await readJson(manifestPath, {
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

  const next = {
    ...current,
    ...patch,
    production: {
      ...current.production,
      ...patch.production
    }
  };

  await writeJson(manifestPath, next);
  return next;
}

export function makeSeed(input) {
  let hash = 2166136261;
  for (const char of input) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seededPick(items, seed, offset = 0) {
  return items[(seed + offset) % items.length];
}
