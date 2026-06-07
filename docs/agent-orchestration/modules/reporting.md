# 汇报策略

## Morning Brief

触发时间：Idea Agent 完成后。

内容：

```text
今日生成 5 个玩法候选。
推荐优先尝试：磁力小球竞技场。
理由：复用 ball-duel 组件，视觉差异明显，实现风险中等。
等待批准：approve magnetic-ball-arena
```

要求：

- 不超过 20 行。
- 展示推荐项和完整候选列表路径。
- 不贴长日志。

## Implementation Updates

只在关键节点汇报：

```text
已开始实现 demo：magnetic-ball-arena
Coding 完成，进入 Testing
Testing 失败，生成第 1 轮 test_feedback 给 Coding Agent
Coding Agent 按 test_feedback 修复，重新 Testing
Preview 已生成
Demo blocked，需要人工处理
```

要求：

- 每个节点一条短消息。
- 错误详情写入日志文件。
- 聊天中只贴摘要和路径。

## End-of-Day Report

End-of-day reporting is shown in the fixed local dashboard rather than by generating a new HTML page each day.

Dashboard sections:

```text
Summary:
  ideas
  approved demo
  demo status
  videos requested
  videos succeeded
  videos failed

Ideas:
  daily ideas
  historical ideas
  approve/edit/delete actions

Videos:
  output dates
  grouped video directories
  manifest status
```

要求：

- 先给结论。
- 再列失败项。
- 最后列建议。
- 固定页面读取本地 JSON 文件，不由 AI 每天生成 HTML。
