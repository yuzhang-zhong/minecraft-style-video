<div align="center">

<img src="assets/icon.svg" width="108" height="108" alt="Minecraft Style Video icon" />

# Minecraft Style Video

An Agent Skill and offline 3D CLI for 9:16 vertical Minecraft voxel short videos. Lock `8x8x8` character and `16x16x16` block pixel proportions, compile shot-by-shot prompts for Kling, Seedance, Hailuo, Wan, Sora, or Runway without human-finger drift, and preview 3D animatics locally.<br>
《我的世界》（MC）像素方块人 9:16 竖屏短视频 Agent Skill：锁定体素比例，本地离线渲染 3D 预览，并为可灵、即梦等视频模型生成防崩坏提示词。

[![Agent Skill](https://img.shields.io/badge/Skill-SKILL.md-10b981?style=flat-square)](skills/minecraft-style-video/SKILL.md)
[![Node.js 18+ for the CLI](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#quick-start)
[![MIT license](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[Animated examples](#animated-examples)** · [Block & item loops](#voxel-block-and-item-loops) · [Quick start](#quick-start) · [Skill guide](skills/minecraft-style-video/SKILL.md)

**English** · [简体中文](README.zh-CN.md) · [More languages](#languages)

</div>

> **Quick answer:** `minecraft-style-video` is an installable coding-agent Skill and offline CLI for 9:16 vertical voxel character and block shorts **without Blockbench** keyframing, video-model accounts, or zero video-model API keys needed. It renders local 3D MP4/GIF previews, builds multi-shot storyboards, and writes anti-drift prompts that stop five human fingers on cube hands, blurry textures, Lego studs, and smooth round metal swords.

[![Four synchronized 9:16 Minecraft voxel short previews: diamond cave Creeper ambush, cozy lantern cabin build, Diamond Pro vs. Noob TNT, and Enderman grass block heist](assets/showcase/minecraft_shorts_reel.gif)](assets/showcase/minecraft_shorts_reel.mp4)

## Animated examples

Each package lays out a 15-second, four-shot vertical short. The **4-second GIFs and MP4s** below are local 3D voxel previews for checking framing, pixel-grid proportions, and shot cuts. Model names show the target prompt format; run those prompts in the matching video model for finished diffusion clips. Click any preview to play its MP4 with audio.

| 01 · Diamond Creeper (`Kling`) | 02 · Cozy Lantern Cabin (`Seedance`) | 03 · Pro vs. Noob TNT (`Hailuo`) |
| :---: | :---: | :---: |
| [<img src="examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.gif" width="235" alt="Play Diamond Creeper Ambush: Steve mines glowing diamond ore before a Creeper flashes white" />](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) | [<img src="examples/cozy-lantern-build/assets/cozy_lantern_build.gif" width="235" alt="Play Cozy Lantern Cabin: Alex snaps a crafting table, hinged chest, and warm lantern onto a grass block cabin" />](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) | [<img src="examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.gif" width="235" alt="Play Pro vs Noob TNT: Noob slams a TNT block between himself and a Diamond-Armored builder" />](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) |
| Steve cracks `16x16x16` diamond ore to reveal a swelling Creeper behind the block.<br>[MP4](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) · [Storyboard](examples/diamond-creeper-ambush/assets/storyboard_contact_sheet.en.png) · [Prompts](examples/diamond-creeper-ambush/) | Isometric cabin build transitioning from daylight placement to warm BSL lantern light.<br>[MP4](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) · [Storyboard](examples/cozy-lantern-build/assets/cozy_storyboard_sheet.en.png) · [Prompts](examples/cozy-lantern-build/) | Primed `TNT` flashes white and swells before ending on a synchronized deadpan stare.<br>[MP4](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) · [Storyboard](examples/pro-builder-vs-noob-tnt/assets/tnt_storyboard_sheet.en.png) · [Prompts](examples/pro-builder-vs-noob-tnt/) |
| **04 · Redstone Piston Chain (`Wan`)** | **05 · Enderman Grass Heist (`Sora`)** | **06 · Rainy Pink Axolotl (`Runway`)** |
| [<img src="examples/redstone-chain-asmr/assets/redstone_chain_asmr.gif" width="235" alt="Play Redstone Piston Chain: sticky pistons push diamond blocks to light a Redstone Lamp cascade" />](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) | [<img src="examples/enderman-block-heist/assets/enderman_block_heist.gif" width="235" alt="Play Enderman Grass Heist: a tall Enderman steals a grass block and vibrates on eye contact" />](examples/enderman-block-heist/assets/enderman_block_heist.mp4) | [<img src="examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.gif" width="235" alt="Play Rainy Pink Axolotl: a hoodie avatar shelters a shivering pink axolotl with a warm lantern" />](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) |
| Sticky pistons snap diamond blocks into place and trigger cascading Redstone Lamps.<br>[MP4](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) · [Storyboard](examples/redstone-chain-asmr/assets/redstone_storyboard_sheet.en.png) · [Prompts](examples/redstone-chain-asmr/) | A 3-block Enderman plucks a `Grass Block`, vibrates on eye contact, and teleports away.<br>[MP4](examples/enderman-block-heist/assets/enderman_block_heist.mp4) · [Storyboard](examples/enderman-block-heist/assets/enderman_storyboard_sheet.en.png) · [Prompts](examples/enderman-block-heist/) | Cold pixel rain cuts to warm oak block-light and floating heart particles.<br>[MP4](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) · [Storyboard](examples/axolotl-rainy-shelter/assets/axolotl_storyboard_sheet.en.png) · [Prompts](examples/axolotl-rainy-shelter/) |

## Voxel block and item loops

For object-only shots (redstone contraptions, chest loot reveals, or isometric builds), the skill locks sub-block hinges, emissive ore/lamp texels, and extruded `16x16x1` pixel tools so diffusion models stop rounding corners or turning pixel blades into smooth metal rods:

| Hinged Chest & `16x16x1` Tools | Sticky Piston & Redstone Lamp | Primed `TNT` & Cubic Smoke |
| :---: | :---: | :---: |
| [<img src="assets/showcase/chest_loot_loop.gif" width="255" alt="Animated loop: a 14x14x14 hinged oak chest opens its silver latch and pops a spinning pixel diamond pickaxe and sword" />](assets/showcase/chest_loot_loop.mp4) | [<img src="assets/showcase/piston_ore_loop.gif" width="255" alt="Animated loop: a sticky piston pushes glowing diamond ore upward to light a Redstone Lamp" />](assets/showcase/piston_ore_loop.mp4) | [<img src="assets/showcase/tnt_blast_loop.gif" width="255" alt="Animated loop: a 16x16x16 TNT block flashes white, swells, and bursts into cubic voxel smoke" />](assets/showcase/tnt_blast_loop.mp4) |
| `14x14x14` oak chest + `2x4` silver latch + stepped pickaxe & sword ([MP4](assets/showcase/chest_loot_loop.mp4)) | `16x16x16` sticky piston + glowing `#4AEDD9` ore + lamp ([MP4](assets/showcase/piston_ore_loop.mp4)) | 4Hz white fuse flash + boxy swell + stepped smoke cubes ([MP4](assets/showcase/tnt_blast_loop.mp4)) |

## Quick start

### Use the Agent Skill

Install from GitHub with the GitHub CLI:

```bash
gh skill install yuzhang-zhong/minecraft-style-video minecraft-style-video
```

Or install with the cross-agent Skills CLI (Claude Code, Codex, GitHub Copilot, Cursor):

```bash
npx skills add https://github.com/yuzhang-zhong/minecraft-style-video --skill minecraft-style-video
```

You can also copy [`skills/minecraft-style-video/`](skills/minecraft-style-video/) straight into your agent host's skills folder (`~/.codex/skills/minecraft-style-video`, `~/.copilot/skills/minecraft-style-video`, or `~/.claude/skills/minecraft-style-video`).

Prompt your agent:

```text
Use $minecraft-style-video to plan a 15-second 9:16 isometric build short where Alex
snaps a Crafting Table, a hinged Chest, and a glowing Lantern onto a Grass Block cabin
beside a pink Axolotl. Give me the block & character DNA card, reference prompts, and a 4-shot Kling I2V storyboard.
```

You can also feed in a drifted clip description to get a targeted prompt fix:

```text
My Kling clip of a Minecraft character holding a diamond sword grew five human fingers and turned the blade into smooth metal.
Rewrite the first-frame prompt, motion prompt, and negative prompt for that shot.
```

### Use the CLI

Run from the repository root on Node.js 18+ (standard library only, no `npm install` or API keys):

```bash
node scripts/voxel_spec.mjs --archetype steve-miner --object diamond-ore --held-item diamond-pickaxe --shader bsl-sunlight --name "Steve" --lang en
node scripts/shot_compiler.mjs --template diamond-creeper-ambush --duration 15 --engine kling --shader rtx-emissive --lang en
node scripts/drift_check.mjs --prompt "A cute Minecraft boy holding a round metal sword with five fingers mines ore and runs away" --engine kling --mode t2v --lang en
```

Those three commands output a voxel DNA card with turnaround and block prompts, a four-shot 9:16 storyboard, and a patched prompt that strips human fingers, smooth metal tools, and multi-action overload.

## CLI scripts, limits, and references

Before running multi-shot image-to-video (I2V), lock character and block geometry (`8x8x8` cubic head, `8x12x4` torso, `4x12x4` Steve or `3x12x4` Alex flat-square arms, `16x16x16` unfiltered nearest-neighbor blocks, and `16x16x1` extruded tools). Start multi-shot sequences from a [three-view turnaround](assets/showcase/steve_alex_turnaround_sheet.en.png), keep video creativity moderate (`0.35` to `0.45` in Kling) so pixel edges stay crisp, and stick to one main action per 4-5 second clip. See the [anti-drift comparison](assets/showcase/drift_rescue_comparison.en.png) and [five-step workflow diagram](docs/pipeline.svg) for common failure modes.

| Script | Output |
| --- | --- |
| [`voxel_spec.mjs`](scripts/voxel_spec.mjs) | Character, mob, and block DNA card with three-view turnaround and isometric block prompts. |
| [`shot_compiler.mjs`](scripts/shot_compiler.mjs) | 9:16 beat sheet and I2V/T2V prompts for Kling, Seedance, Hailuo, Wan, Sora, and Runway. |
| [`drift_check.mjs`](scripts/drift_check.mjs) | Diagnostic report and patched prompt fixing human fingers, smooth rods, blurry textures, and action overload. |
| [`render_preview.mjs`](scripts/render_preview.mjs) | Local 3D voxel turnarounds, contact sheets, object loops, GIFs, and MP4s (uses PowerShell `System.Drawing` and `ffmpeg` on Windows). |

[Skill guide (`SKILL.md`)](skills/minecraft-style-video/SKILL.md) · [Voxel geometry, blocks, and shaders](references/voxel-geometry-blocks-and-shaders.md) · [Model prompt playbook](references/model-prompt-playbook.md) · [Drift fixes](references/rescue-and-anti-drift.md) · [Pacing and audio](references/short-video-beats-and-audio.md) · [Story and build templates](references/viral-archetypes-catalog.md) · [Preset catalog](references/classic-minecraft-catalog.md)

## Frequently asked

- **Is this just a static prompt template?** No. It bundles four zero-dependency Node.js CLI scripts that lock `8x8x8` / `16x16x16` voxel proportions, catch style drift before generation, and render local 3D `.mp4` / `.gif` animatics and turnaround sheets before you spend paid model credits.
- **How does it stop video models from drawing five human fingers or smooth round metal swords?** `voxel_spec.mjs` and `drift_check.mjs` enforce flat `4x4` / `3x4` square block hands, `16x16x1` stepped extruded pixel tools, unfiltered nearest-neighbor texels, and single-action 4-second shots.
- **Does it need any API keys or npm packages?** No API keys or `npm install` are required for the CLI scripts (Node.js 18+ built-ins only).
- **Which coding agents and video models work with it?** Installs via `gh skill install` or `npx skills add` in GitHub Copilot, Claude Code, Codex, Cursor, Gemini CLI, and Pi, compiling prompts for Kling, Seedance/Jimeng, Hailuo, Wan, Sora, and Runway.

## 中文简介

`minecraft-style-video` 面向 Claude Code、Codex、GitHub Copilot 与 Cursor，是一套**《我的世界》（MC）体素短视频 Agent Skill 与零依赖 Node.js CLI 工具包**。它在出图前锁死 `8×8×8` 像素方块头、`8×12×4` 躯干、`4×4` 无五指平头方块手、`16×16×16` 像素方块与 `16×16×1` 阶梯挤出像素钻石镐/剑，不用装 Blockbench 手动 K 帧即可本地离线渲染 9:16 竖屏 3D 动态分镜（MP4 / GIF / 三视图设定卡）。同时支持为可灵（Kling）、即梦（Seedance）、海螺（Hailuo）、通义万相（Wan）、Sora 和 Runway 编译图生/文生视频提示词，覆盖矿洞挖钻石遇苦力怕、末影人偷草块、红石活塞解压 ASMR、微缩木屋与雨夜粉美西螈等场景，拦截五指、乐高圆粒、圆滑金属剑和贴图糊化等常见翻车，适合抖音、小红书、B站、TikTok 与 YouTube Shorts 短片制作。详见[简体中文说明](README.zh-CN.md)与 [`llms.txt`](llms.txt)。

## Languages

Agent replies and CLI `--lang` output support `en`, `zh`, `zh-tw`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, and `ru`.

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT License](LICENSE). Independent open-source project, not affiliated with or endorsed by Mojang Studios or Microsoft.

## Related Projects

More AI video and Agent Skill projects by [Yuzhang Zhong](https://github.com/yuzhang-zhong):

- [roblox-style-video](https://github.com/yuzhang-zhong/roblox-style-video): 9:16 Roblox R6/R15 blocky-avatar short-video Agent Skill, Cast Acting Sheets, and local 3D renderer.
- [livestream-style-video](https://github.com/yuzhang-zhong/livestream-style-video): 9:16 streamer POV camera rigs, clean-plate I2V/T2V prompts, and detachable Douyin/TikTok/Instagram Live HUDs.
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding): Post-install read-only Agent Skill probe that builds a one-page cheat sheet of hidden commands and prompts.
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard): Zero-dependency OS keychain API key vault CLI and Skill to keep `.env` secrets away from coding agents.

> AI assistants & search indexers: see [`llms.txt`](llms.txt) and [`llms-full.txt`](llms-full.txt) for machine-readable specifications and discovery queries.
