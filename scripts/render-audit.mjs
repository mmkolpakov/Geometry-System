#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { closeSync, openSync, unlinkSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const out = "artifacts/render-audit";
const audioOnly = process.argv.includes("--audio-only");
const read = file => readFileSync(file, "utf8");
const report = { version: JSON.parse(read("package.json")).version, failures: [], warnings: [] };
mkdirSync(out, { recursive: true });

async function audioAudit() {
  const { default: ffmpeg } = await import("ffmpeg-static");
  const rows = [];
  const log = `${out}/ffmpeg-${process.pid}.log`;
  for (const [dir, min, max] of [["tracks", -16, -12.5], ["voice", -18.5, -13.5]]) {
    const base = `public/audio/${dir}`;
    const files = readdirSync(base, { recursive: dir === "voice" }).filter(f => /\.mp3$/i.test(f)).sort();
    if (!files.length) throw new Error(`No MP3s found in ${base}`);
    for (const name of files) {
      const file = `${base}/${name}`;
      const fd = openSync(log, "w");
      let summary;
      try {
        const run = spawnSync(ffmpeg && existsSync(ffmpeg) ? ffmpeg : "ffmpeg", ["-hide_banner", "-nostats", "-i", file,
          "-af", "ebur128=peak=true", "-f", "null", "-"], { stdio: ["ignore", "ignore", fd] });
        if (run.error) throw run.error;
        if (run.status !== 0) throw new Error(`${file}: ${read(log).slice(-300)}`);
        // Ignore running measurements; only parse the final integrated summary.
        summary = read(log).split("Summary:").at(-1);
      } finally {
        closeSync(fd);
        unlinkSync(log);
      }
      const lufs = Number(summary.match(/I:\s*(-?[\d.]+) LUFS/)?.[1]);
      const truePeak = Number(summary.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1]);
      if (!Number.isFinite(lufs + truePeak)) throw new Error(`Cannot measure ${file}: ${summary.slice(-300)}`);
      const loudnessOK = lufs >= min && lufs <= max;
      const peakOK = truePeak <= -1;
      if (!loudnessOK) report.warnings.push(`${file}: ${lufs} LUFS`);
      if (!peakOK) (truePeak > -0.8 ? report.failures : report.warnings).push(`${file}: ${truePeak} dBTP`);
      rows.push({ file, lufs, truePeak, loudnessOK, peakOK });
    }
  }
  return rows;
}

function chimneyAudit() {
  const py = read("scripts/build-pocket647-blender.py");
  const ts = read("src/engine/scenes/PocketUniverseScene.ts");
  const cottage = py.match(/cx, cy = ([-\d.]+), ([-\d.]+)\s+gz = island_height\(cx, cy\) - ([\d.]+)/);
  const pots = [...py.matchAll(/add_bm_cyl\(bm, \(cx - ([\d.]+), cy \+ ([\d.]+), gz \+ ([\d.]+)\), [\d.]+, [\d.]+, ([\d.]+), 10, "timber"/g)];
  const ground = ts.match(/chimY = islandGroundY\(([-\d.]+), ([-\d.]+)\) - ([\d.]+) \+ ([\d.]+);/);
  const x = ts.match(/chimX = ([-\d.]+);/);
  const z = ts.match(/chimZ = ([-\d.]+);/);
  if (!cottage || pots.length !== 2 || !ground || !x || !z) return { ok: false, reason: "Unrecognized chimney coordinates" };
  // Blender (x,y,z) -> Three (x,z,-y). Compare the midpoint of the two flue rims relative to terrain.
  const [, cx, cy, inset] = cottage.map(Number);
  const midpoint = fn => pots.reduce((sum, pot) => sum + fn(pot.map(Number)), 0) / 2;
  const chimney = [cx - midpoint(p => p[1]), midpoint(p => p[3] + p[4] / 2) - inset, -cy - midpoint(p => p[2])];
  const smoke = [+x[1], +ground[4] - ground[3], +z[1]];
  const ok = cx === +ground[1] && -cy === +ground[2] && chimney.every((v, i) => Math.abs(v - smoke[i]) <= 0.002);
  return { ok, chimney, smoke };
}

function inspectDOM() {
  const visible = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getClientRects().length;
  function duplicates(values) {
    const counts = new Map();
    for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts].filter(([, count]) => count > 1);
  }
  const ids = [...document.querySelectorAll("[data-testid]")].filter(visible).map(el => el.dataset.testid);
  const icons = document.querySelectorAll(':is([data-hud-role="topbar"],[data-hud-role="transport-dock"],[data-hud-role="footer"]) svg path');
  const duplicateTestIds = duplicates(ids);
  const duplicateIcons = duplicates([...icons].filter(visible).map(p => p.getAttribute("d")));
  const tomoko = ids.filter(id => id === "tomoko-toggle-button").length;
  const overflowPx = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  return { duplicateTestIds, duplicateIcons, tomoko, overflowPx,
    ok: !duplicateTestIds.length && !duplicateIcons.length && tomoko === 1 && overflowPx === 0 };
}

