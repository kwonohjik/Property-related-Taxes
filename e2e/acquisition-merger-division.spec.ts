/**
 * 법인의 합병·분할에 따른 부동산 취득 — 「지방세법」 §11⑤(§11①7호 세율).
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-merger-division.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

async function openForm(page: Page, cause: "purchase" | "gift") {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("land");
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption(cause);
  await page.getByText("법인", { exact: true }).click();
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
}

test("법인 토지 합병·분할 10억 → 사이드바 4% · 결과 46,000,000원", async ({ page }) => {
  await openForm(page, "purchase");
  await page.getByRole("switch", { name: /법인 합병·분할에 따른 취득/ }).click();
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "1000000000");
  await page.screenshot({ path: "e2e/_artifacts/merger-step0.png", fullPage: true });

  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 6 && !(await calc.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await expect(page.getByText("4% (합병·분할 표준세율)").filter({ visible: true }).first()).toBeVisible();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  expect(resp.request().postDataJSON().isMergerOrDivision).toBe(true);
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.totalTax).toBe(46_000_000);
  await expect(page.getByText(/46,000,000/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/merger-result.png", fullPage: true });
});

test("증여 × 「법인 적격합병」 → 차단 안내", async ({ page }) => {
  await openForm(page, "gift");
  await next(page);
  await fillAndVerify(page.getByPlaceholder("금액 입력"), "1000000000");
  const toggle = page.getByRole("switch", { name: /세율특례 §15 해당/ });
  for (let i = 0; i < 5 && !(await toggle.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await toggle.click();
  await page.getByText("법인 적격합병 (§15①3호)", { exact: true }).click();
  await next(page);
  await expect(page.getByText(/취득자를 「법인」, 취득 원인을 「매매」로/)).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/merger-blocked.png", fullPage: true });
});
