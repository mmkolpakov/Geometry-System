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

async function waitForStableFrame(page: Page, act: string, frameAtAct: number) {
  return page.evaluate(async ({ expectedAct, initialFrame }) => {
    const snapshot = () => ((window as Window & { __EPHEMERIS_OBS__?: () => any }).__EPHEMERIS_OBS__?.() as any) ?? null;
    const hud = () => {
      const selectors = ["topbar", "footer", "transport-dock", "inspector"];
      const rects = selectors.flatMap((role) => {
        const rect = document.querySelector<HTMLElement>(`[data-hud-role="${role}"]`)?.getBoundingClientRect();
        return rect ? [{ selector: `[data-hud-role="${role}"]`, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, height: rect.height }] : [];
      });
      const topbar = rects.find((rect) => rect.selector.includes("topbar"));
      const footer = rects.find((rect) => rect.selector.includes("footer"));
      return topbar && footer ? { height: innerHeight, topBarBottom: topbar.bottom, bottomHudHeight: footer.height, rects } : null;
    };
    const stable = (first: any, second: any, firstHud: any, secondHud: any) =>
      second?.act === expectedAct && second.renderFrame > first.renderFrame && second.camera?.transitioning === false &&
      Number.isFinite(first.heroScreen?.y) && Number.isFinite(second.heroScreen?.y) &&
      Math.abs(first.heroScreen.y - second.heroScreen.y) < 0.01 &&
      (expectedAct === "red-coast" || JSON.stringify(first.camera?.position) === JSON.stringify(second.camera?.position)) &&
      (expectedAct === "red-coast" || JSON.stringify(first.camera?.target) === JSON.stringify(second.camera?.target)) &&
      JSON.stringify(firstHud?.rects) === JSON.stringify(secondHud?.rects);
    const deadline = performance.now() + 30_000;
    while (performance.now() < deadline) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const first = snapshot();
      const firstHud = hud();
      if (!first || !firstHud || first.act !== expectedAct || first.renderFrame <= initialFrame || first.camera?.transitioning) continue;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const second = snapshot();
      const secondHud = hud();
      if (stable(first, second, firstHud, secondHud)) return { snapshot: second, hud: secondHud };
    }
    throw new Error(`Timed out waiting for stable frames for ${expectedAct}`);
  }, { expectedAct: act, initialFrame: frameAtAct });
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
      const frameAtAct = await page.evaluate(() => {
        const snapshot = (
          window as unknown as { __EPHEMERIS_OBS__?: () => { renderFrame?: number } }
        ).__EPHEMERIS_OBS__?.();
        return snapshot?.renderFrame ?? -1;
      });
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute("aria-current", "step");
      const stableFrame = await waitForStableFrame(page, act, frameAtAct);
      const hero = stableFrame.snapshot as Awaited<ReturnType<typeof readHero>>;
      const hud = stableFrame.hud!;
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
