# 磁刃吸附乱斗

`magnet-blade-duel` 是一个 720x1280 竖屏 Canvas 自动对战游戏。核心体验是：两个角色像弹球一样在方形竞技场内反弹，争夺场上刷新的中立刀片，用短时构筑制造伤害、追踪、闪现贴脸和出界翻盘。

## 核心机制

### 场地和运动

- 场地是方形竞技场，由 `createSquareArena()` 创建，由 `drawSquareArena()` 渲染。
- 角色出生时只有初始位置、初始速度和初始运动方向。
- 角色不会主动寻路、追刀或追人。
- 角色运动只会被这些事件改变：
  - 撞到方形边界；
  - 和对手发生身体碰撞；
  - 被刀片或飞刃命中；
  - 捕获闪现刃后触发瞬移。

### 中立刀片

- 场上刷新的是灰色中立刀片，刷新逻辑在 `simulation.js` 的 `spawnNeutralBlade()`。
- 角色碰到中立刀片后会触发捕获。
- 普通刀片会染成角色颜色、加入环绕队列，并开始独立倒计时。
- 闪现刃是即时刀片，捕获后立刻触发效果，不进入环绕队列。
- 同一角色最多携带 `MAX_BLADES` 片环绕刀片，当前为 5。

### 胜负

- 默认终局是任一角色生命值归零。
- `崩界刃` 可以制造特殊终局：命中后把对手推出方形边界，触发 `rupture-ringout`。
- 时间到仍未分胜负时，根据剩余生命值决定胜者；生命相同则比较携带刀片数。

## 当前刀片

刀片定义放在 `blades/` 目录，每种刀片一个文件。

| 类型 | 文件 | 作用 |
| --- | --- | --- |
| 护刃 | `blades/guard.js` | 低伤害、低击退，主要提供减伤和稳定环绕视觉。 |
| 重刃 | `blades/heavy.js` | 高伤害、高击退，用于制造明显扣血和边界压迫。 |
| 追踪刃 | `blades/seeker.js` | 捕获后可发射短寿命追踪飞刃，制造远程打断。 |
| 闪现刃 | `blades/blink.js` | 即时刀片。捕获后角色闪现到对手面前；后期刷新概率明显更高。 |
| 崩界刃 | `blades/rupture.js` | 高危翻盘刀片。任一方低于 35 生命后解锁，近距离命中后可能把对手推出场外。 |

## 主要文件

- `main.js`：游戏入口，只负责初始化、帧循环和录屏协议。
- `state.js`：创建初始状态、方形场地和双方角色。
- `simulation.js`：主模拟逻辑，包括移动、墙体反弹、刷刀、捕获、过期和终局。
- `combat.js`：刀片命中、追踪飞刃、伤害、击退和崩界判定。
- `rendering.js`：场地、角色、刀片、HUD、图例和结算画面渲染。
- `telemetry.js`：录屏所需的 `__GAME_TELEMETRY__`、`__GAME_READY__`、`__GAME_COMPLETE__` 和 `getGameSnapshot()`。
- `config.js`：画布尺寸、最大刀片数、图例顺序等全局配置。
- `blades/index.js`：刀片注册表和刷新顺序。

## 新增刀片流程

### 1. 新建刀片文件

在 `blades/` 下新增一个文件，例如：

```js
export const freezeBlade = {
  type: "freeze",
  label: "冻结刃",
  shortLabel: "冻结",
  description: "短暂减速",
  color: "#7dd3fc",
  damage: 4,
  knockback: 60,
  deflect: 0,
  recoil: 8,
  cooldown: 0.8,
  duration: [5, 7],
  weight: 0.12,
  visual: {
    shape: "guard",
    legendLabel: "冻结",
    legendNote: "短暂减速",
    neutralColor: "#8c949d",
    orbitScale: 1,
  },
};
```

### 2. 注册刀片

在 `blades/index.js` 中导入并加入 `BLADE_ORDER` 和 `BLADE_TYPES`：

```js
import { freezeBlade } from "./freeze.js";

export const BLADE_ORDER = ["guard", "heavy", "seeker", "blink", "freeze", "rupture"];

export const BLADE_TYPES = Object.freeze({
  guard: Object.freeze(guardBlade),
  heavy: Object.freeze(heavyBlade),
  seeker: Object.freeze(seekerBlade),
  blink: Object.freeze(blinkBlade),
  freeze: Object.freeze(freezeBlade),
  rupture: Object.freeze(ruptureBlade),
});
```

`BLADE_ORDER` 同时影响底部图例显示顺序。

### 3. 选择机制类型

普通环绕刀片不需要额外逻辑，只要提供数值即可：

- `damage`：命中扣血。
- `knockback`：命中击退。
- `deflect`：命中方向偏转量。
- `recoil`：攻击者受到的反冲。
- `cooldown`：同一刀片再次命中的冷却。
- `duration`：捕获后的存活时间范围。
- `weight`：基础刷新权重。

如果是即时刀片，参考 `blades/blink.js`：

```js
instant: true
```

然后在 `simulation.js` 的 `captureBlade()` 中增加对应分支，例如 `triggerFreezeBlade()`。

如果是远程刀片，参考 `blades/seeker.js`：

```js
ranged: true,
range: 292,
projectileSpeed: 560,
```

远程刀片会被 `combat.js` 的 `processOrbitHits()` 发射为 projectile。

### 4. 后期概率

如果刀片需要在游戏后期更常出现，添加：

```js
weight: 0.08,
lateWeight: 0.3,
lateGameStartsAt: 0.55,
```

`characters.js` 的 `pickBladeType()` 会根据 `elapsed / duration` 在 `weight` 和 `lateWeight` 之间插值。

### 5. 渲染形态

`visual.shape` 决定刀片轮廓。当前共享渲染支持：

- `guard`
- `heavy`
- `seeker`
- `blink`
- `rupture`

如果需要全新形状，需要在 `code/component/ui/magnet-blade/index.js` 的 `drawSpinningBlade()` 中补一个 `shape` 分支，并同步更新 `code/component/README.md`。

### 6. 验证

每次新增或修改刀片后至少运行：

```bash
npm run game:test -- --game magnet-blade-duel
```

如果改了运行时逻辑，建议再用浏览器打开：

```text
code/game/magnet-blade-duel/index.html?seed=test&duration=10
```

确认页面能启动、刀片能刷新、telemetry 中能看到相关事件。
