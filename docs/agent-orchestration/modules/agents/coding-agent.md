# Coding Agent

## 职责

- 实现一个新玩法 demo 或一个明确的游戏组件。
- 遵守 implementation brief 的写入范围。
- 复用 `code/component/` 中的基础组件。
- 实现统一模板接口。
- 输出 changed files、运行方式和风险说明。

## 输入

- implementation brief。
- `code/game/<game-id>/spec.md`。
- Testing Agent 生成的 `test_feedback`，仅用于修复实现 bug。
- Game Feedback Agent 生成的 `user_feedback` fix brief。
- 模板接口文档。
- 相关 `code/component/` 基础组件。
- 已有相似模板。

## 目录约定

- 基础组件必须写在 `code/component/` 中。
- 每个新增基础组件必须同步更新 `code/component/README.md` 的组件登记表。
- 具体游戏必须写在 `code/game/<game-id>/` 中。
- 每个游戏都必须拥有独立目录，不能把多个游戏混在同一个目录里。
- 可复用的场景、实体、交互、动画、随机数、录制桥接能力，应优先沉淀到 `code/component/`。
- 只服务单个玩法的规则、参数、关卡布局和表现细节，应放在对应 `code/game/<game-id>/` 内。
- 游戏代码不能直接引用组件内部文件。
- 游戏只能通过组件公共入口或组件别名依赖组件。
- 组件内部实现可以拆文件，但必须通过稳定 public API 暴露给游戏。

允许：

```ts
import { createBall } from "../../component/index";
```

禁止：

```ts
import { createBall } from "../../component/ball/src/create-ball";
```

## 约束

- 不修改每日生产调度主链路，除非 brief 明确允许。
- 不引入未经批准的大型依赖。
- 不做无关重构。
- 不修改稳定模板状态。
- 不负责录制最终视频。
- 收到 `test_feedback` 时，只修复不符合 spec 的实现问题，不借机调整玩法方向。
- 收到 `user_feedback` 时，必须确认该反馈来自 Game Feedback Agent，且已被 Code Orchestrator 分配。
- 新增组件时，如果没有同步更新 `code/component/README.md`，该 Coding Agent 任务视为未完成。
- 新增游戏时，如果没有独立 `code/game/<game-id>/` 目录，该 Coding Agent 任务视为未完成。
- 新增游戏时，如果没有 `code/game/<game-id>/spec.md`，该 Coding Agent 任务视为未完成。
- 新增游戏时，如果直接 import 组件内部文件，该 Coding Agent 任务视为未完成。

## 完成标准

- 新模板可以在 studio 中启动。
- 支持 seed 和 params。
- 可以自动播放。
- 可以固定时长结束。
- 暴露 ready / complete 状态。
- 暴露 `window.__GAME_TELEMETRY__` 和 `window.getGameSnapshot()`，让录制 Agent 判断结束、读取战况日志并生成视频描述。

## LLM Executor

Coding Agent 的实际执行入口是：

```text
npm run llm:coding -- --game <game-id> --video <video-id> --date <YYYY-MM-DD>
```

当前实现由 `scripts/agents/llm-coding-agent.mjs` 调用 `codex exec` 非交互式执行。executor 会读取：

- `outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>.json`
- `code/game/<game-id>/spec.md`
- `outputs/YYYY-MM-DD/designs/<game-id>/design-brief.json`
- `outputs/YYYY-MM-DD/tests/<game-id>/report.md`
- `outputs/YYYY-MM-DD/test-feedback/<game-id>/round-<n>.json`

executor 只负责改代码，不负责改 manifest、录视频或修改任务状态。状态、测试、失败重试和验证视频由 `feedback:fix` 编排。
