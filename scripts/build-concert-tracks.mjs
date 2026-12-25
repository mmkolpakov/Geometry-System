#!/usr/bin/env node
/**
 * Builds 9 concert-hall film-score Ogg Opus cues from CC0 VSCO 2 CE acoustic multi-samples,
 * applies two-pass linear loudnorm (preserving natural orchestral dynamics), and runs
 * strict FFmpeg astats/ebur128 audio quality gates on every output Ogg Opus track.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

if (!ffmpegPath) {
  throw new Error("ffmpeg-static binary path missing");
}

const OUT_DIR = "public/audio/tracks";
const MASTER_DIR = "/tmp/ephemeris_masters";
const TRACKS = [
  "interstellar",
  "kino-pulse",
  "solaris-80s",
  "vangelis-cosmos",
  "glass-minimal",
  "red-coast-elegy",
  "droplet-menace",
  "bunker-requiem",
  "arrival-eternity",
];

function measureLoudnormPass1(wavPath) {
  const res = spawnSync(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      wavPath,
      "-af",
      "loudnorm=I=-14.2:TP=-2.2:LRA=24:print_format=json",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  if (res.status !== 0) {
    throw new Error(`loudnorm pass 1 failed for ${wavPath}:\n${res.stderr}`);
  }
  const match = res.stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
  if (!match) {
    throw new Error(`Could not parse loudnorm JSON for ${wavPath}:\n${res.stderr}`);
  }
  return JSON.parse(match[0]);
}

function measureTrackQuality(trackPath) {
  const res = spawnSync(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      trackPath,
      "-af",
      "astats=metadata=0:reset=0,ebur128=framelog=quiet",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  if (res.status !== 0) {
    throw new Error(`Audio quality probe failed for ${trackPath}:\n${res.stderr}`);
  }
  const out = res.stderr;
  // Parse Overall block from astats
  const overallIdx = out.lastIndexOf("Overall");
  const overall = overallIdx >= 0 ? out.slice(overallIdx) : out;
  const peakMatch = overall.match(/Peak level dB:\s*(-?[\d.]+)/);
  const rmsMatch = overall.match(/RMS level dB:\s*(-?[\d.]+)/);
  const crestMatch = out.match(/Crest factor:\s*([\d.]+)/);
  const flatMatch = overall.match(/Flat factor:\s*([\d.]+)/);
  const dcMatch = overall.match(/DC offset:\s*(-?[\d.]+)/);
  // Parse ebur128 summary block
  const summaryIdx = out.lastIndexOf("Summary:");
  const summary = summaryIdx >= 0 ? out.slice(summaryIdx) : out;
  const lufsMatch = summary.match(/I:\s*(-?[\d.]+)\s*LUFS/);
  const lraMatch = summary.match(/LRA:\s*([\d.]+)\s*LU/);
  const peakDb = peakMatch ? Number(peakMatch[1]) : NaN;
  const rmsDb = rmsMatch ? Number(rmsMatch[1]) : NaN;
  const crest =
    Number.isFinite(peakDb) && Number.isFinite(rmsDb)
      ? 10 ** ((peakDb - rmsDb) / 20)
      : crestMatch
        ? Number(crestMatch[1])
        : NaN;
  return {
    peakDb,
    rmsDb,
    crest,
    flatFactor: flatMatch ? Number(flatMatch[1]) : NaN,
    dcOffset: dcMatch ? Number(dcMatch[1]) : NaN,
    lufs: lufsMatch ? Number(lufsMatch[1]) : NaN,
    lra: lraMatch ? Number(lraMatch[1]) : NaN,
  };
}

const CHECK_ONLY = process.argv.includes("--check-only");
const SKIP_PYTHON = process.argv.includes("--skip-python");
mkdirSync(OUT_DIR, { recursive: true });

if (!CHECK_ONLY) {
if (!SKIP_PYTHON) {
console.log("[build-concert-tracks] Rendering CC0 VSCO 2 CE masters via Python (scipy polyphase + concert DSP)...");
try {
  execFileSync("uv", ["run", "--with", "numpy", "--with", "scipy", "python3", "scripts/render_concert_tracks.py"], {
    stdio: "inherit",
  });
} catch {
  execFileSync("python3", ["scripts/render_concert_tracks.py"], { stdio: "inherit" });
}
}

for (const name of TRACKS) {
  const wav = join(MASTER_DIR, `${name}.wav`);
  const outTrack = join(OUT_DIR, `${name}.ogg`);
  const stats = measureLoudnormPass1(wav);
  const af = [
    "loudnorm=I=-14.2:TP=-2.2:LRA=24",
    `measured_I=${stats.input_i}`,
    `measured_LRA=${stats.input_lra}`,
    `measured_TP=${stats.input_tp}`,
    `measured_thresh=${stats.input_thresh}`,
    `offset=${stats.target_offset}`,
    "linear=true",
  ].join(":") + ",afade=t=in:d=0.025:curve=qsin";
  execFileSync(
    ffmpegPath,
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      wav,
      "-vn",
      "-af",
      af,
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "libopus",
      "-b:a",
      "80k",
      "-vbr",
      "on",
      "-application",
      "audio",
      "-frame_duration",
      "60",
      "-compression_level",
      "10",
      outTrack,
    ],
    { stdio: "inherit" },
  );
  console.log(
    `[loudnorm] ${name}.ogg: input=${stats.input_i} LUFS, tp=${stats.input_tp} dBTP, offset=${stats.target_offset} dB`,
  );
}
}

console.log("\n[build-concert-tracks] Running audio quality gate (astats + ebur128)...");
let totalBytes = 0;
const failures = [];
for (const name of TRACKS) {
  const outTrack = join(OUT_DIR, `${name}.ogg`);
  const sz = statSync(outTrack).size;
  totalBytes += sz;
  const q = measureTrackQuality(outTrack);
  const ok =
    Number.isFinite(q.crest) && q.crest >= 4.2 &&
    Number.isFinite(q.peakDb) && q.peakDb <= -1.0 &&
    Number.isFinite(q.flatFactor) && q.flatFactor <= 0.5 &&
    Number.isFinite(q.lufs) && q.lufs >= -16.0 && q.lufs <= -12.8;
  const tag = ok ? "PASS" : "FAIL";
  console.log(
    `  [${tag}] ${name}.ogg: ${(sz / 1_000_000).toFixed(2)} MB | crest=${q.crest.toFixed(2)} | peak=${q.peakDb.toFixed(2)} dBFS | flat=${q.flatFactor.toFixed(4)} | I=${q.lufs.toFixed(1)} LUFS | LRA=${q.lra.toFixed(1)} LU`,
  );
  if (!ok) {
    failures.push({ name, ...q });
  }
}

console.log(`[build-concert-tracks] Total audio footprint: ${(totalBytes / 1_000_000).toFixed(2)} MB`);
if (failures.length > 0) {
  console.error(`[build-concert-tracks] FAILED audio quality gate on ${failures.length} track(s):`, failures);
  process.exit(1);
}
