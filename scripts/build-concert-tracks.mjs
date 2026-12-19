#!/usr/bin/env node
/**
 * Builds 5 concert-hall film-score MP3 cues from CC0 VSCO 2 CE acoustic multi-samples
 * and verifies total public/audio/tracks footprint for static GitHub Pages delivery.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync } from "node:fs";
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

mkdirSync(OUT_DIR, { recursive: true });

console.log("[build-concert-tracks] Rendering CC0 VSCO 2 CE masters via Python (scipy polyphase + concert DSP)...");
try {
  execFileSync("uv", ["run", "--with", "numpy", "--with", "scipy", "python3", "scripts/render_concert_tracks.py"], {
    stdio: "inherit",
  });
} catch {
  execFileSync("python3", ["scripts/render_concert_tracks.py"], { stdio: "inherit" });
}

for (const name of TRACKS) {
  const wav = join(MASTER_DIR, `${name}.wav`);
  const mp3 = join(OUT_DIR, `${name}.mp3`);
  execFileSync(
    ffmpegPath,
    [
      "-y",
      "-i",
      wav,
      "-vn",
      "-af",
      "loudnorm=I=-14:TP=-1.5:LRA=9",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "112k",
      mp3,
    ],
    { stdio: "inherit" },
  );
}

let totalBytes = 0;
for (const f of readdirSync(OUT_DIR)) {
  const sz = statSync(join(OUT_DIR, f)).size;
  totalBytes += sz;
  console.log(`  [track] ${f}: ${(sz / 1_000_000).toFixed(2)} MB`);
}
console.log(`[build-concert-tracks] Total audio footprint: ${(totalBytes / 1_000_000).toFixed(2)} MB`);
