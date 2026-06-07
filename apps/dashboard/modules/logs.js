import { escapeHtml, summaryCard } from "./ui.js";

export function logsShell() {
  return `
    <section id="logsTab" class="tab-panel">
      <div class="section-head">
        <div>
          <h3>Logs</h3>
          <p>Open local logs for the selected date.</p>
        </div>
      </div>
      <div id="logsSummary" class="summary-grid"></div>
      <div id="logsList" class="cards"></div>
    </section>`;
}

export function renderLogs({ els, state, currentDay }) {
  const day = currentDay();
  const logs = day?.logs ?? [];
  els.logsSummary.innerHTML = [
    summaryCard("Date", state.selectedDate || "none"),
    summaryCard("Logs", logs.length),
    summaryCard("Idea log", logs.some((log) => log.name === "idea-agent.log") ? "yes" : "no"),
    summaryCard("Video log", logs.some((log) => log.name === "video-agent.log") ? "yes" : "no")
  ].join("");

  if (logs.length === 0) {
    els.logsList.innerHTML = `<div class="empty">No logs found for this date.</div>`;
    return;
  }

  els.logsList.innerHTML = logs
    .map(
      (log) => `
        <article class="video-row">
          <a href="${escapeHtml(log.url)}" target="_blank" rel="noreferrer">${escapeHtml(log.path)}</a>
          <span>${escapeHtml(log.name)}</span>
        </article>`
    )
    .join("");
}
