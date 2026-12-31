import { expect, test, type Page } from "@playwright/test";
import { getCompliance } from "accessibility-checker";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
});

async function violationsFor(page: Page, label: string) {
  const result = await getCompliance(page, label);
  const report = (result as { report?: { results?: Array<{ level: string; ruleId: string; snippet?: string; message?: string }> } }).report;
  return (report?.results ?? []).filter((r) => r.level === "violation");
}

test.describe("IBM Equal Access (WCAG 2.2) — G4 target size & accessible names", () => {
  test("entry screen 1440x900 has zero violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
    const violations = await violationsFor(page, "entry-1440");
    expect(violations.map((v) => `${v.ruleId}: ${(v.message ?? v.snippet ?? "").slice(0, 120)}`)).toEqual([]);
  });

  test("entry screen 390x844 has zero violations", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByTestId("quiet-primary-cta")).toBeVisible();
    const violations = await violationsFor(page, "entry-390");
    expect(violations.map((v) => `${v.ruleId}: ${(v.message ?? v.snippet ?? "").slice(0, 120)}`)).toEqual([]);
  });
});
