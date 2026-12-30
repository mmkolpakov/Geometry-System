#!/usr/bin/env node
/**
 * Matrix & Documentation Freshness Audit Gate for Ephemeris v36.12+:
 * Ensures every act in ACT_ORDER is covered across:
 *   1) SCENE_CONTRACTS with non-empty localized RU / EN / ZH-CN storyBeats
 *   2) scripts/capture-matrix.mjs (>= 3 distinct capture cases per act)
 *   3) docs/TEST_MATRIX.md & docs/UX_UI_MATRIX.md documentation matrices
 *   4) README.md, README.ru.md & README.zh-CN.md version freshness, shortcut parity,
 *      complete cross-locale screenshot references (>= 12 PNGs, >= 25 KB each),
 *      and zero unreferenced orphan images in docs/images/.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ACTS, VISUAL_MATRIX, validateVisualMatrix } from "./visual-matrix.manifest.mjs";

const root = process.cwd();
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const pkg = JSON.parse(read("package.json"));
const expectedTag = `v${pkg.version}`;
const manifestSrc = read("src/content/acts.manifest.ts");
const actIds = Array.from(manifestSrc.matchAll(/\bid:\s*"([a-z0-9-]+)"/g), (m) => m[1]);
if (actIds.length !== 10) {
  console.error(`[audit-matrix] FAIL: Expected 10 acts in src/content/acts.manifest.ts, got ${actIds.length}`);
  process.exit(1);
}

const contractsSrc = read("src/content/sceneContracts.ts");
const captureSrc = read("scripts/capture-matrix.mjs");
const testMatrixDoc = read("docs/TEST_MATRIX.md");
const uxMatrixDoc = read("docs/UX_UI_MATRIX.md");

const errors = [];
const summary = [];

for (const error of validateVisualMatrix(VISUAL_MATRIX)) {
  errors.push(error);
}
if ((captureSrc.match(/name:\s*["'][^"']+\.png["']/g) ?? []).length < 88) {
  errors.push("scripts/capture-matrix.mjs must retain all 88 audit cases");
}
const releasePairs = new Set(VISUAL_MATRIX.release.map((frame) => `${frame.act}/${frame.mode}`));
for (const pair of releasePairs) {
  const [act, mode] = pair.split("/");
  if (!captureSrc.includes(`act=${act}&mode=${mode}`)) {
    errors.push(`scripts/capture-matrix.mjs missing manifest mode ${act}/${mode}`);
  }
}

if (!testMatrixDoc.split("\n")[0].includes(expectedTag)) {
  errors.push(`docs/TEST_MATRIX.md header missing current version ${expectedTag}`);
}
if (!uxMatrixDoc.split("\n")[0].includes(expectedTag)) {
  errors.push(`docs/UX_UI_MATRIX.md header missing current version ${expectedTag}`);
}
if (!uxMatrixDoc.includes("imperium.paulbarbaste.workers.dev")) {
  errors.push("docs/UX_UI_MATRIX.md missing imperium.paulbarbaste.workers.dev head-to-head benchmark");
}
for (let g = 1; g <= 10; g++) {
  if (!uxMatrixDoc.includes(`\`G${g}\``)) {
    errors.push(`docs/UX_UI_MATRIX.md missing hardened binary gate G${g}`);
  }
}

for (const actId of actIds) {
  const hasContract =
    contractsSrc.includes(`actId: "${actId}"`) ||
    contractsSrc.includes(`"${actId}":`) ||
    contractsSrc.includes(`${actId}:`);
  if (!hasContract) errors.push(`Missing SCENE_CONTRACTS entry for ${actId}`);

  if (!testMatrixDoc.includes(`\`${actId}\``)) {
    errors.push(`Missing ${actId} row in docs/TEST_MATRIX.md`);
  }
  if (!uxMatrixDoc.includes(`\`${actId}\``)) {
    errors.push(`Missing ${actId} row in docs/UX_UI_MATRIX.md`);
  }

  const caseMatches = captureSrc.match(new RegExp(`act=${actId}\\b`, "g")) ?? [];
  if (caseMatches.length < 3) {
    errors.push(`Act ${actId} has only ${caseMatches.length} capture-matrix cases (require >= 3)`);
  }
  summary.push(`${actId}:${caseMatches.length}cases`);
}

for (const actId of ACTS) {
  if (!actIds.includes(actId)) errors.push(`Visual matrix act ${actId} is absent from acts.manifest.ts`);
}

// Verify localized storyBeats label objects exist with ru, en, zh-CN keys
const labelBlocks = Array.from(contractsSrc.matchAll(/label:\s*\{([^}]+)\}/g), (m) => m[1]);
if (labelBlocks.length < 20) {
  errors.push(`Expected >= 20 localized storyBeat label objects in sceneContracts.ts, found ${labelBlocks.length}`);
}
for (let i = 0; i < labelBlocks.length; i++) {
  const blk = labelBlocks[i];
  for (const key of ["ru:", "en:", '"zh-CN":']) {
    if (!blk.includes(key)) {
      errors.push(`storyBeat label #${i + 1} missing locale key ${key}`);
    }
  }
}

// Verify trilingual README freshness, shortcut parity, and docs/images/ integrity
const readmeFiles = ["README.md", "README.ru.md", "README.zh-CN.md"];
const MIN_IMG_BYTES = 25_000;
const readmeImageSets = new Map();

for (const rel of readmeFiles) {
  const text = read(rel);
  if (!text.includes(expectedTag)) {
    errors.push(`${rel} missing current release version ${expectedTag}`);
  }
  for (const requiredToken of ["`C`", "`T`", "`M`", "Ogg Opus", "48 kHz", "audit:voices", "update:readme-shots"]) {
    if (!text.includes(requiredToken)) {
      errors.push(`${rel} missing expected live feature/shortcut token ${requiredToken}`);
    }
  }
  const refs = Array.from(
    text.matchAll(/!\[[^\]]*\]\((docs\/images\/[^)\s]+)\)/g),
    (m) => m[1],
  );
  const uniqueRefs = [...new Set(refs)].sort();
  if (uniqueRefs.length < 12) {
    errors.push(`${rel} references only ${uniqueRefs.length} showcase images (require >= 12)`);
  }
  readmeImageSets.set(rel, uniqueRefs);
  for (const imgRel of uniqueRefs) {
    const abs = path.join(root, imgRel);
    if (!existsSync(abs)) {
      errors.push(`${rel} references missing screenshot ${imgRel}`);
    } else {
      const sz = statSync(abs).size;
      if (sz < MIN_IMG_BYTES) {
        errors.push(`${rel} screenshot ${imgRel} is suspiciously small (${sz} B < ${MIN_IMG_BYTES} B)`);
      }
    }
  }
}

// Enforce identical image set across EN / RU / ZH-CN READMEs
const canonicalImages = readmeImageSets.get("README.md") ?? [];
for (const rel of ["README.ru.md", "README.zh-CN.md"]) {
  const cur = readmeImageSets.get(rel) ?? [];
  if (JSON.stringify(cur) !== JSON.stringify(canonicalImages)) {
    errors.push(`${rel} image gallery drifted from README.md`);
  }
}

// Enforce zero unreferenced orphan files in docs/images/
const imgDir = path.join(root, "docs", "images");
const diskImages = existsSync(imgDir)
  ? readdirSync(imgDir)
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
      .map((f) => `docs/images/${f}`)
      .sort()
  : [];
const referencedSet = new Set(canonicalImages);
for (const diskRel of diskImages) {
  if (!referencedSet.has(diskRel)) {
    errors.push(`Unreferenced orphan image in docs/images/: ${diskRel}`);
  }
}

if (errors.length > 0) {
  console.error("[audit-matrix] FAIL:\n - " + errors.join("\n - "));
  process.exit(1);
}

console.log(
  `[audit-matrix] OK: ${actIds.length} acts, ${labelBlocks.length} localized storyBeats, 3 READMEs (${expectedTag}), ${canonicalImages.length} live screenshots verified (${summary.join(", ")})`,
);
