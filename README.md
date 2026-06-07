# Game Shorts Producer

一个本地自动化的 2D 解压向游戏短视频生产线。目标是每天自动产出玩法设计、推进游戏 demo、录制候选视频，并在 dashboard 中完成审批、筛选和反馈闭环。

当前项目仍处于 MVP 阶段，重点是跑通从 `Idea -> Coding -> Testing -> Video -> Feedback` 的本地自动化链路。默认每天会选择推荐 idea，交给 LLM Coding Agent 生成初始 demo，再录制验证视频；后续深度修改通过反馈闭环推进。

## 当前能力

- 每天生成玩法候选，并自动选择推荐玩法交给 Coding Agent 产出初始 demo。
- Dashboard 的 `Game Design` 工作台展示当天自动沉淀的设计 brief。
- 支持编辑、要求调整、重新触发 demo。
- 每个游戏放在独立目录，基础能力通过 `code/component/index.js` 组件入口复用。
- Testing Agent 基于游戏 spec 生成测试反馈，最多 5 轮修复反馈。
- Video Agent 录制游戏视频，并根据事件流生成视频过程描述。
- Dashboard 支持查看设计、视频、任务、日志，并能提交游戏反馈和立即触发修复。

## 快速开始

安装依赖：

```bash
npm install
```

启动 dashboard：

```bash
npm run dashboard -- --port=5185
```

打开：

```text
http://127.0.0.1:5185
```

生成当天玩法候选、Coding Agent 初始 demo、验证视频和报告：

```bash
npm run daily:run
```

如果只想使用规则生成器，不调用 LLM：

```bash
npm run daily:ideas -- --engine rule
```

## MVP 流程

```text
daily:ideas
  -> demo:run-approved
  -> Coding Agent
  -> Testing Agent
  -> Video Agent
  -> Dashboard review
  -> Feedback / Start fix
```

自动化任务不依赖实时聊天。日常默认不等待批准；你看完视频后的玩法建议会进入 Feedback/Fix 流程，再触发后续 coding、testing 和验证视频闭环。

## 目录结构

```text
apps/dashboard/
  index.html              # dashboard 静态页面
  app.js                  # 前端入口编排
  modules/                # 按标签页拆分的前端模块
  styles.css

code/component/
  index.js                # 游戏只能通过这个入口依赖组件
  README.md               # 组件登记表，每次新增组件都需要更新

code/game/
  README.md               # 游戏登记表
  <game-id>/              # 每个游戏独立目录

docs/
  agent-orchestration/    # Agent 编排设计文档
  dashboard/spec.md       # Dashboard 设计文档

outputs/YYYY-MM-DD/
  ideas/                  # 每日玩法候选源数据
  designs/<game-id>/      # Game Design brief
  approvals/              # 已批准设计
  tests/                  # 测试报告
  videos/                 # 视频产物
  feedback/               # 用户反馈和修复 brief
  tasks/                  # dashboard 触发的任务事件
  logs/                   # Agent 日志
  manifest.json           # 当天聚合状态

scripts/
  dashboard-server.mjs    # dashboard server 入口
  dashboard/              # server 按模块拆分
  llm-*.mjs               # LLM Agent executor
  videos-*.mjs            # 视频规划、录制和描述刷新
```

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dashboard -- --port=5185` | 启动本地 dashboard |
| `npm run daily:ideas` | 生成当天玩法候选，默认 LLM 优先、规则兜底 |
| `npm run daily:ideas -- --engine rule` | 只用规则生成器 |
| `npm run daily:report` | 生成当天机器可读 summary |
| `npm run daily:run` | 运行 ideas + Coding Agent 初始 demo + video + report |
| `npm run demo:run-approved` | 基于 approval 或推荐 idea 调用 Coding Agent 生成 demo 并录制验证视频 |
| `npm run game:test -- --game <game-id>` | 运行游戏测试 |
| `npm run videos:record` | 生成每日录制计划 |
| `npm run videos:capture` | 执行视频录制 |
| `npm run videos:refresh-descriptions` | 根据事件流刷新视频描述 |
| `npm run feedback:run` | 汇总待修复反馈 |
| `npm run feedback:fix` | 运行反馈修复闭环 |
| `npm run llm:ideas` | 单独运行 LLM Idea Agent |
| `npm run llm:coding` | 单独运行 LLM Coding Agent |
| `npm run llm:testing` | 单独运行 LLM Testing Agent |

## Dashboard

Dashboard 是固定静态页面，不由 AI 每天生成。它读取 `outputs/` 下的本地 JSON 和产物文件。

当前标签页：

- `Overview`：当天设计、视频和任务概览。
- `Game Design`：查看每个游戏设计候选，支持折叠、编辑、要求调整和重新触发 demo。
- `Videos`：配置录制模块，查看每个游戏的视频分组，支持折叠和提交反馈。
- `Tasks`：查看手动触发、定时任务、当前产物状态。
- `Logs`：查看当天日志文件。

## Agent 分工

- `Idea Agent`：生成玩法候选，现阶段作为 Game Design 的来源。
- `Game Design Agent`：把候选玩法转成可审批设计 brief。
- `Coding Agent`：根据 idea/design/spec 或 feedback 修改游戏代码，负责生成初始 demo 和后续迭代。
- `Testing Agent`：基于游戏 spec 生成测试反馈，区分测试 bug feedback 和用户玩法 feedback。
- `Video Agent`：录制视频，读取游戏标准事件流判断结束，并输出视频过程描述。
- `Feedback Agent`：把用户视频反馈转成修复 brief，并触发 coding/testing/video 验证闭环。

## 游戏开发约束

- 每个游戏必须放在 `code/game/<game-id>/`。
- 可复用组件必须放在 `code/component/`。
- 游戏代码不能直接 import component 内部文件，只能通过：

```js
import { ... } from "../../component/index.js";
```

- 新增或修改 component 时，必须同步更新 `code/component/README.md`。
- 每个新游戏需要沉淀 `code/game/<game-id>/spec.md`，供 Testing Agent 生成测试用例。
- 游戏必须提供标准输出事件，让 Video Agent 判断录制是否结束。
- 游戏过程日志应能辅助 Video Agent 描述战况和筛选价值。

## 自动化部署

Codex 自动化任务会定时运行本地命令。当前建议拆成：

- 每天生成玩法候选，并自动推进推荐玩法的 Coding Agent 初始 demo 和验证视频。
- 定时检查 feedback/fix 队列并推进重型代码迭代。
- 每天按 dashboard 配置生成录制计划和视频。

更详细的部署说明见：

- `docs/agent-orchestration/modules/deployment.md`
- `docs/agent-orchestration/modules/automation-triggers.md`

## 详细文档

- 总体编排：[docs/agent-orchestration/spec.md](docs/agent-orchestration/spec.md)
- Agent 拆分：[docs/agent-orchestration/modules/agents.md](docs/agent-orchestration/modules/agents.md)
- Dashboard spec：[docs/dashboard/spec.md](docs/dashboard/spec.md)
- 组件登记：[code/component/README.md](code/component/README.md)
- 游戏登记：[code/game/README.md](code/game/README.md)

## 当前边界

- 当前主要面向 2D 游戏生产线。
- Game Design 已经成为主要工作台入口，Idea 只作为后台候选来源；默认推荐 idea 会进入 Coding Agent 生成 demo。
- LLM executor 已接入 ideas、coding、testing，但完整“新游戏从零实现”的自动 coding 链路仍在继续完善。
- 视频录制、事件流描述和反馈修复已经有 MVP 路径，但还需要更多游戏样本验证稳定性。
