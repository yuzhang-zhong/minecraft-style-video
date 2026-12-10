# Director Episode Engine (1.4.0)

The local renderer can shoot a story the way a machinima crew would. A director script covers
and paces the scenes, film-grammar cameras frame the players and mobs, and an acting layer
moves them between key poses. An edit stage then cuts, captions, scores and finishes the
plates under shader-pack light.

## Pipeline

```text
script.txt ──director.mjs──▶ episode.json + shotlist.md + story_arc.svg
episode.json ──drift_check.mjs --spec──▶ Gates 6–8
episode.json ──render_preview.mjs --spec──▶ plates (depth in alpha) ──edit──▶ MP4 + GIF + boards
```

| Module | Role |
| --- | --- |
| `director.mjs` | Parses the screenplay and applies coverage rules: an establishing wide, a two-shot then singles, reactions, inserts. It avoids jump cuts, times dialogue for reading, and adds a cold open, slate chips and an end title. Before block work (mine, dig, place, build) it walks the performer up to the block in a move shot. |
| `cinema_rig.mjs` | Solves `size` / `subject` / `angle` / `lens` / `move` into a camera at every instant, avoiding occluders and adding handheld noise. |
| `acting.mjs` | Gestures (shrug, hands on hips, fist pump, cry …), anticipation and settle, talk beats, blinks and gaze. |
| `spring_motion.mjs` | Optional `--motion bounce`: squash, overshoot and settle on moves. |
| `edit_pipeline.mjs` | Timeline, transitions, ASS captions, slate and end title, soundtrack and voxel SFX (`dig`, `place`, `break`, `pickup`, `level_up`, `fuse`, `hurt`, `door`, `grass_step`), delivered at -14 LUFS. |
| `film_finish.mjs` | Film looks (LUT), glow on torches, lanterns, glowstone and lava, depth of field from the depth plates, grain, and optional frame holds. |
| `story_arc.mjs` | Story rise and fall, attention drops, the strongest moment (Gate 8). |
| `scene_kit.mjs` | Free-form props and sets, including textured `voxel` block parts on the 0.88 block grid (`{ shape: "voxel", blocks: [2, 1, 1], texture: "oak_planks" }`, `slab`). |

## Cast, sets and props

- **Rigs**:
  - `player`: Steve proportions, with the `steve`, `alex`, `knight` and `hoodie` skins.
  - `creeper`: `pose: "fuse"` swells and flashes.
  - `enderman`: screams with `pose: "scream"` and carries a grass block with `holds: "grass"`.
  - `axolotl`.
- **Recolouring**: `cast.palette` (`shirt`, `pants`, `skin`, `hair`, `shoes`, `eyes`) recolours
  a skin and keeps its pixel shading.
- **Held items**: `holds` is one of `pickaxe`, `sword`, `torch`, `lantern`, `diamond` or `tnt-mini`.
- **Faces**: 8x8 pixel faces with blinks, gaze (the pupils step a texel), talking mouths and
  brows. Expressions: `smile`, `happy`, `grin`, `deadpan`, `shocked`, `panic`, `tears`, `sad`,
  `angry`, `sleepy`, `smirk`, `suspicious`, `love`, `dizzy`.
- **Sets**: `plains`, `cave`, `village`, `house`, `nether`, `end`, `beach`, `snowy`, `studio`.
  Each set has its own light preset, sky, block floor, point lights (torches, lanterns, lava,
  the nether portal) and named landmarks such as `ore`, `torch`, `door`, `crafting_table`,
  `chest`, `portal` and `lava`. Use landmarks as gaze targets and camera subjects.
- **Time of day**: `time: "sunset" | "night" | "noon"` relights the outdoor sets.
- **Named props** (`shot.props[].type`): `pos` is `[x, height above the floor, z]`.
  - `block`, with any texture.
  - `tnt` (`lit` flashes).
  - `chest` (`open`, `opening`).
  - `crafting_table`.
  - `diamond_ore` (`mining: true` cracks it through the shot).
  - `diamond_block`, `redstone_lamp`, `piston`, `lantern`, `torch`.
  - Spinning dropped items: `diamond`, `pickaxe`, `sword`, `heart`.
  - `smoke`.
- **Quick blocks**: `shot.blocks[]` places or knocks away blocks (`pos`, `moveTo`, `texture`).
- **Custom light**: `spec.lights[]` adds your own point lights.

## What makes it read as a shader-pack machinima

