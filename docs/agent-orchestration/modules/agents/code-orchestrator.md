# Code Orchestrator

## 职责

- 读取 approved idea。
- 先触发 Game Design Agent 生成可审批的具体玩法设计草案。
- 在设计确认后生成 implementation brief。
- 拆分 game design、coding、testing、preview recording 任务。
- 控制迭代轮次。
- 维护 demo 状态。
- 输出实现报告。

Code Orchestrator 不直接写业务代码。

## 状态机

```text
approved
  -> design_pending_review
  -> design_changes_requested
  -> design_pending_review
  -> design_ready
  -> game_spec_ready
  -> implementation_brief
  -> coding
  -> testing
  -> test_feedback
  -> coding
  -> testing
  -> preview_recording
  -> candidate_ready

失败路径：
design_blocked -> blocked
testing_failed -> test_feedback
test_feedback_limit_reached -> blocked
preview_failed -> blocked
```

## 默认限制

```text
codingPasses: 1
designDiscussionPasses: 1
testingPasses: 5
testFeedbackPasses: 5
previewRecordingPasses: 1
```

## 约束

- 不能跳过 Testing Agent 直接标记 candidate ready。
- 不能跳过 Game Design Agent 直接进入 Coding Agent。
- 自动化任务不能依赖实时聊天；需要把待用户确认的问题沉淀到 design brief 和 dashboard 操作中。
- 不能在缺少 `code/game/<game-id>/spec.md` 时进入 Coding Agent。
- 不能无限触发测试反馈修复，`test_feedback` 最多 5 轮。
- 必须把每轮状态写入 demo report 或 manifest。
