#!/usr/bin/env node
/**
 * render_preview.mjs
 * Authentic 3D Minecraft Voxel & Nearest-Neighbor 16x16 / 8x8 Pixel-Texel Raymarcher.
 *
 * Implements canonical Minecraft pixel-grid proportions (1 pixel = 0.045 world units, 16px block = 0.72 units):
 * - Head:  Sharp 8x8x8 pixel cube + +0.5px 3D Outer Skin Layer (stepped pixel hair/bangs/helmet)
 * - Face:  Exact 8x8 integer texel grid (2x1 white sclera + 1x1 sliding pupil + 2x1 floating brows)
 * - Torso: 8x12x4 pixel rectangular prism with 8x12 nearest-neighbor tunic/armor texels
 * - Limbs: 4x12x4 (Steve Wide) or 3x12x4 (Alex Slim) rectangular prisms with flat 4x4 / 3x4 square hand ends
 * - Tools: True 16x16x1 extruded 3D pixel-art sprites (Diamond Pickaxe, Diamond Sword) with stepped 90° edges
 * - Blocks: 16x16x16 Grass Block, Diamond Ore, TNT Block, Crafting Table, and 14x14x14 Hinged Chest
 * - Mobs:  Canonical armless quadruped Creeper (8x8 black pixel face) & Pink Voxel Axolotl
 *
 * Episodes (--spec <episode.json>, v1.4.0): the director's shot list rendered as a voxel
 * machinima: film-grammar cameras (cinema_rig), an acting layer (acting), optional bounce
 * motion (spring_motion), built-in voxel sets (plains, cave, village, house, nether, end, beach,
 * snowy, studio) with shader-pack light presets, point lights from torches and lanterns, haze,
 * free-form props and voxel block parts (scene_kit), depth plates and the edit stage
 * (edit_pipeline + film_finish: depth of field, glow, film curve, captions, score, MP4).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import {
  PICKAXE_16,
  SWORD_16,
  DIAMOND_ITEM_16,
  HEART_16,
  lookupToolSpriteColor,
  lookupItemSpriteColor,
  texStone16,
  texStoneBricks16,
  texCobble16,
  texDirt16,
  texGrassTop16,
  texGrassSide16,
  texOakPlanks16,
  texDiamondOre16,
  hasMiningCrack,
  texTntTop16,
  texTntSide16,
  texCraftingTop16,
  texCraftingSide16,
  texPistonSide16,
  texPistonTopSticky16,
  texRedstoneLamp16,
  texDiamondBlock16,
  CREEPER_FACE_8,
  texCreeperSkin,
  GLOWING_BLOCKS,
  blockTextureName,
  blockTexel
} from "./mc_textures.mjs";
import { ANGLES, describeCamera, ease, hash01, isCinematicCamera, projectPoint, solveCinematicCamera } from "./cinema_rig.mjs";
import {
  buildAssSubtitles,
  buildEditTimeline,
  buildSoundtrack,
  createFrameSource,
  encodeDepth,
  encodeEpisode,
  hasFfmpeg,
  makePreviewGif,
  planShotDurations,
  prepareFinish,
  resolveEpisodeStyle,
  resolveFinish,
  resolveQualityProfile,
  stripEmphasis
} from "./edit_pipeline.mjs";
import { resolveStopMotion } from "./film_finish.mjs";
import { perform, speakingWindows } from "./acting.mjs";
import { BOUNCE_CHANNELS, buildBounceTrack } from "./spring_motion.mjs";
import { FLOOR_TEXTURES, customBackdropEnv, customBackdropPlacements, evalInstance, isAssetPlacement, parseColor, placeInstance, resolveCustomBackdrop } from "./scene_kit.mjs";
import { colorway, describeLook, episodeLookSeed, isAutoTheme, resolveCastLooks, splitVariant } from "./look_kit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// Math.hypot is several times slower than this in V8, and the SDFs call it per sample.
const fastHypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function v3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}
const add3 = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub3 = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul3 = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len3 = (a) => fastHypot(a.x, a.y, a.z);
const norm3 = (a) => {
  const l = len3(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross3 = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
});

function rotY(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: c * p.x + s * p.z, y: p.y, z: -s * p.x + c * p.z };
}
function rotX(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: p.x, y: c * p.y - s * p.z, z: s * p.y + c * p.z };
}
function rotZ(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: c * p.x - s * p.y, y: s * p.x + c * p.y, z: p.z };
}

function sdBox(p, b) {
  const qx = Math.abs(p.x) - b.x;
  const qy = Math.abs(p.y) - b.y;
  const qz = Math.abs(p.z) - b.z;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  return fastHypot(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0);
}

function sdRoundBox(p, b, r) {
  return sdBox(p, v3(b.x - r, b.y - r, b.z - r)) - r;
}

function sdRoundedCylinder(p, ra, rb, h) {
  const dx = fastHypot(p.x, p.z) - ra + rb;
  const dy = Math.abs(p.y) - h + rb;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + fastHypot(ox, oy) - rb;
}

function sdLegoCClaw(p, scale = 1.0) {
  const q = mul3(p, 1 / scale);
  const qRot = rotX(q, Math.PI / 2);
  const dOuter = sdRoundedCylinder(qRot, 0.14, 0.025, 0.09);
  const dInner = sdRoundedCylinder(qRot, 0.07, 0.01, 0.16);
  const dSlot = sdRoundBox(sub3(q, v3(0, -0.10, 0)), v3(0.06, 0.10, 0.16), 0.01);
  return Math.max(dOuter, -Math.min(dInner, dSlot)) * scale;
}

// Deterministic hash for nearest-neighbor pixel texel variation
function texHash(ix, iy, iz = 0) {
  let n = (ix * 374761393 + iy * 668265263 + iz * 1442695041) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function shadeTexel(rgb, delta) {
  return [
    clamp(rgb[0] + delta, 0, 255),
    clamp(rgb[1] + delta, 0, 255),
    clamp(rgb[2] + delta, 0, 255)
  ];
}

// ---------- 16x16 Extruded Pixel-Art Tool & Item Sprites ----------
const PICKAXE_SPRITE_16 = PICKAXE_16;
const SWORD_SPRITE_16 = SWORD_16;

export function evalVoxelSprite16x16(pLocal, spriteRows, pxSize = 0.026, halfThick = 0.016, mode = "tool") {
  const halfSpan = 8 * pxSize;
  const dBound = sdBox(pLocal, v3(halfSpan + pxSize, halfSpan + pxSize, halfThick + pxSize));
  if (dBound > 0.035) {
    return { d: dBound, color: [51, 224, 208], roughness: 0.2, bound: true };
  }

  const gx = clamp(Math.floor((pLocal.x + halfSpan) / pxSize), 0, 15);
  const gy = clamp(Math.floor((halfSpan - pLocal.y) / pxSize), 0, 15);
  const colorFn = mode === "item" ? lookupItemSpriteColor : lookupToolSpriteColor;

  let bestD = 1e9;
  let bestCol = [51, 224, 208];
  for (let dy = -1; dy <= 1; dy++) {
    const ry = gy + dy;
    if (ry < 0 || ry > 15) continue;
    const row = spriteRows[ry];
    for (let dx = -1; dx <= 1; dx++) {
      const rx = gx + dx;
      if (rx < 0 || rx > 15) continue;
      const ch = row[rx];
      if (ch === ".") continue;
      const cx = -halfSpan + (rx + 0.5) * pxSize;
      const cy = halfSpan - (ry + 0.5) * pxSize;
      const dp = sdBox(sub3(pLocal, v3(cx, cy, 0)), v3(pxSize * 0.5, pxSize * 0.5, halfThick));
      if (dp < bestD) {
        bestD = dp;
        bestCol = colorFn(ch) || bestCol;
      }
    }
  }
  if (bestD > 1e8) {
    const dz = Math.max(Math.abs(pLocal.z) - halfThick, 0);
    return { d: fastHypot(pxSize * 1.25, dz), color: bestCol, roughness: 0.16 };
  }
  return { d: bestD, color: bestCol, roughness: 0.18 };
}

// Authentic 3D Iron-Framed Voxel Lantern (6x9x6 px + top cap + hanging loop)
export function evalLanternSDF(pWorld, pos = v3(0, 0, 0), scale = 1.0) {
  const p = mul3(sub3(pWorld, pos), 1 / scale);
  const dBound = len3(p) - 0.35;
  if (dBound > 0.25) return { d: dBound * scale, color: [51, 65, 85], roughness: 0.3, emissive: 0, bound: true };

  const dBody = sdBox(p, v3(0.088, 0.105, 0.088));
  const dCap = sdBox(sub3(p, v3(0, 0.125, 0)), v3(0.062, 0.022, 0.062));
  const dLoop = sdBox(sub3(p, v3(0, 0.162, 0)), v3(0.024, 0.022, 0.012));
  const dMin = Math.min(dBody, dCap, dLoop);

  if (dCap <= dBody || dLoop <= dBody) {
    return { d: dMin * scale, color: [58, 66, 78], roughness: 0.28, emissive: 0 };
  }
  // Iron cage frame along edges & bottom/top rims of lantern body
  const onEdgeX = Math.abs(p.x) > 0.066;
  const onEdgeY = Math.abs(p.y) > 0.082;
  const onEdgeZ = Math.abs(p.z) > 0.066;
  if ((onEdgeX && onEdgeZ) || onEdgeY) {
    return { d: dMin * scale, color: [52, 60, 72], roughness: 0.28, emissive: 0 };
  }
  // Glowing pixel flame core inside iron cage!
  const hot = Math.abs(p.x) < 0.035 && Math.abs(p.y) < 0.045 && Math.abs(p.z) < 0.035;
  return {
    d: dMin * scale,
    color: hot ? [255, 247, 194] : [245, 162, 36],
    roughness: 0.1,
    emissive: hot ? 0.95 : 0.78
  };
}

// Textured Minecraft Pixel Smoke Puff (multi-tone white/silver/slate voxel puff)
export function evalVoxelSmokePuff(pWorld, pos, halfSize = 0.11) {
  const p = sub3(pWorld, pos);
  const d = sdBox(p, v3(halfSize, halfSize, halfSize));
  if (d > 0.15) return { d, color: [241, 245, 249], roughness: 0.4, emissive: 0 };
  const ix = clamp(Math.floor(((p.x + halfSize) / (2 * halfSize)) * 4), 0, 3);
  const iy = clamp(Math.floor(((p.y + halfSize) / (2 * halfSize)) * 4), 0, 3);
  const iz = clamp(Math.floor(((p.z + halfSize) / (2 * halfSize)) * 4), 0, 3);
  const r = texHash(ix, iy, iz);
  const col = r < 0.25 ? [194, 204, 216] : r > 0.7 ? [252, 254, 255] : [228, 234, 242];
  return { d, color: col, roughness: 0.42, emissive: 0.16 };
}

// ---------- Official Mojang-Accurate 8x8 / 8x12 / 4x12 Character Pixel Maps ----------
const STEVE_PX = {
  H: [47, 32, 19],   // dark brown hair
  h: [60, 41, 24],   // mid brown hair
  k: [37, 25, 14],   // deep hair shadow
  S: [185, 134, 101],// warm tan skin
  s: [171, 122, 90], // shaded tan skin
  l: [198, 147, 113],// highlight tan skin
  d: [152, 104, 75], // ear / neck shadow skin
  W: [255, 255, 255],// eye sclera white
  P: [76, 61, 139],  // Steve indigo-violet pupil
  N: [136, 86, 61],  // 2x1 pixel nose
  B: [69, 37, 20],   // Steve classic U-beard dark brown
  b: [55, 29, 15],   // chin beard shadow
  M: [134, 77, 58],  // mouth center inside beard
  T: [0, 168, 175],  // Mojang Steve teal-cyan shirt
  t: [8, 151, 159],  // shaded teal-cyan fold
  C: [0, 182, 189],  // bright teal-cyan highlight
  c: [5, 124, 132],  // dark teal collar / hem shadow
  J: [61, 56, 156],  // Steve indigo-violet jeans
  j: [50, 46, 134],  // shaded jeans seam
  K: [72, 67, 172],  // jeans highlight
  G: [104, 104, 108],// Steve grey shoe upper
  g: [80, 80, 84]    // Steve dark grey shoe sole
};

const STEVE_HEAD_FRONT = [
  "HhHkHhHk", // iy=7 (top)
  "hHkHhkhH", // iy=6
  "HslSSlsH", // iy=5: iconic 1px sideburns at col 0 & 7!
  "sSlSSlSs", // iy=4: brow skin
  "sWPSSPWl", // iy=3: canonical white + indigo eyes!
  "sSsNNsSs", // iy=2: 2x1 brown pixel nose
  "ssBMMBss", // iy=1: U-beard sides + mouth center
  "dsbBBbsd"  // iy=0: iconic chin beard flush at bottom edge!
];

const STEVE_HEAD_SIDE = [
  "HhHkHhHk", // iy=7 (col 0 = front +Z, col 7 = back -Z)
  "hHkHhkhH", // iy=6
  "HhHkhHhk", // iy=5: sideburn across
  "SsHhHkHh", // iy=4: front 2px skin, stepped hair behind
  "SlsddhHk", // iy=3: front 3px skin, 2px ear, back 3px hair
  "SsSdshHk", // iy=2: ear base + back hairline
  "sSlSSssd", // iy=1: jawline skin
  "dsSsSssd"  // iy=0: bottom neck/jaw skin
];

const STEVE_HEAD_BACK = [
  "HhHkHhHk",
  "hHkHhkhH",
  "HkHhkhHh",
  "hkhHhHkH",
  "HhHkHhHk",
  "khHhHkHh",
  "dsSssSsd",
  "dssssssd"
];

const STEVE_TORSO_FRONT = [
  "tTcSScTt", // ty=11: open neck skin col 3,4
  "TTcsscTT", // ty=10: stepped V-collar skin col 3,4
  "tTTccTTt", // ty=9:  dark teal collar base
  "tTTTTTTt", // ty=8
  "tTCttCTt", // ty=7
  "tTTTTTTt", // ty=6
  "tTTttTTt", // ty=5
  "tTTTTTTt", // ty=4
  "tTTccTTt", // ty=3
  "tTTTTTTt", // ty=2
  "tcTttTct", // ty=1
  "JJJccTtT"  // ty=0: signature asymmetric untucked Steve shirt hem!
];

const ALEX_PX = {
  H: [213, 117, 54],  // ginger-orange hair
  h: [191, 97, 38],   // shaded ginger hair
  k: [226, 134, 72],  // highlight ginger hair
  S: [243, 199, 166], // pale ivory-peach skin
  s: [232, 184, 150], // shaded peach skin
  l: [249, 211, 182], // highlight peach skin
  W: [255, 255, 255], // sclera white
  P: [48, 123, 59],   // Alex emerald-green pupil
  M: [207, 125, 114], // Alex 2x1 soft coral-rose pixel mouth
  T: [126, 160, 78],  // olive-moss tunic
  t: [106, 138, 62],  // shaded olive tunic
  c: [84, 112, 46],   // dark olive fold
  B: [82, 58, 40],    // brown belt
  U: [148, 120, 76],  // belt buckle
  J: [108, 83, 64],   // brown trousers
  j: [90, 68, 52],    // shaded trousers
  G: [82, 70, 62],    // grey-brown boots
  g: [64, 54, 48]
};

const ALEX_HEAD_FRONT = [
  "HkHhHkHh", // iy=7
  "hHkHHkHh", // iy=6
  "HHhSSlsH", // iy=5: iconic Alex swept ginger bangs on left!
  "hSlSSlSs", // iy=4
  "sWPSSPWs", // iy=3: white + emerald green eyes
  "sSlSSlSs", // iy=2
  "ssSMMSss", // iy=1: delicate 2x1 coral-pink mouth
  "ssSSSSss"  // iy=0
];

const ALEX_TORSO_FRONT = [
  "tTcSShHt", // ty=11: ginger ponytail hanging over front-right shoulder!
  "TTcssHhT", // ty=10
  "tTTcckht", // ty=9
  "tTTTTtht", // ty=8
  "tTTttTHt", // ty=7: tip of ginger ponytail
  "tTTTTTTt", // ty=6
  "tTTttTTt", // ty=5
  "tTTTTTTt", // ty=4
  "BBBBUBBB", // ty=3: dark brown belt + buckle
  "cBBUBBBc", // ty=2
  "tTTttTTt", // ty=1
  "JJttttJJ"  // ty=0
];

const HOODIE_PX = {
  H: [64, 40, 28],    // espresso hair
  h: [82, 52, 36],
  S: [250, 216, 190], // soft cream-peach skin
  s: [238, 198, 170],
  W: [255, 255, 255],
  P: [45, 34, 48],    // dark berry anime skin eye
  R: [248, 150, 162], // cheek blush pixel
  M: [212, 128, 122],
  T: [122, 222, 162], // pastel matcha hoodie
  t: [98, 198, 140],
  c: [76, 172, 118],
  D: [248, 250, 252], // white hoodie drawstrings
  J: [125, 174, 238], // washed denim
  j: [104, 152, 218],
  G: [244, 246, 250], // white sneakers
  g: [203, 213, 225]
};

const HOODIE_HEAD_FRONT = [
  "HhHHhHHh", // iy=7
  "HHhHHhHH", // iy=6
  "HhSSShHh", // iy=5: cute parted espresso bangs
  "hSSSSSSh", // iy=4
  "SWPSSPWS", // iy=3: top of 2x2 cute skin eyes
  "RPPSSPPR", // iy=2: bottom of eyes + pink cheek blush at col 0 & 7
  "sSSMMSSs", // iy=1
  "sSSSSSSs"  // iy=0
];

const HOODIE_TORSO_FRONT = [
  "tTccccTt",
  "TTDttDTT", // white drawstrings at col 2 & 5!
  "tTDttDTt",
  "TTDttDTT",
  "tTDttDTt",
  "TTtTTtTT",
  "tTccccTt", // kangaroo pocket top
  "TcTTTTcT",
  "TcTTTTcT",
  "cccccccc", // ribbed hem
  "JJJJJJJJ",
  "jJJJJJJj"
];

// ---------- Free looks (look_kit) as procedural skins ----------
// A look becomes a skin the same shape as the canonical ones: a px letter palette plus the 8x8
// head faces, the 8x12 torso front / back, sleeve length, slim arms and leg coverage. The
// player evaluator reads it from cfg.skin in place of the Steve / Alex / hoodie maps.
const MC_PRESET_LOOKS = {
  steve: { top: STEVE_PX.T, topStyle: "tee", pants: STEVE_PX.J, pantsStyle: "jeans", shoes: STEVE_PX.G, hair: STEVE_PX.H, hairStyle: "short", skin: STEVE_PX.S, eyes: STEVE_PX.P, features: ["beard"] },
  alex: { top: ALEX_PX.T, topStyle: "tunic", pants: ALEX_PX.J, pantsStyle: "pants", shoes: ALEX_PX.G, hair: ALEX_PX.H, hairStyle: "ponytail", skin: ALEX_PX.S, eyes: ALEX_PX.P, features: [] },
  hoodie: { top: HOODIE_PX.T, topStyle: "hoodie", accent: HOODIE_PX.D, pants: HOODIE_PX.J, pantsStyle: "jeans", shoes: HOODIE_PX.G, hair: HOODIE_PX.H, hairStyle: "bob", skin: HOODIE_PX.S, eyes: HOODIE_PX.P, features: ["blush"], hat: "headphones" }
};
MC_PRESET_LOOKS.knight = MC_PRESET_LOOKS.steve;
const LONG_HAIR = ["long", "bob", "ponytail", "pigtails", "bun"];
const SLEEVE_START = { tee: 8, shirt: 8, jersey: 8, dress: 9, tank: 12, tunic: 9, hoodie: 2, jacket: 2, sweater: 2, suit: 2, coat: 2 };
const TEXTURE_HATS = ["cap", "beanie", "hardhat"];

function setCh(row, i, ch) {
  return row.slice(0, i) + ch + row.slice(i + 1);
}

export function buildLookSkin(L = {}) {
  const sh = (c, k) => c.map((x) => clamp(Math.round(x * k), 0, 255));
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const skin = L.skin || STEVE_PX.S;
  const hair = L.hair || STEVE_PX.H;
  const top = L.top || STEVE_PX.T;
  const acc = L.accent || [244, 244, 240];
  const pants = L.pants || STEVE_PX.J;
  const shoes = L.shoes || STEVE_PX.G;
  const HAT_DEFAULT = { hardhat: [250, 204, 21], chef: [248, 248, 246], crown: [250, 204, 21], tophat: [34, 34, 40], beanie: [40, 44, 56], headphones: [248, 250, 252], bow: [236, 72, 153] };
  const hatCol = L.hatColor || HAT_DEFAULT[L.hat] || [196, 40, 50];
  // Facial hair: a bald head still gets a brown mustache; very dark hair is lifted a step so the
  // mouth texel reads on it.
  const furBase = L.hairStyle === "bald" ? [92, 64, 44] : hair;
  const fur = furBase[0] + furBase[1] + furBase[2] < 150 ? mix(furBase, [96, 74, 60], 0.35) : sh(furBase, 0.9);
  const px = {
    H: hair, h: sh(hair, 1.15), k: sh(hair, 0.8),
    S: skin, s: sh(skin, 0.92), l: sh(skin, 1.06), d: sh(skin, 0.82), N: sh(skin, 0.74),
    W: [255, 255, 255], P: L.eyes || [76, 61, 139], M: mix(skin, [140, 50, 50], 0.45),
    B: fur, b: sh(fur, 0.82),
    T: top, t: sh(top, 0.86), C: sh(top, 1.1), c: sh(top, 0.7), Q: mix(top, acc, 0.5),
    A: acc, a: sh(acc, 0.82), D: acc,
    J: pants, j: sh(pants, 0.84), K: sh(pants, 1.12), U: [222, 186, 70],
    G: shoes, g: sh(shoes, 0.78),
    R: [244, 140, 150], F: sh(skin, 0.72), E: [28, 30, 36], L: [34, 38, 50],
    X: hatCol, x: sh(hatCol, 0.75)
  };
  const hs = L.hairStyle || "short";
  const bald = hs === "bald";
  const longish = LONG_HAIR.includes(hs);
  const feats = L.features || [];
  const texHat = TEXTURE_HATS.includes(L.hat);

  // Head front (row 0 = top).
  const f = [];
  f[0] = bald ? "lSSlSSlS" : "HhHkHhHk";
  f[1] = bald ? "SSlSSlSS" : hs === "buzz" ? "hSlSSlSh" : hs === "spiky" ? "HkHhHkHh" : "hHkHhkhH";
  f[2] = bald || hs === "buzz" ? "sSlSSlSs" : hs === "side_part" ? "HHHHSlsH" : hs === "messy" || hs === "curly" ? "HhSHkShH" : longish ? "HhSSSShH" : "HslSSlsH";
  f[3] = "sSlSSlSs";
  f[4] = "sWPSSPWs";
  f[5] = "sSsNNsSs";
  f[6] = "ssSMMSss";
  f[7] = "ssSSSSss";
  if (longish) {
    const to = hs === "long" ? 7 : hs === "bob" ? 5 : 3;
    for (let r = 3; r <= to; r++) f[r] = "H" + f[r].slice(1, 7) + "H";
  }
  if (feats.includes("beard")) {
    f[6] = setCh(setCh(f[6], 2, "B"), 5, "B");
    f[7] = "dsbBBbsd";
  }
  if (feats.includes("mustache")) f[6] = "ssBBBBss";
  if (feats.includes("blush")) f[5] = "R" + f[5].slice(1, 7) + "R";
  if (feats.includes("freckles")) f[5] = setCh(setCh(f[5], 1, "F"), 6, "F");
  if (feats.includes("glasses") || feats.includes("sunglasses")) {
    f[3] = "sEESSEEs";
    f[4] = feats.includes("sunglasses") ? "ELLEELLE" : "EWPEEPWE";
  }
  if (texHat) {
    f[0] = L.hat === "beanie" ? "XxXxXxXx" : "XXXXXXXX";
    f[1] = L.hat === "cap" ? "xxxxxxxx" : "XXXXXXXX";
  }
  if (L.hat === "bow") f[1] = setCh(setCh(f[1], 5, "X"), 6, "X");

  // Head sides (col 0 = front) and back.
  const sideHair = (r, c) => {
    if (bald) return false;
    if (hs === "buzz") return r === 0;
    if (r <= 1) return true;
    if (hs === "long") return r === 2 ? c >= 1 : c >= 3;
    if (hs === "bob") return r <= 5 ? c >= (r === 2 ? 1 : 2) : false;
    if (r === 2) return c >= 2;
    if (r === 3) return c >= 4;
    if (r <= 5) return c >= 5;
    return false;
  };
  const hairCh = (r, c) => "HhHkHhHk"[(r * 3 + c) % 8];
  const skinCh = (r, c) => "SsSlSsSd"[(r * 5 + c * 3) % 8];
  const side = [];
  const back = [];
  for (let r = 0; r < 8; r++) {
    let sr = "";
    let br = "";
    for (let c = 0; c < 8; c++) {
      let ch = sideHair(r, c) ? hairCh(r, c) : r === 3 && (c === 3 || c === 4) ? "d" : skinCh(r, c);
      if (texHat && r <= 1) ch = L.hat === "cap" && r === 1 ? "x" : "X";
      sr += ch;
      const backHair = !bald && (hs === "buzz" ? r <= 3 : longish ? r <= (hs === "long" ? 7 : 6) : r <= 5);
      let bh = backHair ? hairCh(r, c + 1) : r === 7 ? "d" : skinCh(r, c);
      if (texHat && r <= 1) bh = "X";
      br += bh;
    }
    side.push(sr);
    back.push(br);
  }

  // Torso front / back (row 0 = top).
  const ts = L.topStyle || "tee";
  const front = [];
  const behind = [];
  for (let r = 0; r < 12; r++) {
    const row = r === 5 ? "tTTttTTt" : r === 9 && ts !== "dress" ? "tTTTTTTt" : "tTTTTTTt";
    front.push(row);
    behind.push(row);
  }
  const neck = {
    tee: ["tTcSScTt", "TTcsscTT", "tTTccTTt"],
    jersey: ["tTcSScTt", "TTcsscTT", "tTTccTTt"],
    dress: ["tTTSSTTt", "tTTccTTt"],
    shirt: ["tCCSSCCt", "tTCssCTt"],
    sweater: ["tTccccTt"],
    tank: ["TTSSSSTT", "tTTSSTTt"],
    coat: ["tCcSScCt", "tTcssCTt"],
    tunic: ["tTcSScTt", "TTcsscTT"]
  }[ts];
  if (neck) neck.forEach((row, i) => (front[i] = row));
  const apply = (rows, fn) => {
    for (let r = 0; r < 12; r++) {
      let row = "";
      for (let c = 0; c < 8; c++) row += fn(r, c, rows[r][c]);
      rows[r] = row;
    }
  };
  const body = (ch) => ch === "T" || ch === "t";
  // Patterns go all the way round.
  const pat = L.pattern;
  if (pat === "stripes" || pat === "plaid") {
    for (const rows of [front, behind]) {
      apply(rows, (r, c, ch) => {
        if (!body(ch)) return ch;
        if (pat === "stripes") return (r >> 1) % 2 ? (ch === "t" ? "a" : "A") : ch;
        if (r % 3 === 0 && c % 3 === 0) return "c";
        return r % 3 === 0 || c % 3 === 0 ? "Q" : ch;
      });
    }
  }
  if (ts === "hoodie") {
    const h = ["tTccccTt", "TTDttDTT", "tTDttDTt", "TTDttDTT", "tTDttDTt", "TTtTTtTT", "tTccccTt", "TcTTTTcT", "TcTTTTcT", "cccccccc", "tTTTTTTt", "tTTttTTt"];
    h.forEach((row, i) => (front[i] = row));
    behind[0] = "tTTTTTTt";
    behind[9] = "cccccccc";
  }
  if (ts === "jacket" || ts === "coat") {
    apply(front, (r, c, ch) => (c === 3 || c === 4 ? (ts === "coat" ? (r % 3 === 1 && c === 3 ? "c" : ch === "S" || ch === "s" ? ch : "T") : r === 0 ? "S" : "A") : c === 2 || c === 5 ? "c" : ch));
  }
  if (ts === "suit") {
    const v = ["tTWAAWTt", "tTWAAWTt", "tTcAAcTt", "tTTcATTt", "tTTTTTTt", "tTTTcTTt", "tTTTTTTt", "tTTTcTTt"];
    v.forEach((row, i) => (front[i] = row));
  }
  if (ts === "shirt") for (const r of [3, 5, 7, 9]) front[r] = setCh(front[r], 3, "c");
  if (ts === "sweater") front[11] = behind[11] = "cccccccc";
  if (ts === "tunic" || ts === "coat") {
    front[8] = behind[8] = "cccUUccc";
    behind[8] = "cccccccc";
  }
  if (ts === "dress") front[7] = behind[7] = "cccccccc";
  if (ts === "jersey") front[4] = behind[4] = "AAAAAAAA";
  if (pat === "star" || pat === "heart") {
    const pts = pat === "star" ? [[4, 3], [4, 4], [5, 2], [5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [3, 3], [3, 4]] : [[4, 2], [4, 5], [5, 2], [5, 3], [5, 4], [5, 5], [6, 3], [6, 4]];
    for (const [r, c] of pts) front[r] = setCh(front[r], c, "A");
  }
  const pantsStyle = ts === "dress" ? "dress" : L.pantsStyle || "pants";
  if (pantsStyle === "overalls") {
    for (const rows of [front, behind]) {
      apply(rows, (r, c, ch) => {
        if (r >= 6 && c >= 1 && c <= 6) return r === 6 ? "j" : "J";
        if ((c === 1 || c === 6) && r < 6 && !(rows === front && (ch === "S" || ch === "s"))) return r === 5 && rows === front ? "U" : "J";
        return ch;
      });
    }
  } else if (ts !== "dress" && ts !== "hoodie" && ts !== "coat" && ts !== "suit") {
    // Tucked in: a belt line of trousers shows at the hem.
    front[11] = behind[11] = "JJJjjJJJ";
  }

  const sleeveStart = SLEEVE_START[ts] ?? 8;
  const slim = longish || ts === "dress" || L.build === "slim";
  const legSkinBelow = pantsStyle === "shorts" || pantsStyle === "skirt" ? 7 : pantsStyle === "dress" ? 6 : 0;
  return {
    px,
    headFront: f,
    headSide: side,
    headBack: back,
    top: texHat ? "X" : bald ? "S" : "H",
    torso: front,
    torsoBack: behind,
    sleeveStart,
    sleeveCh: ts === "tank" ? "S" : "T",
    slim,
    legSkinBelow,
    legCh: pantsStyle === "dress" ? "T" : "J",
    hairStyle: hs,
    hat: L.hat || null
  };
}

/** 3D pieces a texture can't carry: tails, buns, spikes, brims, tall hats, headphones. */
function addLookSkinExtras(pHead, sk, addPart) {
  const px = sk.px;
  const covered = sk.hat && !["headphones", "bow", "crown"].includes(sk.hat);
  const hs = sk.hairStyle;
  if (hs === "ponytail") addPart(sdBox(sub3(pHead, v3(0, -0.05, -0.205)), v3(0.045, 0.12, 0.03)), px.h, 0.45);
  if (hs === "pigtails") {
    addPart(sdBox(sub3(pHead, v3(-0.21, -0.07, -0.06)), v3(0.03, 0.1, 0.045)), px.h, 0.45);
    addPart(sdBox(sub3(pHead, v3(0.21, -0.07, -0.06)), v3(0.03, 0.1, 0.045)), px.h, 0.45);
  }
  if (hs === "bun" && !covered) addPart(sdBox(sub3(pHead, v3(0, 0.22, -0.09)), v3(0.07, 0.045, 0.07)), px.h, 0.45);
  if (hs === "spiky" && !covered) {
    for (const [x, z] of [[-0.11, 0.06], [0.0, -0.03], [0.11, 0.06], [-0.06, -0.12], [0.08, -0.11]]) addPart(sdBox(sub3(pHead, v3(x, 0.215, z)), v3(0.035, 0.035, 0.035)), px.k, 0.45);
  }
  if (hs === "curly" && !covered) {
    const q = sub3(pHead, v3(0, 0.12, -0.012));
    const d = sdBox(q, v3(0.198, 0.075, 0.198));
    if (d < 0.05) {
      const cx = Math.floor((q.x + 0.2) / 0.05);
      const cz = Math.floor((q.z + 0.2) / 0.05);
      addPart(d, (cx + cz) % 2 ? px.H : px.h, 0.5);
    }
  }
  const X = px.X;
  if (sk.hat === "cap" || sk.hat === "hardhat") addPart(sdBox(sub3(pHead, v3(0, 0.12, 0.225)), v3(0.18, 0.012, 0.06)), px.x, 0.4);
  if (sk.hat === "hardhat") addPart(sdBox(sub3(pHead, v3(0, 0.19, 0)), v3(0.195, 0.02, 0.195)), X, 0.3);
  if (sk.hat === "tophat") {
    addPart(sdBox(sub3(pHead, v3(0, 0.192, 0)), v3(0.235, 0.012, 0.235)), X, 0.35);
    addPart(sdBox(sub3(pHead, v3(0, 0.3, 0)), v3(0.15, 0.11, 0.15)), X, 0.35);
    addPart(sdBox(sub3(pHead, v3(0, 0.225, 0)), v3(0.153, 0.022, 0.153)), [176, 36, 48], 0.35);
  }
  if (sk.hat === "chef") addPart(sdBox(sub3(pHead, v3(0, 0.27, 0)), v3(0.17, 0.1, 0.17)), X, 0.5);
  if (sk.hat === "crown") {
    const band = Math.max(sdBox(sub3(pHead, v3(0, 0.215, 0)), v3(0.16, 0.04, 0.16)), -sdBox(sub3(pHead, v3(0, 0.22, 0)), v3(0.125, 0.1, 0.125)));
    let d = band;
    for (const [x, z] of [[-0.135, -0.135], [0.135, -0.135], [-0.135, 0.135], [0.135, 0.135], [0, 0.145], [0, -0.145], [0.145, 0], [-0.145, 0]]) d = Math.min(d, sdBox(sub3(pHead, v3(x, 0.27, z)), v3(0.022, 0.03, 0.022)));
    addPart(d, X, 0.2, 0.06);
  }
  if (sk.hat === "headphones") {
    const dCupL = sdBox(sub3(pHead, v3(-0.198, -0.01, 0.0)), v3(0.024, 0.068, 0.062));
    const dCupR = sdBox(sub3(pHead, v3(0.198, -0.01, 0.0)), v3(0.024, 0.068, 0.062));
    const dBand = sdBox(sub3(pHead, v3(0, 0.194, 0.0)), v3(0.198, 0.016, 0.036));
    addPart(Math.min(dCupL, dCupR, dBand), sk.hatColorSet ? X : [248, 250, 252], 0.2);
  }
  if (sk.hat === "bow") addPart(sdBox(sub3(pHead, v3(0.1, 0.2, 0.07)), v3(0.07, 0.03, 0.025)), X, 0.3);
}

function evalDynamicExpressionOverlay(ix, iy, expression, baseTheme) {
  if (expression === "smile") return null;
  const white = [255, 255, 255];
  const dark = [20, 24, 34];

  if (expression === "panic" || expression === "tears") {
    if ((ix === 2 || ix === 5) && iy <= 1) {
      return iy === 0 ? [56, 189, 248] : [125, 211, 252];
    }
  }
  if (expression === "shocked" || expression === "panic") {
    if ((iy === 3 || iy === 4) && (ix === 1 || ix === 2 || ix === 5 || ix === 6)) {
      if (iy === 3 && (ix === 2 || ix === 5)) return dark;
      return white;
    }
    if ((iy === 1 || iy === 2) && (ix === 3 || ix === 4)) return [36, 20, 22];
    return null;
  }
  if (expression === "deadpan") {
    if (iy === 4 && (ix === 1 || ix === 2 || ix === 5 || ix === 6)) {
      return baseTheme === "alex" ? [168, 82, 32] : [58, 38, 22];
    }
    if (iy === 3 && (ix === 1 || ix === 5)) return white;
    if (iy === 3 && (ix === 2 || ix === 6)) {
      return baseTheme === "alex" ? [48, 123, 59] : [76, 61, 139];
    }
    return null;
  }
  if (expression === "happy") {
    if (iy === 3 && (ix === 1 || ix === 2 || ix === 5 || ix === 6)) return [42, 32, 28];
    if (iy === 2 && (ix === 1 || ix === 6)) return [248, 142, 156];
    return null;
  }
  return null;
}

/**
 * Episode face layer on the 8x8 front texels: blinks, gaze (the pupils step one texel left or
 * right), talking mouths, brows (angry / sad / raised / flat) and the expressions the 1.4
 * director uses. Returns a colour, or null to fall back to the skin's own texel and the classic
 * overlays above. f = { expression, blink, mouth, gazeX, brows }.
 */
