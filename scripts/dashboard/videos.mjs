import { randomUUID } from "node:crypto";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { ensureDailyDirs, readJson, updateManifest, writeJson } from "../lib/daily-utils.mjs";
import { exists, nowIso, outputsDir, readBody, rootDir, safeSegment, sendError, sendJson } from "./common.mjs";
import { appendTaskEvent, runDashboardTaskQueue } from "./tasks.mjs";

const videoExtensions = new Set([".mp4", ".webm"]);

function feedbackFilePath(date, gameId, videoId) {
  return path.join(outputsDir, date, "feedback", gameId, `${videoId}.json`);
}

export async function readFeedback(date) {
  const feedbackDir = path.join(outputsDir, date, "feedback");
  if (!(await exists(feedbackDir))) return [];

  const feedbackItems = [];
  const gameDirs = await readdir(feedbackDir, { withFileTypes: true });
  for (const gameDir of gameDirs) {
    if (!gameDir.isDirectory()) continue;
    const gameId = gameDir.name;
    const files = await readdir(path.join(feedbackDir, gameId), { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith(".json")) continue;
      const item = await readJson(path.join(feedbackDir, gameId, file.name), null);
      if (item?.date && item?.gameId && item?.videoId) feedbackItems.push(item);
    }
  }

  return feedbackItems.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
}

function feedbackKey(gameId, videoId) {
  return `${gameId}::${videoId}`;
}

function videoKey(video) {
  return feedbackKey(video.templateId ?? video.gameId ?? "unknown", video.id ?? video.videoPath ?? video.path ?? "");
}

function videoMatches(video, gameId, videoId) {
  const ids = [
    video?.id,
    video?.videoId,
    video?.name ? path.basename(video.name, path.extname(video.name)) : null,
    video?.videoPath ? path.basename(video.videoPath, path.extname(video.videoPath)) : null,
    video?.path ? path.basename(video.path, path.extname(video.path)) : null
  ].filter(Boolean);
  const games = [video?.templateId, video?.gameId].filter(Boolean);
  return ids.includes(videoId) && (games.length === 0 || games.includes(gameId));
}

function refreshedVideoSection(section, gameId, videoId) {
  if (!section || !Array.isArray(section.videos)) return section;
  const videos = section.videos.filter((video) => !videoMatches(video, gameId, videoId));
  return {
    ...section,
    requestedCount: videos.length,
    successCount: videos.filter((video) => video.status === "success").length,
    failureCount: videos.filter((video) => video.status === "failed").length,
    plannedCount: videos.filter((video) => video.status === "queued").length,
    videos
  };
}

function resolveDeletableVideoPath(relativePath, date, gameId, videoId) {
  if (!relativePath || path.isAbsolute(relativePath)) return null;
  const fullPath = path.resolve(rootDir, relativePath);
  const videoDir = path.resolve(outputsDir, date, "videos", gameId);
  const relativeToVideoDir = path.relative(videoDir, fullPath);
  const extension = path.extname(fullPath).toLowerCase();
  const basename = path.basename(fullPath, extension);
  if (relativeToVideoDir.startsWith("..") || path.isAbsolute(relativeToVideoDir)) return null;
  if (path.dirname(relativeToVideoDir) !== ".") return null;
  if (!videoExtensions.has(extension) || basename !== videoId) return null;
  return fullPath;
}

