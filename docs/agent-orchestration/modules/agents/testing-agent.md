# Testing Agent

## 职责

- 读取 `code/game/<game-id>/spec.md`。
- 根据 spec 生成测试用例。
- 验证 Coding Agent 的产物是否符合 spec。
- 执行静态检查、构建检查和 demo smoke test。
- 验证 canvas 是否正常渲染。
- 验证同 seed 的稳定性。
- 生成测试报告和 `test_feedback`。
- 通过 LLM Testing Agent 做语义/spec 层面的代码审查和测试反馈。

## 输入

- `code/game/<game-id>/spec.md`
- Coding Agent changed files。
- 组件公共入口 `code/component/index.js`。
- 录制协议：`window.__GAME_READY__`、`window.__GAME_COMPLETE__`、`window.__GAME_TELEMETRY__`、`window.getGameSnapshot()`。

## 输出

```text
outputs/YYYY-MM-DD/tests/<game-id>/test-cases.json
outputs/YYYY-MM-DD/tests/<game-id>/report.md
outputs/YYYY-MM-DD/tests/<game-id>/llm-testing-result.json
outputs/YYYY-MM-DD/tests/<game-id>/llm-testing-report.md
outputs/YYYY-MM-DD/test-feedback/<game-id>/round-<n>.json
outputs/YYYY-MM-DD/logs/testing-agent.log
```

`test_feedback` 是 Testing Agent 给 Coding Agent 的 bug 反馈，必须和用户在视频卡片里提交的 `user_feedback` 区分：

- `user_feedback`：玩法、体验、节奏、视觉建议，路径为 `outputs/YYYY-MM-DD/feedback/`。
- `test_feedback`：实现不符合 spec、接口缺失、测试失败，路径为 `outputs/YYYY-MM-DD/test-feedback/`。

## 建议检查项

```text
npm run lint
npm run typecheck
npm run build
npm run test
npm run llm:testing -- --game <id> --video <video-id> --round <n>
npm run game:test -- --game <id>
npm run preview-template -- --template <id>
npm run smoke-record -- --template <id> --duration 5
```

MVP 可根据项目成熟度逐步补齐命令。早期至少需要：

- build 通过。
- demo 页面能启动。
- canvas 非空。
- seed/params 能注入。
- 5 秒 smoke recording 成功。
- telemetry 和结束状态符合录制协议。
- spec 中的结束条件、随机参数、验收条件都有对应测试用例。

## 测试反馈循环

```text
Game Design Agent
  -> 写入 code/game/<game-id>/spec.md
  -> Coding Agent 实现
  -> LLM Testing Agent 做 spec/feedback 语义验证
  -> deterministic Testing Agent 生成 test-cases.json 并执行硬检查
  -> pass: 进入 Preview Recording Agent
  -> fail: 写入 test_feedback 给 Coding Agent
  -> Coding Agent 按 test_feedback 修复
  -> Testing Agent 重新执行
```

限制：

- `test_feedback` 最多 5 轮。
- 第 5 轮仍失败时，demo 标记 `blocked`。
- blocked 必须保存最后一轮报告、失败日志、复现命令和建议排查方向。
- Testing Agent 不直接修改游戏功能代码。
- LLM Testing Agent 不修改游戏代码，只允许写 `outputs/` 下测试结果和 `test_feedback`。

## 约束

- 默认不写功能代码。
- 只在必要时写测试文件或测试夹具。
- 输出问题必须包含复现命令、日志摘要和建议修复方向。
- 不能把 `test_feedback` 写入用户反馈目录。

## LLM Executor

Testing Agent 的 LLM 执行入口是：

```text
npm run llm:testing -- --game <game-id> --video <video-id> --round <n> --date <YYYY-MM-DD>
```

当前实现由 `scripts/agents/llm-testing-agent.mjs` 调用 `codex exec` 非交互式执行。它读取：

- `outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>.json`
- `code/game/<game-id>/spec.md`
- `outputs/YYYY-MM-DD/designs/<game-id>/design-brief.json`
- `outputs/YYYY-MM-DD/feedback/<game-id>/<video-id>-llm-coding-report.md`
- `outputs/YYYY-MM-DD/tests/<game-id>/report.md`
- `code/game/<game-id>/` 下的实现文件

它必须写出结构化结果：

```text
outputs/YYYY-MM-DD/tests/<game-id>/llm-testing-result.json
outputs/YYYY-MM-DD/tests/<game-id>/llm-testing-report.md
```

如果结果为 `failed`，wrapper 会生成：

```text
outputs/YYYY-MM-DD/test-feedback/<game-id>/round-<n>.json
```
