# 产物和 Manifest

## 产物目录

建议目录：

```text
outputs/
  YYYY-MM-DD/
    ideas/
      ideas.json
      ideas.md
    approvals/
      approval.json
      implementation-brief.md
    demos/
      <template-id>/
        preview.webm
        preview.png
        report.md
    tests/
      <template-id>/
        test-cases.json
        report.md
    test-feedback/
      <template-id>/
        round-1.json
    videos/
      001.mp4
      002.mp4
    previews/
      001.png
      002.png
    logs/
      idea-agent.log
      coding-agent.log
      testing-agent.log
      video-agent.log
    manifest.json
```

Daily review is handled by the fixed local dashboard in `apps/dashboard/`.

## Manifest 结构

```ts
type DailyManifest = {
  date: string;
  ideas: {
    path: string;
    count: number;
    recommendedIdeaId?: string;
  };
  approval?: {
    ideaId: string;
    approvedAt: string;
    briefPath: string;
  };
  demo?: {
    templateId: string;
    status: "design_discussion" | "design_ready" | "coding" | "testing" | "test_feedback" | "candidate_ready" | "blocked" | "preview_failed";
    previewPath?: string;
    gameSpecPath?: string;
    testReportPath?: string;
    reportPath: string;
  };
  production: {
    requestedCount: number;
    successCount: number;
    failureCount: number;
    videos: ProducedVideo[];
  };
};

type ProducedVideo = {
  id: string;
  templateId: string;
  seed: string;
  paramsPath: string;
  videoPath?: string;
  previewPath?: string;
  status: "success" | "failed";
  error?: string;
};
```
