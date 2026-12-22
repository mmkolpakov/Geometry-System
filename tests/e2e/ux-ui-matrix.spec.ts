import { expect, test } from "@playwright/test";
import { ACT_ORDER } from "../../src/state/observatoryStore";

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

test.describe("Ephemeris v22.0 UX/UI & Controls Matrix Contracts", () => {
  test("loads Act 09 from the landing-page journey with measured 3D draw calls", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru");
    await page.waitForTimeout(500);
    await page.getByTestId("act-pocket-universe").click();

    await expect
      .poll(
        async () =>
          await page.evaluate(() => {
            const w = window as unknown as {
              __EPHEMERIS_OBS__?: () => {
                assets: { loadedModels: { url: string }[] };
              };
            };
            return (
              w.__EPHEMERIS_OBS__?.().assets.loadedModels.some(
                (model) => model.url === "./models/pocket_universe_647.glb",
              ) ?? false
            );
          }),
        { timeout: 45_000, intervals: [250, 500, 1_000] },
      )
      .toBe(true);

    const telemetry = await page.evaluate(() => {
      const w = window as unknown as {
        __EPHEMERIS_OBS__?: () => {
          assets: { failedModels: string[]; fallbackCount: number };
        };
        __EPHEMERIS_AUDIT__?: { drawCalls: number };
      };
      return {
        obs: w.__EPHEMERIS_OBS__?.(),
        audit: w.__EPHEMERIS_AUDIT__,
      };
    });
    expect(telemetry.obs?.assets.failedModels).toEqual([]);
    expect(telemetry.obs?.assets.fallbackCount).toBe(0);
    expect(telemetry.audit?.drawCalls ?? 0).toBeGreaterThan(1);
  });

  test("verifies unified GlobalTransportDock, Quick Story Beats, separate Controls & Tomoko Narrator panels with zero HUD collisions across all 10 acts", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&depth=L2");

    for (const act of ACT_ORDER) {
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute("aria-current", "step");

      const inspector = page.getByTestId("observatory-inspector");
      const tomoko = page.getByTestId("tomoko-narrator-panel");
      const dock = page.getByTestId("global-transport-dock");
      const footer = page.locator('[data-hud-role="footer"]');
      const quickBeats = page.getByTestId("quick-story-beats");
      const controlsSec = page.locator('[data-hud-section="controls"]');
      const theorySec = page.locator('[data-hud-section="theory"]');

      await expect(inspector).toBeVisible();
      await expect(tomoko).toBeVisible();
      await expect(dock).toBeVisible();
      await expect(quickBeats).toBeVisible();
      await expect(quickBeats.locator("button").first()).toBeVisible();

      const ctrlBox = await controlsSec.boundingBox();
      const theoryBox = await theorySec.boundingBox();
      const inspBox = await inspector.boundingBox();
      const tomokoBox = await tomoko.boundingBox();
      const dockBox = await dock.boundingBox();
      const footBox = await footer.boundingBox();

      expect(ctrlBox).toBeTruthy();
      expect(theoryBox).toBeTruthy();
      expect(inspBox).toBeTruthy();
      expect(tomokoBox).toBeTruthy();
      expect(dockBox).toBeTruthy();
      expect(footBox).toBeTruthy();

      if (ctrlBox && theoryBox && inspBox && tomokoBox && dockBox && footBox) {
        expect(ctrlBox.y).toBeLessThan(820);
        expect(boxesOverlap(inspBox, tomokoBox)).toBe(false);
        expect(boxesOverlap(inspBox, dockBox)).toBe(false);
        expect(boxesOverlap(tomokoBox, dockBox)).toBe(false);
        expect(boxesOverlap(dockBox, footBox)).toBe(false);
      }

      // Zero duplicate global Play/Pause buttons
      const playToggleCount = await page.getByTestId("global-play-toggle").count();
      expect(playToggleCount).toBeLessThanOrEqual(1);
    }
  });

  test("verifies mobile 390x844 exclusive Controls & Tomoko bottom sheets with zero overflow across acts 02/06/08/10", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 390, height: 844 });

    for (const actId of ["three-suns", "photoid-time", "dimensions", "redemption-time"] as const) {
      await page.goto(`/?lang=ru&act=${actId}&depth=L2`);
      await expect(page.getByTestId("global-transport-dock")).toBeVisible();
      await expect(page.getByTestId("hud-expand-button")).toBeVisible();
      await expect(page.getByTestId("tomoko-toggle-button")).toBeVisible();
      await expect(page.getByTestId("tomoko-toggle-button")).toHaveCount(1);

      const collapsedOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(collapsedOverflow).toBeLessThanOrEqual(1);

      await page.getByTestId("hud-expand-button").click();
      await expect(page.getByTestId("observatory-inspector")).toBeVisible();
      if (actId === "photoid-time") {
        await expect(page.getByTestId("photoid-mode-dilation")).toBeVisible();
      }
      const ctrlOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(ctrlOverflow).toBeLessThanOrEqual(1);

      await page.getByTestId("tomoko-toggle-button").click();
      await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
      await expect(page.getByTestId("observatory-inspector")).toBeHidden();
      await expect(page.getByTestId("tomoko-live-portrait")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }

    expect(errors).toEqual([]);
  });

  test("verifies responsive multi-viewport layouts (360x740, 412x915, 768x1024, 1024x768) with zero horizontal overflow", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });

    const viewports = [
      { width: 360, height: 740, maxHeaderH: 60 },
      { width: 412, height: 915, maxHeaderH: 60 },
      { width: 768, height: 1024, maxHeaderH: 64 },
      { width: 1024, height: 768, maxHeaderH: 64 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/?lang=ru&act=red-coast&depth=L2");
      await expect(page.locator('[data-hud-role="topbar"]')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const headerBox = await page.locator('[data-hud-role="topbar"]').boundingBox();
      expect(headerBox).toBeTruthy();
      if (headerBox) {
        expect(headerBox.height).toBeLessThanOrEqual(vp.maxHeaderH);
      }
      if (vp.width >= 768) {
        const inspBox = await page.getByTestId("observatory-inspector").boundingBox();
        const dockBox = await page.getByTestId("global-transport-dock").boundingBox();
        if (inspBox && dockBox) {
          expect(boxesOverlap(inspBox, dockBox)).toBe(false);
        }
      }
    }
  });

  test("verifies 3D Glasses / VR popover switching (off -> sbs -> anaglyph -> off) and IPD slider", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&act=red-coast&depth=L1");

    await page.getByTestId("stereo-xr-button").click();
    await expect(page.getByTestId("stereo-xr-popover")).toBeVisible();

    await page.getByTestId("stereo-mode-sbs").click();
    await expect(page.getByTestId("stereo-ipd-slider")).toBeVisible();
    await page.getByTestId("stereo-ipd-slider").fill("68");
    const obsSbs = await page.evaluate(() =>
      (window as Window & { __EPHEMERIS_OBS__?: () => { stereoMode?: string } }).__EPHEMERIS_OBS__?.(),
    );
    expect(obsSbs?.stereoMode).toBe("sbs");

    await page.getByTestId("stereo-mode-anaglyph").click();
    const obsAna = await page.evaluate(() =>
      (window as Window & { __EPHEMERIS_OBS__?: () => { stereoMode?: string } }).__EPHEMERIS_OBS__?.(),
    );
    expect(obsAna?.stereoMode).toBe("anaglyph");

    await page.getByTestId("stereo-mode-off").click();
    const obsOff = await page.evaluate(() =>
      (window as Window & { __EPHEMERIS_OBS__?: () => { stereoMode?: string } }).__EPHEMERIS_OBS__?.(),
    );
    expect(obsOff?.stereoMode).toBe("off");
    expect(errors).toEqual([]);
  });
});