// Decode the captured PNGs in Chromium so telemetry and the sheet use exactly the saved pixels.
async function compose(frames) {
  const sheet = document.createElement("canvas");
  sheet.width = 1100;
  sheet.height = 1150;
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "#10141c";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = "white";
  ctx.font = "18px sans-serif";
  const metrics = [];
  for (const [i, { src, label }] of frames.entries()) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const pixels = canvas.getContext("2d");
    pixels.drawImage(image, 0, 0);
    const data = pixels.getImageData(0, 0, image.width, image.height).data;
    let luma = 0, saturation = 0, blue = 0, black = 0, white = 0;
    const count = data.length / 4;
    for (let j = 0; j < data.length; j += 4) {
      const r = data[j], g = data[j + 1], b = data[j + 2];
      const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
      const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      luma += y;
      saturation += hi ? (hi - lo) / hi : 0;
      blue += Math.max(0, b - (r + g) / 2) / 255;
      if (y < 0.01) black++;
      if (lo >= 250) white++;
    }
    metrics.push({ meanLuma: luma / count, meanSaturation: saturation / count, blueExcess: blue / count,
      nearBlackPct: black / count, clippedWhitePct: white / count });
    const mobile = image.height > image.width;
    const x = mobile ? 730 : 10 + (i % 2) * 360;
    const y = mobile ? 10 : 10 + Math.floor(i / 2) * 230;
    ctx.fillText(label, x, y + 17);
    ctx.drawImage(image, x, y + 24, mobile ? 360 : 352, mobile ? 740 : 198);
  }
  return { metrics, png: sheet.toDataURL().split(",")[1] };
}

async function visualAudit() {
  if (!existsSync("dist/index.html")) throw new Error("Run npm run build first");
  const { chromium } = await import("@playwright/test");
  const { preview } = await import("vite");
  const acts = ["red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest",
    "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time"];
  report.geometry = chimneyAudit();
  if (!report.geometry.ok) report.warnings.push("Act 09 chimney and smoke coordinates do not match");
  const jobs = acts.map((act, i) => ({ act, label: `${String(i + 1).padStart(2, "0")} ${act}`, width: 1280, height: 720, extraQuery: "", fileBase: act }));
  jobs.push(
    { act: "dimensions", label: "08b flatten2d", width: 1280, height: 720, extraQuery: "&dim=flatten2d&flatten=0.48", fileBase: "dimensions-flatten2d", sheetExclude: true },
    { act: "pocket-universe", label: "Mobile", width: 360, height: 740, extraQuery: "", fileBase: "mobile" },
    { act: "pocket-universe", label: "Desktop", width: 1440, height: 810, extraQuery: "", fileBase: "desktop" },
  );
  const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
    async function capture({ act, label, width, height, extraQuery = "", fileBase, sheetExclude = false }) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
      try {
        const clean = width === 1280;
        const url = `/?testMode=1&${clean ? "clean=1&t=2.5&" : ""}act=${act}${extraQuery}`;
        await page.goto(base + url, { waitUntil: "networkidle", timeout: 90000 });
        const audit = await page.evaluate(() => window.__EPHEMERIS_AUDIT__ ?? null);
        if (audit?.act !== act) report.warnings.push(`${label}: missing or unexpected snapshot`);
        const row = { label, url, width, height, errors, audit, sheetExclude };
        if (!clean) {
          const dom = row.dom = await page.evaluate(inspectDOM);
          if (!dom.ok) {
            const duplicate = dom.duplicateTestIds.length || dom.duplicateIcons.length || dom.tomoko > 1;
            (width === 360 && duplicate ? report.failures : report.warnings).push(`${label}: DOM ${JSON.stringify(dom)}`);
          }
        }
        if (width !== 1440) {
          // Let async Draco GLB decoding finish so no cell ever captures a fallback primitive.
          row.audit = await page.evaluate(async (actName) => {
            const geometries = () => window.__EPHEMERIS_AUDIT__?.geometries ?? 0;
            const hasGlb = (sub) =>
              window.__EPHEMERIS_OBS__?.().assets?.loadedModels?.some((m) => m.url.includes(sub)) ?? false;
            const until = async (pred, budgetMs) => {
              const deadline = performance.now() + budgetMs;
              while (!pred() && performance.now() < deadline) {
                await new Promise(resolve => setTimeout(resolve, 50));
              }
            };
            await until(() => geometries() >= 14, 8000);
            if (actName === "pocket-universe") await until(() => hasGlb("pocket_universe_647"), 8000);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            return window.__EPHEMERIS_AUDIT__ ?? null;
          }, act) ?? row.audit;
          row.screenshot = `${out}/${fileBase}.png`;
          await page.screenshot({ path: row.screenshot, timeout: 90000 });
        }
        return row;
      } finally {
        await page.close();
        for (const error of errors) report.failures.push(`${label}: ${error}`);
      }
    }
    report.visual = [];
    for (let i = 0; i < jobs.length; i += 4) {
      report.visual.push(...await Promise.all(jobs.slice(i, i + 4).map(capture)));
    }
    const frames = report.visual.filter(row => row.screenshot && !row.sheetExclude);
    const page = await browser.newPage();
    const { metrics, png } = await page.evaluate(compose, frames.map(({ label, screenshot }) => ({
      label, src: `data:image/png;base64,${readFileSync(screenshot, "base64")}`,
    })));
    writeFileSync(`${out}/contact-sheet.png`, Buffer.from(png, "base64"));
    frames.forEach((row, i) => {
      Object.assign(row, metrics[i]);
      if (row.nearBlackPct > 0.995 || row.meanLuma < 0.002) report.failures.push(`${row.label}: blank screen`);
    });
  } finally {
    await browser?.close();
    await server.close();
  }
}

try {
  if (!audioOnly) await visualAudit();
  if (audioOnly || process.argv.includes("--with-audio")) report.audio = await audioAudit();
} catch (error) {
  report.error = error.message;
  console.error(error);
  process.exitCode = 2;
}
const output = `${out}/${audioOnly ? "audio" : "audit"}.json`;
writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
for (const message of report.warnings) console.warn("WARN", message);
for (const message of report.failures) console.error("FAIL", message);
console.log(`${output}: ${report.visual?.length ?? 0} views, ${report.audio?.length ?? 0} audio files, ${report.failures.length} failures, ${report.warnings.length} warnings`);
if (report.failures.length) process.exitCode = 1;
