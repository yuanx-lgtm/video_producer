import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { readJson, updateManifest, writeJson } from "../lib/daily-utils.mjs";
import { exists, nowIso, outputsDir, readBody, rootDir, safeSegment, sendError, sendJson } from "./common.mjs";
import { appendTaskEvent, runDashboardTaskQueue } from "./tasks.mjs";

export function applyIdeaOverrides(ideas, overrides) {
  const deleted = new Set(overrides.deletedIdeaIds ?? []);
  const edits = overrides.edits ?? {};
  const approvedIdeaId = overrides.approvedIdeaId;
  return ideas.map((idea) => ({
    ...idea,
    ...(edits[idea.id] ?? {}),
    original: idea,
    deleted: deleted.has(idea.id),
    status: deleted.has(idea.id) ? "deleted" : approvedIdeaId === idea.id ? "approved" : "pending"
  }));
}

export function gameIdFromIdeaId(ideaId) {
  return String(ideaId ?? "").replace(/-\d{8}$/, "");
}

export function designFromIdea(idea) {
  const gameId = gameIdFromIdeaId(idea.id);
  return {
    ideaId: idea.id,
    gameId,
    title: idea.title ?? gameId,
    status: "design_pending_review",
    durationSec: 60,
    coreRule: idea.coreRule ?? "",
    endCondition: idea.endCondition ?? "",
    viewerHook: idea.visualHook ?? "",
    satisfyingPoint: idea.satisfyingPoint ?? "",
    randomParameters: idea.randomness?.length ? idea.randomness : ["初始位置", "初始速度", "道具刷新节奏", "颜色主题"],
    fixedParameters: [
      "720x1280 竖屏 Canvas",
      "60 秒 candidate demo",
      "一个核心规则",
      "同 seed 下过程可复现",
      "输出标准事件流供录屏 Agent 判断结束"
    ],
    visualFeedback: [
      "关键碰撞或得分时有高亮、粒子或震动反馈",
      "领先、接近完成或危险状态需要可视化",
      "结束时有明确结算画面，便于视频筛选"
    ],
    cameraPlan: "固定竖屏镜头，主体始终在安全区域内；关键事件可以使用轻微屏幕震动或缩放，但不改变录屏画幅。",
    componentPlan: {
      reusableComponents: idea.reusableComponents?.length ? idea.reusableComponents : ["arena", "seeded-random"],
      gameLocalLogic: [
        "围绕该候选设计的自动运行策略",
        "倒计时、胜负或完成度判定",
        "telemetry 事件、录屏结束信号和结算动画"
      ]
    },
    acceptanceCriteria: [
      "页面能在浏览器中直接运行并显示 720x1280 Canvas",
      "游戏代码只通过 code/component/index.js 依赖基础组件",
      "同 seed 下初始布局和关键随机序列稳定",
      "游戏过程会持续产生可观看的运动、碰撞或完成反馈",
      "达到结束条件后进入结算状态并输出 game:end 事件",
      "game 目录中沉淀 spec.md，供 Testing Agent 生成测试用例"
    ],
    source: "idea_candidate",
    virtual: true
  };
}

function designDirPath(date, gameId) {
  return path.join(outputsDir, date, "designs", gameId);
}

function ideaDesignPath(date, gameId) {
  return path.join(designDirPath(date, gameId), "idea-design.md");
}

function fileUrl(relativePath) {
  return `/files/${relativePath.split(path.sep).map(encodeURIComponent).join("/")}`;
}

