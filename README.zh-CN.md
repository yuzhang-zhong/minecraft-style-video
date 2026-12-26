<div align="center">

<img src="assets/icon.svg" width="108" height="108" alt="Minecraft Style Video 图标" />

# Minecraft Style Video

面向 Claude Code、Cursor、GitHub Copilot 与 Codex 的 Agent Skill，把一句剧情或建造点子变成 `9:16` 竖屏《我的世界》风格体素短片。它会稳住像素小人、生物和工具的比例，拆出四镜头分镜，支持离线 3D 动态预览，并能按需编译可灵、即梦、海螺、通义万相或 Runway 提示词（Sora 已停止服务，只保留旧版配置）。

[![Agent Skill](https://img.shields.io/badge/Skill-SKILL.md-10b981?style=flat-square)](skills/minecraft-style-video/SKILL.md)
[![命令行需要 Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#深入使用与脚本工具)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)
[![Open Source in this Town](https://opensource-inthistown.com/badge/in-this-town.svg)](https://opensource-inthistown.com/#minecraft-style-video)

**[短片动画示例](#短片动画示例)** · [方块与道具动效](#方块与道具动效) · [安装与开始](#安装与开始) · [Skill 指南](skills/minecraft-style-video/SKILL.md)

[English](README.md) · **简体中文** · [更多语言](#语言)

</div>

<p align="center"><a href="https://yuzhang-zhong.github.io/minecraft-style-video/zh/">四个镜头里的方块人，怎么保持同一套比例？</a> · <a href="https://yuzhang-zhong.github.io/minecraft-style-video/zh/#grid">为什么角色脑袋看起来像建筑方块？</a></p>

## 这个项目解决什么问题

直接让 AI 视频模型生成「我的世界短片」，像素体素的质感很快就会走样。平头方块手容易长出五根人类手指，清晰的像素贴图被糊成油画，方块棱角磨圆或者长出乐高圆粒，锯齿像素钻石镐也会变成圆滑金属棍。

这个 Skill 让你不用折腾 Blockbench 或 Mine-imator，在 AI 编程助手里就能规划一支竖屏体素短片。它会先定好角色、生物和方块比例，把剧情拆成四个单动作镜头，在花视频模型额度前提前拦住串味写法，也支持先在本地离线看一遍 3D 动态分镜。

[<img src="assets/showcase/minecraft_shorts_reel.gif" width="610" alt="四组同步播放的 9:16 我的世界体素短片预览：矿洞挖钻石遇苦力怕、微缩木屋点亮灯笼、钻石甲大佬与萌新 TNT、末影人半夜偷草方块" />](assets/showcase/minecraft_shorts_reel.mp4)

## 短片动画示例

每套样例按 15 秒、4 镜头编排。下面的 4 秒动图均由本地 3D 离线渲染，用来提前核对构图、比例和光影氛围；括号里的模型名表示对应提示词的适配格式，最终成片可在相应视频模型里生成。点击任意预览图可播放带音效的 MP4。

| 01 · 挖钻石遇苦力怕 (`Kling`) | 02 · 微缩木屋点亮灯笼 (`Seedance`) | 03 · 钻石大佬 vs 萌新 TNT (`Hailuo`) |
| :---: | :---: | :---: |
| [<img src="examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.gif" width="120" alt="播放挖钻石遇苦力怕：Steve 敲碎发光钻石矿后露出闪烁白光的苦力怕" />](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) | [<img src="examples/cozy-lantern-build/assets/cozy_lantern_build.gif" width="120" alt="播放微缩木屋点亮灯笼：Alex 在草方块木屋放置工作台、储物箱与暖光灯笼" />](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) | [<img src="examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.gif" width="120" alt="播放大佬与萌新拍 TNT：萌新在两人中间放下闪烁膨胀的 TNT 方块" />](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) |
| 敲碎钻石矿后露出闪烁白光的苦力怕，顺势衔接击飞循环。<br>[MP4](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) · [分镜图](examples/diamond-creeper-ambush/assets/storyboard_contact_sheet.zh.png) · [提示词包](examples/diamond-creeper-ambush/) | 等距视角木屋拼搭，从白天放方块过渡到夜里暖黄灯笼光。<br>[MP4](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) · [分镜图](examples/cozy-lantern-build/assets/cozy_storyboard_sheet.zh.png) · [提示词包](examples/cozy-lantern-build/) | 点燃的 TNT 白光闪烁膨胀，两人同步转头盯向镜头收尾。<br>[MP4](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) · [分镜图](examples/pro-builder-vs-noob-tnt/assets/tnt_storyboard_sheet.zh.png) · [提示词包](examples/pro-builder-vs-noob-tnt/) |
| **04 · 红石粘性活塞连环 (`Wan`)** | **05 · 末影人半夜偷草块 (`Sora` · 旧版)** | **06 · 雨夜收留粉美西螈 (`Runway`)** |
| [<img src="examples/redstone-chain-asmr/assets/redstone_chain_asmr.gif" width="120" alt="播放红石活塞连环：粘性活塞顶起钻石块并逐格点亮红石灯" />](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) | [<img src="examples/enderman-block-heist/assets/enderman_block_heist.gif" width="120" alt="播放末影人偷草块：3 格高末影人抱起草方块并在对视时张嘴震动" />](examples/enderman-block-heist/assets/enderman_block_heist.mp4) | [<img src="examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.gif" width="120" alt="播放雨夜收留粉美西螈：卫衣小人提灯照亮淋雨的粉红美西螈" />](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) |
| 粘性活塞依次推合钻石块，让一排红石灯像多米诺一样亮起。<br>[MP4](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) · [分镜图](examples/redstone-chain-asmr/assets/redstone_storyboard_sheet.zh.png) · [提示词包](examples/redstone-chain-asmr/) | 末影人抱走草方块，对视瞬间张嘴震动并原地瞬移。<br>[MP4](examples/enderman-block-heist/assets/enderman_block_heist.mp4) · [分镜图](examples/enderman-block-heist/assets/enderman_storyboard_sheet.zh.png) · [提示词包](examples/enderman-block-heist/) | 从冷蓝像素雨丝切入温暖橡木屋和浮起的爱心粒子。<br>[MP4](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) · [分镜图](examples/axolotl-rainy-shelter/assets/axolotl_storyboard_sheet.zh.png) · [提示词包](examples/axolotl-rainy-shelter/) |

## 方块与道具动效

拍红石机关、开箱爆装或微缩拼搭这类纯物体镜头时，Skill 会保住方块直角、翻盖转轴、矿石自发光以及锯齿像素工具的厚度，防止模型把方块磨圆或把像素镐画成光滑铁棍：

| 银锁储物箱与像素工具 | 粘性活塞与红石灯 | TNT 引信闪烁与方块烟雾 |
| :---: | :---: | :---: |
| [<img src="assets/showcase/chest_loot_loop.gif" width="255" alt="循环动图：14x14x14 橡木储物箱翻开银锁箱盖，弹出旋转的立体像素钻石镐与钻石剑" />](assets/showcase/chest_loot_loop.mp4) | [<img src="assets/showcase/piston_ore_loop.gif" width="255" alt="循环动图：粘性活塞沿红石线顶起发光钻石矿并点亮红石灯" />](assets/showcase/piston_ore_loop.mp4) | [<img src="assets/showcase/tnt_blast_loop.gif" width="255" alt="循环动图：16x16x16 红白 TNT 方块白光闪烁膨胀并炸成阶梯状正方体白烟" />](assets/showcase/tnt_blast_loop.mp4) |
| 上翻盖橡木储物箱弹出锯齿像素钻石镐与剑（[MP4](assets/showcase/chest_loot_loop.mp4)） | 粘性活塞顶起发光钻石矿并触发红石灯（[MP4](assets/showcase/piston_ore_loop.mp4)） | 白光闪烁膨胀后炸开正方体方块烟雾（[MP4](assets/showcase/tnt_blast_loop.mp4)） |

## 安装与开始

### 作为 Agent Skill 使用

使用 GitHub CLI 或跨 Agent 的 Skills CLI 一键安装（支持 Claude Code、Codex、GitHub Copilot、Cursor、Gemini CLI 与 Pi）：

```bash
gh skill install yuzhang-zhong/minecraft-style-video minecraft-style-video
npx skills add https://github.com/yuzhang-zhong/minecraft-style-video --skill minecraft-style-video
```

在 Claude Code 里，也可以把本仓库添加为插件市场，再安装插件（跟随默认分支更新）：

```text
/plugin marketplace add yuzhang-zhong/minecraft-style-video
/plugin install minecraft-style-video@minecraft-style-video
```

也可以直接把 [`skills/minecraft-style-video/`](skills/minecraft-style-video/) 复制到宿主的 Skills 目录（例如 Codex 的 `~/.codex/skills/minecraft-style-video` 或 Copilot 的 `~/.copilot/skills/minecraft-style-video`）。

装好后，可以直接在对话里这样提需求：

```text
使用 $minecraft-style-video 规划一支 15 秒 9:16 等距建造短片，主题是「Alex 在草方块木屋放上工作台、银锁储物箱和发光灯笼，旁边趴着粉红美西螈」，
先用即梦出首帧图再用可灵跑图生视频。请给出方块与角色设定卡、参考图提示词和 4 镜头分镜表。
```

画面跑偏时，直接把翻车现象发给它修补提示词：

```text
我用可灵跑了一镜「我的世界小人手拿钻石剑砍向苦力怕」，结果手部长出了五根手指，剑也变成了圆滑发光铁剑，帮我重写这镜的首帧词、动态词和负向词。
```

### 在本地导演一整集

从 1.4.0 起，CLI 可以把一份纯文本剧本拍成完整的机械电影（machinima）。`director.mjs` 负责分镜与节奏（建立镜头、双人镜头、单人镜头、反应、特写插入），`render_preview.mjs --spec` 用电影语法机位、表演层和光影包质感（火把、灯笼、岩浆、雾气）渲染，再剪辑、上字幕、配乐成 MP4。

```bash
node scripts/director.mjs --script ./my-episode/script.txt --out ./my-episode/episode.json
node scripts/drift_check.mjs --spec ./my-episode/episode.json --lang zh
node scripts/render_preview.mjs --spec ./my-episode/episode.json --out-dir ./my-episode/out --quality draft
```

剧本格式、场景、角色骨架和道具见[导演说明](references/director-episode-engine.md)。

**每个玩家都有自己的皮肤。** `"theme3d": "auto"` 为每个角色生成一整套每集不同的皮肤；`"look": "红色卫衣、牛仔裤、黑色马尾、戴眼镜"`（中英文都行）按文字生成皮肤：12 种发型、8 种帽子、11 种上衣（可加条纹、格子）、短裤短裙连衣裙、眼镜、胡子、雀斑，仍是标准 8x8 / 8x12 像素布局。剧本里用 CAST 的 `look=`、`LOOK <id>:` 和 `LOOKSEED:`。详见 [角色造型](references/character-looks.md)。

## 同样的做法，另外两种画风

还有两个姊妹 Skill，也是做 9:16 竖屏短片，本地渲染同样免费：

- [roblox-style-video](https://github.com/yuzhang-zhong/roblox-style-video)：Roblox 方块人，能把剧本导演成 1 到 2 分钟、带声音和字幕的短片。
- [lego-style-video](https://github.com/yuzhang-zhong/lego-style-video)：乐高人仔的定格短片，动作一格一格的。

## 怎么让体素短片不跑偏

多镜头图生视频最稳的做法，是先用[角色三视图](assets/showcase/steve_alex_turnaround_sheet.zh.png)锚定首帧，每段 4-5 秒镜头只放一个主动作，同时把可灵这类模型的创意度控制在 `0.35` 到 `0.45` 之间来保住像素锐边。常见串味问题与工作流程可参考[防串味对比图](assets/showcase/drift_rescue_comparison.zh.png)和[五步工作流图](docs/pipeline.zh.svg)。

## 使用前须知

规划、分镜编译和防串味检查脚本只依赖 Node.js 18+ 标准库，不需要 `npm install` 或任何视频模型 API Key；装了 `ffmpeg` 后，`render_preview.mjs --spec` 在 Linux、macOS 和 Windows 上都能把一集渲染成 MP4 和 GIF；只有内置演示片（不带 `--spec` 运行）用 Windows PowerShell `System.Drawing` 合成。

本地输出的 MP4 和 GIF 是动态分镜预演，方便先看构图、光影氛围和节奏；需要最终扩散视频成片时，把编译好的提示词放进可灵、即梦、海螺、通义万相或 Runway 即可（Sora 已在 2026 年停止服务，`sora` 配置只为兼容旧提示词包而保留）。

Seedance 2.6（2026 年 12 月）一次最长能生成 30 秒，还自带声音，所以 `--engine seedance` 会多写[一条覆盖整个故事的提示词](references/model-prompt-playbook.md#seedance-26-the-whole-story-in-one-generation--一次生成整条)。

PixVerse V7（2026 年 12 月）一次最多可放 30 张参考图。把三视图和四个镜头的首帧图一起放进去，同一个 Steve、Alex 或生物在四个节拍里都能保持同一个样子。[多模型提示词手册](references/model-prompt-playbook.md#pixverse-v7-multi-reference-formula)里有完整示例。

<a name="深入使用与脚本工具"></a>

<details>
<summary>深入使用：命令行脚本、参考手册与本地验证</summary>

在仓库根目录可直接运行 Node.js 18+ 脚本：

```bash
node scripts/voxel_spec.mjs --archetype steve-miner --object diamond-ore --held-item diamond-pickaxe --shader bsl-sunlight --name "Steve" --lang zh
node scripts/shot_compiler.mjs --template diamond-creeper-ambush --duration 15 --engine kling --shader rtx-emissive --lang zh
node scripts/drift_check.mjs --prompt "A cute Minecraft boy holding a round metal sword with five fingers mines ore and runs away" --engine kling --mode t2v --lang zh
```

| 脚本 | 作用 |
| --- | --- |
| [`scripts/voxel_spec.mjs`](scripts/voxel_spec.mjs) | 生成角色、生物与方块设定卡，附三视图和等距方块提示词。 |
| [`scripts/shot_compiler.mjs`](scripts/shot_compiler.mjs) | 输出 9:16 分镜表，编译可灵、即梦、海螺、通义万相和 Runway 的 I2V/T2V 提示词（另保留旧版 `sora` 配置）。 |
| [`scripts/drift_check.mjs`](scripts/drift_check.mjs) | 排查五指、圆棍工具、贴图糊化与单镜动作过多，并输出修正提示词。 |
| [`scripts/render_preview.mjs`](scripts/render_preview.mjs) | 离线渲染 3D 三视图、分镜表和整集的 GIF 与 MP4，任何系统装了 `ffmpeg` 都能用；内置方块动效演示片用 Windows PowerShell 合成。 |

参考手册：[Skill 指南 (`SKILL.md`)](skills/minecraft-style-video/SKILL.md) · [体素比例、方块与光影规范](references/voxel-geometry-blocks-and-shaders.md) · [各模型提示词手册](references/model-prompt-playbook.md) · [跑偏诊断与修补](references/rescue-and-anti-drift.md) · [竖屏节奏与原版音效](references/short-video-beats-and-audio.md) · [六套短片与建造模板](references/viral-archetypes-catalog.md) · [预设参数目录](references/classic-minecraft-catalog.md)

本地验证：

```bash
npm run validate && npm run test:discovery && npm test
```

</details>

## 常见问题

**要花钱吗？需要装《我的世界》吗？**
本地渲染免费，也不需要装游戏：渲染器用 Node.js 18+ 和 ffmpeg 自己画体素角色和贴图。你用的编程助手或外部视频服务可能按它们自己的规则收费。

**没装 Blockbench 或其他建模软件，能先看预演吗？**
能。`director.mjs` 把剧本或故事 JSON 转成 `episode.json` 分镜规格和镜头表，它本身不渲染；再用 `render_preview.mjs --spec episode.json --out-dir <目录>` 在本机把这份规格渲染成体素预演，需要 Node.js 18+。装了 `ffmpeg` 还能在 Linux、macOS 或 Windows 上导出 MP4 或 GIF，生成前就能先看构图和节奏。

**可灵把像素剑做成发亮的铁剑，或者史蒂夫长出了手指，怎么办？**
送进模型前先跑 `drift_check.mjs`。它会拦下五指、光滑金属剑刃和柔和渐变这类写法，补上负面词，再给出保留平头方手和阶梯像素剑刃的修正版提示词。

**贴图糊掉，或者方块看着像塑料积木？**
`voxel_spec.mjs` 生成的方块卡会锁定清晰的 `16x16` 最近邻像素贴图。`drift_check.mjs` 也会查出提示词里的贴图模糊，以及串成 Roblox 或乐高圆粒的写法。

**片段怎么剪成无缝循环？**
模板把 15 秒排成四拍，第四拍是结尾反转。要无缝循环，得选或写一个循环专用的结尾，让最后一个镜头对齐第一个镜头的构图（比如同步 `45°` 转头），结尾才能直接接回开头。爆炸、揭示、传送这类结尾停在别的构图上，本身接不回开头。

**怎么让每个镜头里都是同一个史蒂夫或艾利克斯？**
动画前先用三视图锁定角色，每 4 到 5 秒一拍只放一个主要动作，模型创意度保持适中（可灵里 `0.35` 到 `0.45`）。PixVerse V7 一次最多可放 30 张参考图，三视图和每个镜头的首帧可以一起放进去。

## 语言

Agent 回复与命令行 `--lang` 支持 `en`、`zh`、`zh-tw`、`ja`、`ko`、`es`、`fr`、`de`、`pt`、`ru`。

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT 许可证](LICENSE)。独立开源项目，与 Mojang Studios 或 Microsoft 无隶属或背书关系。

## 相关项目

来自 [Yuzhang Zhong](https://github.com/yuzhang-zhong) 的其他 AI 短视频与 Agent Skill 项目：

- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding)：新装 Agent Skill 安全只读探测与一页式速查卡生成工具。
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard)：用系统钥匙串替代明文 `.env` 的 API Key 隔离 CLI 与 Agent Skill。
