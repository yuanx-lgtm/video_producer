# 历史人物小球决斗机制与扩展说明

这份文档说明当前游戏机制、代码结构，以及后续新增角色和技能时应该改哪些文件。

## 当前游戏机制

游戏是一个 720x1280 竖屏 Canvas 自动观赏战斗。每局从角色池中选出两个历史人物小球进行 1v1 决斗。

核心规则：

- 每个角色是一个带单字标识的小球，例如 `关`、`诸`、`项`。
- 角色有血量、能量、移动速度、普通碰撞伤害、小技能。
- 平时角色不会持续索敌吸引，只按当前速度运动。
- 墙体只在角色撞墙时给反作用力弹开。
- 普通碰撞会同时伤害双方，并让双方获得能量。
- 中毒状态每次造成伤害时，施毒者和中毒者双方都会获得能量。
- 能量满后进入强化状态。
- 强化状态不会释放独立大招，只强化下一次小技能。
- 哪些技能字段会被强化，由角色技能配置里的 `empoweredFields` 白名单决定。
- 任一角色血量归零，或者时间结束后血量更高者获胜。

调试参数：

- `?seed=xxx`：指定随机种子。同一个 seed 每次会选出同一组角色和相同随机过程。
- `?p1=guan-yu&p2=xiang-yu`：强制指定双方角色。
- 角色也可以用单字指定，例如 `?p1=关&p2=项`。
- `?duration=45`：指定时长，范围会被限制在 45-60 秒。

## 代码结构

```text
code/game/historical-ball-duel/
  main.js                    # 游戏启动、主循环、移动、碰撞、血量、能量、结算、遥测
  renderer.js                # Canvas 渲染，包括场地、小球、HUD、特效、结算画面
  skill-scheduler.js         # 技能生命周期调度，包括排队、前摇、冷却、强化消耗
  game-rules.js              # 全局规则，例如血量、能量、强化倍率、普通碰撞
  character-registry.js      # 角色注册表
  characters.js              # 兼容旧入口，转发 registry 导出
  characters/
    guan-yu.js               # 关羽配置
    zhuge-liang.js           # 诸葛亮配置
    xiang-yu.js              # 项羽配置
    skill-factory.js         # 技能配置工厂，负责强化字段计算
  skills/
    handlers.js              # 技能行为和技能绘制
    chase-scheduler.js       # 关羽这类先追击再释放技能的特殊调度
  audio.js
  index.html
  styles.css
  spec.md
```

当前边界：

- 角色文件只写角色数值和技能参数。
- `skill-factory.js` 只处理技能定义和强化字段。
- `skill-scheduler.js` 写通用技能生命周期，不写具体技能效果。
- `skills/chase-scheduler.js` 写特殊技能调度，不塞回 `main.js`。
- `skills/handlers.js` 写技能的执行、持续更新、视觉预警绘制。
- `renderer.js` 写画面呈现，不修改战斗规则。
- `main.js` 不应该再出现具体角色名逻辑。

## 当前角色

### 关羽

文件：`characters/guan-yu.js`

定位：近身挥砍 + 技能追击。

机制：

- 如果敌人在技能范围内，直接圆形挥砍。
- 如果敌人不在范围内，但距离满足 `castChase.triggerDistance`，则技能进入追击。
- 追击期间加速靠近敌人。
- 追到挥砍范围内后出刀。
- 追击期间造成的伤害会乘以 `castChase.attackMultiplier`，当前为 `0.5`。
- 强化状态强化 `damage` 和 `radius`。
- 挥砍命中会击退敌人。

关键配置：

```js
skill: createSkill({
  kind: "slash",
  range: 132,
  castRangePadding: 38,
  base: {
    damage: 24,
    knockback: 138,
    radius: 132,
  },
  empoweredFields: ["damage", "radius"],
  castChase: {
    triggerDistance: 170,
    duration: 2,
    cooldown: 4.8,
    speedMultiplier: 1.35,
    attackMultiplier: 0.5,
  },
})
```

### 诸葛亮

文件：`characters/zhuge-liang.js`

定位：八卦阵吸附 + 分段伤害。

机制：

