import path from "node:path";
import { readJson } from "../lib/daily-utils.mjs";
import { readDailyRunConfig } from "../lib/category-preferences.mjs";
import { listFilesRecursive, listGames, listOutputDates, outputsDir, rootDir } from "./common.mjs";
import { applyIdeaOverrides, designFromIdea, readDesigns } from "./designs.mjs";
import { readDashboardSchedulerState } from "./scheduler.mjs";
import { buildTaskState } from "./tasks.mjs";
import { groupVideosByTemplate, readFeedback } from "./videos.mjs";

export async function readDateState(date) {
  const dateDir = path.join(outputsDir, date);
  const ideasPath = path.join(dateDir, "ideas", "ideas.json");
  const overridesPath = path.join(dateDir, "ideas", "idea-overrides.json");
  const approvalPath = path.join(dateDir, "approvals", "approval.json");
  const manifestPath = path.join(dateDir, "manifest.json");
  const recordingConfigPath = path.join(dateDir, "video-recording-config.json");
  const recordingPlanPath = path.join(dateDir, "video-recording-plan.json");
  const captureStatusPath = path.join(dateDir, "video-capture-status.json");

  const ideaReport = await readJson(ideasPath, null);
  const overrides = await readJson(overridesPath, { edits: {}, deletedIdeaIds: [] });
  const approval = await readJson(approvalPath, null);
  const manifest = await readJson(manifestPath, null);
  const videoRecordingConfig = await readJson(recordingConfigPath, null);
  const videoRecordingPlan = await readJson(recordingPlanPath, null);
  const videoCaptureStatus = await readJson(captureStatusPath, null);
  const effectiveOverrides = {
    ...overrides,
    approvedIdeaId: approval?.ideaId
  };
  const effectiveIdeas = ideaReport
    ? applyIdeaOverrides(ideaReport.ideas ?? [], effectiveOverrides)
    : [];
  const ideaDesigns = effectiveIdeas
    .filter((idea) => !idea.deleted)
    .map(designFromIdea);
  const feedback = await readFeedback(date);
  const designs = await readDesigns(date, ideaDesigns);
  const videos = await listFilesRecursive(path.join(dateDir, "videos"));
  const logs = await listFilesRecursive(path.join(dateDir, "logs"));
  const day = {
    date,
    ideas: ideaReport
      ? {
          ...ideaReport,
          ideas: effectiveIdeas,
          overrides: effectiveOverrides
        }
      : null,
    approval,
    manifest,
    videoRecordingConfig,
    videoRecordingPlan,
    videoCaptureStatus,
    videos: groupVideosByTemplate(videos, manifest, feedback),
    logs,
    feedback,
    designs
  };
  day.tasks = await buildTaskState(date, day);
  return day;
}

export async function readState() {
  const dates = await listOutputDates();
  const dateStates = await Promise.all(dates.map(readDateState));
  const games = await listGames();
  const allIdeas = dateStates.flatMap((day) =>
    (day.ideas?.ideas ?? []).map((idea) => ({
      ...idea,
      date: day.date,
      approved: day.approval?.ideaId === idea.id
    }))
  );

  return {
    dates,
    games,
    settings: {
      dailyRun: await readDailyRunConfig(rootDir)
    },
    scheduler: await readDashboardSchedulerState(),
    days: dateStates,
    allIdeas
  };
}