const FACE_EXPRESSIONS = ["smile", "happy", "grin", "deadpan", "shocked", "panic", "tears", "angry", "sad", "sleepy", "smirk", "suspicious", "love", "dizzy"];
function episodeFaceOverlay(ix, iy, f, baseChar, px) {
  const e = f.expression || "smile";
  const skin = px.S;
  const dim = (c, k) => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
  const brow = px.k || px.H || [40, 28, 18];
  const eyeRows = baseChar === "hoodie" ? [2, 3] : [3];
  const onEye = eyeRows.includes(iy) && (ix === 1 || ix === 2 || ix === 5 || ix === 6);
  const browRow = 4;

  // Brows: two texels each, slanted by moving the outer or inner texel up a row.
  let browSet = f.brows || "";
  if (!browSet) {
    if (e === "angry") browSet = "angry";
    else if (e === "sad" || e === "tears") browSet = "sad";
    else if (e === "shocked" || e === "panic" || e === "dizzy") browSet = "raised";
    else if (e === "suspicious" || e === "smirk") browSet = "one-up";
  }
  if (browSet && (iy === browRow || iy === browRow + 1) && (ix === 1 || ix === 2 || ix === 5 || ix === 6)) {
    const outer = ix === 1 || ix === 6;
    const b = String(browSet).toLowerCase();
    let row = null;
    if (b.includes("angry") || b.includes("furrow")) row = outer ? browRow + 1 : browRow;
    else if (b.includes("sad") || b.includes("worr")) row = outer ? browRow : browRow + 1;
    else if (b.includes("raise") || b.includes("up") && !b.includes("one")) row = browRow + 1;
    else if (b.includes("flat")) row = browRow;
    else if (b.includes("one") || b.includes("left-up")) row = ix >= 5 ? browRow + 1 : browRow;
    if (row !== null && iy === row) return brow;
  }

  // Eyes.
  if (onEye) {
    const closed = f.blink > 0.5 || e === "sleepy";
    if (closed) return iy === eyeRows[eyeRows.length - 1] ? dim(skin, 0.62) : skin;
    if (e === "love" && (ix === 2 || ix === 5)) return [226, 54, 92];
    if (e === "dizzy") return (ix + Math.floor(iy)) % 2 ? [255, 255, 255] : [40, 40, 52];
    if (e === "suspicious" && ix >= 5 && iy === eyeRows[0] && baseChar === "hoodie") return dim(skin, 0.62);
    const gx = f.gazeX || 0;
    if (Math.abs(gx) > 0.35 && !["shocked", "panic"].includes(e)) {
      const pupilCols = gx > 0 ? [2, 6] : [1, 5];
      const pupil = px.P || [60, 50, 120];
      return pupilCols.includes(ix) ? pupil : px.W || [255, 255, 255];
    }
  }

  // Mouth (row 1, columns 2..5): talking flaps, grins, frowns.
  if (iy === 1 && ix >= 2 && ix <= 5) {
    const inner = ix === 3 || ix === 4;
    const m = Number(f.mouth) || 0;
    if (m >= 0.75 && inner) return [46, 20, 20];
    if (m >= 0.4 && inner) return [92, 44, 38];
    if (e === "grin") return inner ? [242, 242, 238] : [46, 20, 20];
    if (e === "angry" && inner) return [60, 28, 24];
    if (e === "sad" && inner) return dim(px.M || skin, 0.7);
    if (e === "smirk") return ix === 4 || ix === 5 ? [70, 34, 28] : null;
    if ((e === "sleepy" || e === "deadpan") && inner) return dim(skin, 0.78);
  }
  if (e === "love" && iy === 2 && (ix === 0 || ix === 7)) return [248, 142, 156];
  return null;
}

// ---------- Canonical 16x16x16 Voxel Block & Prop Evaluator ----------
function blendFlashWhite(col, active) {
  if (!active) return col;
  return [
    Math.round(mix(col[0], 255, 0.72)),
    Math.round(mix(col[1], 255, 0.72)),
    Math.round(mix(col[2], 255, 0.72))
  ];
}

export function evalMinecraftBlockSDF(pWorld, cfg = {}) {
  const {
    pos = v3(0, 0, 0),
    yaw = 0,
    scale = 1.0,
    type = "grass-block",
    cracks = 0,
    flashWhite = false,
    lidAngle = 0
  } = cfg;

  const p = mul3(rotY(sub3(pWorld, pos), -yaw), 1 / scale);
  const halfB = type === "chest-hinged" ? 0.315 : 0.36;
  const dBound = sdBox(p, v3(halfB + 0.06, halfB + 0.24, halfB + 0.06));
  if (dBound > 0.42) {
    return { d: dBound * scale, color: [110, 110, 114], roughness: 0.45, emissive: 0, bound: true };
  }

  if (type === "chest-hinged") {
    // 14x14x10 hollow golden-amber oak base + 14x4x14 upward-hinged lid + 2x4x1 beveled silver latch
    const dBaseOuter = sdBox(sub3(p, v3(0, -0.09, 0)), v3(0.315, 0.225, 0.315));
    const dHollow = sdBox(sub3(p, v3(0, 0.06, 0)), v3(0.252, 0.12, 0.252));
    const dBase = Math.max(dBaseOuter, -dHollow);

    const pPivot = sub3(p, v3(0, 0.135, -0.315));
    const pLidLocal = sub3(rotX(pPivot, lidAngle), v3(0, 0.09, 0.315));
    const dLid = sdBox(pLidLocal, v3(0.315, 0.09, 0.315));
    const pLatch = sub3(pLidLocal, v3(0, -0.075, 0.326));
    const dLatch = sdBox(pLatch, v3(0.042, 0.078, 0.018));

    const dChest = Math.min(dBase, dLid, dLatch);
    if (dLatch <= dBase && dLatch <= dLid) {
      const latchCol = pLatch.y > 0.02 ? [226, 232, 238] : pLatch.y < -0.03 ? [142, 148, 156] : [192, 198, 206];
      return { d: dChest * scale, color: latchCol, roughness: 0.22, emissive: 0.04 };
    }
    if (dLid <= dBase) {
      const lx = clamp(Math.floor(((pLidLocal.x + 0.315) / 0.63) * 14), 0, 13);
      const ly = clamp(Math.floor(((pLidLocal.y + 0.09) / 0.18) * 4), 0, 3);
      const lz = clamp(Math.floor(((pLidLocal.z + 0.315) / 0.63) * 14), 0, 13);
      const eX = lx === 0 || lx === 13 ? 1 : 0;
      const eY = ly === 0 || ly === 3 ? 1 : 0;
      const eZ = lz === 0 || lz === 13 ? 1 : 0;
      const isDarkSeam = ly === 0 || eX + eY + eZ >= 2;
      const n = (texHash(lx, ly + 10, lz) - 0.5) * 16;
      const col = isDarkSeam ? [38, 24, 12] : shadeTexel([214, 150, 56], n);
      return { d: dChest * scale, color: col, roughness: 0.42, emissive: 0.04 };
    }
    if (p.y > 0.02 && Math.abs(p.x) < 0.26 && Math.abs(p.z) < 0.26) {
      return { d: dChest * scale, color: [32, 20, 10], roughness: 0.5, emissive: 0 };
    }
    const bx = clamp(Math.floor(((p.x + 0.315) / 0.63) * 14), 0, 13);
    const by = clamp(Math.floor(((p.y + 0.315) / 0.45) * 10), 0, 9);
    const bz = clamp(Math.floor(((p.z + 0.315) / 0.63) * 14), 0, 13);
    const eX = bx === 0 || bx === 13 ? 1 : 0;
    const eY = by === 0 || by === 9 ? 1 : 0;
    const eZ = bz === 0 || bz === 13 ? 1 : 0;
    const isDarkRim = by === 9 || eX + eY + eZ >= 2;
    const n = (texHash(bx, by, bz) - 0.5) * 16;
    const col = isDarkRim ? [38, 24, 12] : shadeTexel([204, 140, 50], n);
    return { d: dChest * scale, color: col, roughness: 0.42, emissive: 0.04 };
  }

  if (type === "sticky-piston") {
    const ext = (cfg.extend ?? 0.35) * 0.36;
    const dBaseP = sdBox(sub3(p, v3(0, -0.09, 0)), v3(0.36, 0.27, 0.36));
    const dRod = sdBox(sub3(p, v3(0, 0.18 + ext * 0.5, 0)), v3(0.09, 0.10 + ext * 0.5, 0.09));
    const pHeadP = sub3(p, v3(0, 0.27 + ext, 0));
    const dHeadP = sdBox(pHeadP, v3(0.36, 0.09, 0.36));
    const dMinP = Math.min(dBaseP, dRod, dHeadP);

    const ux = clamp(Math.floor(((p.x + 0.36) / 0.72) * 16), 0, 15);
    const uz = clamp(Math.floor(((p.z + 0.36) / 0.72) * 16), 0, 15);

    if (dHeadP <= dBaseP && dHeadP <= dRod) {
      if (pHeadP.y > 0.078) {
        return { d: dMinP * scale, color: texPistonTopSticky16(ux, uz), roughness: 0.32, emissive: 0.04 };
      }
      const hy = clamp(12 + Math.floor(((pHeadP.y + 0.09) / 0.18) * 4), 12, 15);
      const fx = Math.abs(p.z) >= Math.abs(p.x) ? ux : uz;
      return { d: dMinP * scale, color: texPistonSide16(fx, hy), roughness: 0.42, emissive: 0 };
    }
    if (dRod <= dBaseP) {
      const ry = Math.floor((p.y + 1.0) / 0.045);
      return { d: dMinP * scale, color: ry % 2 === 0 ? [164, 124, 72] : [132, 98, 56], roughness: 0.4, emissive: 0 };
    }
    const by = clamp(Math.floor(((p.y + 0.36) / 0.54) * 12), 0, 11);
    const fx = Math.abs(p.z) >= Math.abs(p.x) ? ux : uz;
    return { d: dMinP * scale, color: texCobble16(fx, by), roughness: 0.46, emissive: 0 };
  }

  const dBox = sdBox(p, v3(halfB, halfB, halfB));
  const ux = clamp(Math.floor(((p.x + halfB) / (2 * halfB)) * 16), 0, 15);
  const uy = clamp(Math.floor(((p.y + halfB) / (2 * halfB)) * 16), 0, 15);
  const uz = clamp(Math.floor(((p.z + halfB) / (2 * halfB)) * 16), 0, 15);

  const ax = Math.abs(p.x);
  const ay = Math.abs(p.y);
  const az = Math.abs(p.z);
  const isTop = ay >= ax && ay >= az && p.y > 0;
  const isBot = ay >= ax && ay >= az && p.y <= 0;
  const fx = isTop || isBot ? ux : az >= ax ? ux : uz;
  const fy = isTop || isBot ? uz : uy;

  if (type === "grass-block") {
    const col = isTop ? texGrassTop16(ux, uz) : isBot ? texDirt16(ux, uz) : texGrassSide16(fx, uy);
    return { d: dBox * scale, color: col, roughness: 0.46, emissive: 0 };
  }

  if (type === "stone-block") {
    return { d: dBox * scale, color: texStone16(fx, fy), roughness: 0.48, emissive: 0 };
  }

  if (type === "cobble-block") {
    return { d: dBox * scale, color: texCobble16(fx, fy), roughness: 0.48, emissive: 0 };
  }

  if (type === "stone-bricks") {
    return { d: dBox * scale, color: texStoneBricks16(fx, fy), roughness: 0.46, emissive: 0 };
  }

  if (type === "oak-planks") {
    return { d: dBox * scale, color: texOakPlanks16(fx, fy), roughness: 0.44, emissive: 0 };
  }

  if (type === "diamond-ore") {
    if (cracks > 0 && hasMiningCrack(fx, fy, cracks)) {
      return { d: dBox * scale, color: [24, 26, 30], roughness: 0.5, emissive: 0 };
    }
    const ore = texDiamondOre16(fx, fy);
    return { d: dBox * scale, color: ore.col, roughness: ore.rough, emissive: ore.emissive };
  }

  if (type === "tnt-block") {
    const baseCol = isTop || isBot ? texTntTop16(ux, uz) : texTntSide16(fx, uy);
    return {
      d: dBox * scale,
      color: blendFlashWhite(baseCol, flashWhite),
      roughness: flashWhite ? 0.16 : 0.42,
      emissive: flashWhite ? 0.58 : 0
    };
  }

  if (type === "diamond-block") {
    return { d: dBox * scale, color: texDiamondBlock16(fx, fy), roughness: 0.18, emissive: 0.18 };
  }

  if (type === "redstone-lamp") {
    const lRes = texRedstoneLamp16(fx, fy, cfg.lit !== false);
    return { d: dBox * scale, color: lRes.col, roughness: lRes.rough, emissive: lRes.emissive };
  }

  // Default: "crafting-table"
  const cCol = isTop ? texCraftingTop16(ux, uz) : isBot ? texOakPlanks16(ux, uz) : texCraftingSide16(fx, uy);
  return { d: dBox * scale, color: cCol, roughness: 0.44, emissive: 0 };
}

// ---------- Canonical Quadruped Creeper Mob Evaluator ----------
export function evalCreeperSDF(pWorld, cfg = {}) {
  const {
    pos = v3(0, 0, 0),
    yaw = 0,
    headYaw = 0,
    swell = 1.0,
    flashWhite = false
  } = cfg;

  const p = mul3(rotY(sub3(pWorld, pos), -yaw), 1 / swell);
  const dBound = len3(p) - 1.35;
  if (dBound > 0.45) return { d: dBound * swell, color: [88, 168, 76], roughness: 0.44, emissive: 0, bound: true };

  const pHead = rotY(sub3(p, v3(0, 0.56, 0)), -headYaw);
  const dHead = sdBox(pHead, v3(0.18, 0.18, 0.18));
  const pBody = sub3(p, v3(0, 0.11, 0));
  const dBody = sdBox(pBody, v3(0.18, 0.27, 0.09));

  const dLegFL = sdBox(sub3(p, v3(-0.09, -0.295, 0.155)), v3(0.088, 0.135, 0.088));
  const dLegFR = sdBox(sub3(p, v3(0.09, -0.295, 0.155)), v3(0.088, 0.135, 0.088));
  const dLegBL = sdBox(sub3(p, v3(-0.09, -0.295, -0.155)), v3(0.088, 0.135, 0.088));
  const dLegBR = sdBox(sub3(p, v3(0.09, -0.295, -0.155)), v3(0.088, 0.135, 0.088));
  const dLegs = Math.min(dLegFL, dLegFR, dLegBL, dLegBR);

  const dMin = Math.min(dHead, dBody, dLegs);
  const gx = Math.floor((p.x + 2.0) / 0.045);
  const gy = Math.floor((p.y + 2.0) / 0.045);
  const gz = Math.floor((p.z + 2.0) / 0.045);
  let col = texCreeperSkin(gx, gy, gz);

  if (dHead <= dBody && dHead <= dLegs && pHead.z > 0.168) {
    const ix = clamp(Math.floor(((pHead.x + 0.18) / 0.36) * 8), 0, 7);
    const iy = clamp(Math.floor(((pHead.y + 0.18) / 0.36) * 8), 0, 7);
    if (CREEPER_FACE_8[7 - iy][ix] === "X") {
      col = [18, 22, 18];
    }
  }

  return {
    d: dMin * swell,
    color: blendFlashWhite(col, flashWhite),
    roughness: flashWhite ? 0.18 : 0.45,
    emissive: flashWhite ? 0.58 : 0
  };
}

// ---------- Canonical Pink Voxel Axolotl Pet Evaluator ----------
export function evalAxolotlSDF(pWorld, cfg = {}) {
  const { pos = v3(0, 0, 0), yaw = 0 } = cfg;
  const p = rotY(sub3(pWorld, pos), -yaw);
  const dBound = len3(p) - 0.72;
  if (dBound > 0.45) return { d: dBound, color: [248, 182, 214], roughness: 0.4, emissive: 0, bound: true };

  const pHead = sub3(p, v3(0, 0.03, 0.15));
  const dHead = sdBox(pHead, v3(0.15, 0.095, 0.11));
  const dBody = sdBox(sub3(p, v3(0, 0.0, -0.06)), v3(0.125, 0.078, 0.15));
  const dTailCore = sdBox(sub3(p, v3(0, 0.0, -0.28)), v3(0.022, 0.045, 0.11));
  const dTailFin = sdBox(sub3(p, v3(0, 0.005, -0.30)), v3(0.012, 0.078, 0.13));

  const dFeet = Math.min(
    sdBox(sub3(p, v3(-0.135, -0.085, 0.06)), v3(0.032, 0.048, 0.032)),
    sdBox(sub3(p, v3(0.135, -0.085, 0.06)), v3(0.032, 0.048, 0.032)),
    sdBox(sub3(p, v3(-0.135, -0.085, -0.12)), v3(0.032, 0.048, 0.032)),
    sdBox(sub3(p, v3(0.135, -0.085, -0.12)), v3(0.032, 0.048, 0.032))
  );

  const gillBoxes = [];
  for (const s of [-1, 1]) {
    gillBoxes.push(sdBox(sub3(pHead, v3(s * 0.185, 0.075, -0.02)), v3(0.045, 0.022, 0.014)));
    gillBoxes.push(sdBox(sub3(pHead, v3(s * 0.195, 0.015, -0.02)), v3(0.052, 0.022, 0.014)));
    gillBoxes.push(sdBox(sub3(pHead, v3(s * 0.180, -0.045, -0.02)), v3(0.042, 0.022, 0.014)));
    gillBoxes.push(sdBox(sub3(pHead, v3(s * 0.10, 0.125, -0.02)), v3(0.024, 0.035, 0.014)));
  }
  const dGills = Math.min(...gillBoxes);

  const dMin = Math.min(dHead, dBody, dTailCore, dTailFin, dFeet, dGills);
  if (dGills <= dHead && dGills <= dBody) {
    const tip = Math.abs(pHead.x) > 0.20 || pHead.y > 0.13;
    return { d: dMin, color: tip ? [244, 114, 182] : [219, 39, 119], roughness: 0.36, emissive: 0 };
  }
  if (dTailFin < dTailCore && dTailFin <= dBody) {
    return { d: dMin, color: [244, 114, 182], roughness: 0.36, emissive: 0 };
  }

  const gx = Math.floor((p.x + 1.0) / 0.038);
  const gy = Math.floor((p.y + 1.0) / 0.038);
  const gz = Math.floor((p.z + 1.0) / 0.038);
  const n = (texHash(gx, gy, gz) - 0.5) * 14;
  let col = shadeTexel([251, 194, 222], n);

  if (dHead <= dBody && pHead.z > 0.098) {
    const ix = clamp(Math.floor(((pHead.x + 0.15) / 0.30) * 8), 0, 7);
    const iy = clamp(Math.floor(((pHead.y + 0.095) / 0.19) * 5), 0, 4);
    if (iy === 2 && (ix === 1 || ix === 6)) col = [24, 24, 42];
    else if (iy === 1 && ix >= 3 && ix <= 4) col = [225, 92, 138];
    else if (iy === 2 && (ix === 0 || ix === 7)) col = [244, 114, 182];
  }
  return { d: dMin, color: col, roughness: 0.42, emissive: 0 };
}

// ---------- Canonical Tall Enderman Mob Evaluator ----------
export function evalEndermanSDF(pWorld, cfg = {}) {
  const { pos = v3(0, 0, 0), yaw = 0, jawOpen = 0, carriesGrass = true } = cfg;
  const p = rotY(sub3(pWorld, pos), -yaw);
  const dBound = len3(p) - 1.85;
  if (dBound > 0.45) return { d: dBound, color: [20, 20, 26], roughness: 0.42, emissive: 0, bound: true };

  const pHead = sub3(p, v3(0, 0.72 + jawOpen * 0.08, 0));
  const dHead = sdBox(pHead, v3(0.18, 0.18, 0.18));
  const dJaw = jawOpen > 0.05 ? sdBox(sub3(p, v3(0, 0.56, 0)), v3(0.178, 0.045, 0.178)) : 1e9;
  const dBody = sdBox(sub3(p, v3(0, 0.30, 0)), v3(0.16, 0.24, 0.08));

  const armAngle = carriesGrass ? 0.56 : -0.04;
  const pArmL = rotX(sub3(p, v3(-0.205, 0.50, 0)), armAngle);
  const pArmR = rotX(sub3(p, v3(0.205, 0.50, 0)), armAngle);
  const dArms = Math.min(
    sdBox(sub3(pArmL, v3(0, -0.34, 0)), v3(0.042, 0.36, 0.042)),
    sdBox(sub3(pArmR, v3(0, -0.34, 0)), v3(0.042, 0.36, 0.042))
  );
  const dLegs = Math.min(
    sdBox(sub3(p, v3(-0.08, -0.31, 0)), v3(0.044, 0.38, 0.044)),
    sdBox(sub3(p, v3(0.08, -0.31, 0)), v3(0.044, 0.38, 0.044))
  );

  let bestD = Math.min(dHead, dJaw, dBody, dArms, dLegs);
  const gx = Math.floor((p.x + 2.0) / 0.045);
  const gy = Math.floor((p.y + 2.0) / 0.045);
  const gz = Math.floor((p.z + 2.0) / 0.045);
  const n = (texHash(gx, gy, gz) - 0.5) * 10;
  let col = shadeTexel([22, 22, 28], n);
  let emissive = 0;

  if (dHead <= dBody && dHead <= dArms && pHead.z > 0.168) {
    const ix = clamp(Math.floor(((pHead.x + 0.18) / 0.36) * 8), 0, 7);
    const iy = clamp(Math.floor(((pHead.y + 0.18) / 0.36) * 8), 0, 7);
    if (iy === 3 && (ix <= 2 || ix >= 5)) {
      const isPupil = ix === 1 || ix === 6;
      col = isPupil ? [196, 28, 242] : [245, 192, 255];
      emissive = isPupil ? 0.72 : 0.88;
    }
  }

  if (carriesGrass) {
    const grass = evalMinecraftBlockSDF(p, {
      pos: v3(0, 0.06, 0.34),
      scale: 0.46,
      type: "grass-block"
    });
    if (grass.d < bestD) {
      return grass;
    }
  }

  return { d: bestD, color: col, roughness: 0.42, emissive };
}

// ---------- Canonical Minecraft Character SDF Evaluator ----------
export function evalMinecraftAvatarSDF(pWorld, cfg = {}) {
  const {
    pos = v3(0, 0, 0),
    yaw = 0,
    roll = 0,
    waistPitch = 0,
    headYaw = 0,
    headPitch = 0,
    armLPitch = -0.06,
    armRPitch = -0.35,
    legLPitch = 0,
    legRPitch = 0,
    expression = "smile",
    theme = "steve", // "steve" | "alex" | "knight" | "hoodie"
    heldItem = "pickaxe", // "pickaxe" | "sword" | "lantern" | "tnt-mini" | "none"
    hurtTint = false,
    driftMode = "none", // "none" | "human-fingers" | "blurry-noodle" | "roblox-lego"
    bodyPitch = 0,
    headRoll = 0,
    palette = null
  } = cfg;

  // "knight" wears 3D Diamond Armor OVER canonical Steve!
  // A look skin (cfg.skin, see buildLookSkin) replaces the canonical maps; its face layout is Steve's.
  const sk = cfg.skin || null;
  const baseChar = sk ? "steve" : theme === "alex" ? "alex" : theme === "hoodie" ? "hoodie" : "steve";
  const basePx = sk ? sk.px : baseChar === "alex" ? ALEX_PX : baseChar === "hoodie" ? HOODIE_PX : STEVE_PX;
  // A palette override (episode cast colours) is merged once per config, not per sample.
  const pxMap = palette ? cfg.__px || (cfg.__px = { ...basePx, ...palette }) : basePx;
  const face = cfg.blink || cfg.mouth || cfg.gazeX || cfg.brows || FACE_EXPRESSIONS.includes(expression) ? cfg : null;
  const isSlim = sk ? sk.slim : baseChar === "alex" || baseChar === "hoodie";

  let p = sub3(pWorld, pos);
  if (roll !== 0) {
    p = add3(rotZ(sub3(p, v3(0, -0.68, 0)), -roll), v3(0, -0.68, 0));
  }
  p = rotY(p, -yaw);
  if (bodyPitch !== 0) {
    // Whole-body tip (faceplants, falls) about the feet, positive = forward.
    p = add3(rotX(sub3(p, v3(0, -0.68, 0)), -bodyPitch), v3(0, -0.68, 0));
  }

  const dBound = len3(p) - 1.95;
  if (dBound > 0.45) {
    return { d: dBound, color: [0, 0, 0], roughness: 0.4, emissive: 0, bound: true };
  }

  let bestD = 1e9;
  let bestCol = pxMap.T;
  let bestRough = 0.42;
  let bestEmissive = 0;

  const addPart = (d, col, rough = 0.42, emissive = 0) => {
    if (d < bestD) {
      bestD = d;
      bestCol = col;
      bestRough = rough;
      bestEmissive = emissive;
    }
  };

  const isBlurryOrToy = driftMode === "blurry-noodle" || driftMode === "roblox-lego";
  const bevel = driftMode === "none" ? 0.001 : 0.045;

  const pWaist = rotX(sub3(p, v3(0, -0.14, 0)), -waistPitch);
  const pUpper = add3(pWaist, v3(0, -0.14, 0));

  // 1. Canonical 8x12x4 Torso (centered at y = 0.13, spans y = -0.14 .. +0.40)
  const pTorso = sub3(pUpper, v3(0, 0.13, 0));
  const dTorso = bevel <= 0.002 ? sdBox(pTorso, v3(0.18, 0.27, 0.09)) : sdRoundBox(pTorso, v3(0.18, 0.27, 0.09), bevel);
  if (dTorso < bestD) {
    if (isBlurryOrToy) {
      addPart(dTorso, [6, 182, 212], 0.28);
    } else {
      const tx = clamp(Math.floor(((pTorso.x + 0.18) / 0.36) * 8), 0, 7);
      const ty = clamp(Math.floor(((pTorso.y + 0.27) / 0.54) * 12), 0, 11);
      const rowIdx = 11 - ty;
      const torsoFront = sk
        ? pTorso.z <= 0.078 ? sk.torsoBack : sk.torso
        : baseChar === "alex" ? ALEX_TORSO_FRONT : baseChar === "hoodie" ? HOODIE_TORSO_FRONT : STEVE_TORSO_FRONT;
      let ch = torsoFront[rowIdx][tx];
      if (!sk && pTorso.z <= 0.078) {
        // Back / sides of shirt (no front V-neck skin cutout)
        if (ch === "S" || ch === "s" || ch === "D" || ch === "U") ch = "T";
      }
      addPart(dTorso, pxMap[ch] || pxMap.T, 0.44);
    }
  }

  // +0.3px 3D Diamond Chestplate Shell over Steve when theme === "knight"
  if (theme === "knight" && driftMode === "none") {
    const dPlate = sdBox(sub3(pTorso, v3(0, 0.02, 0)), v3(0.194, 0.25, 0.104));
    if (dPlate < bestD) {
      const tx = clamp(Math.floor(((pTorso.x + 0.194) / 0.388) * 8), 0, 7);
      const ty = clamp(Math.floor(((pTorso.y + 0.23) / 0.50) * 11), 0, 10);
      // Authentic Diamond Chestplate V-neck cutout & pixel bevel trim
      const isNeckCut = pTorso.z > 0.08 && ty >= 9 && (tx === 3 || tx === 4);
      if (!isNeckCut) {
        const isTrim = tx === 0 || tx === 7 || ty === 0 || ty === 10 || (ty === 5 && (tx === 3 || tx === 4));
        const isShine = (tx === 1 || tx === 2) && (ty === 7 || ty === 8);
        const c = isTrim ? [18, 124, 128] : isShine ? [214, 252, 248] : (tx + ty) % 3 === 0 ? [52, 218, 204] : [74, 237, 217];
        addPart(dPlate, c, 0.16, 0.08);
      }
    }
  }

  // 2. Canonical 8x8x8 Cubic Head (centered at y = 0.58, spans y = +0.40 .. +0.76)
  let pHead = rotY(rotX(sub3(pUpper, v3(0, 0.58, 0)), -headPitch), -headYaw);
  if (headRoll !== 0) pHead = rotZ(pHead, -headRoll);
  let dHead;
  if (driftMode === "roblox-lego") {
    dHead = sdRoundedCylinder(pHead, 0.19, 0.065, 0.185);
    const dStud = sdRoundedCylinder(sub3(pHead, v3(0, 0.22, 0)), 0.10, 0.012, 0.05);
    if (dStud < bestD) addPart(dStud, [250, 204, 21], 0.18);
  } else {
    dHead = bevel <= 0.002 ? sdBox(pHead, v3(0.18, 0.18, 0.18)) : sdRoundBox(pHead, v3(0.18, 0.18, 0.18), bevel);
  }

  if (dHead < bestD) {
    const ix = clamp(Math.floor(((pHead.x + 0.18) / 0.36) * 8), 0, 7);
    const iy = clamp(Math.floor(((pHead.y + 0.18) / 0.36) * 8), 0, 7);
    const iz = clamp(Math.floor(((0.18 - pHead.z) / 0.36) * 8), 0, 7); // 0 = front (+Z), 7 = back (-Z)
    const rowIdx = 7 - iy;

    if (driftMode === "roblox-lego") {
      let c = [245, 205, 48];
      if (pHead.z > 0.15 && iy === 4 && (ix === 2 || ix === 5)) c = [20, 24, 32];
      if (pHead.z > 0.15 && iy === 2 && ix >= 2 && ix <= 5) c = [20, 24, 32];
      addPart(dHead, c, 0.22);
    } else if (driftMode === "blurry-noodle") {
      // Bilinear-blurred smudged face
      let c = [206, 150, 112];
      if (pHead.y > 0.08 || pHead.z < -0.14) c = [68, 44, 26];
      else if (pHead.z > 0.16 && Math.abs(Math.abs(pHead.x) - 0.07) < 0.035 && Math.abs(pHead.y - 0.01) < 0.025) c = [55, 52, 110];
      addPart(dHead, c, 0.35);
    } else {
      // Exact 6-face Mojang 8x8 pixel mapping!
      let hCol = pxMap.S;
      if (pHead.y > 0.172) {
        // Top of head (+Y): 8x8 pixel hair
        const ch = STEVE_HEAD_BACK[iz][ix];
        // The back-of-head rows near the nape carry skin; the crown is all hair (two skin
        // pixels there read as a pair of eyes on top of the head).
        hCol = sk && sk.top !== "H" ? pxMap[sk.top] : pxMap[ch === "d" || ch === "s" || ch === "S" ? "H" : ch] || pxMap.H;
      } else if (pHead.y < -0.172) {
        // Underside of chin (-Y)
        hCol = pxMap.d || pxMap.s;
      } else if (pHead.z > 0.172) {
        // Front face (+Z)
        const frontMat = sk
          ? sk.headFront
          : baseChar === "alex" ? ALEX_HEAD_FRONT : baseChar === "hoodie" ? HOODIE_HEAD_FRONT : STEVE_HEAD_FRONT;
        const dyn = (face && episodeFaceOverlay(ix, iy, face, baseChar, pxMap)) || evalDynamicExpressionOverlay(ix, iy, expression, baseChar);
        if (dyn) {
          hCol = dyn;
        } else {
          const ch = frontMat[rowIdx][ix];
          hCol = pxMap[ch] || pxMap.S;
        }
      } else if (pHead.z < -0.172) {
        // Back face (-Z)
        const ch = (sk ? sk.headBack : STEVE_HEAD_BACK)[rowIdx][ix];
        hCol = pxMap[ch] || pxMap.H;
      } else {
        // Left & Right Side faces (±X): iconic stepped Minecraft sideburns + ear + jawline!
        const ch = (sk ? sk.headSide : STEVE_HEAD_SIDE)[rowIdx][iz];
        hCol = pxMap[ch] || pxMap.S;
      }
      addPart(dHead, hCol, 0.42);
    }
  }

  // FAIL mode 1: 3D protruding human nose
  if (driftMode === "human-fingers") {
    const dNose = sdRoundBox(sub3(pHead, v3(0, -0.02, 0.21)), v3(0.038, 0.055, 0.065), 0.022);
    addPart(dNose, [224, 152, 116], 0.35);
  }

  // 3. Authentic 3D Outer Head Gear ONLY for Diamond Knight (3D Diamond Helmet) & Cozy Hoodie (3D Headphones)
  // (Canonical Vanilla Steve & Alex have flush 8x8x8 heads with NO protruding helmet slab!)
  if (driftMode === "none" && theme === "knight") {
    // True 3D Minecraft Diamond Helmet (+0.5px shell with open front face cutout + 2px nose-guard bar!)
    const dHelmOuter = sdBox(sub3(pHead, v3(0, 0.02, 0)), v3(0.204, 0.196, 0.204));
    const dHelmInner = sdBox(sub3(pHead, v3(0, -0.02, 0)), v3(0.181, 0.185, 0.181));
    // Carve front visor opening (x in [-0.145, +0.145], y < +0.055, z > 0.10), EXCEPT central 2px nose guard!
    const dVisorCut = sdBox(sub3(pHead, v3(0, -0.075, 0.16)), v3(0.142, 0.125, 0.08));
    const dNoseGuard = sdBox(sub3(pHead, v3(0, 0.025, 0.194)), v3(0.044, 0.045, 0.014));
    const dHelm = Math.min(Math.max(dHelmOuter, -dHelmInner, -dVisorCut), dNoseGuard);
    if (dHelm < bestD) {
      const hx = clamp(Math.floor(((pHead.x + 0.204) / 0.408) * 8), 0, 7);
      const hy = clamp(Math.floor(((pHead.y + 0.176) / 0.392) * 8), 0, 7);
      const isBorder = hy === 7 || hy === 0 || hx === 0 || hx === 7;
      const isShine = hy === 6 && (hx >= 1 && hx <= 3);
      const c = isBorder ? [18, 124, 128] : isShine ? [214, 252, 248] : [74, 237, 217];
      addPart(dHelm, c, 0.14, 0.10);
    }
  } else if (driftMode === "none" && theme === "hoodie" && !sk) {
    const dCupL = sdBox(sub3(pHead, v3(-0.198, -0.01, 0.0)), v3(0.024, 0.068, 0.062));
    const dCupR = sdBox(sub3(pHead, v3(0.198, -0.01, 0.0)), v3(0.024, 0.068, 0.062));
    const dBand = sdBox(sub3(pHead, v3(0, 0.194, 0.0)), v3(0.198, 0.016, 0.036));
    addPart(Math.min(dCupL, dCupR, dBand), [248, 250, 252], 0.2);
  }

  if (sk && driftMode === "none") addLookSkinExtras(pHead, sk, addPart);

  // 4. Canonical 4x12x4 (Steve, halfW=0.09) or 3x12x4 (Alex, halfW=0.0675) Left & Right Arms
  // Exact Minecraft ModelPlayer pivot: 2px (0.09) below top of torso (y = 0.40 -> pivot y = 0.31), flush at x = ±(0.18 + armHalfW)
  const armHalfW = isSlim ? 0.0675 : 0.09;
  const shoulderX = 0.18 + armHalfW;

  for (const side of [-1, 1]) {
    const pitch = side < 0 ? armLPitch : armRPitch;
    const pShoulder = sub3(pUpper, v3(side * shoulderX, 0.31, 0));
    let pArm = rotX(pShoulder, -pitch);
    if (driftMode === "blurry-noodle") {
      pArm = v3(pArm.x + Math.sin(pArm.y * 7.5) * 0.065 * side, pArm.y, pArm.z);
    }
    const pArmBox = sub3(pArm, v3(0, -0.18, 0)); // spans y = -0.45 .. +0.09 -> top = 0.31 + 0.09 = +0.40 exact!
    const dArm = bevel <= 0.002 ? sdBox(pArmBox, v3(armHalfW, 0.27, 0.09)) : sdRoundBox(pArmBox, v3(armHalfW, 0.27, 0.09), bevel);
    if (dArm < bestD) {
      if (isBlurryOrToy) {
        const ay = clamp(Math.floor(((pArmBox.y + 0.27) / 0.54) * 12), 0, 11);
        addPart(dArm, ay >= 8 ? [6, 182, 212] : driftMode === "roblox-lego" ? [245, 205, 48] : [206, 150, 112], 0.28);
      } else {
        const ay = clamp(Math.floor(((pArmBox.y + 0.27) / 0.54) * 12), 0, 11);
        const ax = clamp(Math.floor(((pArmBox.x + armHalfW) / (2 * armHalfW)) * 4), 0, 3);
        const az = clamp(Math.floor(((pArmBox.z + 0.09) / 0.18) * 4), 0, 3);
        const nArm = (texHash(ax + side * 7, ay, az) - 0.5) * 12;
        // Official Steve has exact 4px sleeve (ay = 8..11) and 8px bare tan arm (ay = 0..7)!
        // Alex has 3px sleeve (ay = 9..11); Hoodie has long hoodie sleeve (ay = 2..11).
        const sleeveStart = sk ? sk.sleeveStart : baseChar === "hoodie" ? 2 : baseChar === "alex" ? 9 : 8;
        let armCol;
        if (ay >= sleeveStart) {
          armCol = shadeTexel(ay === sleeveStart ? pxMap.c : pxMap.T, nArm * 0.7);
        } else if (sk && sk.sleeveCh === "S" && ay >= 11) {
          armCol = shadeTexel(pxMap.T, nArm * 0.7);
        } else {
          armCol = shadeTexel(ay === 0 ? (pxMap.s || pxMap.S) : pxMap.S, nArm);
        }
        addPart(dArm, armCol, 0.44);
      }
    }

    // 3D Diamond Shoulder Pauldrons on top 5px of arms when theme === "knight"
    if (theme === "knight" && driftMode === "none") {
      const pPauldron = sub3(pArmBox, v3(0, 0.165, 0));
      const dPauldron = sdBox(pPauldron, v3(armHalfW + 0.014, 0.115, 0.104));
      if (dPauldron < bestD) {
        const py = clamp(Math.floor(((pPauldron.y + 0.115) / 0.23) * 5), 0, 4);
        const c = py === 0 || py === 4 ? [18, 124, 128] : py === 3 ? [214, 252, 248] : [74, 237, 217];
        addPart(dPauldron, c, 0.16, 0.08);
      }
    }

    // Drift failure hand modes
    const pHandEnd = sub3(pArm, v3(0, -0.47, 0));
    if (driftMode === "human-fingers") {
      for (let f = -2; f <= 2; f++) {
        const pf = sub3(pHandEnd, v3(f * 0.032, -0.055, 0));
        addPart(sdRoundBox(pf, v3(0.011, 0.055, 0.012), 0.005), pxMap.S, 0.35);
      }
    } else if (driftMode === "roblox-lego") {
      addPart(sdLegoCClaw(sub3(pArm, v3(0, -0.49, 0)), 0.85), [245, 205, 48], 0.2);
    } else if (driftMode === "blurry-noodle" && side === 1) {
      const pSmoothRod = rotX(sub3(pArm, v3(0, -0.39, 0.20)), -1.15);
      addPart(sdRoundedCylinder(pSmoothRod, 0.032, 0.015, 0.28), [186, 200, 218], 0.12);
    }

    // Authentic Extruded 16x16x1 Held Voxel Items (handle passes directly through center of Right 4x4 Hand!)
    if (driftMode === "none" && side === 1 && heldItem !== "none") {
      if (heldItem === "pickaxe" || heldItem === "sword") {
        // Right hand spans pArm.y = -0.45 .. -0.36; anchoring at (0, -0.40, 0.13) seats the oak handle right inside the 4x4 fist!
        const qGrip = sub3(pArm, v3(0.0, -0.40, 0.13));
        const pTool = rotY(rotX(qGrip, -0.28), Math.PI / 2);
        const sprite = heldItem === "sword" ? SWORD_SPRITE_16 : PICKAXE_SPRITE_16;
        const sp = evalVoxelSprite16x16(pTool, sprite, 0.025, 0.016, "tool");
        addPart(sp.d, sp.color, sp.roughness, 0.12);
      } else if (heldItem === "lantern") {
        // Hang lantern vertically downward directly from the bottom of the 4x4 hand (zero gap)!
        const pHandTip = rotX(sub3(pArm, v3(0, -0.43, 0.04)), pitch);
        const lan = evalLanternSDF(pHandTip, v3(0, -0.078, 0.0), 0.78);
        addPart(lan.d, lan.color, lan.roughness, lan.emissive);
      } else if (heldItem === "torch") {
        // Held along the forearm's forward axis, so a raised arm holds it upright.
        const dStick = sdBox(sub3(pArm, v3(0, -0.43, 0.13)), v3(0.022, 0.022, 0.12));
        addPart(dStick, [128, 92, 52], 0.46);
        const dFlame = sdBox(sub3(pArm, v3(0, -0.43, 0.27)), v3(0.034, 0.034, 0.034));
        addPart(dFlame, [255, 214, 96], 0.1, 1.0);
      } else if (heldItem === "diamond") {
        const pGem = rotY(sub3(pArm, v3(0, -0.47, 0.1)), Math.PI / 2);
        const gem = evalVoxelSprite16x16(rotX(pGem, Math.PI / 2), DIAMOND_ITEM_16, 0.012, 0.012, "item");
        addPart(gem.d, gem.color, gem.roughness, 0.3);
      } else if (heldItem === "tnt-mini") {
        const tnt = evalMinecraftBlockSDF(pArm, {
          pos: v3(-0.14, -0.39, 0.22),
          scale: 0.48,
          type: "tnt-block"
        });
        addPart(tnt.d, tnt.color, tnt.roughness, tnt.emissive);
      }
    }
  }

  // 5. Canonical 4x12x4 Flush Left & Right Legs (x = ±0.09, spans y = -0.68 .. -0.14)
  for (const side of [-1, 1]) {
    const pitch = side < 0 ? legLPitch : legRPitch;
    const pHip = sub3(p, v3(side * 0.09, -0.14, 0));
    const pLeg = sub3(rotX(pHip, pitch), v3(0, -0.27, 0));
    const dLeg = bevel <= 0.002 ? sdBox(pLeg, v3(0.09, 0.27, 0.09)) : sdRoundBox(pLeg, v3(0.089, 0.27, 0.09), bevel);
    if (dLeg < bestD) {
      if (isBlurryOrToy) {
        addPart(dLeg, [59, 59, 143], 0.35);
      } else {
        const ly = clamp(Math.floor(((pLeg.y + 0.27) / 0.54) * 12), 0, 11);
        const lx = clamp(Math.floor(((pLeg.x + 0.09) / 0.18) * 4), 0, 3);
        const lz = clamp(Math.floor(((pLeg.z + 0.09) / 0.18) * 4), 0, 3);
        const nLeg = (texHash(lx + side * 11, ly, lz + 5) - 0.5) * 10;
        let legCol;
        if (ly === 0) legCol = pxMap.g;
        else if (ly === 1) legCol = pxMap.G;
        else if (sk) {
          const isInnerSeam = (side === -1 && lx === 3) || (side === 1 && lx === 0);
          if (ly < sk.legSkinBelow) legCol = shadeTexel(pxMap.S, nLeg);
          else legCol = shadeTexel(isInnerSeam ? pxMap[sk.legCh === "T" ? "t" : "j"] : pxMap[sk.legCh], nLeg);
        } else if (baseChar === "steve" && theme !== "knight" && side === 1 && ly === 11 && pLeg.z > 0.07) {
          // Canonical Steve untucked cyan shirt corner hanging 1px onto right pant top!
          legCol = pxMap.c;
        } else {
          const isInnerSeam = (side === -1 && lx === 3) || (side === 1 && lx === 0);
          legCol = shadeTexel(isInnerSeam ? pxMap.j : pxMap.J, nLeg);
        }
        addPart(dLeg, legCol, 0.45);
      }
    }

    // 3D Diamond Leggings & Diamond Boots when theme === "knight"
    if (theme === "knight" && driftMode === "none") {
      const dGreave = sdBox(sub3(pLeg, v3(0, 0.02, 0)), v3(0.092, 0.24, 0.096));
      const dBoot = sdBox(sub3(pLeg, v3(0, -0.18, 0)), v3(0.098, 0.095, 0.102));
      const dArmorLeg = Math.min(dGreave, dBoot);
      if (dArmorLeg < bestD) {
        const ly = clamp(Math.floor(((pLeg.y + 0.27) / 0.54) * 12), 0, 11);
        const lx = clamp(Math.floor(((pLeg.x + 0.098) / 0.196) * 4), 0, 3);
        const isInner = (side === -1 && lx === 3) || (side === 1 && lx === 0);
        const isTrim = ly === 0 || ly === 3 || ly === 11 || isInner;
        const c = isTrim ? [18, 124, 128] : ly === 2 ? [214, 252, 248] : (lx + ly) % 2 === 0 ? [74, 237, 217] : [52, 216, 202];
        addPart(dArmorLeg, c, 0.18, 0.06);
      }
    }
  }

  if (hurtTint) {
    bestCol = [
      clamp(bestCol[0] * 0.45 + 245 * 0.55, 0, 255),
      clamp(bestCol[1] * 0.25 + 40 * 0.75, 0, 255),
      clamp(bestCol[2] * 0.25 + 40 * 0.75, 0, 255)
    ];
  }

  return { d: bestD, color: bestCol, roughness: bestRough, emissive: bestEmissive };
}