- 释放一个持续约 2 秒的八卦阵。
- 阵内目标会被吸向中心。
- 每 `tickInterval` 秒造成一次伤害，当前为 `0.6` 秒。
- 强化状态强化 `damage` 和 `radius`。
- 吸力 `pullStrength` 当前不随强化变化，但基础吸附强度较高，用来体现控制型角色定位。

关键配置：

```js
skill: createSkill({
  kind: "bagua",
  activeMs: 2000,
  base: {
    damage: 8,
    pullStrength: 520,
    radius: 154,
    tickInterval: 0.6,
  },
  empoweredFields: ["damage", "radius"],
})
```

### 项羽

文件：`characters/xiang-yu.js`

定位：顶撞击退 + 墙撞追加伤害。

机制：

- 技能释放时会先向目标方向冲刺。
- 命中敌人后造成伤害和强击退。
- 如果把敌人顶到墙边，触发墙撞伤害。

关键配置：

```js
skill: createSkill({
  kind: "charge",
  base: {
    damage: 14,
    chargeSpeed: 430,
    knockback: 176,
    wallBonusDamage: 8,
  },
})
```

### 荆轲

文件：`characters/jing-ke.js`

定位：常驻弱点区 + 突进刺杀。

机制：

- 只要荆轲在场且对手存活，对手身上会常驻一个扇形受击区域。
- 荆轲普通状态释放技能时会进入短暂爆发追击。
- 荆轲造成普通碰撞或技能伤害时，如果荆轲相对敌人的位置落在受击区域内，伤害乘以 `zoneHitMultiplier`，当前为 `2`。
- 荆轲刺杀技能没有命中受击区域时，伤害乘以 `zoneMissMultiplier`，当前为 `0.8`。
- 普通碰撞或其他技能没有命中受击区域时，不会受到额外伤害惩罚。
- 命中受击区域后，区域会立即消失。
- 消失后等待 `hitZoneRefreshDelay` 秒重新随机刷新，当前为 `1` 秒。
- 荆轲强化释放技能时会跳过前摇，直接瞬移到敌人受击区域方向并触发刺杀特效。
- 荆轲强化刺杀会强制按命中受击区域结算，并在命中后进入同样的刷新流程。
- 荆轲的追击逻辑由 `assassin` skill handler 负责，不再额外配置通用 `castChase`。

关键配置：

```js
skill: createSkill({
  kind: "assassin",
  base: {
    baseDamage: 24,
    radius: 112,
    hitZoneArc: Math.PI * 2 / 3,
    hitZoneRefreshDelay: 1,
    zoneHitMultiplier: 2,
    zoneMissMultiplier: 0.8,
    chaseDuration: 1.35,
    chaseSpeedMultiplier: 1.72,
  },
  empoweredBase: {
    baseDamage: 31,
    radius: 148,
    forceZoneHit: true,
    blinkExecution: true,
  },
})
```

## 新增角色流程

### 1. 新建角色文件

在 `characters/` 下新建文件，例如：

```text
characters/cao-cao.js
```

推荐模板：

```js
import { DUEL_RULES } from "../game-rules.js";
import { createSkill } from "./skill-factory.js";

export default Object.freeze({
  id: "cao-cao",
  name: "Cao Cao",
  displayName: "曹操",
  dynasty: "Three Kingdoms",
  label: "曹",
  color: "#3f4f67",
  accentColor: "#d8c27a",
  maxHealth: DUEL_RULES.maxHealth,
  maxEnergy: DUEL_RULES.maxEnergy,
  radius: 42,
  movement: Object.freeze({
    speed: 200,
    turnRate: 0.1,
    aggression: 0.7,
  }),
  collision: Object.freeze({
    damage: DUEL_RULES.collisionDamage,
    energyGain: DUEL_RULES.collisionEnergyGain,
    knockback: 72,
  }),
  skill: createSkill({
    id: "example-skill",
    kind: "slash",
    name: "Example Skill",
    shortName: "Skill",
    description: "Describe what the skill does.",
    cooldownMs: 6000,
    range: 140,
    castRangePadding: 40,
    windupMs: 420,
    activeMs: 300,
    base: {
      damage: 18,
      radius: 140,
      knockback: 100,
    },
    empoweredFields: ["damage", "radius"],
    targeting: {
      type: "area",
      requiresLineOfSight: false,
    },
    telegraph: {
      shape: "circle",
      color: "#d8c27a",
      pulseCount: 2,
    },
    feedback: {
      hitEffect: "burst",
      screenShake: 0.1,
      empoweredScale: 2.5,
    },
    event: "skill:cao-cao:example-skill",
  }),
});
```

