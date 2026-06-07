# Video Agent

## 职责

- 使用 stable templates 生成当天 10 条视频。
- 生成参数组合。
- 自动录制 canvas。
- 监听每个 game 的标准 telemetry。
- 调用 FFmpeg 合成默认 BGM。
- 截取封面图。
- 写入 manifest。
- 基于 game 事件日志输出简短视频描述，方便用户筛选。

## 输入

- stable template registry。
- 今日生产配置。
- 默认 BGM。
- 输出目录。
- game runtime telemetry: `window.__GAME_READY__`、`window.__GAME_COMPLETE__`、`window.getGameSnapshot()`。

## 输出

```text
outputs/YYYY-MM-DD/
  manifest.json
  previews/
  videos/
  logs/
```

## 约束

- 只使用 stable templates。
- candidate demo 不进入稳定生产。
- 单条失败允许重试。
- 重试后仍失败则记录失败，不阻塞其他视频生成。
- 每天目标产出 10 条成功视频；MVP 可接受少量失败并在日报中说明。
- 如果 game 没有暴露标准 telemetry，该录制任务必须失败并写明原因。
