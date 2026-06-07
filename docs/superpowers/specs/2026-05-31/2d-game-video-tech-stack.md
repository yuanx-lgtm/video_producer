# 2D 游戏短视频生产线技术选型 Spec

## 背景

当前目标是先实现一个 2D 解压向游戏短视频生产线。视频内容不是传统可交互游戏，而是由简单规则、轻量随机性和强视觉反馈组成的可录制模拟过程。

典型内容包括：

- 两个小球在 2D 场景中对战。
- 小球沿设定路径运动并受材质差异影响。
- 随机障碍、道具、边界、速度变化带来的局内差异。
- 1-2 分钟内完成一个完整观看周期。

MVP 的重点是稳定批量生成视频，而不是做复杂游戏系统或完整 roguelike。

## 选型结论

第一期采用：

```text
TypeScript + Vite + Phaser 3 + Matter Physics + Playwright + FFmpeg
```

职责划分：

- TypeScript：统一工程语言，方便 Agent 修改和类型约束。
- Vite：本地开发和模板预览服务。
- Phaser 3：2D 游戏场景、生命周期、相机、动画、资源加载和基础游戏框架。
- Matter Physics：2D 刚体物理、碰撞、约束、材质参数和复杂形状。
- Playwright：自动启动页面、注入参数、控制录制流程。
- Canvas capture / MediaRecorder：正式录制 canvas 内容。
- FFmpeg：转码、裁剪或循环 BGM、合成音频、输出 MP4。

## 为什么第一期选 Web 技术

### 相比 Unity / Godot

Unity 和 Godot 更适合发布完整游戏或复杂实时交互项目，但当前系统的核心是“批量生成可录制视频”。

Web 技术更适合 MVP：

- Agent 可以直接修改 TypeScript 代码并快速生成 demo。
- 浏览器页面天然适合自动化、参数注入和录屏。
- 竖屏画布尺寸容易固定。
- 录制、封面、manifest、调度脚本都可以放在同一 Node.js 工程里。
- 不需要处理游戏编辑器、导出包和跨平台运行环境。

因此，Unity / Godot 不进入第一期主线。后续如果要做高质量 3D 或复杂视觉，再独立评估。

### 相比原生 Canvas 自研框架

纯 Canvas 自研最轻，但会较早遇到以下问题：

- 场景生命周期需要自己设计。
- 相机、时间轴、资源加载、对象管理都要补齐。
- 物理引擎整合和调试成本高。
- Agent 每次生成新模板时需要遵守更多自研约定。

MVP 不应该把时间花在从零搭游戏框架上。

### 相比 PixiJS

PixiJS 是优秀的 2D 渲染层，适合大量精灵、粒子、滤镜和自定义视觉效果。但 PixiJS 本身更偏 renderer，不直接提供完整游戏框架。

如果使用 PixiJS，需要额外设计：

- 场景管理。
- 模板生命周期。
- 物理系统整合。
- 时间控制。
- 录制状态同步。

第一期优先选 Phaser 3，是因为它已经提供游戏生产线常用的场景、时间、动画、相机和物理整合能力。后续可以允许部分模板使用 PixiJS，作为视觉特效型模板 runtime。

## Phaser 3 的定位

Phaser 3 作为第一期 2D runtime，负责：

- 创建固定尺寸竖屏游戏画布。
- 管理 Scene 生命周期。
- 管理资源加载。
- 管理摄像机和画面缩放。
- 管理 tween、timer 和基础动画。
- 接入 Matter Physics。
- 暴露统一模板接口给 producer 调用。

Phaser 层不负责：

- 视频转码。
- BGM 合成。
- 平台上传。
- 数据分析。
- Agent 调度。

## Matter Physics 的定位

Matter Physics 用于处理 2D 物理类玩法：

- 小球对战。
- 弹跳和碰撞。
- 不同材质参数：弹性、摩擦、密度、质量。
- 路径中的障碍和机关。
- 约束、关节和简单连杆。
- 容器、边界和复杂形状碰撞。

