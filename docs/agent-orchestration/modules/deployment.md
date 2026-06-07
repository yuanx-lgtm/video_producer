# 自动化部署与调度

系统目标是每天自动运行，不依赖用户手动启动每日任务。MVP 阶段推荐先部署在一台长期在线的本地生产机上，例如 Mac mini、常开的 MacBook 或 Linux 主机。

第一期不建议直接上云，原因是视频生成依赖浏览器录制、GPU/CPU 性能、FFmpeg、本地 BGM 素材和文件产物管理。本地生产机更容易调试，也更适合早期快速迭代。

## 部署形态

MVP 部署形态：

```text
Local Production Machine
  |
  +-- launchd / cron
  |     -> 定时触发 npm scripts
  |
  +-- Node.js project
  |     -> Agent orchestration
  |     -> Producer scripts
  |
  +-- Browser runtime
  |     -> Playwright
  |     -> Phaser preview page
  |
  +-- FFmpeg
  |     -> video transcode
  |     -> BGM composition
  |
  +-- outputs/
        -> ideas
        -> approvals
        -> videos
        -> previews
        -> logs
        -> manifest
```

后续可以演进为：

```text
Cloud Scheduler
  -> Dispatch job
  -> Self-hosted recording runner
  -> Object storage
  -> Dashboard / analytics
```

但 MVP 只需要本地生产机。

## 两条自动流

稳定生产流每天自动运行，不需要用户批准：

```text
daily:ideas
daily:produce
daily:report
```

批准后实验流只在发现 approval 后运行：

```text
demo:run-approved
  -> demo:implement
  -> demo:test
  -> test_feedback -> demo:implement
  -> demo:preview
```

这两条流必须隔离。新 demo 失败不能影响当天 10 条稳定视频产出。

## 推荐定时计划

默认按 Asia/Shanghai 时间运行。

```text
09:00 daily:ideas
10:00 daily:produce -- --count 10
10:30 daily:report
Every hour demo:run-approved
```

含义：

- 早上先生成玩法候选。
- 稳定视频生产不等待用户批准。
- 日报汇总当天 idea 和视频产物。
- 用户批准 idea 后，`demo:run-approved` 在下一次轮询时自动启动代码实现链路。
- Testing Agent 失败时输出 `test_feedback` 给 Coding Agent，最多 5 轮；仍失败则 blocked 并保留日志。

## Approval 文件

批准操作必须落到文件中，而不是只存在聊天上下文里。

路径：

```text
outputs/YYYY-MM-DD/approvals/approval.json
```

结构：

```json
{
  "ideaId": "magnetic-ball-arena",
  "approvedAt": "2026-05-31T10:30:00+08:00",
  "status": "approved",
  "notes": "优先复用 ball-duel 组件，先做 60 秒预览。"
}
```

处理完成后追加：

```json
{
  "processedAt": "2026-05-31T11:12:00+08:00",
  "result": "candidate_ready"
}
```

如果用户当天不想实现新 demo，可以写入：

```json
{
  "status": "skipped",
  "reason": "只产片，不做新玩法"
}
```

## 本地调度器选择

Mac 推荐使用 `launchd`，Linux 推荐使用 `cron` 或 `systemd timer`。

MVP 只要求：

- 可以每天按时运行命令。
- 可以写日志文件。
- 可以设置工作目录。
- 可以使用本机 Node.js、Playwright 和 FFmpeg。
- 失败后不无限重启。

后续如果需要更强控制，再引入队列系统或常驻 worker。

## 日志与告警

每次自动运行都必须写日志。

建议路径：

```text
outputs/YYYY-MM-DD/logs/scheduler.log
outputs/YYYY-MM-DD/logs/daily-ideas.log
outputs/YYYY-MM-DD/logs/daily-produce.log
outputs/YYYY-MM-DD/logs/daily-report.log
outputs/YYYY-MM-DD/logs/demo-run-approved.log
```

失败时日报必须包含：

- 哪个命令失败。
- 失败时间。
- 失败摘要。
- 日志路径。
- 是否影响当天视频产出。

MVP 不强制接入即时通知，但需要在本地 dashboard 中清楚标记失败。

## 幂等与重跑

自动任务必须支持重跑。

规则：

- `daily:ideas` 重跑时默认不覆盖已有 ideas，除非传入 `--force`。
- `daily:produce` 重跑时应检测已有成功视频数量，只补齐缺失数量。
- `daily:report` 可以安全重跑并覆盖日报。
- `demo:run-approved` 必须检查 approval 是否已经处理，避免重复写代码。
- 单条视频失败可以用新 seed 补录。

## 环境检查

每日任务启动前应运行轻量环境检查：

```text
node available
npm dependencies installed
playwright browser available
ffmpeg available
assets/bgm/default.mp3 exists
outputs directory writable
```

如果环境检查失败：

- 跳过对应任务。
- 写入 manifest。
- 在日报中报告。
- 不进入无限重试。

## MVP 部署验收标准

自动化部署完成后，应满足：

- 本地生产机可以每天自动生成 idea。
- 本地生产机可以每天自动产出最多 10 条稳定模板视频。
- 用户不批准新 idea 时，系统仍然正常产片。
- 用户写入 approval 后，系统能在下一次轮询自动启动 demo 实现链路。
- 重复运行 `demo:run-approved` 不会重复处理同一个 approval。
- 所有自动任务都有日志。
- 每天都有 dashboard 可读的 `manifest.json` 和 `daily-summary.json`。
