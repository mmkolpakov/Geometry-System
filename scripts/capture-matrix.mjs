#!/usr/bin/env node
/**
 * Permanent Multi-Case Visual QA & Observability Matrix Harness for Ephemeris (v15.5+).
 *
 * Features:
 *  - Captures multi-act, multi-submode, angle-variant, H-clean, and 390x844 mobile PNGs into `qa-artifacts/matrix/`
 *  - Collects live `window.__EPHEMERIS_OBS__()` render, asset, camera, and DOM clarity telemetry on every frame
 *  - Computes luminance histograms (`meanLuminance`, `crushedBlackPct`, `blownWhitePct`) with zero extra deps
 *  - Optional `--profile=hardware|software`, `--only=...`, and `--orbit-sweep=droplet-qcd` (18-angle 360° sweep + MP4 via ffmpeg)
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { withPreviewBrowser } from "./_lib/playwrightHarness.mjs";

const OUT_DIR = path.resolve("qa-artifacts/matrix");
const PORT = Number(process.env.MATRIX_PORT ?? 4183);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PROFILE =
  process.argv.find((a) => a.startsWith("--profile="))?.slice(10) ?? "software";
const ONLY =
  process.argv
    .find((a) => a.startsWith("--only="))
    ?.slice(7)
    .split(",")
    .filter(Boolean) ?? null;
const ORBIT_SWEEP_ACT =
  process.argv.find((a) => a.startsWith("--orbit-sweep="))?.slice(14) ?? null;
const SUITE =
  process.argv.find((a) => a.startsWith("--suite="))?.slice(8) ?? "full";
const MOTION_MODE = process.argv.includes("--motion");
const CONCURRENCY = Number(process.env.MATRIX_CONCURRENCY ?? 4);

mkdirSync(OUT_DIR, { recursive: true });

async function computePngLuminance(page, pngBuffer) {
  const b64 = pngBuffer.toString("base64");
  return page.evaluate(async (dataB64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${dataB64}`;
    await img.decode();
    const w = 240;
    const h = 150;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { meanLuminance: 0, crushedBlackPct: 0, blownWhitePct: 0 };
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let sum = 0;
    let crushed = 0;
    let blown = 0;
    const n = w * h;
    for (let i = 0; i < pixels.length; i += 4) {
      const lum = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
      sum += lum;
      if (lum < 12 / 255) crushed++;
      if (lum > 245 / 255) blown++;
    }
    return {
      meanLuminance: Number((sum / n).toFixed(4)),
      crushedBlackPct: Number(((crushed / n) * 100).toFixed(1)),
      blownWhitePct: Number(((blown / n) * 100).toFixed(1)),
    };
  }, b64);
}

const CASES = [
  // --- Act 01: Red Coast & Solar Scale (14 shots) ---
  { name: "01a-solar-default-ru.png", smoke: true, url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`, wait: 2000 },
  {
    name: "01b-solar-crisis-earth.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=crisis-deterrence`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("space-elevator");
      await page.waitForTimeout(2000);
    },
  },
  {
    name: "01c-solar-bunker-jupiter.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=bunker-era`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("bunker-jupiter");
      await page.waitForTimeout(2000);
    },
  },
  {
    name: "01d-solar-clean-h-no-orbits.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="solar-orbits-toggle"]').click();
      await page.keyboard.press("KeyH");
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "01e-solar-tiangong-css.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=real-2026`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="orbital-btn-tiangong"]').click();
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01f-solar-iss.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=real-2026`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="orbital-btn-iss"]').click();
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01g-solar-arktika-m1.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=real-2026`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="orbital-btn-arktika-m1"]').click();
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01h-solar-jwst.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=real-2026`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("jwst");
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01i-solar-voyager1.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=real-2026`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="sc-card-voyager-1"]').click();
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01j-solar-pluto-vault.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=bunker-era`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("pluto-vault");
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01k-solar-staircase-probe.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=crisis-deterrence`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("staircase-probe");
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01l-solar-gravity-bluespace.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=crisis-deterrence`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("gravity-bluespace");
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01m-solar-halo-city.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&era=bunker-era`,
    wait: 1400,
    action: async (page) => {
      await page.locator("select[aria-label]").selectOption("halo-city");
      await page.waitForTimeout(2200);
    },
  },
  {
    name: "01n-solar-physical-scale-c.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2&phys=1`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Импульс света c" }).click();
      await page.waitForTimeout(1600);
    },
  },

  // --- Act 02: Three Suns & Chaos (5 shots) ---
  { name: "02a-three-suns-chaotic-l3.png", smoke: true, url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L3&preset=chaotic&dv=0.001`, wait: 2200 },
  { name: "02b-three-suns-piano-trio.png", url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L2&preset=piano-trio-3d`, wait: 2000 },
  { name: "02c-three-suns-alpha-centauri.png", url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L2&preset=alpha-centauri`, wait: 2000 },
  { name: "02d-three-suns-figure8.png", url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L1&preset=figure8`, wait: 1800 },
  { name: "02e-three-suns-lidov-kozai.png", url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L2&preset=kozai-lidov`, wait: 2000 },

  // --- Act 03: Trisolaris Planetary Surface Sky (6 shots) ---
  { name: "03a-surface-default.png", smoke: true, url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1&preset=chaotic`, wait: 2000 },
  {
    name: "03b-surface-aim-sun.png",
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1&preset=chaotic`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="aim-sun-0"]').click();
      await page.waitForTimeout(1400);
    },
  },
  {
    name: "03c-surface-clean-h.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L2&preset=alpha-centauri`,
    wait: 1400,
    action: async (page) => {
      await page.keyboard.press("KeyH");
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "03d-surface-aim-sun-1.png",
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1&preset=chaotic`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="aim-sun-1"]').click();
      await page.waitForTimeout(1400);
    },
  },
  {
    name: "03e-surface-pendulum-avenue.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1&preset=chaotic`,
    wait: 1600,
    action: async (page) => {
      await page.evaluate(() => window.__EPHEMERIS_CAMERA_ORBIT__?.(-0.34, 0.01));
      await page.waitForTimeout(1000);
    },
  },
  { name: "03f-surface-lagrange-sky.png", url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L3&preset=lagrange`, wait: 2000 },

  // --- Act 04: Strong Force Droplet & Nuclear Pasta (11 shots) ---
  { name: "04a-droplet-battle-default.png", smoke: true, url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`, wait: 2000 },
  {
    name: "04b-droplet-battle-orbit-angle1.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1600,
    action: async (page) => {
      await page.evaluate(() => window.__EPHEMERIS_CAMERA_ORBIT__?.(Math.PI * 0.65, -0.15));
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "04c-droplet-battle-orbit-angle2.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1600,
    action: async (page) => {
      await page.evaluate(() => window.__EPHEMERIS_CAMERA_ORBIT__?.(-Math.PI * 0.55, 0.3));
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "04d-droplet-swordholder.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="droplet-swordholder-btn"]').click();
      await page.waitForTimeout(1800);
    },
  },
  {
    name: "04e-droplet-inspect-35m.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="droplet-inspect-btn"]').click();
      await page.waitForTimeout(1600);
    },
  },
  {
    name: "04f-droplet-pasta-gnocchi.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2&pasta=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("13.0");
      await page.waitForTimeout(900);
    },
  },
  {
    name: "04g-droplet-pasta-spaghetti.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2&pasta=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("13.75");
      await page.waitForTimeout(900);
    },
  },
  {
    name: "04h-droplet-pasta-lasagna.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2&pasta=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("13.95");
      await page.waitForTimeout(900);
    },
  },
  {
    name: "04i-droplet-pasta-antillasagna.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2&pasta=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("14.1");
      await page.waitForTimeout(900);
    },
  },
  {
    name: "04j-droplet-pasta-uniform-core.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2&pasta=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("14.45");
      await page.waitForTimeout(900);
    },
  },
  { name: "04k-droplet-battle-l1.png", url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L1`, wait: 1800 },

  // --- Act 05: Dark Forest & Gaia Neighborhood (4 shots) ---
  { name: "05a-dark-forest-gaia-l2.png", url: `${BASE_URL}/?lang=ru&act=dark-forest&depth=L2&radio=2026`, wait: 2000 },
  { name: "05b-dark-forest-l3.png", url: `${BASE_URL}/?lang=ru&act=dark-forest&depth=L3&radio=2026`, wait: 2000 },
  { name: "05c-dark-forest-spell-2080.png", url: `${BASE_URL}/?lang=ru&act=dark-forest&depth=L2&radio=2080`, wait: 2000 },
  { name: "05d-dark-forest-l1.png", url: `${BASE_URL}/?lang=ru&act=dark-forest&depth=L1&radio=2026`, wait: 1800 },

  // --- Act 06: Photoid & Time Dilation (4 shots) ---
  {
    name: "06a-photoid-strike-unbind.png",
    url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="photoid-unbind-btn"]').click();
      await page.waitForTimeout(2000);
    },
  },
  {
    name: "06b-photoid-gargantua.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="photoid-mode-dilation"]').click();
      await page.waitForTimeout(2000);
    },
  },
  {
    name: "06c-photoid-gargantua-horizon.png",
    url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="photoid-mode-dilation"]').click();
      await page.waitForTimeout(400);
      await page.locator('input[type="range"]').nth(1).fill("0.85");
      await page.waitForTimeout(1400);
    },
  },
  { name: "06d-photoid-l3-plots.png", url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L3`, wait: 2000 },

  // --- Act 07: Curvature, Warp Drive & Cosmology (5 shots) ---
  { name: "07a-geometry-curvature-k1.png", url: `${BASE_URL}/?lang=ru&act=geometry-cosmos&depth=L2&k=1`, wait: 1800 },
  { name: "07b-geometry-gw-ripples.png", url: `${BASE_URL}/?lang=ru&act=geometry-cosmos&depth=L2&gw=1`, wait: 1800 },
  { name: "07c-geometry-warp-2024.png", smoke: true, url: `${BASE_URL}/?lang=ru&act=geometry-cosmos&depth=L3&warp=1`, wait: 1800 },
  { name: "07d-geometry-saddle-k-minus1.png", url: `${BASE_URL}/?lang=ru&act=geometry-cosmos&depth=L2&k=-1`, wait: 1800 },
  {
    name: "07e-geometry-warp-ftl-nec.png",
    url: `${BASE_URL}/?lang=ru&act=geometry-cosmos&depth=L2&warp=1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('input[type="range"]').first().fill("1.35");
      await page.waitForTimeout(1200);
    },
  },

  // --- Act 08: 4D Fragment & 2D Foil (6 shots) ---
  { name: "08a-dimensions-tesseract.png", url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2`, wait: 1800 },
  {
    name: "08b-dimensions-vault4d.png",
    url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Сейф / Капля 4D" }).click();
      await page.waitForTimeout(1400);
    },
  },
  {
    name: "08c-dimensions-2d-foil.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2&dim=flatten2d`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Запустить схлопывание в 2D" }).click();
      await page.waitForTimeout(1600);
    },
  },
  {
    name: "08d-dimensions-24cell.png",
    url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "24-ячейник {3,4,3}" }).click();
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "08e-dimensions-hopf.png",
    url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Расслоение Хопфа S³" }).click();
      await page.waitForTimeout(1200);
    },
  },
  {
    name: "08f-dimensions-collapsed-halo.png",
    url: `${BASE_URL}/?lang=ru&act=dimensions&depth=L2&dim=flatten2d`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Схлопнуть в 2D (100%)" }).click();
      await page.waitForTimeout(1600);
    },
  },

  // --- Act 09: Pocket Universe 647 (4 shots) ---
  { name: "09a-pocket-portal3d.png", url: `${BASE_URL}/?lang=ru&act=pocket-universe&depth=L2`, wait: 1800 },
  {
    name: "09b-pocket-flamm-embedding.png",
    url: `${BASE_URL}/?lang=ru&act=pocket-universe&depth=L2`,
    wait: 1400,
    action: async (page) => {
      const btn = page.getByRole("tabpanel").getByRole("button", { name: "Диаграмма Фламма" });
      await btn.click();
      await page.waitForFunction(
        (el) => el?.getAttribute("aria-pressed") === "true",
        await btn.elementHandle(),
      );
      await page.waitForTimeout(1400);
    },
  },
  { name: "09c-pocket-recollapse-lost-44pct.png", url: `${BASE_URL}/?lang=ru&act=pocket-universe&depth=L2&wd=44`, wait: 1800 },
  {
    name: "09d-pocket-portal-zoom.png",
    url: `${BASE_URL}/?lang=ru&act=pocket-universe&depth=L1`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="zoom-in-button"]').click();
      await page.locator('[data-testid="zoom-in-button"]').click();
      await page.waitForTimeout(1200);
    },
  },

  // --- Act 10: Redemption of Time & Calabi-Yau (3 shots) ---
  { name: "10a-redemption-calabi-yau.png", url: `${BASE_URL}/?lang=ru&act=redemption-time&depth=L3`, wait: 1800 },
  {
    name: "10b-redemption-ccc-aeons.png",
    url: `${BASE_URL}/?lang=ru&act=redemption-time&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.getByRole("button", { name: "Конформные эоны CCC" }).click();
      await page.waitForTimeout(1400);
    },
  },
  {
    name: "10c-redemption-compactification.png",
    url: `${BASE_URL}/?lang=ru&act=redemption-time&depth=L2`,
    wait: 1400,
    action: async (page) => {
      const btn = page.getByRole("button", { name: "Свёртка M⁴×CY₆" });
      await btn.click();
      await page.waitForFunction(
        (el) => el?.getAttribute("aria-pressed") === "true",
        await btn.elementHandle(),
      );
      await page.waitForTimeout(1400);
    },
  },

  // --- Cross-cutting UI, Locales & Mobile (11 shots) ---
  {
    name: "u01-saga-map-story-beats.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1400,
    action: async (page) => {
      await page.locator('[data-testid="saga-map-button"]').click();
      await page.waitForTimeout(600);
    },
  },
  {
    name: "u02-help-modal.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`,
    wait: 1200,
    action: async (page) => {
      await page.locator('[data-testid="help-button"]').click();
      await page.waitForTimeout(600);
    },
  },
  {
    name: "u03-music-deck-open.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    wait: 1200,
    action: async (page) => {
      await page.locator('[data-testid="music-deck-button"]').click();
      await page.waitForTimeout(600);
    },
  },
  { name: "u04-locale-en-surface.png", url: `${BASE_URL}/?lang=en&act=surface-sky&depth=L2`, wait: 1800 },
  { name: "u05-locale-zh-calabi-yau.png", url: `${BASE_URL}/?lang=zh-CN&act=redemption-time&depth=L3`, wait: 1800 },
  {
    name: "m01-mobile-solar-collapsed.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`,
    viewport: { width: 390, height: 844 },
    wait: 1600,
  },
  {
    name: "m02-mobile-solar-expanded-controls.png",
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`,
    viewport: { width: 390, height: 844 },
    wait: 1400,
    action: async (page) => {
      const expand = page.locator('[data-testid="hud-expand-button"]');
      if (await expand.isVisible().catch(() => false)) {
        await expand.click();
        await page.waitForTimeout(500);
      }
    },
  },
  {
    name: "m03-mobile-surface-sky.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1`,
    viewport: { width: 390, height: 844 },
    wait: 1600,
  },
  {
    name: "m04-mobile-droplet.png",
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L1`,
    viewport: { width: 390, height: 844 },
    wait: 1600,
  },
  {
    name: "m05-mobile-gargantua.png",
    url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L2`,
    viewport: { width: 390, height: 844 },
    wait: 1400,
    action: async (page) => {
      const expand = page.locator('[data-testid="hud-expand-button"]');
      if (await expand.isVisible().catch(() => false)) {
        await expand.click();
        await page.waitForTimeout(400);
      }
      await page.locator('[data-testid="photoid-mode-dilation"]').click();
      await page.waitForTimeout(1000);
      const collapse = page.locator('[data-testid="observatory-inspector"] button[aria-label]').first();
      if (await collapse.isVisible().catch(() => false)) {
        await collapse.click();
        await page.waitForTimeout(600);
      }
    },
  },
  {
    name: "m06-mobile-theory-tab.png",
    url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L3`,
    viewport: { width: 390, height: 844 },
    wait: 1400,
    action: async (page) => {
      const expand = page.locator('[data-testid="hud-expand-button"]');
      if (await expand.isVisible().catch(() => false)) {
        await expand.click();
        await page.waitForTimeout(400);
      }
      await page.locator('[data-testid="mobile-tab-theory"]').click();
      await page.waitForTimeout(600);
    },
  },

  // --- v33.0.0 Responsive Multi-Screen + 3D Glasses / VR Matrix ---
  {
    name: "r01-small-phone-360x740.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2`,
    viewport: { width: 360, height: 740 },
    wait: 1400,
    action: async (page) => {
      const expand = page.locator('[data-testid="hud-expand-button"]');
      if (await expand.isVisible().catch(() => false)) {
        await expand.click();
        await page.waitForTimeout(450);
      }
      await page.locator('[data-testid="mobile-tab-theory"]').click();
      await page.waitForTimeout(450);
    },
  },
  {
    name: "r02-tablet-portrait-768x1024.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L2`,
    viewport: { width: 768, height: 1024 },
    wait: 1800,
  },
  {
    name: "r03-compact-laptop-1024x768.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=three-suns&depth=L2`,
    viewport: { width: 1024, height: 768 },
    wait: 1800,
  },
  {
    name: "r04-ultrawide-2560x1440.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
    viewport: { width: 2560, height: 1440 },
    wait: 2200,
  },
  {
    name: "vr01-stereo-sbs-solar.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=red-coast&stereo=sbs`,
    viewport: { width: 1440, height: 900 },
    wait: 2200,
  },
  {
    name: "vr02-stereo-anaglyph-droplet.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=droplet-qcd&stereo=anaglyph`,
    viewport: { width: 1440, height: 900 },
    wait: 2200,
  },
  {
    name: "vr03-stereo-popover-ui.png",
    smoke: true,
    url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1`,
    viewport: { width: 1440, height: 900 },
    wait: 1800,
    action: async (page) => {
      await page.locator('[data-testid="stereo-xr-button"]').click();
      await page.waitForTimeout(450);
    },
  },
  { name: "release-act01-overview-1440.png", url: `${BASE_URL}/?lang=en&act=red-coast&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act01-trappist-zoom.png", url: `${BASE_URL}/?lang=en&act=red-coast&mode=TRAPPIST-1&t=1.7`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act02-syzygy-chaos.png", url: `${BASE_URL}/?lang=en&act=three-suns&mode=syzygy-chaos&t=4.2`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act06-photoid-impact.png", url: `${BASE_URL}/?lang=en&act=photoid-time&mode=photoid-strike&t=1.7`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act07-saddle.png", url: `${BASE_URL}/?lang=en&act=geometry-cosmos&mode=saddle&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act07-gwRipples.png", url: `${BASE_URL}/?lang=en&act=geometry-cosmos&mode=gwRipples&t=3.8`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act08-2d-collapse.png", url: `${BASE_URL}/?lang=en&act=dimensions&mode=flatten2d&t=6.4`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act09-desktop-hud.png", url: `${BASE_URL}/?lang=en&act=pocket-universe&overlay=hud&labels=1&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 1200 },
  { name: "release-act01-zoom-mode.png", url: `${BASE_URL}/?lang=en&act=red-coast&mode=zoom&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act02-overview-mode.png", url: `${BASE_URL}/?lang=en&act=three-suns&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act03-overview-mode.png", url: `${BASE_URL}/?lang=en&act=surface-sky&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act03-aim-sun-mode.png", url: `${BASE_URL}/?lang=en&act=surface-sky&mode=aim-sun&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act04-battle-mode.png", url: `${BASE_URL}/?lang=en&act=droplet-qcd&mode=battle&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act04-pasta-mode.png", url: `${BASE_URL}/?lang=en&act=droplet-qcd&mode=pasta&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act05-overview-mode.png", url: `${BASE_URL}/?lang=en&act=dark-forest&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act05-radio-2080-mode.png", url: `${BASE_URL}/?lang=en&act=dark-forest&mode=radio-2080&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act06-overview-mode.png", url: `${BASE_URL}/?lang=en&act=photoid-time&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act07-overview-mode.png", url: `${BASE_URL}/?lang=en&act=geometry-cosmos&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act08-overview-mode.png", url: `${BASE_URL}/?lang=en&act=dimensions&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act09-portal3d-mode.png", url: `${BASE_URL}/?lang=en&act=pocket-universe&mode=portal3d&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act09-flamm-mode.png", url: `${BASE_URL}/?lang=en&act=pocket-universe&mode=flamm&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act10-overview-mode.png", url: `${BASE_URL}/?lang=en&act=redemption-time&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act10-ccc-aeons-mode.png", url: `${BASE_URL}/?lang=en&act=redemption-time&mode=ccc-aeons&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act04-overview-mode.png", url: `${BASE_URL}/?lang=en&act=droplet-qcd&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act07-warp-mode.png", url: `${BASE_URL}/?lang=en&act=geometry-cosmos&mode=warp&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
  { name: "release-act09-overview-mode.png", url: `${BASE_URL}/?lang=en&act=pocket-universe&mode=overview&t=1.25`, viewport: { width: 1440, height: 900 }, wait: 900 },
];

async function runCase(browser, shot, baseUrl = BASE_URL) {
  const shotUrl = shot.url.startsWith(BASE_URL)
    ? `${baseUrl}${shot.url.slice(BASE_URL.length)}`
    : shot.url;
  const viewport = shot.viewport ?? { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    window.localStorage.setItem("ephemeris:tour:v1:done", "1");
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  const started = Date.now();
  try {
    await page.goto(shotUrl, { waitUntil: "load", timeout: 90000 });
    await page.waitForSelector('[data-testid="observatory-canvas"]', { timeout: 60000 });
    await page.waitForTimeout(shot.wait);
    await page.evaluate(() => window.__EPHEMERIS_SETTLE_CAMERA__?.());
    await page.waitForTimeout(350);
    if (shot.action) {
      await shot.action(page);
      await page.evaluate(() => window.__EPHEMERIS_SETTLE_CAMERA__?.());
      await page.waitForTimeout(350);
    }

    await page.evaluate(async () => {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 10000)),
        ]);
      } catch {
        // ignore offline font wait
      }
    });
    await page.waitForTimeout(250);

    const outPath = path.join(OUT_DIR, shot.name);
    const pngBuffer = await page.screenshot({
      path: outPath,
      animations: "allow",
      timeout: 60000,
    });
    const obs = await page.evaluate(() => window.__EPHEMERIS_OBS__?.() ?? null);
    const luma = await computePngLuminance(page, pngBuffer);
    const ms = Date.now() - started;

    console.log(
      `[OK] ${shot.name.padEnd(36)} ${ms}ms | luma=${luma.meanLuminance} black=${luma.crushedBlackPct}% white=${luma.blownWhitePct}% | katexClip=${obs?.hud?.katexClippedCount ?? "?"} labelOverlap=${obs?.hud?.labelOverlapCount ?? "?"}`,
    );

    return {
      name: shot.name,
      url: shotUrl,
      viewport,
      ms,
      consoleErrors,
      pageErrors,
      luma,
      obs,
      ok: consoleErrors.length === 0 && pageErrors.length === 0,
    };
  } catch (err) {
    console.error(`[FAIL] ${shot.name}:`, err.message);
    return {
      name: shot.name,
      url: shotUrl,
      viewport,
      ms: Date.now() - started,
      consoleErrors,
      pageErrors: [...pageErrors, err.message],
      luma: null,
      obs: null,
      ok: false,
    };
  } finally {
    await context.close();
  }
}

async function runOrbitSweep(browser, actId, baseUrl = BASE_URL) {
  const sweepDir = path.join(OUT_DIR, `sweep-${actId}`);
  mkdirSync(sweepDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(() => {
    window.localStorage.setItem("ephemeris:tour:v1:done", "1");
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/?lang=ru&act=${actId}&depth=L2`, { waitUntil: "load", timeout: 90000 });
  await page.waitForSelector('[data-testid="observatory-canvas"]', { timeout: 60000 });
  await page.waitForTimeout(2200);
  await page.keyboard.press("KeyH");
  await page.waitForTimeout(400);

  const steps = 12;
  const stepAngle = (Math.PI * 2) / steps;
  const frames = [];
  for (let i = 0; i < steps; i++) {
    if (i > 0) {
      await page.evaluate((ang) => window.__EPHEMERIS_CAMERA_ORBIT__?.(ang, 0), stepAngle);
      await page.waitForTimeout(260);
    }
    const frameName = `frame_${String(i).padStart(3, "0")}.png`;
    const buf = await page.screenshot({ path: path.join(sweepDir, frameName), animations: "allow" });
    const luma = await computePngLuminance(page, buf);
    const obs = await page.evaluate(() => window.__EPHEMERIS_OBS__?.() ?? null);
    frames.push({ angleDeg: Math.round((i * 360) / steps), luma, drawCalls: obs?.render?.drawCalls ?? 0 });
  }
  await context.close();

  let maxAdjacentLumaDelta = 0;
  for (let i = 1; i < frames.length; i++) {
    const d = Math.abs(frames[i].luma.meanLuminance - frames[i - 1].luma.meanLuminance);
    if (d > maxAdjacentLumaDelta) maxAdjacentLumaDelta = d;
  }

  // Compile deterministic MP4 via ffmpeg when available on host
  const mp4Path = path.join(OUT_DIR, `sweep-${actId}.mp4`);
  const ffmpegBin = process.env.FFMPEG_BIN || "ffmpeg";
  const ff = spawnSync(
    ffmpegBin,
    ["-y", "-framerate", "6", "-i", path.join(sweepDir, "frame_%03d.png"), "-pix_fmt", "yuv420p", mp4Path],
    { encoding: "utf8" },
  );
  const videoGenerated = ff.status === 0 && existsSync(mp4Path);
  console.log(
    `[SWEEP] ${actId}: ${steps} angles, maxAdjacentLumaDelta=${maxAdjacentLumaDelta.toFixed(4)}, mp4=${videoGenerated ? mp4Path : "skipped"}`,
  );
  return { actId, steps, maxAdjacentLumaDelta: Number(maxAdjacentLumaDelta.toFixed(4)), videoGenerated, frames };
}

const MOTION_ACTS = [
  { id: "red-coast", query: "lang=ru&act=red-coast&depth=L1" },
  { id: "three-suns", query: "lang=ru&act=three-suns&depth=L2" },
  { id: "surface-sky", query: "lang=ru&act=surface-sky&depth=L2" },
  { id: "droplet-qcd", query: "lang=ru&act=droplet-qcd&depth=L2" },
  { id: "photoid-time", query: "lang=ru&act=photoid-time&depth=L2" },
  { id: "geometry-cosmos", query: "lang=ru&act=geometry-cosmos&depth=L2&curvature=1.0" },
  { id: "dimensions", query: "lang=ru&act=dimensions&depth=L2" },
  { id: "pocket-universe", query: "lang=ru&act=pocket-universe&depth=L2" },
];

async function computeFrameDiff(page, prevB64, curB64) {
  return page.evaluate(
    async ({ aB64, bB64 }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = 160;
        c.height = 90;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const a = await load(aB64);
      const b = await load(bB64);
      let sum = 0;
      const n = a.length / 4;
      for (let i = 0; i < a.length; i += 4) {
        sum +=
          (Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2])) /
          (3 * 255);
      }
      return Number((sum / n).toFixed(5));
    },
    { aB64: prevB64, bB64: curB64 },
  );
}

async function runMotionAudit(browser, baseUrl = BASE_URL) {
  const motionDir = path.join(OUT_DIR, "motion");
  mkdirSync(motionDir, { recursive: true });
  const results = [];

  for (const spec of MOTION_ACTS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => pageErrors.push(e.message));

    try {
      await page.goto(`${baseUrl}/?${spec.query}`, { waitUntil: "load", timeout: 90000 });
      await page.waitForSelector('[data-testid="observatory-canvas"]', { timeout: 60000 });
      await page.waitForTimeout(2000);
      await page.keyboard.press("KeyH");
      await page.waitForTimeout(350);

      const frames = [];
      let prevB64 = null;
      const phaseOffsets = [0, 550, 550, 550];
      for (let i = 0; i < phaseOffsets.length; i++) {
        if (phaseOffsets[i] > 0) await page.waitForTimeout(phaseOffsets[i]);
        const fileName = `${spec.id}_f${i}.png`;
        const buf = await page.screenshot({
          path: path.join(motionDir, fileName),
          animations: "allow",
        });
        const luma = await computePngLuminance(page, buf);
        const curB64 = buf.toString("base64");
        const diffFromPrev = prevB64 ? await computeFrameDiff(page, prevB64, curB64) : 0;
        prevB64 = curB64;
        const obs = await page.evaluate(() => window.__EPHEMERIS_OBS__?.() ?? null);
        frames.push({
          phase: i,
          tMs: i * 550,
          luma,
          diffFromPrev,
          drawCalls: obs?.render?.drawCalls ?? 0,
          fallbackCount: obs?.assets?.fallbackCount ?? 0,
        });
      }

      const maxAdjacentPixelDiff = Math.max(...frames.slice(1).map((f) => f.diffFromPrev));
      const maxAdjacentLumaDelta = Math.max(
        ...frames.slice(1).map((f, idx) => Math.abs(f.luma.meanLuminance - frames[idx].luma.meanLuminance)),
      );
      const maxFallback = Math.max(...frames.map((f) => f.fallbackCount));
      const hasBlankFrame = frames.some(
        (f) => f.luma.crushedBlackPct > 98.5 || f.luma.blownWhitePct > 45.0,
      );
      const ok =
        consoleErrors.length === 0 &&
        pageErrors.length === 0 &&
        maxFallback === 0 &&
        !hasBlankFrame &&
        maxAdjacentPixelDiff > 0.0002;

      console.log(
        `[${ok ? "MOTION PASS" : "MOTION FAIL"}] ${spec.id}: maxPixelDiff=${maxAdjacentPixelDiff.toFixed(5)} | maxLumaDelta=${maxAdjacentLumaDelta.toFixed(4)} | blank=${hasBlankFrame} | fallbacks=${maxFallback} | errors=${consoleErrors.length + pageErrors.length}`,
      );
      results.push({
        act: spec.id,
        query: spec.query,
        ok,
        maxAdjacentPixelDiff,
        maxAdjacentLumaDelta: Number(maxAdjacentLumaDelta.toFixed(4)),
        hasBlankFrame,
        maxFallback,
        consoleErrors,
        pageErrors,
        frames,
      });
    } finally {
      await context.close();
    }
  }

  return results;
}

await withPreviewBrowser({ port: PORT, profile: PROFILE }, async ({ browser, baseUrl }) => {
  if (MOTION_MODE) {
    const motionResults = await runMotionAudit(browser, baseUrl);
    const motionReport = {
      version: JSON.parse(readFileSync("package.json", "utf8")).version,
      profile: PROFILE,
      generatedAt: new Date().toISOString(),
      totalActs: motionResults.length,
      passedActs: motionResults.filter((r) => r.ok).length,
      results: motionResults,
    };
    writeFileSync(path.join(OUT_DIR, "motion-report.json"), JSON.stringify(motionReport, null, 2));
    console.log(`\n[audit:motion] ${motionReport.passedActs}/${motionReport.totalActs} animated acts clean`);
    if (motionReport.passedActs !== motionReport.totalActs) process.exitCode = 1;
    return;
  }

  const selected = ONLY
    ? CASES.filter((c) => ONLY.includes(c.name))
    : SUITE === "smoke"
      ? CASES.filter((c) => c.smoke)
      : [...CASES];
  const queue = [...selected];
  const results = [];
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next) break;
      results.push(await runCase(browser, next, baseUrl));
    }
  });
  await Promise.all(workers);
  results.sort((a, b) => a.name.localeCompare(b.name));

  let orbitSweep = null;
  if (ORBIT_SWEEP_ACT) {
    orbitSweep = await runOrbitSweep(browser, ORBIT_SWEEP_ACT, baseUrl);
  }

  const report = {
    version: JSON.parse(readFileSync("package.json", "utf8")).version,
    profile: PROFILE,
    generatedAt: new Date().toISOString(),
    totalCases: results.length,
    passedCases: results.filter((r) => r.ok).length,
    clippedKatexCases: results.filter((r) => (r.obs?.hud?.katexClippedCount ?? 0) > 0).map((r) => r.name),
    clippedChartCases: results.filter((r) => (r.obs?.hud?.chartClippedCount ?? 0) > 0).map((r) => r.name),
    overlapLabelCases: results.filter((r) => (r.obs?.hud?.labelOverlapCount ?? 0) > 0).map((r) => r.name),
    fallbackCases: results.filter((r) => (r.obs?.assets?.fallbackCount ?? 0) > 0).map((r) => r.name),
    orbitSweep,
    results,
  };
  writeFileSync(path.join(OUT_DIR, "telemetry-report.json"), JSON.stringify(report, null, 2));
  console.log(`\n[capture-matrix] ${report.passedCases}/${report.totalCases} clean | clippedKatex=${report.clippedKatexCases.length} | clippedCharts=${report.clippedChartCases.length} | overlapLabels=${report.overlapLabelCases.length} | fallbacks=${report.fallbackCases.length}`);
  if (report.passedCases !== report.totalCases) process.exitCode = 1;
  if (orbitSweep?.actId === "droplet-qcd" && orbitSweep.maxAdjacentLumaDelta > 0.14) {
    console.error(`[FAIL] Droplet orbit maxAdjacentLumaDelta=${orbitSweep.maxAdjacentLumaDelta} exceeds 0.14`);
    process.exitCode = 1;
  }
});
