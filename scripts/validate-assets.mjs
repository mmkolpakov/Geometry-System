#!/usr/bin/env node
/**
 * CI & release asset gate for Ephemeris v15.5+ (Pure Static GitHub Pages).
 * Validates:
 * 1. Binary GLB headers (`glTF` v2 magic), Draco/Meshopt decoder requirements, and `remastered` status.
 * 2. Every `texFile` / `normalFile` referenced in `src/data/star-systems/*.json` & `solarConfig.ts` exists in `public/textures/`.
 * 3. Declarative scene contracts exist for all 10 acts in `src/content/sceneContracts.ts`.
 * 4. Zero duplicate Three.js Draco decoder bundles emitted into `dist/assets/`.
 * 5. Total built `dist/` footprint remains strictly <= 22,000,000 bytes (pure GitHub Pages budget),
 *    and emits `dist/build-manifest.json` for build provenance.
 */

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_DIST_BYTES = 22_000_000;
const MODELS_DIR = "public/models";
const TEXTURES_DIR = "public/textures";
const AUDIO_TRACKS_DIR = "public/audio/tracks";
const AUDIO_VOICE_DIR = "public/audio/voice";
const REQUIRED_GLBS = [
  "iss.glb",
  "jwst.glb",
  "voyager.glb",
  "cassini.glb",
  "juno.glb",
  "parker.glb",
  "dreadnought_hero.glb",
  "natural_selection_cruiser.glb",
  "gravity_gw_frigate.glb",
  "asian_fleet_ring_carrier.glb",
  "staircase_sail_probe.glb",
  "droplet_strongforce.glb",
  "bunker_oneill.glb",
  "space_elevator_terminal.glb",
  "tiangong_css.glb",
  "curvature_halo.glb",
  "halo_city_ring.glb",
  "gw_relay_antenna.glb",
  "pluto_vault_memorial.glb",
  "pocket_universe_647.glb",
];
const REQUIRED_REMASTERED_GLBS = new Set([
  "iss.glb",
  "jwst.glb",
  "voyager.glb",
  "juno.glb",
  "parker.glb",
  "cassini.glb",
  "dreadnought_hero.glb",
  "natural_selection_cruiser.glb",
  "gravity_gw_frigate.glb",
  "asian_fleet_ring_carrier.glb",
  "staircase_sail_probe.glb",
  "droplet_strongforce.glb",
  "bunker_oneill.glb",
  "space_elevator_terminal.glb",
  "tiangong_css.glb",
  "curvature_halo.glb",
  "halo_city_ring.glb",
  "gw_relay_antenna.glb",
  "pluto_vault_memorial.glb",
  "pocket_universe_647.glb",
]);
const CAD_LIMITS = new Map([
  ["dreadnought_hero.glb", 450_000],
  ["natural_selection_cruiser.glb", 450_000],
  ["gravity_gw_frigate.glb", 450_000],
  ["asian_fleet_ring_carrier.glb", 450_000],
  ["staircase_sail_probe.glb", 260_000],
  ["space_elevator_terminal.glb", 280_000],
  ["bunker_oneill.glb", 280_000],
  ["tiangong_css.glb", 260_000],
  ["curvature_halo.glb", 450_000],
  ["halo_city_ring.glb", 220_000],
  ["gw_relay_antenna.glb", 260_000],
  ["pluto_vault_memorial.glb", 260_000],
  ["pocket_universe_647.glb", 420_000],
]);
const REQUIRED_TRACKS = [
  "interstellar.ogg",
  "kino-pulse.ogg",
  "solaris-80s.ogg",
  "vangelis-cosmos.ogg",
  "glass-minimal.ogg",
  "red-coast-elegy.ogg",
  "droplet-menace.ogg",
  "bunker-requiem.ogg",
  "arrival-eternity.ogg",
];
const VOICE_LOCALES = ["ru", "en", "zh-CN"];
const VOICE_ACTS = [
  "red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest",
  "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time",
];
const DRACO_FILES = ["public/draco/draco_decoder.wasm", "public/draco/draco_wasm_wrapper.js"];
const REQUIRED_CONTRACTS = [
  "red-coast",
  "three-suns",
  "surface-sky",
  "droplet-qcd",
  "dark-forest",
  "photoid-time",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
];

