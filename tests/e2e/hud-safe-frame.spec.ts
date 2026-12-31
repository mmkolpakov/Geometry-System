import { expect, test, type Page } from "@playwright/test";
import { ACT_ORDER } from "../../src/state/observatoryStore";

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

expect(VIEWPORTS, "HUD oracle must cover exactly four required viewports").toHaveLength(4);
expect(ACT_ORDER, "HUD oracle must cover exactly ten acts").toHaveLength(10);

type HeroTelemetry = {
  act: string;
  heroAnchor: [number, number, number] | null;
  heroAnchorKind: string;
  heroScreen: { x: number; y: number; visible: boolean } | null;
  heroAnchorError?: string;
};

async function readHero(page: Page): Promise<HeroTelemetry> {
  return page.evaluate(() => {
    const snapshot = (
      window as unknown as { __EPHEMERIS_OBS__?: () => HeroTelemetry }
    ).__EPHEMERIS_OBS__?.();
    if (!snapshot) throw new Error("Missing __EPHEMERIS_OBS__ telemetry");
    if (!snapshot.heroAnchor || !snapshot.heroScreen) {
      throw new Error(snapshot.heroAnchorError ?? `Missing hero anchor for act ${snapshot.act}`);
    }
    return snapshot;
  });
}

async function readHud(page: Page) {
  return page.evaluate(() => {
    const selectors = [
      '[data-hud-role="topbar"]',
      '[data-hud-role="footer"]',
      '[data-hud-role="transport-dock"]',
      '[data-hud-role="inspector"]',
    ];
    const rects = selectors.flatMap((selector) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return [];
      const rect = el.getBoundingClientRect();
      return [{ selector, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, height: rect.height }];
    });
    const topbar = rects.find((rect) => rect.selector.includes("topbar"));
    const footer = rects.find((rect) => rect.selector.includes("footer"));
    if (!topbar || !footer) throw new Error("Missing real topbar/footer HUD rectangles");
    return { height: window.innerHeight, topBarBottom: topbar.bottom, bottomHudHeight: footer.height, rects };
  });
}

async function readOverlay(page: Page, testId: string) {
  const overlay = page.getByTestId(testId);
  await expect(overlay, `${testId} must be visible`).toBeVisible();
  const rect = await overlay.boundingBox();
  expect(rect, `${testId} must have a measurable rectangle`).toBeTruthy();
  return rect!;
}

function assertOverlayBounds(testId: string, rect: { x: number; y: number; width: number; height: number }, height: number) {
  expect(rect.height, `${testId}.height must be <= 32% of ${height}px`).toBeLessThanOrEqual(height * 0.32);
}

for (const viewport of VIEWPORTS) {
  test(`HUD safe frame ${viewport.width}x${viewport.height}: all 10 acts`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await page.goto("/?testMode=1&testFreeze=1");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();

    const quietRect = await readOverlay(page, "quiet-entry-overlay");
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    const inspectorRect = await readOverlay(page, "observatory-inspector");

    for (const act of ACT_ORDER) {
      await page.getByTestId(`act-${act}`).evaluate((element) => {
        (element as HTMLButtonElement).click();
      });
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute("aria-current", "step");
      await expect
        .poll(async () => (await readHero(page)).act, {
          timeout: 30_000,
          intervals: [100, 250, 500],
        })
        .toBe(act);
      await expect
        .poll(
          async () => {
            const hero = await readHero(page);
            const hud = await readHud(page);
            const inspector = await page.getByTestId("observatory-inspector").boundingBox();
            if (hero.act !== act || !hero.heroScreen?.visible || !inspector) return false;
            const visibleTop = hud.topBarBottom + 0.04 * hud.height;
            const visibleBottom = hud.height - hud.bottomHudHeight - 0.04 * hud.height;
            const safeCenter = (visibleTop + visibleBottom) / 2;
            return (
              Math.abs(hero.heroScreen.y - safeCenter) <= 0.03 * hud.height &&
              hero.heroScreen.y <= inspector.y
            );
          },
          { timeout: 30_000, intervals: [100, 250, 500] },
        )
        .toBe(true);

      const hero = await readHero(page);
      const hud = await readHud(page);
      const visibleTop = hud.topBarBottom + 0.04 * hud.height;
      const visibleBottom = hud.height - hud.bottomHudHeight - 0.04 * hud.height;
      const safeCenter = (visibleTop + visibleBottom) / 2;
      const heroY = hero.heroScreen!.y;
      const heroRect = { left: hero.heroScreen!.x, right: hero.heroScreen!.x, top: heroY, bottom: heroY };

      expect.soft(hero.heroAnchorKind, `${viewport.width}x${viewport.height} ${act} anchor kind`).toBeTruthy();
      expect.soft(hero.heroScreen!.visible, `${viewport.width}x${viewport.height} ${act} hero anchor must be visible`).toBe(true);
      expect.soft(Math.abs(heroY - safeCenter), `${viewport.width}x${viewport.height} ${act} hero y=${heroY.toFixed(2)} safeCenter=${safeCenter.toFixed(2)}`).toBeLessThanOrEqual(0.03 * hud.height);
      expect.soft(heroY, `${viewport.width}x${viewport.height} ${act} hero must be above inspector`).toBeLessThanOrEqual(inspectorRect.y);

      for (const rect of hud.rects) {
        const intersects = heroRect.left >= rect.left && heroRect.left <= rect.right && heroRect.top >= rect.top && heroRect.top <= rect.bottom;
        expect.soft(intersects, `${viewport.width}x${viewport.height} ${act} hero intersects ${rect.selector}`).toBe(false);
      }
    }

    await page.getByTestId("tomoko-toggle-button").click();
    const tomokoRect = await readOverlay(page, "tomoko-narrator-panel");
    assertOverlayBounds("quiet-entry-overlay", quietRect, viewport.height);
    assertOverlayBounds("observatory-inspector", inspectorRect, viewport.height);
    assertOverlayBounds("tomoko-narrator-panel", tomokoRect, viewport.height);
  });
}
