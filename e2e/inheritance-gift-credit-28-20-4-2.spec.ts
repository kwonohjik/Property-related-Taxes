/**
 * E2E: 상속세 요약 §28 증여세액공제 한도 — 증여재산 **과세표준** 기준 (집행기준 28-20의4-2 화면 대조)
 *
 * 2016.4.1. 상속 · 배우자·자녀 2 · 토지 9.8억 · 2015.4.1. 장남 증여 1.2억(기납부 1,300만 직접 입력).
 * (상속세 계산은 2016.1.1. 이후만 — 증여 과세표준 7천만·상속 과세표준 9,500만은 공식 사례 비율 그대로다.)
 *   과세표준 95,000,000 · 산출세액 9,500,000 → §28② 한도 = 9,500,000 × 7천만 / 9,500만 = 7,000,000(공식 사례값).
 *   장남이 상속인이라 요약 §28은 §28② 후단 상속인별 한도 합 = 배부표 ⑫c = 7,000,000 — ⑪(산출세액 배부)을 반올림 전
 *   유리수로 두고 ⑫b를 한 번만 반올림한다. §69 = (9,500,000 − 7,000,000) × 10% = 250,000(총액 반올림) → 결정세액 2,250,000.
 *   공제와 결정세액이 둘 다 공식 사례값과 같다(RO2612 별건 1 — 종전에는 ⑪을 먼저 반올림한 이중 반올림으로 1원 적었고,
 *   §69도 상속인별 반올림 합으로 1원 많았다).
 *   수정 전: 화면이 증여 과세표준을 보내지 않아 요약이 증여재산가액(당시 사례 1억)으로 한도를 잡아
 *   증여세액공제 10,000,000 · 외국납부세액공제 −500,000 · 결정세액 0 (상속인별 합 2,250,000과 불일치).
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, closePriorGiftModal, fillDateAndVerify } from "./_helpers/tax-flow";

test("GC28-2: 기납부 증여세가 한도를 넘으면 요약 증여세액공제는 과세표준 기준 7,000,000 · 결정세액 2,250,000", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2016", month: "4", day: "1" });
  await addHeir(page, "heir", "spouse", { residentNumber: "500101-2000000" });
  await addHeir(page, "heir", "child", { residentNumber: "750101-1000000" });
  await addHeir(page, "heir", "child", { residentNumber: "770101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "98", unitPrice: "10000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await fillDateAndVerify(page, { year: "2015", month: "4", day: "1" }, { scope: dialog });
  // 옵션: 선택 안 함 · 배우자 · 자녀(장남) · 자녀(차남)
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 2 });
  const amountInput = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amountInput.click();
  await amountInput.fill("120000000");
  const paidInput = dialog.locator('input[placeholder="금액 입력"]').nth(1);
  await expect(paidInput).toHaveValue("7,000,000"); // 자동값 = (1.2억 − 5천만) × 10%
  await paidInput.click();
  await paidInput.fill("13000000");
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const json = (await (await respP).json()) as {
    result?: {
      finalTax: number;
      creditDetail: { giftTaxCredit: number; foreignTaxCredit: number };
      heirAllocationResult: { perHeir: Record<string, { finalTax: number }> };
    };
  };
  const r = json.result!;
  expect(r.creditDetail.giftTaxCredit).toBe(7_000_000); // 공식 사례값(머리말)
  expect(r.creditDetail.foreignTaxCredit).toBe(0);
  expect(r.finalTax).toBe(2_250_000);
  expect(Object.values(r.heirAllocationResult.perHeir).reduce((s, h) => s + h.finalTax, 0)).toBe(2_250_000);

  const giftCreditRow = page
    .locator("div.justify-between")
    .filter({ has: page.getByText("증여세액공제", { exact: true }) })
    .first();
  await expect(giftCreditRow).toContainText("7,000,000");
  await expect(page.getByText("-500,000")).toHaveCount(0);
});
