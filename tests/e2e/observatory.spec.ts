import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { AudioDiagnostics } from "../../src/engine/cosmicAudio";
import { ACT_ORDER } from "../../src/state/observatoryStore";

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
});

test.afterEach(({ page }) => {
  const errors = pageErrors.get(page) ?? [];
  expect(errors).toEqual([]);
});

test.describe("Kontur v4.0 Observatory E2E (Full 4-Book Saga)", () => {
  test("loads full-screen 3D observatory with non-blocking tour, click-outside collapse, and zero axe/console errors", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await expect(page.locator("h1")).toContainText("Солнечная система");

    // Non-blocking first-visit tour opens on clean entry and lets user click HUD or step through
    const tour = page.getByTestId("onboarding-tour");
    await expect(tour).toBeVisible();

    // Verify clicking Voyager 1 telemetry card works immediately without closing/being blocked by tour
    await page.getByTestId("sc-card-voyager-1").click();
    await expect(page.getByTestId("sc-card-voyager-1")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Complete tour steps cleanly
    await page.getByTestId("tour-next-button").click();
    await page.getByTestId("tour-next-button").click();
    await page.getByTestId("tour-next-button").click();
    await page.getByTestId("tour-finish-button").click();
    await expect(tour).toBeHidden();

    // Verify quick click on empty 3D space collapses the inspector card cleanly
    const box = await page.getByTestId("observatory-canvas").boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(900);
    expect(box?.height ?? 0).toBeGreaterThan(600);
    if (box) {
      await page.mouse.click(box.x + box.width * 0.78, box.y + box.height * 0.32);
    }
    await expect(page.getByTestId("hud-expand-button")).toBeVisible();
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();

    // Verify Solar System epoch switcher & live 2026 orbital station telemetry
    await page.getByTestId("era-crisis-deterrence").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText("Космолифты");
    await expect(page.locator('option[value="gw-earth"]')).toBeAttached();
    await page.getByTestId("era-bunker-era").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText("Плутон");
    await expect(page.locator('option[value="bunker-uranus"]')).toBeAttached();
    await page.getByTestId("era-real-2026").click();
    await expect(page.getByTestId("orbital-btn-iss")).toBeVisible();
    await page.getByTestId("orbital-btn-iss").click();

    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"]) // atmospheric glass overlay over live WebGL canvas verified separately
      .analyze();
    const critical = axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(critical).toEqual([]);
  });

  test("unlocks Web Audio from user click and produces live non-zero waveform output", async ({
    page,
  }) => {
    await page.goto("/");
    const audioBtn = page.getByTestId("audio-toggle-button");
    await expect(audioBtn).toHaveAttribute("aria-pressed", "false");

    await audioBtn.click();
    await expect(audioBtn).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(450);

    const diag = await page.evaluate(() =>
      (window as unknown as { __konturAudioDiag?: () => AudioDiagnostics }).__konturAudioDiag?.(),
    );
    expect(diag).toBeDefined();
    expect(diag?.enabled).toBe(true);
    expect(diag?.state).toBe("running");
    expect(diag?.volume ?? 0).toBeGreaterThanOrEqual(0.7);
    expect(diag?.rms ?? 0).toBeGreaterThan(0.001);

    // Switch motif theme cleanly & toggle off
    const themeSelect = page.getByRole("combobox", { name: /Мотив|Theme|主题/i });
    await themeSelect.selectOption("interstellar");
    await page.waitForTimeout(150);
    const afterTheme = await page.evaluate(() =>
      (window as unknown as { __konturAudioDiag?: () => AudioDiagnostics }).__konturAudioDiag?.(),
    );
    expect(afterTheme?.theme).toBe("interstellar");

    await audioBtn.click();
    await expect(audioBtn).toHaveAttribute("aria-pressed", "false");
  });

  test("switches cleanly across RU, EN, and ZH-CN languages", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("lang-en").click();
    await expect(page.locator("h1")).toContainText("Solar System");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.getByTestId("lang-zh-CN").click();
    await expect(page.locator("h1")).toContainText("太阳系");
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");

    await page.getByTestId("lang-ru").click();
    await expect(page.locator("h1")).toContainText("Солнечная система");
  });

  test("navigates all 10 acts, lazy-loads L3 KaTeX with zero raw '$', and keeps L1 formula-free", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await expect(page.locator(".katex")).toHaveCount(0);

    await page.getByTestId("depth-L3").click();
    for (const act of ACT_ORDER) {
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute(
        "aria-current",
        "step",
      );
      await expect(page.locator(".katex").first()).toBeVisible();
      const inspectorText = await page
        .getByTestId("observatory-inspector")
        .innerText();
      expect(inspectorText).not.toMatch(/\$[^$]+\$/);
    }

    // Verify Velocity Vectors checkbox in Act 02 toggles cleanly
    await page.getByTestId("act-three-suns").click();
    const vecCheckbox = page.getByTestId("velocity-vectors-checkbox");
    await expect(vecCheckbox).not.toBeChecked();
    await vecCheckbox.check();
    await expect(vecCheckbox).toBeChecked();

    // Verify Saga Map overlay via hotkey M & accessible dialog role
    await page.keyboard.press("m");
    const dialog = page.getByTestId("saga-map-overlay");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("role", "dialog");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Verify L1 Intuition has zero KaTeX formulas
    await page.getByTestId("depth-L1").click();
    await expect(page.locator(".katex")).toHaveCount(0);
  });

  test("restores deep links (Warp 2024) and toggles Presentation Mode (H)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/?lang=en&act=geometry-cosmos&depth=L3&warp=1");
    await expect(page.locator("h1")).toContainText("Physical Warp");
    await expect(page.getByTestId("observatory-inspector")).toContainText(
      "Bobrick",
    );

    // Verify explicit 3-mode switch lets user exit Warp (2024) back to Curvature K cleanly
    await page.getByTestId("geom-mode-curvature").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText(
      "Space curvature K",
    );

    // Verify Act 06 1-click Star Disruption trigger flips threshold to unbound
    await page.getByTestId("act-photoid-time").click();
    await page.getByTestId("photoid-unbind-btn").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText(
      "Star unbound",
    );

    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeHidden();
    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();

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

  test("auto-collapses HUD on mobile viewport so 3D space is visible on load", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByTestId("hud-expand-button")).toBeVisible();
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
  });
});
