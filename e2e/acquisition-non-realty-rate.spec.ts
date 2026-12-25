/**
 * 부동산 외 취득의 세율(지방세법 §12①) — 종류를 고르지 않으면 다음 단계로 가지 않고, 고르면 그 세율로 계산한다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-non-realty-rate.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

async function start(page: Page, propertyType: string) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption(propertyType);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "50000000");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("06");
  await page.getByPlaceholder("DD").first().fill("10");
}

async function calculate(page: Page) {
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
  return { sent: resp.request().postDataJSON() as Record<string, unknown>, data: (json.data ?? json) as Record<string, unknown> };
}

test("비영업용 승용차 5천만원 — 종류 미선택은 막고, 선택하면 7% = 3,500,000원", async ({ page }) => {
  await start(page, "vehicle");
  const kind = page.getByTestId("acq-non-realty-kind");
  await expect(kind).toBeVisible();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText(/차량 종류를 선택하세요/).first()).toBeVisible();
  await kind.getByText("비영업용 승용자동차 — 7%").click();
  await page.screenshot({ path: "e2e/_artifacts/non-realty-kind.png", fullPage: true });
  const { sent, data } = await calculate(page);
  expect(sent.nonRealtyKind).toBe("car_passenger");
  expect(data).toMatchObject({ acquisitionTax: 3_500_000, localEducationTax: 0, ruralSpecialTax: 0, totalTax: 3_500_000 });
  await expect(page.getByText(/3,500,000/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/지방세법 §12①2호/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/non-realty-result.png", fullPage: true });
});

test("회원권 5천만원 — 종류를 묻지 않고 2%, 지방교육세 없음", async ({ page }) => {
  await start(page, "membership");
  await expect(page.getByTestId("acq-non-realty-kind")).toHaveCount(0);
  const { data } = await calculate(page);
  expect(data).toMatchObject({ acquisitionTax: 1_000_000, localEducationTax: 0, ruralSpecialTax: 100_000, totalTax: 1_100_000 });
});