test.describe("Ephemeris v33.16.0 DOM uniqueness gates", () => {
  for (const viewport of [{ width: 360, height: 740 }, { width: 1440, height: 810 }]) {
    test(`has unique visible controls at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/?testMode=1&t=2.5&act=pocket-universe");
      await expect(page.locator('[data-hud-role="topbar"]')).toBeVisible();
      const result = await page.evaluate(() => {
        const visible = (el: Element) => {
          const node = el as HTMLElement;
          const style = getComputedStyle(node);
          const rect = node.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
        };
        const ids = new Map<string, number>();
        for (const el of document.querySelectorAll("[data-testid]")) {
          if (visible(el)) ids.set(el.getAttribute("data-testid")!, (ids.get(el.getAttribute("data-testid")!) ?? 0) + 1);
        }
        const duplicateTestIds = [...ids.entries()].filter(([, count]) => count > 1);
        const tomoko = [...document.querySelectorAll('[data-testid="tomoko-toggle-button"]')].filter(visible).length;
        const bars = [...document.querySelectorAll('[data-hud-role="topbar"] svg path, [data-hud-role="transport-dock"] svg path, [data-hud-role="footer"] svg path')];
        const signatures = new Map<string, number>();
        for (const path of bars) { const d = path.getAttribute("d") ?? ""; if (d) signatures.set(d, (signatures.get(d) ?? 0) + 1); }
        const duplicateIcons = [...signatures.values()].filter((count) => count > 1).length;
        return { duplicateTestIds, tomoko, duplicateIcons, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(result.duplicateTestIds).toEqual([]);
      expect(result.tomoko).toBe(1);
      expect(result.duplicateIcons).toBe(0);
      expect(result.overflow).toBeLessThanOrEqual(0);
    });
  }

  test("verifies v33.19.0 Performance Mode switching, FPS telemetry badge, and responsive act switching", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&act=red-coast&depth=L1");

    await expect(page.getByTestId("fps-meter-pill")).toHaveCount(0);
    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-popover")).toBeVisible();

    for (const mode of ["eco", "quality", "auto"] as const) {
      await page.getByTestId(`perf-${mode}`).click();
      await expect(page.getByTestId(`perf-${mode}`)).toHaveAttribute("aria-pressed", "true");
      const reported = await page.evaluate(
        () =>
          (window as unknown as { __EPHEMERIS_PERF__?: { performanceMode: string } })
            .__EPHEMERIS_PERF__?.performanceMode,
      );
      expect(reported).toBe(mode);
    }

    await page.getByTestId("fps-meter-toggle").click();
    await expect(page.getByTestId("fps-meter-pill")).toBeVisible();
    await expect(page.getByTestId("fps-meter-pill")).toContainText("FPS");
    await expect(page.getByTestId("fps-meter-pill")).toContainText("DC");

    await page.getByTestId("fps-meter-toggle").click();
    await expect(page.getByTestId("fps-meter-pill")).toHaveCount(0);
  });
});