export function ideaDesignMarkdown(brief) {
  const list = (items) => (Array.isArray(items) ? items : []).map((item) => `- ${item}`);
  return [
    `--- design: ${brief.gameId}`,
    `Title: ${brief.title ?? ""}`,
    `Status: ${brief.status ?? "design_pending_review"}`,
    `Duration: ${brief.durationSec ?? 60}`,
    "",
    "Core Rule:",
    brief.coreRule ?? "",
    "",
    "End Condition:",
    brief.endCondition ?? "",
    "",
    "Viewer Hook:",
    brief.viewerHook ?? "",
    "",
    "Satisfying Point:",
    brief.satisfyingPoint ?? "",
    "",
    "Camera Plan:",
    brief.cameraPlan ?? "",
    "",
    "Random Parameters:",
    ...list(brief.randomParameters),
    "",
    "Fixed Parameters:",
    ...list(brief.fixedParameters),
    "",
    "Visual Feedback:",
    ...list(brief.visualFeedback),
    "",
    "Reusable Components:",
    ...list(brief.componentPlan?.reusableComponents),
    "",
    "Game Local Logic:",
    ...list(brief.componentPlan?.gameLocalLogic),
    "",
    "Acceptance Criteria:",
    ...list(brief.acceptanceCriteria),
    "--- end"
  ].join("\n");
}

async function ensureIdeaDesignFile(date, design) {
  const filePath = ideaDesignPath(date, design.gameId);
  await mkdir(path.dirname(filePath), { recursive: true });
  if (!(await exists(filePath))) {
    await writeFile(filePath, `${ideaDesignMarkdown(design)}\n`, "utf8");
  }
  const info = await stat(filePath);
  const text = await readFile(filePath, "utf8");
  const relativePath = path.relative(rootDir, filePath);
  return {
    ideaDesignPath: relativePath,
    ideaDesignLocalPath: filePath,
    ideaDesignUrl: fileUrl(relativePath),
    ideaDesignUpdatedAt: new Date(info.mtimeMs).toISOString(),
    ideaDesignText: text.trimEnd()
  };
}

export async function readDesigns(date, ideaDesigns = []) {
  const designsDir = path.join(outputsDir, date, "designs");
  const designs = [];

  if (await exists(designsDir)) {
    const entries = await readdir(designsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const gameId = entry.name;
      const jsonPath = path.join(designsDir, gameId, "design-brief.json");
      const mdPath = path.join(designsDir, gameId, "design-brief.md");
      let brief = await readJson(jsonPath, null);
      if (!brief && await exists(ideaDesignPath(date, gameId))) {
        brief = await materializeDesign(date, gameId);
      }
      if (!brief) continue;
      const relativeMarkdown = path.relative(rootDir, mdPath);
      designs.push({
        ...brief,
        gameId,
        path: path.relative(rootDir, jsonPath),
        jsonLocalPath: jsonPath,
        markdownPath: relativeMarkdown,
        markdownUrl: fileUrl(relativeMarkdown),
        ...(await ensureIdeaDesignFile(date, { ...brief, gameId: brief.gameId ?? gameId })),
        virtual: false
      });
    }
  }

  const existingGameIds = new Set(designs.map((design) => design.gameId));
  for (const design of ideaDesigns) {
    if (!existingGameIds.has(design.gameId)) {
      designs.push({
        ...design,
        path: path.relative(rootDir, path.join(designDirPath(date, design.gameId), "design-brief.json")),
        jsonLocalPath: path.join(designDirPath(date, design.gameId), "design-brief.json"),
        ...(await ensureIdeaDesignFile(date, design))
      });
    }
  }

  return designs.sort((a, b) => {
    if (a.virtual !== b.virtual) return a.virtual ? 1 : -1;
    return String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? ""));
  });
}

export function designMarkdown(brief) {
  const list = (items) => (Array.isArray(items) ? items : []).map((item) => `- ${item}`);
  return [
    `# ${brief.title} Design Brief`,
    "",
    `- Idea: \`${brief.ideaId}\``,
    `- Game: \`${brief.gameId}\``,
    `- Status: \`${brief.status}\``,
    `- Duration: ${brief.durationSec} seconds`,
    "",
    "## Core Rule",
    "",
    brief.coreRule ?? "",
    "",
    "## End Condition",
    "",
    brief.endCondition ?? "",
    "",
    "## Viewer Hook",
    "",
    brief.viewerHook ?? "",
    "",
    "## Satisfying Point",
    "",
    brief.satisfyingPoint ?? "",
    "",
    "## Random Parameters",
    "",
    ...list(brief.randomParameters),
    "",
    "## Fixed Parameters",
    "",
    ...list(brief.fixedParameters),
    "",
    "## Visual Feedback",
    "",
    ...list(brief.visualFeedback),
    "",
    "## Camera Plan",
    "",
    brief.cameraPlan ?? "",
    "",
    "## Component Plan",
    "",
    "Reusable components:",
    "",
    ...list(brief.componentPlan?.reusableComponents ?? []).map((line) => line.replace(/^- (.+)$/, "- `$1`")),
    "",
    "Game-local logic:",
    "",
    ...list(brief.componentPlan?.gameLocalLogic ?? []),
    "",
    "## Acceptance Criteria",
    "",
    ...list(brief.acceptanceCriteria),
    ""
  ].join("\n");
}

