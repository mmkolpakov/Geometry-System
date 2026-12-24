#!/usr/bin/env node
/**
 * Reproducible README Showcase Screenshot Generator for Ephemeris.
 *
 * Serves the freshly built `dist/` bundle on loopback `127.0.0.1:0` and captures
 * deterministic, GLB-settled PNG screenshots into `docs/images/` for all 10 acts
 * plus the Tomoko living-portrait drawer and mobile 360x780 responsive layout.
 *
 * Usage:
 *   npm run build && npm run update:readme-shots
 */

import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const ROOT = process.cwd();
const DIST_INDEX = path.join(ROOT, "dist", "index.html");
const OUT_DIR = path.join(ROOT, "docs", "images");
const MIN_BYTES = 25_000;

if (!existsSync(DIST_INDEX)) {
  console.error("[update-readme-shots] FAIL: dist/index.html missing. Run `npm run build` first.");
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });

const ONLY =
  process.argv
    .find((a) => a.startsWith("--only="))
    ?.slice(7)
    .split(",")
    .filter(Boolean) ?? null;

const SHOTS = [
  {
    file: "red-coast-l1.png",
    act: "red-coast",
    query: "?lang=en&act=red-coast&depth=L1&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1200,
  },
  {
    file: "three-suns-l3.png",
    act: "three-suns",
    query: "?lang=en&act=three-suns&depth=L3&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1200,
  },
  {
    file: "surface-sky.png",
    act: "surface-sky",
    query: "?lang=en&act=surface-sky&depth=L1&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1200,
  },
  {
    file: "droplet-qcd.png",
    act: "droplet-qcd",
    query: "?lang=en&act=droplet-qcd&depth=L2&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1600,
    requireGlb: "droplet_strongforce",
  },
  {
    file: "dark-forest-gaia.png",
    act: "dark-forest",
    query: "?lang=en&act=dark-forest&depth=L2&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1400,
  },
  {
    file: "photoid-time.png",
    act: "photoid-time",
    query: "?lang=en&act=photoid-time&depth=L2&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1400,
  },
  {
    file: "warp-2024.png",
    act: "geometry-cosmos",
    query: "?lang=en&act=geometry-cosmos&depth=L2&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1200,
  },
  {
    file: "dimensions-zh.png",
    act: "dimensions",
    query: "?lang=zh-CN&act=dimensions&depth=L2&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1200,
  },
  {
    file: "pocket-647.png",
    act: "pocket-universe",
    query: "?lang=en&act=pocket-universe&depth=L1&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1600,
    requireGlb: "pocket_universe_647",
  },
  {
    file: "redemption-ccc.png",
    act: "redemption-time",
    query: "?lang=en&act=redemption-time&depth=L3&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1400,
  },
  {
    file: "tomoko-narrator.png",
    act: "red-coast",
    query: "?lang=ru&act=red-coast&depth=L1&testMode=1",
    width: 1280,
    height: 800,
    waitMs: 1000,
    action: async (page) => {
      const btn = page.locator('[data-testid="tomoko-toggle-button"]');
      await btn.waitFor({ state: "visible", timeout: 10_000 });
      await btn.click();
      await page.waitForSelector('[data-testid="tomoko-narrator-panel"]', { timeout: 10_000 });
      await page.waitForTimeout(1400);
    },
  },
  {
    file: "mobile-entry.png",
    act: "red-coast",
    query: "?lang=ru&act=red-coast&depth=L1&testMode=1",
    width: 360,
    height: 780,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    waitMs: 1200,
  },
];

async function waitForSceneReady(page, act, requireGlb) {
  const ready = await page.evaluate(
    async ({ actName, glbSub }) => {
      const deadline = performance.now() + 12_000;
      const isReady = () => {
        const audit = window.__EPHEMERIS_AUDIT__;
        if (!audit || audit.act !== actName || !audit.ready) return false;
        if ((audit.geometries ?? 0) < 10) return false;
        if (glbSub) {
          const models = window.__EPHEMERIS_OBS__?.()?.assets?.loadedModels ?? [];
          if (!models.some((m) => String(m.url ?? "").includes(glbSub))) return false;
        }
        return true;
      };
      while (!isReady() && performance.now() < deadline) {
        await new Promise((r) => setTimeout(r, 80));
      }
      const settled = isReady();
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      return settled;
    },
    { actName: act, glbSub: requireGlb ?? null },
  );
  if (!ready) {
    throw new Error(
      `Scene '${act}'${requireGlb ? ` (GLB '${requireGlb}')` : ""} did not reach ready state within 12s`,
    );
  }
}

async function main() {
  const server = await preview({
    configFile: false,
    root: ROOT,
    preview: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  const addr = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  let browser;
  const failures = [];
  const targetShots = ONLY ? SHOTS.filter((s) => ONLY.includes(s.file)) : SHOTS;

  try {
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--ignore-gpu-blocklist",
      ],
    });

    for (const shot of targetShots) {
      const context = await browser.newContext({
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: shot.deviceScaleFactor ?? 1,
        isMobile: shot.isMobile ?? false,
        hasTouch: shot.hasTouch ?? false,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(e.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") pageErrors.push(msg.text());
      });

      try {
        await page.goto(`${baseUrl}/${shot.query}`, {
          waitUntil: "networkidle",
          timeout: 60_000,
        });
        await waitForSceneReady(page, shot.act, shot.requireGlb);
        if (shot.action) {
          await shot.action(page);
        }
        await page.waitForTimeout(shot.waitMs);
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(() => r())),
            ),
        );

        const outPath = path.join(OUT_DIR, shot.file);
        await page.screenshot({ path: outPath, type: "png" });
        const size = statSync(outPath).size;
        if (size < MIN_BYTES) {
          failures.push(`${shot.file}: too small (${size} bytes < ${MIN_BYTES})`);
        }
        if (pageErrors.length > 0) {
          failures.push(`${shot.file}: page errors: ${pageErrors.join(" | ")}`);
        }
        console.log(
          `[update-readme-shots] OK ${shot.file} (${Math.round(size / 1024)} KB, ${shot.width}x${shot.height})`,
        );
      } finally {
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }

  if (failures.length > 0) {
    console.error("[update-readme-shots] FAIL:\n - " + failures.join("\n - "));
    process.exit(1);
  }
  console.log(`[update-readme-shots] Captured ${targetShots.length} fresh screenshots in docs/images/.`);
}

main().catch((err) => {
  console.error("[update-readme-shots] FATAL:", err);
  process.exit(1);
});
