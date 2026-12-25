import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const { values } = parseArgs({ options: {
  "out-dir": { type: "string", default: ".tmp-responsive-audit" },
} });
const out = values["out-dir"];
mkdirSync(out, { recursive: true });
const devices = [
  ["phone-360", 360, 740, true, true],
  ["phone-390", 390, 844, true, true],
  ["tablet-820", 820, 1180, true],
  ["desktop-1440", 1440, 900],
  ["desktop-wide", 2560, 1440],
  ["board-4k", 3840, 2160],
];
const failures = [];

// All coordinates are CSS pixels after SVG viewBox and layout transforms.
async function inspect(state) {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const errors = [];
  const check = (ok, message) => { if (!ok) errors.push(message); };
  const find = selector => document.querySelector(selector);
  const rect = selector => find(selector).getBoundingClientRect();
  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const root = document.documentElement;
  check(Math.max(root.scrollWidth, document.body.scrollWidth) <= innerWidth + 1, "horizontal overflow");
  if (state === "entry") {
    const bar = find('[data-hud-role="topbar"]');
    const brand = rect('[data-testid="topbar-brand-wordmark"]');
    const nav = bar.querySelector("nav").getBoundingClientRect();
    check(bar.scrollWidth <= bar.clientWidth + 1 && brand.left >= 0 && nav.right <= innerWidth + 1 &&
      !overlaps(brand, nav), "topbar overflow or brand collision");
    if (innerWidth === 3840) check(parseFloat(getComputedStyle(root).fontSize) >= 20, "4K root below 20px");
  } else if (state === "inspector") {
    if (innerWidth === 3840) {
      const size = parseFloat(getComputedStyle(find("#observatory-inspector h1")).fontSize);
      check(size >= 22, `4K inspector heading ${size}px, expected at least 22px`);
    }
    const controls = rect("#hud-panel-controls");
    const panel = rect("#observatory-inspector");
    const visible = Math.min(controls.bottom, panel.bottom, innerHeight) - Math.max(controls.top, panel.top, 0);
    check(visible >= 120, `visible controls height ${visible}`);
    if (innerWidth <= 420) {
      const beatsEl = find('[data-testid="quick-story-beats"]');
      const beats = beatsEl.getBoundingClientRect();
      check(beats.height > 0 && beats.height <= 96, `story beats height ${beats.height}`);
      for (const btn of beatsEl.querySelectorAll("button")) {
        const br = btn.getBoundingClientRect();
        check(
          br.height >= 20 &&
            br.left >= panel.left - 1 &&
            br.right <= panel.right + 1 &&
            br.top >= beats.top - 1 &&
            br.bottom <= beats.bottom + 1,
          `story beat clipped: ${btn.textContent?.trim()}`,
        );
      }
    }
  } else if (state === "list") {
    if (innerWidth === 3840) {
      const size = parseFloat(getComputedStyle(find("#saga-map-title")).fontSize);
      check(size >= 28, `4K saga map title ${size}px, expected at least 28px`);
    }
    const atlas = find('[data-testid="saga-map-overlay"]');
    const first = atlas.querySelector('[data-testid="saga-row-red-coast"]');
    const list = first.closest('[role="listbox"]').getBoundingClientRect();
    const row = first.getBoundingClientRect();
    check(row.height > 0 && row.top >= list.top - 1 && row.bottom <= list.bottom + 1,
      `first row ${row.top}..${row.bottom} outside list ${list.top}..${list.bottom}`);
    const images = [...atlas.querySelectorAll('img[data-testid^="saga-medallion-"]')];
    await Promise.allSettled(images.map(img => img.decode()));
    check(images.length === 10 && new Set(images.map(img => img.dataset.testid)).size === 10, "expected ten chapter medallions");
    for (const img of images) {
      check(img.complete && img.naturalWidth >= 64 && img.getBoundingClientRect().width > 0, `invalid ${img.src}`);
    }
    if (innerWidth <= 420) check(atlas.querySelector("kbd").getBoundingClientRect().width === 0, "keyboard hint visible");
  } else {
    const svg = find('[data-testid="saga-map-overlay"] svg[role="group"]');
    const bounds = svg.getBoundingClientRect();
    check(bounds.height >= 220, `SVG height ${bounds.height}`);
    const nodes = [...svg.querySelectorAll('g[data-testid^="saga-node-"]')];
    check(nodes.length === 10, `expected ten nodes, got ${nodes.length}`);
    const pills = [];
    for (const node of nodes) {
      const id = node.dataset.testid;
      const pill = node.querySelector("rect").getBoundingClientRect();
      check(pill.width > 0 && pill.height > 0 && pill.left >= bounds.left - 1 && pill.right <= bounds.right + 1 &&
        pill.top >= bounds.top - 1 && pill.bottom <= bounds.bottom + 1, `${id} clipped or missing`);
      const labels = node.querySelectorAll("text");
      check(labels.length > 0, `${id} missing caption`);
      for (const label of labels) {
        const { height } = label.getBoundingClientRect();
        check(height >= 9.5, `${id} caption height ${height}`);
      }
      for (const other of pills) check(!overlaps(pill, other.pill), `${id} overlaps ${other.id}`);
      pills.push({ id, pill });
    }
  }
  return errors;
}

const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  const url = `http://127.0.0.1:${server.httpServer.address().port}/?testMode=1&lang=ru&act=red-coast`;
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  for (const [name, width, height, hasTouch = false, isMobile = false] of devices) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch, isMobile });
    page.on("pageerror", error => failures.push(`${name}: ${error.message}`));
    page.on("console", message => {
      if (message.type() === "error" && /Shader Error|VALIDATE_STATUS/.test(message.text())) {
        failures.push(`${name}: ${message.text()}`);
      }
    });
    const capture = async (state, suffix = state) => {
      const errors = await page.evaluate(inspect, state);
      failures.push(...errors.map(error => `${name}/${state}: ${error}`));
      if (suffix) await page.screenshot({ path: join(out, `${name}-${suffix}.png`), animations: "disabled" });
    };
    try {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route =>
        route.fulfill({ status: 200, contentType: "text/css", body: "" }));
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.getByTestId("hud-expand-button").waitFor();
      await page.waitForFunction(() => window.__EPHEMERIS_AUDIT__?.ready, null, { timeout: 90000 });
      await capture("entry");
      await page.getByTestId("hud-expand-button").click();
      await page.locator("#hud-panel-controls").waitFor();
      await capture("inspector");
      await page.getByTestId("hud-collapse-button").click();
      await page.getByTestId("saga-map-button").click();
      await page.getByTestId("saga-row-red-coast").waitFor();
      await capture("list", isMobile ? "saga-list" : "saga");
      if (isMobile) await page.getByTestId("saga-mobile-tab-map").click();
      await page.getByTestId("saga-node-red-coast").waitFor();
      await capture("map", isMobile ? "saga-map" : null);
      console.log(`${name} inspected`);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
