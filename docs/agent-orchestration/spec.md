# 每日多 Agent 编排 Spec

这是自动游戏短视频生成器的 Agent 编排总索引。本文只保留系统目标、核心原则和模块入口；具体设计拆分到 `modules/` 下的独立文档，方便后续持续迭代。

## 目标

系统每天稳定完成两类工作：

1. 自动产出解压向游戏玩法 idea，等待用户批准。
2. 使用稳定模板池生成当天 10 条短视频，供用户筛选上传。

在用户批准某个 idea 后，系统再启动代码实现链路，由多个 Agent 分工完成 demo 设计、spec 沉淀、实现、测试反馈迭代和预览录制。

## 核心原则

- 探索可以自动发生，代码实现必须经过人工批准。
- 稳定产片链路和新玩法实验链路隔离。
- 不同 Agent 只负责自己边界内的任务。
- 代码自我迭代有轮次上限，避免无限消耗 token。
- 每天汇报足够清楚，但不制造噪音。
- 所有批准、状态、日志和产物必须落盘，不能只存在聊天上下文里。

## 总体流程

```text
Daily Scheduler
  |
  +-- Idea Agent
  |     -> 生成 3-5 个玩法候选
  |     -> 输出 idea report
  |     -> 等待用户批准
  |
  +-- Video Agent
  |     -> 从 stable templates 生成 10 组参数
  |     -> 自动录制
  |     -> 合成默认 BGM
  |     -> 输出 videos + previews + manifest
  |
  +-- Daily Reporter
        -> 汇总 idea、视频产物、失败项和建议

Human Approval Gate
  |
  v
Code Orchestrator
  |
  +-- Game Design Agent
  +-- Coding Agent
  +-- Testing Agent
  +-- Preview Recording Agent
```

## 模块索引

| 模块 | 文档 | 内容 |
| --- | --- | --- |
| Agent 职责 | [agents.md](./modules/agents.md) | Daily Scheduler、Idea Agent、Approval Gate、Code Orchestrator、Game Design、Coding、Testing、Preview Recording、Video Agent 的边界 |
| 模板生命周期 | [template-lifecycle.md](./modules/template-lifecycle.md) | `idea -> candidate -> reviewed -> stable` 的状态流转规则 |
| Token 预算 | [token-budget.md](./modules/token-budget.md) | 各 Agent 的推理预算、迭代上限和防爆机制 |
| 汇报策略 | [reporting.md](./modules/reporting.md) | Morning Brief、Implementation Updates、End-of-Day Report |
| 产物和 Manifest | [artifacts-and-manifest.md](./modules/artifacts-and-manifest.md) | 每日产物目录、manifest 数据结构、视频记录结构 |
| 自动化触发 | [automation-triggers.md](./modules/automation-triggers.md) | `daily:*`、`demo:*` 命令设计和 approval 检查 |
| 自动化部署 | [deployment.md](./modules/deployment.md) | 本地生产机、launchd/cron、定时计划、日志、幂等、环境检查 |
| 失败和安全边界 | [failure-and-safety.md](./modules/failure-and-safety.md) | 各 Agent 失败策略、安全约束和禁止行为 |
| 实现路线图 | [implementation-roadmap.md](./modules/implementation-roadmap.md) | MVP 验收标准和下一步实现顺序 |

## 建议阅读顺序

1. 先读本索引，理解整体流。
2. 再读 [deployment.md](./modules/deployment.md)，确认每天自动跑的部署方式。
3. 读 [agents.md](./modules/agents.md)，确认多 Agent 边界。
4. 读 [automation-triggers.md](./modules/automation-triggers.md)，确认命令和 approval gate。
5. 开始实现前读 [implementation-roadmap.md](./modules/implementation-roadmap.md)。
