import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("accessible 3D canvas", () => {
  test("supports scene tree activation, camera keys, focus exit and shortcut preference", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?testMode=1&freeze=1");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    const quietCta = page.getByTestId("quiet-primary-cta");
    if (await quietCta.isVisible()) await quietCta.click();
    await expect(page.getByTestId("accessible-scene-tree")).toBeVisible({ timeout: 30_000 });

    const canvas = page.getByTestId("observatory-canvas");
    const firstObject = page.getByRole("treeitem").first();
    await firstObject.focus();
    await firstObject.press("Enter");
    await expect(page.locator('[aria-live="polite"]')).toContainText(/.+/);
    await canvas.focus();
    const readCamera = () => (globalThis as { __EPHEMERIS_AUDIT__?: { cameraPos?: number[] } }).__EPHEMERIS_AUDIT__?.cameraPos ?? [];
    const beforeOrbit = await page.evaluate(readCamera);
    await canvas.press("ArrowRight");
    await canvas.press("Equal");
    await expect.poll(() => page.evaluate(readCamera)).not.toEqual(beforeOrbit);

    await firstObject.focus();
    await firstObject.press("Tab");
    await expect(page.locator(":focus")).not.toHaveAttribute("role", "img");

    await page.getByTestId("settings-button").click();
    const shortcutToggle = page.getByTestId("character-shortcuts-toggle");
    await expect(shortcutToggle).toBeVisible();
    await shortcutToggle.click();
    await page.keyboard.press("m");
    await expect(page.getByTestId("saga-map-modal")).toHaveCount(0);

    const results = await new AxeBuilder({ page }).include("[data-testid='accessible-scene-tree']").analyze();
    const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    expect(serious, serious.map((v) => v.id).join(", ")).toEqual([]);
  });
});
