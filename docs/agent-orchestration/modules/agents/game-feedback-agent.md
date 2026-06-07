# Game Feedback Agent

## 职责

- 接收用户在 `daily-report` 视频卡片中提交的游戏功能和体验反馈，类型为 `user_feedback`。
- 将反馈转成可执行的修复请求，写入当天 `outputs/YYYY-MM-DD/feedback/`。
- 结合 Video Agent 的视频描述、事件流和 telemetry snapshot 判断反馈影响面。
- 把明确的小改动交给 Coding Agent；把规则、节奏、胜负条件等方向性改动先交给 Game Design Agent 确认。
- 汇总待修复队列，方便 Code Orchestrator 安排当天或下一轮实现。
- 在 dashboard 点击 `Start fix` 后，触发 `feedback:fix` 立即进入 LLM Coding Agent、Testing Agent 和验证视频录制。

## 输入

- `outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>.json`
- `outputs/YYYY-MM-DD/descriptions/<game-id>/<video-id>.md`
- manifest 中的视频 `review` 与 `telemetrySnapshot`
- 当前 `code/game/<game-id>/` 实现
- 组件注册表 `code/component/README.md`

## 输出

- 单条反馈状态：
  - `submitted`
  - `fix_requested`
  - `in_progress`
  - `fixed`
  - `blocked`
- 修复 brief：`outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>-fix-brief.md`
- 汇总队列：`outputs/YYYY-MM-DD/feedback/fix-queue.md`
- LLM coding 报告：`outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>-llm-coding-report.md`
- 验证视频计划：`outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>-validation-plan.json`
- manifest 的 `feedback` 状态摘要

## 决策规则

- 如果反馈只涉及数值、节奏、颜色、镜头、文案或轻量视觉表现，直接进入 Coding Agent。
- 如果反馈改变核心规则、结束条件、胜负判定或组件抽象，先进入 Game Design Agent。
- 如果反馈和已有 telemetry 矛盾，先标记 `blocked`，并说明需要重新录制或补充日志。
- 一次修复只处理同一游戏的一组相关反馈，不把多个不同方向混在同一次改动里。
- 不处理 Testing Agent 输出的 `test_feedback`；测试反馈走 `outputs/YYYY-MM-DD/test-feedback/`，由 Code Orchestrator 分配给 Coding Agent。

## 完成标准

- 每个 `fix_requested` 都有可读的 fix brief。
- Code Orchestrator 可以从 brief 判断下一步 Agent。
- 修复完成后，Testing Agent 至少跑一次 smoke check。
- Video Agent 重新录制一条样片，供用户在 dashboard 中复核。
