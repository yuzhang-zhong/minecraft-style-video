# Changelog

## 1.4.0

- Added the director episode engine: `scripts/director.mjs` turns a plain-text screenplay into a covered, blocked and paced `episode.json` plus a shot list and a story-arc chart. `render_preview.mjs --spec` shoots it with film-grammar cameras (`cinema_rig.mjs`), an acting layer (`acting.mjs`), optional bounce motion (`spring_motion.mjs`) and an edit stage (`edit_pipeline.mjs` + `film_finish.mjs`: captions, score and voxel SFX, depth of field, glow, film look, MP4 and GIF). See `references/director-episode-engine.md`.
- Added a shader-pack episode look: a warm sun key with soft shadows, sky fill and bounce, point lights from torches, lanterns, lava and the nether portal, distance haze, a hint of the game's own face shading, and rim light on players and mobs. Block textures stay nearest-neighbour; only silhouettes are supersampled. Motion plays every frame by default; `look.stopMotion` or `--stop-motion` opts into frame holds.
- Added nine voxel sets (`plains`, `cave`, `village`, `house`, `nether`, `end`, `beach`, `snowy`, `studio`) with light presets, landmarks and time of day, named voxel props (TNT, chest, crafting table, diamond ore that cracks, lantern, torch, spinning dropped items, smoke), textured `voxel` block parts in `scene_kit.mjs`, and foreground blocks for depth.
- Episode cast: player, creeper, enderman and axolotl rigs; `palette` recolours a skin; `holds` adds a torch or a diamond. The 8x8 faces gain blinks, gaze, talking mouths, brows and new expressions (angry, sad, sleepy, smirk, grin, suspicious, love, dizzy). Players can tip over (`bodyPitch`) and tilt their heads.
- The director walks a performer up to the block before mining, digging or placing it, keeps entrances out of anyone's line, picks a faceplant direction that lands in profile or away from the lens (swinging the camera past an onlooker), and plays a creeper's fuse through to the boom: smoke, a hurt flash and a fall away from the blast. A beat can set its own transition (`transition=smash_cut`).
- Episode cameras: a spring arm keeps the lens out of walls (eased, so it never pops), one sightline swing holds for a whole shot instead of flipping frame by frame, a body lying on the floor is framed whole, and the automatic foreground block picks a corner that covers no performer. Walks curve downstage around anyone standing in the way (`viaPos`), and entrances and exits play in a held frame (`camera.hold`).
- `drift_check.mjs --spec episode.json` adds Gate 6 (cinematic grammar), Gate 7 (shareability, advisory) and Gate 8 (story arc, advisory).
- Rendering speed: adaptive tracing (a 2-pixel coarse grid, tracing only where neighbours disagree), conservative bounds for grouped scenery, and a faster hypot. Shadows ignore bounding volumes.

## 1.3.1

- Added self-contained standard Agent Skill bundle at `skills/minecraft-style-video/` with `scripts/sync_skill_bundle.mjs`, enabling direct installation via `gh skill install` and `npx skills add`.
- Aligned `.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, `agents/openai.yaml`, and `package.json` with multi-host skill discovery metadata and bilingual search triggers.

## 1.3.0

- Renamed repository and skill to `minecraft-style-video` with editorial-first default English `README.md`, `README.zh-CN.md`, and 8 additional language READMEs (`docs/i18n/`) plus 10-language CLI `--lang` support.
- Expanded checked-in 9:16 short-video examples to all 6 templates (`Kling`, `Seedance`, `Hailuo`, `Wan`, `Sora`, `Runway`) and added the pre-rendered Classic Minecraft Asset Library (`assets/library/` with 6 characters/mobs and 8 canonical blocks/tools).

## 1.2.0

- Locked canonical Minecraft pixel-grid geometry across characters (`8x8x8` head, `8x12x4` torso, `4x12x4` Steve / `3x12x4` Alex limbs, `+0.5px` 3D outer skin shell), full blocks (`16x16x16` Grass Block, Diamond Ore, TNT, Crafting Table), sub-block props (`14x14x14` hinged Chest, `2x10x2` Torch/Lantern), extruded `16x16x1` tools (Diamond Pickaxe, Diamond Sword), and mobs (Creeper, Enderman, Axolotl).
- Added four zero-dependency Node.js CLI tools (`voxel_spec.mjs`, `shot_compiler.mjs`, `drift_check.mjs`, `render_preview.mjs`) with true nearest-neighbor 3D pixel-texel raymarching.
- Added bilingual `.zh.png` and `.en.png` showcase sheets (`steve_alex_turnaround_sheet`, `voxel_blocks_and_mobs_sheet`, `drift_rescue_comparison`) and three 9:16 short-video packages (`diamond-creeper-ambush`, `cozy-lantern-build`, `pro-builder-vs-noob-tnt`) with animated GIFs and audio MP4s.
