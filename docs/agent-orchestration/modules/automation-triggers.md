# 自动化触发

MVP 阶段先拆成三个可手动调用命令：

```text
npm run daily:ideas
npm run daily:produce -- --count 10
npm run daily:report
```

批准后调用：

```text
npm run demo:design -- --idea <idea-id>
npm run demo:implement -- --idea <idea-id>
npm run demo:test -- --template <template-id>
npm run demo:preview -- --template <template-id>
```

稳定后再接入自动化：

- 每天上午自动运行 `daily:ideas`。
- 每天固定时间自动运行 `daily:produce`。
- 用户批准后手动或半自动运行 demo 实现链路。

## 聚合命令

建议提供：

```text
npm run daily:run
```

内部按顺序执行：

```text
npm run daily:ideas
npm run daily:produce -- --count 10
npm run daily:report
```

同时保留独立命令，便于重跑和调试：

```text
npm run daily:ideas
npm run daily:produce -- --count 10
npm run daily:report
npm run demo:run-approved
npm run llm:ideas -- --date <date> --count 5
npm run llm:coding -- --game <game-id> --video <video-id>
npm run llm:testing -- --game <game-id> --video <video-id> --round <n>
npm run game:test -- --game <game-id>
npm run videos:record
npm run feedback:run
npm run feedback:fix
```

## demo:run-approved

行为：

1. 检查当天 `outputs/YYYY-MM-DD/approvals/approval.json` 是否存在。
2. 如果不存在，直接退出，状态为 no-op。
3. 如果存在并且未处理，启动 Code Orchestrator。
4. 如果 approval 已处理，直接退出，避免重复实现。
5. 如果还没有 design brief，Game Design Agent 自动生成 `design_pending_review` 草案并停止。
6. 用户在 dashboard 的 `Game Design` 标签页批准、修改或要求调整草案。
7. design brief 状态变为 `design_ready` 后，进入实现链路。
7. 将 demo 状态写入当天 manifest。

当前 MVP 的 `demo:run-approved` 脚本负责机械化推进和校验：

- 读取 approval。
- 检查 `design-brief.json` 是否存在；不存在则根据 approved idea 自动生成待审批草案。
- 如果 design brief 不是 `design_ready`，更新 manifest 后 no-op，等待 dashboard 审批。
- 检查对应 `code/game/<game-id>/` 是否存在。
- 执行基础 JavaScript 语法检查。
- 检查 game 是否只通过 `code/component/index.js` 依赖组件。
- 检查 `code/game/<game-id>/spec.md` 是否存在。
- 调用 Testing Agent 生成测试用例并执行基础测试。
- 写入 `outputs/YYYY-MM-DD/demos/<game-id>/report.md`。
- 更新 manifest 中的 approval processed 状态和 demo 状态。

批准操作必须落到文件中，而不是只存在聊天上下文里。详细部署策略见 [deployment.md](./deployment.md)。

## daily:ideas

行为：

1. 默认调用 LLM Idea Agent executor。
2. executor 通过 `codex exec` 读取组件目录、已有游戏、最近 idea 历史和约束文档。
3. LLM 只产出结构化玩法候选，不写代码。
4. `daily-ideas.mjs` 校验 `id`、核心玩法、结束条件、随机性、复用组件、难度和生产适配度。
5. 校验通过后写入 `outputs/YYYY-MM-DD/ideas/ideas.json` 和 `ideas.md`，dashboard 继续读取固定文件。
6. 如果 LLM 执行失败或输出不合法，默认使用规则生成器兜底，避免每日自动流中断。
7. 调试时可用 `npm run daily:ideas -- --no-fallback` 让 LLM 失败直接暴露。

可选模式：

```text
npm run daily:ideas
npm run daily:ideas -- --engine rule
npm run llm:ideas -- --date <date> --count 5
```

## videos:record

行为：

1. 读取当天 `outputs/YYYY-MM-DD/video-recording-config.json`。
2. 如果配置不存在，扫描 `code/game/*`，选择最近修改的 3 个 game。
3. 根据 `countPerGame` 和 `durationSec` 生成录制任务。
4. MVP 阶段先做 game 页面存在性检查和任务规划，不直接生成 MP4。
5. 写入 `outputs/YYYY-MM-DD/video-recording-plan.json`。
6. 更新 manifest 的 `production` 状态。

后续接入 Playwright/FFmpeg 后，`videos:record` 会从 `queued` 任务继续推进到真实录制、封面截取和 BGM 合成。

## feedback:run

行为：

1. 读取当天 `outputs/YYYY-MM-DD/feedback/` 下的用户视频反馈。
2. 找出状态为 `fix_requested` 的反馈。
3. 为 Code Orchestrator 生成 `fix-queue.md` 和 `fix-queue.json`。
4. 更新 manifest 的 `feedback` 摘要。
5. 后续由 Code Orchestrator 根据反馈类型分流：
   - 轻量参数、视觉、节奏问题直接进入 Coding Agent。
   - 核心规则、结束条件、胜负逻辑变更先进入 Game Design Agent。
   - 测试失败生成 `test_feedback` 给 Coding Agent，最多 5 轮。

dashboard 的视频卡片提供两个入口：

- `Save feedback`：只保存用户看完视频后的建议。
- `Start fix`：把该建议升级为 `fix_requested`，并生成单条 fix brief。

## feedback:fix

行为：

1. 先运行 `feedback:run` 刷新 fix queue。
2. 对每条 `fix_requested` 调用 LLM Coding Agent executor。
3. executor 通过 `codex exec` 读取反馈、spec、design brief、测试报告并修改代码。
4. Coding 完成后运行 `llm:testing` 做语义/spec 层验证。
5. LLM Testing Agent 通过后运行 `game:test` 做确定性硬检查。
6. 如果任一测试失败，Testing Agent 写入 `test_feedback`，再回到 LLM Coding Agent。
7. `test_feedback` 最多 5 轮。
8. 测试通过后生成一条 feedback validation 视频。
9. 将反馈状态更新为 `fixed_ready_for_review`。

dashboard 的 `Start fix` 必须触发 `feedback:fix`，而不是只创建队列。

## game:test

行为：

1. 读取 `code/game/<game-id>/spec.md`。
2. 根据 spec 生成 `outputs/YYYY-MM-DD/tests/<game-id>/test-cases.json`。
3. 执行基础检查：游戏文件存在、JS 语法、组件依赖边界、录制协议、telemetry 入口。
4. 通过后写入 `outputs/YYYY-MM-DD/tests/<game-id>/report.md`。
5. 失败时写入 `outputs/YYYY-MM-DD/test-feedback/<game-id>/round-<n>.json`。
6. `test_feedback` 最多 5 轮；超过后 demo 进入 blocked。

## Task Visibility

dashboard 需要展示“当前是否真的触发了任务”和“后续有哪些任务”。

任务状态来源：

- `outputs/YYYY-MM-DD/tasks/task-events.json`：用户在 dashboard 中触发的任务事件，例如 approve、保存录制配置、start fix。
- `outputs/YYYY-MM-DD/manifest.json`：当天已经完成或进入某个阶段的状态。
- `$CODEX_HOME/automations/*/automation.toml`：自动化任务的下一次预计触发时间。

任务状态字段：

- `running`：任务正在执行。
- `queued`：用户已触发，等待对应 Agent 或自动化拾取。
- `scheduled`：来自自动化配置的未来任务。
- `completed`：manifest 已有对应产物。
- `failed` / `blocked`：任务失败或需要人工补充信息。

估时只作为 dashboard 辅助判断，不作为 SLA。长耗时任务需要在完成后用 manifest 和 logs 覆盖真实状态。
