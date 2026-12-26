#!/usr/bin/env node
/** Host-side only: capture pure 3D WebGL canvas chapter medallions with zero HUD/text overlays. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const acts = [
  "red-coast",
  "three-suns",
  "surface-sky",
  "droplet-qcd",
  "dark-forest",
  "photoid-time",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
];

// Fail fast before opening Chromium if ffmpeg is unavailable.
execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });

const tmpDir = mkdtempSync(path.join(tmpdir(), "ephemeris-medallions-"));
const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
let browser;

try {
  const port = server.httpServer.address().port;
  const base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });

  // Render square 720x720 so camera framing stays well-centered and supersampled down to 256x256.
  const page = await browser.newPage({ viewport: { width: 720, height: 720 }, deviceScaleFactor: 1 });
  mkdirSync(path.resolve("public/images/chapters"), { recursive: true });

  for (const act of acts) {
    await page.goto(`${base}/?act=${act}&lang=ru`, { waitUntil: "networkidle" });
    await page.waitForSelector("canvas", { timeout: 60000 });
    // Hide every DOM node that is not the WebGL canvas or an ancestor, plus strip ancestor pseudo-elements/backgrounds.
    await page.addStyleTag({
      content: "*::before, *::after { content: none !important; display: none !important; } html, body, #root, #root * { filter: none !important; backdrop-filter: none !important; opacity: 1 !important; mix-blend-mode: normal !important; }",
    });
    await page.evaluate(() => {
      const canvas = document.querySelector("canvas");
      if (!canvas) throw new Error("No WebGL canvas found");
      const keep = new Set();
      let cur = canvas;
      while (cur) {
        keep.add(cur);
        cur = cur.parentElement;
      }
      for (const el of document.querySelectorAll("body *")) {
        if (!keep.has(el)) {
          el.style.setProperty("display", "none", "important");
          el.style.setProperty("visibility", "hidden", "important");
        }
      }
    });
    const settleMs = act === "pocket-universe" || act === "droplet-qcd" ? 3200 : 2200;
    await page.waitForTimeout(settleMs);

    const tmpPng = path.join(tmpDir, `medallion_${act}.png`);
    const outWebp = path.resolve(`public/images/chapters/${act}.webp`);
    await page.locator("canvas").first().screenshot({ path: tmpPng, type: "png" });

    execFileSync(
      "ffmpeg",
      ["-v", "error", "-y", "-i", tmpPng, "-vf", "scale=256:256:flags=lanczos", "-q:v", "86", outWebp],
      { stdio: "inherit" },
    );
  }
} finally {
  try { await browser?.close(); } catch {}
  try { await server.close(); } catch {}
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
