import { expect, test, type Page } from "@playwright/test";
import { ACT_ORDER } from "../../src/state/observatoryStore";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
});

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

/** v35.0.0 Quiet 0s matrix: every viewport that must load without overflow or overlap. */
const QUIET_VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

type TopbarControl = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
};

type TopbarAudit = {
  overflow: number;
  controls: TopbarControl[];
  overlaps: string[];
  outOfBounds: string[];
};

/**
 * Measures every visible `[data-testid]` control inside the topbar and reports
 * pairwise overlaps plus controls pushed outside the viewport.
 */
async function auditTopbar(page: Page): Promise<TopbarAudit> {
  return page.evaluate(() => {
    const isVisible = (el: Element) => {
      const node = el as HTMLElement;
      const style = window.getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        rect.width > 0 &&
        rect.height > 0
      );
    };
    const topbar = document.querySelector('[data-hud-role="topbar"]');
    const controls = topbar
      ? Array.from(topbar.querySelectorAll<HTMLElement>("[data-testid]"))
          .filter(isVisible)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              id: el.getAttribute("data-testid") ?? "",
              x: r.left,
              y: r.top,
              width: r.width,
              height: r.height,
              right: r.right,
            };
          })
      : [];
    const overlaps: string[] = [];
    for (let i = 0; i < controls.length; i += 1) {
      for (let j = i + 1; j < controls.length; j += 1) {
        const a = controls[i];
        const b = controls[j];
        const intersects =
          a.x < b.x + b.width - 0.5 &&
          a.x + a.width > b.x + 0.5 &&
          a.y < b.y + b.height - 0.5 &&
          a.y + a.height > b.y + 0.5;
        if (intersects) overlaps.push(`${a.id}<->${b.id}`);
      }
    }
    const outOfBounds = controls
      .filter((c) => c.x < -0.5 || c.right > window.innerWidth + 0.5)
      .map((c) => c.id);
    return {
      overflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      controls,
      overlaps,
      outOfBounds,
    };
  });
}

