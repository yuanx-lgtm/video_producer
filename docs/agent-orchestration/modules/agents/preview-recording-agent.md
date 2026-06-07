# Preview Recording Agent

## 职责

- 为 candidate demo 录制短预览。
- 生成 preview image。
- 生成 preview manifest。

## 预览规格

```text
duration: 10-20 seconds
resolution: 720x1280
fps: 30
audio: optional
```

## 约束

- 不把 candidate demo 加入每日 10 条稳定生产。
- 不负责最终长视频生产。
- 如果预览失败，demo 状态设为 `preview_failed` 或 `blocked`。
