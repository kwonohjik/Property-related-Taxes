/**
 * 입목 매매 — 표준세율 1천분의 20(지방세법 §12①5호). 5억원 → 본세 10,000,000 · 교육세 0 · 농특세 1,000,000.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-standing-tree-rate.spec.ts
 */
import { test, expect } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

test("입목 매매 5억원 — 11,000,000원", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("standing_tree");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("06");
  await page.getByPlaceholder("DD").first().fill("10");
  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 7 && !(await calc.isVisible()); i++) {
    await page.getByRole("button", { name: /다음/ }).click();
    await page.waitForTimeout(300);
  }
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  expect((json.data ?? json) as Record<string, unknown>).toMatchObject({ acquisitionTax: 10_000_000, localEducationTax: 0, totalTax: 11_000_000 });
  await expect(page.getByText(/11,000,000/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/지방세법 §12①5호/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/standing-tree-result.png", fullPage: true });
});
