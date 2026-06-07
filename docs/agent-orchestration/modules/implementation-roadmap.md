# 实现路线图

## MVP 验收标准

编排系统完成后，应满足：

- 可以每天生成 3-5 个玩法候选。
- 可以等待用户批准后再启动 demo 实现。
- 可以区分 Idea Agent、Game Design Agent、Coding Agent、Testing Agent、Video Agent 的职责。
- 可以限制 `test_feedback` 修复轮次。
- 可以使用 stable templates 每天生成 10 条视频。
- candidate demo 不会自动进入稳定生产池。
- 每日输出 manifest 和 daily report。
- 失败不会中断整条每日流水线。

## 下一步

建议实现计划按以下顺序推进：

1. 定义 idea、approval、manifest 的数据结构。
2. 实现 `daily:ideas`，先输出静态或规则生成的 idea report。
3. 实现模板状态 registry。
4. 实现 `daily:produce` 的稳定模板产片入口。
5. 实现 approval 到 implementation brief 的转换。
6. 实现 demo 状态机和日志目录。
7. 接入 Coding / Testing / test_feedback 的 Agent 调用边界。
8. 实现 `daily:report`。
