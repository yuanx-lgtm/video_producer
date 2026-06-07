# 历史人物小球决斗 Spec

- Game: `historical-ball-duel`
- Source design: `outputs/2026-06-01/designs/historical-ball-duel/idea-design.md`
- Duration: 60 seconds

## Design Markdown

--- design: historical-ball-duel
Title: 历史人物小球决斗
Status: design_ready
Duration: 60

Core Rule:
两个历史人物抽象小球在竖屏圆角竞技场中自动 1v1 决斗。角色用单字标识，拥有血量、普通碰撞、小技能和能量槽。普通碰撞会同时伤害双方并让双方获得能量；小技能命中会造成角色特色效果。能量满后不释放独立大招，而是强化下一次小技能，核心数值变为原来的 2.5 倍。

End Condition:
任一角色血量归零后立即结算，胜者触发扩散光圈和短暂停顿；若 45-60 秒时间上限内未分出胜负，则剩余血量更高者获胜。结束时输出 game:end 事件。

Viewer Hook:
观众可以快速看懂“关”“诸”“项”等单字角色，并通过圆形挥砍、八卦吸附、霸王顶墙等技能表现分辨身份。能量满后的强化小技能提供中后段爆点。

Satisfying Point:
近身挥砍命中、八卦阵吸住敌人、项羽把敌人顶到墙边，以及强化技能的 2.5 倍效果，构成清晰的短视频爽点和反转机会。

Camera Plan:
固定竖屏镜头，竞技场始终处于安全区域内；关键技能命中、顶墙和强化技能可以使用轻微屏幕震动或缩放，但不改变录屏画幅。

Random Parameters:
- 每局从关羽、诸葛亮、项羽中选择或随机两名角色
- 初始站位、移动扰动和技能释放时机在同 seed 下可复现
- 普通碰撞伤害、小技能冷却和能量获取可在推荐范围内轻微随机

Fixed Parameters:
- 720x1280 竖屏 Canvas
- 45-60 秒 candidate demo
- 两球 1v1 自动决斗
- 血量上限 100
- 能量上限 100
- 满能强化倍率 2.5 倍
- 同 seed 下过程可复现
- 输出标准事件流供录屏 Agent 判断结束

Visual Feedback:
- 小球中心显示清晰单字角色标识
- 血量条和能量条同时可见，血量视觉权重更高
- 普通碰撞有小爆点和轻微击退
- 小技能释放前有短暂预警
- 强化小技能有更亮、更大的特效
- 残血状态有明显闪烁或边缘警示
- 结束时胜者触发扩散光圈和定格展示

Reusable Components:
- arena
- historical-ball-character
- health-bar
- energy-meter
- collision-damage
- skill-warning
- settlement-banner

Game Local Logic:
- 两名角色的自动索敌、移动和碰撞处理
- 关羽圆形挥砍、诸葛亮八卦阵、项羽霸王顶撞
- 能量获取、满能强化和强化小技能释放
- 血量归零、超时判定和结算动画
- telemetry 事件、录屏结束信号和 game:end

Acceptance Criteria:
- 页面能在浏览器中直接运行并显示 720x1280 Canvas
- 游戏代码只通过 code/component/index.js 依赖基础组件
- 同 seed 下角色选择、初始布局和关键随机序列稳定
- 游戏过程会持续产生可观看的运动、碰撞、技能或强化反馈
- 能量满后只强化下一次小技能，不实现独立大招
- 达到结束条件后进入结算状态并输出 game:end 事件
- game 目录中沉淀 spec.md，供 Testing Agent 生成测试用例
--- end

## Acceptance Criteria

- 页面能在浏览器中直接运行并显示 720x1280 Canvas。
- 游戏代码只通过 `code/component/index.js` 依赖基础组件。
- 同 `seed` 下角色选择、初始布局和关键随机序列稳定。
- 游戏过程会持续产生可观看的运动、碰撞、技能或强化反馈。
- 能量满后只强化下一次小技能，不实现独立大招。
- 达到结束条件后进入结算状态并输出 `game:end` 事件。
- Game 目录中保留 `spec.md`，供 Testing Agent 生成测试用例。
