# 失败策略和安全边界

## 失败策略

### Idea Agent 失败

处理：

- 使用上一轮 idea 历史作为 fallback。
- 日报中标记 idea 生成失败。
- 不影响 Video Agent 产片。

### Code Agent 失败

处理：

- demo 标记为 blocked。
- 输出失败原因和下一步建议。
- 不影响 stable templates 产片。

### Testing Agent 失败

处理：

- 生成 `test_feedback` 给 Coding Agent。
- Coding Agent 按 `test_feedback` 修复后重新 Testing。
- 超过 5 轮后 blocked。
- 保存最后一轮测试报告、失败日志、复现命令和建议排查方向。

### Video Agent 单条失败

处理：

- 使用相同模板生成新 seed 重试。
- 单条最多重试 1 次。
- 仍失败则记录 failed item。
- 继续生成其他视频。

### BGM 合成失败

处理：

- 保留无声视频。
- manifest 标记 audio failed。
- 日报中提示。

## 安全边界

Agent 不允许：

- 未经批准把 candidate 升级为 stable。
- 未经批准引入大依赖或改技术栈。
- 自动发布视频到平台。
- 删除历史产物。
- 无限循环测试反馈修复。
- 在汇报中贴出超长日志。

Agent 必须：

- 写 manifest。
- 记录 seed 和 params。
- 记录失败原因。
- 标明产物路径。
- 对新 demo 做隔离。
