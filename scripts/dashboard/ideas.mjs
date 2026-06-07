import path from "node:path";
import { ensureDailyDirs, readJson, updateManifest, writeJson } from "../lib/daily-utils.mjs";
import { outputsDir, readBody, safeSegment, sendError, sendJson } from "./common.mjs";
import { appendTaskEvent } from "./tasks.mjs";

async function getIdeaOr404(date, ideaId, readDateState) {
  const day = await readDateState(date);
  const idea = day.ideas?.ideas?.find((item) => item.id === ideaId);
  return { day, idea };
}

async function updateOverrides(date, updater) {
  await ensureDailyDirs(date);
  const overridesPath = path.join(outputsDir, date, "ideas", "idea-overrides.json");
  const current = await readJson(overridesPath, { edits: {}, deletedIdeaIds: [] });
  const next = updater({
    edits: current.edits ?? {},
    deletedIdeaIds: current.deletedIdeaIds ?? []
  });
  await writeJson(overridesPath, next);
  return next;
}

export async function handleIdeasApi(req, res, pathname, readDateState) {
  const match = pathname.match(/^\/api\/ideas\/([^/]+)\/([^/]+)\/(approve|update|delete|restore)$/);
  if (!match) return false;
  if (req.method !== "POST") {
    sendError(res, 405, "Method not allowed");
    return true;
  }

  const [, date, ideaId, action] = match;
  if (!safeSegment(date) || !safeSegment(ideaId)) {
    sendError(res, 400, "Invalid date or idea id");
    return true;
  }

  const { idea } = await getIdeaOr404(date, ideaId, readDateState);
  if (!idea) {
    sendError(res, 404, "Idea not found");
    return true;
  }

  const body = await readBody(req);

  if (action === "approve") {
    await ensureDailyDirs(date);
    const approvalPath = path.join(outputsDir, date, "approvals", "approval.json");
    const approval = {
      ideaId,
      approvedAt: new Date().toISOString(),
      status: "approved",
      nextStep: "design_discussion",
      notes: body.notes ?? ""
    };
    await writeJson(approvalPath, approval);
    await updateManifest(date, { approval });
    await appendTaskEvent(date, {
      name: "启动已批准玩法 Demo 推进",
      status: "queued",
      source: "dashboard",
      eta: "等待每小时 15 分的定时任务，或手动运行 npm run demo:run-approved",
      nextStep: "先进入 Game Design 工作台审批，然后进入实现、测试和预览。",
      target: ideaId
    });
    sendJson(res, 200, { ok: true, approval });
    return true;
  }

  if (action === "update") {
    const allowedFields = [
      "title",
      "coreRule",
      "endCondition",
      "visualHook",
      "satisfyingPoint",
      "risk",
      "estimatedDifficulty",
      "estimatedTokenCost",
      "productionFit"
    ];
    const changes = {};
    for (const field of allowedFields) {
      if (field in body) changes[field] = body[field];
    }
    const overrides = await updateOverrides(date, (current) => ({
      ...current,
      edits: {
        ...current.edits,
        [ideaId]: {
          ...(current.edits[ideaId] ?? {}),
          ...changes,
          updatedAt: new Date().toISOString()
        }
      }
    }));
    sendJson(res, 200, { ok: true, overrides });
    return true;
  }

  if (action === "delete") {
    const overrides = await updateOverrides(date, (current) => ({
      ...current,
      deletedIdeaIds: [...new Set([...current.deletedIdeaIds, ideaId])]
    }));
    sendJson(res, 200, { ok: true, overrides });
    return true;
  }

  if (action === "restore") {
    const overrides = await updateOverrides(date, (current) => ({
      ...current,
      deletedIdeaIds: current.deletedIdeaIds.filter((id) => id !== ideaId)
    }));
    sendJson(res, 200, { ok: true, overrides });
    return true;
  }

  return false;
}
