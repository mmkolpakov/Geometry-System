import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

type CameraAudit = { cameraPos?: number[]; cameraTarget?: number[] };
const readCamera = () => (globalThis as { __EPHEMERIS_AUDIT__?: CameraAudit }).__EPHEMERIS_AUDIT__ ?? {};
const distance = (state: CameraAudit) => {
  const p = state.cameraPos ?? [0, 0, 0];
  const t = state.cameraTarget ?? [0, 0, 0];
  return Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]);
};
const theta = (state: CameraAudit) => {
  const p = state.cameraPos ?? [0, 0, 0];
  const t = state.cameraTarget ?? [0, 0, 0];
  return Math.atan2(p[0] - t[0], p[2] - t[2]);
};
const angularDelta = (after: number, before: number) =>
  Math.atan2(Math.sin(after - before), Math.cos(after - before));
const settleCamera = async (page: import("@playwright/test").Page) => {
  let previous = await page.evaluate(readCamera);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await page.waitForTimeout(100);
    const current = await page.evaluate(readCamera);
    if (Math.hypot(...(current.cameraPos ?? []).map((value, index) => value - (previous.cameraPos?.[index] ?? value))) < 0.002) return current;
    previous = current;
  }
  return previous;
};

test.describe("accessible 3D canvas", () => {
  test("keeps the scene tree focus-only and exposes honest keyboard camera controls", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?testMode=1&depth=L2");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    const quietCta = page.getByTestId("quiet-primary-cta");
    if (await quietCta.isVisible()) await quietCta.click();
    const hudExpand = page.getByTestId("hud-expand-button");
    if (await hudExpand.isVisible()) await hudExpand.click();

    const tree = page.getByTestId("accessible-scene-tree");
    const objects = tree.getByRole("button");
    await expect(objects.first()).toBeAttached({ timeout: 30_000 });
    await objects.first().focus();
    await expect(tree).toBeVisible();
    const live = tree.locator('[aria-live="polite"]');
    await expect(live).toHaveText("");

    const jupiter = tree.getByRole("button", { name: /Юпитер|Jupiter|木星/ }).first();
    await expect(jupiter).toBeAttached();
    const beforeFlyTo = await page.evaluate(readCamera);
    await jupiter.focus();
    await jupiter.press("Enter");
    await expect(live).toContainText(/Юпитер|Jupiter|木星/);
    await expect(live).not.toContainText(/Земля|Earth|地球/);
    await expect
      .poll(() =>
        page.evaluate(readCamera).then(
          (after) => distance(after) !== distance(beforeFlyTo) || JSON.stringify(after.cameraTarget) !== JSON.stringify(beforeFlyTo.cameraTarget),
        ),
      )
      .toBeTruthy();
    await settleCamera(page);

    const canvas = page.getByTestId("observatory-canvas");
    await canvas.focus();
    const beforeOrbit = await page.evaluate(readCamera);
    await canvas.press("ArrowRight");
    const afterOrbit = await page.evaluate(readCamera);
    expect(angularDelta(theta(afterOrbit), theta(beforeOrbit))).toBeCloseTo(0.12, 2);

    const beforeZoomIn = await page.evaluate(readCamera);
    await canvas.press("Equal");
    await expect.poll(() => page.evaluate(readCamera).then(distance)).toBeLessThan(distance(beforeZoomIn));
    const beforeZoomOut = await page.evaluate(readCamera);
    await canvas.press("Minus");
    await expect.poll(() => page.evaluate(readCamera).then(distance)).toBeGreaterThan(distance(beforeZoomOut));

    await canvas.press("Tab");
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).not.toBe("observatory-canvas");

    await page.getByTestId("settings-button").click();
    const shortcutToggle = page.getByTestId("character-shortcuts-toggle");
    await shortcutToggle.click();
    await page.getByTestId("settings-button").click();
    const urlBeforeKeys = page.url();
    await page.keyboard.press("1");
    await page.keyboard.press("m");
    await page.keyboard.press("h");
    await expect(page.getByTestId("saga-map-overlay")).toHaveCount(0);
    await expect(page.getByTestId("presentation-toolbar")).toHaveCount(0);
    await expect.poll(() => page.url()).toBe(urlBeforeKeys);

    const results = await new AxeBuilder({ page }).include("[data-testid='accessible-scene-tree']").analyze();
    const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    expect(serious, serious.map((v) => v.id).join(", ")).toEqual([]);
  });
});
