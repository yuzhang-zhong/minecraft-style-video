#!/usr/bin/env node
/**
 * drift_check.mjs
 * Zero-dependency rule-based linter and rescue rewriter for Minecraft-style AI video prompts.
 * Flags human fingers, smooth/round non-voxel tools, blurry bilinear textures,
 * Roblox cylinder / Lego stud contamination, action overload, and rubbery limb deformation.
 *
 * Episode specs (--spec episode.json, from director.mjs) get three more gates:
 *   6. Cinematic grammar (film-grammar cameras: coverage, axis, jump cuts, pacing, hook)
 *   7. Shareability (advisory: hook, payoff, cover frame, caption load)
 *   8. Story arc (advisory: rise and fall, first trouble, the first second's motion)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_ENGINE, engineHelpList, engineTag, resolveEngine } from "./engines.mjs";
import { SHOT_SIZE_ORDER, isCinematicCamera } from "./cinema_rig.mjs";
import { readingSeconds, resolveQualityProfile, stripEmphasis } from "./edit_pipeline.mjs";
import { analyzeStoryArc } from "./story_arc.mjs";
import { measureOpeningMotion } from "./render_preview.mjs";

const ISSUE_PATCHES = {
  "human-fingers": {
    titleZh: "长出人类五指 (Human Finger Growth)",
    fixEn:
      "fingerless and clawless flat 4x4 square pixel-block hand ends on 4x12x4 rectangular prism arms, zero human fingers, no knuckles",
    fixZh:
      "末端为4x4平头正方形像素截面的长方体手臂，严禁长出人类五指或手部关节"
  },
  "smooth-tools": {
    titleZh: "钻石剑/镐变成圆滑金属棍或写实刀刃 (Smooth Non-Voxel Tool Drift)",
    fixEn:
      "holding an extruded 16x16x1 3D pixel-art Minecraft tool with stepped 90-degree staircase voxel edges at a 45-degree angle, no smooth cylindrical metal rod or curved blade",
    fixZh:
      "握持16x16x1像素挤出厚度的锯齿直角立体像素工具（阶梯状90度像素边缘，严禁圆棍镐柄或平滑弧形金属剑刃）"
  },
  "blurry-texels": {
    titleZh: "16x16像素方格被涂抹成模糊渐变或泥塑 (Blurry Bilinear Texture Smudge)",
    fixEn:
      "crisp unfiltered 16x16 nearest-neighbor pixel-art block textures, sharp pixel grid edges, zero bilinear blur, no smooth clay gradients",
    fixZh:
      "清晰无模糊的16x16邻近采样像素网格贴图，像素色块边界分明，严禁双线性插值模糊或光滑泥塑渐变"
  },
  "roblox-lego-drift": {
    titleZh: "串味成Roblox圆桶头或乐高头顶圆粒/C型爪 (Roblox Cylinder / Lego Stud Drift)",
    fixEn:
      "sharp 90-degree 1:1:1 cubic 8x8x8 Minecraft head with studless flat top and +0.5px 3D outer hair layer, no Roblox cylindrical barrel head, no Lego top studs or C-shaped claw hooks",
    fixZh:
      "90度锋利直角1:1:1的8x8x8像素正方体头部（平顶无颗粒+0.5px悬浮3D立体刘海层），严禁Roblox桶状圆柱头、乐高头顶圆凸粒或乐高C型夹爪手"
  },
  "face-morph": {
    titleZh: "8x8像素平面脸凸起长出真人鼻子/嘴唇 (3D Human Face Morphing)",
    fixEn:
      "flat 8x8 nearest-neighbor pixel face with Fresh Animations 2x1 sliding pixel eyes and floating 2x1 pixel eyebrows, zero 3D protruding human nose",
    fixZh:
      "纯平8x8邻近像素五官贴图（2x1可动像素眼与2x1悬浮像素眉毛），零3D鼻子凸起，无真实人类面部骨骼"
  },
  "noodle-limbs": {
    titleZh: "4x12x4方柱四肢像面条一样软化弯曲 (Rubbery Noodle Limbs)",
    fixEn:
      "rigid 4x12x4 rectangular prism arms and legs with mechanical shoulder/hip pivots and clean 90-degree blocky bends, no rubbery limb deformation",
    fixZh:
      "刚性4x12x4长方体方柱四肢，仅在肩髋转轴摆动或做利落90度方块折弯，严禁橡胶面条状弯曲"
  },
  "outfit-drift": {
    titleZh: "切镜头后外层皮肤或方块纹理变形 (Cross-Shot Pixel & Skin Drift)",
    fixEn:
      "Switch from raw T2V to First-Frame I2V anchored by a 3-view 64x64 skin turnaround sheet and isometric block card",
    fixZh:
      "从纯文生视频(T2V)切换为首帧图生视频(I2V)，先用角色三视图与16x16x16方块设定卡固定首帧"
  },
  "overload": {
    titleZh: "单镜头动作过多导致穿模卡死 (Single-Clip Action Overload)",
    fixEn:
      "Split sequential verbs so each 4-5s video clip executes only ONE primary voxel action and ONE camera move",
    fixZh:
      "遵循单镜头单动作铁律：将多个连续动词拆分为独立的3.5~4秒分镜，每镜只保留1个核心动作"
  }
};

function printHelp() {
  console.log(`Usage: node scripts/drift_check.mjs --prompt "<prompt text>" [options]

Run deterministic PASS/WARN/FAIL checks on a Minecraft-style AI video prompt and output a rescued rewrite.

Episode specs:
  node scripts/drift_check.mjs --spec <episode.json> [--lang zh|en] [--json] [--out <file>]
  Runs gate 6 (cinematic grammar), gate 7 (shareability, advisory) and gate 8 (story arc,
  advisory) on a director episode spec.

Options:
  --prompt <text>    Draft prompt to inspect (required unless --issue is given)
  --engine <id>      Target engine: ${engineHelpList()} (default: ${DEFAULT_ENGINE})
  --mode <id>        Workflow mode: i2v | t2v (default: i2v)
  --issue <code>     Optional observed failure code: human-fingers | smooth-tools |
                     blurry-texels | roblox-lego-drift | face-morph | noodle-limbs |
                     outfit-drift | overload
  --lang <code>      Output language: en | zh | zh-tw | ja | ko | es | fr | de | pt | ru | zh-en (default: en)
  --json             Output structured JSON
  --help             Show this help message`);
}

const SUPPORTED_LANGS = new Set(["en", "zh", "zh-tw", "ja", "ko", "es", "fr", "de", "pt", "ru", "zh-en"]);

function normalizeLang(code = "en") {
  const clean = String(code || "en").toLowerCase().trim();
  if (clean === "zh-cn") return "zh";
  if (clean === "pt-br") return "pt";
  return SUPPORTED_LANGS.has(clean) ? clean : "en";
}

const DRIFT_HEADERS = {
  en: "Minecraft Prompt Anti-Drift Report",
  zh: "Minecraft 提示词防串味体检报告",
  "zh-tw": "Minecraft 提示詞防串味體檢報告",
  ja: "Minecraft プロンプト崩れ検査レポート",
  ko: "Minecraft 프롬프트 왜곡 점검 리포트",
  es: "Informe Anti-Deriva de Prompt Minecraft",
  fr: "Rapport Anti-Dérive du Prompt Minecraft",
  de: "Minecraft-Prompt-Drift-Prüfbericht",
  pt: "Relatório Anti-Desvio de Prompt Minecraft",
  ru: "Отчёт проверки промпта Minecraft на искажения",
  "zh-en": "Minecraft Prompt Anti-Drift Report / 防串味报告"
};

export function parseArgs(argv) {
  const opts = {
    prompt: "",
    engine: DEFAULT_ENGINE,
    mode: "i2v",
    issue: "",
    lang: "en",
    json: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--prompt" && argv[i + 1]) opts.prompt = argv[++i];
    else if (arg === "--engine" && argv[i + 1]) opts.engine = argv[++i];
    else if (arg === "--mode" && argv[i + 1]) opts.mode = argv[++i].toLowerCase();
    else if (arg === "--issue" && argv[i + 1]) opts.issue = argv[++i].toLowerCase();
    else if (arg === "--lang" && argv[i + 1]) opts.lang = normalizeLang(argv[++i]);
    else if ((arg === "--spec" || arg === "--pack") && argv[i + 1]) opts.spec = argv[++i];
    else if (arg === "--out" && argv[i + 1]) opts.out = argv[++i];
  }
  return opts;
}

export function inspectPrompt(rawOpts = {}) {
  const prompt = (rawOpts.prompt || "").trim();
  const lower = prompt.toLowerCase();
  const mode = rawOpts.mode === "t2v" ? "t2v" : "i2v";
  const { id: engine } = resolveEngine(rawOpts.engine);
  const issue = rawOpts.issue && ISSUE_PATCHES[rawOpts.issue] ? rawOpts.issue : "";

  const checks = [];

  // 1. Hand & Extruded 16x16x1 Tool Geometry Gate
  const hasSquareHandLock =
    /flat.*4x4|flat.*3x4|square.*hand|4x12x4.*arm|3x12x4.*arm|fingerless.*square|平头正方形|平头方手|4x4平头/.test(lower);
  const mentionsRiskyHands =
    /\b(fingers|five fingers|human hands|手指|五指)\b/.test(lower) &&
    !/no human fingers|zero human fingers|fingerless|无人类五指|严禁.*手指/.test(lower);
  const mentionsSmoothTool =
    /\b(round metal|smooth sword|cylindrical rod|realistic blade|圆棍|圆滑金属)\b/.test(lower) &&
    !/no smooth|never a smooth|严禁圆/.test(lower);
  const mentionsToolWithoutExtrusion =
    /\b(sword|pickaxe|axe|shovel|torch|钻石剑|钻石镐|火把)\b/.test(lower) &&
    !/16x16x1|2x10x2|extruded|stepped|像素挤出|锯齿像素/.test(lower);

  if (mentionsRiskyHands || mentionsSmoothTool || issue === "human-fingers" || issue === "smooth-tools") {
    checks.push({
      gate: "Hand & Extruded Tool Lock / 平头方手与16x16x1像素道具锁",
      status: "FAIL",
      reasonEn:
        "Prompt triggers human fingers or smooth non-voxel tools without locking `flat 4x4 square pixel-block hand ends` and `extruded 16x16x1 stepped pixel-art tool`.",
      reasonZh:
        "提示词易触发真人五指或圆滑写实武器，缺少「4x4平头正方形像素手」与「16x16x1阶梯锯齿立体像素工具」锁定。"
    });
  } else if (!hasSquareHandLock || mentionsToolWithoutExtrusion) {
    checks.push({
      gate: "Hand & Extruded Tool Lock / 平头方手与16x16x1像素道具锁",
      status: "WARN",
      reasonEn:
        "Add `fingerless flat 4x4 square pixel-block hands` and `extruded 16x16x1 pixel-art tool with stepped 90-degree voxel edges`.",
      reasonZh:
        "建议补充「4x4平头正方形像素手截面」与「16x16x1像素挤出厚度锯齿直角工具」，防止长手指或工具圆滑化。"
    });
  } else {
    checks.push({
      gate: "Hand & Extruded Tool Lock / 平头方手与16x16x1像素道具锁",
      status: "PASS",
      reasonEn: "Flat square pixel hands and extruded 16x16x1 voxel item geometry locked.",
      reasonZh: "已锁定平头正方形像素手与16x16x1立体像素工具几何结构。"
    });
  }

  // 2. 8x8 Cubic Head & Pixel Face Gate
  const hasCubicHeadLock =
    /8x8x8.*head|8x8.*pixel face|2x1.*pixel eye|8x8x8.*立方体头|8x8.*像素脸|8x8.*像素五官/.test(lower);
  if (
    issue === "face-morph" ||
    (!hasCubicHeadLock && /\b(boy|girl|man|woman|talking|smiling|crying|男孩|女孩|说话|大笑|哭泣)\b/.test(lower))
  ) {
    checks.push({
      gate: "8x8 Pixel Face & 3D Skin Layer Lock / 8x8像素脸与0.5px外层皮肤锁",
      status: issue === "face-morph" ? "FAIL" : "WARN",
      reasonEn:
        "Human-gendered or emotional words without `sharp 8x8x8 cubic head, flat 8x8 pixel face, +0.5px 3D outer hair layer, zero 3D nose` risk morphing into a human face.",
      reasonZh:
        "包含拟人或情绪词但未锁定「8x8x8直角立方体头 + 纯平8x8像素五官 + 0.5px悬浮3D立体刘海层」，易长出3D真人鼻梁。"
    });
  } else if (!hasCubicHeadLock) {
    checks.push({
      gate: "8x8 Pixel Face & 3D Skin Layer Lock / 8x8像素脸与0.5px外层皮肤锁",
      status: "WARN",
      reasonEn: "Add `sharp 8x8x8 cubic head, flat 8x8 pixel face, +0.5px 3D outer skin layer`.",
      reasonZh: "建议补充「8x8x8直角立方体头、纯平8x8像素五官、+0.5px外层3D皮肤壳」。"
    });
  } else {
    checks.push({
      gate: "8x8 Pixel Face & 3D Skin Layer Lock / 8x8像素脸与0.5px外层皮肤锁",
      status: "PASS",
      reasonEn: "8x8x8 cubic head and 8x8 pixel face grid locked.",
      reasonZh: "已锁定8x8x8直角立方体头与8x8像素面部网格。"
    });
  }

  // 3. Nearest-Neighbor 16x16 Texel & Anti-Roblox/Lego Guard
  const hasTexelLock =
    /16x16|nearest-neighbor|sharp 90-degree|unfiltered.*pixel|邻近采样|16x16像素|90度锋利直角/.test(lower);
  const mentionsRobloxOrLego =
    /\b(cylindrical head|barrel head|c-shaped claw|lego stud|圆桶头|圆柱头|c型爪|乐高颗粒)\b/.test(lower) &&
    !/no roblox|no lego|无roblox|无乐高|严禁roblox|严禁乐高/.test(lower);

  if (issue === "blurry-texels" || issue === "roblox-lego-drift" || mentionsRobloxOrLego) {
    checks.push({
      gate: "16x16 Nearest-Neighbor & Anti-Roblox/Lego Guard / 像素防糊化与防串味锁",
      status: "FAIL",
      reasonEn:
        "Detected blurry texel risk or Roblox/Lego contamination. Must lock `crisp unfiltered 16x16 nearest-neighbor pixel textures, sharp 90-degree cubic corners`.",
      reasonZh:
        "检测到贴图糊化或Roblox圆头/乐高颗粒串味风险，必须声明「清晰无模糊16x16邻近采样像素贴图与90度锋利直角正方体」。"
    });
  } else if (!hasTexelLock) {
    checks.push({
      gate: "16x16 Nearest-Neighbor & Anti-Roblox/Lego Guard / 像素防糊化与防串味锁",
      status: "WARN",
      reasonEn:
        "Missing `crisp 16x16 nearest-neighbor pixel-art textures, sharp 90-degree voxel corners`; model may blur block textures or round off cube edges.",
      reasonZh:
        "缺少「清晰16x16邻近像素贴图、90度直角体素边缘」描述，模型可能将像素块涂抹模糊或圆角化。"
    });
  } else {
    checks.push({
      gate: "16x16 Nearest-Neighbor & Anti-Roblox/Lego Guard / 像素防糊化与防串味锁",
      status: "PASS",
      reasonEn: "16x16 nearest-neighbor pixel grid and 90-degree cubic corners locked.",
      reasonZh: "已锁定16x16邻近像素网格与90度直角正方体边界。"
    });
  }

  // 4. Single-Action Clip Budget Gate
  const chainConnectors = (
    prompt.match(/\b(then|after that|and then|next|suddenly|while also|接着|然后|随后|再|紧接着|一边.*一边)\b/gi) || []
  ).length;
  const verbMatches = (
    prompt.match(
      /\b(walks?|runs?|jumps?|mines?|breaks?|places?|builds?|fights?|swings?|opens?|turns?|explodes?|走|跑|跳|挖|敲碎|放置|建造|战斗|挥动|打开|转身|爆炸)\b/gi
    ) || []
  ).length;

  if (issue === "overload" || chainConnectors >= 2 || verbMatches >= 3) {
    checks.push({
      gate: "Single-Action Clip Budget / 单镜头动作容量",
      status: "FAIL",
      reasonEn: `Detected multi-step action chain (${verbMatches} verbs, ${chainConnectors} connectors). Keep each 4-5s clip to ONE primary voxel action.`,
      reasonZh: `检测到单镜头动作超载（识别到 ${verbMatches} 个动作词、${chainConnectors} 处先后连接词）。请拆分为独立分镜，每镜仅保留 1 个核心动作。`
    });
  } else if (chainConnectors === 1 || verbMatches === 2) {
    checks.push({
      gate: "Single-Action Clip Budget / 单镜头动作容量",
      status: "WARN",
      reasonEn: "Two-part action detected; keep the second part as a simple pixel particle pop or eye shift.",
      reasonZh: "包含两段动作，建议将后半段简化为正方形像素粒子迸发或8x8像素眼神变化。"
    });
  } else {
    checks.push({
      gate: "Single-Action Clip Budget / 单镜头动作容量",
      status: "PASS",
      reasonEn: "Action density fits cleanly inside a single 4-5s generation clip.",
      reasonZh: "单镜头动作密度合理，适合4~5秒高质量生成。"
    });
  }

  // 5. Rigid Voxel Hinge & I2V Anchor Gate
  const hasRigidityLock =
    /rigid|hinge|pivot|rectangular prism|blocky bend|刚性|转轴|长方体|方块折弯/.test(lower);
  if (issue === "noodle-limbs" || issue === "outfit-drift") {
    checks.push({
      gate: "Rigid Voxel Hinge & I2V Anchor / 刚性像素转轴与首帧锚定",
      status: "FAIL",
      reasonEn: ISSUE_PATCHES[issue].fixEn,
      reasonZh: ISSUE_PATCHES[issue].fixZh
    });
  } else if (mode === "t2v" || !hasRigidityLock) {
    checks.push({
      gate: "Rigid Voxel Hinge & I2V Anchor / 刚性像素转轴与首帧锚定",
      status: "WARN",
      reasonEn:
        mode === "t2v"
          ? "Raw T2V risks pixel grid smudging across cuts; prefer First-Frame I2V with `rigid rectangular prism limbs`."
          : "Add `rigid 4x12x4 rectangular prism limbs with mechanical shoulder/hip pivots`.",
      reasonZh:
        mode === "t2v"
          ? "当前为纯文生视频(T2V)，多镜头易导致像素贴图变形；建议改用首帧I2V并声明「刚性长方体转轴四肢」。"
          : "建议补充「刚性长方体方柱四肢与肩髋机械转轴」，防止手臂像面条一样弯曲。"
    });
  } else {
    checks.push({
      gate: "Rigid Voxel Hinge & I2V Anchor / 刚性像素转轴与首帧锚定",
      status: "PASS",
      reasonEn: "Rigid voxel hinge physics and I2V workflow locked.",
      reasonZh: "已锁定刚性体素转轴物理与首帧I2V工作流。"
    });
  }

  const hasFail = checks.some((c) => c.status === "FAIL");
  const hasWarn = checks.some((c) => c.status === "WARN");
  const overallStatus = hasFail ? "FAIL" : hasWarn ? "WARN" : "PASS";

  // Build rescued prompt
  const cleanedEn = prompt
    .replace(/\bwith five fingers\b/gi, "with fingerless flat 4x4 square pixel-block hand ends")
    .replace(/\bround metal sword\b/gi, "extruded 16x16x1 stepped pixel-art diamond sword")
    .replace(/\b(and then|then)\b.*/i, "");

  const rescuedPromptEn = [
    `[${engineTag(engine, { upper: true })} I2V]`,
    "An authentic Minecraft voxel character with a sharp 90-degree 8x8x8 cubic head, +0.5px raised 3D outer hair layer, flat 8x8 nearest-neighbor pixel face (2x1 sliding pixel eyes, zero 3D nose), 8x12x4 rectangular prism torso, and rigid 4x12x4 rectangular prism limbs ending in fingerless and clawless flat 4x4 square pixel-block hands.",
    cleanedEn ? `Core single action: ${cleanedEn.trim()}.` : "Core single action: swings an extruded 16x16x1 stepped pixel-art diamond pickaxe into a 16x16x16 diamond ore block.",
    "Crisp unfiltered 16x16 nearest-neighbor pixel textures, Minecraft BSL shader sunlight and warm block light, cubic pixel particles, no human fingers, no blurry bilinear textures, no Roblox cylinder head, no Lego studs."
  ].join(" ");

  const rescuedPromptZh = [
    `【${engineTag(engine, { upper: true })} 首帧I2V救场版】`,
    "纯正《我的世界》像素方块小人（90度锋利直角8x8x8像素立方体头、+0.5px外层悬浮3D立体刘海层、纯平8x8邻近像素五官贴图、8x12x4长方体躯干、刚性4x12x4长方体四肢配无手指无钩爪的4x4平头正方形像素手截面），握持16x16x1阶梯锯齿立体像素工具。",
    "单镜头仅执行 1 个核心刚性转轴动作并迸发正方形像素粒子；全程保持清晰无模糊的16x16邻近采样像素网格与BSL体积光影，严禁出现人类五指、圆滑金属武器、贴图模糊、Roblox圆桶头或乐高头顶颗粒。"
  ].join("");

  return {
    overallStatus,
    engine,
    mode,
    issue: issue || null,
    originalPrompt: prompt,
    checks,
    rescuedPromptEn,
    rescuedPromptZh
  };
}

