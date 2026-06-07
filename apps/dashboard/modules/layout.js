import { designsShell, designDialogShell } from "./designs.js";
import { logsShell } from "./logs.js";
import { overviewShell } from "./overview.js";
import { schedulerShell } from "./scheduler.js";
import { tasksShell } from "./tasks.js";
import { videosShell } from "./videos.js";

const tabs = [
  ["overview", "Overview"],
  ["designs", "Game Design"],
  ["videos", "Videos"],
  ["tasks", "Tasks"],
  ["scheduler", "Scheduler"],
  ["logs", "Logs"]
];

function sidebarShell() {
  return `
    <aside class="sidebar">
      <div>
        <p class="eyebrow">Game Shorts</p>
        <h1>Daily Studio</h1>
      </div>
      <nav class="nav" aria-label="Dashboard sections">
        ${tabs
          .map(
            ([id, label]) => `
              <button class="nav-button ${id === "overview" ? "active" : ""}" data-tab="${id}">${label}</button>`
          )
          .join("")}
      </nav>
      <section class="side-card">
        <span>Selected date</span>
        <select id="dateSelect" aria-label="Selected date"></select>
      </section>
      <button id="refreshButton" class="secondary-button">Refresh</button>
    </aside>`;
}

function heroShell() {
  return `
    <section class="hero">
      <div>
        <p class="eyebrow">Local Agent Output</p>
        <h2>Dashboard</h2>
        <p>Read local JSON outputs, approve and manage ideas, and inspect video production directories.</p>
      </div>
      <div id="statusBadge" class="status-badge">Loading</div>
    </section>`;
}

export function sectionHead(title, description) {
  return `
    <div class="section-head">
      <div>
        <h3>${title}</h3>
        <p>${description}</p>
      </div>
    </div>`;
}

export function renderLayout() {
  const root = document.querySelector("#app");
  root.innerHTML = `
    <div class="shell">
      ${sidebarShell()}
      <main class="content">
        ${heroShell()}
        ${overviewShell()}
        ${designsShell()}
        ${videosShell()}
        ${tasksShell()}
        ${schedulerShell()}
        ${logsShell()}
      </main>
    </div>
    ${designDialogShell()}
  `;
}
