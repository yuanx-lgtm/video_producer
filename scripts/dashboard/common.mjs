import { createReadStream } from "node:fs";
import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, "..", "..");
export const dashboardDir = path.join(rootDir, "apps", "dashboard");
export const outputsDir = path.join(rootDir, "outputs");
export const automationsDir = path.join(process.env.HOME ?? "", ".codex", "automations");

export const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webm": "video/webm",
  ".mp4": "video/mp4"
};

export function getArgValue(name, fallback) {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
}

export function sendJson(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(data, null, 2));
}

export function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

export async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function nowIso() {
  return new Date().toISOString();
}

export function safeSegment(value) {
  return /^[a-zA-Z0-9._-]+$/.test(value);
}

export async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

export async function listOutputDates() {
  if (!(await exists(outputsDir))) return [];
  const entries = await readdir(outputsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
}

export async function listGames() {
  const gamesDir = path.join(rootDir, "code", "game");
  if (!(await exists(gamesDir))) return [];

  const entries = await readdir(gamesDir, { withFileTypes: true });
  const games = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const gameId = entry.name;
    const gameDir = path.join(gamesDir, gameId);
    const indexPath = path.join(gameDir, "index.html");
    if (!(await exists(indexPath))) continue;
    const info = await stat(gameDir);
    games.push({
      gameId,
      path: `code/game/${gameId}/index.html`,
      url: `/files/code/game/${encodeURIComponent(gameId)}/index.html`,
      mtimeMs: info.mtimeMs
    });
  }
  return games.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export async function listFilesRecursive(baseDir) {
  if (!(await exists(baseDir))) return [];

  const results = [];
  const walk = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        const relativePath = path.relative(rootDir, fullPath);
        results.push({
          name: entry.name,
          path: relativePath,
          url: `/files/${relativePath.split(path.sep).map(encodeURIComponent).join("/")}`
        });
      }
    }
  };

  await walk(baseDir);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export async function ensureParentDir(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
}

export function serveStatic(res, filePath) {
  const ext = path.extname(filePath);
  res.writeHead(200, {
    "content-type": mimeTypes[ext] ?? "application/octet-stream",
    "cache-control": "no-store"
  });
  createReadStream(filePath).pipe(res);
}
