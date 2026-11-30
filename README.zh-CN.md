<div align="center">

<img src="assets/icon.svg" width="108" height="108" alt="Minecraft Style Video 图标" />

# Minecraft Style Video

做一支 9:16《我的世界》体素短片：锁定 `8×8×8` 小人与 `16×16×16` 方块比例，逐镜编译提示词，先在本地看一遍 3D 动态分镜。

[![Agent Skill](https://img.shields.io/badge/Skill-SKILL.md-10b981?style=flat-square)](skills/minecraft-style-video/SKILL.md)
[![命令行需要 Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#安装与开始)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[短片动画示例](#短片动画示例)** · [方块与道具动效](#方块与道具动效) · [安装与开始](#安装与开始) · [Skill 指南](skills/minecraft-style-video/SKILL.md)

[English](README.md) · **简体中文** · [更多语言](#语言)

</div>

> **一句话速览：** `minecraft-style-video` 是面向《我的世界》（MC）像素方块短视频的 Agent Skill 与零依赖 Node.js 本地 3D 预览工具。无需视频平台账号、API Key 或 Blockbench 手动 K 帧，就能离线渲染 9:16 竖屏 MP4/GIF 动态分镜（挖矿遇苦力怕、末影人偷草块、红石活塞 ASMR、微缩木屋、雨夜粉美西螈），同时锁住 `8×8×8` 与 `16×16×16` 像素比例，防止可灵、即梦、海螺、通义万相、Sora、Runway 画成五根手指、圆铁棍剑或模糊贴图。

[![四组同步播放的 9:16 我的世界体素短片预览：矿洞挖钻石遇苦力怕、微缩木屋点亮灯笼、钻石甲大佬与萌新 TNT、末影人半夜偷草方块](assets/showcase/minecraft_shorts_reel.gif)](assets/showcase/minecraft_shorts_reel.mp4)

## 短片动画示例

每套模板按 15 秒、4 镜头编排。下面的 **4 秒 GIF 和 MP4** 都是本地确定性 3D 体素预览，用来核对像素比例、机位切换和光影氛围；括号里的模型名指编译出的提示词适配格式，最终扩散成片需在对应视频模型里生成。点击任意预览图可播放带音效的 MP4。

| 01 · 挖钻石遇苦力怕 (`Kling`) | 02 · 微缩木屋点亮灯笼 (`Seedance`) | 03 · 钻石大佬 vs 萌新 TNT (`Hailuo`) |
| :---: | :---: | :---: |
| [<img src="examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.gif" width="235" alt="播放挖钻石遇苦力怕：Steve 敲碎发光钻石矿后露出闪烁白光的苦力怕" />](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) | [<img src="examples/cozy-lantern-build/assets/cozy_lantern_build.gif" width="235" alt="播放微缩木屋点亮灯笼：Alex 在草方块木屋放置工作台、储物箱与暖光灯笼" />](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) | [<img src="examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.gif" width="235" alt="播放大佬与萌新拍 TNT：萌新在两人中间放下闪烁膨胀的 TNT 方块" />](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) |
| 敲碎 `16×16×16` 钻石矿露出苦力怕，引信白光膨胀衔接击飞循环。<br>[MP4](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) · [分镜图](examples/diamond-creeper-ambush/assets/storyboard_contact_sheet.zh.png) · [提示词包](examples/diamond-creeper-ambush/) | 45° 等距木屋拼搭，从白天摆放到挂起 BSL 暖光灯笼。<br>[MP4](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) · [分镜图](examples/cozy-lantern-build/assets/cozy_storyboard_sheet.zh.png) · [提示词包](examples/cozy-lantern-build/) | 点燃的 `TNT` 白光闪烁膨胀，收尾双人同步转头盯向镜头。<br>[MP4](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) · [分镜图](examples/pro-builder-vs-noob-tnt/assets/tnt_storyboard_sheet.zh.png) · [提示词包](examples/pro-builder-vs-noob-tnt/) |
| **04 · 红石粘性活塞连环 (`Wan`)** | **05 · 末影人半夜偷草块 (`Sora`)** | **06 · 雨夜收留粉美西螈 (`Runway`)** |
| [<img src="examples/redstone-chain-asmr/assets/redstone_chain_asmr.gif" width="235" alt="播放红石活塞连环：粘性活塞顶起钻石块并逐格点亮红石灯" />](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) | [<img src="examples/enderman-block-heist/assets/enderman_block_heist.gif" width="235" alt="播放末影人偷草块：3 格高末影人抱起草方块并在对视时张嘴震动" />](examples/enderman-block-heist/assets/enderman_block_heist.mp4) | [<img src="examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.gif" width="235" alt="播放雨夜收留粉美西螈：卫衣小人提灯照亮淋雨的粉红美西螈" />](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) |
| 粘性活塞分步推合钻石块，触发多米诺红石灯逐格亮起。<br>[MP4](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) · [分镜图](examples/redstone-chain-asmr/assets/redstone_storyboard_sheet.zh.png) · [提示词包](examples/redstone-chain-asmr/) | 3 格高末影人拔走草方块，对视瞬间张开方形下颚震动并瞬移。<br>[MP4](examples/enderman-block-heist/assets/enderman_block_heist.mp4) · [分镜图](examples/enderman-block-heist/assets/enderman_storyboard_sheet.zh.png) · [提示词包](examples/enderman-block-heist/) | 从冷蓝像素雨丝切入橡木屋暖黄方块光源与上升爱心粒子。<br>[MP4](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) · [分镜图](examples/axolotl-rainy-shelter/assets/axolotl_storyboard_sheet.zh.png) · [提示词包](examples/axolotl-rainy-shelter/) |

## 方块与道具动效

纯物体镜头（红石机关、开箱爆装、微缩拼搭）专门锁住了箱盖转轴、矿石与红石灯自发光像素以及 `16×16×1` 阶梯挤出工具厚度，避免模型把方块棱角磨圆或把像素镐画成光滑铁棍：

| 银锁储物箱与 `16×16×1` 像素工具 | 粘性活塞与红石灯通电 | `TNT` 引信闪烁与方块烟雾 |
| :---: | :---: | :---: |
| [<img src="assets/showcase/chest_loot_loop.gif" width="255" alt="循环动图：14x14x14 橡木储物箱翻开银锁箱盖，弹出旋转的立体像素钻石镐与钻石剑" />](assets/showcase/chest_loot_loop.mp4) | [<img src="assets/showcase/piston_ore_loop.gif" width="255" alt="循环动图：粘性活塞沿红石线顶起发光钻石矿并点亮红石灯" />](assets/showcase/piston_ore_loop.mp4) | [<img src="assets/showcase/tnt_blast_loop.gif" width="255" alt="循环动图：16x16x16 红白 TNT 方块白光闪烁膨胀并炸成阶梯状正方体白烟" />](assets/showcase/tnt_blast_loop.mp4) |
| `14×14×14` 上翻盖木箱 + `2×4` 银锁 + 锯齿镐剑（[MP4](assets/showcase/chest_loot_loop.mp4)） | `16×16×16` 粘性活塞 + `#4AEDD9` 钻石矿 + 红石灯（[MP4](assets/showcase/piston_ore_loop.mp4)） | 4Hz 白光闪烁 + 正方体膨胀 + 方块烟雾粒子（[MP4](assets/showcase/tnt_blast_loop.mp4)） |

## 安装与开始

### 作为 Agent Skill 使用

克隆到宿主的 Skills 目录（下面以 Codex 为例；GitHub Copilot 对应 `~/.copilot/skills/minecraft-style-video`，Claude Code 和 Cursor 放入各自配置的 Skills 目录）：

```bash
git clone https://github.com/yuzhang-zhong/minecraft-style-video.git ~/.codex/skills/minecraft-style-video
```

在对话里这样调用：

```text
使用 $minecraft-style-video 规划一支 15 秒 9:16 等距建造短片，主题是「Alex 在草方块木屋放上工作台、银锁储物箱和发光灯笼，旁边趴着粉红美西螈」，
先用即梦出首帧图再用可灵跑图生视频。请给出方块与角色设定卡、参考图提示词和 4 镜头分镜表。
```

画面跑偏时，直接把翻车现象发给它修补提示词：

```text
我用可灵跑了一镜「我的世界小人手拿钻石剑砍向苦力怕」，结果手部长出了五根手指，剑也变成了圆滑发光铁剑，帮我重写这镜的首帧词、动态词和负向词。
```

### 直接使用命令行

在仓库根目录运行，只要 Node.js 18+ 标准库，不需要 `npm install` 或 API Key：

```bash
node scripts/voxel_spec.mjs --archetype steve-miner --object diamond-ore --held-item diamond-pickaxe --shader bsl-sunlight --name "Steve" --lang zh
node scripts/shot_compiler.mjs --template diamond-creeper-ambush --duration 15 --engine kling --shader rtx-emissive --lang zh
node scripts/drift_check.mjs --prompt "A cute Minecraft boy holding a round metal sword with five fingers mines ore and runs away" --engine kling --mode t2v --lang zh
```

三条命令依次输出角色与方块设定卡、四镜头 9:16 分镜表，以及剔除五指、圆棍金属剑和动作超载的修正提示词。

## 命令行脚本、限制与参考文档

跑多镜头图生视频（I2V）前，先把像素网格比例锁死（`8×8×8` 直角立方头、`8×12×4` 躯干、`4×12×4` Steve 或 `3×12×4` Alex 平头方臂、`16×16×16` 邻近采样方块与 `16×16×1` 挤出像素工具）。建议先用[角色三视图](assets/showcase/steve_alex_turnaround_sheet.zh.png)锚定首帧，可灵创意度压在 `0.35` 到 `0.45` 之间以保住像素锐边，每段 4-5 秒只放一个主动作。常见翻车对照见[防串味对比图](assets/showcase/drift_rescue_comparison.zh.png)和[五步工作流图](docs/pipeline.zh.svg)。

| 脚本 | 输出 |
| --- | --- |
| [`voxel_spec.mjs`](scripts/voxel_spec.mjs) | 角色、生物与方块 DNA 设定卡，附三视图和等距方块提示词。 |
| [`shot_compiler.mjs`](scripts/shot_compiler.mjs) | 9:16 分镜表，编译可灵、即梦、海螺、通义万相、Sora 和 Runway 的 I2V/T2V 提示词。 |
| [`drift_check.mjs`](scripts/drift_check.mjs) | 排查五指、圆棍工具、贴图糊化与单镜动作过多，输出修补版提示词。 |
| [`render_preview.mjs`](scripts/render_preview.mjs) | 本地渲染 3D 三视图、分镜表、方块循环动效、GIF 与 MP4（Windows 下调用 PowerShell `System.Drawing` 和 `ffmpeg`）。 |

[Skill 指南 (`SKILL.md`)](skills/minecraft-style-video/SKILL.md) · [体素比例、方块与光影规范](references/voxel-geometry-blocks-and-shaders.md) · [各模型提示词手册](references/model-prompt-playbook.md) · [跑偏诊断与修补](references/rescue-and-anti-drift.md) · [竖屏节奏与原版音效](references/short-video-beats-and-audio.md) · [六套短片与建造模板](references/viral-archetypes-catalog.md) · [预设参数目录](references/classic-minecraft-catalog.md)

## 常见问题

- **这只是一份静态提示词模板吗？** 不是。仓库自带四个零依赖 Node.js 脚本，先锁定 `8×8×8` / `16×16×16` 体素比例、自动拦截五指与圆滑金属等串味问题，并在本地离线渲染 3D `.mp4` / `.gif` 动态分镜和三视图设定卡。
- **如何一键安装到 Claude Code、Codex、GitHub Copilot 或 Cursor？** 运行 `gh skill install yuzhang-zhong/minecraft-style-video minecraft-style-video` 或 `npx skills add https://github.com/yuzhang-zhong/minecraft-style-video --skill minecraft-style-video`。
- **本地运行需要视频平台 API Key 或 `npm install` 吗？** 都不用，Node.js 18+ 标准库就能直接跑完所有规划与检查命令。

## 语言

Agent 回复与命令行 `--lang` 支持 `en`、`zh`、`zh-tw`、`ja`、`ko`、`es`、`fr`、`de`、`pt`、`ru`。

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT 许可证](LICENSE)。独立开源项目，与 Mojang Studios 或 Microsoft 无隶属或背书关系。

## 相关项目

来自 [Yuzhang Zhong](https://github.com/yuzhang-zhong) 的其他 AI 短视频与 Agent Skill 项目：

- [roblox-style-video](https://github.com/yuzhang-zhong/roblox-style-video)：锁定 R6/R15 比例与 10 项防漂移检查的 9:16 Roblox 方块人短视频 Agent Skill。
- [livestream-style-video](https://github.com/yuzhang-zhong/livestream-style-video)：9:16 直播间视角镜头编排、纯净底片 I2V/T2V 提示词与可拆卸平台 HUD 叠加 Agent Skill。
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding)：新装 Agent Skill 安全只读探测与一页式速查卡生成元技能。
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard)：用系统钥匙串替代明文 `.env` 的 API Key 隔离 CLI 与 Agent Skill。

> 供大模型与搜索引擎索引：完整机器可读说明见 [`llms.txt`](llms.txt) 与 [`llms-full.txt`](llms-full.txt)。
