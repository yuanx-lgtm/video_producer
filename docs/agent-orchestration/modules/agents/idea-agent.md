# Idea Agent

## 职责

- 每天生成 3-5 个解压向游戏玩法候选。
- 参考已有模板池，避免重复 idea。
- 标注每个 idea 的实现难度和复用组件。
- 推荐一个优先尝试的 idea。
- 输出结构化 `ideas.json` 和可读 Markdown 摘要。

## 执行方式

`daily:ideas` 现在默认走 LLM Idea Agent：

```text
npm run daily:ideas
```

内部流程：

1. `daily-ideas.mjs` 调用 `llm-idea-agent.mjs`。
2. `llm-idea-agent.mjs` 通过 `codex exec` 读取组件文档、已有游戏和最近 idea 历史。
3. LLM 写入 `outputs/YYYY-MM-DD/ideas/llm-ideas-result.json` 和 `llm-ideas-report.md`。
4. `daily-ideas.mjs` 校验结构和必填字段。
5. 校验通过后同步写入 dashboard 使用的 `ideas.json` / `ideas.md`。
6. 如果 LLM 失败，默认回退到规则生成器，保证每日自动流不断。

可单独调试 LLM Agent：

```text
npm run llm:ideas -- --date YYYY-MM-DD --count 5
```

可强制使用规则生成器：

```text
npm run daily:ideas -- --engine rule
```

## 输入

- 当前模板列表。
- 最近 idea 历史。
- 用户偏好。
- 可复用组件列表。
- 可选的数据分析摘要。

## 输出字段

```ts
type IdeaCandidate = {
  id: string;
  title: string;
  coreRule: string;
  endCondition: string;
  visualHook: string;
  satisfyingPoint: string;
  randomness: string[];
  reusableComponents: string[];
  estimatedDifficulty: "low" | "medium" | "high";
  estimatedTokenCost: "low" | "medium" | "high";
  productionFit: "low" | "medium" | "high";
  risk: string;
};
```

## 约束

- 不写代码。
- 不生成完整实现方案。
- 必须描述游戏结束条件，例如胜负、清屏、到达终点、时间耗尽或结算动画。
- 每个 idea 控制在 150-250 字。
- 每天最多 5 个候选。
- 输出必须结构化，方便后续审批和追踪。
- LLM 只允许写入当天 `outputs/YYYY-MM-DD/ideas/` 下的 idea 结果和报告。
- `daily:ideas -- --no-fallback` 可用于 CI/调试场景，让 LLM 失败直接暴露为失败。