function parseGlbJsonChunk(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 20) throw new Error(`Invalid tiny GLB: ${filePath}`);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(`Invalid glTF 2.0 binary header in ${filePath}`);
  }
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  if (chunkType !== 0x4e4f534a) {
    throw new Error(`First GLB chunk is not JSON in ${filePath}`);
  }
  return JSON.parse(buf.subarray(20, 20 + chunkLen).toString("utf8"));
}

function walkBytes(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += walkBytes(full);
    else total += statSync(full).size;
  }
  return total;
}

const modelFiles = readdirSync(MODELS_DIR).filter((f) => f.endsWith(".glb")).sort();
for (const reqGlb of REQUIRED_GLBS) {
  if (!modelFiles.includes(reqGlb)) {
    throw new Error(`Missing required NASA GLB model: ${join(MODELS_DIR, reqGlb)}`);
  }
}

let needsDraco = false;
let needsMeshopt = false;
let totalPrimitives = 0;
const modelManifest = [];

for (const file of modelFiles) {
  const full = join(MODELS_DIR, file);
  const gltf = parseGlbJsonChunk(full);
  const required = new Set(gltf.extensionsRequired ?? []);
  const used = new Set(gltf.extensionsUsed ?? []);
  const hasDraco = required.has("KHR_draco_mesh_compression") || used.has("KHR_draco_mesh_compression");
  const hasMeshopt = required.has("EXT_meshopt_compression") || used.has("EXT_meshopt_compression");
  if (hasDraco) needsDraco = true;
  if (hasMeshopt) needsMeshopt = true;

  let primitives = 0;
  for (const mesh of gltf.meshes ?? []) {
    primitives += (mesh.primitives ?? []).length;
  }
  totalPrimitives += primitives;

  const remastered = Boolean(
    gltf.asset?.extras?.remastered ||
      (gltf.scenes ?? []).some((s) => s.extras?.remastered) ||
      (gltf.nodes ?? []).some((n) => n.extras?.remastered),
  );
  if (REQUIRED_REMASTERED_GLBS.has(file) && !remastered) {
    throw new Error(`Hero/remastered GLB missing remastered extras flag: ${full}`);
  }
  if (CAD_LIMITS.has(file)) {
    const limit = CAD_LIMITS.get(file);
    if (statSync(full).size > limit) throw new Error(`${file} exceeds ${limit} bytes`);
    if (!hasDraco || !gltf.images?.length || gltf.images.some(i => i.mimeType !== "image/webp") ||
        !gltf.materials?.some(m => m.normalTexture && m.occlusionTexture)) {
      throw new Error(`${file} requires Draco and baked WebP normals + occlusion`);
    }
  }
  if (file === "cassini.glb" && primitives > 40) {
    throw new Error(`cassini.glb should be remastered to <= 40 primitives (found ${primitives})`);
  }
  modelManifest.push({
    file,
    bytes: statSync(full).size,
    primitives,
    draco: hasDraco,
    meshopt: hasMeshopt,
    remastered,
  });
}

if (totalPrimitives > 95) {
  throw new Error(`Total GLB primitives exceeded budget: ${totalPrimitives} > 95`);
}
if (needsDraco) {
  for (const reqFile of DRACO_FILES) {
    if (!existsSync(reqFile)) {
      throw new Error(`GLBs require Draco compression, but missing self-hosted decoder: ${reqFile}`);
    }
  }
}

