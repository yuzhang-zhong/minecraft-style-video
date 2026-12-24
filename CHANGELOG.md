# Changelog

## Unreleased

- **Shorter `llms.txt`, generated `llms-full.txt`**: `llms.txt` is now a plain summary with links, and `llms-full.txt` is built from it and the README by `scripts/build_llms.mjs`; `npm run validate` fails when it is stale. The local discovery check no longer requires query phrases to appear in the docs, which is what had filled them with keyword lists.
- **Seedance 2.6** (`scripts/engines.mjs`): the `seedance` entry now carries what the model does in one generation (4 to 30 seconds, cuts between shots, sound with the picture). `onePassPrompt` turns any story that fits into one timed prompt, and the storyboard prints it after the single-shot prompts (`onePass` in `--json`). Other engines and longer stories are unchanged.

## 1.5.0

- **Character looks** (`scripts/look_kit.mjs`, new; see `references/character-looks.md`): every cast member can look different and the look can be written in words. `"theme3d": "auto"` (or `CAST: ava=auto:Ava`) generates a coherent outfit: top, bottoms, shoes, hair colour and style, skin, sometimes a hat or a face detail. Generated looks change per episode (seeded by `lookSeed`, else the title), stay the same on every re-render, and are kept apart (no two near-identical tops, no repeated hair).
- **Looks in words**, English or Chinese, on any cast member: `"look": "red hoodie, blue jeans, black ponytail, glasses"` / `红色卫衣、牛仔裤、黑色马尾、戴眼镜`. On a preset only the named parts change; on `auto` the named parts are kept and the rest is chosen to go with them. About 60 colour names with light / dark / pastel, 11 tops, 5 bottoms, stripes / plaid / star / heart, 12 hairstyles, 8 hats, glasses, sunglasses, beard, mustache, freckles and blush, skin tones and `kid`. An inner top named with a jacket, coat or suit shows underneath it. `preset~2` (or `variant=2`) is the preset in another colourway.
- **Director**: `look=red hoodie+black ponytail` on a CAST entry, `LOOK <id>: …` lines and `LOOKSEED: …`. The shot list header gains a **Cast looks / 角色造型** line saying what each dressed member wears. `resolveEpisodeLooks(spec)` and `describeEpisodeLooks(spec, lang)` in `render_preview.mjs` give the same for tools.
- **Generated skins**: a look becomes a whole skin with the canonical layout (8x8 head faces, 8x12 torso front and back, sleeve length, 4 or 3 pixel arms): fringes, sideburns and long hair in texels; tee, hoodie, shirt, open jacket over an inner top, suit and tie, sweater, tank top, dress, coat, jersey and tunic; stripes and plaid all the way round, a star or a heart on the chest, overalls with straps and buckles; shorts, skirts and dresses with bare legs; glasses, sunglasses, beard, mustache, freckles and blush on the face. Voxel pieces carry what a texture can't: ponytail, pigtails, bun, spikes, a curly top layer, cap brim, top hat, chef hat, crown, headphones and a bow. Only colours on a preset (`steve` + `red shirt`) recolour the canonical skin. The episode face layer plays on generated skins as on the canonical ones. Plates are re-rendered once (`PLATE_RENDERER_VERSION`).
- **What changes for existing scripts**: nothing. A cast member without `auto`, `look` or `~N` renders exactly as in 1.4.0; explicit colours (`colors`, `palette`, `customPalette`) still win over a look.
- Tests: `tests/look_tests.mjs` (parsing in both languages, layering, seeds, keeping a cast apart, the renderer's cast looks, the director's LOOK lines, complete generated skins).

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
