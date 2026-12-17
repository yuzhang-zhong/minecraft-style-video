<div align="center">

<img src="assets/icon.svg" width="108" height="108" alt="Minecraft Style Video icon" />

# Minecraft Style Video

Make a 9:16 Minecraft-style voxel video from a story or a build idea. This Agent Skill for Claude Code, Cursor, GitHub Copilot and Codex plans four shots, renders a local 3D animatic and writes prompts for Kling, Seedance, Hailuo, Wan or Runway. A shared design sheet keeps the cast, mobs, 8×8×8 heads and 16×16×16 blocks consistent across shots. Local rendering is free. External services may charge separately.

[![Agent Skill](https://img.shields.io/badge/Skill-SKILL.md-10b981?style=flat-square)](skills/minecraft-style-video/SKILL.md)
[![Node.js 18+ for the CLI](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#under-the-hood)
[![MIT license](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[Animated examples](#animated-examples)** · [Block & item loops](#voxel-block-and-item-loops) · [Install & quick start](#quick-start) · [Skill guide](skills/minecraft-style-video/SKILL.md)

**English** · [简体中文](README.zh-CN.md) · [More languages](#languages)

</div>

<p align="center"><a href="https://yuzhang-zhong.github.io/minecraft-style-video/#exhibit">Watch the voxel reel</a> · <a href="https://yuzhang-zhong.github.io/minecraft-style-video/#start">Try a short-film prompt</a> · <a href="https://yuzhang-zhong.github.io/minecraft-style-video/#grid">Voxel scale guide</a></p>

## Why this exists

Asking a Minecraft AI video model for "a Minecraft short" usually breaks the voxel look right away. Flat block hands grow five human fingers, crisp pixel textures blur into mush, block corners round off or gain Lego studs, and stepped pixel swords or pickaxes turn into smooth round metal rods.

This skill gives your coding agent a simple production flow so you do not have to set up Blockbench or Mine-imator just to plan a vertical short. It locks character, mob, and block proportions, splits your story into four single-action shots, catches style leaks before you spend paid video credits, and lets you watch offline 3D animatics first.

[<img src="assets/showcase/minecraft_shorts_reel.gif" width="610" alt="Four synchronized 9:16 Minecraft voxel short previews: diamond cave Creeper ambush, cozy lantern cabin build, Diamond Pro vs. Noob TNT, and Enderman grass block heist" />](assets/showcase/minecraft_shorts_reel.mp4)

## Animated examples

Each example maps out a 15-second, 4-shot vertical short. The 4-second loops below are offline 3D voxel animatics for checking framing, proportions, and shot cuts before taking the prompts to a video model. Model labels show the target prompt format. Click any preview to play its MP4 with sound.

| 01 · Diamond Creeper (`Kling`) | 02 · Cozy Lantern Cabin (`Seedance`) | 03 · Pro vs. Noob TNT (`Hailuo`) |
| :---: | :---: | :---: |
| [<img src="examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.gif" width="120" alt="Play Diamond Creeper Ambush: Steve mines glowing diamond ore before a Creeper flashes white" />](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) | [<img src="examples/cozy-lantern-build/assets/cozy_lantern_build.gif" width="120" alt="Play Cozy Lantern Cabin: Alex snaps a crafting table, hinged chest, and warm lantern onto a grass block cabin" />](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) | [<img src="examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.gif" width="120" alt="Play Pro vs Noob TNT: Noob slams a TNT block between himself and a Diamond-Armored builder" />](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) |
| Steve mines diamond ore and uncovers a swelling Creeper right behind the block.<br>[MP4](examples/diamond-creeper-ambush/assets/diamond_creeper_ambush.mp4) · [Storyboard](examples/diamond-creeper-ambush/assets/storyboard_contact_sheet.en.png) · [Prompts](examples/diamond-creeper-ambush/) | An isometric cabin build shifting from daylight blocks to warm lantern glow.<br>[MP4](examples/cozy-lantern-build/assets/cozy_lantern_build.mp4) · [Storyboard](examples/cozy-lantern-build/assets/cozy_storyboard_sheet.en.png) · [Prompts](examples/cozy-lantern-build/) | Primed TNT flashes white and swells before both builders lock eyes with the camera.<br>[MP4](examples/pro-builder-vs-noob-tnt/assets/pro_builder_vs_noob_tnt.mp4) · [Storyboard](examples/pro-builder-vs-noob-tnt/assets/tnt_storyboard_sheet.en.png) · [Prompts](examples/pro-builder-vs-noob-tnt/) |
| **04 · Redstone Piston Chain (`Wan`)** | **05 · Enderman Grass Heist (`Sora` · legacy)** | **06 · Rainy Pink Axolotl (`Runway`)** |
| [<img src="examples/redstone-chain-asmr/assets/redstone_chain_asmr.gif" width="120" alt="Play Redstone Piston Chain: sticky pistons push diamond blocks to light a Redstone Lamp cascade" />](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) | [<img src="examples/enderman-block-heist/assets/enderman_block_heist.gif" width="120" alt="Play Enderman Grass Heist: a tall Enderman steals a grass block and vibrates on eye contact" />](examples/enderman-block-heist/assets/enderman_block_heist.mp4) | [<img src="examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.gif" width="120" alt="Play Rainy Pink Axolotl: a hoodie avatar shelters a shivering pink axolotl with a warm lantern" />](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) |
| Sticky pistons push diamond blocks in sequence to light a row of Redstone Lamps.<br>[MP4](examples/redstone-chain-asmr/assets/redstone_chain_asmr.mp4) · [Storyboard](examples/redstone-chain-asmr/assets/redstone_storyboard_sheet.en.png) · [Prompts](examples/redstone-chain-asmr/) | A tall Enderman snatches a Grass Block, vibrates on eye contact, and vanishes.<br>[MP4](examples/enderman-block-heist/assets/enderman_block_heist.mp4) · [Storyboard](examples/enderman-block-heist/assets/enderman_storyboard_sheet.en.png) · [Prompts](examples/enderman-block-heist/) | Cold pixel rain gives way to warm oak shelter light and floating heart particles.<br>[MP4](examples/axolotl-rainy-shelter/assets/axolotl_rainy_shelter.mp4) · [Storyboard](examples/axolotl-rainy-shelter/assets/axolotl_storyboard_sheet.en.png) · [Prompts](examples/axolotl-rainy-shelter/) |

## Voxel block and item loops

For object-focused clips such as Redstone contraptions, chest reveals, or isometric builds, the skill preserves crisp block corners, hinged lids, glowing ore pixels, and stepped flat-pixel tools:

| Hinged chest & pixel tools | Sticky piston & Redstone Lamp | Primed TNT & blocky smoke |
| :---: | :---: | :---: |
| [<img src="assets/showcase/chest_loot_loop.gif" width="255" alt="Animated loop: a 14x14x14 hinged oak chest opens its silver latch and pops a spinning pixel diamond pickaxe and sword" />](assets/showcase/chest_loot_loop.mp4) | [<img src="assets/showcase/piston_ore_loop.gif" width="255" alt="Animated loop: a sticky piston pushes glowing diamond ore upward to light a Redstone Lamp" />](assets/showcase/piston_ore_loop.mp4) | [<img src="assets/showcase/tnt_blast_loop.gif" width="255" alt="Animated loop: a 16x16x16 TNT block flashes white, swells, and bursts into cubic voxel smoke" />](assets/showcase/tnt_blast_loop.mp4) |
| Hinged oak chest popping out a stepped pickaxe and sword ([MP4](assets/showcase/chest_loot_loop.mp4)) | Sticky piston pushing glowing diamond ore to power a lamp ([MP4](assets/showcase/piston_ore_loop.mp4)) | Flashing TNT fuse swelling into cubic white smoke ([MP4](assets/showcase/tnt_blast_loop.mp4)) |

## Quick start

### Use the Agent Skill

Install with the GitHub CLI or the cross-agent Skills CLI (Claude Code, Codex, GitHub Copilot, Cursor, Gemini CLI, and Pi):

```bash
gh skill install yuzhang-zhong/minecraft-style-video minecraft-style-video
npx skills add https://github.com/yuzhang-zhong/minecraft-style-video --skill minecraft-style-video
```

You can also copy [`skills/minecraft-style-video/`](skills/minecraft-style-video/) straight into your agent host's skills folder (such as `~/.codex/skills/minecraft-style-video`, `~/.copilot/skills/minecraft-style-video`, or `~/.claude/skills/minecraft-style-video`).

Once installed, prompt your agent with a story idea:

```text
Use $minecraft-style-video to plan a 15-second 9:16 isometric build short where Alex
snaps a Crafting Table, a hinged Chest, and a glowing Lantern onto a Grass Block cabin
beside a pink Axolotl. Give me the block & character card, reference prompts, and a 4-shot Kling I2V storyboard.
```

You can also paste a broken clip description and ask the skill to fix it:

```text
My Kling clip of a Minecraft character holding a diamond sword grew five human fingers and turned the blade into smooth metal.
Rewrite the first-frame prompt, motion prompt, and negative prompt for that shot.
```

### Direct a whole episode locally

Since 1.4.0 the CLI can shoot a full machinima from a plain-text screenplay. `director.mjs` covers and paces the scenes (establishing wide, two-shot, singles, reactions, inserts). `render_preview.mjs --spec` renders it with film-grammar cameras, an acting layer and shader-pack light (torches, lanterns, lava, haze), then cuts, captions and scores it into an MP4.

```bash
node scripts/director.mjs --script ./my-episode/script.txt --out ./my-episode/episode.json
node scripts/drift_check.mjs --spec ./my-episode/episode.json --lang en
node scripts/render_preview.mjs --spec ./my-episode/episode.json --out-dir ./my-episode/out --quality draft
```

The screenplay format, sets, cast rigs and props are in [the director guide](references/director-episode-engine.md).

**Every player, their own skin.** `"theme3d": "auto"` generates a whole skin per cast member that changes per episode, and `"look": "red hoodie, blue jeans, black ponytail, glasses"` (or `红色卫衣、牛仔裤、黑色马尾、戴眼镜`) builds one from words: 12 hairstyles, 8 hats, 11 tops with stripes or plaid, shorts, skirts and dresses, glasses, beards and freckles, in the canonical 8x8 / 8x12 layout. In a screenplay: `look=` on a CAST entry, `LOOK <id>:` and `LOOKSEED:`. See [character looks](references/character-looks.md).

## How a voxel short stays consistent

Video models keep blocky proportions best when you anchor the cast with a [three-view turnaround](assets/showcase/steve_alex_turnaround_sheet.en.png) before animating, stick to one main action per 4-5 second beat, and keep model creativity moderate (`0.35` to `0.45` in Kling) so pixel edges stay sharp. See the [anti-drift comparison](assets/showcase/drift_rescue_comparison.en.png) and the [workflow diagram](docs/pipeline.svg) for common failure patterns and fixes.

## Good to know

The planning, prompt compilation, and drift-checking scripts run on Node.js 18+ with zero npm dependencies and zero video-model API keys. Local 3D preview rendering in `render_preview.mjs` currently uses Windows PowerShell `System.Drawing` and `ffmpeg`.

Local MP4 and GIF files are offline 3D animatics for reviewing framing, lighting mood, and pacing. Run the compiled prompts in Kling, Seedance/Jimeng, Hailuo, Wan, or Runway when you are ready for finished diffusion clips. OpenAI discontinued Sora in 2026; the `sora` profile stays only so older prompt packs still compile.

PixVerse V7 (Dec 2026) accepts up to 30 reference images in one generation. Attach the turnaround sheet and every shot's first-frame keyframe together and the same Steve, Alex or mob stays on model across all four beats. The [model prompt playbook](references/model-prompt-playbook.md#pixverse-v7-multi-reference-formula) has a worked example.

<a name="under-the-hood"></a>

<details>
<summary>Under the hood: CLI commands, scripts, and references</summary>

Run the CLI tools directly from the repository root on Node.js 18+ to lock `8x8x8` heads, flat block hands, and stepped props such as a pixel diamond sword or pickaxe before sending a Minecraft AI video prompt to a diffusion model:

```bash
node scripts/voxel_spec.mjs --archetype steve-miner --object diamond-ore --held-item diamond-pickaxe --shader bsl-sunlight --name "Steve" --lang en
node scripts/shot_compiler.mjs --template diamond-creeper-ambush --duration 15 --engine kling --shader rtx-emissive --lang en
node scripts/drift_check.mjs --prompt "A cute Minecraft boy holding a round metal sword with five fingers mines ore and runs away" --engine kling --mode t2v --lang en
```

| Script | Role |
| --- | --- |
| [`scripts/voxel_spec.mjs`](scripts/voxel_spec.mjs) | Generates character, mob, and block spec cards with turnaround and isometric block prompts. |
| [`scripts/shot_compiler.mjs`](scripts/shot_compiler.mjs) | Builds 9:16 beat sheets and I2V/T2V prompts for Kling, Seedance, Hailuo, Wan, and Runway (plus a legacy `sora` profile). |
| [`scripts/drift_check.mjs`](scripts/drift_check.mjs) | Audits Minecraft AI video prompts for human fingers on flat block hands, smooth metal blades instead of a stepped pixel diamond sword, blurry textures, and action overload, then outputs a patched prompt. |
| [`scripts/render_preview.mjs`](scripts/render_preview.mjs) | Renders local 3D turnarounds, contact sheets, object loops, GIFs, and MP4s (Windows PowerShell + `ffmpeg`). |

Reference guides: [Skill guide (`SKILL.md`)](skills/minecraft-style-video/SKILL.md) · [Voxel geometry, blocks, and shaders](references/voxel-geometry-blocks-and-shaders.md) · [Model prompt playbook](references/model-prompt-playbook.md) · [Drift fixes](references/rescue-and-anti-drift.md) · [Pacing and audio](references/short-video-beats-and-audio.md) · [Story and build templates](references/viral-archetypes-catalog.md) · [Preset catalog](references/classic-minecraft-catalog.md)

Local verification:

```bash
npm run validate && npm run test:discovery && npm test
```

</details>

<details>
<summary>Minecraft voxel 9:16 video: local animatic and common scenes</summary>

### Minecraft voxel 9:16 video & Minecraft animatic without Blockbench installed

- **Stopping chrome blades, texture smearing, and finger drift with negative prompts:** In a **Minecraft voxel 9:16 video**, when a pixel sword looks like chrome or shiny steel when it swings, when Steve keeps getting fingers (or gets individual fingers picking up a torch), when Creeper face texture smearing hits pixels between a wide shot and closeup, or when grass terrain surface pixels look like tiny plastic bricks without voxel blocks, `drift_check.mjs` is a prompt checker with negative prompts that flags realistic hands, soft gradients, smearing, and smooth metal before generating. Compile Runway, Wan, Kling, or Seedance negative prompts to stop a pixel sword becoming smooth metal, match Creeper markings, keep square clouds, keep a block water surface with square ripples, keep pixel shadows around a voxel torch flicker storyboard without flicker gradients, and write a snowy cave mining clip where terrain blocks still look crisp while square snow is falling through square clouds.
- **Portrait format storyboards, Enderman doorway teleport timing, and Axolotl swim loops:** Plan a **Minecraft voxel 9:16 video** or **Minecraft animatic without Blockbench installed** in Claude Code, Codex, or Cursor: outline a portrait format shot list where a Creeper appears in the background without ruining the gag, sketch a cave reveal scene with torch flicker, stage an inventory gag list with `8x8x8` inventory props, or frame bridge building storyboard shots with clear silhouettes in portrait format. Block Enderman doorway timing or an Enderman teleport doorway reveal so the Enderman stays in exactly the same spot before the teleport cut with fixed framing and hard cuts, frame a cave water animation and Axolotl swim loop with bright Axolotls and square surface ripples so the swim tail stays in view, or preview TikTok farm harvest loop timing and Redstone piston animation timing extending one `16x16x16` block without shake before you commit.

### Minecraft animatic without Blockbench installed: teleport & minecart Q&A

- **How do I preview minecart camera movement locally without Blockbench?** Run `director.mjs` and `render_preview.mjs` to render a **Minecraft animatic without Blockbench installed** locally: preview Minecraft minecart camera movement, teleport doorway cuts, cave swim water ripples, or a minecart ride locally without installing Blockbench, check an overhead crafting camera angle, or test putting little `8x8x8` voxel props next to full `16x16x16` terrain blocks with crisp pixels (`ffmpeg` for MP4/GIF).

</details>

## Languages

Agent replies and CLI `--lang` output support `en`, `zh`, `zh-tw`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, and `ru`.

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT License](LICENSE). Independent open-source project, not affiliated with or endorsed by Mojang Studios or Microsoft.

## Related projects

More AI video and Agent Skill projects by [Yuzhang Zhong](https://github.com/yuzhang-zhong):

- [roblox-style-video](https://github.com/yuzhang-zhong/roblox-style-video): 9:16 Roblox R6/R15 blocky-avatar short-video Agent Skill, Cast Acting Sheets, and local 3D renderer.
- [lego-style-video](https://github.com/yuzhang-zhong/lego-style-video): 9:16 LEGO-style brickfilm stop-motion short-video Agent Skill and local 3D previewer.
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding): Post-install read-only Agent Skill probe that builds a one-page cheat sheet of hidden commands and prompts.
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard): Zero-dependency OS keychain API key vault CLI and Skill to keep `.env` secrets away from coding agents.