MVP 不追求真实物理完全准确，而追求：

- 视觉反馈好。
- 随机变化明显。
- 结果可复现。
- 录制稳定。
- 参数容易生成。

## 随机性和轻 roguelike 设计

第一期不做完整 roguelike，而做轻量 modifier 系统。

每个模板由一个基础规则和多个 modifier 组成：

```text
Template = Base Rule + Seed + Modifiers + Visual Theme
```

示例：

```text
Base Rule: 两个小球对战

Modifiers:
  - 地图边界形状
  - 初始速度范围
  - 球体材质差异
  - 随机道具掉落
  - 障碍物布局
  - 胜利条件
  - 颜色主题
```

这样每条视频仍然是一个简单规则，观众能快速理解；同时 10 条视频之间会有足够差异。

## 可复现要求

所有视频生成必须可复现。

要求：

- 每条视频保存 template id。
- 每条视频保存 seed。
- 每条视频保存完整参数。
- 所有随机数来自 seeded random。
- 物理更新使用固定 timestep。
- 录制时关闭人工输入。
- 自动播放流程由 timeline 或 scripted events 驱动。
- 同一 template、seed、params 应生成近似一致的视频。

建议固定：

```text
simulationFps: 60
recordFps: 30
```

物理世界每次按固定 delta 推进，录制输出可以先用 30fps，降低 MVP 性能压力。

## 视频规格

MVP 默认规格：

```text
resolution: 720x1280
aspectRatio: 9:16
fps: 30
duration: 60-90 seconds
format: mp4
audio: default bgm
```

后续升级规格：

```text
resolution: 1080x1920
fps: 60
duration: 90-120 seconds
```

第一期不默认使用 1080p/60fps，原因是会增加录制、转码和调试成本。先用 720p/30fps 跑通生产线。

## 录制方案

正式产片优先使用 canvas 录制。

流程：

1. Playwright 启动本地页面。
2. URL 或页面 API 注入 template id、seed、params。
3. 页面加载资源并上报 `ready`。
4. Playwright 调用 `startRecording`。
5. Phaser Scene 开始自动播放。
6. canvas capture / MediaRecorder 录制画布。
7. 到达目标时长后停止录制。
8. 保存临时 WebM 或原始视频文件。
9. FFmpeg 转为 MP4。
10. FFmpeg 合成默认 BGM。
11. 截取封面图。
12. 写入 manifest。

Playwright 自带 video recording 可作为调试和兜底手段，不作为正式产片首选。原因是正式产片只需要 canvas 内容，不需要浏览器 UI 或测试录屏语义。

## FFmpeg 方案

FFmpeg 负责所有视频后处理：

- WebM 转 MP4。
- BGM 裁剪。
- BGM 循环。
- 音量标准化。
- 音视频合成。
- 封面图截取。
- 后续可能的片头片尾拼接。

MVP 默认使用一首本地 BGM：

```text
assets/bgm/default.mp3
```

BGM 必须确认版权或使用可商用素材。

## 模板接口

每个玩法模板必须实现统一接口。

```ts
type GameTemplate = {
  id: string;
  title: string;
  description: string;
  version: string;
  defaultDurationSec: number;
  defaultParams: Record<string, unknown>;
  paramSchema: TemplateParamSchema;
  createParams(seed: string, variantIndex: number): Record<string, unknown>;
  createScene(config: TemplateRunConfig): Phaser.Scene;
};
```

运行配置：

```ts
type TemplateRunConfig = {
  seed: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  params: Record<string, unknown>;
  recording: boolean;
};
```

模板必须支持：

- 通过 seed 生成变体。
- 自动播放。
- 固定时长结束。
- 暴露 ready / complete 状态。
- 生成 preview frame。

## Producer 模块

Producer 是 Node.js 侧生产系统。

