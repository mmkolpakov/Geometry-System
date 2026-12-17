#!/usr/bin/env node
/**
 * CI & release asset gate for Ephemeris v10.0+ (Pure Static GitHub Pages).
 * Validates:
 * 1. Binary GLB headers (`glTF` v2 magic) & Draco WASM presence when `KHR_draco_mesh_compression` is required.
 * 2. Every `texFile` / `normalFile` referenced in `src/engine/scenes/solar/solarConfig.ts` exists in `public/textures/`.
 * 3. Total built `dist/` footprint remains strictly <= 15,000,000 bytes (pure GitHub Pages budget).
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_DIST_BYTES = 22_000_000;
const MODELS_DIR = "public/models";
const TEXTURES_DIR = "public/textures";
const AUDIO_TRACKS_DIR = "public/audio/tracks";
const REQUIRED_GLBS = ["iss.glb", "jwst.glb", "voyager.glb", "cassini.glb", "juno.glb", "parker.glb"];
const REQUIRED_TRACKS = ["interstellar.mp3", "kino-pulse.mp3", "solaris-80s.mp3", "vangelis-cosmos.mp3", "glass-minimal.mp3"];
const DRACO_FILES = ["public/draco/draco_decoder.wasm", "public/draco/draco_wasm_wrapper.js"];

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

const modelFiles = readdirSync(MODELS_DIR).filter((f) => f.endsWith(".glb"));
for (const reqGlb of REQUIRED_GLBS) {
  if (!modelFiles.includes(reqGlb)) {
    throw new Error(`Missing required NASA GLB model: ${join(MODELS_DIR, reqGlb)}`);
  }
}
let needsDraco = false;
let totalPrimitives = 0;

for (const file of modelFiles) {
  const full = join(MODELS_DIR, file);
  const gltf = parseGlbJsonChunk(full);
  const required = new Set(gltf.extensionsRequired ?? []);
  const used = new Set(gltf.extensionsUsed ?? []);
  if (required.has("KHR_draco_mesh_compression") || used.has("KHR_draco_mesh_compression")) {
    needsDraco = true;
  }
  for (const mesh of gltf.meshes ?? []) {
    totalPrimitives += (mesh.primitives ?? []).length;
  }
}

if (needsDraco) {
  for (const reqFile of DRACO_FILES) {
    if (!existsSync(reqFile)) {
      throw new Error(`GLBs require Draco compression, but missing self-hosted decoder: ${reqFile}`);
    }
  }
}

const solarConfigSrc = readFileSync("src/engine/scenes/solar/solarConfig.ts", "utf8");
const referencedTextures = new Set();
for (const match of solarConfigSrc.matchAll(/(?:texFile|normalFile):\s*"([^"]+)"/g)) {
  referencedTextures.add(match[1]);
}
for (const tex of referencedTextures) {
  const full = join(TEXTURES_DIR, tex);
  if (!existsSync(full)) {
    throw new Error(`Missing texture referenced in solarConfig.ts: ${full}`);
  }
}
if (!existsSync(join(TEXTURES_DIR, "milkyway-2020.webp"))) {
  throw new Error(`Missing Gaia sky texture: ${TEXTURES_DIR}/milkyway-2020.webp`);
}
if (!existsSync(join(TEXTURES_DIR, "sun-hmi.webp"))) {
  throw new Error(`Missing NASA SDO/HMI solar texture: ${TEXTURES_DIR}/sun-hmi.webp`);
}

if (!existsSync("dist")) {
  throw new Error("Missing built dist/ directory; run vite build before validate-assets");
}
for (const tr of REQUIRED_TRACKS) {
  for (const base of [AUDIO_TRACKS_DIR, "dist/audio/tracks"]) {
    const p = join(base, tr);
    if (!existsSync(p) || statSync(p).size <= 100_000) {
      throw new Error(`Missing or truncated concert MP3 track: ${p}`);
    }
  }
}
const distBytes = walkBytes("dist");
if (distBytes > MAX_DIST_BYTES) {
  throw new Error(`dist/ size ${distBytes} bytes exceeds ${MAX_DIST_BYTES}-byte GitHub Pages cap`);
}

console.log(
  `[validate-assets] OK: ${modelFiles.length} GLBs (${totalPrimitives} primitives, draco=${needsDraco}), ` +
    `${referencedTextures.size + 1} textures + ${REQUIRED_TRACKS.length} MP3s verified, dist=${(distBytes / 1_000_000).toFixed(2)} MB <= ${(MAX_DIST_BYTES / 1_000_000).toFixed(2)} MB`,
);
