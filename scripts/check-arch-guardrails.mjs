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

const uiSource = files
  .filter(path => path === "src/App.tsx" || (path.startsWith("src/ui/") && path.endsWith(".tsx")))
  .map(read).join("\n");
for (const [name, pattern] of [
  ["arbitrary hex colors", /\[#[\da-f]{3,8}\]/gi],
  ["rgb()/rgba() calls", /\brgba?\(/gi],
  ["arbitrary text utilities", /text-\[[^\]]+\]/g],
  ["arbitrary z-index", /z-\[[^\]]+\]/g],
  ["arbitrary radii", /rounded-\[[^\]]+\]/g],
  ["inline colors", /style\s*=\s*\{\s*\{[^{}]*(?:#[\da-f]{3,8}|\brgba?\()/gi],
]) {
  limit(`UI ${name}`, uiSource.match(pattern)?.length ?? 0, 0);
}
const recipes = read("src/styles.css").replace(/@theme\s*\{[^{}]*\}/g, "");
limit("Raw hex outside @theme", recipes.match(/#[\da-f]{3,8}/gi)?.length ?? 0, 0);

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

limit("OpenAIR in CREDITS.txt", read("public/audio/CREDITS.txt").match(/OpenAIR/gi)?.length ?? 0, 0);


const sourceFiles = files.filter(path => path.startsWith("src/"));
const pointsMaterialSites = sourceFiles.reduce((count, path) => count + (read(path).match(/\bnew\s+(?:THREE\.)?PointsMaterial\s*\(/g)?.length ?? 0), 0);
limit("PointsMaterial sites", pointsMaterialSites, 0);
for (const [path, ceiling] of [
  ["src/engine/ObservatoryEngine.ts", 1150],
  ["src/engine/scenes/PocketUniverseScene.ts", 1000],
  ["src/engine/scenes/DropletQCDScene.ts", 1050],
  ["src/engine/scenes/GeometryCosmosScene.ts", 1000],
  ["src/engine/scenes/SurfaceSkyScene.ts", 1000],
  ["src/engine/scenes/DimensionsScene.ts", 1000],
  ["src/engine/scenes/RedemptionCCCScene.ts", 800],
  ["src/engine/scenes/PhotoidTimeScene.ts", 850],
  ["src/engine/scenes/SolarSystemScene.ts", 800],
  ["src/engine/scenes/solar/SolarCameraAndFocusController.ts", 600],
  ["src/engine/scenes/redemption/CalabiYauBuilder.ts", 550],
  ["src/engine/scenes/photoid/PhotoidClocksBuilder.ts", 550],
  ["src/engine/shaders/cosmos.ts", 850],
  ["src/state/observatoryStore.ts", 850],
  ["src/state/liveConsequence.ts", 160],
  ["src/ui/SagaMapOverlay.tsx", 580],
  ["src/ui/saga/SagaSkyCanvas.tsx", 420],
  ["src/ui/saga/sagaRailScroll.ts", 220],
  ["src/ui/saga/paintSpiralGalaxy.ts", 180],
  ["src/ui/acts/RedCoastControls.tsx", 620],
  ["src/ui/acts/SolarTimelinePanel.tsx", 480],
]) {
  const source = read(path);
  limit(`${path} lines`, source.split("\n").length - Number(source.endsWith("\n")), ceiling);
}
const stripCodeNoise = src =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/`(?:\\.|[^\\`])*`/gs, '""')
    .replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
const isCodeFile = p => /\.[cm]?[jt]sx?$/i.test(p);

for (const [path, className, subDir] of [
  ["src/engine/scenes/GeometryCosmosScene.ts", "GeometryCosmosScene", "src/engine/scenes/geometry/"],
  ["src/engine/scenes/SurfaceSkyScene.ts", "SurfaceSkyScene", "src/engine/scenes/surface/"],
  ["src/engine/scenes/DimensionsScene.ts", "DimensionsScene", "src/engine/scenes/dimensions/"],
]) {
  const cleaned = stripCodeNoise(read(path));
  const hasDirectClass = new RegExp(`\\bexport\\s+class\\s+${className}\\s+implements\\s+ISceneController\\b`).test(cleaned);
  limit(`${path} missing direct export class ${className}`, hasDirectClass ? 0 : 1, 0);
  for (const subPath of files.filter(p => p.startsWith(subDir) && isCodeFile(p))) {
    const src = read(subPath);
    limit(`${subPath} lines`, src.split("\n").length - Number(src.endsWith("\n")), 950);
  }
}
for (const sceneFile of files.filter(p => p.startsWith("src/engine/scenes/") && isCodeFile(p))) {
  const lines = read(sceneFile).split("\n").length - Number(read(sceneFile).endsWith("\n"));
  if (lines > 1150) limit(`Unexpectedly large scene module ${sceneFile}`, lines, 1150);
}
for (const shaderFile of files.filter(p => p.startsWith("src/engine/shaders/") && isCodeFile(p))) {
  const lines = read(shaderFile).split("\n").length - Number(read(shaderFile).endsWith("\n"));
  if (lines > 1100) limit(`Unexpectedly large shader module ${shaderFile}`, lines, 1100);
}
for (const stateFile of files.filter(p => p.startsWith("src/state/") && isCodeFile(p))) {
  const lines = read(stateFile).split("\n").length - Number(read(stateFile).endsWith("\n"));
  if (lines > 850) limit(`Unexpectedly large state module ${stateFile}`, lines, 850);
}

const countInlineGlsl = list =>
  list.reduce((count, path) => {
    const src = read(path);
    return count + (src.match(/new\s+THREE\.ShaderMaterial\s*\(/g)?.length ?? 0) + (src.match(/void\s+main\s*\(/g)?.length ?? 0);
  }, 0);
const pocketFiles = files.filter(path => path === "src/engine/scenes/PocketUniverseScene.ts" || path.startsWith("src/engine/scenes/pocket/"));
limit("PocketUniverseScene+pocket/ inline GLSL blocks", countInlineGlsl(pocketFiles), 0);
const geometryFiles = files.filter(path => path === "src/engine/scenes/GeometryCosmosScene.ts" || path.startsWith("src/engine/scenes/geometry/"));
limit("GeometryCosmosScene+geometry/ inline GLSL ratchet", countInlineGlsl(geometryFiles), 14);
const surfaceFiles = files.filter(path => path === "src/engine/scenes/SurfaceSkyScene.ts" || path.startsWith("src/engine/scenes/surface/"));
limit("SurfaceSkyScene+surface/ inline GLSL ratchet", countInlineGlsl(surfaceFiles), 14);
const dimensionsFiles = files.filter(path => path === "src/engine/scenes/DimensionsScene.ts" || path.startsWith("src/engine/scenes/dimensions/"));
limit("DimensionsScene+dimensions/ inline GLSL ratchet", countInlineGlsl(dimensionsFiles), 13);

const stripLineNoise = src =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]+/g, ""))
    .replace(/\/\/[^\n]*/g, "")
    .replace(/`(?:\\.|[^\\`])*`/gs, m => m.replace(/[^\n]+/g, '""'))
    .replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');

const isTypeOnlyLine = trimmed =>
  /^(?:export\s+)?(?:interface|type)\b/.test(trimmed)
  || /:\s*(?:readonly\s+)?(?:Array<|ReadonlyArray<|Record<|Map<|Set<|Partial<)?\{[^}]*;[^}]*\}/.test(trimmed)
  || /\bnew\s+(?:Map|Set)<[^>]*\{[^}]*;[^}]*\}[^>]*>/.test(trimmed)
  || /^\|\s*\{[^}]*;/.test(trimmed)
  || /^(?:export\s+)?function\s+\w+\([^)]*\{[^}]*;[^}]*\}[^)]*\)/.test(trimmed);

