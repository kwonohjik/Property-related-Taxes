/**
 * E2E: 상속세 과세표준 0원 + 상속인 사전증여 — 상속인별 집계표 ⑥(㉠·㉢) 상속인 열도 0원 (사용자 결정 2026-12-20)
 *
 * 2024.6.10. 상속 · 자녀 1 · 토지 1억 · 2022.1.10. 자녀 증여 2억.
 *   과세가액 3억(5억 이하) → §24 단서로 가산 증여재산을 종합한도에서 빼지 않아 일괄공제 5억이 전부 덮음 → 과세표준 0.
 *   수정 전: ㉢ 합계 0인데 자녀 열에 증여 과세표준 150,000,000(2억 − 5천만)이 남았다.
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, closePriorGiftModal, fillDateAndVerify } from "./_helpers/tax-flow";

test("ZTB-1: 과세표준 0원이면 상속인 열 ㉠·㉢이 0 · 고지 표시", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child", { residentNumber: "900101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "100", unitPrice: "1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await fillDateAndVerify(page, { year: "2022", month: "1", day: "10" }, { scope: dialog });
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
  const amountInput = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amountInput.click();
  await amountInput.fill("200000000");
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const r = ((await (await respP).json()) as { result: { taxBase: number; finalTax: number } }).result;
  expect(r.taxBase).toBe(0);
  expect(r.finalTax).toBe(0);

  await expect(page.getByTestId("heir-allocation-summary-table")).toBeVisible();
  const heirCell = (row: string) =>
    page.locator(
      `td[data-testid^="heir-summary-cell-"][data-testid$="-${row}"]:not([data-testid="heir-summary-cell-total-${row}"])`,
    );
  await expect(heirCell("row-6c-total")).toHaveCount(1);
  await expect(heirCell("row-6c-total")).not.toContainText("150,000,000");
  await expect(heirCell("row-6a-direct")).not.toContainText("150,000,000");
  await expect(page.getByText(/법문과 달리 ⑥ 과세표준/).first()).toBeVisible();
});
