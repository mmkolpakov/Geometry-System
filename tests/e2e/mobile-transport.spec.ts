import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
});

const transportIds = [
  "global-play-toggle",
  "zoom-in-button",
  "zoom-out-button",
  "reset-camera-button",
] as const;

async function openAfterQuietEntry(page: Page) {
  await page.goto("/?lang=ru&act=red-coast");
  await page.getByTestId("quiet-primary-cta").click();
  await expect(page.getByTestId("hud-expand-button")).toBeVisible();
}

async function auditMobileLayout(page: Page) {
  return page.evaluate((ids) => {
    const visible = (el: Element) => {
      const node = el as HTMLElement;
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    };
    const targets = [
      ...ids.map((id) => ({ id, el: document.querySelector<HTMLElement>(`[data-testid="${id}"]`) })),
      ...Array.from(document.querySelectorAll<HTMLElement>('[data-testid="quick-story-beats"] button')).map(
        (el, index) => ({ id: `quick-story-${index}`, el }),
      ),
    ];
    const controls = targets.map(({ id, el }) => {
      if (!el || !visible(el)) return { id, x: 0, y: 0, width: 0, height: 0 };
      const r = el.getBoundingClientRect();
      return { id, x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const dock = document.querySelector<HTMLElement>('[data-testid="global-transport-dock"]');
    const topbar = document.querySelector<HTMLElement>('[data-hud-role="topbar"]');
    const sheet = document.querySelector<HTMLElement>(
      '[data-testid="observatory-inspector"], [data-testid="tomoko-narrator-panel"]',
    );
    const boxes = [dock, topbar, sheet].filter((el): el is HTMLElement => Boolean(el && visible(el))).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const pairs: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y
        ) pairs.push(`${i}<->${j}`);
      }
    }
    return {
      controls,
      overlaps: pairs,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  }, transportIds);
}

async function assertTransportWorks(page: Page) {
  const layout = await auditMobileLayout(page);
  console.log(`mobile transport bboxes ${JSON.stringify(layout.controls)}`);
  for (const control of layout.controls) {
    expect(control, `${control?.id ?? "missing control"} must be visible`).toBeTruthy();
    expect(control?.width, `${control?.id} width`).toBeGreaterThanOrEqual(44);
    expect(control?.height, `${control?.id} height`).toBeGreaterThanOrEqual(44);
  }
  expect(layout.overlaps).toEqual([]);
  expect(layout.overflow).toBeLessThanOrEqual(1);

  await page.evaluate(() => {
    (window as unknown as { __EPHEMERIS_SETTLE_CAMERA__?: () => void })
      .__EPHEMERIS_SETTLE_CAMERA__?.();
  });
  await page.waitForTimeout(350);

  const readCameraDistance = () => page.evaluate(() => {
    const snapshot = (window as unknown as {
      __EPHEMERIS_OBS__?: () => { camera?: { position: [number, number, number]; target: [number, number, number] } };
    }).__EPHEMERIS_OBS__?.();
    const position = snapshot?.camera?.position;
    const target = snapshot?.camera?.target;
    return position && target
      ? Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2])
      : null;
  });
  const beforeZoom = await readCameraDistance();
  await page.getByTestId("zoom-in-button").click();
  await expect.poll(readCameraDistance).toBeLessThan((beforeZoom ?? Infinity) * 0.95);
  const afterZoomIn = await readCameraDistance();
  await page.getByTestId("zoom-out-button").click();
  await expect.poll(readCameraDistance).toBeGreaterThan((afterZoomIn ?? 0) * 1.05);
  const beforeReset = await readCameraDistance();
  await page.getByTestId("reset-camera-button").click();
  await expect.poll(async () => Math.abs((await readCameraDistance() ?? 0) - (beforeReset ?? 0))).toBeGreaterThan(0.1);
  const play = page.getByTestId("global-play-toggle");
  const initialPressed = await play.getAttribute("aria-label");
  await play.click();
  await expect(play).not.toHaveAttribute("aria-label", initialPressed ?? "");

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).disableRules(["color-contrast"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
}

test.describe("mobile transport stays available with open bottom sheets", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("keeps transport visible and functional with Console open", async ({ page }) => {
    await openAfterQuietEntry(page);
    await page.getByTestId("hud-expand-button").click();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await assertTransportWorks(page);
  });

  test("keeps transport visible and functional with Tomoko open", async ({ page }) => {
    await openAfterQuietEntry(page);
    await page.getByTestId("tomoko-toggle-button").click();
    await expect(page.getByTestId("tomoko-narrator-panel")).toBeVisible();
    await assertTransportWorks(page);
  });
});
