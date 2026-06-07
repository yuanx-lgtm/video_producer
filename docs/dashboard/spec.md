# Local Dashboard Spec

## Goal

Replace generated daily report HTML with a fixed local dashboard. The dashboard reads local Agent output files, uses Game Design as the main review/approval workspace, and shows produced videos grouped by date and game template.

## Architecture

```text
apps/dashboard/
  index.html
  styles.css
  app.js

scripts/
  dashboard-server.mjs
  daily-report.mjs

outputs/
  YYYY-MM-DD/
    ideas/
      ideas.json
      idea-overrides.json
    approvals/
      approval.json
    designs/
      <game-id>/
        design-brief.json
        design-brief.md
    videos/
    manifest.json
```

The browser UI is static. It never generates daily content itself. A small local Node server exposes read/write APIs over the workspace files.

## Data Rules

- `ideas.json` is treated as immutable Agent source material, not a visible workspace module.
- Game Design cards are read from `designs/<game-id>/design-brief.json`; if a design brief does not exist yet, the dashboard derives a virtual design candidate from `ideas.json`.
- Editing or approving a virtual design materializes it into `design-brief.json` and `design-brief.md`.
- Design approval writes `approvals/approval.json` for downstream automation.
- Video display reads `manifest.json` plus the local `videos/` directory.

## MVP UI

The dashboard has these main tabs:

- Game Design: review generated design candidates, edit fields, request changes, approve a design, and start downstream demo automation.
- Videos: configure daily recording games, browse output dates, and inspect grouped video plans/files by template id.
- Tasks: inspect running, queued, scheduled, and completed local Agent tasks.
- Logs: open local logs for the selected date.

Game Design cards must include both `coreRule` and `endCondition`, so every game concept describes how the video concludes.

## API

```text
GET  /api/state
GET  /api/video-config/:date
POST /api/video-config/:date
POST /api/designs/:date/:gameId/approve
POST /api/designs/:date/:gameId/update
POST /api/designs/:date/:gameId/request-changes
POST /api/ideas/:date/:ideaId/approve
POST /api/ideas/:date/:ideaId/update
POST /api/ideas/:date/:ideaId/delete
POST /api/ideas/:date/:ideaId/restore
```

The idea APIs are retained for backward compatibility, but the primary workspace interaction is Game Design.

## Error Handling

- Missing output directories return empty state.
- Invalid JSON returns a visible API error.
- Unknown designs or ideas return `404`.
- Delete is soft delete only.
- Edits never mutate raw Agent output.

## Verification

MVP is complete when:

- `npm run dashboard` starts a local server.
- Dashboard loads Game Design candidates derived from current Agent outputs.
- Approve Design writes `design-brief.json`, `design-brief.md`, and `approval.json`.
- Edit Design updates the design brief without mutating raw Agent output.
- Videos tab lists local video files or an empty state.
- `daily:report` does not generate HTML; it writes machine-readable summary data for the dashboard.
- Approving a design changes the next step to coding; Coding Agent must wait until the design brief is confirmed.
- `demo:run-approved` can be run by automation to verify approved demos and update manifest/demo report state.
- Videos tab can save `video-recording-config.json`.
- `videos:record` creates `video-recording-plan.json`; if no config exists, it selects the latest 3 games from `code/game/`.