/**
 * Gate 6: cinematic grammar for episode specs (film-grammar cameras). Returns
 * { status, applicable, checks: [{ gate, status, reasonEn, reasonZh, shots }] }.
 */
export function inspectCinematicGrammar(spec = {}) {
  const shots = Array.isArray(spec.shots) ? spec.shots : [];
  const cine = shots.filter((s) => isCinematicCamera(s.camera));
  const checks = [];
  const add = (gate, status, reasonEn, reasonZh, shotList = []) => checks.push({ gate, status, reasonEn, reasonZh, shots: shotList });
  if (shots.length === 0) return { status: "PASS", applicable: false, checks };

  // Motion smoothness applies to every episode spec (legacy sampleFps slideshows included).
  const prof = resolveQualityProfile(spec, {});
  if (spec.sampleFps || spec.framesPerShot) {
    add("Smooth Motion / 动作流畅度", "WARN", `Legacy sampleFps/framesPerShot (${spec.sampleFps || spec.framesPerShot}) produces slideshow-like motion; remove it and use quality profiles (draft/standard/high/ultra).`, "旧版 sampleFps/framesPerShot 会生成幻灯片式“一帧一帧”画面；请删除并使用 quality 档位。");
  } else if (prof.fps < 24 || prof.renderFps < 12) {
    add("Smooth Motion / 动作流畅度", "WARN", `Delivery ${prof.fps} fps / animation ${prof.renderFps} fps is below 24 / 12 and will look choppy (卡帧).`, `交付帧率 ${prof.fps} / 动画采样 ${prof.renderFps} 低于 24/12，画面会卡帧。`);
  } else if (prof.renderFps < prof.fps) {
    add("Smooth Motion / 动作流畅度", "PASS", `${prof.fps} fps delivery; characters animate on ${Math.round(prof.fps / prof.renderFps)}s (${prof.renderFps} fps). Remove renderFps for full-rate animation on the final render.`, `${prof.fps}fps 交付；角色动画每 ${Math.round(prof.fps / prof.renderFps)} 帧更新（${prof.renderFps}fps）。成片请去掉 renderFps，逐帧动画。`);
  } else {
    add("Smooth Motion / 动作流畅度", "PASS", `${prof.fps} fps delivery, characters and camera animate on every frame.`, `${prof.fps}fps 交付，角色与镜头逐帧运动。`);
  }
  if (cine.length < shots.length * 0.5) {
    add("Camera Language / 镜头语言", shots.length >= 6 ? "WARN" : "PASS", "Most shots have no film-grammar camera (size/move/subject); cuts will feel like a slideshow. Run scripts/director.mjs or add shot.camera objects.", "多数镜头没有景别/运镜/主体等镜头语法，剪辑会像幻灯片；请用 director.mjs 生成或补充 shot.camera。");
    const st = checks.some((c) => c.status === "FAIL") ? "FAIL" : checks.some((c) => c.status === "WARN") ? "WARN" : "PASS";
    return { status: st, applicable: cine.length > 0, checks };
  }

  const durs = shots.map((s) => Number(s.durationSec) || 0);
  const total = durs.reduce((a, b) => a + b, 0) || Number(spec.durationSeconds) || 0;
  const id = (s, i) => s.id || `shot_${String(i + 1).padStart(2, "0")}`;

  // Timing: durationSeconds is a target the renderer rescales every shot to.
  const declared = Number(spec.durationSeconds) || 0;
  const sumSec = durs.reduce((acc, d) => acc + d, 0);
  if (declared > 0 && sumSec > 0 && Math.abs(declared - sumSec) > Math.max(0.5, sumSec * 0.02)) {
    add("Timing / 时长", "WARN", `durationSeconds is ${declared}s but the shots add up to ${sumSec.toFixed(2)}s; the renderer rescales every shot to ${declared}s. Update or remove durationSeconds after editing shot durations.`, `durationSeconds 为 ${declared} 秒，但镜头时长合计 ${sumSec.toFixed(2)} 秒；渲染时会把每个镜头按比例缩放到 ${declared} 秒。改过镜头时长后请同步或删除 durationSeconds。`);
  }

  // Hook
  const first = shots[0];
  const hookish = spec.hookText || first.titleCard || (first.dialogue && first.dialogue.length) || ["gag", "reveal", "standoff", "chase"].includes(first.beat) || /cold open|teaser|hook|黄金/i.test(first.role || "");
  if (durs[0] > 3.2) add("Hook / 黄金三秒", "WARN", `First shot lasts ${durs[0]}s; the hook should land within 3 s.`, `首镜头 ${durs[0]} 秒，钩子应在 3 秒内出现。`, [id(first, 0)]);
  else if (!hookish && total > 20) add("Hook / 黄金三秒", "WARN", "No hook in the first shot (hookText, title card, a line, or a cold-open teaser).", "首镜头没有钩子（hookText、标题卡、台词或冷开场预告）。", [id(first, 0)]);
  else add("Hook / 黄金三秒", "PASS", "Hook lands in the first 3 s.", "前 3 秒有钩子。");

  // Establishing shot per new location
  const missingEst = [];
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const prev = shots[i - 1];
    const newPlace = i === 0 ? false : (s.backdrop || spec.backdrop) !== (prev.backdrop || spec.backdrop) || (s.scene !== undefined && s.scene !== prev.scene);
    if (!newPlace) continue;
    const window = shots.slice(i, i + 3).map((x) => x.camera && x.camera.size);
    if (!window.some((z) => ["ews", "ws", "fs"].includes(z))) missingEst.push(id(s, i));
  }
  add("Establishing / 建立镜头", missingEst.length ? "WARN" : "PASS", missingEst.length ? `New location without a wide shot in its first 3 shots: ${missingEst.join(", ")}.` : "Every location is established with a wide shot.", missingEst.length ? `新场景前 3 个镜头没有全景：${missingEst.join("、")}。` : "每个新场景都有全景建立镜头。", missingEst);

  // Jump cuts
  const jumps = [];
  for (let i = 1; i < shots.length; i++) {
    const a = shots[i - 1].camera;
    const b = shots[i].camera;
    if (!isCinematicCamera(a) || !isCinematicCamera(b)) continue;
    const t = shots[i].transitionIn || shots[i].transition;
    if (t && (typeof t === "string" ? t : t.type) !== "cut" && (typeof t === "string" ? t : t.type) !== "smash_cut") continue;
    if (JSON.stringify(a.subject ?? "all") !== JSON.stringify(b.subject ?? "all") || a.ots || b.ots) continue;
    const da = SHOT_SIZE_ORDER.indexOf(a.size);
    const db = SHOT_SIZE_ORDER.indexOf(b.size);
    const sameAngle = (a.side || "") === (b.side || "") && (a.angle || "eye") === (b.angle || "eye") && Number(a.azimuth || 0) === Number(b.azimuth || 0);
    if (da >= 0 && db >= 0 && Math.abs(da - db) < 2 && sameAngle) jumps.push(id(shots[i], i));
  }
  add("Jump Cuts / 跳切", jumps.length ? "WARN" : "PASS", jumps.length ? `Same subject, similar size and angle across a cut: ${jumps.join(", ")}. Change size by 2+ steps or change the angle.` : "No accidental jump cuts.", jumps.length ? `同一主体相近景别与角度直接硬切：${jumps.join("、")}；请跨两级景别或换角度。` : "没有意外跳切。", jumps);

  // Shot-size variety and runs
  const sizes = cine.map((s) => s.camera.size || "ms");
  const distinct = new Set(sizes).size;
  let run = 1;
  let maxRun = 1;
  for (let i = 1; i < sizes.length; i++) {
    run = sizes[i] === sizes[i - 1] ? run + 1 : 1;
    maxRun = Math.max(maxRun, run);
  }
  const needDistinct = shots.length >= 12 ? 4 : shots.length >= 6 ? 3 : 1;
  add("Shot Variety / 景别变化", distinct < needDistinct || maxRun > 4 ? "WARN" : "PASS", distinct < needDistinct || maxRun > 4 ? `${distinct} distinct shot sizes, longest same-size run ${maxRun}. Mix wide / medium / close coverage.` : `${distinct} shot sizes, longest same-size run ${maxRun}.`, distinct < needDistinct || maxRun > 4 ? `只有 ${distinct} 种景别，同景别最长连续 ${maxRun} 个；请混合远/中/近景。` : `${distinct} 种景别，同景别最长连续 ${maxRun} 个。`);

  // Camera movement share
  const staticShare = cine.filter((s) => !s.camera.move || s.camera.move === "static").length / cine.length;
  add("Camera Movement / 运镜", staticShare > 0.75 ? "WARN" : "PASS", staticShare > 0.75 ? `${Math.round(staticShare * 100)}% of shots are locked-off; motivate moves (push-in on realizations, follow on movement, pull-out on reveals).` : `${Math.round((1 - staticShare) * 100)}% of shots move with motivation.`, staticShare > 0.75 ? `${Math.round(staticShare * 100)}% 镜头固定不动；请加入有动机的运镜（意识到推近、移动跟拍、揭示拉远）。` : `${Math.round((1 - staticShare) * 100)}% 的镜头有运镜。`);

  // Dialogue read time and long static takes
  const tooFast = [];
  const longStatic = [];
  shots.forEach((s, i) => {
    const lines = Array.isArray(s.dialogue) ? s.dialogue : [];
    const need = lines.reduce((acc, d) => acc + readingSeconds(d.zh || d.en || ""), 0);
    if (lines.length && durs[i] + 0.05 < need * 0.92) tooFast.push(`${id(s, i)} (${durs[i]}s < ${need.toFixed(1)}s)`);
    const mv = s.camera && s.camera.move;
    if (durs[i] > 6 && (!mv || mv === "static") && !(s.titleCard && durs[i] < 8)) longStatic.push(id(s, i));
  });
  add("Dialogue Timing / 台词时长", tooFast.length ? "FAIL" : "PASS", tooFast.length ? `Lines cannot be read in time: ${tooFast.join(", ")}.` : "Every line stays on screen long enough to read.", tooFast.length ? `台词来不及读完：${tooFast.join("、")}。` : "所有台词都有足够阅读时间。", tooFast);
  add("Long Static Takes / 长固定镜头", longStatic.length ? "WARN" : "PASS", longStatic.length ? `Static shots longer than 6 s: ${longStatic.join(", ")}. Split into coverage or add a move.` : "No over-long static takes.", longStatic.length ? `超过 6 秒的固定镜头：${longStatic.join("、")}；请拆分覆盖或加入运镜。` : "没有过长的固定镜头。", longStatic);

  // Average shot length
  const asl = total / shots.length;
  const aslOk = asl >= 1.2 && asl <= (String(spec.tone || "").match(/drama|cozy/) ? 6 : 4.5);
  add("Pacing / 节奏", aslOk ? "PASS" : "WARN", `Average shot length ${asl.toFixed(2)}s over ${shots.length} shots (${total.toFixed(1)}s).`, `平均镜头时长 ${asl.toFixed(2)} 秒，共 ${shots.length} 个镜头（${total.toFixed(1)} 秒）。`);

  const status = checks.some((c) => c.status === "FAIL") ? "FAIL" : checks.some((c) => c.status === "WARN") ? "WARN" : "PASS";
  return { status, applicable: true, checks };
}

