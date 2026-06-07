# Token 预算策略

## 总原则

- 未经批准不启动 Coding Agent。
- Idea Agent 每天低成本运行。
- Video Agent 主要跑脚本，尽量少推理。
- Code Agent 组只在批准后运行。
- Testing Agent 反馈给 Coding Agent 的 `test_feedback` 有轮次上限。
- 汇报默认摘要，详细日志写文件。

## 建议预算

```text
Idea Agent:
  reasoning: low/medium
  output: 3-5 ideas
  token budget: low

Coding Agent:
  reasoning: medium/high
  trigger: approval only
  token budget: medium/high
  executor: codex exec via npm run llm:coding

Testing Agent:
  reasoning: low/medium
  trigger: after coding
  token budget: low/medium
  max test feedback rounds: 5
  executor: codex exec via npm run llm:testing

Preview Recording Agent:
  reasoning: low
  token budget: low

Video Agent:
  reasoning: low
  token budget: low
```

## Token 防爆机制

当出现以下情况时停止自动迭代：

- test_feedback 已达到 5 轮。
- LLM Coding Agent executor 失败或超时。
- 同一错误连续出现 2 次。
- build 系统或依赖安装失败。
- 录制链路环境不可用。
- 单个 demo 实现明显超出 brief。
- 当日总 token 预算超过上限。

停止后输出：

```text
status: blocked
reason: ...
last_successful_step: ...
recommended_next_action: ...
```