async function unlinkIfPresent(filePath) {
  try {
    await unlink(filePath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function deleteVideoFiles(date, gameId, videoId, videos = []) {
  const candidates = new Set([...videoExtensions].map((extension) => path.join(outputsDir, date, "videos", gameId, `${videoId}${extension}`)));
  for (const video of videos) {
    for (const key of ["videoPath", "rawVideoPath", "path"]) {
      const filePath = resolveDeletableVideoPath(video?.[key], date, gameId, videoId);
      if (filePath) candidates.add(filePath);
    }
  }

  const deleted = [];
  for (const candidate of candidates) {
    if (await unlinkIfPresent(candidate)) {
      deleted.push(path.relative(rootDir, candidate));
    }
  }
  return deleted;
}

function videoFromFile(file) {
  const parts = String(file.path ?? "").split(/[\\/]/);
  const videosIndex = parts.indexOf("videos");
  const gameId = videosIndex >= 0 ? parts[videosIndex + 1] : null;
  const filename = parts.at(-1) ?? file.name ?? "";
  const extension = path.extname(filename).toLowerCase();
  if (!gameId || ![".mp4", ".webm"].includes(extension)) return null;

  const id = path.basename(filename, extension);
  const basePath = parts.slice(0, -1).join("/");
  const relativeRoot = basePath.replace("/videos/", "/");
  return {
    id,
    templateId: gameId,
    gameId,
    name: filename,
    status: "file",
    source: "local_file",
    videoPath: file.path,
    rawVideoPath: extension === ".webm" ? file.path : null,
    previewPath: `${relativeRoot.replace(`outputs/`, `outputs/`).replace(`/${gameId}`, `/previews/${gameId}`)}/${id}.png`,
    descriptionPath: `${relativeRoot.replace(`outputs/`, `outputs/`).replace(`/${gameId}`, `/descriptions/${gameId}`)}/${id}.md`,
    path: file.path,
    url: file.url
  };
}

function localVideosFromFiles(files = []) {
  const byKey = new Map();
  for (const file of files) {
    const video = videoFromFile(file);
    if (!video) continue;
    const key = videoKey(video);
    const existing = byKey.get(key);
    if (!existing || (existing.videoPath?.endsWith(".webm") && video.videoPath?.endsWith(".mp4"))) {
      byKey.set(key, video);
    }
  }
  return [...byKey.values()];
}

function normalizeFeedbackHistory(current) {
  if (!current) return [];
  if (Array.isArray(current.history)) return current.history;
  if (!current.text) return [];
  return [
    {
      id: current.id ?? "legacy-feedback",
      text: current.text,
      priority: current.priority ?? "medium",
      status: current.status ?? "submitted",
      createdAt: current.createdAt ?? current.updatedAt ?? nowIso(),
      updatedAt: current.updatedAt ?? current.createdAt ?? nowIso(),
      fixRequestedAt: current.fixRequestedAt ?? null,
      fixBriefPath: current.fixBriefPath ?? null
    }
  ];
}

export function groupVideosByTemplate(files, manifest, feedback = []) {
  const feedbackByVideo = new Map(feedback.map((item) => [feedbackKey(item.gameId, item.videoId), item]));
  const localVideos = localVideosFromFiles(files);
  const manifestVideos = [
    ...(manifest?.production?.videos ?? []).map((video) => ({
      ...video,
      source: "daily_production",
      batchCapturedAt: manifest?.production?.capturedAt ?? null
    })),
    ...(manifest?.feedbackValidation?.videos ?? []).map((video) => ({
      ...video,
      source: "feedback_validation",
      batchCapturedAt: manifest?.feedbackValidation?.capturedAt ?? null
    }))
  ];
  const localVideosByKey = new Map(localVideos.map((video) => [videoKey(video), video]));
  const mergedManifestVideos = manifestVideos.map((video) => {
    const local = localVideosByKey.get(videoKey(video));
    if (!local) return video;
    return {
      ...local,
      ...video,
      videoPath: video.videoPath ?? local.videoPath,
      rawVideoPath: video.rawVideoPath ?? local.rawVideoPath,
      previewPath: video.previewPath ?? local.previewPath,
      descriptionPath: video.descriptionPath ?? local.descriptionPath,
      url: video.url ?? local.url
    };
  });
  const seenManifestVideos = new Set(mergedManifestVideos.map(videoKey));
  const allVideos = [
    ...mergedManifestVideos,
    ...localVideos.filter((video) => !seenManifestVideos.has(videoKey(video)))
  ];

  if (allVideos.length > 0) {
    const groups = new Map();
    for (const video of allVideos) {
      const key = video.templateId ?? video.gameId ?? "unknown";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({
        ...video,
        feedback: feedbackByVideo.get(feedbackKey(video.templateId ?? key, video.id)) ?? null
      });
    }
    return [...groups.entries()].map(([templateId, videos]) => ({ templateId, videos }));
  }

  return [
    {
      templateId: "ungrouped",
      videos: localVideos
    }
  ];
}

function latestFeedbackEntry(history) {
  return [...history].sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")))[0] ?? null;
}

function feedbackRecordFromHistory(date, gameId, videoId, current, history) {
  const now = nowIso();
  const latest = latestFeedbackEntry(history);
  return {
    date,
    gameId,
    videoId,
    createdAt: current?.createdAt ?? latest?.createdAt ?? now,
    updatedAt: latest?.updatedAt ?? now,
    text: latest?.text ?? "",
    priority: latest?.priority ?? "medium",
    status: latest?.status ?? "submitted",
    fixRequestedAt: latest?.fixRequestedAt ?? null,
    fixBriefPath: latest?.fixBriefPath ?? null,
    history
  };
}

async function writeFeedbackRecord(date, gameId, videoId, history) {
  const filePath = feedbackFilePath(date, gameId, videoId);
  await mkdir(path.dirname(filePath), { recursive: true });
  const current = await readJson(filePath, null);
  const next = feedbackRecordFromHistory(date, gameId, videoId, current, history);
  await writeJson(filePath, next);
  return next;
}

async function appendFeedback(date, gameId, videoId, patch) {
  const now = nowIso();
  const current = await readJson(feedbackFilePath(date, gameId, videoId), null);
  const history = normalizeFeedbackHistory(current);
  history.push({
    id: randomUUID(),
    text: patch.text,
    priority: patch.priority ?? "medium",
    status: patch.status ?? "submitted",
    createdAt: now,
    updatedAt: now,
    fixRequestedAt: patch.fixRequestedAt ?? null,
    fixBriefPath: patch.fixBriefPath ?? null
  });
  return await writeFeedbackRecord(date, gameId, videoId, history);
}

async function updateFeedbackEntry(date, gameId, videoId, feedbackId, patch) {
  const now = nowIso();
  const current = await readJson(feedbackFilePath(date, gameId, videoId), null);
  const history = normalizeFeedbackHistory(current);
  const index = history.findIndex((entry) => entry.id === feedbackId);
  if (index === -1) return null;
  history[index] = {
    ...history[index],
    ...patch,
    updatedAt: now
  };
  return await writeFeedbackRecord(date, gameId, videoId, history);
}

async function writeFixBrief(feedback) {
  const suffix = feedback.feedbackId ? `-${feedback.feedbackId}` : "";
  const briefPath = path.join(outputsDir, feedback.date, "feedback", feedback.gameId, `${feedback.videoId}${suffix}-fix-brief.md`);
  const content = [
    `# Game Feedback Fix Brief`,
    ``,
    `- Date: ${feedback.date}`,
    `- Game: ${feedback.gameId}`,
    `- Video: ${feedback.videoId}`,
    feedback.feedbackId ? `- Feedback: ${feedback.feedbackId}` : null,
    `- Priority: ${feedback.priority}`,
    `- Status: ${feedback.status}`,
    ``,
    `## User Feedback`,
    ``,
    feedback.text,
    ``,
    `## Agent Handoff`,
    ``,
    `1. Game Feedback Agent reviews the feedback against the recorded video review and telemetry snapshot.`,
    `2. If the feedback changes rules or visuals, Game Design Agent confirms the intended behavior.`,
    `3. Coding Agent implements the smallest game change under code/game/${feedback.gameId}/.`,
    `4. Testing Agent runs smoke checks and Video Agent records a fresh sample for review.`
  ].filter((line) => line !== null).join("\n");

  await writeFile(briefPath, `${content}\n`, "utf8");
  return path.relative(rootDir, briefPath);
}

export async function handleVideoConfigApi(req, res, pathname) {
  const videoConfigMatch = pathname.match(/^\/api\/video-config\/([^/]+)$/);
  if (!videoConfigMatch) return false;

  const [, date] = videoConfigMatch;
  if (!safeSegment(date)) {
    sendError(res, 400, "Invalid date");
    return true;
  }

  if (req.method === "GET") {
    const config = await readJson(path.join(outputsDir, date, "video-recording-config.json"), null);
    sendJson(res, 200, { config });
    return true;
  }

  if (req.method === "POST") {
    const body = await readBody(req);
    const games = Array.isArray(body.games) ? body.games.filter(safeSegment) : [];
    const config = {
      date,
      updatedAt: nowIso(),
      countPerGame: Math.max(1, Math.min(20, Number(body.countPerGame ?? 3))),
      durationSec: Math.max(5, Math.min(180, Number(body.durationSec ?? 60))),
      games
    };
    await ensureDailyDirs(date);
    await writeJson(path.join(outputsDir, date, "video-recording-config.json"), config);
    sendJson(res, 200, { ok: true, config });
    return true;
  }

  sendError(res, 405, "Method not allowed");
  return true;
}

export async function handleVideoDeleteApi(req, res, pathname) {
  const deleteMatch = pathname.match(/^\/api\/videos\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (!deleteMatch) return false;

  const [, date, gameId, videoId] = deleteMatch;
  if (!safeSegment(date) || !safeSegment(gameId) || !safeSegment(videoId)) {
    sendError(res, 400, "Invalid video route");
    return true;
  }
  if (req.method !== "DELETE") {
    sendError(res, 405, "Method not allowed");
    return true;
  }

  const manifestPath = path.join(outputsDir, date, "manifest.json");
  const manifest = await readJson(manifestPath, null);
  const manifestVideos = [
    ...(manifest?.production?.videos ?? []),
    ...(manifest?.feedbackValidation?.videos ?? [])
  ];
  const deletedFiles = await deleteVideoFiles(date, gameId, videoId, manifestVideos);

  let updatedManifest = null;
  if (manifest) {
    updatedManifest = {
      ...manifest,
      production: refreshedVideoSection(manifest.production, gameId, videoId),
      feedbackValidation: refreshedVideoSection(manifest.feedbackValidation, gameId, videoId)
    };
    await writeJson(manifestPath, updatedManifest);
  }

  sendJson(res, 200, {
    ok: true,
    deletedFiles,
    manifest: updatedManifest
  });
  return true;
}

export async function handleVideoFeedbackApi(req, res, pathname) {
  const feedbackMatch = pathname.match(/^\/api\/video-feedback\/([^/]+)\/([^/]+)\/([^/]+)(?:\/(start-fix|start_fix))?$/);
  if (!feedbackMatch) return false;

  const [, date, gameId, videoId, action] = feedbackMatch;
  if (!safeSegment(date) || !safeSegment(gameId) || !safeSegment(videoId)) {
    sendError(res, 400, "Invalid feedback route");
    return true;
  }
  if (req.method !== "POST") {
    sendError(res, 405, "Method not allowed");
    return true;
  }

  const body = await readBody(req);
  const existing = await readJson(feedbackFilePath(date, gameId, videoId), null);
  if (action === "start-fix" || action === "start_fix") {
    const history = normalizeFeedbackHistory(existing);
    const source = body.feedbackId
      ? history.find((entry) => entry.id === body.feedbackId)
      : body.text
        ? body
        : latestFeedbackEntry(history);
    if (!source?.text) {
      sendError(res, 400, "Feedback text is required before starting a fix");
      return true;
    }
    const feedback = source.id
      ? await updateFeedbackEntry(date, gameId, videoId, source.id, {
        status: "fix_requested",
        fixRequestedAt: nowIso()
      })
      : await appendFeedback(date, gameId, videoId, {
        text: source.text,
        priority: source.priority ?? "medium",
        status: "fix_requested",
        fixRequestedAt: nowIso()
      });
    const feedbackEntry = source.id
      ? normalizeFeedbackHistory(feedback).find((entry) => entry.id === source.id)
      : latestFeedbackEntry(normalizeFeedbackHistory(feedback));
    const fixBriefPath = await writeFixBrief({
      ...feedback,
      feedbackId: feedbackEntry?.id ?? null,
      text: feedbackEntry?.text ?? feedback.text,
      priority: feedbackEntry?.priority ?? feedback.priority,
      status: feedbackEntry?.status ?? feedback.status
    });
    const updated = feedbackEntry?.id ? await updateFeedbackEntry(date, gameId, videoId, feedbackEntry.id, {
      fixBriefPath,
      status: "fix_requested"
    }) : feedback;
    await updateManifest(date, {
      feedback: {
        lastFixRequestedAt: updated.updatedAt,
        latestFixBriefPath: fixBriefPath
      }
    });
    const task = await appendTaskEvent(date, {
      name: `运行游戏反馈修复流水线`,
      status: "queued",
      source: "dashboard",
      taskType: "feedback-fix",
      attempt: 1,
      eta: "已入队，等待没有冲突的任务完成后启动反馈修复流水线",
      nextStep: fixBriefPath,
      target: `${gameId}/${videoId}`,
      lockKeys: [`date:${date}`, `game:${gameId}`]
    });
    await runDashboardTaskQueue(date);
    sendJson(res, 200, { ok: true, feedback: updated, task });
    return true;
  }

  const text = String(body.text ?? "").trim();
  if (!text) {
    sendError(res, 400, "Feedback text is required");
    return true;
  }

  const feedback = await appendFeedback(date, gameId, videoId, {
    text,
    priority: ["low", "medium", "high"].includes(body.priority) ? body.priority : "medium",
    status: "submitted"
  });
  sendJson(res, 200, { ok: true, feedback });
  return true;
}
