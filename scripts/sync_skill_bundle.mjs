#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BUNDLE_ROOT = path.join(ROOT, "skills", "minecraft-style-video");
const STAGING_ROOT = path.join(ROOT, "skills", ".minecraft-style-video.tmp");

export function normalizeRelativePath(relativePath) {
  return relativePath.replaceAll("\\", "/");
}

function walkFiles(relativeDirectory) {
  const absoluteDirectory = path.join(ROOT, relativeDirectory);
  const files = [];
  for (const entry of fs.readdirSync(absoluteDirectory, { withFileTypes: true })) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(relativePath));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files;
}

export const BUNDLE_FILES = [
  "SKILL.md",
  "LICENSE",
  "agents/openai.yaml",
  "assets/icon.svg",
  ...walkFiles("assets/library"),
  ...walkFiles("assets/showcase").filter((p) => p.endsWith(".png")),
  ...walkFiles("references"),
  ...walkFiles("templates"),
  "scripts/voxel_spec.mjs",
  "scripts/engines.mjs",
  "scripts/shot_compiler.mjs",
  "scripts/drift_check.mjs",
  "scripts/mc_textures.mjs",
  "scripts/render_preview.mjs",
  "scripts/director.mjs",
  "scripts/cinema_rig.mjs",
  "scripts/acting.mjs",
  "scripts/spring_motion.mjs",
  "scripts/look_kit.mjs",
  "scripts/edit_pipeline.mjs",
  "scripts/film_finish.mjs",
  "scripts/story_arc.mjs",
  "scripts/scene_kit.mjs",
  "scripts/compose_boards.ps1"
]
  .map(normalizeRelativePath)
  .sort();

export function syncSkillBundle() {
  fs.rmSync(STAGING_ROOT, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(STAGING_ROOT), { recursive: true });

  for (const relativePath of BUNDLE_FILES) {
    const source =
      relativePath === "SKILL.md"
        ? path.join(BUNDLE_ROOT, relativePath)
        : path.join(ROOT, relativePath);
    const target = path.join(STAGING_ROOT, relativePath);
    if (!fs.existsSync(source)) {
      throw new Error(`Cannot package missing source file: ${relativePath}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  }

  fs.rmSync(BUNDLE_ROOT, { recursive: true, force: true });
  fs.renameSync(STAGING_ROOT, BUNDLE_ROOT);
  return BUNDLE_FILES.length;
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const fileCount = syncSkillBundle();
  console.log(`Synchronized ${fileCount} files into skills/minecraft-style-video`);
}