const stripForHeaders = line => {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    const m = /^for\s*\(/.exec(rest);
    if (m && (i === 0 || !/[\w$]/.test(line[i - 1]))) {
      let j = i + m[0].length;
      let depth = 1;
      while (j < line.length && depth > 0) {
        if (line[j] === "(") depth++;
        else if (line[j] === ")") depth--;
        j++;
      }
      out += "for()";
      i = j;
    } else {
      out += line[i++];
    }
  }
  return out;
};

const packedViolations = [];
for (const path of files.filter(p => /\.(?:ts|tsx)$/i.test(p))) {
  const lines = stripLineNoise(read(path)).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.length > 400) {
      packedViolations.push(`${path}:${i + 1} (${trimmed.length} code chars)`);
      continue;
    }
    if (!isTypeOnlyLine(trimmed)) {
      const withoutForHeader = stripForHeaders(trimmed);
      const semiCount = withoutForHeader.match(/;/g)?.length ?? 0;
      if (semiCount > 3) {
        packedViolations.push(`${path}:${i + 1} (${semiCount} statements on 1 line)`);
      }
    }
  }
}
if (packedViolations.length > 0) {
  for (const v of packedViolations.slice(0, 10)) console.error(`  packed: ${v}`);
}
limit("Horizontally packed code lines", packedViolations.length, 0);

// Permanent hygiene guardrails: zero personal host paths, zero AI-tool markers, zero sprint/cycle comments in public code
const hygieneFiles = [
  "package.json",
  "README.md",
  "README.ru.md",
  "README.zh-CN.md",
  "public/audio/CREDITS.txt",
  ...files.filter(p => isCodeFile(p) && !/\.test\.[jt]sx?$/.test(p)),
  ...readdirSync("scripts", { withFileTypes: true })
    .filter(e => e.isFile() && /\.(?:mjs|py)$/.test(e.name))
    .map(e => `scripts/${e.name}`),
];
const hostPathLeaks = [];
const aiMarkerLeaks = [];
const sprintCommentLeaks = [];
const aiPattern = /\b(?:claude|gpt-[0-9]|openai|anthropic|gemini-[0-9]|bifrost|opencode|chatgpt|copilot|subagent|ai-generated)\b/i;
for (const p of hygieneFiles) {
  if (!existsSync(p)) continue;
  const text = read(p);
  if (/\/(?:home|srv)\/[A-Za-z0-9._-]+/.test(text) && p !== "scripts/check-arch-guardrails.mjs") {
    hostPathLeaks.push(p);
  }
  if (!p.startsWith("scripts/") && aiPattern.test(text)) {
    aiMarkerLeaks.push(p);
  }
  if (p.startsWith("src/") && /\b(?:Cycle|Wave)\s+[0-9]+\b/.test(text)) {
    sprintCommentLeaks.push(p);
  }
}
if (hostPathLeaks.length) console.error("  host-path leaks:", hostPathLeaks);
if (aiMarkerLeaks.length) console.error("  ai-marker leaks:", aiMarkerLeaks);
if (sprintCommentLeaks.length) console.error("  sprint-comment leaks:", sprintCommentLeaks);
limit("Personal host path leaks", hostPathLeaks.length, 0);
limit("AI-marker leaks in public/src/README", aiMarkerLeaks.length, 0);
limit("Sprint Cycle/Wave comments in src/", sprintCommentLeaks.length, 0);