test.describe("Ephemeris v35.0.0 Quiet 0s load contracts", () => {
  test("closes ModalDialog from safe-area padding while content clicks stay open", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru");
    await page.addStyleTag({
      content: "dialog.obs-modal { padding: 4px 24px 4px 0 !important; }",
    });
    await page.getByTestId("help-button").click();

    const dialog = page.getByTestId("help-dialog");
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    const panelBox = await dialog.locator(":scope > div").boundingBox();
    expect(dialogBox).toBeTruthy();
    expect(panelBox).toBeTruthy();

    // A drag that starts in the content and ends in safe-area padding must not
    // be reinterpreted as a backdrop click.
    await page.mouse.move(
      (panelBox?.x ?? 0) + (panelBox?.width ?? 0) / 2,
      (panelBox?.y ?? 0) + (panelBox?.height ?? 0) / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      (dialogBox?.x ?? 0) + (dialogBox?.width ?? 0) - 1,
      (dialogBox?.y ?? 0) + (dialogBox?.height ?? 0) / 2,
    );
    await page.mouse.up();
    await expect(dialog).toBeVisible();

    await dialog.evaluate((element) => {
      (window as Window & { __modalClickCount?: number }).__modalClickCount = 0;
      element.addEventListener("click", () => {
        const state = window as Window & { __modalClickCount?: number };
        state.__modalClickCount = (state.__modalClickCount ?? 0) + 1;
      });
    });

    // The right safe-area field is part of the dialog hit area.
    await page.mouse.click(
      (dialogBox?.x ?? 0) + (dialogBox?.width ?? 0) - 1,
      (dialogBox?.y ?? 0) + (dialogBox?.height ?? 0) / 2,
    );
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => (window as Window & { __modalClickCount?: number }).__modalClickCount)).toBe(1);

    await page.getByTestId("help-button").click();
    await expect(dialog).toBeVisible();
    const reopenedPanel = await dialog.locator(":scope > div").boundingBox();
    expect(reopenedPanel).toBeTruthy();
    await page.mouse.click(
      (reopenedPanel?.x ?? 0) + (reopenedPanel?.width ?? 0) / 2,
      (reopenedPanel?.y ?? 0) + (reopenedPanel?.height ?? 0) / 2,
    );
    await expect(dialog).toBeVisible();
  });

  for (const vp of QUIET_VIEWPORTS) {
    test(`loads Quiet 0s with zero auto-opened tour, zero overflow and zero topbar overlap at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/?lang=ru");

      // Zero auto-opened tour modal
      await expect(page.getByTestId("onboarding-tour")).toHaveCount(0);

      // Quiet entry overlay + single tactile CTA
      await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();
      await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
      await expect(page.getByTestId("quiet-postaction-tray")).toHaveCount(0);

      // Both right drawers start collapsed, so dock/stepper are not mounted yet
      await expect(page.getByTestId("observatory-inspector")).toHaveCount(0);
      await expect(page.getByTestId("tomoko-narrator-panel")).toHaveCount(0);
      await expect(page.getByTestId("global-transport-dock")).toHaveCount(0);
      await expect(page.locator('[data-hud-role="footer"]')).toHaveCount(0);

      // Required topbar controls at 0s
      await expect(page.getByTestId("tomoko-toggle-button")).toBeVisible();
      await expect(page.getByTestId("saga-map-button")).toBeVisible();
      await expect(page.getByTestId("hud-expand-button")).toBeVisible();
      await expect(page.getByTestId("audio-toggle-button")).toBeVisible();
      await expect(page.getByTestId("music-deck-button")).toBeVisible();
      await expect(page.getByTestId("settings-button")).toBeVisible();
      if (vp.width >= 640) {
        await expect(page.getByTestId("lab-open-button")).toBeVisible();
      } else {
        await expect(page.getByTestId("lab-open-button")).toBeHidden();
      }
      if (vp.width >= 768) {
        await expect(page.getByTestId("stereo-xr-button")).toBeVisible();
      } else {
        await expect(page.getByTestId("stereo-xr-button")).toBeHidden();
      }
      if (vp.width >= 1024) {
        await expect(page.getByTestId("help-button")).toBeVisible();
      } else {
        await expect(page.getByTestId("help-button")).toBeHidden();
      }

      const audit = await auditTopbar(page);
      expect(audit.controls.length).toBeGreaterThan(0);
      expect(audit.overflow).toBeLessThanOrEqual(1);
      expect(audit.overlaps).toEqual([]);
      expect(audit.outOfBounds).toEqual([]);

      // Topbar stays a single compact row and preserves brand wordmark across mobile + desktop (G6)
      await expect(page.getByTestId("topbar-brand-wordmark")).toBeVisible();
      const headerBox = await page
        .locator('[data-hud-role="topbar"]')
        .boundingBox();
      expect(headerBox).toBeTruthy();
      expect(headerBox?.height ?? 999).toBeLessThanOrEqual(60);
    });
  }

  for (const vp of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ] as const) {
    test(`replaces the Quiet CTA with the post-action instrument tray at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/?lang=ru");

      await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
      await expect(page.getByTestId("quiet-postaction-tray")).toHaveCount(0);

      await page.getByTestId("quiet-primary-cta").click();

      await expect(page.getByTestId("quiet-entry-overlay")).toHaveCount(0);
      await expect(page.getByTestId("quiet-primary-cta")).toHaveCount(0);
      const tray = page.getByTestId("quiet-postaction-tray");
      await expect(tray).toBeVisible();
      await expect(page.getByTestId("quiet-tomoko-play")).toBeVisible();
      await expect(
        page.getByTestId("director-camera-preset-button"),
      ).toBeVisible();
      await expect(page.getByTestId("quiet-next-chapter-button")).toBeVisible();

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const trayBox = await tray.boundingBox();
      expect(trayBox).toBeTruthy();
      if (trayBox) {
        expect(trayBox.x).toBeGreaterThanOrEqual(-1);
        expect(trayBox.x + trayBox.width).toBeLessThanOrEqual(vp.width + 1);
      }

      // Next Chapter advances to Act 02 and re-arms the Quiet CTA
      await page.getByTestId("quiet-next-chapter-button").click();
      await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();
      await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
      await expect(page.getByTestId("quiet-postaction-tray")).toHaveCount(0);
    });
  }
});

