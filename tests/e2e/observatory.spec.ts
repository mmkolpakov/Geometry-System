import { expect, test } from "@playwright/test";

test.describe("Kontur v3 Observatory E2E (Full 4-Book Saga)", () => {
  test("loads full-screen 3D observatory with zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await expect(page.locator("h1")).toContainText("Солнечная система");

    const box = await page.getByTestId("observatory-canvas").boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(900);
    expect(box?.height ?? 0).toBeGreaterThan(600);
    expect(errors).toEqual([]);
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

  test("navigates all 10 acts (Books I-IV), Saga Map (M), and L1 -> L2 -> L3 KaTeX layers", async ({
    page,
  }) => {
    await page.goto("/");
    const acts = [
      "red-coast",
      "three-suns",
      "surface-sky",
      "droplet-qcd",
      "dark-forest",
      "photoid-time",
      "geometry-cosmos",
      "dimensions",
      "pocket-universe",
      "redemption-time",
    ] as const;

    for (const act of acts) {
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute(
        "aria-current",
        "step",
      );
    }

    // Verify Book IV (Redemption of Time) L3 Frontier KaTeX + Meissner-Penrose 2025
    await page.getByTestId("depth-L3").click();
    await expect(page.locator(".katex").first()).toBeVisible();
    await expect(page.getByTestId("observatory-inspector")).toContainText(
      "Meissner & Penrose",
    );

    // Verify Saga Map overlay via hotkey M
    await page.keyboard.press("m");
    await expect(page.getByTestId("saga-map-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("saga-map-overlay")).toBeHidden();

    // Verify L1 Intuition has zero KaTeX formulas
    await page.getByTestId("depth-L1").click();
    await expect(page.locator(".katex")).toHaveCount(0);
  });

  test("restores deep links (Warp 2024 / Nuclear Pasta) and toggles Presentation Mode (H)", async ({
    page,
  }) => {
    await page.goto("/?lang=en&act=geometry-cosmos&depth=L3&warp=1");
    await expect(page.locator("h1")).toContainText("Physical Warp");
    await expect(page.getByTestId("observatory-inspector")).toContainText(
      "Bobrick",
    );

    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeHidden();
    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
  });
});
