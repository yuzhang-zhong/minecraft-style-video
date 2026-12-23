import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildVoxelSpec } from "../scripts/voxel_spec.mjs";
import { compileStoryboard } from "../scripts/shot_compiler.mjs";
import { inspectPrompt } from "../scripts/drift_check.mjs";
import { ENGINES, engineTag, legacyKeywords, lookupEngine, onePassPrompt, resolveEngine, unmarkedLegacyMentions } from "../scripts/engines.mjs";
import { cjkProse } from "../scripts/readme_language.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("voxel_spec locks 8x8x8 head, +0.5px 3D skin layer, 16x16x16 blocks, and 16x16x1 extruded tools", () => {
  const spec = buildVoxelSpec({
    archetype: "steve-miner",
    object: "diamond-ore",
    heldItem: "diamond-pickaxe",
    shader: "bsl-sunlight",
    name: "Steve"
  });
  assert.equal(spec.name, "Steve");
  assert.equal(spec.rig, "steve-wide");
  assert.equal(spec.object, "diamond-ore");
  assert.equal(spec.heldItem, "diamond-pickaxe");
  assert.match(spec.turnaroundPromptEn, /8x8x8 cubic head/);
  assert.match(spec.turnaroundPromptEn, /flat 4x4 square pixel-block hands/);
  assert.match(spec.turnaroundPromptEn, /extruded 16x16x1 3D pixel-art Minecraft Diamond Pickaxe/);
  assert.match(spec.objectPromptEn, /16x16x16 Minecraft Diamond Ore block/);
  assert.match(spec.negativePromptEn, /Roblox cylindrical barrel head/);
  assert.match(spec.negativePromptEn, /Lego C-shaped claw hands/);
});

test("shot_compiler generates 4 shots for 15s and 8 shots for 30s with engine syntax", () => {
  const klingPlan = compileStoryboard({
    template: "diamond-creeper-ambush",
    duration: 15,
    engine: "kling",
    shader: "rtx-emissive"
  });
  assert.equal(klingPlan.shotCount, 4);
  assert.equal(klingPlan.shots[0].timeWindow, "0.0s–3.8s");
  assert.match(klingPlan.shots[0].i2vPromptZh, /可灵Kling I2V/);

  const hailuoPlan = compileStoryboard({
    template: "pro-builder-vs-noob-tnt",
    duration: 30,
    engine: "hailuo",
    shader: "bare-bones-trailer"
  });
  assert.equal(hailuoPlan.shotCount, 8);
  assert.match(hailuoPlan.shots[0].i2vPromptEn, /^\[Push in\]/);
});

test("drift_check flags human fingers, smooth tools, and multi-verb overload as FAIL, and passes locked prompts", () => {
  const badReport = inspectPrompt({
    prompt:
      "A cute Minecraft boy holding a round metal sword with five fingers walks into a cave then mines ore and fights a Creeper",
    engine: "kling",
    mode: "t2v"
  });
  assert.equal(badReport.overallStatus, "FAIL");
  const handGate = badReport.checks.find((c) => c.gate.startsWith("Hand & Extruded Tool"));
  const budgetGate = badReport.checks.find((c) => c.gate.startsWith("Single-Action"));
  assert.equal(handGate.status, "FAIL");
  assert.equal(budgetGate.status, "FAIL");

  const goodReport = inspectPrompt({
    prompt:
      "An authentic Minecraft voxel character with a sharp 90-degree 8x8x8 cubic head, flat 8x8 pixel face, +0.5px 3D outer hair layer, and rigid 4x12x4 rectangular prism arms with fingerless flat 4x4 square hands swings an extruded 16x16x1 stepped pixel-art diamond pickaxe into a crisp nearest-neighbor 16x16 diamond ore block.",
    engine: "kling",
    mode: "i2v"
  });
  assert.equal(goodReport.overallStatus, "PASS");
});

test("validate_skill CLI verifies repository files, versions, relative links, and manifests", () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, "scripts", "validate_skill.mjs")], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.match(out, /minecraft-style-video v1\.5\.0 package is valid/);
});