test.describe("Ephemeris v35.0.0 mutually exclusive right drawers", () => {
  test("keeps Tomoko and Console drawers mutually exclusive (<= 360px) with dock + act stepper", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru");

    const inspector = page.getByTestId("observatory-inspector");
    const tomoko = page.getByTestId("tomoko-narrator-panel");
    const dock = page.getByTestId("global-transport-dock");
    const footer = page.locator('[data-hud-role="footer"]');

    // 0s: both drawers closed
    await expect(inspector).toHaveCount(0);
    await expect(tomoko).toHaveCount(0);
    await expect(dock).toHaveCount(0);
    await expect(footer).toHaveCount(0);
    await expect(page.getByTestId("hud-expand-button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(page.getByTestId("tomoko-toggle-button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    // Console drawer: inspector + dock + act stepper
    await page.getByTestId("hud-expand-button").click();
    await expect(inspector).toBeVisible();
    await expect(tomoko).toHaveCount(0);
    await expect(dock).toBeVisible();
    await expect(footer).toBeVisible();
    await expect(page.getByTestId("act-red-coast")).toBeVisible();
    await expect(page.getByTestId("hud-expand-button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // Quiet story layer hides while a drawer is expanded
    await expect(page.getByTestId("quiet-entry-overlay")).toHaveCount(0);
    await expect(page.getByTestId("quiet-postaction-tray")).toHaveCount(0);

    const inspBox = await inspector.boundingBox();
    expect(inspBox).toBeTruthy();
    expect(inspBox?.width ?? 999).toBeLessThanOrEqual(360);
    // G5: Desktop global transport dock must expose visible text labels & keycaps (no unlabeled mystery glyph row)
    await expect(page.getByTestId("global-play-toggle").locator("span")).toBeVisible();
    await expect(page.getByTestId("reset-camera-button").locator("span")).toBeVisible();
    await expect(page.getByTestId("truth-overlay-toggle").locator("span")).toBeVisible();
    await expect(page.getByTestId("dock-presentation-button").locator("span")).toBeVisible();
    await expect(page.getByTestId("dock-presentation-button").locator("kbd")).toBeVisible();

    // Tomoko drawer: narrator panel replaces the Console drawer
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(tomoko).toBeVisible();
    await expect(inspector).toBeHidden();
    await expect(page.getByTestId("tomoko-live-portrait")).toBeVisible();
    await expect(dock).toBeVisible();
    await expect(footer).toHaveCount(0);
    await expect(page.getByTestId("tomoko-toggle-button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const tomokoBox = await tomoko.boundingBox();
    const dockBox = await dock.boundingBox();
    expect(tomokoBox).toBeTruthy();
    expect(tomokoBox?.width ?? 999).toBeLessThanOrEqual(360);
    // Both drawers share the single right-hand slot exclusively (never mounted together)
    await expect(inspector).toHaveCount(0);
    if (tomokoBox && dockBox) {
      expect(boxesOverlap(tomokoBox, dockBox)).toBe(false);
    }

    // Back to Console via KeyC: Tomoko closes and focus moves into the inspector
    await page.keyboard.press("KeyC");
    await expect(inspector).toBeVisible();
    await expect(tomoko).toHaveCount(0);
    await expect(footer).toBeVisible();
    const activeTestId = await page.evaluate(
      () => document.activeElement?.getAttribute("data-testid") ?? null,
    );
    expect(activeTestId).toBe("observatory-inspector");
  });

  test("verifies mobile 390x844 exclusive Console & Tomoko bottom sheets with zero overflow", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.setViewportSize({ width: 390, height: 844 });

    const inspector = page.getByTestId("observatory-inspector");
    const tomoko = page.getByTestId("tomoko-narrator-panel");

    for (const actId of [
      "three-suns",
      "photoid-time",
      "dimensions",
      "redemption-time",
    ] as const) {
      await page.goto(`/?lang=ru&act=${actId}&depth=L2`);

      // Quiet 0s on mobile
      await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();
      await expect(page.getByTestId("hud-expand-button")).toBeVisible();
      await expect(page.getByTestId("tomoko-toggle-button")).toBeVisible();
      await expect(page.getByTestId("tomoko-toggle-button")).toHaveCount(1);
      await expect(inspector).toHaveCount(0);
      await expect(tomoko).toHaveCount(0);
      await expect(page.getByTestId("global-transport-dock")).toHaveCount(0);

      const collapsedOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(collapsedOverflow).toBeLessThanOrEqual(1);

      await page.getByTestId("hud-expand-button").click();
      await expect(inspector).toBeVisible();
      await expect(tomoko).toHaveCount(0);
      if (actId === "photoid-time") {
        await expect(page.getByTestId("photoid-mode-dilation")).toBeVisible();
      }
      const ctrlOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(ctrlOverflow).toBeLessThanOrEqual(1);

      await page.getByTestId("tomoko-toggle-button").click();
      await expect(tomoko).toBeVisible();
      await expect(inspector).toBeHidden();
      await expect(page.getByTestId("tomoko-live-portrait")).toBeVisible();

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }

    expect(errors).toEqual([]);
  });
});

test.describe("Ephemeris v35.0.0 UX/UI & Controls Matrix Contracts", () => {
  test("loads Act 09 from the Console drawer journey with measured 3D draw calls", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru");
    await page.waitForTimeout(500);

    // Act stepper only mounts once the Console drawer is expanded
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await page.getByTestId("act-pocket-universe").click();
    await expect(page.getByTestId("act-pocket-universe")).toHaveAttribute(
      "aria-current",
      "step",
    );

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
        { timeout: 60_000, intervals: [250, 500, 1_000] },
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

  test("verifies Console drawer, GlobalTransportDock, Quick Story Beats and act stepper with zero HUD collisions across all 10 acts", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&depth=L2");
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();

    for (const act of ACT_ORDER) {
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute(
        "aria-current",
        "step",
      );

      const inspector = page.getByTestId("observatory-inspector");
      const dock = page.getByTestId("global-transport-dock");
      const footer = page.locator('[data-hud-role="footer"]');
      const quickBeats = page.getByTestId("quick-story-beats");
      const controlsSec = page.locator('[data-hud-section="controls"]');

      await expect(inspector).toBeVisible();
      await expect(dock).toBeVisible();
      await expect(footer).toBeVisible();
      await expect(quickBeats).toBeVisible();
      await expect(quickBeats.locator("button").first()).toBeVisible();
      // Tomoko stays closed while the Console drawer owns the right drawer zone
      await expect(page.getByTestId("tomoko-narrator-panel")).toHaveCount(0);

      const ctrlBox = await controlsSec.boundingBox();
      const inspBox = await inspector.boundingBox();
      const dockBox = await dock.boundingBox();
      const footBox = await footer.boundingBox();

      expect(ctrlBox).toBeTruthy();
      expect(inspBox).toBeTruthy();
      expect(dockBox).toBeTruthy();
      expect(footBox).toBeTruthy();

      if (ctrlBox && inspBox && dockBox && footBox) {
        expect(ctrlBox.y).toBeLessThan(820);
        expect(inspBox.width).toBeLessThanOrEqual(360);
        expect(boxesOverlap(inspBox, dockBox)).toBe(false);
        expect(boxesOverlap(dockBox, footBox)).toBe(false);
      }

      // Zero duplicate global Play/Pause buttons
      const playToggleCount = await page
        .getByTestId("global-play-toggle")
        .count();
      expect(playToggleCount).toBeLessThanOrEqual(1);
    }
  });

  test("verifies responsive multi-viewport layouts (360x740, 390x844, 768x1024, 1024x768) with zero horizontal overflow", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const viewports = [
      { width: 360, height: 740, maxHeaderH: 60 },
      { width: 390, height: 844, maxHeaderH: 60 },
      { width: 768, height: 1024, maxHeaderH: 64 },
      { width: 1024, height: 768, maxHeaderH: 64 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/?lang=ru&act=red-coast&depth=L2");
      await expect(page.locator('[data-hud-role="topbar"]')).toBeVisible();
      await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const headerBox = await page
        .locator('[data-hud-role="topbar"]')
        .boundingBox();
      expect(headerBox).toBeTruthy();
      if (headerBox) {
        expect(headerBox.height).toBeLessThanOrEqual(vp.maxHeaderH);
      }
      if (vp.width >= 768) {
        await page.getByTestId("hud-expand-button").click();
        await expect(page.getByTestId("observatory-inspector")).toBeVisible();
        const inspBox = await page
          .getByTestId("observatory-inspector")
          .boundingBox();
        const dockBox = await page
          .getByTestId("global-transport-dock")
          .boundingBox();
        if (inspBox && dockBox) {
          expect(boxesOverlap(inspBox, dockBox)).toBe(false);
        }
      }
    }
  });

  test("verifies 3D Glasses / VR popover switching (off -> sbs -> anaglyph -> off) and IPD slider", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/?lang=ru&act=red-coast&depth=L1");

    await expect(page.getByTestId("stereo-xr-button")).toBeVisible();
    await page.getByTestId("stereo-xr-button").click();
    await expect(page.getByTestId("stereo-xr-popover")).toBeVisible();

    await page.getByTestId("stereo-mode-sbs").click();
    await expect(page.getByTestId("stereo-ipd-slider")).toBeVisible();
    await page.getByTestId("stereo-ipd-slider").fill("68");
    await page.waitForFunction(() => {
      const snapshot = (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.();
      return snapshot?.stereoMode === "sbs";
    });
    const obsSbs = await page.evaluate(() =>
      (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.(),
    );
    expect(obsSbs?.stereoMode).toBe("sbs");

    await page.getByTestId("stereo-mode-anaglyph").click();
    await page.waitForFunction(() => {
      const snapshot = (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.();
      return snapshot?.stereoMode === "anaglyph";
    });
    const obsAna = await page.evaluate(() =>
      (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.(),
    );
    expect(obsAna?.stereoMode).toBe("anaglyph");

    await page.getByTestId("stereo-mode-off").click();
    await page.waitForFunction(() => {
      const snapshot = (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.();
      return snapshot?.stereoMode === "off";
    });
    const obsOff = await page.evaluate(() =>
      (
        window as Window & {
          __EPHEMERIS_OBS__?: () => { stereoMode?: string };
        }
      ).__EPHEMERIS_OBS__?.(),
    );
    expect(obsOff?.stereoMode).toBe("off");
    expect(errors).toEqual([]);
  });
});

test.describe("Ephemeris v33.16.0 DOM uniqueness gates", () => {
  for (const viewport of [
    { width: 360, height: 740 },
    { width: 1440, height: 810 },
  ]) {
    test(`has unique visible controls at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto("/?testMode=1&t=2.5&act=pocket-universe");
      await expect(page.locator('[data-hud-role="topbar"]')).toBeVisible();
      const result = await page.evaluate(() => {
        const visible = (el: Element) => {
          const node = el as HTMLElement;
          const style = getComputedStyle(node);
          const rect = node.getBoundingClientRect();
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0
          );
        };
        const ids = new Map<string, number>();
        for (const el of document.querySelectorAll("[data-testid]")) {
          if (visible(el))
            ids.set(
              el.getAttribute("data-testid")!,
              (ids.get(el.getAttribute("data-testid")!) ?? 0) + 1,
            );
        }
        const duplicateTestIds = [...ids.entries()].filter(
          ([, count]) => count > 1,
        );
        const tomoko = [
          ...document.querySelectorAll('[data-testid="tomoko-toggle-button"]'),
        ].filter(visible).length;
        const bars = [
          ...document.querySelectorAll(
            '[data-hud-role="topbar"] svg path, [data-hud-role="transport-dock"] svg path, [data-hud-role="footer"] svg path',
          ),
        ];
        const signatures = new Map<string, number>();
        for (const path of bars) {
          const d = path.getAttribute("d") ?? "";
          if (d) signatures.set(d, (signatures.get(d) ?? 0) + 1);
        }
        const duplicateIcons = [...signatures.values()].filter(
          (count) => count > 1,
        ).length;
        return {
          duplicateTestIds,
          tomoko,
          duplicateIcons,
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        };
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
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&act=red-coast&depth=L1");

    await expect(page.getByTestId("fps-meter-pill")).toHaveCount(0);
    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-popover")).toBeVisible();

    for (const mode of ["eco", "quality", "auto"] as const) {
      await page.getByTestId(`perf-${mode}`).click();
      await expect(page.getByTestId(`perf-${mode}`)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      const reported = await page.evaluate(
        () =>
          (
            window as unknown as {
              __EPHEMERIS_PERF__?: { performanceMode: string };
            }
          ).__EPHEMERIS_PERF__?.performanceMode,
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

  test("verifies v36.16.0 3-pane Spatial Saga Atlas search, focus, and warm-gold CTA navigation", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?lang=ru&act=red-coast&depth=L1");

    await page.getByTestId("saga-map-button").click();
    const atlas = page.getByTestId("saga-map-overlay");
    await expect(atlas).toBeVisible();

    // Interactive SVG map must expose chapter buttons to assistive tech (role=group, not role=img)
    // and sync DOM keyboard focus to a visible focus/selection state (WCAG 2.4.7).
    const mapSvg = atlas.locator("svg[role='group']");
    await expect(mapSvg).toBeVisible();
    const threeSunsNode = page.getByTestId("saga-node-three-suns");
    await threeSunsNode.focus();
    await expect(threeSunsNode).toBeFocused();
    await expect(threeSunsNode).toHaveAttribute("aria-pressed", "true");
    await expect(threeSunsNode.locator("circle")).toHaveCount(2);

    const search = page.getByTestId("saga-map-search");
    await expect(search).toBeVisible();
    await page.keyboard.press("/");
    await expect(search).toBeFocused();

    await search.fill("J04");
    const dropletRow = page.getByTestId("saga-row-droplet-qcd");
    await expect(dropletRow).toBeVisible();
    await expect(page.getByTestId("saga-row-red-coast")).toHaveCount(0);

    await dropletRow.click();
    await expect(dropletRow).toHaveAttribute("aria-selected", "true");
    const cta = page.getByTestId("saga-map-open-cta");
    await expect(cta).toBeVisible();
    await cta.click();

    await expect(atlas).toBeHidden();
    await expect(page.getByTestId("saga-map-button")).toContainText("04/10");

    // Persistent Spatial Mini-Radar (v36.19.0): hidden on Quiet 0s entry, visible when Console opens on desktop lg+, opens Atlas on click
    await expect(page.getByTestId("saga-minimap-button")).toHaveCount(0);
    await page.getByTestId("hud-expand-button").click();
    const minimap = page.getByTestId("saga-minimap-button");
    await expect(minimap).toBeVisible();
    await expect(minimap).toContainText("J04");
    await minimap.click();
    await expect(atlas).toBeVisible();
  });
});
