import { detailCard, summaryCard } from "./ui.js";

export function overviewShell() {
  return `
    <section id="overviewTab" class="tab-panel active">
      <div class="section-head">
        <div>
          <h3>Overview</h3>
          <p>Today-level summary from manifest and daily summary data.</p>
        </div>
      </div>
      <div id="overviewSummary" class="summary-grid"></div>
      <div id="overviewDetails" class="detail-grid"></div>
    </section>`;
}

export function renderOverview({ els, state, currentDay }) {
  const day = currentDay();
  const manifest = day?.manifest;
  const production = manifest?.production;
  const designs = day?.designs ?? [];
  els.overviewSummary.innerHTML = [
    summaryCard("Date", state.selectedDate || "none"),
    summaryCard("Designs", designs.length),
    summaryCard("Pending", designs.filter((design) => design.status === "design_pending_review").length),
    summaryCard("Videos", `${production?.successCount ?? 0}/${production?.requestedCount ?? 0}`)
  ].join("");

  els.overviewDetails.innerHTML = [
    detailCard("Game Design", [
      ["Approved game", day?.approval?.ideaId ?? "none"],
      ["Demo status", day?.demo?.status ?? manifest?.demo?.status],
      ["Design path", manifest?.demo?.designBriefPath]
    ]),
    detailCard("Idea Source", [
      ["Candidates", day?.manifest?.ideas?.count ?? 0],
      ["Engine", day?.manifest?.ideas?.engine ?? "none"],
      ["Report", day?.manifest?.ideas?.markdownPath]
    ]),
    detailCard("Production", [
      ["Requested", production?.requestedCount ?? 0],
      ["Succeeded", production?.successCount ?? 0],
      ["Failed", production?.failureCount ?? 0]
    ])
  ].join("");
}
