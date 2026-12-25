import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, sep } from "node:path";

const BASELINE_WAVE_TESTS = 0;
const BASELINE_INLINE_LOCALE_RU = 0;
const read = path => readFileSync(path, "utf8");
const files = readdirSync("src", { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => `${entry.parentPath}/${entry.name}`.split(sep).join("/"));

function limit(label, count, baseline) {
  console.log(`${label}: ${count} / ${baseline}`);
  if (count > baseline) {
    console.error(`FAIL: ${label} exceeds the architectural ceiling by ${count - baseline}`);
    process.exitCode = 1;
  }
}

const isWaveTest = path => /^v\d+.*\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(basename(path));
const isWaveWrapper = path => /^wave_.*\.[cm]?[jt]sx?$/i.test(basename(path));
limit("Wave-numbered tests", files.filter(isWaveTest).length, BASELINE_WAVE_TESTS);
limit("Wave-wrapper files", files.filter(isWaveWrapper).length, 0);
limit("Non-engine wave tests", files.filter(path => !path.startsWith("src/engine/") && isWaveTest(path)).length, 0);
let inline = 0;
for (const path of files) {
  if (path.startsWith("src/content/locales/") || /\.test\.ts/.test(path)) continue;
  inline += read(path).match(/\blocale\s*===\s*["']ru["']/g)?.length ?? 0;
}
limit("Inline locale === ru", inline, BASELINE_INLINE_LOCALE_RU);

for (const name of ["scores", "voices", "samples", "waves"]) {
  const path = `src/engine/audio/${name}.ts`;
  if (existsSync(path)) limit(`Retired module ${path}`, 1, 0);
}
const audio = read("src/engine/cosmicAudio.ts");
limit("cosmicAudio.ts lines", audio.split("\n").length - Number(audio.endsWith("\n")), 650);
const solarPlanetBuilder = read("src/engine/scenes/solar/SolarPlanetBuilder.ts");
limit(
  "SolarPlanetBuilder.ts lines",
  solarPlanetBuilder.split("\n").length - Number(solarPlanetBuilder.endsWith("\n")),
  1050,
);

const renderer = read("scripts/render_concert_tracks.py");
for (const [name, text] of [["CREDITS.txt", read("public/audio/CREDITS.txt")], ["render_concert_tracks.py", renderer]]) {
  limit(`OpenAIR in ${name}`, text.match(/OpenAIR/gi)?.length ?? 0, 0);
}
// Check call sites, not historical manifest fixtures or permitted ensemble beds.
const soloist = /(?:^|_)(?:solo\w*|violin|cello|flute|oboe|clarinet|bassoon|contrabassoon|cor_anglais|english_horn|erhu|trumpet|piccolo|harp)(?:_|$)/i;
const calls = /\brender_note\s*\(\s*bank\s*\[\s*["'](\w+)["']|\bload_(\w+)\s*\(\s*(?:["'](\w+)["'])?/g;
const banned = [...renderer.matchAll(calls)].filter(match => match.slice(1).some(key => key && soloist.test(key)));
for (const match of banned) console.error(`render_concert_tracks.py: ${match[0]}`);
limit("SSO soloist calls", banned.length, 0);


const sourceFiles = files.filter(path => path.startsWith("src/"));
const pointsMaterialSites = sourceFiles.reduce((count, path) => count + (read(path).match(/\bnew\s+(?:THREE\.)?PointsMaterial\s*\(/g)?.length ?? 0), 0);
limit("PointsMaterial sites", pointsMaterialSites, 0);
for (const [path, ceiling] of [
  ["src/engine/ObservatoryEngine.ts", 1150],
  ["src/engine/scenes/PocketUniverseScene.ts", 1000],
  ["src/engine/scenes/DropletQCDScene.ts", 1050],
]) {
  const source = read(path);
  limit(`${path} lines`, source.split("\n").length - Number(source.endsWith("\n")), ceiling);
}

const pocketFiles = files.filter(path => path === "src/engine/scenes/PocketUniverseScene.ts" || path.startsWith("src/engine/scenes/pocket/"));
const pocketInlineGlsl = pocketFiles.reduce((count, path) => {
  const src = read(path);
  return count + (src.match(/new\s+THREE\.ShaderMaterial\s*\(/g)?.length ?? 0) + (src.match(/void\s+main\s*\(/g)?.length ?? 0);
}, 0);
limit("PocketUniverseScene+pocket/ inline GLSL blocks", pocketInlineGlsl, 0);
