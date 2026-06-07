# 磁刃吸附乱斗 Spec

- Game: `magnet-blade-duel`
- Source design: `outputs/2026-06-01/designs/magnet-blade-duel/idea-design.md`
- Duration: 60 seconds

## Design Markdown

--- design: magnet-blade-duel
Title: 磁刃吸附乱斗
Status: design_mvp_confirmed
Duration: 60

Core Rule:
两名小人站在小型方形竞技场内，以初始动量持续运动。角色不会主动寻路、追刀或追人；运动轨迹只会因为撞墙、被对手撞击、被刀片攻击或闪现刃效果而改变。场中定时刷新中立刀片，角色碰到刀片后将其捕获，刀片染成角色颜色、加入环绕队列，并开始独立倒计时。捕获普通刀片本身不改变角色轨迹。角色通过临时刀片组合造成伤害、击退、远程打断、闪现贴脸或短距离出界翻盘。

Core Loop:
角色靠惯性在竞技场内反弹移动，随机撞入中立刀片资源区；捕获刀片后形成一圈会过期的临时武器；下一次角色碰撞、刀片命中或墙体反弹会改变局面；刀片到期碎裂后，角色需要重新争夺场上资源。

Movement Rule:
- 角色出生时拥有一个默认初始动量。
- 角色不会主动改变方向，不会自动追逐对手或刀片。
- 捕获中立刀片不改变角色轨迹。
- 只有四类事件会改变角色运动轨迹：撞墙、被角色撞击、被刀片攻击、触发闪现刃。
- 竞技场边界会让角色反弹，但稀有翻盘刀片可以把对手直接提出场外。

Blade Rule:
- 刀片刷新时是中立资源，只有类型，没有阵营归属。
- 角色触碰刀片后，刀片被捕获并染成该角色颜色。
- 被捕获的刀片围绕角色旋转，成为临时攻击/防御构筑。
- 每片刀片有独立持续时间，捕获后才开始倒计时。
- 倒计时结束后，刀片碎裂并从角色构筑中移除。
- 同一角色最多可携带有限数量刀片，MVP 建议上限为 5 片。

MVP Blade Types:
- 护刃：基础防御刀片。可以抵消一次来自敌方的攻击，护刃消耗且本次不受伤害。
- 重刃：高伤害、高击退刀片。命中时造成明显血量损失，并更容易把对手打向边界；如果同一角色手上有多个可触发重刃，会一起触发形成叠加击退。
- 追踪刃：保留的远程刀片。捕获后可发射短寿命追踪飞刃，用于制造远程打断和观看变化；后续可按平衡需要调整或禁用。
- 闪现刃：即时型刀片。捕获后角色立刻闪现到对手面前，不进入环绕队列；对局后期刷新概率更高。
- 崩界刃：低概率翻盘刀片。只有任一方生命值降到 20 或更低时才会刷新；攻击距离短、持续时间短，近距离命中有 80% 概率把敌人直接提出场外并立即获胜。

End Condition:
默认终局为任一角色生命值归零。出界不再是常规终局，而是由崩界刃制造的稀有翻盘结果：角色被崩界刃近距离命中并越过竞技场边界时立即失败。结束后播放胜者吸走或震碎全场剩余刀片的结算动画。

Viewer Hook:
观众能清楚看到灰色中立刀片被抢到后染成角色颜色、加入旋转护盾圈，并带着倒计时逐渐过期。每次碰撞都会改变角色轨迹，重刃打血、追踪刃远程打断、闪现刃突然贴脸、崩界刃短距离踢出场外的瞬间需要特别清晰。

Satisfying Point:
角色本身只是带动量的弹球，但刀片组合会让下一次碰撞变得完全不同。最爽的瞬间是：角色在刀片快过期前撞上对手，打出高伤害、改向连撞，或用低概率崩界刃完成出界翻盘。

Core Tension:
刀片是临时资源而非永久成长。角色可能刚形成强力组合，最早捕获的刀片就快要过期；观众会期待它能否在窗口期内撞出有效攻击。场上刷出的关键中立刀片也会制造争夺感，谁的惯性轨迹先碰到，谁就获得短暂优势。

Camera Plan:
固定竖屏镜头，主体始终在安全区域内；关键碰撞、血量大幅下降、崩界刃命中、出界翻盘时可以使用轻微屏幕震动或缩放，但不改变录屏画幅。

Random Parameters:
- 角色初始位置、初始动量方向和速度随机。
- 中立刀片刷新位置、类型、旋转方向和持续时间随机。
- 崩界刃仅在任一方生命值降到 20 或更低后进入刷新池，刷新概率较低，并应避免连续刷出。
- 同 seed 下随机序列可复现。

Fixed Parameters:
- 720x1280 竖屏 Canvas。
- 60 秒 candidate demo。
- 一个核心规则：惯性弹球角色争夺会过期的中立刀片构筑。
- 主终局为血量归零，稀有翻盘终局为崩界刃出界。
- 输出标准事件流供录屏 Agent 判断结束。

Visual Feedback:
- 中立刀片使用灰色，捕获后染成角色颜色。
- 每片已捕获刀片显示简洁倒计时状态，临近过期时闪烁或裂化。
- 血量条始终可见，重击时明显扣血。
- 轨迹改变需要有短促冲击线、粒子或震动反馈。
- 崩界刃需要有稀有、高危的视觉识别，例如橙色短刃、警示闪光或特殊命中特效。
- 结束时有明确结算画面，便于视频筛选。

Reusable Components:
- character
- arena
- spinning-blade
- blade-orbit
- blade-timer
- health-bar
- impact-effect

Game Local Logic:
- 初始化角色动量，并按惯性和碰撞反弹更新位置。
- 定时刷新中立刀片资源。
- 处理刀片捕获、染色、入环、倒计时和碎裂。
- 处理角色碰撞、刀片命中、血量扣减、击退、追踪飞刃和闪现贴脸。
- 处理崩界刃的短距离命中和出界翻盘判定。
- 输出 telemetry 事件、录屏结束信号和结算动画。

Acceptance Criteria:
- 页面能在浏览器中直接运行并显示 720x1280 Canvas。
- 游戏代码只通过 code/component/index.js 依赖基础组件。
- 同 seed 下初始布局、刀片刷新和关键随机序列稳定。
- 角色不会主动寻路，运动轨迹只由初始动量、墙体反弹、角色碰撞、刀片攻击和闪现刃效果改变。
- 中立刀片被捕获后染色、入环，并显示独立持续时间。
- 游戏过程会持续产生可观看的运动、碰撞、扣血、刀片过期和资源争夺反馈。
- 达到血量归零或崩界刃出界条件后进入结算状态并输出 game:end 事件。
- game 目录中沉淀 spec.md，供 Testing Agent 生成测试用例。
--- end

## Acceptance Criteria

- Page runs in browser with a 720x1280 portrait Canvas.
- Game code imports shared components only through `../../component/index.js`.
- The same `seed` reproduces initial fighter positions, velocities, blade spawns, and gameplay random sequence.
- Fighters never pathfind or steer toward opponents/blades; movement direction changes only from wall bounces, fighter collisions, or blade attacks.
- Neutral blades are gray resources, become owner-colored on capture, enter an orbit queue, and show an independent countdown until shattering.
- The demo continuously shows motion, collisions, HP loss, blade expiration, and resource contesting.
- HP reaching zero or a rupture-blade ringout enters settlement and emits a `game:end` telemetry event.
- The game exposes `window.__GAME_READY__`, `window.__GAME_COMPLETE__`, `window.__GAME_TELEMETRY__`, and `window.getGameSnapshot()`.
