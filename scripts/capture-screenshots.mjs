import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const PORT = 4178;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = "docs/images";
mkdirSync(OUT_DIR, { recursive: true });

const server = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT)],
  { stdio: "ignore" },
);

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Preview server did not start in time");
}

try {
  await waitForServer(BASE_URL);
  const execPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch({
    ...(execPath && existsSync(execPath) ? { executablePath: execPath } : {}),
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(() => {
    window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    window.localStorage.setItem("kontur:tour:v1:done", "1");
  });
  const page = await context.newPage();

  const shots = [
    {
      name: "red-coast-l1.png",
      url: `${BASE_URL}/?lang=ru&act=red-coast&depth=L1`,
      wait: 2200,
    },
    {
      name: "three-suns-l3.png",
      url: `${BASE_URL}/?lang=en&act=three-suns&depth=L3&preset=chaotic&dv=0.001`,
      wait: 3000,
    },
    {
      name: "surface-sky.png",
      url: `${BASE_URL}/?lang=ru&act=surface-sky&depth=L1&preset=chaotic`,
      wait: 2400,
    },
    {
      name: "droplet-qcd.png",
      url: `${BASE_URL}/?lang=ru&act=droplet-qcd&depth=L2`,
      wait: 2200,
    },
    {
      name: "dark-forest-gaia.png",
      url: `${BASE_URL}/?lang=en&act=dark-forest&depth=L2&radio=2026`,
      wait: 2600,
    },
    {
      name: "photoid-time.png",
      url: `${BASE_URL}/?lang=ru&act=photoid-time&depth=L2`,
      wait: 2400,
    },
    {
      name: "warp-2024.png",
      url: `${BASE_URL}/?lang=en&act=geometry-cosmos&depth=L3&warp=1`,
      wait: 2200,
    },
    {
      name: "pocket-647.png",
      url: `${BASE_URL}/?lang=ru&act=pocket-universe&depth=L2`,
      wait: 2200,
    },
    {
      name: "redemption-ccc.png",
      url: `${BASE_URL}/?lang=zh-CN&act=redemption-time&depth=L3`,
      wait: 2200,
    },
    {
      name: "dimensions-zh.png",
      url: `${BASE_URL}/?lang=zh-CN&act=dimensions&depth=L2`,
      wait: 2000,
    },
  ];

  for (const shot of shots) {
    await page.goto(shot.url, { waitUntil: "load", timeout: 90000 });
    await page.waitForSelector('[data-testid="observatory-canvas"]', { timeout: 30000 });
    await page.waitForTimeout(shot.wait);
    await page.screenshot({
      path: `${OUT_DIR}/${shot.name}`,
      animations: "allow",
      timeout: 60000,
    });
    console.log(`Captured ${OUT_DIR}/${shot.name}`);
  }

  await browser.close();
} finally {
  server.kill();
}
