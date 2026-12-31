/**
 * 사용할 수 없는 차량의 상속 비과세(지방세법 §9⑦) — 말소등록일이 기한 안이면 시가표준액 없이 비과세, 지나면 과세하고 이유를 알린다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-inherited-vehicle-exempt.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

async function openCard(page: Page) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("vehicle");
  await page.locator("select").filter({ has: page.locator('option[value="inheritance"]') }).selectOption("inheritance");
  await page.getByTestId("acq-non-realty-kind").getByText("비영업용 승용자동차 — 7%").click();
  await fillDate(page, "2026", "03", "15");
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByTestId("inherited-vehicle-exempt")).toBeVisible();
}

async function fillDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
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

test("기한 안 말소등록 — 시가표준액 없이 비과세", async ({ page }) => {
  await openCard(page);
  await page.getByTestId("inherited-vehicle-scrapped_after").click();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText(/말소등록일을 입력하세요/).first()).toBeVisible();
  await fillDate(page, "2026", "09", "30");
  await page.screenshot({ path: "e2e/_artifacts/inherited-vehicle-card.png", fullPage: true });
  const { sent, data } = await calculate(page);
  expect(sent).toMatchObject({ inheritedVehicleExempt: "scrapped_after", vehicleDeregistrationDate: "2026-09-30" });
  expect(data).toMatchObject({ isExempt: true, exemptionType: "inherited_vehicle", totalTax: 0 });
  await expect(page.getByText(/사용할 수 없는 차량의 상속 — 취득세 비과세/)).toBeVisible();
  await expect(page.getByTestId("exempt-notices")).toContainText("신청해야 합니다");
  await page.screenshot({ path: "e2e/_artifacts/inherited-vehicle-exempt.png", fullPage: true });
});

test("기한을 하루 넘긴 말소등록 — 시가표준액으로 과세하고 이유를 알린다", async ({ page }) => {
  await openCard(page);
  await page.getByTestId("inherited-vehicle-scrapped_after").click();
  await fillDate(page, "2026", "10", "01");
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText(/시가표준액을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("acq-standard-value"), "10000000");
  const { data } = await calculate(page);
  expect(data).toMatchObject({ isExempt: false, acquisitionTax: 700_000 });
  await expect(page.getByText(/말소등록일\(2026-10-01\)이 기한/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/inherited-vehicle-taxed.png", fullPage: true });
});
