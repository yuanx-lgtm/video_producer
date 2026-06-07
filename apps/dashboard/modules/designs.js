import { api, escapeHtml, linesValue, pill, summaryCard } from "./ui.js";

export function designsShell() {
  return `
    <section id="designsTab" class="tab-panel">
      <div class="section-head">
        <div>
          <h3>Game Design</h3>
          <p>Review generated design briefs before Coding Agent starts implementation.</p>
        </div>
      </div>
      <div id="dailyRunConfig"></div>
      <div id="designSummary" class="summary-grid"></div>
      <div id="designList" class="cards"></div>
    </section>`;
}

function weightLabel(type) {
  return type === "relaxation" ? "解压类" : "对战类";
}

function weightDescription(type) {
  return type === "relaxation"
    ? "偏向材质、清屏、路径、切割、吞噬等爽感玩法。"
    : "偏向小球对战、属性克制、局内 buff 和轻量 roguelike。";
}

function normalizedWeight(value, fallback = 0.5) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}

function renderDailyRunConfig({ els, state }) {
  const weights = state.data?.settings?.dailyRun?.categoryWeights ?? {};
  const relaxation = normalizedWeight(weights.relaxation);
  const battle = normalizedWeight(weights.battle);
  const rows = [
    ["relaxation", relaxation],
    ["battle", battle]
  ];

  els.dailyRunConfig.innerHTML = `
    <article class="task-section daily-run-config">
      <div class="task-top">
        <div>
          <h3>每日玩法品类权重</h3>
          <div class="idea-meta">
            ${pill("daily:run")}
            ${pill("Idea Agent")}
          </div>
        </div>
        <div class="task-eta">
          <span>下次生效</span>
          <strong>保存后下一次 daily:run</strong>
        </div>
      </div>
      <div class="weight-config-grid">
        ${rows.map(([type, value]) => `
          <label class="weight-row">
            <span>${escapeHtml(weightLabel(type))}</span>
            <input type="range" min="0" max="1" step="0.05" value="${escapeHtml(value)}" data-category-weight="${escapeHtml(type)}" data-weight-input="range">
            <input type="number" min="0" max="1" step="0.05" value="${escapeHtml(value.toFixed(2))}" data-category-weight="${escapeHtml(type)}" data-weight-input="number">
            <small>${escapeHtml(weightDescription(type))}</small>
          </label>`
        ).join("")}
      </div>
      <p class="muted">权重会影响每天 idea/demo 的品类分布；两项都为 0 时会自动回到 50/50。</p>
      <div class="card-actions">
        <button class="secondary-button" data-daily-run-config-action="save">Save Config</button>
      </div>
    </article>`;
}

export function designDialogShell() {
  return `
    <dialog id="designDialog">
      <form id="designForm" method="dialog">
        <div class="dialog-head">
          <h3>Edit Design Brief</h3>
          <button class="icon-button" value="cancel" aria-label="Close">x</button>
        </div>
        <input id="designDate" name="date" type="hidden">
        <input id="designGameId" name="gameId" type="hidden">
        <label>
          <span>Title</span>
          <input id="designTitle" name="title">
        </label>
        <label>
          <span>Duration seconds</span>
          <input id="designDurationSec" name="durationSec" type="number" min="15" max="180">
        </label>
        <label>
          <span>Core rule</span>
          <textarea id="designCoreRule" name="coreRule" rows="3"></textarea>
        </label>
        <label>
          <span>End condition</span>
          <textarea id="designEndCondition" name="endCondition" rows="3"></textarea>
        </label>
        <label>
          <span>Viewer hook</span>
          <textarea id="designViewerHook" name="viewerHook" rows="2"></textarea>
        </label>
        <label>
          <span>Satisfying point</span>
          <textarea id="designSatisfyingPoint" name="satisfyingPoint" rows="2"></textarea>
        </label>
        <label>
          <span>Random parameters</span>
          <textarea id="designRandomParameters" name="randomParameters" rows="4"></textarea>
        </label>
        <label>
          <span>Visual feedback</span>
          <textarea id="designVisualFeedback" name="visualFeedback" rows="4"></textarea>
        </label>
        <label>
          <span>Reusable components</span>
          <textarea id="designReusableComponents" name="reusableComponents" rows="3"></textarea>
        </label>
        <label>
          <span>Acceptance criteria</span>
          <textarea id="designAcceptanceCriteria" name="acceptanceCriteria" rows="5"></textarea>
        </label>
        <div class="dialog-actions">
          <button class="secondary-button" value="cancel">Cancel</button>
          <button class="primary-button" value="default">Save Design</button>
        </div>
      </form>
    </dialog>`;
}

function designTone(status) {
  if (status === "design_ready" || status === "demo_ready" || status === "testing_passed") return "good";
  if (status === "design_changes_requested" || status === "design_pending_review" || status === "coding_ready" || status === "coding") return "warn";
  if (status === "blocked" || status === "failed") return "bad";
  return "";
}

