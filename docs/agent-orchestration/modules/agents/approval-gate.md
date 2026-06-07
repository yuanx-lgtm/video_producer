# Human Approval Gate

## 职责

- 阻止未经批准的 idea 进入代码实现。
- 记录用户选择。
- 将已批准 idea 转入 game design discussion。

## 支持操作

```text
approve <idea-id>
reject <idea-id>
skip-new-demo
request-more-ideas
```

## 批准后生成

```ts
type ApprovalRecord = {
  ideaId: string;
  approvedAt: string;
  status: "approved";
  nextStep: "design_discussion";
  notes?: string;
};
```

## 默认策略

- 每天最多批准 1 个新 idea 进入实现。
- 未批准 idea 只保留在 idea 历史中。
- 当天新 demo 不自动进入稳定生产池。
- 批准后先进入 Game Design Agent，不直接进入 Coding Agent。

## 约束

- 批准必须落盘，不能只存在聊天上下文中。
- approval 被处理后必须记录 `processedAt` 和结果。
- `skipped` 状态应显式记录，避免系统误以为等待审批。
