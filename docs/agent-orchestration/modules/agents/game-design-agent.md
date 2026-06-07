# Game Design Agent

## 职责

- 在用户 approve idea 之后，先自动生成可审批的具体游戏设计草案。
- 把抽象 idea 转换成可实现的 game design brief。
- 明确核心规则、结束条件、参数范围、镜头节奏、视觉反馈和组件边界。
- 在用户通过 dashboard 确认设计前，不允许进入 Coding Agent。
- 用户确认后，把设计沉淀为对应游戏目录下的稳定 spec。

## 输入

- approved idea。
- idea 的 `coreRule`、`endCondition`、`visualHook`、`satisfyingPoint`。
- 已有 `code/component/` 组件登记表。
- 已有 `code/game/` 游戏登记表。
- 用户在 dashboard 中对玩法、风格、时长和随机性的修改或审批意见。

## 异步审批方式

自动化任务不做实时聊天式问答。`demo:run-approved` 发现 approved idea 后：

1. 如果缺少 design brief，自动生成 `design_pending_review` 草案。
2. 草案写入 `outputs/YYYY-MM-DD/designs/<game-id>/design-brief.json` 和 `.md`。
3. dashboard 的 `Game Design` 标签页展示草案。
4. 用户可以 `Edit Design`、`Request Changes` 或 `Approve Design`。
5. 只有 `Approve Design` 后，状态才变为 `design_ready`，后续 Coding Agent 才能继续。

## 设计内容

Game Design Agent 至少需要确认：

- 观看目标：观众要在前 3 秒理解什么。
- 核心规则：游戏每一轮如何推进。
- 结束条件：胜负、到达终点、清屏、时间耗尽或结算动画。
- 时长：60 秒、90 秒或 120 秒。
- 随机性：哪些参数随机，哪些必须稳定。
- 视觉反馈：碰撞、粒子、缩放、爆发、颜色变化、结算反馈。
- 镜头和构图：竖屏画布中主体如何移动和收尾。
- 组件拆分：哪些能力进 `code/component/`，哪些留在 `code/game/<game-id>/`。
- MVP 限制：第一版不做哪些内容。

## 输出

```ts
type GameDesignBrief = {
  ideaId: string;
  gameId: string;
  title: string;
  status: "design_pending_review" | "design_changes_requested" | "design_ready";
  durationSec: number;
  coreRule: string;
  endCondition: string;
  viewerHook: string;
  satisfyingPoint: string;
  randomParameters: string[];
  fixedParameters: string[];
  visualFeedback: string[];
  cameraPlan: string;
  componentPlan: {
    reusableComponents: string[];
    gameLocalLogic: string[];
  };
  acceptanceCriteria: string[];
  userReview?: {
    required: boolean;
    note: string;
  };
};
```

## 约束

- 不写代码。
- 不直接调用 Coding Agent。
- 自动化场景下不阻塞等待实时对话，先生成默认草案。
- 用户需要改设计时，通过 dashboard 修改字段或提交 request changes。
- 必须等用户确认 design brief 后，Code Orchestrator 才能进入 Coding Agent。

## 产物

建议路径：

```text
outputs/YYYY-MM-DD/designs/<game-id>/design-brief.json
outputs/YYYY-MM-DD/designs/<game-id>/design-brief.md
code/game/<game-id>/spec.md
```

`code/game/<game-id>/spec.md` 是 Testing Agent 生成测试用例的唯一稳定输入。它必须包含：

- 游戏目标和核心规则。
- 结束条件。
- 随机参数和固定参数。
- 必须暴露的录制协议。
- 可测试的验收标准。
- 不在 MVP 范围内的内容。

如果 spec 缺失，Code Orchestrator 不允许进入 Coding Agent。