function blockValue(label, value) {
  return [`${label}:`, String(value ?? "").trim(), ""].join("\n");
}

function listBlock(label, items) {
  const lines = (items ?? []).map((item) => `- ${String(item)}`);
  return [`${label}:`, ...lines, ""].join("\n");
}

function designEditorText(design) {
  return [
    `--- design: ${design.gameId}`,
    `Title: ${design.title ?? ""}`,
    `Status: ${design.status ?? "design_pending_review"}`,
    `Duration: ${design.durationSec ?? 60}`,
    "",
    blockValue("Core Rule", design.coreRule),
    blockValue("End Condition", design.endCondition),
    blockValue("Viewer Hook", design.viewerHook),
    blockValue("Satisfying Point", design.satisfyingPoint),
    blockValue("Camera Plan", design.cameraPlan),
    listBlock("Random Parameters", design.randomParameters),
    listBlock("Fixed Parameters", design.fixedParameters),
    listBlock("Visual Feedback", design.visualFeedback),
    listBlock("Reusable Components", design.componentPlan?.reusableComponents),
    listBlock("Game Local Logic", design.componentPlan?.gameLocalLogic),
    listBlock("Acceptance Criteria", design.acceptanceCriteria),
    "--- end"
  ].join("\n").trim();
}

function designDraftKey(state, gameId) {
  return `${state.selectedDate || "none"}:${gameId}`;
}

function designSourceKey(design) {
  return `${design.gameId}:${design.updatedAt ?? ""}:${design.ideaDesignUpdatedAt ?? ""}:${design.status ?? ""}`;
}

function designText(design) {
  return design.ideaDesignText ?? designEditorText(design);
}

export function renderDesigns({ els, state, currentDay }) {
  renderDailyRunConfig({ els, state });
  const day = currentDay();
  const designs = day?.designs ?? [];
  els.designSummary.innerHTML = [
    summaryCard("Date", state.selectedDate || "none"),
    summaryCard("Designs", designs.length),
    summaryCard("Pending", designs.filter((design) => design.status === "design_pending_review").length),
    summaryCard("Demo Ready", designs.filter((design) => design.status === "demo_ready" || design.status === "testing_passed" || design.status === "design_ready").length)
  ].join("");

  if (designs.length === 0) {
    els.designList.innerHTML = `
      <div class="empty">No design candidates yet. Run <code>npm run daily:ideas</code>; candidates will appear here for review.</div>`;
    return;
  }

  els.designList.innerHTML = designs
    .map((design) => {
      return `
      <article class="design-card design-action-card" data-game-id="${escapeHtml(design.gameId)}">
        <div class="idea-top">
          <div>
            <h3>${escapeHtml(design.title ?? design.gameId)}</h3>
            <div class="idea-meta">
              ${pill(design.gameId)}
              ${pill(design.status ?? "unknown", designTone(design.status))}
              ${design.virtual ? pill("candidate", "warn") : ""}
              ${pill(`${design.durationSec ?? 60}s`)}
              ${design.ideaDesignUrl ? `<a class="pill link-pill" href="${escapeHtml(design.ideaDesignUrl)}" target="_blank" rel="noreferrer">Open Idea File</a>` : ""}
            </div>
          </div>
        </div>
        <div class="design-paths">
          <div>
            <span>Idea MD</span>
            <code>${escapeHtml(design.ideaDesignLocalPath ?? design.ideaDesignPath ?? "not generated")}</code>
          </div>
          <div>
            <span>Design JSON</span>
            <code>${escapeHtml(design.jsonLocalPath ?? design.path ?? "not generated")}</code>
          </div>
        </div>
          <div class="card-actions">
            ${design.jsonLocalPath ? `<button class="secondary-button" data-design-action="copy-json-path" data-date="${escapeHtml(state.selectedDate)}" data-game="${escapeHtml(design.gameId)}">Copy JSON Path</button>` : ""}
            ${design.ideaDesignLocalPath ? `<button class="secondary-button" data-design-action="copy-idea-path" data-date="${escapeHtml(state.selectedDate)}" data-game="${escapeHtml(design.gameId)}">Copy MD Path</button>` : ""}
            ${design.markdownPath ? `<button class="secondary-button" data-design-action="open-folder" data-date="${escapeHtml(state.selectedDate)}" data-game="${escapeHtml(design.gameId)}">Open Folder</button>` : ""}
            <button class="secondary-button" data-design-action="request-changes" data-date="${escapeHtml(state.selectedDate)}" data-game="${escapeHtml(design.gameId)}">Request Changes</button>
            <button class="primary-button" data-design-action="approve" data-date="${escapeHtml(state.selectedDate)}" data-game="${escapeHtml(design.gameId)}">${design.status === "design_ready" || design.status === "demo_ready" ? "Re-run Demo" : "Approve Design"}</button>
          </div>
      </article>`;
    })
    .join("");
}

