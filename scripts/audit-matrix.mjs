#!/usr/bin/env node
/**
 * Matrix Integrity Audit Gate for Ephemeris v19.0+:
 * Ensures every act in ACT_ORDER is covered across:
 *   1) SCENE_CONTRACTS with non-empty localized RU / EN / ZH-CN storyBeats
 *   2) scripts/capture-matrix.mjs (>= 3 distinct capture cases per act)
 *   3) docs/TEST_MATRIX.md & docs/UX_UI_MATRIX.md documentation matrices
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const pkg = JSON.parse(read("package.json"));
const expectedTag = `v${pkg.version}`;
const storeSrc = read("src/state/observatoryStore.ts");
const actOrderMatch = storeSrc.match(/export const ACT_ORDER(?::\s*readonly ActId\[\])?\s*=\s*\[([\s\S]*?)\](?:\s*as const)?;/);
if (!actOrderMatch) {
  console.error("[audit-matrix] FAIL: Could not locate ACT_ORDER in src/state/observatoryStore.ts");
  process.exit(1);
}
const actIds = Array.from(actOrderMatch[1].matchAll(/"([a-z0-9-]+)"/g), (m) => m[1]);
if (actIds.length !== 10) {
  console.error(`[audit-matrix] FAIL: Expected 10 acts in ACT_ORDER, got ${actIds.length}`);
  process.exit(1);
}

const contractsSrc = read("src/content/sceneContracts.ts");
const captureSrc = read("scripts/capture-matrix.mjs");
const testMatrixDoc = read("docs/TEST_MATRIX.md");
const uxMatrixDoc = read("docs/UX_UI_MATRIX.md");

const errors = [];
const summary = [];

if (!testMatrixDoc.split("\n")[0].includes(expectedTag)) {
  errors.push(`docs/TEST_MATRIX.md header missing current version ${expectedTag}`);
}
if (!uxMatrixDoc.split("\n")[0].includes(expectedTag)) {
  errors.push(`docs/UX_UI_MATRIX.md header missing current version ${expectedTag}`);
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

if (errors.length > 0) {
  console.error("[audit-matrix] FAIL:\n - " + errors.join("\n - "));
  process.exit(1);
}

console.log(
  `[audit-matrix] OK: ${actIds.length} acts, ${labelBlocks.length} localized storyBeats, docs TEST_MATRIX + UX_UI_MATRIX verified (${summary.join(", ")})`,
);