- **Shader-pack light** comes from a warm sun key with soft shadows, a sky fill and a warm bounce. Point lights from
  torches and lanterns fall off over a few blocks. Distance haze, a hint of the game's own face
  shading (tops brighter than sides), a saturation lift and a filmic curve finish the look.
  Players and mobs get a thin rim of sky light on their silhouettes.
- **Crisp texels**: block textures are nearest-neighbour 16x16 on the 0.88 world-unit block.
  Only silhouettes are supersampled, so texel edges stay pixel-sharp.
- **Depth of field** applies to every shot of the cinematic style. Film-grammar cameras keep
  their subjects and anyone standing behind them sharp; only the set falls off.
- **Foreground framing**: `camera.foreground` puts a block close to the lens in a lower corner.
  It uses the set's own texture by default, or `{ texture }`. A moving camera slides past it.
  `"auto"` (the director's default) tries both corners and keeps the first one where the block
  covers no performer; with no free corner the shot plays without it. `"left"` / `"right"` pin it.
- **The lens stays in open air**: like a game's third-person camera, a spring arm pulls the
  camera in front of a wall it slipped into or behind, so a truck or orbit along a cave wall
  never ends up inside the stone. The pull eases in before the wall and out after it. Scenery
  right next to the subject (a fence, a doorframe) is framing and stays. `camera.springArm: false`
  opts out.
- **Steady coverage**: when someone crosses between the lens and the subject, the camera swings
  around the subject once for the whole shot, in one direction, instead of flipping sides frame
  by frame.
- **Bodies on the floor**: a performer whose shot ends in `faceplant` or `plank_fall` is framed
  where the body lands, and the frame widens to hold the whole body.
- **Every frame by default**: motion plays at the delivery frame rate. `look.stopMotion: "twos"`
  (or `--stop-motion 12`) holds pictures for a stepped, stop-motion feel.
- **Slate and end title**: a scene heading becomes a small time / place chip in the corner
  (`shot.slate`), and the film's title lands over the last picture (`spec.endTitle`).

## Physical comedy and mobs

- **Faceplants never fall into the lens.** The director picks the fall: across the frame in
  profile, or diagonally away from the camera, onto free floor inside the set and clear of
  anyone still standing. If an onlooker would hide the fall, the camera swings to the faller's
  side to see past them.
- **Entrances stay in view.** A performer or mob that enters is never parked straight behind
  (or in front of) someone already on the set; the mark slides sideways until both read. The
  entrance walks into a frame that waits for it (`camera.hold: "end"` composes the shot on where
  everyone ends up, with the nearest onlooker in it); an exit walks out of one (`hold: "start"`).
  In the cave and the house, "offscreen" is just inside the side wall.
- **Walks go around people.** A walk whose straight line would pass through or right behind
  someone standing on the set curves downstage of them (`viaPos`, a point the walk passes
  halfway), so the walker stays in view.
- **Creepers**: `[action boom fuse sfx=fuse]` starts the hiss, and the creeper keeps swelling
  and flashing in every shot until a beat with `sfx=boom` sets it off. That shot leaves smoke
  where it stood, removes it from the rest of the scene, flashes the caught player red, and
  throws a faceplant away from the blast.
- **A beat's own way in**: `transition=smash_cut` (or any transition name, such as `dip_white`)
  on a beat cuts into its shot that way, for example `[gag steve faceplant transition=smash_cut sfx=boom]`.

## Inserts

`size: "insert"` with a landmark or prop as the subject shoots the item alone. Players standing
between the lens and the item, or right next to it, are left out of that shot;
`keepActors: true` keeps them.

## Gates 6–8 (episode specs)

`node scripts/drift_check.mjs --spec episode.json --lang zh`

- **6 Cinematic grammar** (part of the verdict): checks for:
  - a hook within 3 s;
  - an establishing shot per place;
  - variety in shot sizes, and no jump cuts;
  - dialogue shots long enough to read;
  - camera language and smooth motion;
  - no over-long static takes, and a sane average shot length.
- **7 Shareability** (advisory): checks for:
  - a character readable in the opening frame;
  - hook text, captions and sound;
  - pacing and the share of close-ups;
  - an ending that invites a comment.
- **8 Story arc** (advisory): checks for:
  - an opening question, and the first trouble early;
  - something new every few seconds;
  - turns that somebody reacts to;
  - a strongest moment late, and an ending that does not run on.

Borrow story shape and attention thinking from films you like, not their templates. The
director supplies structure; the gag and the characters are yours.