export function syncDailyRunWeightInput(container, input) {
  const type = input.dataset.categoryWeight;
  const value = normalizedWeight(input.value);
  for (const peer of container.querySelectorAll(`[data-category-weight="${CSS.escape(type)}"]`)) {
    peer.value = peer.dataset.weightInput === "number" ? value.toFixed(2) : String(value);
  }
}

export async function saveDailyRunConfig({ els, setStatus, loadState }) {
  const valueFor = (type) => {
    const input = els.dailyRunConfig.querySelector(`[data-category-weight="${CSS.escape(type)}"][data-weight-input="number"]`);
    return normalizedWeight(input?.value);
  };
  setStatus("Saving daily config");
  await api("/api/settings/daily-run", {
    method: "POST",
    body: JSON.stringify({
      categoryWeights: {
        relaxation: valueFor("relaxation"),
        battle: valueFor("battle")
      }
    })
  });
  await loadState();
}

function findDesign(state, date, gameId) {
  const day = state.data.days.find((item) => item.date === date);
  return day?.designs?.find((design) => design.gameId === gameId);
}

export function openDesignDialog({ els, state }, date, gameId) {
  const design = findDesign(state, date, gameId);
  if (!design) return;

  const form = els.designForm.elements;
  form.date.value = date;
  form.gameId.value = gameId;
  form.title.value = design.title ?? "";
  form.durationSec.value = design.durationSec ?? 60;
  form.coreRule.value = design.coreRule ?? "";
  form.endCondition.value = design.endCondition ?? "";
  form.viewerHook.value = design.viewerHook ?? "";
  form.satisfyingPoint.value = design.satisfyingPoint ?? "";
  form.randomParameters.value = linesValue(design.randomParameters);
  form.visualFeedback.value = linesValue(design.visualFeedback);
  form.reusableComponents.value = linesValue(design.componentPlan?.reusableComponents);
  form.acceptanceCriteria.value = linesValue(design.acceptanceCriteria);
  els.designDialog.showModal();
}

export async function handleDesignAction(context, action, date, gameId) {
  const { state } = context;
  if (action === "edit") {
    openDesignDialog(context, date, gameId);
    return;
  }

  if (action === "save-text") {
    const editor = [...context.els.designList.querySelectorAll("textarea[data-design-editor]")]
      .find((item) => item.dataset.game === gameId);
    if (!editor) return;
    await api(`/api/designs/${date}/bulk-update`, {
      method: "POST",
      body: JSON.stringify({ text: editor.value })
    });
    const draftKey = designDraftKey(state, gameId);
    state.dirtyDesignTextIds.delete(draftKey);
    await context.loadState();
    return;
  }

  if (action === "copy-json-path") {
    const design = findDesign(state, date, gameId);
    const filePath = design?.jsonLocalPath;
    if (!filePath) return;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(filePath);
      context.setStatus("JSON path copied");
    } else {
      window.prompt("复制这个 JSON 本地路径", filePath);
    }
    return;
  }

  if (action === "open-folder") {
    await api(`/api/designs/${date}/${gameId}/open-folder`, { method: "POST" });
    return;
  }

  if (action === "copy-idea-path") {
    const design = findDesign(state, date, gameId);
    const filePath = design?.ideaDesignLocalPath;
    if (!filePath) return;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(filePath);
      context.setStatus("Path copied");
    } else {
      window.prompt("复制这个本地路径", filePath);
    }
    return;
  }

  if (action === "request-changes") {
    const note = window.prompt("需要 Game Design Agent 调整什么？", "请强化结算反馈，并收窄随机参数范围。") ?? "";
    if (!note.trim()) return;
    await api(`/api/designs/${date}/${gameId}/request-changes`, {
      method: "POST",
      body: JSON.stringify({ note })
    });
  }

  if (action === "approve") {
    const design = findDesign(state, date, gameId);
    const note = window.prompt(
      design?.status === "design_ready" ? "Re-run notes" : "Design approval notes",
      design?.status === "design_ready" ? "重新按当前 md 设计启动 Coding Agent。" : "按这个设计进入 Coding Agent。"
    ) ?? "";
    await api(`/api/designs/${date}/${gameId}/approve`, {
      method: "POST",
      body: JSON.stringify({ note })
    });
  }

  await context.loadState();
}

export async function saveDesignForm({ els, loadState }) {
  const form = els.designForm.elements;
  const date = form.date.value;
  const gameId = form.gameId.value;
  await api(`/api/designs/${date}/${gameId}/update`, {
    method: "POST",
    body: JSON.stringify({
      title: form.title.value,
      durationSec: Number(form.durationSec.value),
      coreRule: form.coreRule.value,
      endCondition: form.endCondition.value,
      viewerHook: form.viewerHook.value,
      satisfyingPoint: form.satisfyingPoint.value,
      randomParameters: form.randomParameters.value,
      visualFeedback: form.visualFeedback.value,
      reusableComponents: form.reusableComponents.value,
      acceptanceCriteria: form.acceptanceCriteria.value
    })
  });
  els.designDialog.close();
  await loadState();
}