// ---------- Raymarcher & Minecraft BSL / Voxel Floor Shader ----------
export function render3DViewport(width, height, sceneFn, camCfg = {}) {
  const buf = new Uint8Array(width * height * 4);
  const ro = camCfg.ro || v3(0, 0.35, 2.65);
  const ta = camCfg.ta || v3(0, 0.08, 0);
  const fov = camCfg.fov || 1.92;
  const bgTop = camCfg.bgTop || [125, 211, 252];
  const bgBot = camCfg.bgBot || [224, 242, 254];
  const floorY = camCfg.floorY ?? -0.68;
  const floorType = camCfg.floorType || "grass"; // "grass" | "stone" | "oak"
  const warmLight = camCfg.warmLight ?? 0.0;

  const fw = norm3(sub3(ta, ro));
  const rt = norm3(cross3(fw, v3(0, 1, 0)));
  const up = cross3(rt, fw);

  const keyLight = norm3(v3(0.58, 0.82, 0.64));
  const fillLight = norm3(v3(-0.65, 0.35, 0.45));
  const rimLight = norm3(v3(-0.55, 0.52, -0.65));

  const calcNormal = (p, centerDist) => {
    const e = 0.0025;
    const d0 = centerDist ?? sceneFn(p).d;
    const dx = sceneFn(v3(p.x + e, p.y, p.z)).d - d0;
    const dy = sceneFn(v3(p.x, p.y + e, p.z)).d - d0;
    const dz = sceneFn(v3(p.x, p.y, p.z + e)).d - d0;
    return norm3(v3(dx, dy, dz));
  };

  const calcSoftShadow = (orig, dir) => {
    const h1 = sceneFn(add3(orig, mul3(dir, 0.09))).d;
    const h2 = sceneFn(add3(orig, mul3(dir, 0.24))).d;
    return clamp(0.52 + 0.48 * Math.min(h1 * 8.5, h2 * 4.5), 0.52, 1.0);
  };

  for (let py = 0; py < height; py++) {
    const ny = 1 - (2 * (py + 0.5)) / height;
    const vGrad = py / height;
    for (let px = 0; px < width; px++) {
      const nx = ((2 * (px + 0.5)) / width - 1) * (width / height);
      const rd = norm3(add3(add3(mul3(rt, nx), mul3(up, ny)), mul3(fw, fov)));

      let r = mix(bgTop[0], bgBot[0], vGrad);
      let g = mix(bgTop[1], bgBot[1], vGrad);
      let b = mix(bgTop[2], bgBot[2], vGrad);
      // Blocky Minecraft Sky Clouds when ray points upward in outdoor daytime scenes!
      if (rd.y > 0.06 && bgTop[2] > 180) {
        const tc = (2.1 - ro.y) / rd.y;
        if (tc > 0 && tc < 18) {
          const cp = add3(ro, mul3(rd, tc));
          const cx = Math.floor(cp.x / 0.85);
          const cz = Math.floor(cp.z / 0.85);
          if (texHash(cx, cz, 313) > 0.68) {
            const cFade = Math.exp(-0.018 * tc * tc);
            r = mix(r, 252, cFade * 0.85);
            g = mix(g, 254, cFade * 0.85);
            b = mix(b, 255, cFade * 0.85);
          }
        }
      }

      const ocx = ro.x;
      const ocy = ro.y - 0.05;
      const ocz = ro.z;
      const bSphere = ocx * rd.x + ocy * rd.y + ocz * rd.z;
      const cSphere = ocx * ocx + ocy * ocy + ocz * ocz - 2.35 * 2.35;
      const disc = bSphere * bSphere - cSphere;

      let t = disc > 0 ? Math.max(0.18, -bSphere - Math.sqrt(disc)) : 99.0;
      const tMax = disc > 0 ? Math.min(9.5, -bSphere + Math.sqrt(disc)) : 0.0;
      let hit = null;
      if (disc > 0 && tMax > 0.18) {
        for (let step = 0; step < 36; step++) {
          if (t > tMax) break;
          const pos = add3(ro, mul3(rd, t));
          const res = sceneFn(pos);
          if (res.d < 0.0028) {
            hit = { pos, res, t };
            break;
          }
          t += res.d;
        }
      }

      if (hit) {
        const N = calcNormal(hit.pos, hit.res.d);
        const V = mul3(rd, -1);
        const sh = dot3(N, keyLight) > 0 ? calcSoftShadow(add3(hit.pos, mul3(N, 0.012)), keyLight) : 0.52;
        // Authentic Minecraft directional block-face lighting (Top 1.0, Z 0.84, X 0.70) + BSL sun
        const mcFaceFactor = 0.74 + 0.18 * Math.abs(N.y) + 0.08 * Math.abs(N.z);
        const keyDiff = Math.max(0, dot3(N, keyLight)) * sh;
        const fillDiff = Math.max(0, dot3(N, fillLight)) * 0.25;
        const skyAmb = 0.38 + 0.14 * (0.5 + 0.5 * N.y);
        const aoSample = sceneFn(add3(hit.pos, mul3(N, 0.055))).d / 0.055;
        const ao = clamp(0.68 + 0.32 * aoSample, 0.62, 1.0);

        const emissive = hit.res.emissive || 0;
        const lighting = clamp((skyAmb + keyDiff * 0.58 + fillDiff) * mcFaceFactor * ao + emissive, 0, 1.45);

        const H = norm3(add3(keyLight, V));
        const rough = hit.res.roughness ?? 0.42;
        const specPow = rough < 0.22 ? 36 : 16;
        const specStrength = rough < 0.25 ? 0.32 * sh : 0.0;
        const spec = specStrength > 0 ? Math.pow(Math.max(0, dot3(N, H)), specPow) * specStrength : 0;

        const fresnel = rough < 0.25 ? Math.pow(1 - Math.max(0, dot3(N, V)), 3.0) : 0;
        const rim = fresnel * Math.max(0, dot3(N, rimLight)) * 0.18;

        const base = hit.res.color;
        r = clamp(base[0] * lighting + 255 * spec + 245 * rim + warmLight * 28, 0, 255);
        g = clamp(base[1] * lighting + 250 * spec + 245 * rim + warmLight * 16, 0, 255);
        b = clamp(base[2] * lighting + 240 * spec + 255 * rim, 0, 255);
      } else if (rd.y < -0.001 && floorY !== null) {
        const tf = (floorY - ro.y) / rd.y;
        if (tf > 0 && tf < 14.0) {
          const fp = add3(ro, mul3(rd, tf));
          // Exact 16x16 Vanilla Minecraft Floor Textures (1 block = 0.72 units, zero fake grid borders!)
          const blockSize = 0.72;
          const bx = Math.floor(fp.x / blockSize);
          const bz = Math.floor(fp.z / blockSize);
          const ux = clamp(Math.floor(((fp.x / blockSize - bx) + 1) % 1 * 16), 0, 15);
          const uz = clamp(Math.floor(((fp.z / blockSize - bz) + 1) % 1 * 16), 0, 15);
          const uxRot = (ux + Math.abs(bx * 5)) & 15;
          const uzRot = (uz + Math.abs(bz * 7)) & 15;

          let tileCol;
          if (floorType === "stone") {
            tileCol = ((bx + bz) & 3) === 0 ? texCobble16(ux, uz) : texStone16(uxRot, uzRot);
          } else if (floorType === "stone-bricks") {
            tileCol = texStoneBricks16(ux, uz);
          } else if (floorType === "oak") {
            tileCol = texOakPlanks16(ux, uz);
          } else {
            tileCol = texGrassTop16(uxRot, uzRot);
          }

          // Crisp Minecraft voxel sun shadow instead of blurry studio blob
          const floorShadow =
            Math.abs(fp.x) < 1.55 && Math.abs(fp.z) < 1.55
              ? calcSoftShadow(v3(fp.x, floorY + 0.02, fp.z), keyLight)
              : 1.0;
          const fade = Math.exp(-0.045 * tf * tf);
          r = mix(r, clamp(tileCol[0] * floorShadow + warmLight * 26, 0, 255), fade);
          g = mix(g, clamp(tileCol[1] * floorShadow + warmLight * 15, 0, 255), fade);
          b = mix(b, clamp(tileCol[2] * floorShadow, 0, 255), fade);
        }
      }

      const idx = (py * width + px) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

// ---------- Pure Node PNG Encoder ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// ---------- Scene Builders for the 6 Short-Video Cases ----------

// Cave Stone Wall Column + Angled Minecraft Wall Torch (placed far left/back so it NEVER overlaps tools!)
function evalCaveWallWithTorchSDF(pWorld, wallPos = v3(-0.88, -0.10, -0.78)) {
  const pillar = evalMinecraftBlockSDF(pWorld, {
    pos: wallPos,
    scale: 1.0,
    type: "cobble-block"
  });
  const topStone = evalMinecraftBlockSDF(pWorld, {
    pos: v3(wallPos.x, wallPos.y + 0.72, wallPos.z),
    scale: 1.0,
    type: "stone-block"
  });
  const pT = rotX(sub3(pWorld, v3(wallPos.x + 0.08, wallPos.y + 0.56, wallPos.z + 0.42)), -0.38);
  const dStick = sdBox(sub3(pT, v3(0, -0.05, 0)), v3(0.026, 0.13, 0.026));
  const dFlame = sdBox(sub3(pT, v3(0, 0.11, 0)), v3(0.036, 0.038, 0.036));
  let best = pillar.d < topStone.d ? pillar : topStone;
  if (dStick < best.d) best = { d: dStick, color: [146, 102, 52], roughness: 0.44, emissive: 0 };
  if (dFlame < best.d) best = { d: dFlame, color: [255, 224, 92], roughness: 0.08, emissive: 0.95 };
  return best;
}

// Case 01: Diamond Cave Creeper Ambush
export function buildDiamondCreeperScene(shotIndex, phase = 0.5) {
  const caveBgTop = [24, 34, 52];
  const caveBgBot = [45, 58, 82];

  if (shotIndex === 0) {
    // Shot 1: Steve swinging stepped 16x16x1 Diamond Pickaxe forward into glowing 16x16x16 Diamond Ore
    const swing = mix(-1.25, -0.58, Math.sin(phase * Math.PI));
    return {
      cam: {
        ro: v3(0.18, 0.34, 2.58 - phase * 0.12),
        ta: v3(0.02, 0.06, 0),
        fov: 1.92,
        bgTop: caveBgTop,
        bgBot: caveBgBot,
        floorY: -0.68,
        floorType: "stone",
        warmLight: 0.22
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.34, 0, -0.02),
          yaw: 0.48,
          armRPitch: swing,
          armLPitch: -0.18,
          expression: "smile",
          theme: "steve",
          heldItem: "pickaxe"
        });
        const ore = evalMinecraftBlockSDF(p, {
          pos: v3(0.36, -0.32, 0.12),
          yaw: -0.28,
          scale: 0.92,
          type: "diamond-ore",
          cracks: phase
        });
        const wall = evalCaveWallWithTorchSDF(p, v3(-0.92, -0.32, -0.78));
        let best = av.d < ore.d ? av : ore;
        if (wall.d < best.d) best = wall;
        return best;
      }
    };
  }

  if (shotIndex === 1) {
    // Shot 2: Ore shatters into spinning 16x16x1 Diamond Gem item, revealing green Creeper right behind it!
    const bob = Math.sin(phase * Math.PI * 2) * 0.05;
    return {
      cam: {
        ro: v3(0.0, 0.32, 2.68),
        ta: v3(0.0, 0.08, 0),
        fov: 1.92,
        bgTop: caveBgTop,
        bgBot: caveBgBot,
        floorY: -0.68,
        floorType: "stone",
        warmLight: 0.20
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.38, 0, 0.04),
          yaw: 0.36,
          armRPitch: -0.55,
          expression: "shocked",
          theme: "steve",
          heldItem: "pickaxe"
        });
        const creeper = evalCreeperSDF(p, {
          pos: v3(0.36, -0.25, -0.04),
          yaw: -0.35
        });
        const wall = evalCaveWallWithTorchSDF(p, v3(-0.95, -0.32, -0.82));
        const pDrop = rotY(sub3(p, v3(0.0, -0.16 + bob, 0.28)), phase * Math.PI * 2);
        const gem = evalVoxelSprite16x16(pDrop, DIAMOND_ITEM_16, 0.014, 0.014, "item");
        let best = av.d < creeper.d ? av : creeper;
        if (wall.d < best.d) best = wall;
        if (gem.d < best.d) best = { ...gem, emissive: 0.35 };
        return best;
      }
    };
  }

  if (shotIndex === 2) {
    // Shot 3: Creeper flashes white (with visible Creeper face!) and swells in boxy scale; Steve raises arms
    const isFlash = Math.sin(phase * Math.PI * 5) > 0;
    const swell = 1.0 + 0.14 * phase;
    return {
      cam: {
        ro: v3(0.0, 0.30, 2.75),
        ta: v3(0.0, 0.10, 0),
        fov: 1.92,
        bgTop: [45, 58, 78],
        bgBot: [71, 85, 105],
        floorY: -0.68,
        floorType: "stone"
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.36, 0, 0.05),
          yaw: 0.25,
          armLPitch: -2.25,
          armRPitch: -2.25,
          expression: "panic",
          theme: "steve",
          heldItem: "none"
        });
        const creeper = evalCreeperSDF(p, {
          pos: v3(0.34, -0.25, 0.04),
          yaw: -0.28,
          swell,
          flashWhite: isFlash
        });
        return av.d < creeper.d ? av : creeper;
      }
    };
  }

  // Shot 4: Textured Minecraft explosion smoke puffs + Steve in red-tinted hurt knockback + dropped pickaxe
  const spread = mix(0.14, 0.38, phase);
  return {
    cam: {
      ro: v3(0.0, 0.42, 2.78),
      ta: v3(0.0, 0.04, 0),
      fov: 1.92,
      bgTop: caveBgTop,
      bgBot: caveBgBot,
      floorY: -0.68,
      floorType: "stone",
      warmLight: 0.2
    },
    sceneFn: (p) => {
      const av = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.42, -0.04, 0.04),
        yaw: 0.18,
        roll: -0.62,
        armLPitch: -1.45,
        armRPitch: -1.15,
        expression: "panic",
        theme: "steve",
        heldItem: "none",
        hurtTint: true
      });
      const pDroppedPick = rotY(rotZ(sub3(p, v3(-0.02, -0.44, 0.28)), 0.45), phase * Math.PI * 2);
      const pick = evalVoxelSprite16x16(pDroppedPick, PICKAXE_SPRITE_16, 0.024, 0.016, "tool");
      const sm1 = evalVoxelSmokePuff(p, v3(0.36 + spread * 0.25, 0.18 + spread * 0.2, 0), 0.12);
      const sm2 = evalVoxelSmokePuff(p, v3(0.22 - spread * 0.12, 0.34 + spread * 0.15, -0.10), 0.095);
      const sm3 = evalVoxelSmokePuff(p, v3(0.44, -0.10 + spread * 0.15, 0.14), 0.105);
      let best = av;
      if (pick.d < best.d) best = { ...pick, emissive: 0.15 };
      for (const sm of [sm1, sm2, sm3]) {
        if (sm.d < best.d) best = sm;
      }
      return best;
    }
  };
}

// Case 02: Cozy Isometric Voxel Cabin & Lantern Build
export function buildCozyLanternScene(shotIndex, phase = 0.5) {
  const skyTop = shotIndex >= 2 ? [49, 46, 129] : [125, 211, 252];
  const skyBot = shotIndex >= 2 ? [253, 186, 116] : [240, 249, 255];
  const warm = shotIndex >= 2 ? 0.55 : 0.0;

  if (shotIndex === 0) {
    // Shot 1: Alex snapping a 16x16x16 Crafting Table onto the grass/oak cabin corner
    const dropY = mix(0.08, -0.32, smoothstep(0, 0.65, phase));
    return {
      cam: {
        ro: v3(0.55, 0.52, 2.58),
        ta: v3(0.0, 0.04, 0),
        fov: 1.92,
        bgTop: skyTop,
        bgBot: skyBot,
        floorY: -0.68,
        floorType: "grass"
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.34, 0, -0.04),
          yaw: 0.45,
          armLPitch: -0.75,
          armRPitch: -0.85,
          expression: "smile",
          theme: "alex",
          heldItem: "none"
        });
        const table = evalMinecraftBlockSDF(p, {
          pos: v3(0.32, dropY, 0.10),
          yaw: -0.28,
          scale: 0.92,
          type: "crafting-table"
        });
        const wall = evalMinecraftBlockSDF(p, {
          pos: v3(0.58, -0.32, -0.62),
          yaw: -0.28,
          scale: 0.92,
          type: "oak-planks"
        });
        let best = av.d < table.d ? av : table;
        if (wall.d < best.d) best = wall;
        return best;
      }
    };
  }

  if (shotIndex === 1) {
    // Shot 2: Placing and opening a 14x14x14 hinged Chest with 3D silver pixel latch
    const lidOpen = mix(0.05, 0.58, smoothstep(0.15, 0.85, phase));
    return {
      cam: {
        ro: v3(-0.38, 0.46, 2.52),
        ta: v3(0.02, 0.04, 0.04),
        fov: 1.92,
        bgTop: skyTop,
        bgBot: skyBot,
        floorY: -0.68,
        floorType: "oak"
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.36, 0, -0.06),
          yaw: 0.48,
          armRPitch: -0.72,
          expression: "smile",
          theme: "alex",
          heldItem: "none"
        });
        const chest = evalMinecraftBlockSDF(p, {
          pos: v3(0.32, -0.36, 0.12),
          yaw: -0.32,
          scale: 0.94,
          type: "chest-hinged",
          lidAngle: lidOpen
        });
        return av.d < chest.d ? av : chest;
      }
    };
  }

  if (shotIndex === 2) {
    // Shot 3: Raising a 3D iron-framed glowing Voxel Lantern beside the Crafting Table
    return {
      cam: {
        ro: v3(0.20, 0.36, 2.52),
        ta: v3(0, 0.10, 0),
        fov: 1.94,
        bgTop: skyTop,
        bgBot: skyBot,
        floorY: -0.68,
        floorType: "oak",
        warmLight: warm
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.26, 0, 0),
          yaw: 0.32,
          armRPitch: -0.78,
          expression: "happy",
          theme: "alex",
          heldItem: "none"
        });
        const table = evalMinecraftBlockSDF(p, {
          pos: v3(0.38, -0.32, -0.04),
          yaw: -0.25,
          scale: 0.9,
          type: "crafting-table"
        });
        const topLantern = evalLanternSDF(p, v3(0.38, 0.148, -0.04), 0.9);
        let best = av.d < table.d ? av : table;
        if (topLantern.d < best.d) best = topLantern;
        return best;
      }
    };
  }

  // Shot 4: Cozy grass block diorama with Pink Voxel Axolotl & true 16x16x1 Pixel Heart sprite!
  const heartY = mix(0.22, 0.42, phase);
  return {
    cam: {
      ro: v3(0.42, 0.45, 2.58),
      ta: v3(0, 0.04, 0),
      fov: 1.92,
      bgTop: skyTop,
      bgBot: skyBot,
      floorY: -0.68,
      floorType: "grass",
      warmLight: warm
    },
    sceneFn: (p) => {
      const av = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.32, 0, -0.04),
        yaw: 0.35,
        armRPitch: -0.62,
        expression: "happy",
        theme: "alex",
        heldItem: "lantern"
      });
      const axo = evalAxolotlSDF(p, {
        pos: v3(0.32, -0.54, 0.16),
        yaw: -0.45
      });
      const pHeart = rotY(sub3(p, v3(0.32, -0.28 + phase * 0.07, 0.16)), -0.35);
      const heart = evalVoxelSprite16x16(pHeart, HEART_16, 0.011, 0.010, "tool");
      let best = av.d < axo.d ? av : axo;
      if (heart.d < best.d) best = { ...heart, emissive: 0.35 };
      return best;
    }
  };
}

// Case 03: Pro Diamond Builder vs. Noob TNT Prank (Stone-Brick Fortress Floor!)
export function buildProVsNoobTntScene(shotIndex, phase = 0.5) {
  const bgTop = [147, 197, 253];
  const bgBot = [238, 246, 255];

  if (shotIndex === 0) {
    return {
      cam: {
        ro: v3(0, 0.30, 2.82),
        ta: v3(0, 0.06, 0),
        fov: 1.92,
        bgTop,
        bgBot,
        floorY: -0.68,
        floorType: "stone-bricks"
      },
      sceneFn: (p) => {
        const pro = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.38, 0, 0),
          yaw: 0.25,
          armRPitch: -0.68,
          expression: "smile",
          theme: "knight",
          heldItem: "sword"
        });
        const noob = evalMinecraftAvatarSDF(p, {
          pos: v3(0.38, 0, 0),
          yaw: -0.25,
          armLPitch: -0.75,
          armRPitch: -0.75,
          expression: "smile",
          theme: "steve",
          heldItem: "tnt-mini"
        });
        return pro.d < noob.d ? pro : noob;
      }
    };
  }

  if (shotIndex === 1) {
    return {
      cam: {
        ro: v3(0.08, 0.36, 2.85),
        ta: v3(0, 0.0, 0.08),
        fov: 1.92,
        bgTop,
        bgBot,
        floorY: -0.68,
        floorType: "stone-bricks"
      },
      sceneFn: (p) => {
        const pro = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.44, 0, -0.08),
          yaw: 0.35,
          armRPitch: -0.55,
          expression: "shocked",
          theme: "knight",
          heldItem: "sword"
        });
        const noob = evalMinecraftAvatarSDF(p, {
          pos: v3(0.44, 0, -0.08),
          yaw: -0.35,
          armLPitch: -0.85,
          armRPitch: -0.85,
          expression: "smile",
          theme: "steve",
          heldItem: "none"
        });
        const tnt = evalMinecraftBlockSDF(p, {
          pos: v3(0, -0.34, 0.24),
          yaw: 0.18,
          scale: 0.82,
          type: "tnt-block"
        });
        let best = pro.d < noob.d ? pro : noob;
        if (tnt.d < best.d) best = tnt;
        return best;
      }
    };
  }

  if (shotIndex === 2) {
    const isFlash = Math.sin(phase * Math.PI * 5) > 0;
    const swell = 0.84 + 0.15 * phase;
    return {
      cam: {
        ro: v3(0, 0.34, 2.88),
        ta: v3(0, 0.04, 0.08),
        fov: 1.92,
        bgTop: [254, 202, 202],
        bgBot: [254, 242, 242],
        floorY: -0.68,
        floorType: "stone-bricks"
      },
      sceneFn: (p) => {
        const pro = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.45, 0, -0.10),
          yaw: 0.3,
          waistPitch: -0.18,
          armLPitch: -2.15,
          armRPitch: -2.15,
          expression: "panic",
          theme: "knight",
          heldItem: "none"
        });
        const noob = evalMinecraftAvatarSDF(p, {
          pos: v3(0.45, 0, -0.10),
          yaw: -0.3,
          waistPitch: -0.18,
          armLPitch: -2.15,
          armRPitch: -2.15,
          expression: "panic",
          theme: "steve",
          heldItem: "none"
        });
        const tnt = evalMinecraftBlockSDF(p, {
          pos: v3(0, -0.30, 0.24),
          yaw: 0.18,
          scale: swell,
          type: "tnt-block",
          flashWhite: isFlash
        });
        let best = pro.d < noob.d ? pro : noob;
        if (tnt.d < best.d) best = tnt;
        return best;
      }
    };
  }

  return {
    cam: {
      ro: v3(0, 0.28, 2.80),
      ta: v3(0, 0.06, 0),
      fov: 1.92,
      bgTop: [148, 163, 184],
      bgBot: [226, 232, 240],
      floorY: -0.68,
      floorType: "stone-bricks"
    },
    sceneFn: (p) => {
      const pro = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.38, 0, 0),
        yaw: 0.15,
        headYaw: -0.15,
        armLPitch: 0,
        armRPitch: 0,
        expression: "deadpan",
        theme: "knight",
        heldItem: "none"
      });
      const noob = evalMinecraftAvatarSDF(p, {
        pos: v3(0.38, 0, 0),
        yaw: -0.15,
        headYaw: 0.15,
        armLPitch: 0,
        armRPitch: 0,
        expression: "deadpan",
        theme: "steve",
        heldItem: "none"
      });
      const sm1 = evalVoxelSmokePuff(p, v3(0, -0.42, 0.22), 0.115);
      const sm2 = evalVoxelSmokePuff(p, v3(-0.18, -0.48, 0.28), 0.085);
      let best = pro.d < noob.d ? pro : noob;
      if (sm1.d < best.d) best = sm1;
      if (sm2.d < best.d) best = sm2;
      return best;
    }
  };
}

// Case 04: Redstone & Sticky Piston Chain ASMR (`Wan`)
export function buildRedstoneChainScene(shotIndex, phase = 0.5) {
  const darkTop = [22, 30, 46];
  const darkBot = [42, 54, 76];

  if (shotIndex === 0) {
    // Shot 1: Alex flipping lever / igniting glowing crimson redstone trail
    return {
      cam: {
        ro: v3(0.18, 0.42, 2.58),
        ta: v3(0, 0.02, 0),
        fov: 1.92,
        bgTop: darkTop,
        bgBot: darkBot,
        floorY: -0.68,
        floorType: "stone"
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.36, 0, -0.04),
          yaw: 0.42,
          armRPitch: -0.82,
          expression: "smile",
          theme: "alex",
          heldItem: "none"
        });
        const piston = evalMinecraftBlockSDF(p, {
          pos: v3(0.34, -0.32, 0.08),
          yaw: -0.25,
          scale: 0.88,
          type: "sticky-piston",
          extend: 0.05
        });
        // Authentic Redstone Dust cross + pixel wire + Redstone Torch on the stone floor!
        const dWireX = sdBox(sub3(p, v3(-0.02, -0.672, 0.16)), v3(0.28, 0.008, 0.026));
        const dWireZ = sdBox(sub3(p, v3(-0.16, -0.672, 0.16)), v3(0.026, 0.008, 0.11));
        const dTorchStick = sdBox(sub3(p, v3(-0.24, -0.59, 0.18)), v3(0.020, 0.08, 0.020));
        const dTorchHead = sdBox(sub3(p, v3(-0.24, -0.49, 0.18)), v3(0.026, 0.026, 0.026));
        let best = av.d < piston.d ? av : piston;
        const dWire = Math.min(dWireX, dWireZ);
        if (dWire < best.d) {
          const rx = Math.floor((p.x + 2.0) / 0.025);
          const rz = Math.floor((p.z + 2.0) / 0.025);
          const bright = ((rx * 7 + rz * 13) & 3) === 0;
          best = { d: dWire, color: bright ? [255, 72, 72] : [185, 20, 20], roughness: 0.25, emissive: 0.78 };
        }
        if (dTorchStick < best.d) best = { d: dTorchStick, color: [132, 94, 52], roughness: 0.55, emissive: 0 };
        if (dTorchHead < best.d) best = { d: dTorchHead, color: [255, 64, 64], roughness: 0.15, emissive: 0.92 };
        return best;
      }
    };
  }

  if (shotIndex === 1) {
    // Shot 2: Sticky piston extends its slime head, snapping a glowing Diamond Block upward
    const ext = smoothstep(0.1, 0.8, phase) * 0.65;
    return {
      cam: {
        ro: v3(0.35, 0.48, 2.55),
        ta: v3(0.05, 0.06, 0),
        fov: 1.92,
        bgTop: darkTop,
        bgBot: darkBot,
        floorY: -0.68,
        floorType: "stone"
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.42, 0, -0.06),
          yaw: 0.45,
          armRPitch: -0.55,
          expression: "smile",
          theme: "alex",
          heldItem: "none"
        });
        const piston = evalMinecraftBlockSDF(p, {
          pos: v3(0.28, -0.36, 0.08),
          yaw: -0.25,
          scale: 0.84,
          type: "sticky-piston",
          extend: ext
        });
        const dBlock = evalMinecraftBlockSDF(p, {
          pos: v3(0.28, 0.24 + ext * 0.28, 0.08),
          yaw: -0.25,
          scale: 0.72,
          type: "diamond-block"
        });
        let best = av.d < piston.d ? av : piston;
        if (dBlock.d < best.d) best = dBlock;
        return best;
      }
    };
  }

  if (shotIndex === 2) {
    // Shot 3: Redstone Lamps cascade open in warm amber glow
    return {
      cam: {
        ro: v3(-0.15, 0.38, 2.62),
        ta: v3(0, 0.08, 0),
        fov: 1.92,
        bgTop: [45, 38, 68],
        bgBot: [92, 64, 48],
        floorY: -0.68,
        floorType: "stone",
        warmLight: 0.55
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.38, 0, 0),
          yaw: 0.35,
          armRPitch: -0.75,
          expression: "happy",
          theme: "alex",
          heldItem: "none"
        });
        const lamp1 = evalMinecraftBlockSDF(p, { pos: v3(0.26, -0.32, 0.06), yaw: -0.2, scale: 0.82, type: "redstone-lamp", lit: true });
        const lamp2 = evalMinecraftBlockSDF(p, { pos: v3(0.26, 0.28, 0.06), yaw: -0.2, scale: 0.82, type: "redstone-lamp", lit: phase > 0.3 });
        let best = av.d < lamp1.d ? av : lamp1;
        if (lamp2.d < best.d) best = lamp2;
        return best;
      }
    };
  }

  // Shot 4: Diamond Block pedestal & glowing Lantern completion loop
  return {
    cam: {
      ro: v3(0.18, 0.40, 2.58),
      ta: v3(0, 0.06, 0),
      fov: 1.92,
      bgTop: darkTop,
      bgBot: [56, 72, 98],
      floorY: -0.68,
      floorType: "stone",
      warmLight: 0.35
    },
    sceneFn: (p) => {
      const av = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.36, 0, 0),
        yaw: 0.3,
        armRPitch: -0.95,
        expression: "happy",
        theme: "alex",
        heldItem: "lantern"
      });
      const ped = evalMinecraftBlockSDF(p, { pos: v3(0.32, -0.32, 0.08), yaw: -0.3, scale: 0.86, type: "diamond-block" });
      return av.d < ped.d ? av : ped;
    }
  };
}