const contractsPath = "src/content/sceneContracts.ts";
if (!existsSync(contractsPath)) {
  throw new Error(`Missing declarative scene contracts file: ${contractsPath}`);
}
const contractsSrc = readFileSync(contractsPath, "utf8");
for (const actId of REQUIRED_CONTRACTS) {
  const path = `images/chapters/${actId}.webp`;
  const image = readFileSync(join("public", path));
  if (image.length < 30 || image.toString("ascii", 0, 4) !== "RIFF" ||
      image.toString("ascii", 8, 12) !== "WEBP" || image.readUInt32LE(4) + 8 !== image.length ||
      !image.equals(readFileSync(join("dist", path)))) {
    throw new Error(`Invalid chapter WebP or stale Vite copy: ${path}`);
  }
  if (!contractsSrc.includes(`"${actId}"`)) {
    throw new Error(`Missing scene contract entry for act "${actId}" in ${contractsPath}`);
  }
}

const solarConfigSrc = readFileSync("src/engine/scenes/solar/solarConfig.ts", "utf8");
const referencedTextures = new Set();
for (const match of solarConfigSrc.matchAll(/(?:texFile|normalFile):\s*"([^"]+)"/g)) {
  referencedTextures.add(match[1]);
}
const starSystemsDir = "src/data/star-systems";
if (existsSync(starSystemsDir)) {
  for (const file of readdirSync(starSystemsDir)) {
    if (!file.endsWith(".json")) continue;
    const preset = JSON.parse(readFileSync(join(starSystemsDir, file), "utf8"));
    for (const bucket of [preset.stars ?? [], preset.planets ?? [], preset.moons ?? []]) {
      for (const entry of bucket) {
        if (entry?.visual?.texFile) referencedTextures.add(entry.visual.texFile);
        if (entry?.visual?.normalFile) referencedTextures.add(entry.visual.normalFile);
      }
    }
  }
}
if (referencedTextures.size < 18) {
  throw new Error(`Expected >= 18 referenced planetary/moon textures across star-system presets, found ${referencedTextures.size}`);
}
for (const tex of referencedTextures) {
  const full = join(TEXTURES_DIR, tex);
  if (!existsSync(full)) {
    throw new Error(`Missing texture referenced in star-system presets / solarConfig.ts: ${full}`);
  }
}
if (!existsSync(join(TEXTURES_DIR, "milkyway-2020.webp"))) {
  throw new Error(`Missing Gaia sky texture: ${TEXTURES_DIR}/milkyway-2020.webp`);
}
if (!existsSync(join(TEXTURES_DIR, "sun-hmi.webp"))) {
  throw new Error(`Missing NASA SDO/HMI solar texture: ${TEXTURES_DIR}/sun-hmi.webp`);
}
if (!existsSync(join(TEXTURES_DIR, "earth-clouds.webp"))) {
  throw new Error(`Missing NASA MODIS Earth clouds texture: ${TEXTURES_DIR}/earth-clouds.webp`);
}
if (!existsSync(join(TEXTURES_DIR, "earth-city-lights.webp"))) {
  throw new Error(`Missing NASA Earth night lights texture: ${TEXTURES_DIR}/earth-city-lights.webp`);
}
for (const img of ["public/images/tomoko-atlas.webp", "public/images/tomoko-avatar.webp"]) {
  if (!existsSync(img) || statSync(img).size < 1000) {
    throw new Error(`Missing Tomoko narrator image asset: ${img}`);
  }
}

