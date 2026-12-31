import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { AudioDiagnostics } from "../../src/engine/cosmicAudio";
import { ACT_ORDER } from "../../src/state/observatoryStore";

const pageErrors = new WeakMap<Page, string[]>();

async function openConsoleAdvanced(page: Page) {
  const advanced = page.getByTestId("console-advanced-details");
  if ((await advanced.getAttribute("open")) === null) {
    await advanced.locator("> summary").click();
  }
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
});

test.afterEach(({ page }) => {
  const errors = pageErrors.get(page) ?? [];
  expect(errors).toEqual([]);
});

test.describe("Ephemeris Observatory E2E (Trilogy + Sequel)", () => {
  test("loads full-screen 3D observatory with Quiet 0s entry, exclusive drawers, framing & zero axe/console errors", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto("/");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    await expect(page.locator("header")).toContainText("ЭФЕМЕРИДЫ");

    // v35.0.0 Quiet 0s: zero auto-opened tour modal, one tactile CTA, both drawers collapsed
    await expect(page.getByTestId("onboarding-tour")).toHaveCount(0);
    await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();
    await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
    await expect(page.getByTestId("observatory-inspector")).toHaveCount(0);
    await expect(page.getByTestId("tomoko-narrator-panel")).toHaveCount(0);

    // Expand the Engineering Console drawer to reach the Solar System control deck
    await page.getByTestId("hud-expand-button").click();
    const inspector = page.getByTestId("observatory-inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector.locator("h1")).toContainText("Солнечная система");

    // Full-viewport 3D canvas stays mounted behind the HUD
    const box = await page.getByTestId("observatory-canvas").boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(900);
    expect(box?.height ?? 0).toBeGreaterThan(600);

    // Verify Voyager 1 card shows the > 1 light-day Nov 18, 2026 milestone badge
    await openConsoleAdvanced(page);
    await expect(page.getByTestId("voyager-1ld-badge")).toBeVisible();
    await page.getByTestId("sc-card-voyager-1").click();
    await expect(page.getByTestId("sc-card-voyager-1")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Verify mutually exclusive right drawers
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
    await expect(inspector).toBeHidden();
    await expect(page.getByTestId("tomoko-live-portrait")).toBeVisible();
    await page.getByTestId("hud-expand-button").click();
    await expect(inspector).toBeVisible();
    await expect(page.getByTestId("tomoko-narrator-panel")).toHaveCount(0);

    // Verify Solar System epoch switcher & live 2026 orbital station telemetry
    await openConsoleAdvanced(page);
    await page.getByTestId("orbital-btn-iss").click();
    await page.getByTestId("era-crisis-deterrence").click();
    await expect(inspector).toContainText("Космолифты");
    await expect(page.locator('option[value="space-elevator"]')).toBeAttached();
    await expect(page.locator('option[value="staircase-probe"]')).toBeAttached();
    await expect(page.locator('option[value="doomsday-fleet"]')).toBeAttached();
    await page.getByTestId("jump-to-doomsday-btn").click();
    await expect(inspector.locator("h1")).toContainText("Капля");
    await expect(page.getByTestId("jump-to-solar-jupiter-btn")).toBeVisible();
    await page.getByTestId("jump-to-solar-jupiter-btn").click();
    await expect(inspector.locator("h1")).toContainText("Солнечная система");
    await page.getByTestId("era-bunker-era").click();
    await expect(inspector).toContainText("Плутон");
    await expect(page.locator('option[value="bunker-uranus"]')).toBeAttached();
    await expect(page.locator('option[value="iss"]')).toHaveCount(0);
    await openConsoleAdvanced(page);
    await expect(page.getByTestId("solar-target-select")).not.toHaveValue("iss");
    await page.getByTestId("era-real-2026").click();
    await expect(page.getByTestId("orbital-btn-iss")).toBeVisible();
    await openConsoleAdvanced(page);
    await page.getByTestId("orbital-btn-iss").click();
    await openConsoleAdvanced(page);
    await page.getByTestId("solar-frame-earth").click();

    // Verify self-hosted Draco WASM actually decodes NASA spacecraft .glb models
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const list =
              (globalThis as { __EPHEMERIS_GLBS__?: string[] })
                .__EPHEMERIS_GLBS__ ?? [];
            return {
              count: list.length,
              hasIss: list.includes("./models/iss.glb"),
              hasJwst: list.includes("./models/jwst.glb"),
              hasVoyager: list.includes("./models/voyager.glb"),
            };
          }),
        { timeout: 25_000 },
      )
      .toMatchObject({ hasIss: true, hasJwst: true, hasVoyager: true });

    // v36.6.0: solar orbit lines start visible at 0s and toggle cleanly off/on
    await expect(page.getByTestId("solar-orbits-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await openConsoleAdvanced(page);
    await page.getByTestId("solar-orbits-toggle").click();
    await expect(page.getByTestId("solar-orbits-toggle")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await openConsoleAdvanced(page);
    await page.getByTestId("solar-orbits-toggle").click();
    await expect(page.getByTestId("solar-orbits-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Honest overview readout and explicit Orrery / Physical 1:1 toggle in Console
    await expect(page.getByTestId("solar-scale-toggle")).toHaveCount(1);
    await expect(page.locator("footer")).toContainText("0,4–170 а.е.");
    await openConsoleAdvanced(page);
    await page.getByTestId("solar-frame-earth").click();

    // Verify bottom-right Canvas Micro-Dock & Tomoko interactive hints + close/reopen toggle
    const readCameraDistance = () =>
      page.evaluate(() => {
        const snapshot = (
          window as unknown as {
            __EPHEMERIS_OBS__?: () => {
              camera?: { position: [number, number, number]; target: [number, number, number] };
            };
          }
        ).__EPHEMERIS_OBS__?.();
        const position = snapshot?.camera?.position;
        const target = snapshot?.camera?.target;
        if (!position || !target) return null;
        return Math.hypot(
          position[0] - target[0],
          position[1] - target[1],
          position[2] - target[2],
        );
      });
    const distanceBeforeZoom = await readCameraDistance();
    expect(distanceBeforeZoom).not.toBeNull();
    expect(distanceBeforeZoom).toBeGreaterThan(0);
    await page.getByTestId("zoom-in-button").click();
    await expect
      .poll(readCameraDistance)
      .toBeLessThan((distanceBeforeZoom ?? Number.POSITIVE_INFINITY) * 0.95);
    const distanceAfterZoomIn = await readCameraDistance();
    expect(distanceAfterZoomIn).not.toBeNull();
    expect(distanceAfterZoomIn).toBeGreaterThan(0);
    await page.getByTestId("zoom-out-button").click();
    await expect
      .poll(readCameraDistance)
      .toBeGreaterThan((distanceAfterZoomIn ?? 0) * 1.05);
    const distanceAfterZoomOut = await readCameraDistance();
    expect(distanceAfterZoomOut).not.toBeNull();
    expect(distanceAfterZoomOut).toBeGreaterThan(0);
    expect(Number.isFinite(distanceAfterZoomOut)).toBe(true);
    await page.getByTestId("zoom-in-button").click();
    await page.getByTestId("zoom-in-button").click();
    await expect
      .poll(readCameraDistance)
      .toBeLessThan((distanceAfterZoomOut ?? Number.POSITIVE_INFINITY) * 0.95);
    const distanceBeforeReset = await readCameraDistance();
    expect(distanceBeforeReset).not.toBeNull();
    expect(distanceBeforeReset).toBeGreaterThan(0);
    await page.getByTestId("reset-camera-button").click();
    await expect
      .poll(async () => {
        const distance = await readCameraDistance();
        return distance === null || distanceBeforeReset === null
          ? 0
          : Math.abs(distance - distanceBeforeReset) / distanceBeforeReset;
      })
      .toBeGreaterThan(0.1);
    const distanceAfterReset = await readCameraDistance();
    expect(distanceAfterReset).not.toBeNull();
    expect(distanceAfterReset).toBeGreaterThan(0);
    expect(Number.isFinite(distanceAfterReset)).toBe(true);
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
    await page.getByTestId("tomoko-hint-0").click();
    await expect(page.getByTestId("tomoko-hint-0")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await page.getByTestId("tomoko-close-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeHidden();
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();

    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"]) // atmospheric glass overlay over live WebGL canvas verified separately
      .analyze();
    const critical = axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(critical).toEqual([]);
  });

  test("unlocks Web Audio and switches cleanly across all 6 soundtrack profiles", async ({
    page,
  }) => {
    await page.goto("/");
    const audioBtn = page.getByTestId("audio-toggle-button");
    await expect(audioBtn).toHaveAttribute("aria-pressed", "false");

    await audioBtn.click();
    await expect(audioBtn).toHaveAttribute("aria-pressed", "true");

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const w = window as unknown as {
              __ephemerisAudioDiag?: () => AudioDiagnostics;
            };
            const ep = w.__ephemerisAudioDiag?.();
            return ep?.enabled && ep?.state === "running" ? (ep.rms ?? 0) : 0;
          }),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0.00025);

    const diag = await page.evaluate(() => {
      const w = window as unknown as {
        __ephemerisAudioDiag?: () => AudioDiagnostics;
        __EPHEMERIS_OBS__?: () => {
          act: string;
          render?: { glRenderer?: string };
          assets?: { fallbackCount?: number };
        };
      };
      return { ep: w.__ephemerisAudioDiag?.(), obs: w.__EPHEMERIS_OBS__?.() };
    });
    expect(diag.ep).toBeDefined();
    expect(diag.obs?.act).toBe("red-coast");
    expect(diag.obs?.render?.glRenderer).toBeTruthy();
    expect(diag.obs?.assets?.fallbackCount).toBe(0);
    expect(diag.ep?.enabled).toBe(true);
    expect(diag.ep?.state).toBe("running");
    expect(diag.ep?.volume ?? 0).toBeGreaterThanOrEqual(0.7);
    expect(diag.ep?.rms ?? 0).toBeGreaterThan(0.00025);

    // Open Music Deck and cycle all 10 theme options (9 cues + Auto)
    await page.getByTestId("music-deck-button").click();
    await expect(page.getByTestId("music-deck-popover")).toBeVisible();

    for (const themeId of [
      "interstellar",
      "vangelis-cosmos",
      "kino-pulse",
      "solaris-80s",
      "glass-minimal",
      "red-coast-elegy",
      "droplet-menace",
      "bunker-requiem",
      "arrival-eternity",
      "auto",
    ] as const) {
      await page.getByTestId(`audio-track-${themeId}`).click();
      await page.waitForTimeout(180);
      const afterTheme = await page.evaluate(() =>
        (
          window as unknown as {
            __ephemerisAudioDiag?: () => AudioDiagnostics;
          }
        ).__ephemerisAudioDiag?.(),
      );
      expect(afterTheme?.theme).toBe(themeId);
      expect(afterTheme?.enabled).toBe(true);
    }

    await audioBtn.click();
    await expect(audioBtn).toHaveAttribute("aria-pressed", "false");
  });

  test("switches cleanly across RU, EN, and ZH-CN via Settings Popover", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-popover")).toBeVisible();

    // Act title lives in the Console drawer h1 (Quiet overlay hides while a drawer is open)
    await page.getByTestId("hud-expand-button").click();
    const inspector = page.getByTestId("observatory-inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector.locator("h1")).toContainText("Солнечная система");

    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-popover")).toBeVisible();
    await page.getByTestId("lang-en").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(inspector.locator("h1")).toContainText("Solar System");

    await page.getByTestId("lang-zh-CN").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await expect(inspector.locator("h1")).toContainText("太阳系");

    await page.getByTestId("lang-ru").click();
    await expect(inspector.locator("h1")).toContainText("Солнечная система");
  });

  async function openL3Narrator(page: Page) {
    await page.goto("/");
    await expect(page.locator(".katex")).toHaveCount(0);
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
    await page.getByTestId("depth-L3").click();
  }

  async function verifyL3Acts(page: Page, acts: readonly string[]) {
    for (const act of acts) {
      // Act stepper only mounts while the Console drawer is expanded
      await page.getByTestId("hud-expand-button").click();
      await expect(page.getByTestId("observatory-inspector")).toBeVisible();
      await expect(page.getByTestId("tomoko-narrator-panel")).toHaveCount(0);
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute(
        "aria-current",
        "step",
      );

      // KaTeX lives in the mutually exclusive Tomoko narrator drawer
      await page.getByTestId("tomoko-toggle-button").click();
      await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
      await expect(page.locator(".katex").first()).toBeVisible();
      const narratorText = await page
        .getByTestId("tomoko-narrator-panel")
        .innerText();
      expect(narratorText).not.toMatch(/\$[^$]+\$/);
    }
  }

  test("navigates acts 01-05 with L3 KaTeX and zero raw '$'", async ({ page }) => {
    test.setTimeout(360_000);
    await openL3Narrator(page);
    await verifyL3Acts(page, ACT_ORDER.slice(0, 5));
  });

  test("navigates acts 06-10 with L3 KaTeX and keeps L1 formula-free", async ({
    page,
  }) => {
    test.setTimeout(480_000);
    await openL3Narrator(page);
    await verifyL3Acts(page, ACT_ORDER.slice(5));

    // Verify Velocity Vectors, Broucke A2, Li-Liao 3D Piano-Trio preset & Shape Sphere S^2 plot in Act 02
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await page.getByTestId("act-three-suns").click();
    await expect(page.getByTestId("shape-sphere-plot")).toBeVisible();
    await page
      .getByRole("button", {
        name: /(Фортепианное трио|Piano-Trio|钢琴三重奏).*\(2025\)/i,
      })
      .click();
    await page
      .getByRole("button", { name: /Брук A2|Broucke A2|布鲁克 A2/i })
      .click();
    const vecCheckbox = page.getByTestId("velocity-vectors-checkbox");
    await expect(vecCheckbox).not.toBeChecked();
    await vecCheckbox.check();
    await expect(vecCheckbox).toBeChecked();

    // Verify Act 03 Surface Optical Telephoto Zoom & Aim buttons
    await page.getByTestId("act-surface-sky").click();
    await page.getByTestId("aim-sun-0").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText("38°", {
      timeout: 45_000,
    });

    // Verify Saga Map native <dialog> via hotkey M & backdrop light-dismiss
    await page.keyboard.press("m");
    const dialog = page.getByTestId("saga-map-overlay");
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("dialog")).toBeVisible();
    const isNativeModal = await dialog.evaluate(
      (el) => el.tagName === "DIALOG" && (el as HTMLDialogElement).open,
    );
    expect(isNativeModal).toBe(true);
    await dialog.click({ position: { x: 4, y: 4 } });
    await expect(dialog).toBeHidden();

    // Verify L1 Intuition has zero KaTeX formulas
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
    await page.getByTestId("depth-L1").click();
    await expect(page.locator(".katex")).toHaveCount(0);
  });

  test("restores deep links (Warp 2024) and toggles Presentation Mode (H)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.goto("/?lang=en&act=geometry-cosmos&depth=L3&warp=1");
    await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();

    const inspector = page.getByTestId("observatory-inspector");
    await page.getByTestId("hud-expand-button").click();
    await expect(inspector).toBeVisible();
    await expect(inspector.locator("h1")).toContainText("Physical Warp");

    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toContainText(
      "Bobrick",
    );
    await page.getByTestId("hud-expand-button").click();
    await expect(inspector).toBeVisible();

    // Verify explicit 3-mode switch lets user exit Warp (2024) back to Curvature K cleanly
    await page.getByTestId("geom-mode-curvature").click();
    await expect(inspector).toContainText("Space curvature K");

    // Verify Act 06 decoupled Strike / Dilation modes & Star Disruption trigger
    await page.getByTestId("act-photoid-time").click();
    await page.getByTestId("photoid-mode-dilation").click();
    await expect(inspector).toContainText("Time Dilation");
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toContainText("18.9");
    await page.getByTestId("hud-expand-button").click();
    await expect(inspector).toBeVisible();
    await page.getByTestId("photoid-mode-strike").click();
    await page.getByTestId("photoid-unbind-btn").click();
    await expect(inspector).toContainText("Eₖ ≥ U☉ · Binding lower bound exceeded");

    // Presentation Mode (H) hides both right drawers and exposes the 4K capture toolbar
    await page.keyboard.press("h");
    await expect(inspector).toBeHidden();
    await expect(page.getByTestId("save-wallpaper-4k-button")).toBeVisible();
    await page.getByTestId("presentation-caption-toggle").click();
    await expect(page.getByTestId("presentation-caption-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(inspector).toBeVisible();
    await page.keyboard.press("h");
    await expect(page.getByTestId("save-wallpaper-4k-button")).toBeVisible();
    await page.getByTestId("exit-presentation-button").click();
    await expect(inspector).toBeVisible();

    // Verify Act 04 Doomsday Battle / Swordholder Strike / 3.5m Inspect toggle works cleanly
    await page.getByTestId("act-droplet-qcd").click();
    await page.getByTestId("droplet-swordholder-btn").click();
    await expect(page.getByTestId("droplet-swordholder-btn")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("droplet-inspect-btn").click();
    await expect(page.getByTestId("droplet-inspect-btn")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("droplet-battle-btn").click();
    await expect(page.getByTestId("droplet-battle-btn")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Verify Help dialog shows How It's Built & replays onboarding tour cleanly
    await page.getByTestId("help-button").click();
    await expect(page.getByTestId("help-dialog")).toBeVisible();
    await expect(page.getByTestId("help-dialog")).toContainText("How It's Built");
    await page.getByTestId("replay-tour-button").click();
    await expect(page.getByTestId("help-dialog")).toBeHidden();
    await expect(page.getByTestId("onboarding-tour")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("onboarding-tour")).toBeHidden();
  });

  test("starts audio directly on off -> track click with distinct track BPM & non-zero RMS", async ({
    page,
  }) => {
    await page.goto("/");
    const audioBtn = page.getByTestId("audio-toggle-button");
    await expect(audioBtn).toHaveAttribute("aria-pressed", "false");

    await page.getByTestId("music-deck-button").click();
    await expect(page.getByTestId("music-deck-popover")).toBeVisible();
    await page.getByTestId("audio-track-kino-pulse").click();

    await expect(audioBtn).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const d = (
              window as unknown as {
                __ephemerisAudioDiag?: () => AudioDiagnostics;
              }
            ).__ephemerisAudioDiag?.();
            return d?.rms ?? 0;
          }),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0.00025);

    const kinoDiag = await page.evaluate(() =>
      (
        window as unknown as {
          __ephemerisAudioDiag?: () => AudioDiagnostics;
        }
      ).__ephemerisAudioDiag?.(),
    );
    expect(kinoDiag?.enabled).toBe(true);
    expect(kinoDiag?.state).toBe("running");
    expect(kinoDiag?.theme).toBe("kino-pulse");
    expect(kinoDiag?.bpm).toBe(124);

    await page.getByTestId("audio-track-interstellar").click();
    await page.waitForTimeout(220);
    const interDiag = await page.evaluate(() =>
      (
        window as unknown as {
          __ephemerisAudioDiag?: () => AudioDiagnostics;
        }
      ).__ephemerisAudioDiag?.(),
    );
    expect(interDiag?.theme).toBe("interstellar");
    expect(interDiag?.bpm).toBe(92);
    expect(interDiag?.enabled).toBe(true);
  });

  test("fits mobile 390x844 popovers, expanded inspector >= 330px & L3 KaTeX with zero overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByTestId("hud-expand-button")).toBeVisible();
    await expect(page.getByTestId("quiet-entry-overlay")).toBeVisible();

    // TopBar stays single-row <= 60px across RU, EN, and ZH-CN on 390x844 mobile
    const checkHeaderHeight = async () => {
      const topBarBox = await page
        .locator('[data-hud-role="topbar"]')
        .boundingBox();
      expect(topBarBox).toBeTruthy();
      expect(topBarBox?.height ?? 999).toBeLessThanOrEqual(60);
    };
    await checkHeaderHeight();

    // All visible 3D screen labels on 390x844 stay strictly inside [0, 390]
    await page.waitForTimeout(900);
    const labelBounds = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".obs-label")).map(
        (el) => {
          const r = el.getBoundingClientRect();
          return {
            text: el.textContent,
            left: r.left,
            right: r.right,
            width: r.width,
          };
        },
      ),
    );
    for (const lb of labelBounds) {
      expect(lb.left, `Label ${lb.text} clipped left`).toBeGreaterThanOrEqual(0);
      expect(lb.right, `Label ${lb.text} clipped right`).toBeLessThanOrEqual(390);
    }

    // Music Deck popover must stay strictly within [0, 390]
    await page.getByTestId("music-deck-button").click();
    const musicPopover = page.getByTestId("music-deck-popover");
    await expect(musicPopover).toBeVisible();
    const musicBox = await musicPopover.boundingBox();
    expect(musicBox).toBeTruthy();
    if (musicBox) {
      expect(musicBox.x).toBeGreaterThanOrEqual(0);
      expect(musicBox.x + musicBox.width).toBeLessThanOrEqual(390);
      expect(musicBox.width).toBeGreaterThanOrEqual(300);
    }
    await page.getByTestId("music-deck-button").click();

    // Settings popover must stay strictly within [0, 390]
    await page.getByTestId("settings-button").click();
    const settingsPopover = page.getByTestId("settings-popover");
    await expect(settingsPopover).toBeVisible();
    const settingsBox = await settingsPopover.boundingBox();
    expect(settingsBox).toBeTruthy();
    if (settingsBox) {
      expect(settingsBox.x).toBeGreaterThanOrEqual(0);
      expect(settingsBox.x + settingsBox.width).toBeLessThanOrEqual(390);
      expect(settingsBox.width).toBeGreaterThanOrEqual(300);
    }
    await page.getByTestId("settings-button").click();

    // Expanded mobile Console bottom sheet gets full width (>= 330px), leaves upper canvas open,
    // and is mutually exclusive with the Tomoko narrator
    await page.getByTestId("hud-expand-button").click();
    const inspector = page.getByTestId("observatory-inspector");
    await expect(inspector).toBeVisible();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeHidden();
    const inspBox = await inspector.boundingBox();
    expect(inspBox).toBeTruthy();
    if (inspBox) {
      expect(inspBox.x).toBeGreaterThanOrEqual(0);
      expect(inspBox.x + inspBox.width).toBeLessThanOrEqual(390);
      expect(inspBox.width).toBeGreaterThanOrEqual(330);
      expect(inspBox.y).toBeGreaterThan(250);
      expect(inspBox.height).toBeLessThanOrEqual(470);
    }

    // Opening Tomoko on mobile closes Console cleanly and shows living portrait + L1/L2/L3 depth selector
    await page.getByTestId("tomoko-toggle-button").click();
    const tomokoPanel = page.getByTestId("tomoko-narrator-panel");
    await expect(tomokoPanel).toBeVisible();
    await expect(inspector).toBeHidden();
    await expect(page.getByTestId("tomoko-live-portrait")).toBeVisible();
    const tomokoBox = await tomokoPanel.boundingBox();
    expect(tomokoBox).toBeTruthy();
    if (tomokoBox) {
      expect(tomokoBox.x).toBeGreaterThanOrEqual(0);
      expect(tomokoBox.x + tomokoBox.width).toBeLessThanOrEqual(390);
      expect(tomokoBox.width).toBeGreaterThanOrEqual(330);
      expect(tomokoBox.y).toBeGreaterThan(220);
    }

    // Check EN & ZH-CN mobile header heights stay <= 60px too
    await page.getByTestId("settings-button").click();
    await page.getByTestId("lang-en").click();
    await checkHeaderHeight();
    await page.getByTestId("lang-zh-CN").click();
    await checkHeaderHeight();
    await page.getByTestId("lang-ru").click();
    await page.getByTestId("settings-button").click();

    // Selecting L3 inside Tomoko renders KaTeX cleanly with zero horizontal overflow
    await page.getByTestId("depth-L3").click();
    await expect(page.locator(".katex").first()).toBeVisible();
    const overflowWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(overflowWidth).toBeLessThanOrEqual(390);
  });

  test("hot-swaps Act 01 live between Solar System, TRAPPIST-1, and Alpha Centauri A with diagnostics parity", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("star-system-select")).toBeVisible();

    const readSolarDiag = () =>
      page.evaluate(() => {
        const w = window as unknown as {
          __EPHEMERIS_AUDIT__?: {
            diagnostics?: {
              ready?: boolean;
              metrics?: Record<string, unknown>;
              invariants?: { id: string; ok: boolean }[];
            } | null;
          };
        };
        return w.__EPHEMERIS_AUDIT__?.diagnostics ?? null;
      });

    // Switch live to TRAPPIST-1
    await page.getByTestId("star-system-select").selectOption("trappist-1");
    await expect(page.getByTestId("exo-system-meta")).toContainText("2566 K");
    await openConsoleAdvanced(page);
    await expect(page.getByTestId("solar-target-select")).toHaveValue(
      "trappist-1e",
    );
    await expect
      .poll(async () => {
        const d = await readSolarDiag();
        return {
          ready: d?.ready,
          rendered: d?.metrics?.renderedStarSystemId,
          selected: d?.metrics?.selectedStarSystemId,
          hashMatch:
            typeof d?.metrics?.renderedStarSystemHash === "string" &&
            d?.metrics?.renderedStarSystemHash ===
              d?.metrics?.selectedStarSystemHash,
          synced: d?.invariants?.find((i) => i.id === "solar.star_system_synced")
            ?.ok,
          planets: d?.metrics?.planetCount,
        };
      })
      .toEqual({
        ready: true,
        rendered: "trappist-1",
        selected: "trappist-1",
        hashMatch: true,
        synced: true,
        planets: 7,
      });

    // Verify honest logarithmic overview scale & framing on TRAPPIST-1
    await expect(page.getByTestId("solar-scale-toggle")).toHaveCount(1);
    await expect(page.locator("footer")).toContainText("0,01–0,06 а.е.");
    await openConsoleAdvanced(page);
    await page.getByTestId("solar-frame-earth").click();

    // Switch live to Alpha Centauri A
    await page.getByTestId("star-system-select").selectOption("alpha-cen-ab");
    await expect(page.getByTestId("exo-system-meta")).toContainText("5790 K");
    await expect(page.getByTestId("solar-target-select")).toHaveValue(
      "alpha-cen-a-c1",
    );
    await expect
      .poll(async () => {
        const d = await readSolarDiag();
        return {
          ready: d?.ready,
          rendered: d?.metrics?.renderedStarSystemId,
          selected: d?.metrics?.selectedStarSystemId,
          hashMatch:
            typeof d?.metrics?.renderedStarSystemHash === "string" &&
            d?.metrics?.renderedStarSystemHash ===
              d?.metrics?.selectedStarSystemHash,
          synced: d?.invariants?.find((i) => i.id === "solar.star_system_synced")
            ?.ok,
          planets: d?.metrics?.planetCount,
        };
      })
      .toEqual({
        ready: true,
        rendered: "alpha-cen-ab",
        selected: "alpha-cen-ab",
        hashMatch: true,
        synced: true,
        planets: 2,
      });

    // Switch cleanly back to canonical Solar System (J2000) and verify Solar epoch was preserved (>= 26.0 yr, i.e. 2026+)
    await page.getByTestId("star-system-select").selectOption("solar-j2000");
    await expect(page.getByTestId("era-real-2026")).toBeVisible();
    await expect
      .poll(async () => {
        const d = await readSolarDiag();
        const sy =
          typeof d?.metrics?.solarYears === "number" ? d.metrics.solarYears : -1;
        return {
          ready: d?.ready,
          rendered: d?.metrics?.renderedStarSystemId,
          selected: d?.metrics?.selectedStarSystemId,
          hashMatch:
            typeof d?.metrics?.renderedStarSystemHash === "string" &&
            d?.metrics?.renderedStarSystemHash ===
              d?.metrics?.selectedStarSystemHash,
          synced: d?.invariants?.find((i) => i.id === "solar.star_system_synced")
            ?.ok,
          planets: d?.metrics?.planetCount,
          solarEpochPreserved: sy >= 26.0 && sy <= 30.0,
        };
      })
      .toEqual({
        ready: true,
        rendered: "solar-j2000",
        selected: "solar-j2000",
        hashMatch: true,
        synced: true,
        planets: 9,
        solarEpochPreserved: true,
      });

    expect(errors).toEqual([]);
  });
});
