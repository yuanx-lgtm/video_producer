# Agent 职责索引

本文是多 Agent 分工的索引。每个 Agent 的职责、输入输出、约束和完成标准拆到独立文件中维护。

## Agent 列表

| Agent | 文档 | 主要职责 |
| --- | --- | --- |
| Daily Scheduler | [daily-scheduler.md](./agents/daily-scheduler.md) | 每日任务触发、日期目录、状态汇总 |
| Idea Agent | [idea-agent.md](./agents/idea-agent.md) | 每天生成玩法候选和推荐项 |
| Human Approval Gate | [approval-gate.md](./agents/approval-gate.md) | 阻止未经批准的 idea 进入实现 |
| Game Design Agent | [game-design-agent.md](./agents/game-design-agent.md) | 批准后和用户讨论具体游戏细节，生成设计确认稿 |
| Code Orchestrator | [code-orchestrator.md](./agents/code-orchestrator.md) | 拆分 design/coding/testing/preview 任务并控制状态机 |
| Coding Agent | [coding-agent.md](./agents/coding-agent.md) | 实现新玩法 demo 或明确游戏组件 |
| Testing Agent | [testing-agent.md](./agents/testing-agent.md) | 基于 game spec 生成测试用例，验证实现并输出测试反馈 |
| Preview Recording Agent | [preview-recording-agent.md](./agents/preview-recording-agent.md) | 为 candidate demo 录制短预览和封面 |
| Video Agent | [video-agent.md](./agents/video-agent.md) | 使用 stable templates 生成每日 10 条视频 |
| Game Feedback Agent | [game-feedback-agent.md](./agents/game-feedback-agent.md) | 接收用户看完视频后的反馈，生成修复请求并交给实现链路 |

## 协作关系

```text
Daily Scheduler
  |
  +-- Idea Agent
  |     -> Human Approval Gate
  |          -> Code Orchestrator
  |               +-- Game Design Agent
  |               +-- Coding Agent
  |               +-- Testing Agent
  |               +-- Preview Recording Agent
  |
  +-- Video Agent
        -> Game Feedback Agent
             -> Code Orchestrator
                  +-- Game Design Agent
                  +-- Coding Agent
                  +-- Testing Agent
```

## 总边界

- Idea Agent 只探索，不写代码。
- Approval Gate 是进入代码实现的唯一入口。
- Game Design Agent 在批准后先和用户讨论玩法细节，不直接写代码。
- Code Orchestrator 只编排，不直接写业务代码。
- Coding Agent 只实现批准范围内的 demo 或组件。
- Testing Agent 默认不修功能代码，只生成测试用例、运行测试和输出 `test_feedback`。
- Preview Recording Agent 只处理 candidate demo 预览。
- Video Agent 只使用 stable templates，不消费 candidate demo。
- Game Feedback Agent 只消费用户提交的 `user_feedback`，不处理 Testing Agent 的 `test_feedback`。