if (!existsSync("dist")) {
  throw new Error("Missing built dist/ directory; run vite build before validate-assets");
}
for (const tr of REQUIRED_TRACKS) {
  for (const base of [AUDIO_TRACKS_DIR, "dist/audio/tracks"]) {
    const p = join(base, tr);
    if (!existsSync(p) || statSync(p).size <= 100_000) {
      throw new Error(`Missing or truncated concert Opus track: ${p}`);
    }
  }
}
const leftoverMp3s = [];
if (existsSync(AUDIO_VOICE_DIR)) {
  for (const entry of readdirSync(AUDIO_VOICE_DIR, { recursive: true })) {
    if (/\.mp3$/i.test(String(entry))) leftoverMp3s.push(String(entry));
  }
}
if (leftoverMp3s.length > 0) {
  throw new Error(`Leftover legacy .mp3 files found under ${AUDIO_VOICE_DIR}: ${leftoverMp3s.join(", ")}`);
}
let voiceCount = 0;
for (const locale of VOICE_LOCALES) {
  for (const act of VOICE_ACTS) {
    const file = `${act}.ogg`;
    const p = join(AUDIO_VOICE_DIR, locale, file);
    const distPath = join("dist/audio/voice", locale, file);
    for (const [label, target] of [["public", p], ["dist", distPath]]) {
      if (!existsSync(target) || statSync(target).size < 1_000) {
        throw new Error(`Missing or truncated ${label} Tomoko voice clip: ${target}`);
      }
      const buf = readFileSync(target);
      if (buf.length < 4 || buf.toString("ascii", 0, 4) !== "OggS") {
        throw new Error(`Invalid OggS magic header in ${label} Tomoko voice clip: ${target}`);
      }
    }
    voiceCount++;
  }
}
if (voiceCount !== 30) {
  throw new Error(`Expected exactly 30 Tomoko voice .ogg clips, verified ${voiceCount}`);
}

// Fail if Vite accidentally bundled duplicate Three.js Draco JS/WASM chunks into dist/assets/
const distAssetsDir = "dist/assets";
let duplicateDecoderBytes = 0;
const duplicateFiles = [];
if (existsSync(distAssetsDir)) {
  for (const entry of readdirSync(distAssetsDir)) {
    if (/^(?:draco_decoder|draco_wasm_wrapper)/.test(entry)) {
      const sz = statSync(join(distAssetsDir, entry)).size;
      duplicateDecoderBytes += sz;
      duplicateFiles.push(`${entry} (${sz} B)`);
    }
  }
}
if (duplicateDecoderBytes > 0) {
  throw new Error(
    `Duplicate Three.js Draco decoder bundle leak in dist/assets/ (${duplicateDecoderBytes} B): ${duplicateFiles.join(", ")}`,
  );
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const manifestPath = join("dist", "build-manifest.json");
const previousManifestBytes = existsSync(manifestPath) ? statSync(manifestPath).size : 0;
const distBytesWithoutManifest = walkBytes("dist") - previousManifestBytes;
let distBytes = distBytesWithoutManifest;
let manifest;
for (let attempt = 0; attempt < 10; attempt++) {
  manifest = {
    version: pkg.version,
    distBytes,
    maxDistBytes: MAX_DIST_BYTES,
    duplicateDecoderBytes,
    dracoRequired: needsDraco,
    meshoptSupported: true,
    meshoptUsedInAssets: needsMeshopt,
    models: modelManifest,
    texturesCount: referencedTextures.size + 4,
    audioCount: REQUIRED_TRACKS.length,
    voiceCount,
  };
  const nextDistBytes = distBytesWithoutManifest + Buffer.byteLength(JSON.stringify(manifest, null, 2));
  if (nextDistBytes === distBytes) break;
  distBytes = nextDistBytes;
}
if (distBytes > MAX_DIST_BYTES) {
  throw new Error(`dist/ size ${distBytes} bytes exceeds ${MAX_DIST_BYTES}-byte GitHub Pages cap`);
}

writeFileSync("dist/build-manifest.json", JSON.stringify(manifest, null, 2));

console.log(
  `[validate-assets] OK: ${modelFiles.length} GLBs (${totalPrimitives} primitives, draco=${needsDraco}, meshopt=${needsMeshopt}, duplicateDecoderBytes=${duplicateDecoderBytes}), ` +
    `${referencedTextures.size + 4} textures + ${REQUIRED_CONTRACTS.length} medallions + ${REQUIRED_TRACKS.length} tracks + ${voiceCount} Tomoko voices verified, dist=${(distBytes / 1_000_000).toFixed(2)} MB <= ${(MAX_DIST_BYTES / 1_000_000).toFixed(2)} MB`,
);
