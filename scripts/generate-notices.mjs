import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
let result =
  "# Application license\n\n" +
  readFileSync("LICENSE", "utf8") +
  "\n\n# Third-party notices\n\n";

for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || pkg.link) continue;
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

mkdirSync("public", { recursive: true });
writeFileSync(
  "public/THIRD_PARTY_NOTICES.txt",
  result
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n"),
);
