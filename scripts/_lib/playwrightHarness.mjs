/**
 * Shared Playwright headless Chromium + Vite preview harness for Ephemeris QA & audit scripts.
 */

import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const SWIFTSHADER_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

const HARDWARE_GPU_ARGS = [
  "--use-gl=angle",
  "--use-angle=vulkan",
  "--enable-features=Vulkan",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

function resolveOptions(optionsOrFn, maybeFn) {
  return typeof optionsOrFn === "function"
    ? { options: {}, fn: optionsOrFn }
    : { options: optionsOrFn ?? {}, fn: maybeFn };
}

export async function withHeadlessBrowser(optionsOrFn, maybeFn) {
  const { options, fn } = resolveOptions(optionsOrFn, maybeFn);
  const { profile = "software", headless = true, extraArgs = [] } = options;
  const execPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch({
    headless,
    ...(execPath && existsSync(execPath) ? { executablePath: execPath } : {}),
    args: [...(profile === "hardware" ? HARDWARE_GPU_ARGS : SWIFTSHADER_ARGS), ...extraArgs],
  });
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

export async function withPreviewBrowser(optionsOrFn, maybeFn) {
  const { options, fn } = resolveOptions(optionsOrFn, maybeFn);
  const {
    host = "127.0.0.1",
    port = 0,
    root = process.cwd(),
    strictPort = false,
    ...browserOpts
  } = options;
  const server = await preview({
    configFile: false,
    root,
    preview: { host, port, strictPort },
  });
  try {
    const addr = server.httpServer.address();
    const resolvedPort = typeof addr === "object" && addr ? addr.port : port;
    const baseUrl = `http://${host}:${resolvedPort}`;
    return await withHeadlessBrowser(browserOpts, (browser) =>
      fn({ browser, baseUrl, port: resolvedPort }),
    );
  } finally {
    await server.close();
  }
}
