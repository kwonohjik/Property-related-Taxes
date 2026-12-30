/**
 * E2E: 상속세 사전증여 「다른 부모 증여」 — 父 2019.7.1. 2억 · 母 2020.7.1. 3억 · 父 사망 2023.3.5.
 * 기납부 증여세 자동값 = 80,000,000 × 2억/5억 = 32,000,000 (재산세과-1658·재산세과-81). 상속재산 30억이라 §28② 한도 안.
 */
import { test, expect } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";
import { addLandAsset } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";
import { fillDateAndVerify } from "./_helpers/tax-flow";

test("OP-1: 다른 부모 증여를 넣으면 기납부 32,000,000 · 증여세액공제 32,000,000", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2023", month: "3", day: "5" });
  await addHeir(page, "heir", "spouse", { residentNumber: "600101-2000000" });
  await addHeir(page, "heir", "child", { residentNumber: "900101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "100", unitPrice: "30000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await fillDateAndVerify(page, { year: "2019", month: "7", day: "1" }, { scope: dialog });
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 2 });
  const amount = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amount.click();
  await amount.fill("200000000");
  await amount.press("Tab");

  const block = dialog.getByTestId("prior-gift-other-parent");
  await block.getByRole("switch").click();
  await fillDateAndVerify(page, { year: "2020", month: "7", day: "1" }, { scope: block });
  const other = block.locator('input[placeholder="금액 입력"]');
  await other.click();
  await other.fill("300000000");
  await other.press("Tab");

  const paid = dialog.getByLabel("기납부 증여세 (자동·수정 가능)");
  await expect(paid).toHaveValue(/^32,?000,?000$/);
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { creditDetail: { giftTaxCredit: number } } };
  expect(result.creditDetail.giftTaxCredit).toBe(32_000_000);
});
