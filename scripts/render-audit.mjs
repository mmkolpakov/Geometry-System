#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { closeSync, openSync, unlinkSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { act09AuditPasses } from "./render-audit-helpers.mjs";
import { ACTS, framesForTier } from "./visual-matrix.manifest.mjs";

const out = "artifacts/render-audit";
const audioOnly = process.argv.includes("--audio-only");
const tier = process.argv.find((arg) => arg.startsWith("--tier="))?.slice("--tier=".length) ?? "pr";
const read = file => readFileSync(file, "utf8");
const report = { version: JSON.parse(read("package.json")).version, failures: [], warnings: [] };
mkdirSync(out, { recursive: true });

async function audioAudit() {
  const { default: ffmpeg } = await import("ffmpeg-static");
  const rows = [];
  const log = `${out}/ffmpeg-${process.pid}.log`;
  for (const [dir, min, max] of [["tracks", -16, -12.5], ["voice", -18.5, -13.5]]) {
    const base = `public/audio/${dir}`;
    const extRe = /\.ogg$/i;
    const files = readdirSync(base, { recursive: dir === "voice" }).filter(f => extRe.test(f)).sort();
    if (!files.length) throw new Error(`No audio files found in ${base}`);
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

function computePocket647LayoutHash(layout) {
  const fmt = (v) => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);
  const cot = layout.cottage;
  const chm = layout.chimney;
  const rows = [
    `${cot.id}|cottage|${fmt(cot.x)}|${fmt(cot.y)}|${fmt(cot.groundInset)}`,
    `${chm.id}|chimney|${fmt(cot.x + chm.offsetX)}|${fmt(cot.y + chm.offsetY)}|${fmt(chm.rimHeightAboveGround)}`,
    `${layout.bridge.id}|bridge|${fmt(layout.bridge.x)}|${fmt(layout.bridge.y)}|${fmt(0)}`,
    `${layout.garden.id}|garden|${fmt(layout.garden.x)}|${fmt(layout.garden.y)}|${fmt(0)}`,
    `${layout.gate.id}|gate|${fmt(layout.gate.x)}|${fmt(layout.gate.y)}|${fmt(layout.gate.groundInset)}`,
    `${layout.pedestal.id}|pedestal|${fmt(layout.pedestal.x)}|${fmt(layout.pedestal.y)}|${fmt(layout.pedestal.topOffset)}`,
  ];
  for (const pot of chm.pots) {
    rows.push(
      `${pot.id}|chimney-pot|${fmt(cot.x + pot.dx)}|${fmt(cot.y + pot.dy)}|${fmt(pot.zCenter + pot.depth * 0.5)}`,
    );
  }
  for (const oak of layout.oaks) {
    rows.push(`${oak.id}|oak|${fmt(oak.x)}|${fmt(oak.y)}|${fmt(oak.height)}`);
  }
  rows.sort();
  let h = 0x811c9dc5;
  const joined = rows.join("\n");
  for (let i = 0; i < joined.length; i++) {
    h ^= joined.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function chimneyAudit() {
  const layout = JSON.parse(read("src/data/layouts/pocket-647.v1.json"));
  const py = read("scripts/build-pocket647-blender.py");
  const ts =
    read("src/engine/scenes/PocketUniverseScene.ts") +
    "\n" +
    read("src/engine/scenes/pocket/PocketTerrainBuilder.ts");
  const layoutHash = computePocket647LayoutHash(layout);
  const pyUsesSsot = py.includes("pocket-647.v1.json");
  const tsUsesSsot = ts.includes("pocket-647.v1.json");
  const pots = layout.chimney.pots ?? [];
  if (!pyUsesSsot || !tsUsesSsot || pots.length !== 2) {
    return { ok: false, layoutHash, pyUsesSsot, tsUsesSsot, reason: "Missing pocket-647.v1.json SSOT wiring or twin flue pots" };
  }
  const { cottage, chimney } = layout;
  const meanX = pots.reduce((s, p) => s + cottage.x + p.dx, 0) / pots.length;
  const meanY = pots.reduce((s, p) => s + cottage.y + p.dy, 0) / pots.length;
  const meanRim = pots.reduce((s, p) => s + p.zCenter + p.depth / 2, 0) / pots.length;
  const chimneyPos = [meanX, meanRim - cottage.groundInset, -meanY];
  const expectedRim = chimney.rimHeightAboveGround - cottage.groundInset;
  const ok =
    Math.abs(meanX - (cottage.x + chimney.offsetX)) <= 0.002 &&
    Math.abs(meanY - (cottage.y + chimney.offsetY)) <= 0.002 &&
    Math.abs(chimneyPos[1] - expectedRim) <= 0.002 &&
    layout.oaks.length === 7;
  return { ok, layoutHash, oakCount: layout.oaks.length, chimney: chimneyPos, pyUsesSsot, tsUsesSsot };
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
  const { withPreviewBrowser } = await import("./_lib/playwrightHarness.mjs");
  const sceneProfiles = JSON.parse(read("src/data/scene-profiles.v1.json"));
  report.geometry = chimneyAudit();
  if (!report.geometry.ok) report.failures.push("Act 09 pocket-647.v1.json layout SSOT mismatch");
  const jobs = framesForTier(tier).map((frame) => ({
    ...frame,
    label: frame.id,
  }));
  await withPreviewBrowser(async ({ browser, baseUrl: base }) => {
    async function capture({ act, label, width, height, extraQuery = "", fileBase, sheetExclude = false }) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
      try {
        const clean = true;
        const url = `/?clean=1${extraQuery}`;
        await page.goto(base + url, { waitUntil: "domcontentloaded", timeout: 30000 });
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
        {
          // Let async Draco GLB decoding and scene diagnostics settle so no cell captures a fallback primitive.
          const settled = await page.evaluate(async ({ actName, settleBudget }) => {
            const geometries = () => window.__EPHEMERIS_AUDIT__?.geometries ?? 0;
            const hasGlb = (sub) =>
              window.__EPHEMERIS_OBS__?.().assets?.loadedModels?.some((m) => m.url.includes(sub)) ?? false;
            const isReady = () => Boolean(window.__EPHEMERIS_AUDIT__?.ready);
            const until = async (pred, budgetMs) => {
              const deadline = performance.now() + budgetMs;
              while (!pred() && performance.now() < deadline) {
                await new Promise(resolve => setTimeout(resolve, 50));
              }
            };
            await until(() => geometries() >= 14 && isReady(), settleBudget);
            if (actName === "pocket-universe") {
              await until(() => hasGlb("pocket_universe_647") && isReady(), settleBudget);
            }
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            const auditSnapshot = window.__EPHEMERIS_AUDIT__ ?? null;
            const obs = window.__EPHEMERIS_OBS__?.() ?? null;
            const glbLoaded = actName === "pocket-universe"
              ? Boolean(obs?.assets?.loadedModels?.some((model) => model.url.includes("pocket_universe_647")))
              : true;
            return {
              audit: auditSnapshot ? {
                ...auditSnapshot,
                glbLoaded,
                fallback: Boolean(auditSnapshot.diagnostics?.assets?.fallbackActive),
              } : null,
              trace: window.__EPHEMERIS_TRACE__?.() ?? null,
            };
          }, { actName: act, settleBudget: tier === "release" ? 3000 : 8000 });
          if (settled?.audit) row.audit = settled.audit;
          if (settled?.trace) row.traceCounters = settled.trace.counters;
          if (act === "pocket-universe" && !act09AuditPasses(row.audit)) {
            report.failures.push(`${label}: Act 09 requires ready=true, glbLoaded=true, fallback=false, invariantsFailed=0 (got ${JSON.stringify({
              ready: row.audit?.ready,
              glbLoaded: row.audit?.glbLoaded,
              fallback: row.audit?.fallback,
              invariantsFailed: row.audit?.invariantsFailed,
            })})`);
          }
          // Deep per-scene diagnostic & trace invariants (zero silent fallbacks / zero dropped spans)
          if (clean) {
            const diag = row.audit?.diagnostics;
            if (!diag) {
              report.failures.push(`${label}: missing scene diagnostics`);
            } else {
              const failedInvs = (diag.invariants ?? []).filter(inv => !inv.ok && inv.severity === "error");
              for (const inv of failedInvs) {
                report.failures.push(`${label}: invariant ${inv.id} failed (actual=${inv.actual}, expected=${inv.expected})`);
              }
              if (act === "pocket-universe" && diag.layoutHash !== report.geometry.layoutHash) {
                report.failures.push(`${label}: layoutHash mismatch runtime=${diag.layoutHash} vs ssot=${report.geometry.layoutHash}`);
              }
              if (diag.assets?.fallbackActive) {
                report.failures.push(`${label}: sticky fallback active after settle`);
              }
            }
            if ((row.traceCounters?.dropped ?? 0) > 0) {
              report.failures.push(`${label}: trace ring dropped ${row.traceCounters.dropped} spans`);
            }
            if ((row.audit?.drawCalls ?? 0) <= 0 || (row.audit?.triangles ?? 0) <= 0) {
              report.failures.push(`${label}: zero rendered drawCalls/triangles`);
            }
            const budget = sceneProfiles.acts?.[act]?.budgets;
            if (budget && row.audit) {
              if (row.audit.drawCalls > budget.drawCallsMax) {
                report.warnings.push(`${label}: drawCalls ${row.audit.drawCalls} > budget ${budget.drawCallsMax}`);
              }
              if (row.audit.triangles > budget.trianglesMax) {
                report.warnings.push(`${label}: triangles ${row.audit.triangles} > budget ${budget.trianglesMax}`);
              }
              if (row.audit.textures > budget.texturesMax) {
                report.warnings.push(`${label}: textures ${row.audit.textures} > budget ${budget.texturesMax}`);
              }
            }
          }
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
    // Multi-act lifecycle & GPU resource stability trace check (step across all 10 acts in one live page)
    const switchPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const switchErrors = [];
    switchPage.on("pageerror", e => switchErrors.push(e.message));
    try {
      const transitions = [];
      await switchPage.goto(`${base}/?testMode=1&t=2.5&act=red-coast`, { waitUntil: "networkidle", timeout: 90000 });
      const seenActs = new Set();
      const firstSnap = await switchPage.evaluate(() => window.__EPHEMERIS_AUDIT__ ?? null);
      if (firstSnap?.act) {
        seenActs.add(firstSnap.act);
        transitions.push({
          act: firstSnap.act,
          geometries: firstSnap.geometries,
          textures: firstSnap.textures,
          invariantsFailed: typeof firstSnap.invariantsFailed === "number" ? firstSnap.invariantsFailed : -1,
        });
      }
      for (let step = 0; step < 9; step++) {
        const expectedAct = ACTS[step + 1];
        const minEnters = step + 2;
        await switchPage.keyboard.press("ArrowRight");
        await switchPage.waitForFunction(
          ({ target, enters }) => {
            const a = window.__EPHEMERIS_AUDIT__;
            const tr = window.__EPHEMERIS_TRACE__?.();
            const glbLoaded = target !== "pocket-universe" || Boolean(
              window.__EPHEMERIS_OBS__?.().assets?.loadedModels?.some((model) =>
                model.url.includes("pocket_universe_647"),
              ),
            );
            return Boolean(
              a &&
                a.act === target &&
                a.ready === true &&
                (target !== "pocket-universe" || (
                  glbLoaded &&
                  a.invariantsFailed === 0 &&
                  !a.diagnostics?.assets?.fallbackActive
                )) &&
                (tr?.counters?.byKind?.["act:enter"] ?? 0) >= enters,
            );
          },
          { target: expectedAct, enters: minEnters },
          { timeout: 8000 },
        ).catch(() => {});
        const snap = await switchPage.evaluate(() => window.__EPHEMERIS_AUDIT__ ?? null);
        if (snap?.act) {
          seenActs.add(snap.act);
          transitions.push({
            act: snap.act,
            geometries: snap.geometries,
            textures: snap.textures,
            invariantsFailed: typeof snap.invariantsFailed === "number" ? snap.invariantsFailed : -1,
          });
        }
      }
      const fullTrace = await switchPage.evaluate(() => window.__EPHEMERIS_TRACE__?.() ?? null);
      report.lifecycleTrace = {
        visitedActs: [...seenActs],
        transitions,
        counters: fullTrace?.counters ?? null,
        drs: fullTrace?.drs ?? null,
      };
      if (!fullTrace) {
        report.failures.push("lifecycleTrace: window.__EPHEMERIS_TRACE__ missing");
      } else {
        if (fullTrace.counters.dropped > 0) {
          report.failures.push(`lifecycleTrace: dropped=${fullTrace.counters.dropped}`);
        }
        if (fullTrace.counters.errorCount > 0) {
          report.failures.push(`lifecycleTrace: errorCount=${fullTrace.counters.errorCount}`);
        }
        if ((fullTrace.counters.byKind["act:enter"] ?? 0) < 10) {
          report.failures.push(`lifecycleTrace: expected >= 10 act:enter spans (got ${fullTrace.counters.byKind["act:enter"]})`);
        }
        if (seenActs.size !== 10) {
          report.failures.push(`lifecycleTrace: expected all 10 acts visited (got ${seenActs.size})`);
        }
        const badTransition = transitions.find(t => t.invariantsFailed !== 0);
        if (badTransition) {
          report.failures.push(`lifecycleTrace: transition to ${badTransition.act} reported invariantsFailed=${badTransition.invariantsFailed}`);
        }
      }
      for (const err of switchErrors) report.failures.push(`lifecycleTrace: ${err}`);
    } finally {
      await switchPage.close();
    }
  });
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
