import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
let result =
  "# Co-Authorship & Attribution Notice\n\n" +
  (existsSync("NOTICE") ? readFileSync("NOTICE", "utf8") + "\n\n" : "") +
  "# Application license (GNU AGPL-3.0-or-later + Section 7 Mandatory Co-Author Terms)\n\n" +
  readFileSync("LICENSE", "utf8") +
  (existsSync("LICENSE-ASSETS.md") ? "\n\n# Creative Assets License (CC BY-SA 4.0)\n\n" + readFileSync("LICENSE-ASSETS.md", "utf8") : "") +
  "\n\n# Third-party notices\n\n";

for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || pkg.devOptional || pkg.link) continue;
  const name = path.replace(/^node_modules\//, "");
  if (name.startsWith("@types/")) continue;
  const candidate = [
    "LICENSE",
    "LICENSE.md",
    "LICENSE.txt",
    "license",
    "LICENSE-MIT",
  ].find((file) => existsSync(join(path, file)));
  result += `## ${name} ${pkg.version}\n\nLicense: ${pkg.license ?? "see package"}\n\n`;
  if (candidate) result += readFileSync(join(path, candidate), "utf8") + "\n\n";
}

if (existsSync("public/textures/CREDITS.txt")) {
  result += "\n# Texture credits\n\n" + readFileSync("public/textures/CREDITS.txt", "utf8");
}
if (existsSync("public/models/CREDITS.txt")) {
  result += "\n# 3D model credits\n\n" + readFileSync("public/models/CREDITS.txt", "utf8");
}
if (existsSync("public/draco/draco_decoder.wasm")) {
  result +=
    "\n\n# Draco 3D Mesh Compression Decoder\n\n" +
    "Copyright 2016 The Draco Authors. Licensed under the Apache License, Version 2.0.\n" +
    "https://github.com/google/draco\n";
}
if (existsSync("public/audio/tracks")) {
  result +=
    "\n\n# Concert-Hall Audio Mastering Samples (public/audio/tracks/*.ogg)\n\n" +
    "1. Salamander Grand Piano V3 (Yamaha C5 Concert Grand)\n" +
    "   Author: Alexander Holm | Source: https://github.com/sfzinstruments/SalamanderGrandPiano\n" +
    "   License: Creative Commons Attribution 3.0 Unported (CC-BY 3.0).\n\n" +
    "2. Sonatina Symphonic Orchestra (Strings, Brass, Choir, Harp, Timpani & Percussion)\n" +
    "   Author: Mattias Westlund | Mirror: https://github.com/peastman/sso\n" +
    "   License: Creative Commons Sampling Plus 1.0.\n\n" +
    "3. Versilian Studios Chamber Orchestra 2 Community Edition (Pipe Organ & Orchestral Percussion)\n" +
    "   Author: Sam Gossner & Versilian Studios | Source: https://github.com/sgossner/VSCO-2-CE\n" +
    "   License: CC0 1.0 Universal (Public Domain Dedication).\n\n" +
    "4. Web Audio Acoustic Impulse Responses\n" +
    "   Source: https://github.com/GoogleChromeLabs/web-audio-samples\n" +
    "   License: Apache License 2.0.\n";
}

mkdirSync("public", { recursive: true });
writeFileSync(
  "public/THIRD_PARTY_NOTICES.txt",
  result
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n"),
);