const SCRIPT_FIXTURE = `TITLE: 最后一颗钻石 / The Last Diamond
TONE: comedy            TARGET: 30        HOOK: cold_open
CAST: steve=steve:Steve:smirk, alex=alex:Alex:deadpan
## SCENE cave | 第 3 天 / Day 3 | steve:left alex:right
[establish]
steve: 钻石就在这儿！ / Diamonds, right here! (excited)
[reaction alex deadpan]
[action steve mine -> ore sfx=dig]
alex: 那是红石。 / That's redstone. (deadpan)
[gag steve faceplant]
[button alex smirk]
`;

test("director turns a voxel screenplay into a blocked episode: slate, end title, walk-up before mining, no forced stop motion", async () => {
  const { parseScreenplay, directStory } = await import("../scripts/director.mjs");
  const { spec, notes } = directStory(parseScreenplay(SCRIPT_FIXTURE));
  assert.equal(spec.rig, "player");
  assert.equal(spec.look.stopMotion, undefined);
  assert.deepEqual(spec.endTitle, { zh: "最后一颗钻石", en: "The Last Diamond" });
  assert.equal(spec.shots.filter((s) => s.slate).length, 1);
  const establish = spec.shots.find((s) => /Establish/.test(s.role || ""));
  assert.ok(establish && establish.camera.foreground, "establishing shot frames through a foreground block");
  assert.ok(spec.shots.every((s) => s.backdrop === "cave"));
  // Mining happens at the ore: a move shot walks Steve over first.
  const mineIdx = spec.shots.findIndex((s) => s.actors.some((a) => a.castId === "steve" && a.pose === "mine"));
  assert.ok(mineIdx > 0);
  const walk = spec.shots[mineIdx - 1].actors.find((a) => a.castId === "steve");
  assert.equal(walk.pose, "walk");
  assert.ok(Array.isArray(walk.toPos) && walk.toPos[0] > 0.5, "walks toward the ore on the right");
  assert.match(notes, /Story|故事/);
});

