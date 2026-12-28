# videoMakerV2 · 多部位节奏健身短视频工程（Remotion）

基于 **Remotion 4 + TypeScript + React Three Fiber (`@remotion/three`) + Python (`librosa`)** 构建的可扩展**多部位音乐节奏跟练短视频**生产工程（`1080×1920 @ 60fps` 竖屏）。

## 首批内置三大运动插件

| 运动 (`--exercise`) | HUD 视觉形态 | 人物联动 | 人体工学编谱约束 | 专属无版权 SFX |
|---|---|---|---|---|
| **脚尖运动 (`ankle`)** | 左青 / 右橙分体霓虹盾牌双轨 + 全息判定环 | 脚后跟支点勾脚 + 脚底光环 + 上升光箭 | 最小间隔 `≥ 0.28s`，单脚连击 `≤ 2`，长按恢复 `≥ 0.45s` | 清脆立体声木鱼 + 响指/风铃 |
| **颈部拉伸 (`neck`)** | 四向霓虹罗盘轨道 (`← / ↑ / ↓ / →`) | 独立头部以颈椎枢轴慢节奏侧倾/仰俯 + 拉伸光弧 | 安全限速：最小间隔 `≥ 0.85s`，保持 `1.1~2.4s`，左右对称 | 温润马林巴木琴 + 颂钵余韵 |
| **提肛律动 (`kegel`)** | 中央能量柱 + 呼吸节律圆环 + 张力柱 | 坐姿微挺拔 + 核心盆底上涌呼吸光波 | 慢提保持 `1.8~3.5s` + 快提脉冲 `≥ 0.55s` + 充分放松 | 柔和上扬铃音 + 呼气放松音 |

> 后续新增「耸肩放松」「手腕操」「护眼米字操」等，只需在 `src/exercises/` 新增一个 `ExercisePlugin` 并在 `registry.ts` 注册。

## 双角色渲染引擎（Remotion Studio 一键切换）

1. **`characterMode: "2.5d-puppet"`（默认推荐）**：基于 `assets/打工人-小女孩-1.webp` 与 `assets/打工人-小女孩-3.webp` 分层清洗出的高清透明资产（保留盲盒皮克斯顶级质感与 6 套高清表情），渲染速度快。
2. **`characterMode: "3d-rigged"`（3D 骨骼蒙皮模式）**：加载 `public/models/office-girl-rigged.glb`（17 骨骼 + `Neck` + `mouthSmile`/`browFocus` morphs）。

> **关于 `assets/打工人-小女孩.glb` 的说明**：原始文件为 `72.2 MB` / `186万` 三角面 / **无骨骼静态网格**。若想在 `3d-rigged` 模式下使用该角色，请先在 Blender / Tripo3D / Meshy 中减面至 `≤ 50,000` 三角面并自动绑骨（含 `Neck` / `Head` / `LeftFoot` / `RightFoot`），导出为 `.glb` 后用 `python scripts/inspect_glb.py <file>` 检查通过，再放入 `public/models/` 即可替换。

## 常用命令

```powershell
# 启动 Remotion Studio 预览（左侧按 Ankle / Neck / Kegel / Covers 分组）
npm run dev

# 类型检查
npm run typecheck

# 重新生成 2.5D 分层资产 / 3D 演示骨骼模型
npm run prepare:assets
npm run gen:glb

# 为任意新歌生成谱面 + 专属 SFX + 双平台 props
npm run daily -- public/bgm.mp3 --exercise ankle --slug demo-canon
npm run daily -- public/bgm.mp3 --exercise neck  --slug demo-canon
npm run daily -- public/bgm.mp3 --exercise kegel --slug demo-canon

# 加 --render 一键导出抖音 + Shorts 双版本 MP4
npm run daily -- public/bgm.mp3 --exercise neck --slug today --render

# 直接导出内置演示版
npm run render:ankle:douyin
npm run render:neck:douyin
npm run render:kegel:douyin
```

# 混元3d

如需重新生成 3D 角色，请在项目根目录创建 `.env`（已被 `.gitignore` 忽略），并写入：

```
HUNYUAN3D_API_KEY=your_api_key_here
```

然后运行 `npm run gen:hunyuan3d`。不要把真实 API Key 写进 README 或其他会提交到仓库的文件。