export function normalizeLines(value) {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  return String(value ?? "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function writeDesign(date, gameId, patch, options = {}) {
  const designDir = designDirPath(date, gameId);
  const jsonPath = path.join(designDir, "design-brief.json");
  const mdPath = path.join(designDir, "design-brief.md");
  const current = await readJson(jsonPath, null);
  if (!current) return null;
  const now = nowIso();
  const reviewEvent = patch.reviewEvent;
  const next = {
    ...current,
    ...patch,
    gameId,
    updatedAt: now,
    componentPlan: {
      ...(current.componentPlan ?? {}),
      ...(patch.componentPlan ?? {})
    },
    reviewHistory: [
      ...(current.reviewHistory ?? []),
      ...(reviewEvent ? [{ ...reviewEvent, createdAt: now }] : [])
    ]
  };
  delete next.reviewEvent;
  await writeJson(jsonPath, next);
  await writeFile(mdPath, `${designMarkdown(next)}\n`, "utf8");
  if (!options.preserveIdeaDesignText) {
    await writeFile(ideaDesignPath(date, gameId), `${ideaDesignMarkdown(next)}\n`, "utf8");
  }
  return {
    ...next,
    path: path.relative(rootDir, jsonPath),
    markdownPath: path.relative(rootDir, mdPath),
    ...(await ensureIdeaDesignFile(date, next))
  };
}

async function findIdeaDesign(date, gameId) {
  const ideasPath = path.join(outputsDir, date, "ideas", "ideas.json");
  const overridesPath = path.join(outputsDir, date, "ideas", "idea-overrides.json");
  const ideasPayload = await readJson(ideasPath, null);
  const overrides = await readJson(overridesPath, { edits: {}, deletedIdeaIds: [] });
  const deleted = new Set(overrides.deletedIdeaIds ?? []);
  const ideas = applyIdeaOverrides(ideasPayload?.ideas ?? [], overrides).filter((idea) => !deleted.has(idea.id));
  const idea = ideas.find((item) => gameIdFromIdeaId(item.id) === gameId || item.id === gameId);
  return idea ? designFromIdea(idea) : null;
}

async function designFromIdeaDesignFile(date, gameId) {
  if (!(await exists(ideaDesignPath(date, gameId)))) return null;
  const patch = await patchFromIdeaDesignFile(date, gameId);
  return {
    ideaId: `${gameId}-${date.replaceAll("-", "")}`,
    gameId,
    title: patch?.title ?? gameId,
    status: patch?.status ?? "design_pending_review",
    durationSec: patch?.durationSec ?? 60,
    coreRule: patch?.coreRule ?? "",
    endCondition: patch?.endCondition ?? "",
    viewerHook: patch?.viewerHook ?? "",
    satisfyingPoint: patch?.satisfyingPoint ?? "",
    cameraPlan: patch?.cameraPlan ?? "",
    randomParameters: patch?.randomParameters ?? [],
    fixedParameters: patch?.fixedParameters ?? [
      "720x1280 竖屏 Canvas",
      "同 seed 下过程可复现",
      "输出标准事件流供录屏 Agent 判断结束"
    ],
    visualFeedback: patch?.visualFeedback ?? [],
    componentPlan: patch?.componentPlan ?? {
      reusableComponents: [],
      gameLocalLogic: []
    },
    acceptanceCriteria: patch?.acceptanceCriteria ?? [
      "页面能在浏览器中直接运行并显示 720x1280 Canvas",
      "游戏代码只通过 code/component/index.js 依赖基础组件",
      "达到结束条件后进入结算状态并输出 game:end 事件"
    ],
    source: "idea_design_markdown",
    virtual: false
  };
}

export async function materializeDesign(date, gameId) {
  const designDir = designDirPath(date, gameId);
  const jsonPath = path.join(designDir, "design-brief.json");
  const current = await readJson(jsonPath, null);
  if (current) return current;

  const design = await findIdeaDesign(date, gameId) ?? await designFromIdeaDesignFile(date, gameId);
  if (!design) return null;
  await mkdir(designDir, { recursive: true });
  const now = nowIso();
  const next = {
    ...design,
    source: "game_design",
    virtual: false,
    createdAt: now,
    updatedAt: now,
    userReview: {
      required: true,
      note: "由 Game Design 工作台从当天候选自动生成，请审批后进入 Coding Agent。"
    }
  };
  await writeJson(jsonPath, next);
  await writeFile(path.join(designDir, "design-brief.md"), `${designMarkdown(next)}\n`, "utf8");
  if (!(await exists(ideaDesignPath(date, gameId)))) {
    await writeFile(ideaDesignPath(date, gameId), `${ideaDesignMarkdown(next)}\n`, "utf8");
  }
  return next;
}

function specMarkdownFromDesign(design) {
  const list = (items) => (Array.isArray(items) ? items : []).map((item) => `- ${item}`);
  return [
    `# ${design.title ?? design.gameId} Spec`,
    "",
    `- Game: \`${design.gameId}\``,
    `- Source design: \`outputs/${design.date ?? "<date>"}/designs/${design.gameId}/design-brief.md\``,
    `- Duration: ${design.durationSec ?? 60} seconds`,
    "",
    "## Core Rule",
    "",
    design.coreRule ?? "",
    "",
    "## End Condition",
    "",
    design.endCondition ?? "",
    "",
    "## Viewer Hook",
    "",
    design.viewerHook ?? "",
    "",
    "## Satisfying Point",
    "",
    design.satisfyingPoint ?? "",
    "",
    "## Random Parameters",
    "",
    ...list(design.randomParameters),
    "",
    "## Visual Feedback",
    "",
    ...list(design.visualFeedback),
    "",
    "## Component Plan",
    "",
    "Reusable components:",
    "",
    ...list(design.componentPlan?.reusableComponents ?? []).map((line) => line.replace(/^- (.+)$/, "- `$1`")),
    "",
    "Game-local logic:",
    "",
    ...list(design.componentPlan?.gameLocalLogic ?? []),
    "",
    "## Recording Protocol",
    "",
    "- Set `window.__GAME_READY__ = true` after canvas and state initialization.",
    "- Set `window.__GAME_COMPLETE__ = true` when recording should stop.",
    "- Keep `window.__GAME_TELEMETRY__` updated with status, elapsed time, score, events, winner, end reason, and summary.",
    "- Expose `window.getGameSnapshot = () => window.__GAME_TELEMETRY__`.",
    "",
    "## Acceptance Criteria",
    "",
    ...list(design.acceptanceCriteria),
    ""
  ].join("\n");
}

async function specMarkdownFromIdeaDesignFile(date, design) {
  const filePath = ideaDesignPath(date, design.gameId);
  const sourcePath = path.relative(rootDir, filePath);
  if (!(await exists(filePath))) return specMarkdownFromDesign(design);
  const text = await readFile(filePath, "utf8");
  return [
    `# ${design.title ?? design.gameId} Spec`,
    "",
    `- Game: \`${design.gameId}\``,
    `- Source design: \`${sourcePath}\``,
    `- Duration: ${design.durationSec ?? 60} seconds`,
    "",
    "## Design Markdown",
    "",
    text.trimEnd(),
    "",
    "## Recording Protocol",
    "",
    "- Set `window.__GAME_READY__ = true` after canvas and state initialization.",
    "- Set `window.__GAME_COMPLETE__ = true` when recording should stop.",
    "- Keep `window.__GAME_TELEMETRY__` updated with status, elapsed time, score, events, winner, end reason, and summary.",
    "- Expose `window.getGameSnapshot = () => window.__GAME_TELEMETRY__`.",
    ""
  ].join("\n");
}

async function writeFileIfMissing(filePath, content) {
  if (await exists(filePath)) return false;
  await writeFile(filePath, content, "utf8");
  return true;
}

export async function ensureGameWorkspace(date, design) {
  const gameDir = path.join(rootDir, "code", "game", design.gameId);
  await mkdir(gameDir, { recursive: true });

  const specPath = path.join(gameDir, "spec.md");
  const createdFiles = [];
  const specCreated = await writeFileIfMissing(specPath, await specMarkdownFromIdeaDesignFile(date, { ...design, date }));
  if (specCreated) createdFiles.push(path.relative(rootDir, specPath));

  return {
    path: path.relative(rootDir, gameDir),
    createdFiles
  };
}

function openDirectory(directoryPath) {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  const child = spawn(opener, [directoryPath], {
    cwd: rootDir,
    detached: true,
    stdio: "ignore"
  });
  child.on("error", (error) => console.error(`Failed to open design folder: ${error.message}`));
  child.unref();
}

function splitDesignBlocks(text) {
  const blocks = [];
  let current = null;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const start = line.match(/^---\s*design:\s*([a-zA-Z0-9._-]+)\s*$/);
    if (start) {
      if (current) blocks.push(current);
      current = { gameId: start[1], lines: [], rawLines: [line] };
      continue;
    }
    if (/^---\s*end\s*$/.test(line)) {
      if (current) {
        current.rawLines.push(line);
        blocks.push(current);
        current = null;
      }
      continue;
    }
    if (current) {
      current.lines.push(line);
      current.rawLines.push(line);
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

function parseScalarLine(lines, label, fallback = "") {
  const prefix = `${label}:`;
  const line = lines.find((item) => item.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : fallback;
}

function parseBodySections(lines) {
  const sections = {};
  let current = null;
  for (const line of lines) {
    const match = line.match(/^([A-Za-z][A-Za-z ]+):\s*$/);
    if (match) {
      current = match[1];
      sections[current] = [];
      continue;
    }
    if (current) sections[current].push(line);
  }
  return sections;
}

function sectionText(sections, label) {
  return (sections[label] ?? []).join("\n").trim();
}

function sectionList(sections, label) {
  return (sections[label] ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^-\s*/, "").trim())
    .filter(Boolean);
}

function parseBulkDesignText(text) {
  const blocks = splitDesignBlocks(text);
  if (blocks.length === 0) {
    throw new Error("No design blocks found. Each design must start with '--- design: <game-id>'.");
  }

  const seen = new Set();
  return blocks.map((block) => {
    if (seen.has(block.gameId)) throw new Error(`Duplicate design block: ${block.gameId}`);
    seen.add(block.gameId);

    const sections = parseBodySections(block.lines);
    const durationSec = Number(parseScalarLine(block.lines, "Duration", "60"));
    if (!Number.isFinite(durationSec)) throw new Error(`Invalid Duration for ${block.gameId}`);

    return {
      gameId: block.gameId,
      text: block.rawLines.join("\n").trimEnd(),
      patch: {
        title: parseScalarLine(block.lines, "Title", block.gameId),
        status: parseScalarLine(block.lines, "Status", "design_pending_review"),
        durationSec: Math.max(15, Math.min(180, durationSec)),
        coreRule: sectionText(sections, "Core Rule"),
        endCondition: sectionText(sections, "End Condition"),
        viewerHook: sectionText(sections, "Viewer Hook"),
        satisfyingPoint: sectionText(sections, "Satisfying Point"),
        cameraPlan: sectionText(sections, "Camera Plan"),
        randomParameters: sectionList(sections, "Random Parameters"),
        fixedParameters: sectionList(sections, "Fixed Parameters"),
        visualFeedback: sectionList(sections, "Visual Feedback"),
        acceptanceCriteria: sectionList(sections, "Acceptance Criteria"),
        componentPlan: {
          reusableComponents: sectionList(sections, "Reusable Components"),
          gameLocalLogic: sectionList(sections, "Game Local Logic")
        },
        reviewEvent: {
          action: "bulk_update",
          note: "Updated from Game Design bulk editor."
        }
      }
    };
  });
}

async function patchFromIdeaDesignFile(date, gameId) {
  const filePath = ideaDesignPath(date, gameId);
  if (!(await exists(filePath))) return null;
  const text = await readFile(filePath, "utf8");
  try {
    const updates = parseBulkDesignText(text);
    return updates.find((update) => update.gameId === gameId)?.patch ?? null;
  } catch {
    return null;
  }
}

export async function handleDesignApi(req, res, pathname) {
  const bulkMatch = pathname.match(/^\/api\/designs\/([^/]+)\/bulk-update$/);
  if (bulkMatch) {
    const [, date] = bulkMatch;
    if (!safeSegment(date)) {
      sendError(res, 400, "Invalid design route");
      return true;
    }
    if (req.method !== "POST") {
      sendError(res, 405, "Method not allowed");
      return true;
    }
    const body = await readBody(req);
    let updates;
    try {
      updates = parseBulkDesignText(body.text);
    } catch (error) {
      sendError(res, 400, error.message ?? "Invalid design text");
      return true;
    }

    const missing = [];
    for (const update of updates) {
      const current = await materializeDesign(date, update.gameId);
      if (!current) missing.push(update.gameId);
    }
    if (missing.length > 0) {
      sendError(res, 404, `Design brief not found: ${missing.join(", ")}`);
      return true;
    }

    const designs = [];
    for (const update of updates) {
      await writeDesign(date, update.gameId, update.patch);
      await writeFile(ideaDesignPath(date, update.gameId), `${update.text}\n`, "utf8");
      const current = await readJson(path.join(designDirPath(date, update.gameId), "design-brief.json"), null);
      designs.push({
        ...current,
        ...(await ensureIdeaDesignFile(date, { ...current, gameId: update.gameId }))
      });
    }
    sendJson(res, 200, { ok: true, designs });
    return true;
  }

  const designMatch = pathname.match(/^\/api\/designs\/([^/]+)\/([^/]+)\/(approve|update|request-changes|request_changes|open-folder)$/);
  if (!designMatch) return false;

  const [, date, gameId, actionRaw] = designMatch;
  const action = actionRaw === "request_changes" ? "request-changes" : actionRaw;
  if (!safeSegment(date) || !safeSegment(gameId)) {
    sendError(res, 400, "Invalid design route");
    return true;
  }
  if (req.method !== "POST") {
    sendError(res, 405, "Method not allowed");
    return true;
  }

  if (action === "open-folder") {
    const mdPath = path.join(outputsDir, date, "designs", gameId, "design-brief.md");
    const relative = path.relative(rootDir, mdPath);
    if (relative.startsWith("..") || path.isAbsolute(relative) || path.extname(mdPath) !== ".md") {
      sendError(res, 400, "Invalid design markdown path");
      return true;
    }
    if (!(await exists(mdPath))) {
      sendError(res, 404, "Design markdown file not found");
      return true;
    }
    openDirectory(path.dirname(mdPath));
    sendJson(res, 200, { ok: true, path: path.relative(rootDir, path.dirname(mdPath)) });
    return true;
  }

  const body = await readBody(req);
  const current = await materializeDesign(date, gameId);
  if (!current) {
    sendError(res, 404, "Design brief not found");
    return true;
  }

  if (action === "update") {
    const patch = {};
    for (const field of ["title", "coreRule", "endCondition", "viewerHook", "satisfyingPoint", "cameraPlan"]) {
      if (field in body) patch[field] = String(body[field] ?? "").trim();
    }
    if ("durationSec" in body) {
      patch.durationSec = Math.max(15, Math.min(180, Number(body.durationSec ?? current.durationSec ?? 60)));
    }
    if ("randomParameters" in body) patch.randomParameters = normalizeLines(body.randomParameters);
    if ("fixedParameters" in body) patch.fixedParameters = normalizeLines(body.fixedParameters);
    if ("visualFeedback" in body) patch.visualFeedback = normalizeLines(body.visualFeedback);
    if ("acceptanceCriteria" in body) patch.acceptanceCriteria = normalizeLines(body.acceptanceCriteria);
    if ("reusableComponents" in body || "gameLocalLogic" in body) {
      patch.componentPlan = {
        reusableComponents: "reusableComponents" in body
          ? normalizeLines(body.reusableComponents)
          : current.componentPlan?.reusableComponents ?? [],
        gameLocalLogic: "gameLocalLogic" in body
          ? normalizeLines(body.gameLocalLogic)
          : current.componentPlan?.gameLocalLogic ?? []
      };
    }
    const design = await writeDesign(date, gameId, {
      ...patch,
      reviewEvent: {
        action: "update",
        note: body.note ?? ""
      }
    });
    sendJson(res, 200, { ok: true, design });
    return true;
  }

  if (action === "request-changes") {
    const ideaPatch = await patchFromIdeaDesignFile(date, gameId);
    const design = await writeDesign(date, gameId, {
      ...(ideaPatch ?? {}),
      status: "design_changes_requested",
      requestedChanges: String(body.note ?? "").trim(),
      reviewEvent: {
        action: "request_changes",
        note: body.note ?? ""
      }
    }, { preserveIdeaDesignText: true });
    const manifest = await readJson(path.join(outputsDir, date, "manifest.json"), null);
    await updateManifest(date, {
      demo: {
        ...(manifest?.demo ?? {}),
        templateId: gameId,
        status: "design_changes_requested",
        designBriefPath: design.path,
        designBriefMarkdownPath: design.markdownPath,
        designMarkdownPath: design.ideaDesignPath
      }
    });
    sendJson(res, 200, { ok: true, design });
    return true;
  }

  if (action === "approve") {
    const ideaPatch = await patchFromIdeaDesignFile(date, gameId);
    const design = await writeDesign(date, gameId, {
      ...(ideaPatch ?? {}),
      status: "design_ready",
      approvedAt: nowIso(),
      approvalNotes: String(body.note ?? "").trim(),
      reviewEvent: {
        action: "approve",
        note: body.note ?? ""
      }
    }, { preserveIdeaDesignText: true });
    const gameWorkspace = await ensureGameWorkspace(date, design);
    const manifest = await readJson(path.join(outputsDir, date, "manifest.json"), null);
    await updateManifest(date, {
      demo: {
        ...(manifest?.demo ?? {}),
        templateId: gameId,
        status: "design_ready",
        gameWorkspacePath: gameWorkspace.path,
        designBriefPath: design.path,
        designBriefMarkdownPath: design.markdownPath,
        designMarkdownPath: design.ideaDesignPath
      }
    });

    const approvalPath = path.join(outputsDir, date, "approvals", "approval.json");
    const approval = await readJson(approvalPath, null);
    const nextApproval = {
      ...(approval ?? {}),
      ideaId: design.ideaId,
      approvedAt: approval?.approvedAt ?? nowIso(),
      status: "approved",
      notes: approval?.notes ?? "由 Game Design 工作台批准。",
      nextStep: "coding",
      designApprovedAt: design.approvedAt
    };
    await mkdir(path.dirname(approvalPath), { recursive: true });
    await writeJson(approvalPath, nextApproval);
    await updateManifest(date, { approval: nextApproval });

    const task = await appendTaskEvent(date, {
      name: "启动设计批准后的 Demo 流水线",
      status: "queued",
      source: "dashboard",
      taskType: "demo-workflow",
      attempt: 1,
      eta: "已入队，等待没有冲突的任务完成后启动 demo 推进流水线",
      nextStep: "demo:run-approved 会继续 coding/testing/video gate。",
      target: gameId,
      lockKeys: [`date:${date}`, `game:${gameId}`],
      detail: gameWorkspace.createdFiles.length > 0
        ? `已创建游戏工作区 ${gameWorkspace.path}，新增 ${gameWorkspace.createdFiles.join(", ")}。`
        : `游戏工作区 ${gameWorkspace.path} 已存在。`
    });
    await runDashboardTaskQueue(date);
    sendJson(res, 200, { ok: true, design, gameWorkspace, task });
    return true;
  }

  return false;
}
