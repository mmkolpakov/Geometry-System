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

test.describe("Ephemeris v19.0 UX/UI & Controls Matrix Contracts", () => {
  test("verifies unified GlobalTransportDock, Quick Story Beats, Controls-first desktop order & zero HUD collisions across all 10 acts", async ({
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
      const dock = page.getByTestId("global-transport-dock");
      const footer = page.locator('[data-hud-role="footer"]');
      const quickBeats = page.getByTestId("quick-story-beats");
      const controlsSec = page.locator('[data-hud-section="controls"]');
      const theorySec = page.locator('[data-hud-section="theory"]');

      await expect(inspector).toBeVisible();
      await expect(dock).toBeVisible();
      await expect(quickBeats).toBeVisible();
      await expect(quickBeats.locator("button").first()).toBeVisible();

      // Controls section MUST be above Theory section on desktop (above the fold)
      const ctrlBox = await controlsSec.boundingBox();
      const theoryBox = await theorySec.boundingBox();
      const inspBox = await inspector.boundingBox();
      const dockBox = await dock.boundingBox();
      const footBox = await footer.boundingBox();

      expect(ctrlBox).toBeTruthy();
      expect(theoryBox).toBeTruthy();
      expect(inspBox).toBeTruthy();
      expect(dockBox).toBeTruthy();
      expect(footBox).toBeTruthy();

      if (ctrlBox && theoryBox && inspBox && dockBox && footBox) {
        expect(ctrlBox.y).toBeLessThan(theoryBox.y);
        expect(ctrlBox.y).toBeLessThan(820);
        expect(boxesOverlap(inspBox, dockBox)).toBe(false);
        expect(boxesOverlap(dockBox, footBox)).toBe(false);
      }

      // Zero duplicate global Play/Pause buttons
      const playToggleCount = await page.getByTestId("global-play-toggle").count();
      expect(playToggleCount).toBeLessThanOrEqual(1);
    }
  });

  test("verifies mobile 390x844 bottom sheet tabs, collapsed transport dock & zero overflow", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.localStorage.setItem("ephemeris:tour:v1:done", "1");
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?lang=ru&act=photoid-time&depth=L2");

    await expect(page.getByTestId("global-transport-dock")).toBeVisible();
    await expect(page.getByTestId("hud-expand-button")).toBeVisible();

    const collapsedOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(collapsedOverflow).toBeLessThanOrEqual(1);

    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("mobile-tab-controls")).toBeVisible();
    await expect(page.getByTestId("mobile-tab-theory")).toBeVisible();
    await page.getByTestId("mobile-tab-controls").click();
    await expect(page.getByTestId("photoid-mode-dilation")).toBeVisible();
    await page.getByTestId("mobile-tab-theory").click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