// Case 05: Enderman Midnight Grass Block Heist (`Sora`)
export function buildEndermanHeistScene(shotIndex, phase = 0.5) {
  const nightTop = [17, 24, 39];
  const nightBot = [49, 46, 129];

  if (shotIndex === 0) {
    // Shot 1: Steve on lawn while tall Enderman with glowing purple eyes appears behind him
    return {
      cam: {
        ro: v3(0, 0.34, 2.82),
        ta: v3(0, 0.12, 0),
        fov: 1.92,
        bgTop: nightTop,
        bgBot: nightBot,
        floorY: -0.68,
        floorType: "grass"
      },
      sceneFn: (p) => {
        const st = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.36, 0, 0.06),
          yaw: 0.22,
          armRPitch: -0.35,
          expression: "smile",
          theme: "steve",
          heldItem: "none"
        });
        const en = evalEndermanSDF(p, {
          pos: v3(0.36, 0.0, -0.06),
          yaw: -0.28,
          carriesGrass: false
        });
        return st.d < en.d ? st : en;
      }
    };
  }

  if (shotIndex === 1) {
    // Shot 2: Enderman plucks a 16x16x16 Grass Block up in its thin stick arms
    return {
      cam: {
        ro: v3(0.08, 0.36, 2.82),
        ta: v3(0, 0.10, 0),
        fov: 1.92,
        bgTop: nightTop,
        bgBot: nightBot,
        floorY: -0.68,
        floorType: "grass"
      },
      sceneFn: (p) => {
        const st = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.40, 0, 0.04),
          yaw: 0.42,
          armRPitch: -0.65,
          expression: "shocked",
          theme: "steve",
          heldItem: "none"
        });
        const en = evalEndermanSDF(p, {
          pos: v3(0.34, 0.0, 0.04),
          yaw: -0.35,
          carriesGrass: true
        });
        return st.d < en.d ? st : en;
      }
    };
  }

  if (shotIndex === 2) {
    // Shot 3: Eye contact! Enderman vibrates & opens cubic jaw while clutching the Grass Block
    const shake = Math.sin(phase * Math.PI * 8) * 0.03;
    return {
      cam: {
        ro: v3(0.0, 0.32, 2.75),
        ta: v3(0.04, 0.16, 0),
        fov: 1.92,
        bgTop: [46, 16, 101],
        bgBot: [88, 28, 135],
        floorY: -0.68,
        floorType: "grass"
      },
      sceneFn: (p) => {
        const st = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.40, 0, 0.06),
          yaw: 0.38,
          armLPitch: -2.1,
          armRPitch: -2.1,
          expression: "panic",
          theme: "steve",
          heldItem: "none"
        });
        const en = evalEndermanSDF(p, {
          pos: v3(0.32 + shake, 0.0, 0.04),
          yaw: -0.32,
          jawOpen: 0.75,
          carriesGrass: true
        });
        return st.d < en.d ? st : en;
      }
    };
  }

  // Shot 4: Purple portal cubes pop as Enderman teleports onto oak block holding Grass Block
  return {
    cam: {
      ro: v3(0, 0.42, 2.88),
      ta: v3(0, 0.14, 0),
      fov: 1.92,
      bgTop: nightTop,
      bgBot: nightBot,
      floorY: -0.68,
      floorType: "oak"
    },
    sceneFn: (p) => {
      const st = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.38, 0, 0.06),
        yaw: 0.18,
        expression: "deadpan",
        theme: "steve",
        heldItem: "none"
      });
      const en = evalEndermanSDF(p, {
        pos: v3(0.34, 0.0, -0.04),
        yaw: -0.25,
        carriesGrass: true
      });
      // Authentic multi-speck Ender teleport pixel particles around Enderman
      const p1 = sdBox(sub3(p, v3(0.08, 0.34 + phase * 0.12, 0.18)), v3(0.018, 0.018, 0.018));
      const p2 = sdBox(sub3(p, v3(0.52, 0.52 - phase * 0.10, 0.12)), v3(0.015, 0.015, 0.015));
      const p3 = sdBox(sub3(p, v3(0.16, -0.12 + phase * 0.14, 0.24)), v3(0.014, 0.014, 0.014));
      const dPart = Math.min(p1, p2, p3);
      let best = st.d < en.d ? st : en;
      if (dPart < best.d) best = { d: dPart, color: [216, 114, 255], roughness: 0.1, emissive: 0.85 };
      return best;
    }
  };
}

// Case 06: Rainy Night Pink Voxel Axolotl Shelter (`Runway`)
export function buildAxolotlShelterScene(shotIndex, phase = 0.5) {
  const rainTop = [30, 58, 138];
  const rainBot = [96, 165, 250];
  const cozyTop = [67, 20, 7];
  const cozyBot = [251, 146, 60];

  if (shotIndex === 0) {
    // Shot 1: Pink Voxel Axolotl in blue pixel rain
    return {
      cam: {
        ro: v3(0.15, 0.12, 2.15),
        ta: v3(0, -0.35, 0),
        fov: 1.92,
        bgTop: rainTop,
        bgBot: rainBot,
        floorY: -0.68,
        floorType: "stone"
      },
      sceneFn: (p) => {
        const ax = evalAxolotlSDF(p, { pos: v3(0.0, -0.52, 0.08), yaw: 0.38 });
        const dRain1 = sdBox(sub3(p, v3(-0.28, -0.05 - phase * 0.25, 0.12)), v3(0.014, 0.08, 0.014));
        const dRain2 = sdBox(sub3(p, v3(0.28, 0.12 - phase * 0.25, -0.05)), v3(0.014, 0.08, 0.014));
        const dRain = Math.min(dRain1, dRain2);
        if (dRain < ax.d) return { d: dRain, color: [147, 197, 253], roughness: 0.1, emissive: 0.45 };
        return ax;
      }
    };
  }

  if (shotIndex === 1) {
    // Shot 2: Pastel 3D-Hoodie avatar lowers warm glowing Lantern beside the Axolotl
    return {
      cam: {
        ro: v3(0.22, 0.30, 2.55),
        ta: v3(0, 0.0, 0),
        fov: 1.92,
        bgTop: rainTop,
        bgBot: [147, 197, 253],
        floorY: -0.68,
        floorType: "stone",
        warmLight: 0.35
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.32, 0, 0),
          yaw: 0.38,
          waistPitch: 0.22,
          armRPitch: -0.95,
          expression: "smile",
          theme: "hoodie",
          heldItem: "lantern"
        });
        const ax = evalAxolotlSDF(p, { pos: v3(0.32, -0.54, 0.16), yaw: -0.45 });
        return av.d < ax.d ? av : ax;
      }
    };
  }

  if (shotIndex === 2) {
    // Shot 3: Warm oak cabin with glowing Redstone Lamp & happy Axolotl
    return {
      cam: {
        ro: v3(-0.18, 0.34, 2.52),
        ta: v3(0, 0.04, 0),
        fov: 1.92,
        bgTop: cozyTop,
        bgBot: cozyBot,
        floorY: -0.68,
        floorType: "oak",
        warmLight: 0.65
      },
      sceneFn: (p) => {
        const av = evalMinecraftAvatarSDF(p, {
          pos: v3(-0.34, 0, -0.04),
          yaw: 0.35,
          armRPitch: -0.65,
          expression: "happy",
          theme: "hoodie",
          heldItem: "none"
        });
        const ax = evalAxolotlSDF(p, { pos: v3(0.18, -0.54, 0.24), yaw: -0.42 });
        const lamp = evalMinecraftBlockSDF(p, { pos: v3(0.48, -0.32, -0.34), yaw: -0.2, scale: 0.78, type: "redstone-lamp", lit: true });
        let best = av.d < ax.d ? av : ax;
        if (lamp.d < best.d) best = lamp;
        return best;
      }
    };
  }

  // Shot 4: Cozy loop with floating pixel heart sprite above the Pink Axolotl
  return {
    cam: {
      ro: v3(0.28, 0.38, 2.55),
      ta: v3(0, 0.04, 0),
      fov: 1.92,
      bgTop: cozyTop,
      bgBot: cozyBot,
      floorY: -0.68,
      floorType: "oak",
      warmLight: 0.65
    },
    sceneFn: (p) => {
      const av = evalMinecraftAvatarSDF(p, {
        pos: v3(-0.30, 0, 0),
        yaw: 0.32,
        armRPitch: -0.75,
        expression: "happy",
        theme: "hoodie",
        heldItem: "lantern"
      });
      const ax = evalAxolotlSDF(p, { pos: v3(0.30, -0.54, 0.16), yaw: -0.42 });
      const pHeart = rotY(sub3(p, v3(0.30, -0.28 + phase * 0.07, 0.16)), -0.35);
      const heart = evalVoxelSprite16x16(pHeart, HEART_16, 0.011, 0.010, "tool");
      let best = av.d < ax.d ? av : ax;
      if (heart.d < best.d) best = { ...heart, emissive: 0.35 };
      return best;
    }
  };
}