### 2. 注册角色

编辑 `character-registry.js`：

```js
import caoCao from "./characters/cao-cao.js";

export const CHARACTER_IDS = Object.freeze([
  "guan-yu",
  "zhuge-liang",
  "xiang-yu",
  "cao-cao",
]);

export const CHARACTERS = Object.freeze({
  [guanYu.id]: guanYu,
  [zhugeLiang.id]: zhugeLiang,
  [xiangYu.id]: xiangYu,
  [caoCao.id]: caoCao,
});
```

### 3. 选择技能类型

如果新角色能复用现有技能行为，直接把 `kind` 设为现有类型：

- `slash`：范围挥砍，适合近身爆发。
- `bagua`：持续区域吸附 + tick 伤害。
- `charge`：直线顶撞 + 墙撞。

如果新技能是全新机制，需要扩展 `skills/handlers.js`。

## 新增技能类型流程

### 1. 在角色技能里声明新 kind

例如：

```js
skill: createSkill({
  id: "command-mark",
  kind: "command",
  ...
})
```

### 2. 在 `skills/handlers.js` 增加 handler

每个 handler 可以按需要实现这些方法：

```js
command: Object.freeze({
  onQueue({ state, skill, runtime }) {
    // 技能进入队列时执行，例如预冲刺、预生成特效
  },

  resolve({ state, skill, audio, runtime }) {
    // windup 结束后执行技能主效果
  },

  update({ state, skill, dt, runtime }) {
    // 技能持续期间每帧执行，例如吸附、dot、区域控制
  },

  draw(context, skill, progress) {
    // 绘制技能预警或持续表现
  },
})
```

`runtime` 提供主循环能力：

- `createEffect(type, x, y, duration, color, radius, extra)`
- `damageFighter(state, target, amount, source, reason, options)`
- `gainEnergy(state, fighter, amount)`
- `impulseAway(target, origin, amount)`
- `emit(state, type, payload, options)`

新增技能时，优先把行为放进 handler，不要把新技能分支写回 `main.js`。

## 强化规则

全局强化倍率在 `game-rules.js`：

```js
empoweredSkillMultiplier: 2.5
```

每个技能通过 `empoweredFields` 决定哪些字段会被强化：

```js
empoweredFields: ["damage", "radius"]
```

不要把 `tickInterval`、`activeMs`、`cooldownMs` 这类节奏字段默认放进强化，除非明确需要。

如果某个技能需要完全自定义强化值，可以用 `empoweredBase`：

```js
empoweredBase: {
  damage: 30,
  radius: 220,
}
```

`empoweredBase` 会覆盖 `empoweredFields`。

## 调试建议

强制测试某两个角色：

```text
code/game/historical-ball-duel/index.html?p1=guan-yu&p2=xiang-yu
```

换 seed 看不同随机局：

```text
code/game/historical-ball-duel/index.html?seed=seed-1
```

运行自动测试：

```bash
npm run game:test -- --game historical-ball-duel --date 2026-06-01
```

注意：同一个 seed 每次都会得到相同选角和相同随机过程。如果默认 seed 一直没有抽到某个角色，不代表角色池里没有它。

## 维护原则

- 调角色血量、速度、技能伤害，优先改对应 `characters/<role>.js`。
- 加角色时必须注册到 `character-registry.js`。
- 加新技能行为时，优先改 `skills/handlers.js`。
- 不要在 `main.js` 写具体角色名判断。
- 不要在 `main.js` 新增大量 `if (skill.type === "...")` 分支。
- `main.js` 应只负责调度、碰撞、能量、血量、结算和通用渲染。
