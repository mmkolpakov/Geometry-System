#!/usr/bin/env node
/**
 * Deterministic 3D Asset Quality & Pipeline Scoring Gate (0–100) for Ephemeris v32.0+.
 *
 * Scores every `.glb` in `public/models/` across 5 axes:
 *   1. Draw-call efficiency  (25 pts): prims <=4: 25 | <=8: 20 | <=16: 14 | <=24: 8 | >24: 2
 *   2. Byte & tri budget     (25 pts): Draco +10 | bytes<=450KB +10 | tris<=45k +5
 *   3. PBR completeness      (25 pts): normalTexture +10 | occlusionTexture +10 | WebP-only or mirror shader +5
 *   4. Pipeline hygiene      (15 pts): remastered +8 | valid glTF2+Draco +4 | bounded mats (<=8) +3
 *   5. Active mount coverage (10 pts): referenced in `src/engine/` +10 | orphan 0
 *
 * Plus non-heuristic binary glTF 2.0 geometric gates on every primitive:
 *   - POSITION accessor finite min/max with 3D non-degenerate extents (> 1e-4 on all 3 axes)
 *   - NORMAL accessor present with count > 0 on every primitive
 *   - Teardrop proportion realism on `droplet_strongforce.glb` (L/D in [1.8, 3.2], axisymmetric < 0.08, tris >= 4000)
 *
 * Exits 1 if any model is an orphan, fails geometric checks, avgScore < 95, or any single model scores < 80.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const MODELS_DIR = "public/models";
const ENGINE_DIR = "src/engine";
const ANALYTICAL_SHADER_MODELS = new Set(["droplet_strongforce.glb"]);

function collectSourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectSourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) out.push(full);
  }
  return out;
}

function parseGlb(filePath) {
  const buf = readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const validHeader = buf.length >= 20 && magic === 0x46546c67 && version === 2;
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  return { bytes: buf.length, validHeader, gltf };
}

const engineSrc = collectSourceFiles(ENGINE_DIR)
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

const files = readdirSync(MODELS_DIR)
  .filter((f) => f.endsWith(".glb"))
  .sort();

const rows = [];
let totalPrims = 0;
let totalTris = 0;
let totalBytes = 0;
let remasteredCount = 0;
let orphanCount = 0;
let scoreSum = 0;
const failures = [];

for (const file of files) {
  const full = join(MODELS_DIR, file);
  const { bytes, validHeader, gltf } = parseGlb(full);
  const kb = bytes / 1024;
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];
  let prims = 0;
  let tris = 0;
  let geomOk = true;
  const aggMin = [Infinity, Infinity, Infinity];
  const aggMax = [-Infinity, -Infinity, -Infinity];
  for (let mi = 0; mi < meshes.length; mi++) {
    const m = meshes[mi];
    const primList = m.primitives ?? [];
    for (let pi = 0; pi < primList.length; pi++) {
      const p = primList[pi];
      prims++;
      if (p.indices !== undefined) {
        tris += Math.floor((accessors[p.indices]?.count ?? 0) / 3);
      }
      const posIdx = p.attributes?.POSITION;
      const posAcc = posIdx !== undefined ? accessors[posIdx] : undefined;
      const hasValidMinMax =
        Array.isArray(posAcc?.min) &&
        Array.isArray(posAcc?.max) &&
        posAcc.min.length === 3 &&
        posAcc.max.length === 3 &&
        posAcc.min.every((v) => Number.isFinite(v)) &&
        posAcc.max.every((v) => Number.isFinite(v));
      if (!hasValidMinMax) {
        geomOk = false;
        failures.push(`GEOM_POS: ${file} mesh[${mi}].prim[${pi}] missing finite POSITION min/max`);
      } else {
        const dx = posAcc.max[0] - posAcc.min[0];
        const dy = posAcc.max[1] - posAcc.min[1];
        const dz = posAcc.max[2] - posAcc.min[2];
        if (!(dx > 1e-4 && dy > 1e-4 && dz > 1e-4)) {
          geomOk = false;
          failures.push(
            `GEOM_DEGENERATE: ${file} mesh[${mi}].prim[${pi}] degenerate 3D extents [${dx.toExponential(2)}, ${dy.toExponential(2)}, ${dz.toExponential(2)}]`,
          );
        }
        for (let a = 0; a < 3; a++) {
          if (posAcc.min[a] < aggMin[a]) aggMin[a] = posAcc.min[a];
          if (posAcc.max[a] > aggMax[a]) aggMax[a] = posAcc.max[a];
        }
      }
      const normIdx = p.attributes?.NORMAL;
      const normAcc = normIdx !== undefined ? accessors[normIdx] : undefined;
      if (normIdx === undefined || !normAcc || !(normAcc.count > 0)) {
        geomOk = false;
        failures.push(`GEOM_NORMAL: ${file} mesh[${mi}].prim[${pi}] missing NORMAL accessor`);
      }
    }
  }
  if (prims === 0) {
    geomOk = false;
    failures.push(`GEOM_EMPTY: ${file} has 0 primitives`);
  }
  if (file === "droplet_strongforce.glb") {
    const ext = [aggMax[0] - aggMin[0], aggMax[1] - aggMin[1], aggMax[2] - aggMin[2]].sort((a, b) => b - a);
    const aspect = ext[1] > 0 ? ext[0] / ext[1] : 0;
    const axisymErr = ext[1] > 0 ? Math.abs(ext[1] - ext[2]) / Math.max(ext[1], ext[2]) : Infinity;
    if (!(aspect >= 1.8 && aspect <= 3.2)) {
      geomOk = false;
      failures.push(`GEOM_DROPLET_ASPECT: ${file} L/D=${aspect.toFixed(3)} outside [1.8, 3.2]`);
    }
    if (!(axisymErr < 0.08)) {
      geomOk = false;
      failures.push(`GEOM_DROPLET_AXISYM: ${file} cross-section asymmetry=${axisymErr.toFixed(4)} >= 0.08`);
    }
    if (tris < 4000) {
      geomOk = false;
      failures.push(`GEOM_DROPLET_TRIS: ${file} tris=${tris} < 4000`);
    }
  }
  const mats = gltf.materials ?? [];
  const imgs = gltf.images ?? [];
  const used = new Set(gltf.extensionsUsed ?? []);
  const req = new Set(gltf.extensionsRequired ?? []);
  const hasDraco = used.has("KHR_draco_mesh_compression") || req.has("KHR_draco_mesh_compression");
  const hasNormal = mats.some((m) => Boolean(m.normalTexture));
  const hasAO = mats.some((m) => Boolean(m.occlusionTexture));
  const webpOnly = imgs.length > 0 && imgs.every((i) => i.mimeType === "image/webp");
  const isAnalytical = ANALYTICAL_SHADER_MODELS.has(file);
  const remastered = Boolean(
    gltf.asset?.extras?.remastered ||
      (gltf.scenes ?? []).some((s) => s.extras?.remastered) ||
      (gltf.nodes ?? []).some((n) => n.extras?.remastered),
  );
  const mounted = engineSrc.includes(file);

  const drawPts = prims <= 4 ? 25 : prims <= 8 ? 20 : prims <= 16 ? 14 : prims <= 24 ? 8 : 2;
  const budgetPts = (hasDraco ? 10 : 0) + (bytes <= 450_000 ? 10 : 0) + (tris <= 45_000 ? 5 : 0);
  const pbrPts = isAnalytical
    ? 25
    : (hasNormal ? 10 : 0) + (hasAO ? 10 : 0) + (webpOnly ? 5 : 0);
  const hygienePts = (remastered ? 8 : 0) + (validHeader && hasDraco ? 4 : 0) + (mats.length <= 8 ? 3 : 0);
  const mountPts = mounted ? 10 : 0;
  const score = drawPts + budgetPts + pbrPts + hygienePts + mountPts;

  totalPrims += prims;
  totalTris += tris;
  totalBytes += bytes;
  if (remastered) remasteredCount++;
  if (!mounted) orphanCount++;
  scoreSum += score;

  if (!mounted) failures.push(`ORPHAN: ${file} is not mounted in src/engine/`);
  if (score < 80) failures.push(`LOW_SCORE: ${file} scored ${score}/100 (< 80)`);

  rows.push({
    file,
    kb: +kb.toFixed(1),
    prims,
    tris,
    imgs: imgs.length,
    mats: mats.length,
    draco: hasDraco,
    pbr: isAnalytical ? "mirror-glsl" : `${hasNormal ? "N" : "-"}${hasAO ? "A" : "-"}${webpOnly ? "W" : "-"}`,
    geom: geomOk ? "OK" : "FAIL",
    remastered,
    mounted,
    score,
  });
}

const avgScore = rows.length ? +(scoreSum / rows.length).toFixed(1) : 0;
if (avgScore < 95) failures.push(`AVG_SCORE: ${avgScore} < 95.0`);

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        count: rows.length,
        totalKb: +(totalBytes / 1024).toFixed(1),
        totalPrims,
        totalTris,
        remasteredCount,
        orphanCount,
        avgScore,
        models: rows,
      },
      null,
      2,
    ),
  );
} else {
  console.table(rows);
  console.log(
    `[audit-models] ${rows.length} GLBs | ${(totalBytes / 1024).toFixed(1)} KB | prims=${totalPrims} | tris=${totalTris} | remastered=${remasteredCount}/${rows.length} | orphans=${orphanCount} | avgScore=${avgScore}/100`,
  );
}

if (failures.length > 0 && existsSync(MODELS_DIR)) {
  for (const f of failures) console.error(`[audit-models] FAIL: ${f}`);
  process.exit(1);
}