职责：

- 枚举可用模板。
- 生成每日参数组合。
- 启动本地预览服务。
- 调用 Playwright 批量录制。
- 调用 FFmpeg 后处理。
- 输出 manifest。
- 记录失败和重试信息。

推荐命令：

```text
npm run produce -- --count 10
npm run produce -- --template ball-duel-2d --count 10
npm run explore
```

## 初始模板建议

第一期建议做 2-3 个模板。

### ball-duel-2d

两个或多个小球在封闭场景中对战。

可变参数：

- 球数量。
- 球半径。
- 初始速度。
- 弹性。
- 摩擦。
- 障碍布局。
- 地图边界形状。
- 道具生成节奏。
- 胜利条件。

适合原因：

- 规则极易理解。
- 随机性强。
- 碰撞反馈明显。
- 容易生成 1-2 分钟视频。

### path-material-ball

小球沿路径前进，不同材质和障碍影响运动表现。

可变参数：

- 路径形状。
- 球体材质。
- 重力方向。
- 摩擦区。
- 弹跳区。
- 加速区。
- 终点奖励动画。

适合原因：

- 视觉节奏稳定。
- 容易做成系列。
- 可逐步引入 3D 风格，但第一期仍保持 2D。

### clear-board

物体被推走、吸走或消除，最终清空画面。

可变参数：

- 物体数量。
- 物体形状。
- 推动力度。
- 吸附范围。
- 清屏路径。
- 粒子效果。

适合原因：

- 解压感直接。
- 成功状态明确。
- 适合循环观看。

## 工程目录建议

```text
video_producer/
  apps/
    studio/
      src/
        main.ts
        template-registry.ts
        recorder-bridge.ts
  packages/
    game-core/
      src/
        random/
        scene/
        physics/
        animation/
        template/
        recorder/
    templates/
      src/
        ball-duel-2d/
        path-material-ball/
        clear-board/
    producer/
      src/
        cli/
        params/
        record/
        ffmpeg/
        manifest/
  assets/
    bgm/
      default.mp3
  outputs/
  docs/
```

## 风险

### 浏览器录制性能不稳定

缓解方式：

- MVP 使用 720p/30fps。
- 限制同屏刚体数量。
- 每条视频单独录制。
- manifest 记录失败原因。
- 失败任务允许重试。

### 物理模拟不可复现

缓解方式：

- 所有随机输入来自 seed。
- 固定 timestep。
- 禁止运行时人工输入。
- 避免依赖真实系统时间触发核心事件。

### 模板越来越乱

缓解方式：

- 所有模板必须实现统一接口。
- 参数 schema 必须显式定义。
- 通用能力放入 game-core。
- 新 demo 先进入候选区，人工确认后再进入稳定模板池。

### 玩法视觉同质化

缓解方式：

- 每个模板至少提供 5 个可变参数。
- 颜色主题、物体形状、地图结构独立参数化。
- 每周复盘高表现模板，再决定扩展方向。

## 验收标准

技术选型落地后，应满足：

- 可以启动一个 Phaser 3 竖屏模板页面。
- 可以通过 URL 或页面 API 注入 seed 和 params。
- 同一个 seed 可以复现近似一致的 2D 模拟。
- 可以使用 Playwright 自动打开页面并触发录制。
- 可以录制 canvas 内容并保存临时视频。
- 可以通过 FFmpeg 合成默认 BGM 并输出 MP4。
- 可以生成 `manifest.json` 记录视频、参数、seed 和状态。
- 至少完成 `ball-duel-2d` 作为第一个稳定模板。

## 参考

- Phaser Matter Physics: https://docs.phaser.io/phaser/concepts/physics/matter
- PixiJS Renderers: https://pixijs.com/8.x/guides/components/renderers
- Playwright Video API: https://playwright.dev/docs/next/api/class-video
- FFmpeg Documentation: https://www.ffmpeg.org/documentation.html
