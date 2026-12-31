import { expect, test, type Page } from "@playwright/test";

const ABSTRACT_ACTS = [
  "three-suns",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
] as const;
const LOCALES = ["ru", "en", "zh-CN"] as const;
const PHASE_SAMPLES = [
  { elapsedSec: 0.5, phase: "object" },
  { elapsedSec: 2.5, phase: "process" },
  { elapsedSec: 4.5, phase: "scale" },
] as const;
type Locale = (typeof LOCALES)[number];
type ClarityPhase = (typeof PHASE_SAMPLES)[number]["phase"];
type ClarityBeat = {
  act: string;
  phase: ClarityPhase;
  elapsedSec: number;
  visualCueId: string;
  observable3D: number;
};
type ObsSnapshot = {
  act?: string;
  renderFrame?: number;
  heroScreen?: { x: number; y: number; visible: boolean } | null;
};

async function waitForClarityFrame(page: Page, act: string): Promise<void> {
  await page.evaluate(async (expectedAct) => {
    const deadline = performance.now() + 120_000;
    while (performance.now() < deadline) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const obs = (window as Window & { __EPHEMERIS_OBS__?: () => ObsSnapshot }).__EPHEMERIS_OBS__?.();
      const beat = (window as Window & { __EPHEMERIS_AUDIT__?: { clarityBeat?: ClarityBeat } }).__EPHEMERIS_AUDIT__?.clarityBeat;
      if (obs?.act === expectedAct && (obs.renderFrame ?? 0) >= 2 && beat?.act === expectedAct) return;
    }
    throw new Error(`Timed out waiting for two rendered clarity frames for ${expectedAct}`);
  }, act);
}

async function readClarityBeat(page: Page): Promise<ClarityBeat> {
  return page.evaluate(() => {
    const beat = (window as Window & { __EPHEMERIS_AUDIT__?: { clarityBeat?: ClarityBeat } }).__EPHEMERIS_AUDIT__?.clarityBeat;
    if (!beat) throw new Error("Missing __EPHEMERIS_AUDIT__.clarityBeat telemetry");
    return beat;
  });
}

async function assertShortPhaseLabels(page: Page, locale: Locale) {
  const labels = page.locator('[data-testid="scene-clarity-phase-label"]');
  await expect(labels).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) {
    const text = ((await labels.nth(index).innerText()) ?? "").trim();
    expect(text).not.toBe("");
    if (locale === "zh-CN") {
      expect(Array.from(text).length).toBeLessThanOrEqual(16);
    } else {
      expect(text.split(/\s+/).length).toBeLessThanOrEqual(4);
    }
    expect(text).not.toMatch(/[$\\]/);
    expect(text).not.toMatch(/\b(?:AI|GPT|ChatGPT|generated)\b/i);
  }
}

async function assertPassportSafeFrame(page: Page) {
  const passport = page.getByTestId("scene-clarity-passport");
  await expect(passport).toBeVisible();
  const box = await passport.boundingBox();
  expect(box).toBeTruthy();
  const hero = await page.evaluate(() => (window as Window & { __EPHEMERIS_OBS__?: () => ObsSnapshot }).__EPHEMERIS_OBS__?.().heroScreen ?? null);
  expect(hero?.visible, "heroScreen must be visible").toBe(true);
  if (!box || !hero) throw new Error("Missing passport rectangle or hero screen point");
  expect(hero.x < box.x || hero.x > box.x + box.width || hero.y < box.y || hero.y > box.y + box.height).toBe(true);

  for (const role of ["topbar", "footer"]) {
    const hud = page.locator(`[data-hud-role="${role}"]`);
    if ((await hud.count()) === 0) continue;
    const hudBox = await hud.boundingBox();
    expect(hudBox).toBeTruthy();
    if (!hudBox) throw new Error(`Missing ${role} rectangle`);
    const intersects = box.x < hudBox.x + hudBox.width && box.x + box.width > hudBox.x && box.y < hudBox.y + hudBox.height && box.y + box.height > hudBox.y;
    expect(intersects, `passport must not intersect ${role}`).toBe(false);
  }
}

for (const act of ABSTRACT_ACTS) {
  for (const locale of LOCALES) {
    test(`abstract clarity 5s contract: ${act} / ${locale}`, async ({ page }) => {
      test.setTimeout(240_000);
      const beats = new Map<number, ClarityBeat>();
      for (const sample of PHASE_SAMPLES) {
        await page.goto(`/?testMode=1&freeze=1&act=${act}&clarityTimeSec=${sample.elapsedSec}&lang=${locale}`);
        await expect(page.getByTestId("observatory-canvas")).toBeVisible();
        await waitForClarityFrame(page, act);
        await assertPassportSafeFrame(page);
        await assertShortPhaseLabels(page, locale);
        await expect(page.getByTestId("scene-clarity-passport")).toHaveAttribute("data-phase", sample.phase);
        const beat = await readClarityBeat(page);
        expect(beat).toMatchObject({ act, phase: sample.phase, elapsedSec: sample.elapsedSec });
        expect(beat.visualCueId).toMatch(/^[a-z0-9-]+$/);
        expect(Number.isFinite(beat.observable3D)).toBe(true);
        beats.set(sample.elapsedSec, beat);
      }

      const observable05 = beats.get(0.5)?.observable3D;
      const observable25 = beats.get(2.5)?.observable3D;
      expect(observable05).toBeDefined();
      expect(observable25).toBeDefined();
      expect(Math.abs(observable25! - observable05!)).toBeGreaterThan(1e-3);

      await page.goto(`/?testMode=1&freeze=1&act=${act}&clarityTimeSec=2.5&lang=${locale}`);
      await expect(page.getByTestId("observatory-canvas")).toBeVisible();
      await waitForClarityFrame(page, act);
      const repeat = await readClarityBeat(page);
      expect(Math.abs(repeat.observable3D - observable25!)).toBeLessThan(1e-6);
      await page.getByTestId("scene-clarity-replay").click();
      await expect(page.getByTestId("scene-clarity-passport")).toHaveAttribute("data-phase", "object");
      expect((await readClarityBeat(page)).phase).toBe("object");
    });
  }
}