/**
 * Gate 7: shareability of an episode spec. Advisory: PASS / INFO / WARN, never FAIL, and it
 * does not change the overall verdict. The thresholds are tendencies measured on small samples
 * of viral and weak blocky-character story shorts (references/shareability.md), read
 * them as "what the hits had in common", not as laws: the story decides.
 * Returns { status, applicable, checks: [{ gate, status, reasonEn, reasonZh, shots }], metrics }.
 */
export function inspectPublishReadiness(spec = {}) {
  const shots = Array.isArray(spec.shots) ? spec.shots : [];
  const checks = [];
  const add = (gate, status, reasonEn, reasonZh, shotList = []) => checks.push({ gate, status, reasonEn, reasonZh, shots: shotList });
  if (shots.length === 0) return { status: "PASS", applicable: false, checks, metrics: {} };
  const id = (s, i) => s.id || `shot_${String(i + 1).padStart(2, "0")}`;
  const sizeOf = (s) => (s.camera && typeof s.camera === "object" && s.camera.size) || "";
  const subjectsOf = (s) => {
    const c = s.camera && typeof s.camera === "object" ? s.camera : {};
    const list = Array.isArray(c.subject) ? c.subject.slice() : c.subject ? [c.subject] : [];
    if (c.ots && !list.includes(c.ots)) list.push(c.ots);
    return list;
  };
  const actorsOf = (s) => (Array.isArray(s.actors) ? s.actors.length : Array.isArray(s.castIds) ? s.castIds.length : 0);
  const durs = shots.map((s) => Number(s.durationSec) || 0);
  const total = durs.reduce((a, b) => a + b, 0) || Number(spec.durationSeconds) || 0;
  const tone = String(spec.tone || (spec.audio && spec.audio.mood) || "").toLowerCase();
  const dramatic = /drama|horror|tension|thriller|epic|sad/.test(tone);
  const pct = (x) => `${Math.round(x * 100)}%`;

  // Opening frame: a character has to read big and clear within the first second and a half.
  const first = shots[0];
  const firstSize = sizeOf(first);
  const firstGrade = String(first.grade || (spec.look && spec.look.grade) || "");
  const openMove = String((first.camera && first.camera.move) || "");
  const noPeople = firstSize === "insert" || (subjectsOf(first).length === 0 && actorsOf(first) === 0 && !firstSize);
  if (noPeople) {
    add("Opening Frame / 开场画面", "WARN", "The video opens on an object or an empty place. Open on a character at medium distance or closer; show the object second.", "开场是道具或空场景。建议先给一个中景或更近的角色，再给道具。", [id(first, 0)]);
  } else if (firstSize === "ews") {
    add("Opening Frame / 开场画面", "WARN", "The video opens on an extreme wide shot: characters are tiny on a phone. Open closer, or start close and pull back within a second.", "开场是大远景，手机上角色太小。建议从更近的景别开场，或先近后拉远（1 秒内）。", [id(first, 0)]);
  } else if (["night", "horror", "noir"].includes(firstGrade)) {
    add("Opening Frame / 开场画面", "INFO", `The opening shot uses the "${firstGrade}" grade. Dark first frames get skipped: keep the face bright and readable.`, `开场镜头用了「${firstGrade}」调色。偏暗的第一帧容易被划走：请保证脸部明亮可读。`, [id(first, 0)]);
  } else if (["cu", "ecu"].includes(firstSize) && shots[1] && ["cu", "ecu"].includes(sizeOf(shots[1]))) {
    add("Opening Frame / 开场画面", "INFO", "The video opens with two close-ups in a row. After a close opening, pull back to show the place.", "开场连续两个特写。近景开场后，建议拉开交代场景。", [id(first, 0), id(shots[1], 1)]);
  } else if (firstSize === "ws" && subjectsOf(first).length >= 3 && !["push_in", "crash_zoom", "zoom_punch", "crane_down", "whip_in", "dolly_zoom"].includes(openMove)) {
    add("Opening Frame / 开场画面", "INFO", "The video opens on a group wide shot. Check that one character reads big by 1.5 s (the publish check measures it on the finished video).", "开场是多人全景。请确认 1.5 秒内有一个角色足够大（发布检查会在成片上实测）。", [id(first, 0)]);
  } else {
    add("Opening Frame / 开场画面", "PASS", "A character is on screen in the opening shot.", "开场镜头里就有角色。");
  }

  // Hook text: the premise has to read with the sound off.
  const hook = spec.hookText;
  const hookText = stripEmphasis(typeof hook === "string" ? hook : (hook && (hook.zh || hook.en)) || "");
  if (!hookText) add("Hook Text / 钩子文字", "WARN", "No hookText. One line on screen in the first seconds tells a muted viewer what the video is about.", "没有 hookText。前几秒用一行字说清楚看点，静音刷到也能懂。");
  else if (Array.from(hookText).length > 22 && !/\s/.test(hookText.trim()) || hookText.trim().split(/\s+/).length > 12) add("Hook Text / 钩子文字", "INFO", "The hook text is long. Put the surprising part in the first few words.", "钩子文字偏长。请把最反常的部分放在最前面。");
  else add("Hook Text / 钩子文字", "PASS", "Hook text is set.", "已设置钩子文字。");

  // Captions and sound.
  const captionsOff = String(spec.captions || "zh").toLowerCase() === "none";
  add("Captions / 字幕", captionsOff ? "WARN" : "PASS", captionsOff ? "Captions are off. Every measured hit had captions in sync with the words." : "Captions are on.", captionsOff ? "字幕已关闭。被统计的爆款全部带同步字幕。" : "字幕已开启。");
  const audio = spec.audio || {};
  const silent = audio.score === false && !audio.music && audio.sfx === false && audio.blips === false;
  add("Sound / 声音", silent ? "WARN" : "PASS", silent ? "Score, effects and voice blips are all off: the video is silent. Keep music or room sound under the whole cut." : "The cut is never silent (score, effects or voice).", silent ? "配乐、音效和语音提示音都关了，成片是静音的。请全程保留音乐或环境声。" : "全程有声音（配乐、音效或语音）。");

  // Pacing: hits changed the picture every 1.4-2.6 s and never held a static picture long.
  const sorted = durs.filter((d) => d > 0).sort((a, b) => a - b);
  const median = sorted.length ? sorted[sorted.length >> 1] : 0;
  const staticLong = [];
  shots.forEach((s, i) => {
    const mv = s.camera && typeof s.camera === "object" ? s.camera.move : null;
    if (durs[i] > 3 && (!mv || mv === "static") && !(Array.isArray(s.dialogue) && s.dialogue.length) && !s.titleCard) staticLong.push(id(s, i));
  });
  if (median > 3.2) add("Pacing / 换画面频率", "WARN", `Median shot length is ${median.toFixed(1)}s. Hits changed the picture every 1.4-2.6 s; split long shots into coverage.`, `镜头时长中位数 ${median.toFixed(1)} 秒。爆款约 1.4-2.6 秒换一次画面；请把长镜头拆成多个机位。`);
  else if (staticLong.length) add("Pacing / 换画面频率", "INFO", `Static pictures longer than 3 s with nothing said: ${staticLong.join(", ")}. Add a move, a reaction or a cut.`, `超过 3 秒且无台词的固定画面：${staticLong.join("、")}。请加运镜、反应或剪一刀。`, staticLong);
  else add("Pacing / 换画面频率", "PASS", `Median shot length ${median.toFixed(1)}s.`, `镜头时长中位数 ${median.toFixed(1)} 秒。`);

  // Places: hits stay in few places and come back to them from new angles.
  const place = (s) => `${s.backdrop || spec.backdrop || ""}|${s.scene ?? ""}`;
  const cuts = shots.length - 1;
  let samePlace = 0;
  for (let i = 1; i < shots.length; i++) if (place(shots[i]) === place(shots[i - 1])) samePlace++;
  const places = new Set(shots.map(place)).size;
  const stay = cuts > 0 ? samePlace / cuts : 1;
  if (cuts >= 5 && stay < 0.35) add("Places / 场景集中度", "WARN", `${places} places in ${shots.length} shots; only ${pct(stay)} of cuts stay in the same place. Hits kept 49-83%: tell the story in fewer places and revisit them.`, `${shots.length} 个镜头换了 ${places} 个场景，只有 ${pct(stay)} 的剪辑留在同一场景。爆款是 49-83%：请用更少的场景讲完故事，并回到同一场景。`);
  else if (cuts >= 5 && stay < 0.49) add("Places / 场景集中度", "INFO", `${pct(stay)} of cuts stay in the same place (${places} places). Hits kept 49-83%.`, `${pct(stay)} 的剪辑留在同一场景（共 ${places} 个场景），爆款是 49-83%。`);
  else add("Places / 场景集中度", "PASS", `${places} place(s); ${pct(stay)} of cuts stay in the same place.`, `${places} 个场景，${pct(stay)} 的剪辑留在同一场景。`);

  // Shot mix: close-ups are an accent, and the place with its people belongs in the picture.
  const sized = shots.filter((s) => sizeOf(s));
  let closeShare = 0;
  let togetherShare = 0;
  if (sized.length >= 6) {
    closeShare = sized.filter((s) => ["cu", "ecu"].includes(sizeOf(s))).length / sized.length;
    togetherShare = sized.filter((s) => subjectsOf(s).length >= 2 || (["ews", "ws", "fs"].includes(sizeOf(s)) && actorsOf(s) >= 2)).length / sized.length;
    const closeMax = dramatic ? 0.5 : 0.42;
    if (closeShare > closeMax) add("Shot Mix / 景别配比", "WARN", `${pct(closeShare)} of shots are close-ups. The video becomes one face; keep close-ups for punchlines and key reactions (about a third in drama, 7-15% in comedy hits).`, `${pct(closeShare)} 的镜头是特写，整条片子只剩一张脸。特写留给包袱和关键反应（剧情向约三分之一，搞笑向爆款约 7-15%）。`);
    else if (togetherShare < 0.2) add("Shot Mix / 景别配比", "INFO", `Only ${pct(togetherShare)} of shots show two or more characters together. Hits had 25-60%: let the place and its people share the frame.`, `只有 ${pct(togetherShare)} 的镜头里有两个及以上角色同框。爆款是 25-60%：让场景和其他角色一起入画。`);
    else add("Shot Mix / 景别配比", "PASS", `${pct(closeShare)} close-ups, ${pct(togetherShare)} of shots with two or more characters.`, `特写占 ${pct(closeShare)}，${pct(togetherShare)} 的镜头有两个及以上角色同框。`);
  }

  // Cast: a hero and one or two partners carry most hits.
  const castSize = Array.isArray(spec.cast) ? spec.cast.length : 0;
  if (castSize > 6) add("Cast / 角色数量", "INFO", `${castSize} cast members. Hits were carried by one hero and one or two partners; the rest stay background.`, `共 ${castSize} 个角色。爆款多由一个主角加一两个搭档撑起来，其余做背景。`);
  else if (castSize > 0) add("Cast / 角色数量", "PASS", `${castSize} cast member(s).`, `${castSize} 个角色。`);

  // Ending: something to answer or to wait for.
  const tail = shots.slice(-2);
  const tailText = tail.map((s) => [s.titleCard && (typeof s.titleCard === "string" ? s.titleCard : `${s.titleCard.zh || ""} ${s.titleCard.en || ""}`), ...(Array.isArray(s.dialogue) ? s.dialogue.map((d) => `${d.zh || ""} ${d.en || ""}`) : [])].filter(Boolean).join(" ")).join(" ");
  const cta = (spec.publish && (spec.publish.cta || spec.publish.commentPrompt)) || "";
  const invites = Boolean(cta) || /[?？]|part\s*2|下集|下一集|未完待续|评论|关注|to be continued/i.test(tailText) || tail.some((s) => s.beat === "cta");
  add("Ending / 结尾互动", invites ? "PASS" : "INFO", invites ? "The ending gives viewers something to answer or wait for." : "The ending does not invite a reply. End on a question that fits the story, or a reason to wait for part 2.", invites ? "结尾给了观众可以回答或期待的东西。" : "结尾没有互动点。建议用一个贴合剧情的提问收尾，或留一个等下集的理由。");

  const status = checks.some((c) => c.status === "WARN") ? "WARN" : "PASS";
  return {
    status,
    applicable: true,
    checks,
    metrics: { shots: shots.length, totalSec: Number(total.toFixed(2)), medianShotSec: Number(median.toFixed(2)), places, samePlaceCutShare: Number(stay.toFixed(3)), closeUpShare: Number(closeShare.toFixed(3)), togetherShare: Number(togetherShare.toFixed(3)), cast: castSize }
  };
}

