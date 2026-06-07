# 模板生命周期

模板状态分为四级：

```text
idea
  -> candidate
  -> reviewed
  -> stable
```

## idea

Idea Agent 生成的玩法候选。

特点：

- 没有代码。
- 只存在于 idea report。
- 需要用户批准。

## candidate

用户批准后生成的可运行 demo。

特点：

- 有代码。
- 可以预览。
- 不进入每日稳定生产。
- 需要人工审查。

## reviewed

用户看过 demo，认为方向可继续。

特点：

- 可以小批量测试。
- 可以进入后续打磨。
- 仍不默认进入每日 10 条。

## stable

已经确认适合稳定批量生产的模板。

特点：

- 可以被 Video Agent 调用。
- 支持参数生成。
- 支持录制。
- 有基础测试和 smoke record。

状态变更必须显式记录，不能由 Agent 自动把 candidate 升级为 stable。
