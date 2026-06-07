import { api, escapeHtml, pill, summaryCard } from "./ui.js";

export function videosShell() {
  return `
    <section id="videosTab" class="tab-panel">
      <div class="section-head">
        <div>
          <h3>Videos</h3>
          <p>Configure daily game recording modules and browse grouped video outputs.</p>
        </div>
      </div>
      <div id="videoSummary" class="summary-grid"></div>
      <div id="videoCaptureStatus"></div>
      <section id="videoConfigSection" class="panel-block collapsible-card collapsed">
        <div class="section-head compact collapsible-head">
          <div>
            <h3>Recording Config</h3>
            <p>If no config is saved, Video Agent records the latest 3 games by default.</p>
          </div>
          <div class="card-actions no-margin">
            <button class="icon-button collapse-button" data-collapse-type="video" data-collapse-id="recording-config" aria-expanded="false">+</button>
          </div>
        </div>
        <div class="collapsible-body">
          <div class="config-grid video-config-grid">
            <label>
              <span>Count per game</span>
              <input id="videoCountPerGame" type="number" min="1" max="20" value="3">
            </label>
            <label>
              <span>Duration seconds</span>
              <input id="videoDurationSec" type="number" min="5" max="180" value="60">
            </label>
            <button id="saveVideoConfigButton" class="primary-button">Save Config</button>
          </div>
          <div id="gameConfigList" class="game-config-list"></div>
        </div>
      </section>
      <div id="videosList" class="video-groups"></div>
    </section>`;
}

export function renderVideoSummary({ els, state, currentDay }) {
  const day = currentDay();
  const production = day?.manifest?.production;
  const feedback = day?.feedback ?? [];
  const feedbackItems = feedback.flatMap(feedbackHistory);
  els.videoSummary.innerHTML = [
    summaryCard("Date", state.selectedDate || "none"),
    summaryCard("Requested", production?.requestedCount ?? 0),
    summaryCard("Planned", production?.plannedCount ?? 0),
    summaryCard("Config", day?.videoRecordingConfig ? "custom" : "latest 3 games"),
    summaryCard("Feedback", feedbackItems.length),
    summaryCard("Fix requests", feedbackItems.filter((item) => item.status === "fix_requested").length)
  ].join("");
}

export function renderVideos(context) {
  const { els, currentDay, isCollapsed, state } = context;
  const day = currentDay();
  renderVideoSummary(context);
  renderVideoCaptureStatus(context);
  renderVideoConfig(context);
  const groups = day?.videos ?? [];
  if (groups.length === 0 || groups.every((group) => group.videos.length === 0)) {
    els.videosList.innerHTML = `<div class="empty">No videos found for this date yet.</div>`;
    return;
  }

  els.videosList.innerHTML = sortVideoGroups(groups)
    .map((group) => {
      const collapsed = isCollapsed("video", group.templateId);
      const videos = sortVideos(group.videos);
      return `
        <section class="video-group collapsible-card ${collapsed ? "collapsed" : ""}">
          <div class="video-group-head collapsible-head">
            <div>
              <h3>${escapeHtml(group.templateId)}</h3>
              <div class="idea-meta">${pill(`${group.videos.length} videos`)}</div>
            </div>
            <button class="icon-button collapse-button" data-collapse-type="video" data-collapse-id="${escapeHtml(group.templateId)}" aria-expanded="${String(!collapsed)}">${collapsed ? "+" : "-"}</button>
          </div>
          <div class="video-list collapsible-body">
            ${videos.map((video) => videoCard(video, state.selectedDate, isCollapsed)).join("")}
          </div>
        </section>`;
    })
    .join("");
}

function formatStatusTime(value) {
  const time = Date.parse(value ?? "");
  if (!Number.isFinite(time)) return "none";
  return new Date(time).toLocaleTimeString();
}

function elapsedSeconds(value) {
  const time = Date.parse(value ?? "");
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.round((Date.now() - time) / 1000));
}