/**
 * Gate 8: the story's rise and fall and the viewer's attention, estimated by story_arc.mjs
 * from the director's beats. Advisory: PASS / INFO, never WARN or FAIL, and it does not change
 * the overall verdict. Not applicable to specs without director beats.
 * Returns { status, applicable, checks: [{ gate, status, reasonEn, reasonZh, shots }], metrics }.
 */
export function inspectStoryArc(spec = {}) {
  let opening = null;
  try {
    opening = measureOpeningMotion(spec);
  } catch {
    opening = null;
  }
  const arc = analyzeStoryArc(spec, { opening });
  if (!arc.applicable) return { status: "PASS", applicable: false, checks: [], metrics: {} };
  return {
    status: arc.status,
    applicable: true,
    checks: arc.checks.map((c) => ({ gate: c.name, status: c.status, reasonEn: c.en, reasonZh: c.zh, shots: c.shots })),
    metrics: {
      hero: arc.hero,
      turns: arc.turns.length,
      fortuneFlips: arc.reversals.length,
      peakAtSec: arc.curve.peak.t,
      peakShare: arc.curve.peak.share,
      tensionLow: arc.curve.low,
      tensionHigh: arc.curve.high,
      firstTroubleSec: arc.firstTrouble ? arc.firstTrouble.t : null,
      tailSec: arc.tailSec,
      newsGaps: arc.gaps.length,
      openingTravel: opening ? opening.travel : null,
      openingLimb: opening ? opening.limb : null,
      openingCamera: opening ? opening.cameraMove : null
    }
  };
}

