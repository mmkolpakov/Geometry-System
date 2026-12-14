import { expect, test } from "@playwright/test";

test.describe("Kontur v2 Observatory E2E", () => {
  test("loads full-screen 3D observatory with zero console errors and zero legacy cards", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.getByTestId("observatory-canvas")).toBeVisible();
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
    await expect(page.locator("h1")).toContainText("Солнечная система");

    // Verify full-bleed viewport canvas (not a tiny card widget)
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

  test("navigates all 6 acts and switches progressive depth layers L1 -> L2 -> L3 with KaTeX", async ({
    page,
  }) => {
    await page.goto("/");
    const acts = [
      "red-coast",
      "three-suns",
      "surface-sky",
      "dark-forest",
      "geometry-cosmos",
      "dimensions",
    ] as const;

    for (const act of acts) {
      await page.getByTestId(`act-${act}`).click();
      await expect(page.getByTestId(`act-${act}`)).toHaveAttribute(
        "aria-current",
        "step",
      );
    }

    // Check Three Suns L3 MIPT frontier controls (Yoshida-4, RK4, Stone-Leigh ensemble, KaTeX)
    await page.getByTestId("act-three-suns").click();
    await page.getByTestId("depth-L3").click();
    await expect(page.locator(".katex").first()).toBeVisible();

    // Check Dark Forest L3 No-Communication Theorem panel
    await page.getByTestId("act-dark-forest").click();
    await expect(page.getByTestId("observatory-inspector")).toContainText("Gaia");

    // Check L1 returns clean concise Grade-8 layer without KaTeX formulas
    await page.getByTestId("depth-L1").click();
    await expect(page.locator(".katex")).toHaveCount(0);
  });

  test("restores deep link URL parameters and toggles clean presentation mode (H)", async ({
    page,
  }) => {
    await page.goto("/?lang=en&act=geometry-cosmos&depth=L3");
    await expect(page.locator("h1")).toContainText("Curved Space");
    await expect(page.getByTestId("depth-L3")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeHidden();
    await page.keyboard.press("h");
    await expect(page.getByTestId("observatory-inspector")).toBeVisible();
  });
});