function renderVideoCaptureStatus({ els, currentDay }) {
  const status = currentDay()?.videoCaptureStatus;
  if (!status) {
    els.videoCaptureStatus.innerHTML = "";
    return;
  }

  const running = status.status === "running";
  const elapsed = elapsedSeconds(status.taskStartedAt ?? status.runStartedAt);
  const stage = status.stage ?? status.status ?? "unknown";
  const task = status.taskId ? `${status.templateId ?? "unknown"} / ${status.taskId}` : "none";
  els.videoCaptureStatus.innerHTML = `
    <section class="capture-status ${running ? "running" : ""}">
      <div>
        <strong>${escapeHtml(running ? "Recording now" : "Capture status")}</strong>
        <div class="idea-meta">
          ${pill(stage, running ? "warn" : status.status === "completed" ? "good" : status.status === "failed" ? "bad" : "")}
          ${status.pid ? pill(`pid ${status.pid}`) : ""}
          ${elapsed !== null ? pill(`${elapsed}s`) : ""}
        </div>
      </div>
      <div class="capture-status-grid">
        <span>Task</span><strong>${escapeHtml(task)}</strong>
        <span>Started</span><strong>${escapeHtml(formatStatusTime(status.taskStartedAt ?? status.runStartedAt))}</strong>
        <span>Updated</span><strong>${escapeHtml(formatStatusTime(status.updatedAt))}</strong>
        <span>Progress</span><strong>${escapeHtml(`${status.completedTasks ?? 0} done / ${status.failedTasks ?? 0} failed / ${status.queuedTasks ?? 0} queued`)}</strong>
      </div>
      ${status.error ? `<p class="muted">${escapeHtml(status.error)}</p>` : ""}
    </section>`;
}

function dateValue(value) {
  const time = Date.parse(value ?? "");
  return Number.isFinite(time) ? time : 0;
}

function idSortValue(id) {
  const text = String(id ?? "");
  const timestamp = Number(text.match(/(\d{13,})/)?.[1] ?? 0);
  if (Number.isFinite(timestamp) && timestamp > 0) return timestamp;
  const sequence = Number(text.match(/-(\d+)$/)?.[1] ?? 0);
  return Number.isFinite(sequence) ? sequence : 0;
}

function videoSortValue(video) {
  return Math.max(
    dateValue(video.updatedAt),
    dateValue(video.createdAt),
    dateValue(video.generatedAt),
    dateValue(video.recordedAt),
    dateValue(video.capturedAt),
    dateValue(video.batchCapturedAt),
    dateValue(video.finishedAt),
    idSortValue(video.id)
  );
}

function sortVideos(videos = []) {
  return [...videos].sort((a, b) => {
    const byTime = videoSortValue(b) - videoSortValue(a);
    if (byTime !== 0) return byTime;
    return String(b.id ?? b.videoPath ?? "").localeCompare(String(a.id ?? a.videoPath ?? ""));
  });
}

function sortVideoGroups(groups = []) {
  return [...groups].sort((a, b) => {
    const aTime = Math.max(...(a.videos ?? []).map(videoSortValue), 0);
    const bTime = Math.max(...(b.videos ?? []).map(videoSortValue), 0);
    if (bTime !== aTime) return bTime - aTime;
    return String(a.templateId ?? "").localeCompare(String(b.templateId ?? ""));
  });
}

function feedbackHistory(feedback) {
  if (!feedback) return [];
  if (Array.isArray(feedback.history)) return feedback.history;
  if (!feedback.text) return [];
  return [
    {
      id: feedback.id ?? "legacy-feedback",
      text: feedback.text,
      priority: feedback.priority ?? "medium",
      status: feedback.status ?? "submitted",
      createdAt: feedback.createdAt,
      updatedAt: feedback.updatedAt,
      fixBriefPath: feedback.fixBriefPath
    }
  ];
}

function sortedFeedbackHistory(feedback) {
  return feedbackHistory(feedback).sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
}

function feedbackStatusPill(feedback) {
  return pill(feedback.status ?? "submitted", feedback.status === "fix_requested" ? "warn" : "good");
}

function feedbackHistoryItem(item, selectedDate, gameId, videoId) {
  const fixBriefUrl = item.fixBriefPath ? `/files/${encodeURIComponent(item.fixBriefPath)}` : "";
  return `
    <article class="feedback-history-item">
      <div class="feedback-history-top">
        <div class="idea-meta">
          ${feedbackStatusPill(item)}
          ${pill(item.priority ?? "medium")}
          ${item.updatedAt ? pill(item.updatedAt) : ""}
        </div>
        <button class="secondary-button" data-video-action="start-fix" data-date="${escapeHtml(selectedDate)}" data-game="${escapeHtml(gameId)}" data-video="${escapeHtml(videoId)}" data-feedback-id="${escapeHtml(item.id ?? "")}">Start fix</button>
      </div>
      <p>${escapeHtml(item.text ?? "")}</p>
      ${fixBriefUrl ? `<a class="description-link" href="${escapeHtml(fixBriefUrl)}" target="_blank" rel="noreferrer">Open fix brief</a>` : ""}
    </article>`;
}