/**
 * Episode spec report: gate 6 decides the verdict (FAIL / WARN / PASS); gates 7 and 8 are
 * advice and never change it.
 */
export function inspectEpisodeSpec(spec = {}) {
  const cine = inspectCinematicGrammar(spec);
  const pub = inspectPublishReadiness(spec);
  const story = inspectStoryArc(spec);
  return {
    overallStatus: cine.applicable ? cine.status : "PASS",
    shotCount: Array.isArray(spec.shots) ? spec.shots.length : 0,
    cinematicStatus: cine.applicable ? cine.status : "N/A",
    cinematicChecks: cine.checks,
    publishStatus: pub.applicable ? pub.status : "N/A",
    publishChecks: pub.checks,
    publishMetrics: pub.metrics,
    storyStatus: story.applicable ? story.status : "N/A",
    storyChecks: story.checks,
    storyMetrics: story.metrics
  };
}

export function inspectEpisodeFile(specPath) {
  const data = JSON.parse(fs.readFileSync(path.resolve(specPath), "utf8").replace(/^\uFEFF/, ""));
  return inspectEpisodeSpec(data);
}

export function formatEpisodeReportMarkdown(report, rawLang = "en") {
  const lang = normalizeLang(rawLang);
  const isZh = lang === "zh" || lang === "zh-tw";
  const lines = [`# ${isZh ? "Minecraft 分集镜头体检" : "Minecraft Episode Report"} (${report.overallStatus})`, "", `- **Shots**: \`${report.shotCount}\``];
  const block = (label, status, checks) => {
    lines.push(`- **${label}**: \`${status}\``);
    for (const c of checks || []) {
      if (c.status === "PASS") continue;
      const where = c.shots && c.shots.length ? ` (${c.shots.join(", ")})` : "";
      lines.push(`  - ${c.status} ${c.gate}: ${isZh ? c.reasonZh : c.reasonEn}${where}`);
    }
  };
  block(isZh ? "镜头语言 Gate 6" : "Cinematic Grammar Gate (6)", report.cinematicStatus, report.cinematicChecks);
  block(isZh ? "传播力 Gate 7（建议）" : "Shareability Gate (7, advisory)", report.publishStatus, report.publishChecks);
  block(isZh ? "故事起伏 Gate 8（建议）" : "Story Arc Gate (8, advisory)", report.storyStatus, report.storyChecks);
  return lines.join("\n");
}