test("drift_check reports cinematic grammar, shareability and story arc gates (6-8) for episode specs", async () => {
  const { parseScreenplay, directStory } = await import("../scripts/director.mjs");
  const { inspectEpisodeFile, formatEpisodeReportMarkdown } = await import("../scripts/drift_check.mjs");
  const { spec } = directStory(parseScreenplay(SCRIPT_FIXTURE));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-gates-"));
  const file = path.join(tmp, "episode.json");
  fs.writeFileSync(file, JSON.stringify(spec));
  const report = inspectEpisodeFile(file);
  assert.notEqual(report.cinematicStatus, "N/A");
  assert.notEqual(report.publishStatus, "N/A");
  assert.ok(Array.isArray(report.storyChecks));
  assert.match(formatEpisodeReportMarkdown(report, "zh"), /Gate 6/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("episode engine: forward-limb convention, every-frame motion by default, cinematic depth of field, set light and adaptive tracing", async () => {
  const rp = await import("../scripts/render_preview.mjs");
  const ff = await import("../scripts/film_finish.mjs");
  // Positive arm pitch swings forward in the shared convention; the voxel arms are inverted, legs are not.
  const pose = rp.toMcPose({ armRPitch: 0.8, legLPitch: -0.3, waistPitch: 0.1 });
  assert.equal(pose.armRPitch, -0.8);
  assert.equal(pose.legLPitch, -0.3);
  assert.equal(pose.waistPitch, 0.1);
  assert.equal(ff.resolveStopMotion({}), 0);
  assert.equal(ff.resolveStopMotion({ stopMotion: "twos" }), 12);
  assert.equal(ff.resolveStopMotion({}, "8"), 8);
  const fin = ff.resolveFinish({}, "cinematic");
  assert.ok(fin.dof > 1 && fin.dofAll && fin.grain > 0 && fin.stopMotion === 0);
  assert.equal(ff.resolveFinish({}, "in_game").dof, 0);
  const spec = {
    cast: [{ id: "steve", archetype: "steve", holds: "pickaxe" }, { id: "boom", rig: "creeper" }],
    shots: [{ backdrop: "cave", camera: { preset: "wide_two_shot" }, actors: [{ castId: "steve", pos: [-0.4, 0, 0] }, { castId: "boom", pos: [0.6, 0, -0.3], pose: "fuse" }] }]
  };
  const sc = rp.buildDeclarativeEpisodeBuilder(spec).buildShotScene(0, 0.5, 1.0);
  assert.equal(sc.cam.lightPreset, "cave");
  assert.ok(sc.cam.pointLights.length >= 2, "cave torches light the set");
  assert.deepEqual(sc.actorWorld.map((a) => a.rig), ["player", "creeper"]);
  const opts = { ...sc.cam, vignette: false, aaMode: "off" };
  const full = rp.renderEpisodeViewport(48, 84, sc.sceneFn, opts);
  const fast = rp.renderEpisodeViewport(48, 84, sc.sceneFn, { ...opts, adaptive: true });
  let diff = 0;
  for (let i = 0; i < full.length; i += 4) diff += Math.abs(full[i] - fast[i]) + Math.abs(full[i + 1] - fast[i + 1]) + Math.abs(full[i + 2] - fast[i + 2]);
  assert.ok(diff / ((full.length / 4) * 3) < 6, `adaptive trace drifts ${diff}`);
});

test("built-in voxel sets are conservative: no ray ends inside a block", { timeout: 120_000 }, async () => {
  const rp = await import("../scripts/render_preview.mjs");
  const v = (x, y, z) => ({ x, y, z });
  const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
  const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
  const mul = (a, k) => v(a.x * k, a.y * k, a.z * k);
  const norm = (a) => mul(a, 1 / Math.hypot(a.x, a.y, a.z));
  const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  for (const backdrop of rp.MC_BACKDROPS) {
    for (const preset of ["wide_two_shot", "hero_low"]) {
      const spec = { cast: [{ id: "steve", archetype: "steve" }], shots: [{ backdrop, camera: { preset, foreground: true }, actors: [{ castId: "steve", pos: [0, 0, 0] }], props: [{ type: "chest", pos: [1.1, 0, 0.2] }] }] };
      const { cam, sceneFn } = rp.buildDeclarativeEpisodeBuilder(spec).buildShotScene(0, 0.5);
      const fw = norm(sub(cam.ta, cam.ro));
      const rt = norm(cross(fw, v(0, 1, 0)));
      const up = cross(rt, fw);
      for (let py = 0; py < 640; py += 20) {
        for (let px = 0; px < 360; px += 20) {
          const rd = norm(add(add(mul(rt, ((2 * px) / 360 - 1) * 0.5625), mul(up, 1 - (2 * py) / 640)), mul(fw, cam.fov)));
          let t = 0.12;
          for (let k = 0; k < 90 && t < 26; k++) {
            const res = sceneFn(add(cam.ro, mul(rd, t)));
            if (res.d < 0.0026 * (1 + t * 0.12)) {
              assert.ok(res.d > -0.012, `${backdrop}/${preset}: ray at (${px}, ${py}) ends ${res.d.toFixed(3)} inside`);
              break;
            }
            t += res.d;
          }
        }
      }
    }
  }
});

test("scene_kit builds textured voxel block parts on the 0.88 block grid", async () => {
  const kit = await import("../scripts/scene_kit.mjs");
  const plank = kit.compileAsset({ shape: "voxel", blocks: [2, 1, 1], texture: "oak_planks" });
  assert.equal(plank.parts.length, 1);
  assert.equal(plank.parts[0].texture, "oak_planks");
  assert.ok(Math.abs(plank.height - 0.88) < 1e-6);
  assert.ok(Math.abs(kit.compileAsset({ shape: "slab", texture: "stone" }).height - 0.44) < 1e-6);
  assert.equal(kit.floorStyleName("草地"), "grass_blocks");
  assert.equal(kit.floorStyleName("木地板"), "oak_floor");
  assert.equal(kit.FLOOR_TEXTURES.grass_blocks, "grass");
});

const CREEPER_FIXTURE = `TITLE: 最后一颗钻石 / The Last Diamond
TONE: comedy  TARGET: 36  HOOK: cold_open
CAST: steve=steve:Steve:smirk, alex=alex:Alex:deadpan, boom=creeper:Creeper:deadpan
## SCENE cave | 第 3 天 / Day 3 | steve:right alex:left
[establish]
steve: 钻石！ / Diamonds! (excited)
[action steve mine -> ore sfx=dig]
[enter boom offscreen_right->back_right]
[action boom fuse sfx=fuse]
steve: 别别别—— / No no no— (panic)
[gag steve faceplant transition=smash_cut sfx=boom]
[button alex smirk]
`;

test("director stages a creeper twist: the entrance stays in view, the fuse holds until the boom, the faceplant lands clear", async () => {
  const { parseScreenplay, directStory } = await import("../scripts/director.mjs");
  const { spec } = directStory(parseScreenplay(CREEPER_FIXTURE));
  const at = (a) => a.toPos || a.pos;
  const fuseIdx = spec.shots.findIndex((s) => s.actors.some((a) => a.castId === "boom" && a.pose === "fuse"));
  const gagIdx = spec.shots.map((s, i) => (s.actors.some((a) => a.pose === "faceplant") ? i : -1)).filter((i) => i >= 0).pop();
  assert.ok(fuseIdx > 0 && gagIdx > fuseIdx, "fuse comes before the gag");
  for (const s of spec.shots) {
    const boom = s.actors.find((a) => a.castId === "boom");
    if (!boom) continue;
    // Never parked straight behind (or in front of) another performer.
    for (const o of s.actors) if (o !== boom) assert.ok(Math.abs(at(boom)[0] - at(o)[0]) >= 0.55 || Math.abs(at(boom)[2] - at(o)[2]) >= 1.4, `${s.id}: creeper hidden behind ${o.castId}`);
  }
  const entrance = spec.shots.find((s) => s.actors.some((a) => a.castId === "boom" && a.fromPos));
  assert.equal(entrance.camera.hold, "end", "the creeper walks into a waiting frame");
  assert.ok(Math.abs(entrance.actors.find((a) => a.castId === "boom").fromPos[0]) <= 2.05, "the entrance starts inside the cave, not in its wall");
  for (let i = fuseIdx; i < gagIdx; i++) assert.equal(spec.shots[i].actors.find((a) => a.castId === "boom").pose, "fuse", `${spec.shots[i].id}: still hissing`);
  const gag = spec.shots[gagIdx];
  assert.equal(gag.transitionIn, "smash_cut");
  assert.equal(gag.sfx[0].cue, "boom");
  assert.ok(gag.props.some((p) => p.type === "smoke"), "the blast leaves smoke");
  for (const s of spec.shots.slice(gagIdx)) assert.ok(!s.actors.some((a) => a.castId === "boom"), `${s.id}: the creeper is gone after the boom`);
  const steve = gag.actors.find((a) => a.castId === "steve");
  const alex = gag.actors.find((a) => a.castId === "alex");
  assert.equal(steve.hurt, true);
  const head = [steve.pos[0] + Math.sin(steve.yaw) * 1.6, steve.pos[2] + Math.cos(steve.yaw) * 1.6];
  assert.ok(Math.abs(head[0]) <= 1.9 && head[1] >= -1.45 && head[1] <= 1.3, `head lands on the set: ${head}`);
  const abx = head[0] - steve.pos[0];
  const abz = head[1] - steve.pos[2];
  const t = Math.max(0, Math.min(1, ((alex.pos[0] - steve.pos[0]) * abx + (alex.pos[2] - steve.pos[2]) * abz) / (abx * abx + abz * abz)));
  assert.ok(Math.hypot(steve.pos[0] + abx * t - alex.pos[0], steve.pos[2] + abz * t - alex.pos[2]) > 0.5, "the fall clears Alex");
});

test("episode camera: the lens stays out of the set, a body on the floor fits the frame, the foreground block covers nobody", async () => {
  const rp = await import("../scripts/render_preview.mjs");
  const v = (x, y, z) => ({ x, y, z });
  const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
  const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
  const mul = (a, k) => v(a.x * k, a.y * k, a.z * k);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const norm = (a) => mul(a, 1 / Math.hypot(a.x, a.y, a.z));
  const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const cast = [{ id: "steve", archetype: "steve" }, { id: "alex", archetype: "alex" }];
  // 1) A truck along the cave toward its side wall: the spring arm keeps the lens in open air.
  const walk = rp.buildDeclarativeEpisodeBuilder({ cast, shots: [{ backdrop: "cave", camera: { size: "fs", subject: "steve", move: "truck_right", lens: 28 }, actors: [{ castId: "steve", pose: "walk", fromPos: [-0.62, 0, 0.08], toPos: [1.43, 0, -0.22] }] }] });
  for (const ph of [0.2, 0.5, 0.84, 0.97]) {
    const { cam, sceneFn } = walk.buildShotScene(0, ph);
    assert.ok(sceneFn(cam.ro).d > 0.02, `lens inside the set at phase ${ph}`);
  }
  // 2) A faceplant in profile: feet and head both land inside the 9:16 frame.
  const yaw = 1.35;
  const fall = rp.buildDeclarativeEpisodeBuilder({ cast, shots: [{ backdrop: "studio", camera: { size: "fs", subject: "steve", move: "static", lens: 28 }, actors: [{ castId: "steve", pose: "faceplant", pos: [0.3, 0, 0], yaw }] }] });
  const { cam } = fall.buildShotScene(0, 0.95);
  const fw = norm(sub(cam.ta, cam.ro));
  const rt = norm(cross(fw, v(0, 1, 0)));
  const up = cross(rt, fw);
  for (const reach of [0.05, 1.6]) {
    const rel = sub(v(0.3 + Math.sin(yaw) * reach, -0.7, Math.cos(yaw) * reach), cam.ro);
    const z = dot(rel, fw);
    assert.ok(Math.abs((dot(rel, rt) / z) * cam.fov) <= 0.5625 && Math.abs((dot(rel, up) / z) * cam.fov) <= 1, `body end at ${reach} out of frame`);
  }
  // 3) A wide two-shot with an automatic foreground block: every performer is the first thing
  // a ray toward them meets (the block, id 96, never sits in front of anyone).
  for (const xs of [[-0.62, 0.62], [-0.3, 1.1], [-1.2, 0.2]]) {
    const two = rp.buildDeclarativeEpisodeBuilder({ cast, shots: [{ backdrop: "cave", camera: { size: "ws", subject: ["steve", "alex"], move: "static", foreground: "auto" }, actors: [{ castId: "steve", pos: [xs[0], 0, 0] }, { castId: "alex", pos: [xs[1], 0, 0.05] }] }] });
    const sc = two.buildShotScene(0, 0.5);
    for (const x of xs) {
      for (const y of [-0.75, -0.3, 0.2, 0.7]) {
        const rd = norm(sub(v(x, y, 0), sc.cam.ro));
        let t = 0.05;
        for (let k = 0; k < 200 && t < 30; k++) {
          const res = sc.sceneFn(add(sc.cam.ro, mul(rd, t)));
          if (res.d < 0.002) {
            assert.notEqual(res.id, 96, `foreground block covers the performer at x=${x} (${xs})`);
            break;
          }
          t += res.d;
        }
      }
    }
  }
});

test("blocking: a walk past someone curves downstage of them, and the camera holds one side of the line for the whole shot", async () => {
  const { parseScreenplay, directStory } = await import("../scripts/director.mjs");
  const { spec } = directStory(parseScreenplay(SCRIPT_FIXTURE));
  const walkIdx = spec.shots.findIndex((s) => s.actors.some((a) => a.castId === "steve" && a.fromPos));
  assert.ok(walkIdx > 0, "Steve walks up to the ore");
  const walker = spec.shots[walkIdx].actors.find((a) => a.castId === "steve");
  const alex = spec.shots[walkIdx].actors.find((a) => a.castId === "alex");
  assert.ok(Array.isArray(walker.viaPos), "the walk is routed around Alex");
  assert.ok(walker.viaPos[2] > alex.pos[2] + 0.4, "downstage of her, toward the lens");
  const rp = await import("../scripts/render_preview.mjs");
  const b = rp.buildDeclarativeEpisodeBuilder(spec);
  let worst = 0;
  let prev = null;
  for (let i = 0; i <= 40; i++) {
    const { cam } = b.buildShotScene(walkIdx, i / 40);
    if (prev) worst = Math.max(worst, Math.hypot(cam.ro.x - prev.x, cam.ro.y - prev.y, cam.ro.z - prev.z));
    prev = cam.ro;
  }
  assert.ok(worst < 0.35, `the camera pops ${worst.toFixed(2)} between neighbouring frames`);
  // Even a straight walk right behind someone keeps one steady swing (no side-to-side pops).
  const straight = rp.buildDeclarativeEpisodeBuilder({
    cast: [{ id: "steve", archetype: "steve" }, { id: "alex", archetype: "alex" }],
    shots: [{ backdrop: "plains", camera: { size: "fs", subject: "steve", move: "truck_right", lens: 28 }, actors: [{ castId: "steve", pose: "walk", fromPos: [-0.9, 0, -0.1], toPos: [1.3, 0, -0.2] }, { castId: "alex", pos: [0.3, 0, 0.1] }] }]
  });
  worst = 0;
  prev = null;
  for (let i = 0; i <= 40; i++) {
    const { cam } = straight.buildShotScene(0, i / 40);
    if (prev) worst = Math.max(worst, Math.hypot(cam.ro.x - prev.x, cam.ro.y - prev.y, cam.ro.z - prev.z));
    prev = cam.ro;
  }
  assert.ok(worst < 0.35, `occlusion swing pops ${worst.toFixed(2)}`);
});

test("engines.mjs is the one model list: unknown ids fail, legacy ids warn", () => {
  assert.throws(() => compileStoryboard({ engine: "veo" }), /Unknown --engine "veo"/);
  assert.throws(() => inspectPrompt({ prompt: "x", engine: "veo" }), /Unknown --engine "veo"/);
  assert.equal(resolveEngine("jimeng").engine.id, "seedance");
  assert.equal(resolveEngine("kling").warning, "");
  for (const legacy of ENGINES.filter((e) => e.status === "legacy")) {
    assert.match(resolveEngine(legacy.id).warning, /discontinued/);
    assert.equal(compileStoryboard({ engine: legacy.id }).engine, legacy.id);
  }
});

test("engine names are canonical everywhere and legacy engines are labelled in prompts", () => {
  assert.equal(resolveEngine(" Jimeng ").id, "seedance");
  assert.equal(lookupEngine("veo").engine, null);
  const jimeng = compileStoryboard({ engine: "Jimeng" });
  assert.equal(jimeng.engine, "seedance");
  assert.match(jimeng.shots[0].i2vPromptZh, /^【即梦Seedance I2V】/);
  assert.match(compileStoryboard({ engine: "SORA" }).shots[0].i2vPromptZh, /^【SORA \(legacy\) I2V】/);
  assert.equal(engineTag("Kling"), "kling");
  const rescue = inspectPrompt({ prompt: "Steve waves with five fingers", engine: "sora", issue: "human-fingers" });
  assert.match(JSON.stringify(rescue), /SORA \(legacy\) I2V/);
});

test("model list check reads every name and ties each legacy marker to one mention", () => {
  assert.deepEqual(unmarkedLegacyMentions("Try Sora today for crisp physics."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("plus a legacy `sora` profile for old packs"), []);
  assert.deepEqual(unmarkedLegacyMentions("Kling 很稳。Sora 已在 2026 年停止服务。"), []);
  assert.deepEqual(unmarkedLegacyMentions("Use Sora for physics. Runway is legacy-free."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("| Sora | best |"), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("Sorano café vlog"), []);
  // A marker covers its own sentence or cell, not a later mention on the same line.
  assert.deepEqual(unmarkedLegacyMentions("Sora (legacy). Try Sora today."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("Try Sora today. Sora is discontinued."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("Sora 已停止服务。推荐用 Sora 拍。"), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("| Sora (legacy) | best with Sora |"), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("OpenAI discontinued Sora in 2026; the `sora` profile stays for old packs."), []);
  assert.deepEqual(unmarkedLegacyMentions("`sora (legacy)` (Sora Stop-Motion I2V)"), []);
  assert.deepEqual(legacyKeywords(["kling", "Sora", "minecraft"]), ["Sora"]);
});

test("README language check: code, links and tags may hold Chinese, prose may not", () => {
  const F = "`".repeat(3);
  const lines = (...page) => cjkProse(page.join("\n")).map((p) => p.line);
  // Code in any form Markdown allows.
  assert.deepEqual(lines("Say `你好` or ``他说 `你好` 吧`` now"), []);
  assert.deepEqual(lines("Use `动态", "提示词` here"), []);
  assert.deepEqual(lines(`${F}\`md`, F, "中文示例", F, "中文", `${F}\``), []);
  assert.deepEqual(lines(`- ${F}text`, "  中文示例", `  ${F}`), []);
  assert.deepEqual(lines("[简体中文](README.zh-CN.md) · <img src=\"a.png\"", "alt=\"中文\">"), []);
  // Prose is caught on its own line, right after code too.
  assert.deepEqual(lines("Hello", "", "这是正文"), [3]);
  assert.deepEqual(lines(F, "~~~", F, "这是正文"), [4]);
  assert.deepEqual(lines(`${F}js`, "code", F, "``代码`` 这是正文"), [4]);
  // Indented code is code, and a fence indented like code opens nothing.
  assert.deepEqual(lines("    中文示例", "\t中文示例"), []);
  assert.deepEqual(lines("    ~~~", "", "这是正文"), [3]);
  // A fence ends with the list item or quote that holds it, closed or not.
  assert.deepEqual(lines("- ~~~", "  中文示例", "- 这是正文"), [3]);
  assert.deepEqual(lines("- ~~~", "  中文示例", "", "这是正文"), [4]);
  assert.deepEqual(lines("> ~~~", "> 中文示例", "这是正文"), [3]);
  // Rules, headings, quoted blank lines and table cells end a code span; a bare "|" does not.
  for (const end of ["***", "---", "===", "# Title"]) assert.deepEqual(lines("a ` b", end, "这是正文 ` c"), [3], end);
  assert.deepEqual(lines("> a ` b", ">", "> 这是正文 ` c"), [3]);
  assert.deepEqual(lines("| a ` | 这是正文 ` |", "| --- | --- |", "| `代码` | 这是正文 |"), [1, 3]);
  assert.deepEqual(lines("Use `code", "| 提示词` here"), []);
  // An unmatched or escaped backtick opens nothing, and a span never reaches the next list item or paragraph.
  assert.deepEqual(lines("a ` 这是正文"), [1]);
  assert.deepEqual(lines("\\`这是正文\\`"), [1]);
  assert.deepEqual(lines("- a ` b", "- 这是正文 ` c"), [2]);
  assert.deepEqual(lines("a ` b", "", "这是正文 ` c"), [3]);
  assert.deepEqual(lines("if a < b 这是正文 and c > d"), [1]);
});

test("storyboards for a retired engine mark it legacy in every language", () => {
  for (const { id } of ENGINES.filter((e) => e.status === "legacy")) {
    for (const lang of ["en", "zh", "zh-en"]) {
      const md = execFileSync(process.execPath, [path.join(ROOT, "scripts", "shot_compiler.mjs"), "--engine", id, "--lang", lang], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      assert.ok(md.includes(engineTag(id)));
      assert.deepEqual(md.split("\n").filter((line) => unmarkedLegacyMentions(line).length), [], `${id} ${lang}`);
    }
  }
});

test("a story of up to 30 seconds also compiles to one Seedance 2.6 prompt", () => {
  const plan = compileStoryboard({ engine: "jimeng", duration: 15 });
  assert.equal(plan.onePass.generateSec, 15);
  const [look, ...lines] = plan.onePass.promptEn.split("\n");
  assert.equal(lines.length, plan.shots.length);
  assert.match(lines[0], /^Shot 1 \[0:00–0:03\.8\]: /);
  assert.match(lines.at(-1), /–0:15\]: /);
  assert.match(look, /hard cuts/);
  assert.doesNotMatch(plan.onePass.promptEn, /\p{Script=Han}/u);
  assert.match(plan.onePass.promptZh, /镜头 1 \[0:00/);
  assert.equal(compileStoryboard({ engine: "seedance", duration: 30 }).onePass.generateSec, 30);
  assert.equal(compileStoryboard({ engine: "kling", duration: 15 }).onePass, undefined);
  // Outside the range there is no such prompt; a short story is rounded up to the shortest clip.
  assert.equal(onePassPrompt("seedance", [{ seconds: 31, en: "a", zh: "b" }], { en: "", zh: "" }), null);
  assert.equal(onePassPrompt("seedance", [{ seconds: 2, en: "a", zh: "b" }], { en: "", zh: "" }).generateSec, 4);
  // Sound notes stay in the prompt of their own language; a line of dialogue is quoted.
  const mixed = onePassPrompt("seedance", [{ seconds: 5, en: "a", zh: "b", sfx: "咔嗒", dialogue: [{ speaker: "Mo", en: "Hi", zh: "嗨" }] }], { en: "", zh: "" });
  assert.match(mixed.promptEn, /Mo says: "Hi"$/);
  assert.match(mixed.promptZh, /Mo说：“嗨”音效：咔嗒。$/);
});