function videoCard(video, selectedDate, isCollapsed) {
  const gameId = video.templateId ?? video.gameId ?? "unknown";
  const label = video.videoPath ?? video.path ?? video.id ?? video.name ?? "video";
  const url = video.url ?? (video.videoPath ? `/files/${encodeURIComponent(video.videoPath)}` : "");
  const previewUrl = video.previewPath ? `/files/${encodeURIComponent(video.previewPath)}` : "";
  const descriptionUrl = video.descriptionPath ? `/files/${encodeURIComponent(video.descriptionPath)}` : "";
  const review = video.review;
  const feedback = video.feedback;
  const history = sortedFeedbackHistory(feedback);
  const videoId = video.id ?? "";
  const newFeedbackCollapsed = isCollapsed("video", `new-feedback:${gameId}:${videoId}`);
  const historyCollapsed = isCollapsed("video", `feedback-history:${gameId}:${videoId}`);
  return `
    <article class="video-review-card" data-game-id="${escapeHtml(gameId)}" data-video-id="${escapeHtml(video.id ?? "")}">
      ${previewUrl ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(previewUrl)}" alt="${escapeHtml(video.id ?? "preview")} preview"></a>` : ""}
      <div>
        <div class="video-review-head">
          <a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>
          <div class="card-actions no-margin">
            <span class="pill ${video.status === "success" ? "good" : ""}">${escapeHtml(video.status ?? "file")}</span>
            <button class="danger-button compact-button" data-video-action="delete-video" data-date="${escapeHtml(selectedDate)}" data-game="${escapeHtml(gameId)}" data-video="${escapeHtml(videoId)}">Delete</button>
          </div>
        </div>
        ${video.telemetrySnapshot?.summary ? `<p><strong>Summary:</strong> ${escapeHtml(video.telemetrySnapshot.summary)}</p>` : ""}
        ${review ? `
          <div class="review-block">
            <p><strong>Opening:</strong> ${escapeHtml(review.opening)}</p>
            <p><strong>Momentum:</strong> ${escapeHtml(review.momentum)}</p>
            <p><strong>Ending:</strong> ${escapeHtml(review.ending)}</p>
            <p><strong>Screening note:</strong> ${escapeHtml(review.screeningNote)}</p>
          </div>
        ` : `<p class="muted">No review generated yet.</p>`}
        ${descriptionUrl ? `<a class="description-link" href="${escapeHtml(descriptionUrl)}" target="_blank" rel="noreferrer">Open description</a>` : ""}
        <section class="feedback-panel">
          <div class="feedback-head">
            <strong>Game feedback</strong>
            <div class="card-actions no-margin">
              ${pill(`${history.length} feedback`)}
              <button class="icon-button collapse-button" data-collapse-type="video" data-collapse-id="new-feedback:${escapeHtml(gameId)}:${escapeHtml(videoId)}" aria-expanded="${String(!newFeedbackCollapsed)}">${newFeedbackCollapsed ? "+" : "-"}</button>
            </div>
          </div>
          <div class="feedback-new-form collapsible-card ${newFeedbackCollapsed ? "collapsed" : ""}" data-feedback-new-form>
            <div class="collapsible-body">
              <textarea data-feedback-input rows="3" placeholder="写下你看完这条视频后的修改建议，比如节奏、规则、视觉、结束条件..."></textarea>
              <div class="feedback-controls">
                <label>
                  <span>Priority</span>
                  <select data-feedback-priority>
                    <option value="low">Low</option>
                    <option value="medium" selected>Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
                <div class="card-actions">
                  <button class="secondary-button" data-video-action="save-feedback" data-date="${escapeHtml(selectedDate)}" data-game="${escapeHtml(gameId)}" data-video="${escapeHtml(videoId)}">Add feedback</button>
                  <button class="primary-button" data-video-action="start-fix" data-date="${escapeHtml(selectedDate)}" data-game="${escapeHtml(gameId)}" data-video="${escapeHtml(videoId)}">Start fix</button>
                </div>
              </div>
            </div>
          </div>
          <div class="feedback-history collapsible-card ${historyCollapsed ? "collapsed" : ""}">
            <div class="feedback-history-head collapsible-head">
              <strong>History</strong>
              <button class="icon-button collapse-button" data-collapse-type="video" data-collapse-id="feedback-history:${escapeHtml(gameId)}:${escapeHtml(videoId)}" aria-expanded="${String(!historyCollapsed)}">${historyCollapsed ? "+" : "-"}</button>
            </div>
            <div class="collapsible-body">
              ${history.length > 0 ? history.map((item) => feedbackHistoryItem(item, selectedDate, gameId, videoId)).join("") : `<div class="empty">No feedback yet.</div>`}
            </div>
          </div>
        </section>
      </div>
    </article>`;
}

export function renderVideoConfig({ els, state, currentDay, isCollapsed }) {
  const day = currentDay();
  const collapsed = isCollapsed("video", "recording-config");
  const config = day?.videoRecordingConfig ?? {
    countPerGame: 3,
    durationSec: 60,
    games: (state.data?.games ?? []).slice(0, 3).map((game) => game.gameId)
  };
  const collapseButton = els.videoConfigSection.querySelector("[data-collapse-type='video']");
  els.videoConfigSection.classList.toggle("collapsed", collapsed);
  if (collapseButton) {
    collapseButton.textContent = collapsed ? "+" : "-";
    collapseButton.setAttribute("aria-expanded", String(!collapsed));
  }
  els.videoCountPerGame.value = config.countPerGame ?? 3;
  els.videoDurationSec.value = config.durationSec ?? 60;

  const games = state.data?.games ?? [];
  if (games.length === 0) {
    els.gameConfigList.innerHTML = `<div class="empty">No game modules found in code/game yet.</div>`;
    return;
  }

  const selected = new Set(config.games ?? []);
  els.gameConfigList.innerHTML = games
    .map(
      (game) => `
        <label class="game-option">
          <input type="checkbox" value="${escapeHtml(game.gameId)}" ${selected.has(game.gameId) ? "checked" : ""}>
          <span>
            <strong>${escapeHtml(game.gameId)}</strong>
            <small>${escapeHtml(game.path)}</small>
          </span>
          <a href="${escapeHtml(game.url)}" target="_blank" rel="noreferrer">Open</a>
        </label>`
    )
    .join("");
}

export async function handleVideoFeedbackAction({ setStatus, loadState }, button) {
  const card = button.closest(".video-review-card");
  const form = button.closest("[data-feedback-new-form]");
  const text = form?.querySelector("[data-feedback-input]")?.value.trim() ?? "";
  const priority = form?.querySelector("[data-feedback-priority]")?.value ?? "medium";
  const date = button.dataset.date;
  const gameId = button.dataset.game;
  const videoId = button.dataset.video;
  const action = button.dataset.videoAction;
  const feedbackId = button.dataset.feedbackId;

  if (!feedbackId && !text) {
    window.alert("请先填写反馈内容。");
    return;
  }

  const suffix = action === "start-fix" || action === "start_fix" ? "/start-fix" : "";
  const route = [date, gameId, videoId].map(encodeURIComponent).join("/");
  setStatus(action === "start-fix" ? "Requesting fix" : "Saving feedback");
  await api(`/api/video-feedback/${route}${suffix}`, {
    method: "POST",
    body: JSON.stringify(feedbackId ? { feedbackId } : { text, priority })
  });
  await loadState();
}

export async function handleVideoDeleteAction({ setStatus, loadState }, button) {
  const date = button.dataset.date;
  const gameId = button.dataset.game;
  const videoId = button.dataset.video;
  if (!date || !gameId || !videoId) return;

  const confirmed = window.confirm(`Delete video ${videoId} and its video files?`);
  if (!confirmed) return;

  const route = [date, gameId, videoId].map(encodeURIComponent).join("/");
  setStatus("Deleting video");
  await api(`/api/videos/${route}`, { method: "DELETE" });
  await loadState();
}

export async function saveVideoConfig({ els, state, loadState }) {
  const games = [...els.gameConfigList.querySelectorAll("input[type='checkbox']:checked")].map((input) => input.value);
  await api(`/api/video-config/${state.selectedDate}`, {
    method: "POST",
    body: JSON.stringify({
      countPerGame: Number(els.videoCountPerGame.value),
      durationSec: Number(els.videoDurationSec.value),
      games
    })
  });
  await loadState();
}