function formatReportMarkdown(rep, rawLang) {
  const lang = normalizeLang(rawLang);
  const useZh = lang === "zh" || lang === "zh-tw" || lang === "zh-en";
  const useEn = lang !== "zh";
  const hdr = DRIFT_HEADERS[lang] || DRIFT_HEADERS.en;
  const lines = [];
  lines.push(`# ${hdr} (${rep.overallStatus})`);
  lines.push("");
  lines.push(`- **Engine**: \`${engineTag(rep.engine)}\` · **Mode**: \`${rep.mode.toUpperCase()}\``);
  if (rep.originalPrompt) {
    lines.push(`- **Original Prompt**: \`${rep.originalPrompt}\``);
  }
  lines.push("");
  lines.push("| Gate | Status | Diagnosis |");
  lines.push("| --- | :---: | --- |");
  for (const c of rep.checks) {
    const diag = lang === "zh" || lang === "zh-tw" ? c.reasonZh : lang === "zh-en" ? `${c.reasonZh} (${c.reasonEn})` : c.reasonEn;
    lines.push(`| ${c.gate} | **${c.status}** | ${diag} |`);
  }
  lines.push("");
  if (useEn) {
    lines.push("## Rescued Prompt (EN)");
    lines.push("```text");
    lines.push(rep.rescuedPromptEn);
    lines.push("```");
    lines.push("");
  }
  if (useZh) {
    lines.push("## 救场重写提示词 (ZH)");
    lines.push("```text");
    lines.push(rep.rescuedPromptZh);
    lines.push("```");
  }
  return lines.join("\n");
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.prompt && !opts.issue && !opts.spec)) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }
  let output;
  if (!opts.spec) {
    try {
      const { warning } = resolveEngine(opts.engine);
      if (warning) console.error(warning);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  }
  if (opts.spec) {
    const rep = inspectEpisodeFile(opts.spec);
    output = opts.json ? JSON.stringify(rep, null, 2) : formatEpisodeReportMarkdown(rep, opts.lang);
  } else {
    const rep = inspectPrompt(opts);
    output = opts.json ? JSON.stringify(rep, null, 2) : formatReportMarkdown(rep, opts.lang);
  }
  if (opts.out) {
    fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
    fs.writeFileSync(path.resolve(opts.out), output, "utf8");
  } else {
    console.log(output);
  }
}