export function buildRenderTasks() {
  const studioCam = {
    ro: v3(0, 0.22, 2.96),
    ta: v3(0, 0.05, 0),
    fov: 2.38,
    bgTop: [186, 230, 253],
    bgBot: [240, 249, 255],
    floorY: -0.68,
    floorType: "grass"
  };

  const objCam = {
    ro: v3(0, 0.36, 2.22),
    ta: v3(0, -0.12, 0),
    fov: 1.95,
    bgTop: [186, 230, 253],
    bgBot: [241, 245, 249],
    floorY: -0.68,
    floorType: "stone"
  };

  const tasks = [];

  // 1. 3-View Turnaround
  for (const [fname, yaw] of [
    ["turn_front.png", 0.0],
    ["turn_3q.png", 0.68],
    ["turn_side.png", 1.52]
  ]) {
    tasks.push({
      name: fname,
      w: 420,
      h: 520,
      run: () =>
        render3DViewport(
          420,
          520,
          (p) =>
            evalMinecraftAvatarSDF(p, {
              yaw,
              armRPitch: -0.68,
              theme: "steve",
              expression: "smile",
              heldItem: "pickaxe"
            }),
          studioCam
        )
    });
  }

  // 2. 4-Panel Voxel Blocks, Extruded Tools & Mobs Showcase
  tasks.push({
    name: "obj_1_ore_grass.png",
    w: 320,
    h: 420,
    run: () =>
      render3DViewport(
        320,
        420,
        (p) => {
          const b1 = evalMinecraftBlockSDF(p, { pos: v3(-0.36, -0.32, -0.04), yaw: 0.52, scale: 0.82, type: "grass-block" });
          const b2 = evalMinecraftBlockSDF(p, { pos: v3(0.36, -0.32, 0.08), yaw: -0.45, scale: 0.84, type: "diamond-ore" });
          return b1.d < b2.d ? b1 : b2;
        },
        objCam
      )
  });

  tasks.push({
    name: "obj_2_tnt_chest.png",
    w: 320,
    h: 420,
    run: () =>
      render3DViewport(
        320,
        420,
        (p) => {
          const b1 = evalMinecraftBlockSDF(p, { pos: v3(-0.37, -0.32, 0.04), yaw: 0.45, scale: 0.82, type: "tnt-block" });
          const b2 = evalMinecraftBlockSDF(p, {
            pos: v3(0.37, -0.36, 0.06),
            yaw: -0.42,
            scale: 0.88,
            type: "chest-hinged",
            lidAngle: 0.52
          });
          return b1.d < b2.d ? b1 : b2;
        },
        objCam
      )
  });

  tasks.push({
    name: "obj_3_extruded_tools.png",
    w: 320,
    h: 420,
    run: () =>
      render3DViewport(
        320,
        420,
        (p) => {
          const pPick = rotY(rotZ(sub3(p, v3(-0.28, -0.02, 0.08)), 0.15), 0.32);
          const pick = evalVoxelSprite16x16(pPick, PICKAXE_SPRITE_16, 0.036, 0.025);
          const pSword = rotY(rotZ(sub3(p, v3(0.30, -0.02, 0.08)), -0.15), -0.32);
          const sword = evalVoxelSprite16x16(pSword, SWORD_SPRITE_16, 0.036, 0.025);
          return pick.d < sword.d ? { ...pick, emissive: 0.15 } : { ...sword, emissive: 0.15 };
        },
        objCam
      )
  });

  tasks.push({
    name: "obj_4_creeper_axolotl.png",
    w: 320,
    h: 420,
    run: () =>
      render3DViewport(
        320,
        420,
        (p) => {
          const cr = evalCreeperSDF(p, { pos: v3(-0.24, -0.25, 0), yaw: 0.38 });
          const ax = evalAxolotlSDF(p, { pos: v3(0.34, -0.54, 0.22), yaw: -0.45 });
          return cr.d < ax.d ? cr : ax;
        },
        { ...objCam, ro: v3(0, 0.28, 2.28), ta: v3(0, 0.02, 0), floorType: "grass" }
      )
  });

  // 3. 4-Way Anti-Drift Comparison
  for (const [fname, dMode, expr] of [
    ["drift_1_fingers.png", "human-fingers", "shocked"],
    ["drift_2_blurry.png", "blurry-noodle", "deadpan"],
    ["drift_3_roblox_lego.png", "roblox-lego", "deadpan"],
    ["drift_4_locked.png", "none", "smile"]
  ]) {
    tasks.push({
      name: fname,
      w: 320,
      h: 420,
      run: () =>
        render3DViewport(
          320,
          420,
          (p) =>
            evalMinecraftAvatarSDF(p, {
              yaw: 0.36,
              armLPitch: -0.45,
              armRPitch: -0.68,
              driftMode: dMode,
              expression: expr,
              theme: "steve",
              heldItem: "pickaxe"
            }),
          { ...studioCam, ro: v3(0, 0.24, 2.88), ta: v3(0, 0.06, 0) }
        )
    });
  }

  // 4. Classic Minecraft Asset Library Thumbnails (6 Characters/Mobs + 8 Voxel Blocks/Items)
  const libCharCam = { ...studioCam, ro: v3(0, 0.24, 2.92), ta: v3(0, 0.06, 0) };
  const charPresets = [
    ["lib_char_steve.png", (p) => evalMinecraftAvatarSDF(p, { yaw: 0.42, armLPitch: 0.18, armRPitch: -0.62, legLPitch: -0.18, legRPitch: 0.18, theme: "steve", heldItem: "pickaxe" })],
    ["lib_char_alex.png", (p) => evalMinecraftAvatarSDF(p, { yaw: -0.40, armLPitch: -0.24, armRPitch: 0.24, legLPitch: 0.20, legRPitch: -0.20, theme: "alex", heldItem: "none" })],
    ["lib_char_knight.png", (p) => evalMinecraftAvatarSDF(p, { yaw: 0.40, armLPitch: 0.15, armRPitch: -0.62, theme: "knight", heldItem: "sword" })],
    ["lib_char_hoodie.png", (p) => evalMinecraftAvatarSDF(p, { yaw: -0.38, armLPitch: -0.22, armRPitch: 0.18, theme: "hoodie", expression: "smile", heldItem: "none" })],
    ["lib_mob_creeper.png", (p) => evalCreeperSDF(p, { pos: v3(0, -0.25, 0), yaw: 0.40 })],
    ["lib_mob_enderman.png", (p) => evalEndermanSDF(p, { pos: v3(0, -0.02, 0), yaw: -0.36, carriesGrass: true })]
  ];
  for (const [fname, fn] of charPresets) {
    tasks.push({ name: fname, w: 240, h: 300, run: () => render3DViewport(240, 300, fn, libCharCam) });
  }

  const singleObjCam = { ...objCam, ro: v3(0, 0.28, 1.82), ta: v3(0, -0.24, 0) };
  const objPresets = [
    ["lib_obj_grass.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.32, 0), yaw: 0.58, scale: 0.95, type: "grass-block" })],
    ["lib_obj_diamond_ore.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.32, 0), yaw: -0.52, scale: 0.95, type: "diamond-ore" })],
    ["lib_obj_tnt.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.32, 0), yaw: 0.52, scale: 0.95, type: "tnt-block" })],
    ["lib_obj_crafting_table.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.32, 0), yaw: -0.52, scale: 0.95, type: "crafting-table" })],
    ["lib_obj_chest.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.36, 0), yaw: -0.45, scale: 1.0, type: "chest-hinged", lidAngle: 0.52 })],
    ["lib_obj_piston.png", (p) => evalMinecraftBlockSDF(p, { pos: v3(0, -0.34, 0), yaw: 0.52, scale: 0.92, type: "sticky-piston", extend: 0.45 })],
    ["lib_obj_pickaxe.png", (p) => { const sp = evalVoxelSprite16x16(rotY(rotZ(sub3(p, v3(0, -0.18, 0.05)), 0.12), 0.28), PICKAXE_SPRITE_16, 0.042, 0.028); return { ...sp, emissive: 0.15 }; }],
    ["lib_obj_sword.png", (p) => { const sp = evalVoxelSprite16x16(rotY(rotZ(sub3(p, v3(0, -0.18, 0.05)), -0.12), -0.28), SWORD_SPRITE_16, 0.042, 0.028); return { ...sp, emissive: 0.15 }; }]
  ];
  for (const [fname, fn] of objPresets) {
    tasks.push({ name: fname, w: 220, h: 220, run: () => render3DViewport(220, 220, fn, singleObjCam) });
  }

  // 5. Keyframes & 24-frame animation loops for all 6 cases
  const suites = [
    ["creeper", buildDiamondCreeperScene],
    ["cozy", buildCozyLanternScene],
    ["tnt", buildProVsNoobTntScene],
    ["redstone", buildRedstoneChainScene],
    ["enderman", buildEndermanHeistScene],
    ["axolotl", buildAxolotlShelterScene]
  ];

  for (const [prefix, builder] of suites) {
    for (let s = 0; s < 4; s++) {
      tasks.push({
        name: `${prefix}_shot_${s}.png`,
        w: 360,
        h: 640,
        run: () => {
          const { cam, sceneFn } = builder(s, 0.55);
          return render3DViewport(360, 640, sceneFn, cam);
        }
      });
    }
    let frameIdx = 0;
    for (let s = 0; s < 4; s++) {
      for (let f = 0; f < 6; f++) {
        const phase = (f + 0.5) / 6;
        const idx = frameIdx++;
        tasks.push({
          name: `${prefix}_anim_${String(idx).padStart(2, "0")}.png`,
          w: 270,
          h: 480,
          run: () => {
            const { cam, sceneFn } = builder(s, phase);
            return render3DViewport(270, 480, sceneFn, cam);
          }
        });
      }
    }
  }

  // 6. Three 16-Frame Pure Voxel Block & Item Seamless Loops (280x220 each)
  for (let f = 0; f < 16; f++) {
    const phase = f / 16;
    const fStr = String(f).padStart(2, "0");

    // Loop A: Hinged Chest opening + popping spinning extruded 16x16x1 Diamond Pickaxe & Sword
    tasks.push({
      name: `objloop_chest_${fStr}.png`,
      w: 280,
      h: 220,
      run: () => {
        const openT = Math.sin(phase * Math.PI);
        const riseY = mix(-0.22, 0.32, smoothstep(0.08, 0.82, openT));
        const spin = phase * Math.PI * 2;
        return render3DViewport(
          280,
          220,
          (p) => {
            const chest = evalMinecraftBlockSDF(p, {
              pos: v3(0, -0.40, -0.04),
              yaw: -0.38,
              scale: 0.92,
              type: "chest-hinged",
              lidAngle: openT * 0.72
            });
            const pPick = rotY(rotZ(sub3(p, v3(-0.22 * openT, riseY, 0.18)), 0.18), spin);
            const pick = evalVoxelSprite16x16(pPick, PICKAXE_SPRITE_16, 0.025, 0.018);
            const pSword = rotY(rotZ(sub3(p, v3(0.22 * openT, riseY + 0.03, 0.18)), -0.18), -spin);
            const sword = evalVoxelSprite16x16(pSword, SWORD_SPRITE_16, 0.025, 0.018);
            let best = chest;
            if (openT > 0.14 && pick.d < best.d) best = { ...pick, emissive: 0.22 };
            if (openT > 0.14 && sword.d < best.d) best = { ...sword, emissive: 0.22 };
            return best;
          },
          {
            ro: v3(0.10, 0.34, 2.22),
            ta: v3(0, -0.02, 0),
            fov: 2.05,
            bgTop: [125, 211, 252],
            bgBot: [240, 249, 255],
            floorY: -0.68,
            floorType: "oak",
            warmLight: 0.25 * openT
          }
        );
      }
    });

    // Loop B: Sticky Piston pushing glowing 16x16x16 Diamond Ore to trigger Redstone Lamp
    tasks.push({
      name: `objloop_piston_${fStr}.png`,
      w: 280,
      h: 220,
      run: () => {
        const wave = Math.sin(phase * Math.PI);
        const ext = smoothstep(0.1, 0.85, wave) * 0.65;
        const lit = ext > 0.35;
        return render3DViewport(
          280,
          220,
          (p) => {
            const piston = evalMinecraftBlockSDF(p, {
              pos: v3(-0.34, -0.36, 0.04),
              yaw: 0.38,
              scale: 0.78,
              type: "sticky-piston",
              extend: ext
            });
            const ore = evalMinecraftBlockSDF(p, {
              pos: v3(-0.34, 0.18 + ext * 0.28, 0.04),
              yaw: 0.38,
              scale: 0.68,
              type: "diamond-ore"
            });
            const lamp = evalMinecraftBlockSDF(p, {
              pos: v3(0.36, -0.32, 0.04),
              yaw: -0.35,
              scale: 0.84,
              type: "redstone-lamp",
              lit
            });
            const dWire = sdBox(sub3(p, v3(0, -0.66, 0.24)), v3(0.38, 0.018, 0.045));
            let best = piston.d < ore.d ? piston : ore;
            if (lamp.d < best.d) best = lamp;
            if (dWire < best.d) {
              best = {
                d: dWire,
                color: lit ? [248, 58, 58] : [128, 28, 28],
                roughness: 0.2,
                emissive: lit ? 0.85 : 0.15
              };
            }
            return best;
          },
          {
            ro: v3(0, 0.38, 2.18),
            ta: v3(0, -0.06, 0),
            fov: 2.05,
            bgTop: [22, 30, 48],
            bgBot: lit ? [78, 56, 44] : [38, 48, 68],
            floorY: -0.68,
            floorType: "stone",
            warmLight: lit ? 0.45 : 0.0
          }
        );
      }
    });

    // Loop C: Primed 16x16x16 TNT Block flashing white, swelling, and bursting into cubic voxel smoke
    tasks.push({
      name: `objloop_tnt_${fStr}.png`,
      w: 280,
      h: 220,
      run: () => {
        const exploded = phase >= 0.68;
        const fuseP = clamp(phase / 0.68, 0, 1);
        const isFlash = !exploded && (f % 3 === 1 || f === 9 || f === 10);
        const swell = 0.92 + fuseP * 0.22;
        const burst = clamp((phase - 0.68) / 0.32, 0, 1);
        return render3DViewport(
          280,
          220,
          (p) => {
            if (!exploded) {
              return evalMinecraftBlockSDF(p, {
                pos: v3(0, -0.30, 0.04),
                yaw: 0.48 + fuseP * 0.12,
                scale: swell,
                type: "tnt-block",
                flashWhite: isFlash
              });
            }
            const rSpread = mix(0.14, 0.42, burst);
            const sSize = mix(0.14, 0.075, burst);
            const puffs = [
              evalVoxelSmokePuff(p, v3(-rSpread, -0.18 + burst * 0.22, 0.08), sSize),
              evalVoxelSmokePuff(p, v3(rSpread, -0.14 + burst * 0.26, -0.06), sSize * 0.9),
              evalVoxelSmokePuff(p, v3(0.04, 0.02 + burst * 0.30, 0.12), sSize * 1.05),
              evalVoxelSmokePuff(p, v3(-0.12, -0.38, -rSpread * 0.8), sSize * 0.85),
              evalVoxelSmokePuff(p, v3(0.18, -0.36, rSpread * 0.8), sSize * 0.85)
            ];
            let bestPuff = puffs[0];
            for (const pf of puffs) if (pf.d < bestPuff.d) bestPuff = pf;
            return bestPuff;
          },
          {
            ro: v3(0, 0.34, 2.08),
            ta: v3(0, -0.16, 0),
            fov: 2.05,
            bgTop: exploded && burst < 0.3 ? [127, 29, 29] : [30, 41, 59],
            bgBot: [51, 65, 85],
            floorY: -0.68,
            floorType: "stone"
          }
        );
      }
    });
  }

  return tasks;
}

export async function renderRawPanelSetParallel(tmpDir, force = false, filterPrefix = "") {
  fs.mkdirSync(tmpDir, { recursive: true });
  const allTasks = buildRenderTasks();
  const pendingIndices = [];
  for (let i = 0; i < allTasks.length; i++) {
    if (filterPrefix && !allTasks[i].name.startsWith(filterPrefix)) continue;
    const outPath = path.join(tmpDir, allTasks[i].name);
    if (force || !fs.existsSync(outPath) || fs.statSync(outPath).size <= 1000) {
      pendingIndices.push(i);
    }
  }
  if (pendingIndices.length === 0) return;

  const workerCount = Math.min(os.cpus().length || 4, 8, pendingIndices.length);
  const chunks = Array.from({ length: workerCount }, () => []);
  pendingIndices.forEach((taskIdx, i) => {
    chunks[i % workerCount].push(taskIdx);
  });

  const thisFile = fileURLToPath(import.meta.url);
  await Promise.all(
    chunks.map(
      (indices) =>
        new Promise((resolve, reject) => {
          const w = new Worker(thisFile, {
            workerData: { tmpDir, indices }
          });
          w.on("exit", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Render worker exited with code ${code}`));
          });
          w.on("error", reject);
        })
    )
  );
}

export function buildBoardsManifest(rawDir) {
  const showcaseDir = path.join(ROOT, "assets", "showcase");
  const libCharDir = path.join(ROOT, "assets", "library", "characters");
  const libObjDir = path.join(ROOT, "assets", "library", "objects");
  const creeperDir = path.join(ROOT, "examples", "diamond-creeper-ambush", "assets");
  const cozyDir = path.join(ROOT, "examples", "cozy-lantern-build", "assets");
  const tntDir = path.join(ROOT, "examples", "pro-builder-vs-noob-tnt", "assets");
  const redstoneDir = path.join(ROOT, "examples", "redstone-chain-asmr", "assets");
  const endermanDir = path.join(ROOT, "examples", "enderman-block-heist", "assets");
  const axolotlDir = path.join(ROOT, "examples", "axolotl-rainy-shelter", "assets");

  for (const d of [showcaseDir, libCharDir, libObjDir, creeperDir, cozyDir, tntDir, redstoneDir, endermanDir, axolotlDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  return {
    rootDir: ROOT,
    rawDir,
    turnaround: {
      outZh: path.join(showcaseDir, "steve_alex_turnaround_sheet.zh.png"),
      outEn: path.join(showcaseDir, "steve_alex_turnaround_sheet.en.png"),
      outDefault: [
        path.join(showcaseDir, "steve_alex_turnaround_sheet.png"),
        path.join(creeperDir, "steve_alex_turnaround_sheet.png")
      ],
      views: [
        { file: "turn_front.png", labelZh: "正面 0°", labelEn: "Front 0°" },
        { file: "turn_3q.png", labelZh: "斜侧 45°", labelEn: "3/4 View 45°" },
        { file: "turn_side.png", labelZh: "侧面 90°", labelEn: "Profile 90°" }
      ]
    },
    objects: {
      outZh: path.join(showcaseDir, "voxel_blocks_and_mobs_sheet.zh.png"),
      outEn: path.join(showcaseDir, "voxel_blocks_and_mobs_sheet.en.png"),
      outDefault: path.join(showcaseDir, "voxel_blocks_and_mobs_sheet.png"),
      panels: [
        { file: "obj_1_ore_grass.png", labelZh: "草方块 & 钻石矿", labelEn: "Grass & Diamond Ore", r: 16, g: 185, b: 129 },
        { file: "obj_2_tnt_chest.png", labelZh: "TNT & 储物箱", labelEn: "TNT & Hinged Chest", r: 245, g: 158, b: 11 },
        { file: "obj_3_extruded_tools.png", labelZh: "挤出像素镐 & 剑", labelEn: "16x16x1 Pickaxe & Sword", r: 14, g: 165, b: 233 },
        { file: "obj_4_creeper_axolotl.png", labelZh: "苦力怕 & 美西螈", labelEn: "Creeper & Pink Axolotl", r: 168, g: 85, b: 247 }
      ]
    },
    drift: {
      outZh: path.join(showcaseDir, "drift_rescue_comparison.zh.png"),
      outEn: path.join(showcaseDir, "drift_rescue_comparison.en.png"),
      outDefault: path.join(showcaseDir, "drift_rescue_comparison.png"),
      panels: [
        { file: "drift_1_fingers.png", labelZh: "× 真人手指 / 鼻子", labelEn: "× Human Fingers / Nose", r: 225, g: 29, b: 72 },
        { file: "drift_2_blurry.png", labelZh: "× 贴图糊化 / 圆棍", labelEn: "× Blurry / Round Rod", r: 217, g: 119, b: 6 },
        { file: "drift_3_roblox_lego.png", labelZh: "× 圆桶头 / 乐高爪", labelEn: "× Cylinder / Lego Claw", r: 124, g: 58, b: 237 },
        { file: "drift_4_locked.png", labelZh: "✓ 标准 Minecraft 像素", labelEn: "✓ Minecraft Voxel Lock", r: 5, g: 150, b: 105 }
      ]
    },
    library: {
      charSheetZh: path.join(showcaseDir, "classic_characters_lineup.zh.png"),
      charSheetEn: path.join(showcaseDir, "classic_characters_lineup.en.png"),
      charSheetDefault: path.join(showcaseDir, "classic_characters_lineup.png"),
      objSheetZh: path.join(showcaseDir, "classic_objects_atlas.zh.png"),
      objSheetEn: path.join(showcaseDir, "classic_objects_atlas.en.png"),
      objSheetDefault: path.join(showcaseDir, "classic_objects_atlas.png"),
      characters: [
        { raw: "lib_char_steve.png", out: path.join(libCharDir, "char_steve.png"), labelZh: "矿工 Steve", labelEn: "Classic Steve" },
        { raw: "lib_char_alex.png", out: path.join(libCharDir, "char_alex.png"), labelZh: "建筑师 Alex", labelEn: "Slim Alex" },
        { raw: "lib_char_knight.png", out: path.join(libCharDir, "char_knight.png"), labelZh: "钻石甲大佬", labelEn: "Diamond Knight" },
        { raw: "lib_char_hoodie.png", out: path.join(libCharDir, "char_hoodie.png"), labelZh: "3D卫衣小人", labelEn: "Cozy Hoodie" },
        { raw: "lib_mob_creeper.png", out: path.join(libCharDir, "mob_creeper.png"), labelZh: "苦力怕", labelEn: "Creeper" },
        { raw: "lib_mob_enderman.png", out: path.join(libCharDir, "mob_enderman.png"), labelZh: "抱草块末影人", labelEn: "Enderman" }
      ],
      objects: [
        { raw: "lib_obj_grass.png", out: path.join(libObjDir, "block_grass.png"), labelZh: "草方块", labelEn: "Grass Block" },
        { raw: "lib_obj_diamond_ore.png", out: path.join(libObjDir, "block_diamond_ore.png"), labelZh: "钻石矿石", labelEn: "Diamond Ore" },
        { raw: "lib_obj_tnt.png", out: path.join(libObjDir, "block_tnt.png"), labelZh: "TNT炸药", labelEn: "TNT Block" },
        { raw: "lib_obj_crafting_table.png", out: path.join(libObjDir, "block_crafting_table.png"), labelZh: "工作台", labelEn: "Crafting Table" },
        { raw: "lib_obj_chest.png", out: path.join(libObjDir, "prop_chest.png"), labelZh: "银锁储物箱", labelEn: "Hinged Chest" },
        { raw: "lib_obj_piston.png", out: path.join(libObjDir, "prop_piston.png"), labelZh: "粘性活塞", labelEn: "Sticky Piston" },
        { raw: "lib_obj_pickaxe.png", out: path.join(libObjDir, "item_diamond_pickaxe.png"), labelZh: "像素钻石镐", labelEn: "Diamond Pickaxe" },
        { raw: "lib_obj_sword.png", out: path.join(libObjDir, "item_diamond_sword.png"), labelZh: "像素钻石剑", labelEn: "Diamond Sword" }
      ]
    },
    heroReel: {
      gifPath: path.join(showcaseDir, "minecraft_shorts_reel.gif"),
      mp4Path: path.join(showcaseDir, "minecraft_shorts_reel.mp4"),
      sources: [
        path.join(creeperDir, "diamond_creeper_ambush.mp4"),
        path.join(cozyDir, "cozy_lantern_build.mp4"),
        path.join(tntDir, "pro_builder_vs_noob_tnt.mp4"),
        path.join(endermanDir, "enderman_block_heist.mp4")
      ]
    },
    objectLoops: [
      {
        prefix: "objloop_chest",
        gifPath: path.join(showcaseDir, "chest_loot_loop.gif"),
        mp4Path: path.join(showcaseDir, "chest_loot_loop.mp4")
      },
      {
        prefix: "objloop_piston",
        gifPath: path.join(showcaseDir, "piston_ore_loop.gif"),
        mp4Path: path.join(showcaseDir, "piston_ore_loop.mp4")
      },
      {
        prefix: "objloop_tnt",
        gifPath: path.join(showcaseDir, "tnt_blast_loop.gif"),
        mp4Path: path.join(showcaseDir, "tnt_blast_loop.mp4")
      }
    ],
    cases: [
      {
        prefix: "creeper",
        sheetZh: path.join(creeperDir, "storyboard_contact_sheet.zh.png"),
        sheetEn: path.join(creeperDir, "storyboard_contact_sheet.en.png"),
        sheetDefault: path.join(creeperDir, "storyboard_contact_sheet.png"),
        gifPath: path.join(creeperDir, "diamond_creeper_ambush.gif"),
        mp4Path: path.join(creeperDir, "diamond_creeper_ambush.mp4"),
        shots: [
          { labelZh: "01 · 挥镐敲钻石矿", labelEn: "01 · Mine Diamond Ore", chatZh: "出钻石了?!", chatEn: "Diamonds?!", bubbleX: 115, bubbleY: 36, savePath: path.join(creeperDir, "shot_01_mine.png") },
          { labelZh: "02 · 矿碎现苦力怕", labelEn: "02 · Creeper Reveal", chatZh: "嘶——", chatEn: "Tssss...", bubbleX: 212, bubbleY: 56, savePath: path.join(creeperDir, "shot_02_reveal.png") },
          { labelZh: "03 · 白光闪烁膨胀", labelEn: "03 · White Fuse Swell", chatZh: "快跑!!", chatEn: "RUN!!", bubbleX: 102, bubbleY: 36, savePath: path.join(creeperDir, "shot_03_swell.png") },
          { labelZh: "04 · 方块烟雾击飞", labelEn: "04 · Voxel Blast Loop", chatZh: "重生点见...", chatEn: "Respawn...", bubbleX: 142, bubbleY: 72, savePath: path.join(creeperDir, "shot_04_blast.png") }
        ]
      },
      {
        prefix: "cozy",
        sheetZh: path.join(cozyDir, "cozy_storyboard_sheet.zh.png"),
        sheetEn: path.join(cozyDir, "cozy_storyboard_sheet.en.png"),
        sheetDefault: path.join(cozyDir, "cozy_storyboard_sheet.png"),
        gifPath: path.join(cozyDir, "cozy_lantern_build.gif"),
        mp4Path: path.join(cozyDir, "cozy_lantern_build.mp4"),
        shots: [
          { labelZh: "01 · 放置工作台", labelEn: "01 · Snap Crafting Table", chatZh: "搭个小木屋!", chatEn: "Build time!", bubbleX: 116, bubbleY: 38 },
          { labelZh: "02 · 开启银锁木箱", labelEn: "02 · Open Hinged Chest", chatZh: "强迫症舒适", chatEn: "Crisp snap!", bubbleX: 118, bubbleY: 38 },
          { labelZh: "03 · 点亮BSL灯笼", labelEn: "03 · BSL Lantern Glow", chatZh: "开启光影!", chatEn: "Shader ON!", bubbleX: 132, bubbleY: 36 },
          { labelZh: "04 · 美西螈治愈循环", labelEn: "04 · Pink Axolotl Loop", chatZh: "今日份治愈", chatEn: "Cozy home", bubbleX: 122, bubbleY: 38 }
        ]
      },
      {
        prefix: "tnt",
        sheetZh: path.join(tntDir, "tnt_storyboard_sheet.zh.png"),
        sheetEn: path.join(tntDir, "tnt_storyboard_sheet.en.png"),
        sheetDefault: path.join(tntDir, "tnt_storyboard_sheet.png"),
        gifPath: path.join(tntDir, "pro_builder_vs_noob_tnt.gif"),
        mp4Path: path.join(tntDir, "pro_builder_vs_noob_tnt.mp4"),
        shots: [
          { labelZh: "01 · 大佬 vs 抱TNT萌新", labelEn: "01 · Pro vs. Noob TNT", chatZh: "别乱动!", chatEn: "Don't touch!", bubbleX: 102, bubbleY: 38 },
          { labelZh: "02 · 萌新拍下TNT", labelEn: "02 · Noob Places TNT", chatZh: "手滑了...", chatEn: "oops.", bubbleX: 215, bubbleY: 38 },
          { labelZh: "03 · TNT白光闪烁", labelEn: "03 · Primed TNT Flash", chatZh: "等一下?!", chatEn: "WAIT!", bubbleX: 160, bubbleY: 36 },
          { labelZh: "04 · 同步死鱼眼", labelEn: "04 · Deadpan Stare", chatZh: "已踢出服", chatEn: "Banned.", bubbleX: 160, bubbleY: 38 }
        ]
      },
      {
        prefix: "redstone",
        sheetZh: path.join(redstoneDir, "redstone_storyboard_sheet.zh.png"),
        sheetEn: path.join(redstoneDir, "redstone_storyboard_sheet.en.png"),
        sheetDefault: path.join(redstoneDir, "redstone_storyboard_sheet.png"),
        gifPath: path.join(redstoneDir, "redstone_chain_asmr.gif"),
        mp4Path: path.join(redstoneDir, "redstone_chain_asmr.mp4"),
        shots: [
          { labelZh: "01 · 点亮红石线路", labelEn: "01 · Ignite Redstone", chatZh: "通电!", chatEn: "Power ON!", bubbleX: 118, bubbleY: 38 },
          { labelZh: "02 · 活塞顶起钻石块", labelEn: "02 · Sticky Piston Push", chatZh: "丝滑卡扣", chatEn: "Snap!", bubbleX: 118, bubbleY: 38 },
          { labelZh: "03 · 红石灯逐格亮起", labelEn: "03 · Lamp Cascade", chatZh: "多米诺亮灯", chatEn: "Cascade!", bubbleX: 122, bubbleY: 38 },
          { labelZh: "04 · 钻石展台收尾", labelEn: "04 · Pedestal Loop", chatZh: "极度舒适", chatEn: "Clean loop", bubbleX: 122, bubbleY: 38 }
        ]
      },
      {
        prefix: "enderman",
        sheetZh: path.join(endermanDir, "enderman_storyboard_sheet.zh.png"),
        sheetEn: path.join(endermanDir, "enderman_storyboard_sheet.en.png"),
        sheetDefault: path.join(endermanDir, "enderman_storyboard_sheet.png"),
        gifPath: path.join(endermanDir, "enderman_block_heist.gif"),
        mp4Path: path.join(endermanDir, "enderman_block_heist.mp4"),
        shots: [
          { labelZh: "01 · 身后现末影人", labelEn: "01 · Enderman Behind", chatZh: "总觉得凉飕飕", chatEn: "Who's there?", bubbleX: 108, bubbleY: 38 },
          { labelZh: "02 · 顺走一块草方块", labelEn: "02 · Grass Block Heist", chatZh: "我的草坪?!", chatEn: "My lawn?!", bubbleX: 108, bubbleY: 38 },
          { labelZh: "03 · 对视张嘴震动", labelEn: "03 · Eye Contact Stare", chatZh: "别看眼睛!", chatEn: "Don't look!", bubbleX: 108, bubbleY: 38 },
          { labelZh: "04 · 瞬移抱块循环", labelEn: "04 · Teleport Loop", chatZh: "礼貌怪盗", chatEn: "Polite thief", bubbleX: 108, bubbleY: 38 }
        ]
      },
      {
        prefix: "axolotl",
        sheetZh: path.join(axolotlDir, "axolotl_storyboard_sheet.zh.png"),
        sheetEn: path.join(axolotlDir, "axolotl_storyboard_sheet.en.png"),
        sheetDefault: path.join(axolotlDir, "axolotl_storyboard_sheet.png"),
        gifPath: path.join(axolotlDir, "axolotl_rainy_shelter.gif"),
        mp4Path: path.join(axolotlDir, "axolotl_rainy_shelter.mp4"),
        shots: [
          { labelZh: "01 · 雨夜粉红美西螈", labelEn: "01 · Rainy Pink Axolotl", chatZh: "淋雨的小家伙", chatEn: "*shiver*", bubbleX: 160, bubbleY: 88 },
          { labelZh: "02 · 递出温暖灯笼", labelEn: "02 · Warm Lantern Offer", chatZh: "跟我回家吧", chatEn: "Come home", bubbleX: 118, bubbleY: 38 },
          { labelZh: "03 · 橡木屋红石暖灯", labelEn: "03 · Cozy Oak Shelter", chatZh: "暖和多了!", chatEn: "So warm!", bubbleX: 118, bubbleY: 38 },
          { labelZh: "04 · 爱心粒子循环", labelEn: "04 · Heart Particle Loop", chatZh: "晚安小方块", chatEn: "Cozy night", bubbleX: 122, bubbleY: 38 }
        ]
      }
    ]
  };
}

// ---------- Episode performance: time-based motion, acting layer, bounce ----------

/**
 * Episode world units. Episode sets share the camera rig of the other renderers of this skill
 * family: feet on y = -0.86, a figure about 1.76 tall, the camera on the +z side. The voxel
 * models above are built at 0.045 units a pixel (a player 1.44 tall, feet -0.68), so episode
 * scenes evaluate them through MC_SCALE: one block is MC_BLOCK = 0.88 world units and a player is
 * exactly two blocks, as in the game.
 */
export const MC_SCALE = 1.76 / 1.44;
export const MC_DY = -0.86 + 0.68 * MC_SCALE;
export const MC_BLOCK = 0.72 * MC_SCALE;
/** World point -> model space of the voxel evaluators (distances come back divided by MC_SCALE). */
const toModel = (p) => v3(p.x / MC_SCALE, (p.y - MC_DY) / MC_SCALE, p.z / MC_SCALE);

/**
 * Joint convention of the episode engine. The motion code below, the acting layer (acting.mjs)
 * and the bounce track (spring_motion.mjs) share one convention with the other renderers of
 * this skill family: a positive arm or leg pitch swings the limb FORWARD (arms up in front, a
 * seated leg out in front). evalMinecraftAvatarSDF swings its arms the other way (its legs
 * already match), so toMcPose() flips the two arm pitches on the way into the SDF. Waist, head
 * and body pitch keep their signs (positive = forward / down).
 */
export const MC_HEAD_Y = 0.58 * MC_SCALE + MC_DY;
const MC_HEAD_HALF = 0.18 * MC_SCALE;
/**
 * cinema_rig.mjs frames a figure whose head centre sits at 0.69; the rig aims at each player's
 * mark shifted by this, so every shot size puts the 8x8 face on the same lines.
 */
export const MC_FRAME_DY = MC_HEAD_Y - 0.69;

export function toMcPose(mot = {}) {
  return {
    ...mot,
    armLPitch: -(Number(mot.armLPitch) || 0),
    armRPitch: -(Number(mot.armRPitch) || 0)
  };
}

// A voxel player's gait (steps a second, both feet).
const CYCLE_HZ = { walk: 0.95, run: 1.5, sprint: 1.8, push_cart: 0.9, zombie_walk: 0.55, waddle: 1.3, sneak: 0.7 };

/**
 * Resolve one actor's pose at a moment of the shot (episode convention, see toMcPose).
 * phase: 0..1 through the shot (eased one-shot actions); tSec: seconds since the shot started
 * (cycles, breathing, blinks and the acting layer run on it). Without tSec the pose is the
 * phase-only still used by legacy callers.
 */
function resolveActorMotion(actor = {}, phase = 0.5, tSec = null, shotCtx = null) {
  const timeBased = tSec !== null && tSec !== undefined && Number.isFinite(Number(tSec));
  const t = timeBased ? Number(tSec) * clamp(Number(actor.slowmo ?? 1) || 1, 0.1, 2) : 0;
  const seed = hash01(actor.castId || actor.id || "actor");
  const moveWin = Array.isArray(actor.moveWindow) ? actor.moveWindow : [0, 1];
  const moveU = clamp((phase - Number(moveWin[0] || 0)) / Math.max(0.05, Number(moveWin[1] ?? 1) - Number(moveWin[0] || 0)), 0, 1);
  const pStart = vecFromArr(actor.fromPos || actor.pos, v3(0, 0, 0));
  const pEnd = vecFromArr(actor.toPos || actor.pos, pStart);
  const travel = len3(sub3(pEnd, pStart));
  const moveS = smoothstep(0, 1, moveU);
  let pos = lerpVec(pStart, pEnd, moveS);
  if (Array.isArray(actor.viaPos)) {
    // A curved walk that passes through viaPos halfway: around someone, not through them.
    const via = vecFromArr(actor.viaPos, pos);
    const ctrl = sub3(mul3(via, 2), mul3(add3(pStart, pEnd), 0.5));
    pos = add3(add3(mul3(pStart, (1 - moveS) * (1 - moveS)), mul3(ctrl, 2 * moveS * (1 - moveS))), mul3(pEnd, moveS * moveS));
  }
  const yaw = mix(Number(actor.fromYaw ?? actor.yaw ?? 0), Number(actor.toYaw ?? actor.yaw ?? 0), smoothstep(0, 1, phase));
  let roll = mix(Number(actor.fromRoll ?? actor.roll ?? 0), Number(actor.toRoll ?? actor.roll ?? 0), smoothstep(0, 1, phase));
  let waistPitch = Number(actor.waistPitch) || 0;
  let headYaw = Number(actor.headYaw) || 0;
  let headPitch = Number(actor.headPitch) || 0;
  let bodyPitch = Number(actor.bodyPitch) || 0;
  // Voxel arms hang straight down.
  let armLPitch = 0.03;
  let armRPitch = 0.05;
  let legLPitch = 0;
  let legRPitch = 0;

  let pose = actor.pose || "idle";
  // An idle actor that is told to travel walks there instead of gliding.
  const moving = travel > 0.15 && moveU > 0 && moveU < 1;
  if (pose === "idle" && moving) pose = travel / Math.max(0.3, Number(moveWin[1] ?? 1) - Number(moveWin[0] || 0)) > 1.6 ? "run" : "walk";
  const cycHz = CYCLE_HZ[pose] || 1.0;
  const cyc = timeBased ? Math.sin(2 * Math.PI * cycHz * t + seed * 6.28) : Math.sin(phase * Math.PI * 4);
  if (pose === "walk" || pose === "run" || pose === "sprint" || pose === "waddle" || pose === "sneak") {
    const amp = pose === "walk" ? 0.5 : pose === "waddle" ? 0.3 : pose === "sneak" ? 0.32 : 0.8;
    armLPitch = cyc * amp;
    armRPitch = -cyc * amp;
    legLPitch = -cyc * amp;
    legRPitch = cyc * amp;
    if (pose === "waddle") roll += cyc * 0.08;
    if (pose === "sneak") {
      // Sneaking: the body leans in and drops, the head stays level.
      waistPitch += 0.42;
      headPitch -= 0.3;
      pos.y -= 0.1;
    }
    // Voxel walk: the body bobs a little on every step.
    if (timeBased) pos.y += Math.abs(cyc) * (pose === "walk" || pose === "waddle" || pose === "sneak" ? 0.03 : 0.06);
  } else if (pose === "jump" || pose === "hop") {
    pos.y += Math.sin(phase * Math.PI) * 0.38;
    armLPitch = 0.85;
    armRPitch = -0.65;
    legLPitch = -0.45;
    legRPitch = 0.45;
  } else if (pose === "cheer") {
    armLPitch = 2.38;
    armRPitch = 2.38;
    pos.y += Math.abs(timeBased ? Math.sin(2 * Math.PI * 1.1 * t) : Math.sin(phase * Math.PI * 2)) * 0.12;
  } else if (pose === "wave" || pose === "swat") {
    armRPitch = 1.95 + (timeBased ? Math.sin(2 * Math.PI * 1.7 * t) : Math.sin(phase * Math.PI * 6)) * 0.38;
  } else if (pose === "reach") {
    const u = smoothstep(0, 1, phase);
    waistPitch += 0.22 * u;
    armRPitch = mix(0.65, 1.35, u);
    armLPitch = 0.45;
  } else if (pose === "slump") {
    const u = smoothstep(0.05, 0.7, phase);
    waistPitch += mix(0.15, 0.92, u);
    armLPitch = 0.45;
    armRPitch = 0.45;
  } else if (pose === "present") {
    armLPitch = 0.25;
    armRPitch = 1.12;
  } else if (pose === "build" || pose === "place" || pose === "snap") {
    // Placing blocks: the right arm swings out and down onto the grid, again and again.
    const swing = timeBased ? Math.max(0, Math.sin(2 * Math.PI * 2.0 * t + seed * 4)) : Math.abs(Math.sin(phase * Math.PI * 4));
    waistPitch += 0.1;
    armLPitch = 0.2;
    armRPitch = 0.55 + swing * 0.75;
    headPitch += 0.18;
  } else if (pose === "mine" || pose === "dig") {
    // Mining: quick chops with the right arm, the body steady and the eyes on the block.
    const chop = timeBased ? 0.5 + 0.5 * Math.sin(2 * Math.PI * 2.6 * t + seed * 4) : 0.5 + 0.5 * Math.sin(phase * Math.PI * 8);
    armRPitch = mix(0.55, 1.75, chop * chop);
    armLPitch = 0.15;
    waistPitch += 0.06;
    headPitch += 0.1;
  } else if (pose === "eat") {
    armRPitch = 1.45 + (timeBased ? Math.sin(2 * Math.PI * 3.2 * t) : Math.sin(phase * Math.PI * 9)) * 0.12;
    headPitch -= 0.06;
  } else if (pose === "slam") {
    const u = smoothstep(0.1, 0.7, phase);
    armRPitch = mix(2.1, 0.85, u);
    waistPitch += u * 0.22;
  } else if (pose === "pour") {
    armRPitch = 1.15 + Math.sin(phase * Math.PI) * 0.18;
    armLPitch = 0.55;
  } else if (pose === "recoil") {
    const u = smoothstep(0.05, 0.6, phase);
    waistPitch += -0.24 * u;
    armLPitch = 1.35 * u;
    armRPitch = 1.25 * u;
  } else if (pose === "sit") {
    pos.y -= 0.16;
    legLPitch = 1.48;
    legRPitch = 1.48;
    armLPitch = 0.28;
    armRPitch = 0.28;
  } else if (pose === "push_cart") {
    armLPitch = 1.25;
    armRPitch = 1.25;
    legLPitch = -cyc * 0.55;
    legRPitch = cyc * 0.55;
  } else if (pose === "zombie_walk") {
    armLPitch = 1.48;
    armRPitch = 1.48;
    legLPitch = -cyc * 0.35;
    legRPitch = cyc * 0.35;
  } else if (pose === "hang") {
    const sw = (timeBased ? Math.sin(2 * Math.PI * 0.45 * t + seed * 6.28) : Math.sin(phase * Math.PI * 2)) * 0.14;
    pos.y += 0.3;
    roll += sw;
    armRPitch = 3.05;
    armLPitch = 3.05;
  } else if (pose === "fall_rigid") {
    // A stiff fall, arms up.
    const u = smoothstep(0, 1, phase);
    pos.y = mix(pos.y + 0.32, pos.y - 0.38, u);
    waistPitch += -0.3 * u;
    roll += 0.42 * u;
    armLPitch = 2.1;
    armRPitch = 2.1;
  } else if (pose === "faceplant") {
    const u = smoothstep(0.05, 0.65, phase);
    return { pos, yaw, roll, bodyPitch: mix(0.28, 1.48, u), waistPitch: 0, headYaw, headPitch, armLPitch: 0.45, armRPitch: 0.45, legLPitch: 0, legRPitch: 0, blink: 0, mouth: 0, expressionOverride: null };
  } else if (pose === "plank_fall") {
    roll = smoothstep(0.05, 0.7, phase) * 1.48;
  } else if (pose === "head_turn") {
    // The cube head turns on its own.
    headYaw = mix(0, Number(actor.targetHeadYaw ?? 0.68), smoothstep(0.1, 0.75, phase));
  } else if (pose === "sword_slash") {
    armRPitch = 1.28 + Math.sin(phase * Math.PI * 2) * 0.32;
  }

  // Secondary "alive" motion so no frame is a frozen still: breathing, weight shift, micro head
  // movement and blinks. Skipped for poses that are mid-fall.
  let blink = 0;
  if (timeBased && actor.life !== false) {
    const calmPose = !["faceplant", "plank_fall", "fall_rigid"].includes(pose);
    if (calmPose) {
      const breathe = Math.sin(2 * Math.PI * 0.32 * t + seed * 6.28);
      pos.y += breathe * 0.006;
      armLPitch += breathe * 0.025;
      armRPitch -= breathe * 0.02;
      if (pose === "idle" && actor.headYaw === undefined) {
        headYaw += Math.sin(2 * Math.PI * 0.21 * t + seed * 3.1) * 0.045;
        headPitch += Math.sin(2 * Math.PI * 0.17 * t + seed * 5.3) * 0.02;
      }
    }
    const blinkPeriod = 2.6 + seed * 1.9;
    if ((t + seed * 7) % blinkPeriod < 0.11) blink = 1;
  }

  const exprAt = clamp(Number(actor.expressionAt ?? 0.5), 0, 1);
  const expressionOverride = actor.expressionTo && phase >= exprAt ? actor.expressionTo : null;

  const mot = {
    pos,
    yaw,
    roll,
    bodyPitch,
    waistPitch,
    headYaw,
    headPitch,
    headRoll: Number(actor.headRoll) || 0,
    armLPitch,
    armRPitch,
    armLRoll: 0,
    armRRoll: 0,
    legLPitch,
    legRPitch,
    blink,
    mouth: 0,
    expressionOverride
  };
  if (timeBased) {
    // The camera frames the actor's mark, not the bounce of the performance on top of it.
    mot.framePos = v3(pos.x, pos.y, pos.z);
    mot.__moving = moving;
    perform(mot, actor, { t, tRaw: Number(tSec), phase, seed, dur: shotCtx?.dur, speech: shotCtx?.speech });
    delete mot.__moving;
  }
  return mot;
}

/**
 * How performers move between poses.
 * smooth: the eased curves of the acting layer as they are (the default);
 * bounce: pose to pose, a fast travel that lands on a spring (overshoot, one swing back, hold).
 */
export const MOTION_STYLES = ["smooth", "bounce"];
export const DEFAULT_MOTION = "smooth";
export function resolveMotionStyle(spec = {}, cliMotion = null) {
  const raw = String(cliMotion || (spec && spec.motion) || "").toLowerCase();
  return MOTION_STYLES.includes(raw) ? raw : DEFAULT_MOTION;
}

// Falls and frozen poses stop dead: no spring on a body hitting the ground.
const BOUNCE_SKIP_POSES = new Set(["faceplant", "plank_fall", "fall_rigid", "hang"]);
// A gait is a cycle, not a pose change: arms and legs keep their swing, the head and torso bounce.
const BOUNCE_GAIT_POSES = new Set(["walk", "run", "sprint", "waddle", "sneak", "push_cart", "zombie_walk"]);
const BOUNCE_GAIT_CHANNELS = Object.fromEntries(["roll", "waistPitch", "headYaw", "headPitch", "headRoll"].map((k) => [k, BOUNCE_CHANNELS[k]]));
const BOUNCE_TRACKS = new WeakMap();

/** Flat numbers of a motion record, the way the bounce track reads them. Height is left alone: a hop is a ballistic arc, not a pose. */
function motionChannels(mot) {
  const rec = {};
  for (const k of Object.keys(BOUNCE_CHANNELS)) rec[k] = Number(mot[k]) || 0;
  return rec;
}

function actorBounces(actor = {}) {
  if (actor.motion === "smooth" || actor.bounce === false || actor.acting === false) return false;
  return !BOUNCE_SKIP_POSES.has(String(actor.pose || "idle"));
}

/** The bounce track of one actor in one shot, sampled once and kept (a pure function of the shot). */
function bounceTrackFor(actor, actorIdx, shotCtx) {
  const dur = Number(shotCtx.dur) || 3;
  const owner = shotCtx.shot && typeof shotCtx.shot === "object" ? shotCtx.shot : actor;
  let perShot = BOUNCE_TRACKS.get(owner);
  if (!perShot || perShot.dur !== dur) {
    perShot = { dur, tracks: new Map() };
    BOUNCE_TRACKS.set(owner, perShot);
  }
  const key = `${actorIdx}:${actor.castId || actor.id || ""}:${actor.pose || "idle"}`;
  let track = perShot.tracks.get(key);
  if (!track) {
    const pStart = vecFromArr(actor.fromPos || actor.pos, v3(0, 0, 0));
    const pEnd = vecFromArr(actor.toPos || actor.pos, pStart);
    const gait = BOUNCE_GAIT_POSES.has(String(actor.pose || "idle")) || len3(sub3(pEnd, pStart)) > 0.15;
    const amount = clamp(Number(actor.bounce ?? shotCtx.bounce ?? 1), 0, 1);
    track = buildBounceTrack((t) => motionChannels(resolveActorMotion(actor, clamp(t / dur, 0, 1), t, shotCtx)), dur, {
      channels: gait ? BOUNCE_GAIT_CHANNELS : BOUNCE_CHANNELS,
      amount: Number.isFinite(amount) ? amount : 1
    });
    perShot.tracks.set(key, track);
  }
  return track;
}

/** resolveActorMotion in the episode's motion style. */
function resolveActorMotionStyled(actor = {}, phase = 0.5, tSec = null, shotCtx = null, actorIdx = 0) {
  const mot = resolveActorMotion(actor, phase, tSec, shotCtx);
  if (!shotCtx || shotCtx.motion !== "bounce" || tSec === null || tSec === undefined || !Number.isFinite(Number(tSec))) return mot;
  if (!actorBounces(actor)) return mot;
  const rec = bounceTrackFor(actor, actorIdx, shotCtx).at(Number(tSec));
  for (const [k, v] of Object.entries(rec)) mot[k] = v;
  return mot;
}

/**
 * One actor's pose at tSec seconds into a shot, in the episode's motion style (or opts.motion),
 * in the episode convention (positive limb pitch = forward). For tools and tests.
 */
export function sampleActorMotion(specData = {}, shotIdx = 0, actorIdx = 0, tSec = 0, opts = {}) {
  const shot = (Array.isArray(specData.shots) ? specData.shots : [])[shotIdx] || {};
  const actor = (Array.isArray(shot.actors) ? shot.actors : [])[actorIdx];
  if (!actor) return null;
  const dur = Number(computeEpisodeTimingPlan(specData).shotDurations[shotIdx]) || 3;
  const shotCtx = { dur, speech: speakingWindows(shot, dur), motion: resolveMotionStyle(specData, opts.motion), shot };
  return resolveActorMotionStyled(actor, clamp(Number(tSec) / dur, 0, 1), Number(tSec), shotCtx, actorIdx);
}

/**
 * How much moves in the first moments of an episode, read from the poses the renderer will
 * draw (not from the words of the spec). Returns
 * { seconds, travel (body heights the farthest-moving performer covers), limb (largest joint
 *   swing, radians), mover (cast id), cameraMove (name or null), cuts, shots }.
 */
export function measureOpeningMotion(specData = {}, opts = {}) {
  const seconds = Math.max(0.2, Number(opts.seconds) || 1);
  const shots = Array.isArray(specData.shots) ? specData.shots : [];
  const out = { seconds, travel: 0, limb: 0, mover: null, cameraMove: null, cuts: 0, shots: 0 };
  if (!shots.length) return out;
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const motion = resolveMotionStyle(specData);
  const height = MC_HEAD_Y * 2;
  const limbKeys = ["bodyPitch", "waistPitch", "roll", "headYaw", "headPitch", "armLPitch", "armRPitch", "legLPitch", "legRPitch"];
  const best = new Map();
  let start = 0;
  for (let s = 0; s < shots.length && start < seconds; s += 1) {
    const shot = shots[s] || {};
    const dur = Number(shotDurations[s]) || 3;
    const span = Math.min(dur, seconds - start);
    out.shots += 1;
    if (s > 0) out.cuts += 1;
    const camSpec = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
    const shakeAt = Number(camSpec.shakeAt ?? 0) * dur;
    const legacyMove = ["push_in", "pull_out", "side_track", "fall_follow"].includes(camSpec.preset) ? camSpec.preset : null;
    const camMove = camSpec.move && camSpec.move !== "static" ? String(camSpec.move) : legacyMove || (Number(camSpec.shake) > 0 && shakeAt < span ? "shake" : null);
    if (camMove && !out.cameraMove) out.cameraMove = camMove;
    const shotCtx = { dur, speech: speakingWindows(shot, dur), motion, shot };
    const steps = Math.max(2, Math.round(span * 24));
    (Array.isArray(shot.actors) ? shot.actors : []).forEach((ac, idx) => {
      if (!ac || typeof ac !== "object") return;
      const id = String(ac.castId || ac.id || `actor_${idx}`);
      const acc = best.get(id) || { travel: 0, limb: 0 };
      let prev = null;
      const lo = {};
      const hi = {};
      for (let i = 0; i <= steps; i += 1) {
        const t = (span * i) / steps;
        const m = resolveActorMotionStyled(ac, clamp(t / dur, 0, 1), t, shotCtx, idx);
        if (prev) acc.travel += len3(sub3(m.pos, prev)) / height;
        prev = v3(m.pos.x, m.pos.y, m.pos.z);
        for (const k of limbKeys) {
          const v = Number(m[k]) || 0;
          lo[k] = Math.min(lo[k] ?? v, v);
          hi[k] = Math.max(hi[k] ?? v, v);
        }
      }
      for (const k of limbKeys) acc.limb = Math.max(acc.limb, hi[k] - lo[k]);
      best.set(id, acc);
    });
    start += dur;
  }
  for (const [id, acc] of best) {
    if (acc.travel + acc.limb > out.travel + out.limb) out.mover = id;
    out.travel = Math.max(out.travel, acc.travel);
    out.limb = Math.max(out.limb, acc.limb);
  }
  out.travel = Math.round(out.travel * 100) / 100;
  out.limb = Math.round(out.limb * 100) / 100;
  return out;
}




// =====================================================================================
// ---------- Episode renderer (--spec <episode.json>): shader-pack voxel cinematography ----------
// =====================================================================================

/** Closest-surface accumulator for episode scenes (distance, colour, roughness, surface id, glow). */
class SceneHit {
  constructor() {
    this.d = 1e9;
    // Nearest real surface seen (bounds excluded): shadow taps read this, since a bounding
    // sphere's distance is far smaller than the body's and would cast ring-shaped shells.
    this.dReal = 1e9;
    this.color = [128, 128, 128];
    this.roughness = 0.45;
    this.id = 0;
    this.emissive = 0;
  }
  add(d, color, roughness = 0.45, id = 1, emissive = 0) {
    if (d < this.dReal) this.dReal = d;
    if (d < this.d) {
      this.d = d;
      this.color = color;
      this.roughness = roughness;
      this.id = id;
      // scene_kit marks glowing parts with roughness <= 0.05.
      this.emissive = emissive || (roughness <= 0.05 ? 0.85 : 0);
    }
    return this;
  }
  /** A model-space result of the voxel evaluators ({ d, color, roughness, emissive }), scaled to world units. */
  addModel(res, id) {
    const d = res.d * MC_SCALE;
    if (res.bound) return this.addBound(d);
    if (d < this.dReal) this.dReal = d;
    if (d < this.d) {
      this.d = d;
      this.color = res.color;
      this.roughness = res.roughness ?? 0.45;
      this.id = id;
      this.emissive = res.emissive || 0;
    }
    return this;
  }
  /** A conservative lower bound (a group's bounding volume): a safe ray step, not a surface. */
  addBound(d) {
    if (d < this.d) this.d = d;
    return this;
  }
}

/** Sharp box distance (no bevel): voxel edges stay crisp. */
function sdBoxXYZ(x, y, z, hx, hy, hz) {
  const qx = Math.abs(x) - hx;
  const qy = Math.abs(y) - hy;
  const qz = Math.abs(z) - hz;
  const ox = qx > 0 ? qx : 0;
  const oy = qy > 0 ? qy : 0;
  const oz = qz > 0 ? qz : 0;
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0);
}

const FLOOR_Y_EP = -0.86;
const MB = MC_BLOCK;
const MHB = MC_BLOCK / 2;
const TEXEL_PER_UNIT = 16 / MC_BLOCK;
/**
 * A run of textured blocks in world units: center c, half extents h (multiples of MC_BLOCK / 2
 * look right, any size works). Texels sit on the world block grid, so neighbouring runs line up.
 */
function addVoxelBox(hit, p, cx, cy, cz, hx, hy, hz, tex, id = 20, tint = null) {
  const lx = p.x - cx;
  const ly = p.y - cy;
  const lz = p.z - cz;
  const d = sdBoxXYZ(lx, ly, lz, hx, hy, hz);
  if (d >= hit.d) return d;
  const ax = Math.abs(lx) / hx;
  const ay = Math.abs(ly) / hy;
  const az = Math.abs(lz) / hz;
  const gx = Math.floor((p.x + 64) * TEXEL_PER_UNIT);
  const gy = Math.floor((p.y - FLOOR_Y_EP + 64) * TEXEL_PER_UNIT);
  const gz = Math.floor((p.z + 64) * TEXEL_PER_UNIT);
  const salt = ((gx >> 4) * 7 + (gy >> 4) * 13 + (gz >> 4) * 3) & 255;
  let col;
  if (ay >= ax && ay >= az) col = blockTexel(tex, ly > 0 ? "top" : "bottom", gx, gz, salt, tint);
  else col = blockTexel(tex, "side", az >= ax ? gx : gz, gy, salt, tint);
  const glow = GLOWING_BLOCKS.has(tex);
  hit.add(d, col, glow ? 0.12 : tex === "glass" || tex === "water" ? 0.16 : 0.46, id, glow ? 0.9 : 0);
  return d;
}

/** Blocks on the world grid: column x index i (center (i + 0.5) * MB), resting on the floor. */
const colX = (i) => (i + 0.5) * MC_BLOCK;

// Deterministic heights for terrain rows.
const terrainH = (i, row, seed = 1) => 1 + Math.floor(texHash(i + 40, row * 7 + 3, seed) * (row === 0 ? 2 : 3));

/** One row of terrain columns (grass on dirt) along z = zc, heights from terrainH. */
function addTerrainRow(hit, p, zc, row, tex = "grass", fill = "dirt", seed = 1) {
  if (Math.abs(p.z - zc) - MHB > hit.d) return;
  const i0 = Math.floor(p.x / MB);
  for (let i = i0 - 1; i <= i0 + 1; i++) {
    const h = terrainH(i, row, seed);
    const top = FLOOR_Y_EP + h * MB;
    // Grass block on top, dirt below it.
    addVoxelBox(hit, p, colX(i), top - MHB, zc, MHB, MHB, MHB, tex, 21);
    if (h > 1) addVoxelBox(hit, p, colX(i), FLOOR_Y_EP + (h - 1) * MHB, zc, MHB, (h - 1) * MHB, MHB, fill, 21);
  }
  // Columns farther along are at least a block away: a safe step.
  if (MB < hit.d) hit.addBound(MB);
}

/** An oak tree: log trunk (trunk blocks tall) and a leaf crown. */
function addOakTree(hit, p, x, z, trunk = 4, leafTex = "oak_leaves", snowy = false) {
  const dx = p.x - x;
  const dz = p.z - z;
  // The crown is 5 blocks square: its corners reach 2.5 * MB * sqrt(2) = 3.11 from the trunk.
  const bound = Math.sqrt(dx * dx + dz * dz) - 3.2;
  if (bound > hit.d) return;
  if (bound > 0.3) {
    hit.addBound(bound);
    return;
  }
  addVoxelBox(hit, p, x, FLOOR_Y_EP + trunk * MHB, z, MHB, trunk * MHB, MHB, "oak_log", 22);
  const ly = FLOOR_Y_EP + (trunk - 1) * MB;
  addVoxelBox(hit, p, x, ly + MB, z, 2.5 * MB, MB, 2.5 * MB, leafTex, 23);
  addVoxelBox(hit, p, x, ly + 2.5 * MB, z, 1.5 * MB, MHB, 1.5 * MB, snowy ? "snow" : leafTex, 23);
}

/** A torch on a wall: stick + glowing head. Returns nothing; light comes from pointLights. */
function addTorch(hit, p, x, y, z) {
  const d0 = sdBoxXYZ(p.x - x, p.y - y, p.z - z, 0.2, 0.3, 0.2);
  if (d0 > hit.d) return;
  hit.add(sdBoxXYZ(p.x - x, p.y - (y - 0.06), p.z - z, 0.035, 0.15, 0.035), [128, 92, 52], 0.46, 24);
  hit.add(sdBoxXYZ(p.x - x, p.y - (y + 0.12), p.z - z, 0.045, 0.045, 0.045), [255, 214, 96], 0.1, 25, 1.0);
}

/**
 * Built-in voxel sets. Each set has scenery (added to every shot on it), a sky and light preset,
 * a floor, point lights (torches, lanterns, lava) and named landmarks for gaze and camera
 * subjects. A spec can also define its own sets from scene_kit parts (spec.backdrops).
 */
export const MC_BACKDROPS = ["plains", "cave", "village", "house", "nether", "end", "beach", "snowy", "studio"];

function addMcBackdrop(hit, p, backdrop = "plains", phase = 0.5) {
  if (backdrop === "plains") {
    addTerrainRow(hit, p, -2.2, 0);
    addTerrainRow(hit, p, -3.08, 1, "grass", "dirt", 3);
    addOakTree(hit, p, colX(-3), -1.32, 4);
    addOakTree(hit, p, colX(3), -2.2 - MB, 5);
    // A few flowers in the grass.
    for (const [fx, fz, c] of [[-1.05, -0.95, [214, 40, 40]], [1.32, -0.7, [244, 208, 60]], [0.42, -1.3, [214, 40, 40]]]) {
      {
        hit.add(sdBoxXYZ(p.x - fx, p.y - (FLOOR_Y_EP + 0.12), p.z - fz, 0.018, 0.12, 0.018), [62, 130, 48], 0.5, 26);
        hit.add(sdBoxXYZ(p.x - fx, p.y - (FLOOR_Y_EP + 0.27), p.z - fz, 0.055, 0.05, 0.055), c, 0.45, 26);
      }
    }
  } else if (backdrop === "cave") {
    // Back wall of stone with ore, ragged side walls.
    // Group bound: every column, including those stepped 0.44 forward (front face at z = -1.32).
    if (sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 2 * MB), p.z + 1.76 + MHB, 40, 2 * MB, MHB + 0.5) < hit.d) {
      const i0 = Math.floor(p.x / MB);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const depth = texHash(i, 5, 7) > 0.5 ? 0 : 0.44;
        const tex = i === 1 ? "diamond_ore" : texHash(i, 9, 3) > 0.62 ? "cobblestone" : "stone";
        addVoxelBox(hit, p, colX(i), FLOOR_Y_EP + 2 * MB, -1.76 - MHB + depth, MHB, 2 * MB, MHB, tex, 27);
      }
      if (MB < hit.d) hit.addBound(MB);
    }
    for (const side of [-1, 1]) {
      const wx = side * 3.1;
      // Columns k = -2..1 at z = k * MB - 0.2 (+- half a block): z from -2.4 to 1.12.
      if (sdBoxXYZ(p.x - wx, p.y - (FLOOR_Y_EP + 2 * MB), p.z + 0.64, MHB + 0.5, 2 * MB, 2 * MB + 0.05) < hit.d) {
        for (let k = -2; k <= 1; k++) {
          const zc = k * MB - 0.2;
          const jut = texHash(k, side + 4, 11) * 0.5;
          addVoxelBox(hit, p, wx - side * jut, FLOOR_Y_EP + 2 * MB, zc, MHB, 2 * MB, MHB, texHash(k, side, 13) > 0.7 ? "cobblestone" : "stone", 27);
        }
      }
    }
    addTorch(hit, p, -0.95, 0.62, -1.26);
    addTorch(hit, p, 2.2, 0.5, -0.4);
  } else if (backdrop === "village") {
    // House front: cobblestone footing, oak plank walls, log corners, a door and two windows.
    const z = -1.9;
    if (sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 3 * MB), p.z - z, 4 * MB, 3 * MB, MB + 0.1) < hit.d) {
      addVoxelBox(hit, p, 0, FLOOR_Y_EP + MHB, z, 3.5 * MB, MHB, MHB, "cobblestone", 28);
      addVoxelBox(hit, p, 0, FLOOR_Y_EP + MB + 1.5 * MB, z, 3.5 * MB, 1.5 * MB, MHB, "oak_planks", 28);
      for (const cx of [-3 * MB, 3 * MB]) addVoxelBox(hit, p, cx, FLOOR_Y_EP + 2 * MB, z + 0.02, MHB, 2 * MB, MHB + 0.02, "oak_log", 28);
      // Roof: stepped planks.
      for (let k = 0; k < 3; k++) addVoxelBox(hit, p, 0, FLOOR_Y_EP + 4 * MB + k * MHB + MHB / 2, z + 0.44 - k * 0.44, (4 - k) * MB, MHB / 2, MHB, "oak_planks", 28);
      // Door (dark planks, recessed) and windows (glass).
      addVoxelBox(hit, p, 0, FLOOR_Y_EP + 2 * MB, z + 0.06, MHB, MB, MHB, "oak_log", 29);
      for (const wx of [-1.76, 1.76]) addVoxelBox(hit, p, wx, FLOOR_Y_EP + 2.5 * MB, z + 0.05, MHB, MHB, MHB, "glass", 29);
    }
    addTerrainRow(hit, p, -3.5, 1, "grass", "dirt", 5);
    addOakTree(hit, p, colX(4) + 0.5, -2.6, 5);
    // Lantern on a fence post by the door.
    {
      hit.add(sdBoxXYZ(p.x - 1.0, p.y - (FLOOR_Y_EP + 0.5), p.z + 1.2, 0.06, 0.5, 0.06), [140, 104, 62], 0.46, 30);
      hit.addModel(evalLanternSDF(toModel(p), toModel(v3(1.0, FLOOR_Y_EP + 1.12, -1.2)), 1.1), 31);
    }
  } else if (backdrop === "house") {
    // Inside an oak cabin: plank walls, a window, bookshelves, a crafting table.
    const zb = -1.7;
    if (sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 2 * MB), p.z - (zb - MHB), 4 * MB + 0.1, 2 * MB + 0.1, MHB + 0.1) < hit.d) {
      addVoxelBox(hit, p, 0, FLOOR_Y_EP + 2 * MB, zb - MHB, 4 * MB, 2 * MB, MHB, "oak_planks", 32);
      for (const cx of [-2 * MB, 2 * MB]) addVoxelBox(hit, p, cx, FLOOR_Y_EP + 2 * MB, zb - MHB + 0.04, MHB, 2 * MB, MHB, "oak_log", 32);
      addVoxelBox(hit, p, 0, FLOOR_Y_EP + 2.5 * MB, zb - MHB + 0.03, MB, MHB, MHB, "glass", 33);
    }
    {
      for (let k = 0; k < 2; k++) addVoxelBox(hit, p, -2.64 - MHB, FLOOR_Y_EP + MB, -0.9 + k * MB, MHB, MB, MHB, "bookshelf", 34);
    }
    addVoxelBox(hit, p, 2.2, FLOOR_Y_EP + MHB, -1.1, MHB, MHB, MHB, "crafting_table", 35);
    {
      hit.addModel(evalMinecraftBlockSDF(toModel(p), { pos: toModel(v3(1.3, FLOOR_Y_EP + 0.38, -1.25)), type: "chest-hinged", lidAngle: 0 }), 36);
    }
    // A lantern hanging in the corner.
    {
      hit.add(sdBoxXYZ(p.x + 1.6, p.y - 1.6, p.z + 1.2, 0.012, 0.26, 0.012), [52, 60, 72], 0.3, 37);
      hit.addModel(evalLanternSDF(toModel(p), toModel(v3(-1.6, 1.22, -1.2)), 1.1), 37);
    }
  } else if (backdrop === "nether") {
    if (sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 3 * MB), p.z + 1.9 + MHB, 40, 3 * MB + 0.1, MHB + 0.1) < hit.d) {
      const i0 = Math.floor(p.x / MB);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const h = 2 + Math.floor(texHash(i, 2, 17) * 3);
        addVoxelBox(hit, p, colX(i), FLOOR_Y_EP + h * MHB, -1.9 - MHB, MHB, h * MHB, MHB, "netherrack", 38);
        if (texHash(i, 4, 19) > 0.72) addVoxelBox(hit, p, colX(i), FLOOR_Y_EP + h * MB + MHB, -1.9 - MHB, MHB, MHB, MHB, "glowstone", 39);
      }
      // A lavafall down the back wall.
      if (MB < hit.d) hit.addBound(MB);
    }
    addVoxelBox(hit, p, colX(-2), FLOOR_Y_EP + 2.5 * MB, -1.9 + 0.02, MHB, 2.5 * MB, 0.06, "lava", 40);
    // Lava pool at the front left (sunk into the floor).
    addVoxelBox(hit, p, -2.0, FLOOR_Y_EP - 0.42, 0.4, MB, MHB, MB, "lava", 40);
    // A nether portal on the back wall, behind centre stage: obsidian frame 4 x 5 blocks, a
    // swirling purple sheet inside (it glows; the light comes from backdropPointLights).
    const pz = -1.9 + MHB * 0.5;
    if (sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 2.5 * MB), p.z - pz, 2 * MB + 0.05, 2.5 * MB + 0.05, MHB * 0.5 + 0.05) < hit.d) {
      for (const sx of [-1, 1]) addVoxelBox(hit, p, sx * 1.5 * MB, FLOOR_Y_EP + 2.5 * MB, pz, MHB, 2.5 * MB, MHB * 0.5, "obsidian", 44);
      for (const yy of [MHB, 4.5 * MB]) addVoxelBox(hit, p, 0, FLOOR_Y_EP + yy, pz, MB, MHB, MHB * 0.5, "obsidian", 44);
      const dIn = sdBoxXYZ(p.x, p.y - (FLOOR_Y_EP + 2.5 * MB), p.z - pz, MB, 1.5 * MB, 0.03);
      if (dIn < hit.d) {
        const sw = Math.sin(p.x * 9 + p.y * 5 + phase * 6) + Math.sin(p.y * 11 - p.x * 4 - phase * 4);
        const k = 0.5 + 0.25 * sw;
        hit.add(dIn, [Math.round(74 + 62 * k), Math.round(14 + 26 * k), Math.round(128 + 64 * k)], 0.2, 45, 0.42);
      }
    }
    // Far pillars in the haze give the cavern its depth.
    if (Math.abs(p.z + 4.6) - MHB < hit.d) {
      const i0 = Math.floor(p.x / MB);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        if (texHash(i, 21, 23) < 0.35) continue;
        const h = 5 + Math.floor(texHash(i, 22, 29) * 6);
        addVoxelBox(hit, p, colX(i), FLOOR_Y_EP + h * MHB, -4.6, MHB, h * MHB, MHB, texHash(i, 24, 31) > 0.8 ? "glowstone" : "netherrack", 46);
      }
      if (MB < hit.d) hit.addBound(MB);
    }
  } else if (backdrop === "end") {
    for (const [px, pz, h] of [[-2.2, -2.6, 7], [2.6, -3.4, 9], [0.2, -5.2, 11]]) {
      addVoxelBox(hit, p, px, FLOOR_Y_EP + h * MHB, pz, MB, h * MHB, MB, "obsidian", 41);
    }
  } else if (backdrop === "beach") {
    // Sea beyond the sand: a flat water plane just under the floor at the back.
    addVoxelBox(hit, p, 0, FLOOR_Y_EP - 0.06, -6.4, 12, 0.06, 5.0, "water", 42);
    addVoxelBox(hit, p, -2.4, FLOOR_Y_EP + MHB, -0.9, MHB, MHB, MHB, "sand", 43);
    addVoxelBox(hit, p, -2.4, FLOOR_Y_EP + 1.5 * MB, -0.9, MHB * 0.5, MHB, MHB * 0.5, "sand", 43);
  } else if (backdrop === "snowy") {
    addTerrainRow(hit, p, -2.2, 0, "snow", "dirt", 9);
    addTerrainRow(hit, p, -3.08, 1, "snow", "dirt", 11);
    addOakTree(hit, p, colX(-3), -1.4, 5, "oak_leaves", true);
    addOakTree(hit, p, colX(3), -2.4, 4, "oak_leaves", true);
  }
}

/** Point lights of a built-in set: torches, lanterns, lava, glowstone. Colours are linear 0..1. */
function backdropPointLights(backdrop) {
  switch (backdrop) {
    case "cave":
      return [
        { pos: v3(-0.95, 0.78, -1.12), color: [1.0, 0.68, 0.32], intensity: 1.35, radius: 1.9 },
        { pos: v3(2.2, 0.66, -0.26), color: [1.0, 0.68, 0.32], intensity: 0.9, radius: 1.6 }
      ];
    case "village":
      return [{ pos: v3(1.0, 0.28, -1.05), color: [1.0, 0.72, 0.38], intensity: 0.5, radius: 1.4 }];
    case "house":
      return [{ pos: v3(-1.6, 1.15, -1.0), color: [1.0, 0.72, 0.38], intensity: 0.95, radius: 2.2 }];
    case "nether":
      return [
        { pos: v3(colX(-2), 0.4, -1.6), color: [1.0, 0.45, 0.12], intensity: 1.4, radius: 2.4 },
        { pos: v3(-2.0, -0.6, 0.4), color: [1.0, 0.5, 0.15], intensity: 1.1, radius: 1.8 },
        { pos: v3(0, 0.6, -1.1), color: [0.62, 0.26, 1.0], intensity: 0.75, radius: 1.6 }
      ];
    default:
      return [];
  }
}

const BACKDROP_THEMES = {
  plains: { lightPreset: "golden_hour", skyMode: "day", floorStyle: "grass_blocks" },
  cave: { lightPreset: "cave", skyMode: "cave", floorStyle: "stone_floor" },
  village: { lightPreset: "golden_hour", skyMode: "day", floorStyle: "grass_blocks" },
  house: { lightPreset: "interior", skyMode: "interior", floorStyle: "oak_floor" },
  nether: { lightPreset: "nether", skyMode: "nether", floorStyle: "netherrack_floor" },
  end: { lightPreset: "end", skyMode: "end", floorStyle: "end_stone_floor" },
  beach: { lightPreset: "noon", skyMode: "day", floorStyle: "sand_floor" },
  snowy: { lightPreset: "noon", skyMode: "overcast", floorStyle: "snow_floor" },
  studio: { lightPreset: "studio", skyMode: "studio", floorStyle: "wool_floor", floorColor1: [228, 232, 236] }
};

/**
 * Light presets, the look of a shader pack rather than vanilla flat shading: a coloured sun or
 * moon key with soft shadows, a sky-coloured fill from above, warm bounce from the ground, point
 * lights from torches and lanterns, distance haze and rich colour.
 * key: direction, keyCol: linear tint * strength; amb: sky fill colour; fog: [r, g, b], start, density.
 */
const LIGHT_PRESETS = {
  golden_hour: { key: [-0.74, 0.46, 0.5], keyCol: [1.3, 1.02, 0.7], amb: [0.46, 0.52, 0.68], bounce: [0.42, 0.34, 0.22], shadow: 0.28, sat: 1.12, fog: { start: 5.5, density: 0.1 } },
  noon: { key: [0.42, 0.84, 0.36], keyCol: [1.12, 1.08, 1.0], amb: [0.42, 0.5, 0.64], bounce: [0.3, 0.3, 0.24], shadow: 0.42, sat: 1.08, fog: { start: 6.5, density: 0.07 } },
  sunset: { key: [0.8, 0.28, 0.4], keyCol: [1.36, 0.82, 0.5], amb: [0.36, 0.32, 0.5], bounce: [0.44, 0.3, 0.2], shadow: 0.24, sat: 1.14, fog: { start: 5, density: 0.12 } },
  night: { key: [0.5, 0.72, 0.3], keyCol: [0.34, 0.44, 0.74], amb: [0.12, 0.15, 0.27], bounce: [0.06, 0.06, 0.08], shadow: 0.36, sat: 1.04, fog: { start: 4.5, density: 0.12 } },
  cave: { key: [0.3, 0.6, 0.74], keyCol: [0.16, 0.19, 0.26], amb: [0.1, 0.11, 0.15], bounce: [0.08, 0.06, 0.05], shadow: 0.6, sat: 1.08, fog: { start: 3.5, density: 0.2 } },
  interior: { key: [-0.8, 0.42, 0.42], keyCol: [1.16, 0.98, 0.76], amb: [0.3, 0.28, 0.27], bounce: [0.34, 0.26, 0.16], shadow: 0.3, sat: 1.1, fog: { start: 7, density: 0.05 } },
  nether: { key: [0.2, 0.34, 0.6], keyCol: [0.9, 0.42, 0.24], amb: [0.32, 0.14, 0.11], bounce: [0.4, 0.16, 0.08], shadow: 0.45, sat: 1.1, fog: { start: 2.2, density: 0.2 } },
  end: { key: [0.4, 0.8, 0.44], keyCol: [0.82, 0.78, 0.96], amb: [0.24, 0.2, 0.32], bounce: [0.2, 0.2, 0.14], shadow: 0.4, sat: 1.06, fog: { start: 4, density: 0.12 } },
  studio: { key: [0.52, 0.78, 0.62], keyCol: [1.04, 1.0, 0.96], amb: [0.5, 0.52, 0.58], bounce: [0.26, 0.26, 0.26], shadow: 0.5, sat: 1.06, fog: null }
};
export const MC_LIGHT_PRESETS = Object.keys(LIGHT_PRESETS);

/** Sky of a set: gradient, square sun or moon, blocky clouds, stars, haze. Linear-ish 0..255. */
function evalMcSky(rd, mode, keyDir, top, bot, ro) {
  const up = clamp(rd.y, -1, 1);
  const tH = Math.pow(clamp(1 - Math.max(0, up), 0, 1), 3);
  let r = mix(top[0], bot[0], tH);
  let g = mix(top[1], bot[1], tH);
  let b = mix(top[2], bot[2], tH);
  if (mode === "day" || mode === "sunset" || mode === "overcast") {
    if (mode !== "overcast") {
      // The square sun and its glow.
      const kd = dot3(rd, keyDir);
      const glow = Math.pow(Math.max(0, kd), 24) * (mode === "sunset" ? 90 : 60);
      r += glow;
      g += glow * 0.82;
      b += glow * 0.55;
      if (kd > 0.97) {
        const side = norm3(cross3(keyDir, v3(0, 1, 0)));
        const upv = cross3(side, keyDir);
        const sx = dot3(rd, side);
        const sy = dot3(rd, upv);
        if (Math.abs(sx) < 0.055 && Math.abs(sy) < 0.055) {
          r = 255 * 1.4;
          g = 248 * 1.4;
          b = 214 * 1.3;
        }
      }
    }
    if (rd.y > 0.04) {
      const tc = (6.5 - ro.y) / rd.y;
      if (tc > 0 && tc < 60) {
        const cx = Math.floor((ro.x + rd.x * tc) / 1.8);
        const cz = Math.floor((ro.z + rd.z * tc + 0.0) / 1.8);
        if (texHash(cx, cz, 313) > (mode === "overcast" ? 0.35 : 0.64)) {
          const fade = Math.exp(-tc * 0.035) * (mode === "overcast" ? 0.5 : 0.82);
          r = mix(r, 252, fade);
          g = mix(g, 252, fade);
          b = mix(b, 255, fade);
        }
      }
    }
  } else if (mode === "night" || mode === "end") {
    if (rd.y > 0) {
      const sx = Math.floor(rd.x * 260);
      const sy = Math.floor(rd.y * 260);
      const sz = Math.floor(rd.z * 260);
      if (texHash(sx, sy + sz * 7, 271) > 0.9965) {
        r += 160;
        g += 160;
        b += 170;
      }
    }
  }
  return [r, g, b];
}

const SKY_COLORS = {
  day: [[92, 146, 236], [190, 218, 250]],
  sunset: [[64, 84, 168], [252, 170, 110]],
  overcast: [[150, 166, 186], [214, 222, 232]],
  night: [[8, 12, 30], [30, 40, 76]],
  cave: [[10, 11, 14], [22, 24, 30]],
  interior: [[66, 50, 36], [96, 74, 52]],
  nether: [[40, 8, 8], [118, 34, 22]],
  end: [[12, 6, 20], [40, 24, 52]],
  studio: [[214, 226, 238], [244, 247, 250]]
};

function acesToneChannel(x) {
  const lin = Math.max(0, (x / 255) * 1.32);
  const mapped = (lin * (2.51 * lin + 0.03)) / (lin * (2.43 * lin + 0.59) + 0.14);
  return clamp(Math.pow(clamp(mapped, 0, 1), 1 / 1.06) * 255, 0, 255);
}

/**
 * Episode viewport: adaptive ray-marching in world units (feet on y = -0.86), a voxel floor laid
 * on the 0.88 block grid, shader-pack lighting (LIGHT_PRESETS), point lights, haze, edge-aware
 * anti-aliasing and ACES tone mapping. depthAlpha stores camera distance in alpha (encodeDepth)
 * for depth of field in the edit stage.
 */
export function renderEpisodeViewport(width, height, sceneFn, camCfg = {}) {
  const buf = new Uint8Array(width * height * 4);
  if (camCfg.cutToBlack) {
    for (let i = 0; i < width * height; i++) {
      buf[i * 4] = 6;
      buf[i * 4 + 1] = 7;
      buf[i * 4 + 2] = 10;
      buf[i * 4 + 3] = 255;
    }
    return buf;
  }
  const ro = camCfg.ro || v3(0, 0.4, 3.2);
  const ta = camCfg.ta || v3(0, 0.1, 0);
  const fov = camCfg.fov || 1.85;
  const preset = LIGHT_PRESETS[camCfg.lightPreset] || LIGHT_PRESETS.golden_hour;
  const skyMode = camCfg.skyMode || "day";
  const skyCols = SKY_COLORS[skyMode] || SKY_COLORS.day;
  const bgTop = camCfg.bgTop || skyCols[0];
  const bgBot = camCfg.bgBot || skyCols[1];
  const floorY = camCfg.floorY === undefined ? FLOOR_Y_EP : camCfg.floorY;
  const floorTex = FLOOR_TEXTURES[camCfg.floorStyle] || blockTextureName(camCfg.floorStyle) || "grass";
  const floorTint = floorTex === "wool" ? camCfg.floorColor1 || [228, 232, 236] : null;
  const keyDir = norm3(v3(...preset.key));
  const keyCol = preset.keyCol;
  const amb = preset.amb;
  const bounce = preset.bounce;
  const shadowFloor = preset.shadow;
  const lights = Array.isArray(camCfg.pointLights) ? camCfg.pointLights : [];
  const fogCol = camCfg.fogColor || bgBot;
  const fog = camCfg.fog === false ? null : preset.fog;
  const maxSteps = camCfg.maxSteps || 56;

  const fw = norm3(sub3(ta, ro));
  let rt = norm3(cross3(fw, v3(0, 1, 0)));
  let up = cross3(rt, fw);
  const camRoll = Number(camCfg.roll) || 0;
  if (camRoll !== 0) {
    const c = Math.cos(camRoll);
    const s = Math.sin(camRoll);
    const rt2 = add3(mul3(rt, c), mul3(up, s));
    up = add3(mul3(up, c), mul3(rt, -s));
    rt = rt2;
  }
  const wantDepth = Boolean(camCfg.depthAlpha);
  const depthBuf = new Float32Array(width * height);
  const matBuf = new Uint8Array(width * height);
  const axialBuf = wantDepth ? new Float32Array(width * height).fill(Infinity) : null;

  const calcNormal = (p, d0) => {
    const e = 0.0024;
    return norm3(v3(sceneFn(v3(p.x + e, p.y, p.z)).d - d0, sceneFn(v3(p.x, p.y + e, p.z)).d - d0, sceneFn(v3(p.x, p.y, p.z + e)).d - d0));
  };
  // Shadow taps use the nearest real surface (dReal), not bounding volumes.
  const shadowD = (q) => {
    const r = sceneFn(q);
    return r.dReal !== undefined ? Math.min(r.dReal, 9) : r.d;
  };
  const calcShadow = (o, dir) => {
    const h1 = shadowD(add3(o, mul3(dir, 0.1)));
    const h2 = shadowD(add3(o, mul3(dir, 0.28)));
    const h3 = shadowD(add3(o, mul3(dir, 0.62)));
    const h4 = shadowD(add3(o, mul3(dir, 1.3)));
    return shadowFloor + (1 - shadowFloor) * clamp(Math.min(h1 * 9, h2 * 3.8, h3 * 2.0, h4 * 1.1), 0, 1);
  };
  const calcAO = (pos, N) => {
    const a1 = sceneFn(add3(pos, mul3(N, 0.04))).d / 0.04;
    const a2 = sceneFn(add3(pos, mul3(N, 0.13))).d / 0.13;
    return clamp(0.34 + 0.66 * clamp(a1 * 0.5 + a2 * 0.5, 0, 1), 0.34, 1);
  };
  const pointLit = (pos, N) => {
    let lr = 0;
    let lg = 0;
    let lb = 0;
    for (const L of lights) {
      const dx = L.pos.x - pos.x;
      const dy = L.pos.y - pos.y;
      const dz = L.pos.z - pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const inv = 1 / Math.sqrt(d2 || 1e-6);
      const ndl = N ? Math.max(0, (N.x * dx + N.y * dy + N.z * dz) * inv) * 0.8 + 0.2 : 1;
      const rr = L.radius || 1.6;
      const fall = (L.intensity ?? 1) / (1 + d2 / (rr * rr * 0.35)) * Math.max(0, 1 - d2 / (rr * rr * 4));
      lr += L.color[0] * ndl * fall;
      lg += L.color[1] * ndl * fall;
      lb += L.color[2] * ndl * fall;
    }
    return [lr, lg, lb];
  };
  const applyFog = (c, dist) => {
    if (!fog || dist <= fog.start) return c;
    const f = 1 - Math.exp(-(dist - fog.start) * fog.density);
    return [mix(c[0], fogCol[0], f), mix(c[1], fogCol[1], f), mix(c[2], fogCol[2], f)];
  };

  const tracePixel = (fx, fy) => {
    const nx = ((2 * fx) / width - 1) * (width / height);
    const ny = 1 - (2 * fy) / height;
    const rd = norm3(add3(add3(mul3(rt, nx), mul3(up, ny)), mul3(fw, fov)));
    let col = evalMcSky(rd, skyMode, keyDir, bgTop, bgBot, ro);
    let depth = 40;
    let matId = 0;
    let axial = Infinity;

    let tMax = 26;
    let tf = -1;
    if (floorY !== null && rd.y < -0.001) {
      tf = (floorY - ro.y) / rd.y;
      if (tf > 0 && tf < tMax) tMax = tf + 0.01;
    }
    let t = 0.12;
    let hit = null;
    for (let step = 0; step < maxSteps; step++) {
      if (t > tMax) break;
      const pos = add3(ro, mul3(rd, t));
      const res = sceneFn(pos);
      if (res.d < 0.0026 * (1 + t * 0.12)) {
        hit = { pos, res, t };
        break;
      }
      t += res.d;
    }

    if (hit && (tf <= 0 || hit.t <= tf + 0.005)) {
      depth = hit.t;
      axial = hit.t * dot3(rd, fw);
      matId = hit.res.id;
      const base = hit.res.color;
      const em = hit.res.emissive || 0;
      const N = calcNormal(hit.pos, hit.res.d);
      const V = mul3(rd, -1);
      const nk = dot3(N, keyDir);
      const sh = nk > 0 ? calcShadow(add3(hit.pos, mul3(N, 0.012)), keyDir) : shadowFloor;
      const ao = calcAO(hit.pos, N);
      const keyDiff = Math.max(0, nk) * sh;
      const skyW = 0.55 + 0.45 * N.y;
      const groundW = Math.max(0, -N.y) * 0.6 + 0.12;
      // A hint of the game's own face shading keeps the blocky read under soft light.
      const face = 0.9 + 0.1 * Math.abs(N.y) + 0.05 * Math.abs(N.z);
      const pl = pointLit(hit.pos, N);
      const lit = (c) => (amb[c] * skyW + bounce[c] * groundW) * ao + keyCol[c] * keyDiff * 0.9 + pl[c] * (0.6 + 0.4 * ao);
      let r = base[0] * lit(0) * face;
      let g = base[1] * lit(1) * face;
      let b = base[2] * lit(2) * face;
      if (em > 0) {
        r += base[0] * em * 1.05;
        g += base[1] * em * 1.05;
        b += base[2] * em * 1.05;
      }
      const rough = hit.res.roughness ?? 0.45;
      if (rough < 0.3 && em < 0.5) {
        const H = norm3(add3(keyDir, V));
        const spec = Math.pow(Math.max(0, dot3(N, H)), rough < 0.18 ? 60 : 24) * (rough < 0.18 ? 0.5 : 0.22) * sh;
        r += 255 * spec * keyCol[0];
        g += 255 * spec * keyCol[1];
        b += 255 * spec * keyCol[2];
      }
      // Rim of sky light on silhouettes (the shader-pack edge glow on players and mobs).
      if (hit.res.id >= 1 && hit.res.id <= 12) {
        const rim = Math.pow(1 - Math.max(0, dot3(N, V)), 3) * Math.max(0, dot3(N, mul3(keyDir, -1)) * 0.5 + 0.5) * 0.22;
        r += bgBot[0] * rim;
        g += bgBot[1] * rim;
        b += bgBot[2] * rim;
      }
      col = applyFog([r, g, b], hit.t);
    } else if (tf > 0 && floorY !== null && tf < 60) {
      depth = tf;
      axial = tf * dot3(rd, fw);
      matId = 13;
      const fp = add3(ro, mul3(rd, tf));
      const gx = Math.floor((fp.x + 512) * TEXEL_PER_UNIT);
      const gz = Math.floor((fp.z + 512) * TEXEL_PER_UNIT);
      const salt = ((gx >> 4) * 7 + (gz >> 4) * 3) & 255;
      const base = blockTexel(floorTex, "top", gx, gz, salt, floorTint);
      const sh = tf < 14 ? calcShadow(v3(fp.x, floorY + 0.01, fp.z), keyDir) : 1;
      const ao = tf < 9 ? clamp(0.5 + 0.5 * clamp(sceneFn(v3(fp.x, floorY + 0.09, fp.z)).d / 0.09, 0, 1), 0.5, 1) : 1;
      const pl = pointLit(v3(fp.x, floorY, fp.z), v3(0, 1, 0));
      const kd = Math.max(0, keyDir.y);
      const em = floorTex === "lava" ? 0.9 : 0;
      const lit = (c) => (amb[c] + bounce[c] * 0.2) * ao + keyCol[c] * kd * sh * 0.9 + pl[c];
      let r = base[0] * (lit(0) + em);
      let g = base[1] * (lit(1) + em);
      let b = base[2] * (lit(2) + em);
      col = applyFog([r, g, b], tf);
      // Far floor melts into the horizon.
      const horizon = clamp((tf - 18) / 30, 0, 1);
      if (horizon > 0) col = [mix(col[0], fogCol[0], horizon), mix(col[1], fogCol[1], horizon), mix(col[2], fogCol[2], horizon)];
    }
    return [col[0], col[1], col[2], depth, matId, axial];
  };

  // Pass 1: primary pass, adaptive (2-px coarse grid, trace only where neighbours disagree).
  const hdr = new Float32Array(width * height * 3);
  const storePx = (p, s) => {
    hdr[p * 3] = s[0];
    hdr[p * 3 + 1] = s[1];
    hdr[p * 3 + 2] = s[2];
    depthBuf[p] = s[3];
    matBuf[p] = s[4];
    if (axialBuf) axialBuf[p] = s[5];
  };
  const adaptive = Boolean(camCfg.adaptive) && width >= 8 && height >= 8;
  if (!adaptive) {
    for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) storePx(py * width + px, tracePixel(px + 0.5, py + 0.5));
  } else {
    const coarse = (n) => {
      const pts = [];
      for (let i = 0; i < n; i += 2) pts.push(i);
      if (pts[pts.length - 1] !== n - 1) pts.push(n - 1);
      const lo = new Int32Array(n);
      const hi = new Int32Array(n);
      let k = 0;
      for (let i = 0; i < n; i++) {
        while (k + 1 < pts.length && pts[k + 1] <= i) k++;
        lo[i] = pts[k];
        hi[i] = pts[k] === i ? i : pts[Math.min(k + 1, pts.length - 1)];
      }
      return { pts, lo, hi };
    };
    const cx = coarse(width);
    const cy = coarse(height);
    const done = new Uint8Array(width * height);
    for (const py of cy.pts) {
      for (const px of cx.pts) {
        const p = py * width + px;
        storePx(p, tracePixel(px + 0.5, py + 0.5));
        done[p] = 1;
      }
    }
    const threshold = Number(camCfg.adaptiveThreshold) || 9;
    for (let py = 0; py < height; py++) {
      const y0 = cy.lo[py];
      const y1 = cy.hi[py];
      const wy = y1 === y0 ? 0 : (py - y0) / (y1 - y0);
      for (let px = 0; px < width; px++) {
        const p = py * width + px;
        if (done[p]) continue;
        const x0 = cx.lo[px];
        const x1 = cx.hi[px];
        const wx = x1 === x0 ? 0 : (px - x0) / (x1 - x0);
        const k00 = y0 * width + x0;
        const k10 = y0 * width + x1;
        const k01 = y1 * width + x0;
        const k11 = y1 * width + x1;
        const id = matBuf[k00];
        let uniform = matBuf[k10] === id && matBuf[k01] === id && matBuf[k11] === id;
        if (uniform) {
          for (let c = 0; c < 3 && uniform; c++) {
            const a = hdr[k00 * 3 + c];
            const b2 = hdr[k10 * 3 + c];
            const d = hdr[k01 * 3 + c];
            const e = hdr[k11 * 3 + c];
            if (Math.max(a, b2, d, e) - Math.min(a, b2, d, e) > threshold) uniform = false;
          }
        }
        if (uniform && id !== 0) {
          const d0 = depthBuf[k00];
          const dd = Math.max(d0, depthBuf[k10], depthBuf[k01], depthBuf[k11]) - Math.min(d0, depthBuf[k10], depthBuf[k01], depthBuf[k11]);
          if (dd > 0.06 * Math.max(0.3, d0)) uniform = false;
        }
        if (!uniform) {
          storePx(p, tracePixel(px + 0.5, py + 0.5));
          continue;
        }
        const lerp4 = (arr, stride, c) => {
          const top = arr[k00 * stride + c] * (1 - wx) + arr[k10 * stride + c] * wx;
          const bot = arr[k01 * stride + c] * (1 - wx) + arr[k11 * stride + c] * wx;
          return top * (1 - wy) + bot * wy;
        };
        hdr[p * 3] = lerp4(hdr, 3, 0);
        hdr[p * 3 + 1] = lerp4(hdr, 3, 1);
        hdr[p * 3 + 2] = lerp4(hdr, 3, 2);
        depthBuf[p] = lerp4(depthBuf, 1, 0);
        matBuf[p] = id;
        if (axialBuf) axialBuf[p] = id === 0 ? Infinity : lerp4(axialBuf, 1, 0);
      }
    }
  }

  // Pass 2: edge-aware supersampling on silhouettes only (texel edges stay pixel-crisp).
  const aaMode = camCfg.aaMode || "adaptive";
  if (aaMode !== "off") {
    const offsets = aaMode === "fast" ? [[0.28, 0.28]] : [[0.25, 0.25], [0.75, 0.75]];
    const invCount = 1 / (1 + offsets.length);
    for (let py = 1; py < height - 1; py++) {
      for (let px = 1; px < width - 1; px++) {
        const p = py * width + px;
        const id = matBuf[p];
        const pL = p - 1;
        const pT = p - width;
        if (id !== matBuf[pL] || id !== matBuf[pT]) {
          let sr = hdr[p * 3];
          let sg = hdr[p * 3 + 1];
          let sb = hdr[p * 3 + 2];
          for (const o of offsets) {
            const s = tracePixel(px + o[0], py + o[1]);
            sr += s[0];
            sg += s[1];
            sb += s[2];
          }
          hdr[p * 3] = sr * invCount;
          hdr[p * 3 + 1] = sg * invCount;
          hdr[p * 3 + 2] = sb * invCount;
        }
      }
    }
  }

  // Pass 3: colour (a little saturation before the filmic curve), optional vignette, ACES.
  const sat = preset.sat || 1.08;
  for (let py = 0; py < height; py++) {
    const vy = (py / height - 0.5) * 2;
    for (let px = 0; px < width; px++) {
      const vx = (px / width - 0.5) * 2;
      const vig = camCfg.vignette === false ? 1 : 1 - clamp((vx * vx + vy * vy) * 0.07, 0, 0.22);
      const p = py * width + px;
      let rr = hdr[p * 3] * vig;
      let gg = hdr[p * 3 + 1] * vig;
      let bb = hdr[p * 3 + 2] * vig;
      const lum = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
      rr = lum + (rr - lum) * sat;
      gg = lum + (gg - lum) * sat;
      bb = lum + (bb - lum) * sat;
      const i = p * 4;
      buf[i] = Math.round(acesToneChannel(rr));
      buf[i + 1] = Math.round(acesToneChannel(gg));
      buf[i + 2] = Math.round(acesToneChannel(bb));
      buf[i + 3] = axialBuf ? encodeDepth(axialBuf[p]) : 255;
    }
  }
  return buf;
}



// ---------- Declarative episode helpers: vectors, cast, camera, props ----------
function vecFromArr(arr, def = v3(0, 0, 0)) {
  return Array.isArray(arr) && arr.length >= 3 ? v3(Number(arr[0]) || 0, Number(arr[1]) || 0, Number(arr[2]) || 0) : def;
}
function lerpVec(a, b, t) {
  return v3(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
}

/** Rigs an episode cast member can use: a player (Steve-proportioned) or one of the mobs. */
export const MC_RIGS = ["player", "creeper", "enderman", "axolotl"];
export const MC_THEMES = ["steve", "alex", "knight", "hoodie"];

/** Cast rig + skin theme from an archetype / theme / rig hint. */
function mapArchetypeToMc(archetype = "", explicit = "", rigHint = "") {
  const k = `${explicit || ""} ${archetype || ""} ${rigHint || ""}`.toLowerCase();
  const rig = k.includes("creeper") || k.includes("苦力怕") ? "creeper" : k.includes("enderman") || k.includes("末影") ? "enderman" : k.includes("axolotl") || k.includes("美西螈") ? "axolotl" : "player";
  let theme = "steve";
  if (k.includes("alex") || k.includes("艾利克斯")) theme = "alex";
  else if (k.includes("knight") || k.includes("armor") || k.includes("pro") || k.includes("diamond") || k.includes("骑士") || k.includes("大佬")) theme = "knight";
  else if (k.includes("hoodie") || k.includes("cozy") || k.includes("noob") || k.includes("卫衣") || k.includes("萌新")) theme = "hoodie";
  if (MC_THEMES.includes(String(explicit).toLowerCase())) theme = String(explicit).toLowerCase();
  return { rig, theme };
}

/** Head height above the mark per rig (world units) and the rig's framing shift. */
const RIG_HEAD_Y = {
  player: MC_HEAD_Y,
  creeper: (0.56 - 0.25) * MC_SCALE + MC_DY,
  enderman: 0.72 * MC_SCALE + MC_DY,
  axolotl: (0.03 - 0.547) * MC_SCALE + MC_DY
};
const RIG_HEAD_HALF = { player: MC_HEAD_HALF, creeper: MC_HEAD_HALF, enderman: MC_HEAD_HALF, axolotl: 0.1 * MC_SCALE };

/**
 * Character colour override (cast.palette / visualDNA.palette): { shirt, pants, skin, hair,
 * shoes, eyes } in any scene_kit colour form. The 8x8 / 8x12 pixel maps keep their shading:
 * each override is applied with the same light / dark steps the original texels had.
 */
function paletteOverrides(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  const col = (v) => (v === undefined || v === null ? null : parseColor(v, null));
  const shade = (c, k) => c.map((x) => clamp(Math.round(x * k), 0, 255));
  const shirt = col(raw.shirt ?? raw.top ?? raw.torso ?? raw.hoodie);
  const pants = col(raw.pants ?? raw.legs);
  const skin = col(raw.skin);
  const hair = col(raw.hair ?? raw.hairColor);
  const shoes = col(raw.shoes);
  const eyes = col(raw.eyes);
  if (shirt) Object.assign(out, { T: shirt, t: shade(shirt, 0.86), C: shade(shirt, 1.1), c: shade(shirt, 0.7) });
  if (pants) Object.assign(out, { J: pants, j: shade(pants, 0.84), K: shade(pants, 1.12) });
  if (skin) Object.assign(out, { S: skin, s: shade(skin, 0.92), l: shade(skin, 1.06), d: shade(skin, 0.82) });
  if (hair) Object.assign(out, { H: hair, h: shade(hair, 1.15), k: shade(hair, 0.8) });
  if (shoes) Object.assign(out, { G: shoes, g: shade(shoes, 0.78) });
  if (eyes) out.P = eyes;
  return Object.keys(out).length ? out : null;
}

function resolveDeclarativeCamera(shot = {}, backdrop = "plains", phase = 0.5, specData = {}) {
  const camSpec = shot.camera && typeof shot.camera === "object" ? shot.camera : { preset: shot.cameraPreset || "medium" };
  const preset = camSpec.preset || "medium";
  let ro = v3(0, 0.42, 3.3);
  let ta = v3(0, 0.12, 0.08);
  const fov = Number(camSpec.fov) || 1.82;
  const rawPhase = phase;
  phase = ease(camSpec.ease || "inOut", phase);

  if (preset === "close_up") {
    ro = v3(0, 0.62, 2.5);
    ta = v3(0, 0.5, 0.1);
  } else if (preset === "push_in") {
    ro = lerpVec(v3(0, 0.5, 3.5), v3(0, 0.46, 2.9), phase);
    ta = v3(0, 0.2, 0.12);
  } else if (preset === "pull_out") {
    ro = lerpVec(v3(0, 0.46, 2.9), v3(0, 0.52, 3.6), phase);
    ta = v3(0, 0.16, 0.08);
  } else if (preset === "wide_two_shot") {
    ro = v3(0, 0.5, 3.6);
    ta = v3(0, 0.12, 0.1);
  } else if (preset === "hero_low") {
    ro = v3(0.3, -0.5, 2.7);
    ta = v3(0, 0.4, 0);
  } else if (preset === "side_track") {
    ro = lerpVec(v3(-0.6, 0.44, 3.3), v3(0.6, 0.44, 3.3), phase);
    ta = v3(mix(-0.2, 0.2, phase), 0.14, 0.08);
  } else if (preset === "high_iso") {
    ro = v3(1.1, 1.5, 3.0);
    ta = v3(0, -0.1, 0.12);
  } else if (preset === "fall_follow") {
    ro = v3(0.35, 0.7 - phase * 0.42, 3.3);
    ta = v3(0, -0.15 * phase, 0);
  }
  if (camSpec.ro || camSpec.fromRo) {
    const r0 = vecFromArr(camSpec.fromRo || camSpec.ro, ro);
    const r1 = vecFromArr(camSpec.toRo || camSpec.ro, r0);
    ro = lerpVec(r0, r1, phase);
  }
  if (camSpec.ta || camSpec.fromTa) {
    const t0 = vecFromArr(camSpec.fromTa || camSpec.ta, ta);
    const t1 = vecFromArr(camSpec.toTa || camSpec.ta, t0);
    ta = lerpVec(t0, t1, phase);
  }
  if (camSpec.shake && !isCinematicCamera(camSpec)) {
    const sh = Number(camSpec.shake) * Math.sin(rawPhase * Math.PI * 10);
    ro = add3(ro, v3(sh, Math.abs(sh) * 0.5, 0));
  }

  // A custom set (spec.backdrops[name]) brings its own sky and floor.
  const custom = resolveCustomBackdrop(backdrop, specData);
  const theme = { ...(BACKDROP_THEMES[backdrop] || BACKDROP_THEMES.plains), ...(custom ? customBackdropEnv(custom) : {}) };
  if (custom && custom.light) theme.lightPreset = custom.light;
  const timeOfDay = String(shot.time || specData.time || "").toLowerCase();
  let lightPreset = camSpec.lightPreset || shot.lightPreset || (custom && custom.light) || theme.lightPreset;
  let skyMode = camSpec.skyMode || theme.skyMode;
  if (!camSpec.lightPreset && !shot.lightPreset && ["day", "plains", "village", "beach", "snowy"].some((k) => k === skyMode || k === backdrop)) {
    if (timeOfDay === "night") {
      lightPreset = "night";
      skyMode = "night";
    } else if (timeOfDay === "sunset" || timeOfDay === "dusk") {
      lightPreset = "sunset";
      skyMode = "sunset";
    } else if (timeOfDay === "noon" || timeOfDay === "day") {
      lightPreset = "noon";
    }
  }
  return {
    ro,
    ta,
    fov,
    roll: Number(camSpec.rollDeg || 0) * (Math.PI / 180),
    phase: rawPhase,
    skyMode,
    lightPreset,
    bgTop: camSpec.bgTop || theme.bgTop,
    bgBot: camSpec.bgBot || theme.bgBot,
    floorY: camSpec.floorY !== undefined ? camSpec.floorY : theme.floorY !== undefined ? theme.floorY : FLOOR_Y_EP,
    floorStyle: camSpec.floorStyle || theme.floorStyle,
    floorColor1: camSpec.floorColor1 || theme.floorColor1,
    pointLights: [...backdropPointLights(backdrop), ...(Array.isArray(specData.lights) ? specData.lights : []).map((L) => ({ pos: vecFromArr(L.pos, v3(0, 0.5, 0)), color: Array.isArray(L.color) ? L.color.map((c) => (c > 1.5 ? c / 255 : c)) : [1, 0.72, 0.38], intensity: Number(L.intensity ?? 1), radius: Number(L.radius ?? 1.6) }))]
  };
}

/**
 * Named voxel props (shot.props[] with a "type"). pos = [x, height above the floor, z].
 * block (texture), tnt (lit: flashes), chest (open: 0..1), crafting_table, diamond_ore (cracks
 * follow the shot when "mining": true), redstone_lamp, piston, lantern, torch, diamond / pickaxe
 * / sword / heart (spinning item sprites), smoke (puffs that grow through the shot).
 */
export const MC_PROP_TYPES = ["block", "tnt", "chest", "crafting_table", "diamond_ore", "diamond_block", "redstone_lamp", "piston", "lantern", "torch", "diamond", "pickaxe", "sword", "heart", "smoke"];
const PROP_BLOCK_TYPE = { tnt: "tnt-block", crafting_table: "crafting-table", diamond_ore: "diamond-ore", diamond_block: "diamond-block", redstone_lamp: "redstone-lamp", piston: "sticky-piston", chest: "chest-hinged" };

function propCenter(prop, phase) {
  const p0 = vecFromArr(prop.pos, v3(0, 0, 0.46));
  const p1 = prop.moveTo ? vecFromArr(prop.moveTo, p0) : p0;
  const win = Array.isArray(prop.moveWindow) ? prop.moveWindow : [0, 1];
  const u = smoothstep(0, 1, clamp((phase - Number(win[0] || 0)) / Math.max(0.05, Number(win[1] ?? 1) - Number(win[0] || 0)), 0, 1));
  return lerpVec(p0, p1, u);
}

function addMcProp(hit, p, prop = {}, phase = 0.5, tSec = 0, id = 94) {
  if (Array.isArray(prop.visiblePhase)) {
    const [a, b] = prop.visiblePhase;
    if (phase < a || phase > b) return;
  }
  const c = propCenter(prop, phase);
  const s0 = Number(prop.scale ?? 1);
  const s1 = Number(prop.scaleTo ?? s0);
  const scale = mix(s0, s1, phase);
  const t = String(prop.type || "block").toLowerCase();
  const yaw = (Number(prop.turn) || 0) * (Math.PI / 180);
  const floorAt = FLOOR_Y_EP + c.y;
  if (t === "block" || t === "blocks") {
    const tex = blockTextureName(prop.texture || prop.block) || "grass";
    const n = Array.isArray(prop.blocks) ? prop.blocks : [1, 1, 1];
    const hx = (Number(n[0]) || 1) * MHB * scale;
    const hy = (Number(n[1]) || 1) * MHB * scale;
    const hz = (Number(n[2]) || 1) * MHB * scale;
    addVoxelBox(hit, p, c.x, floorAt + hy, c.z, hx, hy, hz, tex, id, prop.color ? parseColor(prop.color, null) : null);
    return;
  }
  if (PROP_BLOCK_TYPE[t]) {
    const q = toModel(p);
    const sc = scale * (t === "chest" ? 1 : 1);
    const half = t === "chest" ? 0.225 + 0.09 : 0.36;
    const pos = toModel(v3(c.x, floorAt + (t === "chest" ? 0.31 * MC_SCALE * sc : half * MC_SCALE * sc), c.z));
    const lit = t === "tnt" && prop.lit ? Math.sin(tSec * Math.PI * 2 * 2.5) > 0 : false;
    const open = t === "chest" ? clamp(Number(prop.open ?? 0) * (prop.opening ? smoothstep(0.1, 0.7, phase) : 1), 0, 1) : 0;
    const res = evalMinecraftBlockSDF(q, {
      pos,
      yaw,
      scale: sc,
      type: PROP_BLOCK_TYPE[t],
      cracks: prop.mining ? smoothstep(0.05, 0.95, phase) : Number(prop.cracks) || 0,
      flashWhite: lit,
      lidAngle: open * 1.25,
      lit: prop.lit !== false,
      extend: prop.extend ?? (prop.pushing ? smoothstep(0.2, 0.6, phase) : 0.35)
    });
    hit.addModel(res, id);
    return;
  }
  if (t === "lantern") {
    hit.addModel(evalLanternSDF(toModel(p), toModel(v3(c.x, floorAt + 0.2 * scale, c.z)), 1.1 * scale), id);
    return;
  }
  if (t === "torch") {
    addTorch(hit, p, c.x, floorAt + 0.16 * scale, c.z);
    return;
  }
  if (t === "smoke") {
    const grow = mix(0.6, 1.4, smoothstep(0, 1, phase)) * scale;
    for (let k = 0; k < 3; k++) {
      const o = v3(Math.sin(k * 2.1) * 0.22 * grow, (0.2 + k * 0.16) * grow, Math.cos(k * 1.7) * 0.18 * grow);
      hit.addModel(evalVoxelSmokePuff(toModel(p), toModel(v3(c.x + o.x, floorAt + o.y, c.z + o.z)), (0.1 + k * 0.012) * grow), id);
    }
    return;
  }
  // Spinning item sprites (dropped items float and turn, as in the game).
  const sprite = t === "pickaxe" ? PICKAXE_SPRITE_16 : t === "sword" ? SWORD_SPRITE_16 : t === "heart" ? HEART_16 : DIAMOND_ITEM_16;
  const bob = Math.sin(tSec * Math.PI * 2 * 0.6) * 0.04;
  const spin = prop.spin === false ? yaw : yaw + tSec * 1.6;
  const q = rotY(sub3(toModel(p), toModel(v3(c.x, floorAt + 0.3 * scale + bob, c.z))), -spin);
  const res = evalVoxelSprite16x16(mul3(q, 1 / scale), sprite, 0.016, 0.014, t === "pickaxe" || t === "sword" ? "tool" : "item");
  hit.addModel({ ...res, d: res.d * scale, emissive: t === "diamond" ? 0.25 : 0.08 }, id);
}


export function computeEpisodeTimingPlan(specData = {}) {
  const shots = Array.isArray(specData.shots) && specData.shots.length > 0 ? specData.shots : [{}];
  // One timing rule for the renderer and the edit: edit_pipeline planShotDurations.
  const shotDurations = planShotDurations(specData);
  const totalDurationSec = shotDurations.reduce((a, b) => a + b, 0);

  let shotFrameCounts;
  if (specData.framesPerShot) {
    const baseFrames = clamp(Number(specData.framesPerShot), 4, 24);
    const avgSec = totalDurationSec / shots.length;
    shotFrameCounts = shotDurations.map((d) => Math.max(4, Math.round((d / avgSec) * baseFrames)));
  } else {
    const sampleFps = clamp(Number(specData.sampleFps) || (totalDurationSec > 20 ? 3.0 : 4.0), 2, 12);
    shotFrameCounts = shotDurations.map((d) => Math.max(4, Math.round(d * sampleFps)));
  }
  const totalFrames = shotFrameCounts.reduce((a, b) => a + b, 0);
  const inFps = Number((totalFrames / totalDurationSec).toFixed(4));
  return { shotDurations, totalDurationSec, shotFrameCounts, totalFrames, inFps };
}

function projectHeadToCardBubble(worldPos, cam) {
  const headAbove = v3(worldPos.x, worldPos.y + 1.08, worldPos.z);
  const fw = norm3(sub3(cam.ta, cam.ro));
  const rt = norm3(cross3(fw, v3(0, 1, 0)));
  const up = cross3(rt, fw);
  const rel = sub3(headAbove, cam.ro);
  const vz = Math.max(0.35, dot3(rel, fw));
  const fov = cam.fov || 1.82;
  const nx = (dot3(rel, rt) / vz) * fov;
  const ny = (dot3(rel, up) / vz) * fov;
  const aspect = 312 / 554;
  return {
    bubbleX: clamp(Math.round(6 + 312 * 0.5 * (1 + nx / aspect)), 78, 246),
    bubbleY: clamp(Math.round(6 + 554 * 0.5 * (1 - ny) - 22), 20, 124)
  };
}



// Named points of the built-in sets, for gaze targets and camera subjects ("ore", "door", ...).
const BACKDROP_LANDMARKS = {
  plains: { tree: [colX(-3), 1.2, -1.32], flowers: [-1.05, -0.6, -0.95], hill: [0, 0.2, -2.2] },
  cave: { ore: [colX(1), 0.9, -1.32], torch: [-0.95, 0.62, -1.26], wall: [0, 0.5, -1.32] },
  village: { door: [0, 0.02, -1.84], window: [1.76, 0.5, -1.84], lantern: [1.0, 0.28, -1.2], tree: [colX(4) + 0.5, 1.6, -2.6] },
  house: { window: [0, 1.34, -2.12], bookshelf: [-2.64, 0.2, -0.46], crafting_table: [2.2, 0.02, -1.1], chest: [1.3, -0.48, -1.25], lantern: [-1.6, 1.22, -1.2] },
  nether: { lava: [colX(-2), 0.4, -1.88], portal: [0, 0.6, -1.68] },
  end: { pillar: [-2.2, 1.6, -2.6], tower: [2.6, 2.4, -3.4] },
  beach: { sea: [0, -0.8, -4.0], sandcastle: [-2.4, -0.2, -0.9] },
  snowy: { tree: [colX(-3), 1.4, -1.4] }
};

function parseBodyAttitudeRad(att = "") {
  const s = String(att || "").toLowerCase();
  if (!s) return 0;
  const degMatch = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:deg|degrees?)/);
  const deg = degMatch ? Number(degMatch[1]) : 8;
  const rad = (deg * Math.PI) / 180;
  if (s.includes("lean-forward") || s.includes("forward-lean")) return rad;
  if (s.includes("recoil") || s.includes("lean-back")) return -rad;
  return 0;
}

function resolveStageTargetMap(shot = {}, specData = {}, actorMotById = new Map(), backdrop = "studio", cam = {}, phase = 0.5) {
  const map = new Map();
  map.set("camera", cam.ro || v3(0, 0.4, 3.2));
  map.set("viewer", cam.ro || v3(0, 0.4, 3.2));
  for (const [k, arr] of Object.entries(BACKDROP_LANDMARKS[backdrop] || {})) map.set(k, vecFromArr(arr));
  for (const st of specData.stageTargets || []) if (st?.id && Array.isArray(st.pos)) map.set(st.id, vecFromArr(st.pos));
  for (const pr of shot.props || []) {
    if (!pr) continue;
    const p0 = vecFromArr(pr.pos, v3(0, 0, 0.46));
    const p1 = pr.moveTo ? vecFromArr(pr.moveTo, p0) : p0;
    // Prop positions are heights above the floor; look at the middle of a block-sized prop.
    const c0 = lerpVec(p0, p1, smoothstep(0, 1, phase));
    const center = v3(c0.x, FLOOR_Y_EP + c0.y + 0.36 * Number(pr.scale ?? 1), c0.z);
    if (pr.id) map.set(pr.id, center);
    if (pr.type && !map.has(pr.type)) map.set(pr.type, center);
  }
  for (const [aid, mot] of actorMotById.entries()) map.set(aid, v3(mot.pos.x, mot.pos.y + (mot.headY ?? MC_HEAD_Y), mot.pos.z));
  return map;
}

/** Gaze (pupils + a small head turn toward the target) and hand-prop intents, episode convention. */
function applyActingAndInteractionToMotion(ac = {}, isLeadActor = false, baseMot = {}, shot = {}, targetMap = new Map(), phase = 0.5) {
  const mot = { ...baseMot, gazeX: 0, gazeY: 0, brows: ac.brows || "" };
  const perf = isLeadActor && shot.performance && typeof shot.performance === "object" ? shot.performance : null;
  if (!mot.brows && perf?.eyebrows) mot.brows = perf.eyebrows;
  if (perf?.bodyAttitude && ac.pose !== "slump" && ac.pose !== "faceplant") mot.waistPitch += parseBodyAttitudeRad(perf.bodyAttitude);

  const gazeObj = ac.gaze && typeof ac.gaze === "object" ? ac.gaze : null;
  const targetKey = gazeObj?.targetId || (typeof ac.gaze === "string" ? ac.gaze : "") || (isLeadActor ? perf?.gazeTarget || "" : "");
  const explicitTargetPos = gazeObj?.targetPos ? vecFromArr(gazeObj.targetPos) : null;
  if (gazeObj && (gazeObj.horizontal !== undefined || gazeObj.vertical !== undefined)) {
    mot.gazeX = clamp(Number(gazeObj.horizontal) || 0, -1, 1);
    mot.gazeY = clamp(Number(gazeObj.vertical) || 0, -1, 1);
  } else {
    const targetPos = explicitTargetPos || (targetKey && targetKey !== ac.castId && targetMap.has(targetKey) ? targetMap.get(targetKey) : null);
    if (targetPos) {
      const headWorld = v3(mot.pos.x, mot.pos.y + (mot.headY ?? MC_HEAD_Y), mot.pos.z);
      const localRel = rotY(sub3(targetPos, headWorld), -mot.yaw);
      const horiz = Math.max(0.25, fastHypot(localRel.x, Math.abs(localRel.z) + 0.35));
      mot.gazeX = clamp((localRel.x / horiz) * 1.15, -0.95, 0.95);
      mot.gazeY = clamp((localRel.y / horiz) * 0.72, -0.75, 0.75);
      if (ac.headYaw === undefined && ac.pose !== "head_turn") mot.headYaw += clamp(mot.gazeX * 0.16, -0.2, 0.2);
      if (ac.headPitch === undefined && ac.pose !== "faceplant") mot.headPitch += clamp(-mot.gazeY * 0.1, -0.14, 0.14);
    }
  }

  // Hand-prop intents (hold | present | clip | tap | slam | point | drop | receive).
  const inter = ac.interaction || (shot.interaction && typeof shot.interaction === "object" && (shot.interaction.actorId ? shot.interaction.actorId === ac.castId : isLeadActor) ? shot.interaction : null);
  if (inter && ac.pose !== "faceplant" && ac.pose !== "hang") {
    const hand = String(inter.hand || "right").toLowerCase();
    const intent = String(inter.intent || "hold").toLowerCase();
    let targetPitch = null;
    if (intent === "point") targetPitch = 1.18 + 0.06 * Math.sin(phase * Math.PI * 7) * smoothstep(0.15, 0.3, phase);
    else if (intent === "present") {
      // Lift the item into view with a little overshoot, then show it off.
      const up = smoothstep(0.03, 0.3, phase);
      targetPitch = mix(0.2, 1.08, up) + 0.14 * Math.sin(Math.PI * clamp((phase - 0.16) / 0.3, 0, 1)) + 0.04 * Math.sin(phase * Math.PI * 5) * up;
    } else if (intent === "hold" || intent === "receive") targetPitch = 1.04 + 0.04 * Math.sin(phase * Math.PI * 3);
    else if (intent === "clip" || intent === "tap") targetPitch = mix(1.3, 0.94, smoothstep(0.15, 0.75, phase));
    else if (intent === "slam") targetPitch = mix(2.0, 0.82, smoothstep(0.1, 0.7, phase));
    else if (intent === "drop") targetPitch = mix(1.16, 0.62, smoothstep(0.2, 0.8, phase));
    if (targetPitch !== null) {
      if (hand === "left" || hand === "both") mot.armLPitch = targetPitch;
      if (hand === "right" || hand === "both") mot.armRPitch = targetPitch;
    }
  }
  return mot;
}

function resolveSignatureActingPose(ce = {}, idx = 0) {
  const perf = ce.performanceDNA || {};
  const sig = `${perf.defaultTemperament || ""} ${perf.signatureGaze || ""} ${perf.actingMomentEn || ""}`.toLowerCase();
  if (sig.includes("deadpan") || sig.includes("unbothered")) {
    return { yaw: idx % 2 === 0 ? 0.22 : -0.22, armLPitch: 0.1, armRPitch: 0.9, expression: "deadpan", gazeX: 0.45, gazeY: 0 };
  }
  if (sig.includes("side-eye") || sig.includes("hesitat") || sig.includes("overconfident") || sig.includes("builder") || sig.includes("noob")) {
    return { yaw: 0.28, waistPitch: 0.1, armLPitch: 0.22, armRPitch: 1.12, expression: "shocked", gazeX: 0.72, gazeY: -0.22 };
  }
  return { yaw: 0.3, armLPitch: 0.12, armRPitch: 0.78, expression: ce.defaultFace || "smile", gazeX: 0.35, gazeY: 0 };
}


const LOOK_STYLE_KEYS = ["topStyle", "pantsStyle", "hairStyle", "hat", "pattern", "features"];

function mcCastTheme(c = {}) {
  const vis = c.visualDNA && typeof c.visualDNA === "object" ? c.visualDNA : {};
  const explicit = splitVariant(vis.theme3d || c.theme3d || c.skin || vis.skin || "").theme;
  return mapArchetypeToMc(vis.archetype || c.archetype || c.id, explicit, vis.rig || c.rig);
}

/** Looks of an episode's player cast, exactly as the renderer dresses them (null otherwise). */
export function resolveEpisodeLooks(specData = {}) {
  const castList = Array.isArray(specData.cast) ? specData.cast : [];
  const players = castList.map((c) => (mcCastTheme(c).rig === "player" ? c : null));
  return resolveCastLooks(players, {
    platform: "minecraft",
    seed: episodeLookSeed(specData),
    topOf: (i) => (players[i] ? (MC_PRESET_LOOKS[mcCastTheme(players[i]).theme] || MC_PRESET_LOOKS.steve).top : null)
  });
}

/** One line per dressed cast member, for shot lists and prompts. */
export function describeEpisodeLooks(specData = {}, lang = "zh") {
  const castList = Array.isArray(specData.cast) ? specData.cast : [];
  return resolveEpisodeLooks(specData)
    .map((e, i) => {
      if (!e) return null;
      const c = castList[i] || {};
      const who = c.name || c.id || `#${i + 1}`;
      if (e.look) return `${who}: ${describeLook(e.look, lang)}`;
      return lang === "zh" ? `${who}: 配色变体 ${e.variant}` : `${who}: colourway ${e.variant}`;
    })
    .filter(Boolean);
}

/**
 * A resolved look for a player: a generated skin (auto looks, or a look that names shapes) or a
 * recolour of the preset (colours only, or a "steve~2" colourway).
 */
function lookSkinFor(entry, theme) {
  if (!entry) return { skin: null, palette: null };
  const preset = MC_PRESET_LOOKS[theme] || MC_PRESET_LOOKS.steve;
  const basePx = theme === "alex" ? ALEX_PX : theme === "hoodie" ? HOODIE_PX : STEVE_PX;
  if (!entry.look) {
    const v = entry.variant;
    return { skin: null, palette: paletteOverrides({ shirt: colorway(basePx.T, v), pants: colorway(basePx.J, v) }) };
  }
  const L = entry.look;
  const given = L.given || [];
  if (entry.mode !== "auto" && !LOOK_STYLE_KEYS.some((k) => given.includes(k))) {
    return { skin: null, palette: paletteOverrides({ shirt: L.top, pants: L.pants, skin: L.skin, hair: L.hair, shoes: L.shoes, eyes: L.eyes }) };
  }
  let look = L;
  if (entry.mode !== "auto") {
    look = { ...preset };
    for (const k of given) if (L[k] !== undefined) look[k] = L[k];
    if (given.includes("hairStyle") && !given.includes("hat") && theme === "hoodie") look.hat = null;
  }
  // A suit is one colour top to bottom unless the trousers are named.
  if (look.topStyle === "suit" && !given.includes("pants")) look = { ...look, pants: look.top };
  const skin = buildLookSkin(look);
  if (look.hatColor) skin.hatColorSet = true;
  return { skin, palette: null };
}

export function buildDeclarativeEpisodeBuilder(specData = {}) {
  const rawCast = Array.isArray(specData.cast) && specData.cast.length > 0 ? specData.cast : [{ id: "steve", name: "Steve", archetype: "steve", rig: "player" }];
  // Free looks: "auto" themes get a generated skin, look text dresses a preset, "steve~2" recolours it.
  const castLooks = resolveEpisodeLooks({ ...specData, cast: rawCast });
  const castEntries = rawCast.map((c, idx) => {
    const vis = c.visualDNA && typeof c.visualDNA === "object" ? c.visualDNA : {};
    const { rig, theme } = mcCastTheme(c);
    const dressed = rig === "player" ? lookSkinFor(castLooks[idx], theme) : { skin: null, palette: null };
    const explicitPal = paletteOverrides(c.palette || vis.palette || c.colors || vis.colors);
    return {
      id: c.id || `cast_${idx}`,
      name: c.name || `Player ${idx + 1}`,
      rig,
      theme,
      skin: dressed.skin,
      palette: dressed.palette || explicitPal ? { ...(dressed.palette || {}), ...(explicitPal || {}) } : null,
      defaultFace: vis.face || c.face || "smile",
      holds: c.holds ?? vis.holds ?? null,
      performanceDNA: c.performanceDNA || {}
    };
  });
  const castMap = new Map(castEntries.map((c) => [c.id, c]));
  const primaryCast = castEntries[0];
  const shotsArr = Array.isArray(specData.shots) && specData.shots.length ? specData.shots : [{}];
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const motionStyle = resolveMotionStyle(specData);

  /**
   * phase = normalized shot time [0, 1] (eased one-shot actions and camera moves);
   * tSec  = seconds since the shot started (cycles, breathing, blinks, the acting layer).
   *         Defaults to phase * shot duration so stills and legacy callers stay consistent.
   */
  const foregroundCache = new Map();
  // Per shot: how far the spring arm pulls the lens in along the shot (sampled once, smoothed).
  const armCache = new Map();
  // Per shot: the one sightline swing (azimuth, elevation) that holds for the whole shot.
  const swingCache = new Map();
  const buildShotScene = (shotIdx, phase = 0.5, tSec = null, inner = false) => {
    const sIdx = clamp(shotIdx, 0, shotsArr.length - 1);
    const shot = shotsArr[sIdx] || {};
    const dur = shotDurations[sIdx] || 3;
    const tLocal = tSec === null || tSec === undefined ? phase * dur : Number(tSec);
    if (shot.cutToBlack) {
      const cam = { cutToBlack: true, ro: v3(0, 0.42, 3.3), ta: v3(0, 0.12, 0.08), fov: 1.82 };
      return { cam, aimPoint: cam.ta, focusPoints: [cam.ta], autoBubble: { bubbleX: 160, bubbleY: 36 }, actorWorld: [], sceneFn: () => new SceneHit() };
    }
    const backdrop = shot.backdrop || specData.backdrop || "plains";
    let cam = resolveDeclarativeCamera(shot, backdrop, phase, specData);
    const actors = Array.isArray(shot.actors) && shot.actors.length > 0 ? shot.actors : [{ castId: primaryCast.id, pos: [0, 0, 0], pose: "idle" }];
    // Free-form props (scene_kit: spec.assets, inline parts, voxel block parts) next to the named
    // voxel props; spec.dressing dresses every shot of the set; a custom set adds its own parts.
    const assetLib = specData.assets && typeof specData.assets === "object" ? specData.assets : {};
    const customSet = resolveCustomBackdrop(backdrop, specData);
    const allProps = [
      ...(Array.isArray(shot.props) ? shot.props : []),
      ...(Array.isArray(specData.dressing) ? specData.dressing.filter((d) => !d.backdrop || d.backdrop === backdrop) : []),
      ...(customSet ? customBackdropPlacements(customSet) : [])
    ];
    const props = allProps.filter((pr) => !isAssetPlacement(pr, assetLib));
    const assetInstances = allProps
      .filter((pr) => isAssetPlacement(pr, assetLib))
      .map((pr) => placeInstance(pr, assetLib, { phase, tSec: tLocal, floorY: -0.86, id: 97 }))
      .filter(Boolean);
    const blocks = Array.isArray(shot.blocks) ? shot.blocks : [];
    const castRig = (id) => (castMap.get(id) || primaryCast).rig;
    // The set without the cast: scenery, props, free-form assets and quick blocks.
    const addSet = (hit, p) => {
      if (!customSet) addMcBackdrop(hit, p, backdrop, phase);
      for (let i = 0; i < props.length; i++) addMcProp(hit, p, props[i], phase, tLocal, 94);
      for (const inst of assetInstances) evalInstance(hit, p.x, p.y, p.z, inst);
      // shot.blocks: quick block placements { pos: [x, h, z], texture, moveTo } (a block being placed or knocked away).
      for (const blk of blocks) {
        const b0 = vecFromArr(blk.pos, v3(0, 0, 0));
        const b1 = blk.moveTo ? vecFromArr(blk.moveTo, b0) : b0;
        const bc = lerpVec(b0, b1, smoothstep(0, 1, phase));
        const n = Array.isArray(blk.blocks) ? blk.blocks : [1, 1, 1];
        addVoxelBox(hit, p, bc.x, FLOOR_Y_EP + bc.y + (Number(n[1]) || 1) * MHB, bc.z, (Number(n[0]) || 1) * MHB, (Number(n[1]) || 1) * MHB, (Number(n[2]) || 1) * MHB, blockTextureName(blk.texture) || "cobblestone", 95);
      }
      return hit;
    };
    /**
     * Spring arm: the lens never sits inside the scenery or behind a wall. March from the aim point
     * back toward the camera through the set (the cast excluded). Scenery in the camera's half of
     * the arm means a move carried the lens into or behind a wall (a truck along a cave side, an
     * orbit past a column): the camera moves up in front of it, as a game's third-person camera
     * does. Scenery near the subject, such as a fence or a doorframe next to a player, is framing and stays.
     * camera.springArm: false opts out.
     */
    const springArm = (c) => {
      const to = sub3(c.ro, c.ta);
      const L = len3(to);
      if (!(L > 0.45)) return c;
      const dir = mul3(to, 1 / L);
      const at = (t) => addSet(new SceneHit(), add3(c.ta, mul3(dir, t))).d;
      let t = 0.05;
      // The aim point may sit inside a prop or on a wall: get clear of it first.
      for (let k = 0; k < 40 && t < L && at(t) <= 0.06; k++) t += 0.05;
      for (let k = 0; k < 160 && t < L; k++) {
        const d = at(t);
        if (d < 0.03) {
          if (t >= 0.45 * L) return { ...c, ro: add3(c.ta, mul3(dir, Math.max(0.4, t - 0.16))) };
          // Framing near the subject: step through it and keep looking.
          for (let j = 0; j < 80 && t < L && at(t) < 0.03; j++) t += 0.03;
          continue;
        }
        t += Math.max(d * 0.9, 0.02);
      }
      return c;
    };

    const shotCtx = { dur, speech: speakingWindows(shot, dur), motion: motionStyle, shot };
    const baseMotList = actors.map((ac, idx) => {
      const m = resolveActorMotionStyled(ac, phase, tLocal, shotCtx, idx);
      m.headY = RIG_HEAD_Y[castRig(ac.castId)] ?? MC_HEAD_Y;
      return m;
    });
    const actorMotById = new Map();
    actors.forEach((ac, idx) => {
      if (ac.castId) actorMotById.set(ac.castId, baseMotList[idx]);
    });

    // Film-grammar cameras (size / subject / angle / move / lens) are solved against the
    // actors' marks at this exact moment, so the framing follows the blocking.
    let aimPoint = cam.ta;
    const hiddenActors = new Set();
    /**
     * Steady coverage. When a body crosses between the lens and the subject, the rig swings the
     * camera around the subject. Decided frame by frame, that swing flips sides as a walker
     * passes someone and the camera pops. Instead one swing holds for the whole shot: the
     * dominant direction over the shot and the largest amount it needs.
     * inner calls: true (fg / arm sampling) use the steady swing, { occl: "frame" } the
     * per-frame rig, { occl: "off" } no sightline clearing at all.
     */
    const steadyCamera = (spec) => {
      const mode = inner && inner !== true ? inner.occl : "steady";
      if (!spec || typeof spec !== "object" || spec.clearSightline === false || spec.ots || spec.pov || mode === "frame") return spec;
      if (mode === "off") return { ...spec, clearSightline: false };
      if (!swingCache.has(sIdx)) {
        const azOf = (c) => Math.atan2(c.ro.x - c.ta.x, c.ro.z - c.ta.z);
        const elOf = (c) => Math.asin(clamp((c.ro.y - c.ta.y) / Math.max(1e-6, len3(sub3(c.ro, c.ta))), -1, 1));
        const samples = [0, 0.2, 0.4, 0.6, 0.8, 1].map((ph) => {
          const a = buildShotScene(sIdx, ph, ph * dur, { occl: "frame" }).cam;
          const b = buildShotScene(sIdx, ph, ph * dur, { occl: "off" }).cam;
          let dAz = azOf(a) - azOf(b);
          if (dAz > Math.PI) dAz -= 2 * Math.PI;
          if (dAz < -Math.PI) dAz += 2 * Math.PI;
          return { az: (dAz * 180) / Math.PI, el: ((elOf(a) - elOf(b)) * 180) / Math.PI };
        });
        const sign = Math.sign(samples.reduce((acc, x) => acc + x.az, 0)) || 1;
        swingCache.set(sIdx, { az: sign * Math.max(0, ...samples.map((x) => x.az * sign)), el: Math.max(0, ...samples.map((x) => x.el)) });
      }
      const sw = swingCache.get(sIdx);
      const out = { ...spec, clearSightline: false };
      if (Math.abs(sw.az) >= 0.5) out.azimuth = Number(spec.azimuth ?? (spec.side === "left" ? -24 : spec.side === "right" ? 24 : 0)) + sw.az;
      if (sw.el >= 0.5) out.elevation = Number(spec.elevation ?? (ANGLES[spec.angle] || ANGLES.eye).elev) + sw.el;
      return out;
    };
    // camera.hold: "end" composes the frame on where everyone ends the shot (an entrance walks
    // into a waiting frame); "start" on where they begin (an exit walks out of it).
    const heldMark = (id) => {
      const hold = shot.camera && shot.camera.hold;
      if (hold !== "end" && hold !== "start") return null;
      const ac0 = actors.find((a) => a.castId === id);
      const m0 = actorMotById.get(id);
      const p = ac0 && (hold === "end" ? ac0.toPos || ac0.pos : ac0.fromPos || ac0.pos);
      return Array.isArray(p) && m0 ? v3(Number(p[0]) || 0, m0.pos.y, Number(p[2]) || 0) : null;
    };
    if (isCinematicCamera(shot.camera)) {
      const staticTargets = resolveStageTargetMap(shot, specData, new Map(), backdrop, cam, phase);
      const rawSubj = shot.camera.subject;
      const subjIds = new Set((Array.isArray(rawSubj) ? rawSubj : [rawSubj]).filter((x) => typeof x === "string"));
      // Insert unit: an item or block insert is shot without players standing between the lens
      // and the subject ("keepActors": true keeps everyone in frame).
      const insertUnit = shot.camera.size === "insert" && !shot.camera.keepActors && subjIds.size > 0 && ![...subjIds].some((id) => actorMotById.has(String(id).split(":")[0]));
      const occluders =
        subjIds.size > 0 && !insertUnit
          ? actors.filter((ac) => ac.castId && !subjIds.has(ac.castId) && actorMotById.has(ac.castId)).map((ac) => heldMark(ac.castId) || actorMotById.get(ac.castId).pos)
          : [];
      const solved = solveCinematicCamera(
        steadyCamera(shot.camera),
        {
          floorY: cam.floorY,
          occluders,
          defaultSubjects: actors.map((ac) => ac.castId).filter(Boolean),
          resolveSubject: (id) => {
            // "alex:hand_r" / "alex:hand_l": the item held in that hand.
            const hm = typeof id === "string" ? id.match(/^(.+):(hand_[lr])$/) : null;
            if (hm && actorMotById.has(hm[1])) {
              const m = actorMotById.get(hm[1]);
              const lx = hm[2] === "hand_r" ? 0.33 : -0.33;
              const lz = 0.34;
              const yaw = Number(m.yaw) || 0;
              return { kind: "point", pos: v3(m.pos.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), m.pos.y - 0.02, m.pos.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)) };
            }
            if (actorMotById.has(id)) {
              const m = actorMotById.get(id);
              const mark = heldMark(id) || m.framePos || m.pos;
              // Someone who ends the shot lying down (faceplant forward, plank fall sideways) is
              // framed where the body lands, not on a standing head that is no longer there.
              const lying = (actors.find((a) => a.castId === id) || {}).pose;
              if (lying === "faceplant" || lying === "plank_fall") {
                const yaw = Number(m.yaw) || 0;
                const reach = 0.88;
                const dx = lying === "faceplant" ? Math.sin(yaw) * reach : -Math.cos(yaw) * reach;
                const dz = lying === "faceplant" ? Math.cos(yaw) * reach : Math.sin(yaw) * reach;
                return { kind: "point", pos: v3(mark.x + dx, FLOOR_Y_EP + 0.34, mark.z + dz), extentX: (Math.abs(dx) / reach) * 0.92 };
              }
              // Mobs are framed on their own heads (a creeper's face sits lower than a player's).
              const dy = (m.headY ?? MC_HEAD_Y) - 0.69;
              return { kind: "actor", pos: v3(mark.x, mark.y + dy, mark.z), yaw: m.yaw };
            }
            if (staticTargets.has(id)) return { kind: "point", pos: staticTargets.get(id) };
            return null;
          }
        },
        phase
      );
      cam = { ...cam, ro: solved.ro, ta: solved.ta, fov: solved.fov, roll: solved.roll };
      aimPoint = solved.aim;
      if (insertUnit) {
        const ax = solved.aim.x - solved.ro.x;
        const az = solved.aim.z - solved.ro.z;
        const len2 = ax * ax + az * az || 1;
        for (const [aid, mot] of actorMotById.entries()) {
          const u = clamp(((mot.pos.x - solved.ro.x) * ax + (mot.pos.z - solved.ro.z) * az) / len2, 0, 1);
          const dx = solved.ro.x + ax * u - mot.pos.x;
          const dz = solved.ro.z + az * u - mot.pos.z;
          // Between the lens and the subject, or standing next to it (an insert frames a block or
          // an item, so a neighbour shows up as a stray arm or a slab of torso at the edge).
          const nearPiece = fastHypot(mot.pos.x - solved.aim.x, mot.pos.z - solved.aim.z) < 1.0;
          if ((u < 0.97 && fastHypot(dx, dz) < 0.8) || nearPiece) hiddenActors.add(aid);
        }
      }
    }
    if (!inner && !(shot.camera && shot.camera.springArm === false)) {
      // The pull is eased over the shot: the camera starts to move in a little before the wall
      // and eases back out after it, instead of popping on the frame where it touches.
      if (!armCache.has(sIdx)) {
        const N = 24;
        const raw = [];
        for (let i = 0; i <= N; i++) {
          const c0 = buildShotScene(sIdx, i / N, (i / N) * dur, true).cam;
          const L0 = len3(sub3(c0.ro, c0.ta));
          raw.push(L0 > 1e-6 ? len3(sub3(springArm(c0).ro, c0.ta)) / L0 : 1);
        }
        const near = (arr, i, r) => arr.slice(Math.max(0, i - r), i + r + 1);
        const eroded = raw.map((_, i) => Math.min(...near(raw, i, 2)));
        armCache.set(sIdx, eroded.map((_, i) => near(eroded, i, 2).reduce((a, b) => a + b, 0) / near(eroded, i, 2).length));
      }
      const sm = armCache.get(sIdx);
      const x = clamp(phase, 0, 1) * (sm.length - 1);
      const i0 = Math.floor(x);
      const ratio = mix(sm[i0], sm[Math.min(sm.length - 1, i0 + 1)], x - i0);
      if (ratio < 0.999) cam = { ...cam, ro: add3(cam.ta, mul3(sub3(cam.ro, cam.ta), ratio)) };
      // Whatever the easing left, the lens still never ends up behind a wall.
      cam = springArm(cam);
    }
    const targetMap = resolveStageTargetMap(shot, specData, actorMotById, backdrop, cam, phase);

    // Focus for depth of field: the aim point and every subject stay sharp, and so does any other
    // player standing behind them (only the set falls off). "focus" / "focusTo" / "focusWindow"
    // on the camera rack between targets.
    const camObj = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
    const focusOf = (ref) => {
      if (Array.isArray(ref) && ref.length >= 3) return v3(Number(ref[0]) || 0, Number(ref[1]) || 0, Number(ref[2]) || 0);
      if (typeof ref !== "string") return null;
      return targetMap.get(ref) || targetMap.get(ref.split(":")[0]) || null;
    };
    let focusPoints = [aimPoint];
    if (camObj.focus !== undefined || camObj.focusTo !== undefined) {
      const fromPt = focusOf(camObj.focus) || aimPoint;
      const toPt = focusOf(camObj.focusTo);
      const win = Array.isArray(camObj.focusWindow) ? camObj.focusWindow : [0.35, 0.65];
      const w0 = clamp(Number(win[0]) || 0, 0, 1);
      const w1 = Math.max(w0 + 1e-3, clamp(Number(win[1]) || 1, 0, 1));
      focusPoints = [toPt ? lerpVec(fromPt, toPt, smoothstep(w0, w1, phase)) : fromPt];
    } else {
      const subjects = new Set();
      for (const s of Array.isArray(camObj.subject) ? camObj.subject : [camObj.subject]) if (typeof s === "string") subjects.add(s.split(":")[0]);
      if (subjects.size === 0) for (const ac of actors) if (ac.castId) subjects.add(ac.castId);
      for (const id of subjects) if (targetMap.has(id) && !hiddenActors.has(id)) focusPoints.push(targetMap.get(id));
      const axis = norm3(sub3(cam.ta, cam.ro));
      const depthOf = (p) => dot3(sub3(p, cam.ro), axis);
      const nearest = Math.min(...focusPoints.map(depthOf));
      for (const [aid] of actorMotById.entries()) {
        if (subjects.has(aid) || hiddenActors.has(aid) || !targetMap.has(aid)) continue;
        if (depthOf(targetMap.get(aid)) > nearest) focusPoints.push(targetMap.get(aid));
      }
    }

    // Foreground framing: camera.foreground puts a block close to the lens in a lower corner. It
    // is placed from the shot's mid-point camera and stays put in the set, so a moving camera
    // slides past it (parallax) and depth of field turns it into a soft shape that gives the
    // frame depth. true | "left" | "right" | { side, texture, distance, size }.
    let fgPiece = null;
    if (camObj.foreground && !inner) {
      if (!foregroundCache.has(sIdx)) {
        const fgSpec = typeof camObj.foreground === "object" ? camObj.foreground : { side: camObj.foreground };
        const mid = buildShotScene(sIdx, 0.5, dur * 0.5, true);
        const c = mid.cam;
        const f = norm3(sub3(c.ta, c.ro));
        const r = norm3(cross3(f, v3(0, 1, 0)));
        const u = cross3(r, f);
        // "left" / "right" pin the block; anything else ("auto") tries both lower corners and
        // keeps the first spot where the block covers no performer (checked on screen, in the
        // middle of the shot). With no free corner the shot plays without one.
        const d = clamp(Number(fgSpec.distance) || 0.85, 0.5, 1.8);
        const k = d / 0.85;
        const sz = clamp(Number(fgSpec.size) || 1, 0.4, 2.5) * k;
        const half = 0.12 * sz;
        const proj = (P) => {
          const rel = sub3(P, c.ro);
          const z = dot3(rel, f);
          return z > 0.05 ? { x: dot3(rel, r) / z, y: dot3(rel, u) / z, z } : null;
        };
        const bodies = (mid.actorWorld || [])
          .map((a) => {
            const feet = proj(v3(a.pos.x, FLOOR_Y_EP, a.pos.z));
            const head = proj(v3(a.pos.x, FLOOR_Y_EP + 1.78, a.pos.z));
            if (!feet || !head) return null;
            const w = 0.34 / feet.z;
            return { x0: Math.min(feet.x, head.x) - w, x1: Math.max(feet.x, head.x) + w, y0: Math.min(feet.y, head.y), y1: Math.max(feet.y, head.y) };
          })
          .filter(Boolean);
        const pinned = fgSpec.side === "left" ? -1 : fgSpec.side === "right" ? 1 : 0;
        const first = pinned || (sIdx % 2 === 0 ? 1 : -1);
        const spots = pinned ? [[pinned, 0.27, -0.4]] : [[first, 0.27, -0.4], [-first, 0.27, -0.4], [first, 0.36, -0.52], [-first, 0.36, -0.52]];
        let center = null;
        for (const [side, ox, oy] of spots) {
          const cand = add3(add3(add3(c.ro, mul3(f, d)), mul3(r, side * ox * k)), mul3(u, oy * k));
          const b = proj(cand);
          const hb = half / Math.max(0.05, b ? b.z : d);
          const hides = b && bodies.some((q) => b.x + hb > q.x0 && b.x - hb < q.x1 && b.y + hb > q.y0 && b.y - hb < q.y1);
          if (pinned || !hides) {
            center = cand;
            break;
          }
        }
        const setTex = { cave: "stone", nether: "netherrack", end: "end_stone", house: "oak_planks", beach: "sand", snowy: "snow", studio: "wool" }[backdrop] || "grass";
        foregroundCache.set(sIdx, center ? { center, half, texture: blockTextureName(fgSpec.texture) || setTex } : null);
      }
      fgPiece = foregroundCache.get(sIdx);
    }
    const resolvedActors = actors
      .map((ac, idx) => ({ ac, mot: applyActingAndInteractionToMotion(ac, idx === 0, baseMotList[idx], shot, targetMap, phase) }))
      .filter(({ ac }) => !hiddenActors.has(ac.castId));

    const leadMot = resolvedActors.length > 0 ? resolvedActors[0].mot : { pos: v3(0, 0, 0) };
    const autoBubble = projectHeadToCardBubble(leadMot.pos, cam);

    // One evaluator config per actor per frame (not per SDF sample), in model space.
    const actorCfgs = resolvedActors.map(({ ac, mot }, idx) => {
      const castDef = castMap.get(ac.castId) || primaryCast;
      const rig = ac.rig ? mapArchetypeToMc("", "", ac.rig).rig : castDef.rig;
      const mp = v3(mot.pos.x / MC_SCALE, mot.pos.y / MC_SCALE, mot.pos.z / MC_SCALE);
      const id = Math.min(12, idx + 1);
      if (rig === "creeper") {
        const fuse = ac.pose === "fuse" || ac.pose === "swell" || ac.fuse;
        return { rig, id, cfg: { pos: v3(mp.x, mp.y - 0.25, mp.z), yaw: mot.yaw, headYaw: mot.headYaw, swell: fuse ? 1 + 0.16 * smoothstep(0.1, 0.9, phase) : 1, flashWhite: fuse ? Math.sin(tLocal * Math.PI * 2 * (2 + 4 * phase)) > 0.2 : false } };
      }
      if (rig === "enderman") {
        return { rig, id, cfg: { pos: v3(mp.x, mp.y + 0.01, mp.z), yaw: mot.yaw, jawOpen: ac.pose === "scream" || ac.expression === "angry" || ac.jawOpen ? 1 : 0, carriesGrass: castDef.holds === "grass" || ac.holds === "grass" } };
      }
      if (rig === "axolotl") return { rig, id, cfg: { pos: v3(mp.x, mp.y - 0.547, mp.z), yaw: mot.yaw } };
      const pose = toMcPose(mot);
      // An item in hand: the shot's own (holds, or the director's handPropR), else the cast's.
      const held = ac.holds !== undefined ? ac.holds : ac.handPropR !== undefined && ac.handPropR !== null ? ac.handPropR : castDef.holds;
      return {
        rig,
        id,
        cfg: {
          ...pose,
          pos: mp,
          theme: ac.theme ? mapArchetypeToMc(ac.theme, ac.theme).theme : castDef.theme,
          palette: paletteOverrides(ac.palette) || castDef.palette,
          skin: ac.theme ? null : castDef.skin,
          expression: mot.expressionOverride || ac.expression || shot.expressionPrimary || castDef.defaultFace || "smile",
          heldItem: typeof held === "string" && ["pickaxe", "sword", "lantern", "tnt-mini", "torch", "diamond"].includes(held) ? held : "none",
          hurtTint: Boolean(ac.hurt) && phase < 0.35
        }
      };
    });
    const evalActor = (q, a) => (a.rig === "creeper" ? evalCreeperSDF(q, a.cfg) : a.rig === "enderman" ? evalEndermanSDF(q, a.cfg) : a.rig === "axolotl" ? evalAxolotlSDF(q, a.cfg) : evalMinecraftAvatarSDF(q, a.cfg));

    return {
      cam,
      aimPoint,
      focusPoints,
      autoBubble,
      actorWorld: resolvedActors.map(({ ac, mot }) => ({ castId: ac.castId, rig: castRig(ac.castId), pos: mot.pos, yaw: mot.yaw, headYaw: Number(mot.headYaw) || 0, headPitch: Number(mot.headPitch) || 0 })),
      sceneFn: (p) => {
        const hit = new SceneHit();
        const q = toModel(p);
        for (const a of actorCfgs) hit.addModel(evalActor(q, a), a.id);
        addSet(hit, p);
        if (fgPiece) addVoxelBox(hit, p, fgPiece.center.x, fgPiece.center.y, fgPiece.center.z, fgPiece.half, fgPiece.half, fgPiece.half, fgPiece.texture, 96);
        return hit;
      }
    };
  };

  return { primaryCast, castEntries, buildShotScene };
}

/**
 * Where each player's head lands in a W x H frame of a solved shot (a buildShotScene result):
 * [{ castId, x0, y0, x1, y1, share, visible, facing }], share being the head height as a share
 * of the frame height. Estimated from the camera and the standing head position.
 */
export function actorHeadBoxes(sc, W, H) {
  const fov = (sc.cam && sc.cam.fov) || 1.82;
  return (sc.actorWorld || []).map((a) => {
    const c = projectPoint(v3(a.pos.x, a.pos.y + (RIG_HEAD_Y[a.rig] ?? MC_HEAD_Y), a.pos.z), sc.cam, W, H);
    const faceYaw = (Number(a.yaw) || 0) + (Number(a.headYaw) || 0);
    const toCam = fastHypot(sc.cam.ro.x - a.pos.x, sc.cam.ro.z - a.pos.z) || 1;
    const facing = (Math.sin(faceYaw) * (sc.cam.ro.x - a.pos.x) + Math.cos(faceYaw) * (sc.cam.ro.z - a.pos.z)) / toCam;
    if (!(c.depth > 0.05)) return { castId: a.castId, x0: 0, y0: 0, x1: 0, y1: 0, share: 0, visible: false, facing };
    const k = ((fov / c.depth) * H) / 2;
    const hw = (RIG_HEAD_HALF[a.rig] ?? MC_HEAD_HALF) * k;
    const hh = hw;
    return { castId: a.castId, x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh, share: (2 * hh) / H, visible: c.x >= 0 && c.x <= W && c.y >= 0 && c.y <= H, facing };
  });
}



function profileOverridesFromArgv(argv) {
  const get = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && argv[idx + 1] ? argv[idx + 1] : undefined;
  };
  return { quality: get("--quality"), fps: get("--fps"), renderFps: get("--render-fps"), resolution: get("--resolution"), stopMotion: get("--stop-motion") };
}

/**
 * The episode's render profile. Episodes play every frame by default; a stop-motion episode
 * (look.stopMotion / --stop-motion) only renders the plates it shows: the plate rate follows the
 * stop-motion rate unless --render-fps or spec.renderFps says otherwise.
 */
export function resolveEpisodeProfile(specData = {}, overrides = {}) {
  const stop = resolveStopMotion(specData.look || {}, overrides.stopMotion);
  const o = { ...overrides };
  if (stop > 0 && !o.renderFps && !specData.renderFps) o.renderFps = stop;
  return { ...resolveQualityProfile(specData, o), stopMotion: stop };
}

/** Plate file name for shot s, plate k. */
function plateName(prefix, s, k) {
  return `${prefix}_s${String(s).padStart(3, "0")}_p${String(k).padStart(4, "0")}.png`;
}

// Bump when the renderer output changes so kept plates (--keep-tmp) are re-rendered.
const PLATE_RENDERER_VERSION = "1.5.0-voxel-director-plates";

// Spec keys only the edit stage reads (finish, captions, sound, publishing): re-grading,
// re-captioning or re-scoring reuses kept plates.
const EDIT_STAGE_SPEC_KEYS = ["style", "look", "audio", "captions", "captionSpeakers", "hookText", "platform", "platforms", "safeZone", "publish", "logline", "endTitle"];
const EDIT_STAGE_SHOT_KEYS = ["grade", "sfx", "sfxCue", "music", "titleCard", "slate", "bloom", "stickers"];
const EDIT_STAGE_CAMERA_KEYS = ["dof", "aperture", "focus", "focusTo", "focusWindow"];

function plateShotKey(shot = {}) {
  const rest = { ...shot };
  for (const key of EDIT_STAGE_SHOT_KEYS) delete rest[key];
  if (rest.camera && typeof rest.camera === "object") {
    rest.camera = { ...rest.camera };
    for (const key of EDIT_STAGE_CAMERA_KEYS) delete rest.camera[key];
  }
  if (Array.isArray(rest.dialogue)) {
    rest.dialogue = rest.dialogue.map((d) => {
      if (!d || typeof d !== "object") return d;
      const line = { ...d };
      for (const key of ["zh", "en", "text"]) if (typeof line[key] === "string") line[key] = stripEmphasis(line[key]);
      return line;
    });
  }
  return JSON.stringify(rest);
}

/**
 * Resumable renders reuse plates that already exist. A per-shot signature (renderer version,
 * profile, global spec, the shot and its predecessor, exact plate times) makes sure a kept plate
 * is only reused when it would render identically; stale shots are cleared.
 */
function syncPlateManifest(tmpRoot, prefix, specData, timeline, profile, extraDirs = []) {
  const manifestPath = path.join(tmpRoot, "plates_manifest.json");
  let prev = {};
  try {
    prev = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    prev = {};
  }
  const { shots: _ignored, ...globalSpec } = specData;
  for (const key of EDIT_STAGE_SPEC_KEYS) delete globalSpec[key];
  const globalKey = JSON.stringify({ v: PLATE_RENDERER_VERSION, W: profile.renderW, H: profile.renderH, steps: profile.maxSteps, aa: profile.aa, spec: globalSpec });
  const globalSig = crypto.createHash("sha1").update(globalKey).digest("hex");
  const next = { version: PLATE_RENDERER_VERSION, global: globalSig, shots: {} };
  const existing = fs.existsSync(tmpRoot) ? fs.readdirSync(tmpRoot) : [];
  let cleared = 0;
  const drop = (dir, f) => {
    const fp = path.join(dir, f);
    if (fs.existsSync(fp)) {
      fs.rmSync(fp, { force: true });
      cleared++;
    }
  };
  if (prev.global !== globalSig) {
    for (const f of existing) if (/^(turn_(front|3q|side)|cast_acting_\d+)\.png$/.test(f)) drop(tmpRoot, f);
    for (const dir of extraDirs) if (dir && fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith("_avatar.png")) drop(dir, f);
  }
  for (const e of timeline.shots) {
    const sig = crypto
      .createHash("sha1")
      .update(globalKey)
      .update(plateShotKey(specData.shots[e.index] || {}))
      .update(plateShotKey(specData.shots[e.index - 1] || {}))
      .update(e.plateTimes.map((t) => t.toFixed(5)).join(","))
      .digest("hex");
    next.shots[e.index] = sig;
    if (!prev.shots || prev.shots[e.index] !== sig) {
      if (existing.includes(`${prefix}_shot_${e.index}.png`)) drop(tmpRoot, `${prefix}_shot_${e.index}.png`);
      const stem = `${prefix}_s${String(e.index).padStart(3, "0")}_p`;
      for (const f of existing) {
        if (f.startsWith(stem) && f.endsWith(".png")) {
          fs.rmSync(path.join(tmpRoot, f), { force: true });
          cleared++;
        }
      }
    }
  }
  fs.writeFileSync(manifestPath, JSON.stringify(next, null, 2), "utf8");
  return cleared;
}

function readSpecFile(specPath) {
  return JSON.parse(fs.readFileSync(specPath, "utf8").replace(/^﻿/, ""));
}

function renderCustomSpecShard(specPath, rawDir, force, shardIdx, shardCount, outDir = "", overrides = {}) {
  const specData = readSpecFile(specPath);
  const { primaryCast, castEntries, buildShotScene } = buildDeclarativeEpisodeBuilder(specData);
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const profile = resolveEpisodeProfile(specData, overrides);
  const timeline = buildEditTimeline(specData, shotDurations, profile);
  const prefix = (specData.slug || path.basename(specPath, path.extname(specPath)) || "episode").replace(/[^a-z0-9_-]/gi, "_");

  fs.mkdirSync(rawDir, { recursive: true });
  const avatarsDir = outDir ? path.join(outDir, "avatars") : path.join(rawDir, "avatars");
  fs.mkdirSync(avatarsDir, { recursive: true });

  let taskCounter = 0;
  let rendered = 0;
  const writePngTo = (targetDir, name, w, h, computeFn) => {
    const myTask = taskCounter++;
    if (myTask % shardCount !== shardIdx) return;
    const outPath = path.join(targetDir, name);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) return;
    fs.writeFileSync(outPath, encodePNG(w, h, computeFn()));
    rendered++;
  };
  const writePng = (name, w, h, computeFn) => writePngTo(rawDir, name, w, h, computeFn);

  const studioCam = { ro: v3(0, 0.3, 3.3), ta: v3(0, 0.08, 0), fov: 1.95, lightPreset: "studio", skyMode: "studio", floorStyle: "wool_floor", floorColor1: [226, 230, 236] };
  const portraitCam = { ro: v3(0.1, 0.78, 1.5), ta: v3(0, 0.66, 0), fov: 2.0, lightPreset: "studio", skyMode: "studio", floorY: null };
  // A cast member alone on the studio set, posed in the episode convention.
  const soloScene = (ce, pose = {}) => {
    const mot = { pos: v3(0, 0, 0), yaw: 0, roll: 0, waistPitch: 0, headYaw: 0, headPitch: 0, armLPitch: 0.03, armRPitch: 0.05, legLPitch: 0, legRPitch: 0, ...pose };
    const q0 = (p) => toModel(p);
    if (ce.rig === "creeper") return (p) => new SceneHit().addModel(evalCreeperSDF(q0(p), { pos: v3(0, -0.25, 0), yaw: mot.yaw }), 1);
    if (ce.rig === "enderman") return (p) => new SceneHit().addModel(evalEndermanSDF(q0(p), { pos: v3(0, 0.01, 0), yaw: mot.yaw, carriesGrass: ce.holds === "grass" }), 1);
    if (ce.rig === "axolotl") return (p) => new SceneHit().addModel(evalAxolotlSDF(q0(p), { pos: v3(0, -0.547, 0), yaw: mot.yaw }), 1);
    const cfg = { ...toMcPose(mot), pos: v3(0, 0, 0), theme: ce.theme, palette: ce.palette, skin: ce.skin, expression: pose.expression || ce.defaultFace || "smile", heldItem: typeof ce.holds === "string" ? ce.holds : "none" };
    return (p) => new SceneHit().addModel(evalMinecraftAvatarSDF(q0(p), cfg), 1);
  };

  // 1. Turnaround (front / 3/4 / profile) of the lead.
  for (const [fname, yaw] of [["turn_front.png", 0.0], ["turn_3q.png", 0.68], ["turn_side.png", 1.52]]) {
    writePng(fname, 420, 520, () => renderEpisodeViewport(420, 520, soloScene(primaryCast, { yaw }), studioCam));
  }

  // 2. Cast acting sheet cells + 256x256 avatar crops.
  castEntries.forEach((ce, idx) => {
    const actPose = resolveSignatureActingPose(ce, idx);
    writePng(`cast_acting_${idx}.png`, 380, 460, () => renderEpisodeViewport(380, 460, soloScene(ce, actPose), studioCam));
    const safeId = String(ce.id || `cast_${idx}`).replace(/[^a-z0-9_-]/gi, "_");
    writePngTo(avatarsDir, `${safeId}_avatar.png`, 256, 256, () => renderEpisodeViewport(256, 256, soloScene(ce, { ...actPose, waistPitch: 0.05 }), portraitCam));
  });

  // 3. Storyboard keyframes (one still per shot at the beat's key moment).
  const shotCount = specData.shots.length;
  for (let s = 0; s < shotCount; s++) {
    writePng(`${prefix}_shot_${s}.png`, 360, 640, () => {
      const { cam, sceneFn } = buildShotScene(s, 0.55, 0.55 * (shotDurations[s] || 3));
      return renderEpisodeViewport(360, 640, sceneFn, { ...cam, adaptive: true });
    });
  }

  // 4. Animation plates on the edit timeline grid (handles included for transitions). The lens
  //    (depth of field) and the grade are applied in the edit, so plates carry depth and skip
  //    the viewport's own vignette.
  const total = timeline.shots.reduce((acc, e) => acc + e.plateCount, 0);
  const t0 = Date.now();
  for (const e of timeline.shots) {
    for (let k = 0; k < e.plateCount; k++) {
      const t = e.plateTimes[k];
      writePng(plateName(prefix, e.index, k), profile.renderW, profile.renderH, () => {
        const { cam, sceneFn } = buildShotScene(e.index, clamp(t / e.dur, 0, 1), t);
        return renderEpisodeViewport(profile.renderW, profile.renderH, sceneFn, {
          ...cam,
          maxSteps: Math.max(44, profile.maxSteps + 16),
          aaMode: profile.aa ? "adaptive" : "fast",
          adaptive: profile.adaptive !== false,
          vignette: false,
          depthAlpha: true
        });
      });
      if (rendered > 0 && rendered % 24 === 0 && taskCounter % shardCount === shardIdx) {
        const mine = Math.ceil(total / shardCount);
        const el = (Date.now() - t0) / 1000;
        console.log(`[shard ${shardIdx + 1}/${shardCount}] ${rendered}/${mine} images · ${(el / rendered).toFixed(1)}s each`);
      }
    }
  }
}

/** Write the review-friendly edit decision list next to the deliverables. */
function writeEditDecisionList(outDir, specData, timeline, profile) {
  const shots = specData.shots || [];
  const edl = {
    title: specData.titleZh || specData.titleEn || specData.slug || "episode",
    durationSec: Number(timeline.totalSec.toFixed(3)),
    fps: profile.fps,
    stopMotion: profile.stopMotion ? `${profile.stopMotion} pictures/s` : "every frame",
    render: { quality: profile.name, plates: `${profile.renderW}x${profile.renderH}@${profile.renderFps}fps`, delivery: `${profile.outW}x${profile.outH}@${profile.fps}fps` },
    shots: timeline.shots.map((e) => {
      const sh = shots[e.index] || {};
      return {
        shot: e.index + 1,
        start: Number(e.start.toFixed(3)),
        end: Number(e.end.toFixed(3)),
        duration: Number(e.dur.toFixed(3)),
        transitionIn: e.transIn,
        role: sh.role || sh.beat || "",
        camera: isCinematicCamera(sh.camera) ? describeCamera(sh.camera, "en") : sh.cameraEn || (sh.camera && sh.camera.preset) || "",
        cameraZh: isCinematicCamera(sh.camera) ? describeCamera(sh.camera, "zh") : sh.cameraZh || "",
        grade: sh.grade || (specData.look && specData.look.grade) || "",
        dialogue: (sh.dialogue || []).map((d) => ({ speaker: d.speaker, zh: d.zh === undefined ? undefined : stripEmphasis(d.zh), en: d.en === undefined ? undefined : stripEmphasis(d.en) })),
        plates: e.plateCount
      };
    })
  };
  fs.writeFileSync(path.join(outDir, "edit_decision_list.json"), JSON.stringify(edl, null, 2), "utf8");
  return edl;
}




/** Shot keyframes (shot_NN.png), a storyboard contact sheet and the cast turnaround, via ffmpeg. */
function composeEpisodeBoards(specData, slug, tmpRoot, outDir) {
  const shots = specData.shots || [];
  const frames = [];
  shots.forEach((_, idx) => {
    const src = path.join(tmpRoot, `${slug}_shot_${idx}.png`);
    if (!fs.existsSync(src)) return;
    const dst = path.join(outDir, `shot_${String(idx + 1).padStart(2, "0")}.png`);
    fs.copyFileSync(src, dst);
    frames.push(dst);
  });
  if (!hasFfmpeg() || process.argv.includes("--no-boards")) return;
  const run = (args) => {
    try {
      execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  };
  if (frames.length) {
    const cols = Math.min(4, frames.length);
    const rows = Math.ceil(frames.length / cols);
    const seqDir = path.join(tmpRoot, "board_seq");
    fs.mkdirSync(seqDir, { recursive: true });
    frames.forEach((f, i) => fs.copyFileSync(f, path.join(seqDir, `f${String(i).padStart(3, "0")}.png`)));
    run(["-i", path.join(seqDir, "f%03d.png"), "-vf", `tile=${cols}x${rows}:padding=8:margin=8:color=0xF2F4F7`, "-frames:v", "1", path.join(outDir, "storyboard_sheet.png")]);
  }
  const turns = ["turn_front.png", "turn_3q.png", "turn_side.png"].map((f) => path.join(tmpRoot, f)).filter((f) => fs.existsSync(f));
  if (turns.length === 3) {
    run([...turns.flatMap((f) => ["-i", f]), "-filter_complex", "[0][1][2]hstack=inputs=3", "-frames:v", "1", path.join(outDir, "turnaround_sheet.png")]);
  }
  const acting = (specData.cast || []).map((_, i) => path.join(tmpRoot, `cast_acting_${i}.png`)).filter((f) => fs.existsSync(f));
  if (acting.length > 1) run([...acting.flatMap((f) => ["-i", f]), "-filter_complex", `hstack=inputs=${acting.length}`, "-frames:v", "1", path.join(outDir, "cast_acting_sheet.png")]);
  else if (acting.length === 1) fs.copyFileSync(acting[0], path.join(outDir, "cast_acting_sheet.png"));
}

const EPISODE_HELP = `Usage:
  node scripts/render_preview.mjs --spec <episode.json> --out-dir <dir> [options]
  node scripts/render_preview.mjs [--force] [--loops-only]      (showcase boards and loops)

Episode options:
  --quality draft|standard|high   plate size, anti-aliasing and ray steps (default standard)
  --style cinematic|fuzzy|clear   cinematic: depth of field on every shot, glow, film curve, grain
  --stop-motion off|twos|<n>      hold pictures (default off: every frame; twos = 12 a second)
  --motion smooth|bounce          bounce adds squash, overshoot and settle to moves (default smooth)
  --fps <n> --render-fps <n> --resolution <WxH>
  --workers <n>                   parallel plate renderers (default min(8, cores - 1))
  --force                         re-render every plate (plates are cached by shot)
  --keep-tmp --no-gif --no-boards --music <file> --platform <name> --encoder <name>`;

/** The --spec pipeline: plates (sharded), boards, captions, soundtrack, finish, MP4 and GIF. */
async function runEpisodeSpec(getArg) {
  const specArg = getArg("--spec");
  const outDirArg = getArg("--out-dir");
  const force = process.argv.includes("--force");
  const shardArg = getArg("--shard");
  const absSpec = path.resolve(specArg);
  if (!fs.existsSync(absSpec)) {
    console.error(`ERROR: Spec file not found: ${absSpec}`);
    process.exit(1);
  }
  const specData = readSpecFile(absSpec);
  if (!Array.isArray(specData.shots) || specData.shots.length === 0) {
    console.error("ERROR: Spec file must contain a non-empty shots[] array");
    process.exit(1);
  }
  if (getArg("--motion")) specData.motion = getArg("--motion");
  const overrides = profileOverridesFromArgv(process.argv);
  const outDir = outDirArg ? path.resolve(outDirArg) : path.join(path.dirname(absSpec), "assets");
  const tmpRoot = getArg("--raw-dir") ? path.resolve(getArg("--raw-dir")) : path.join(outDir, ".render_tmp");
  if (shardArg) {
    const [sIdx, sTotal] = shardArg.split("/").map(Number);
    renderCustomSpecShard(absSpec, tmpRoot, force, sIdx, sTotal, outDir, overrides);
    process.exit(0);
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(tmpRoot, { recursive: true });

  const slug = (specData.slug || path.basename(absSpec, path.extname(absSpec))).replace(/[^a-z0-9_-]/gi, "_");
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const profile = resolveEpisodeProfile(specData, overrides);
  const timeline = buildEditTimeline(specData, shotDurations, profile);
  const plateTotal = timeline.shots.reduce((acc, e) => acc + e.plateCount, 0);
  const workers = clamp(Number(getArg("--workers")) || Math.min(8, Math.max(1, os.cpus().length - 1)), 1, 16);
  const stale = syncPlateManifest(tmpRoot, slug, specData, timeline, profile, [path.join(outDir, "avatars")]);
  if (stale > 0) console.log(`Cleared ${stale} stale plates / keyframes (spec, profile or renderer changed)`);
  console.log(
    `Rendering "${slug}": ${timeline.shots.length} shots, ${timeline.totalSec.toFixed(1)}s, ${plateTotal} plates ` +
      `(${profile.renderW}x${profile.renderH} @ ${profile.renderFps}fps) -> ${profile.outW}x${profile.outH} @ ${profile.fps}fps, ` +
      `${profile.stopMotion ? `stop motion ${profile.stopMotion}/s` : "every frame"}, motion ${resolveMotionStyle(specData)}, ${workers} workers [${profile.name}]`
  );
  const renderStart = Date.now();
  const passthrough = [];
  for (const flag of ["--quality", "--fps", "--render-fps", "--resolution", "--motion", "--stop-motion"]) {
    if (getArg(flag)) passthrough.push(flag, getArg(flag));
  }
  await Promise.all(
    Array.from({ length: workers }, (_, i) => new Promise((resolve, reject) => {
      const args = [process.argv[1], "--spec", absSpec, "--out-dir", outDir, "--raw-dir", tmpRoot, "--shard", `${i}/${workers}`, ...passthrough];
      if (force) args.push("--force");
      const child = spawn(process.execPath, args, { stdio: "inherit" });
      child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Custom shard ${i} exited ${code}`))));
    }))
  );
  console.log(`Plates rendered in ${((Date.now() - renderStart) / 60000).toFixed(1)} min`);

  const { buildShotScene } = buildDeclarativeEpisodeBuilder(specData);
  // Boards: keyframes as shot_NN.png, a storyboard contact sheet and a turnaround strip (ffmpeg).
  composeEpisodeBoards(specData, slug, tmpRoot, outDir);
  writeEditDecisionList(outDir, specData, timeline, profile);
  if (!hasFfmpeg()) {
    console.warn("WARN: ffmpeg not found on PATH: plates and boards are rendered, but the MP4 edit was skipped.");
    process.exit(0);
  }

  // Edit: soundtrack + captions + composited frames (lens, grade, stop-motion holds) -> MP4.
  const cameraAt = (s, phase, t) => {
    const sc = buildShotScene(s, phase, t);
    return { cam: sc.cam, aimPoint: sc.aimPoint, focusPoints: sc.focusPoints };
  };
  const platformArg = getArg("--platform");
  const headAnchor = (s, castId, phase) => {
    const sc = buildShotScene(s, phase);
    const who = sc.actorWorld.find((a) => a.castId === castId) || sc.actorWorld[0];
    if (!who) return null;
    return projectPoint(v3(who.pos.x, who.pos.y + 1.0, who.pos.z), sc.cam, profile.outW, profile.outH);
  };
  const nameOf = new Map((specData.cast || []).map((c) => [c.id, c.displayName || c.name || c.id]));
  const assName = `${slug}.ass`;
  fs.writeFileSync(
    path.join(tmpRoot, assName),
    buildAssSubtitles(specData, timeline, { outW: profile.outW, outH: profile.outH, headAnchor, platform: platformArg, speakerLabel: specData.captionSpeakers ? (id) => nameOf.get(id) || id : null }),
    "utf8"
  );
  fs.copyFileSync(path.join(tmpRoot, assName), path.join(outDir, `${slug}.subtitles.ass`));
  const wavName = `${slug}_audio.wav`;
  fs.writeFileSync(path.join(tmpRoot, wavName), buildSoundtrack(specData, timeline, { baseDir: path.dirname(absSpec) }));
  const style = resolveEpisodeStyle(specData, getArg("--style"));
  const finish = prepareFinish(resolveFinish(specData, style, { stopMotion: overrides.stopMotion }), tmpRoot, slug);
  const frameSource = createFrameSource({
    timeline,
    spec: specData,
    W: profile.renderW,
    H: profile.renderH,
    platePath: (s, k) => path.join(tmpRoot, plateName(slug, s, k)),
    cameraAt,
    style,
    finish,
    depthPlates: true
  });
  const mp4Path = path.join(outDir, `${slug}.mp4`);
  const musicArg = getArg("--music") || (specData.audio && specData.audio.music ? path.resolve(path.dirname(absSpec), specData.audio.music) : null);
  const finishNote = [finish.film ? `film ${finish.film}` : "", finish.dof > 0 ? `f/${finish.aperture}` : "", finish.bloom > 0 ? "bloom" : "", finish.grain > 0 ? "grain" : "", finish.stopMotion ? `on ${24 / finish.stopMotion === 2 ? "twos" : `${finish.stopMotion}/s`}` : ""].filter(Boolean).join(", ");
  console.log(`Editing ${Math.round(timeline.totalSec * profile.fps)} frames -> ${mp4Path} [style ${style}${finishNote ? `: ${finishNote}` : ""}]`);
  await encodeEpisode({
    frameSource,
    timeline,
    W: profile.renderW,
    H: profile.renderH,
    profile,
    workDir: tmpRoot,
    assName,
    wavName,
    mp4Path,
    style,
    finish,
    encoder: getArg("--encoder"),
    musicFile: musicArg,
    musicVolume: specData.audio && specData.audio.musicVolume,
    loudness: specData.audio && specData.audio.loudness,
    onProgress: (f, n, ms) => {
      if (f > 0) console.log(`  edit ${f}/${n} frames (${(((ms / f) * (n - f)) / 1000).toFixed(0)}s left)`);
    }
  });
  if (!process.argv.includes("--no-gif")) {
    try {
      makePreviewGif(mp4Path, path.join(outDir, `${slug}.gif`), { maxSec: timeline.totalSec > 20 ? 12 : 20 });
    } catch (err) {
      console.warn(`WARN: preview GIF failed: ${err.message}`);
    }
  }
  if (!process.argv.includes("--keep-tmp")) fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log(`Rendered voxel episode: ${mp4Path} (${timeline.totalSec.toFixed(1)}s, total ${((Date.now() - renderStart) / 60000).toFixed(1)} min)`);
  process.exit(0);
}


if (!isMainThread && workerData) {
  const { tmpDir, indices } = workerData;
  const tasks = buildRenderTasks();
  for (const idx of indices) {
    const t = tasks[idx];
    const buf = t.run();
    fs.writeFileSync(path.join(tmpDir, t.name), encodePNG(t.w, t.h, buf));
  }
  parentPort?.postMessage("done");
} else {
  const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
  const getArg = (flag) => {
    const idx = process.argv.indexOf(flag);
    return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
  };
  if (isMain && (process.argv.includes("--help") || process.argv.includes("-h"))) {
    console.log(EPISODE_HELP);
    process.exit(0);
  }
  if (isMain && getArg("--spec")) {
    await runEpisodeSpec(getArg);
  } else if (isMain) {
    const force = process.argv.includes("--force");
    const loopsOnly = process.argv.includes("--loops-only");
    const rawDir = path.join(ROOT, "tmp", "raw_panels");
    console.log("Rendering 3D Minecraft voxel panels across worker threads...");
    await renderRawPanelSetParallel(rawDir, force, loopsOnly ? "objloop_" : "");
    const manifest = buildBoardsManifest(rawDir);
    manifest.loopsOnly = loopsOnly;
    const manifestPath = path.join(ROOT, "tmp", "boards_manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log("Composing animated loops, hero reel, showcase boards, GIFs, and MP4s...");
    execFileSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "compose_boards.ps1"), "-ManifestPath", manifestPath],
      { stdio: "inherit" }
    );
  }
}
