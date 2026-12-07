/**
 * E2E: 상속세 사전증여 기납부 증여세 — 같은 수증자 앞 증여 §47② 합산 자동계산 (§28 · 서면4팀-1833)
 *
 * 교재 사례(서사-916): 1998.7.1. 父 1억 · 2002.7.1. 父 2억 · 2010.5.31. 상속(자녀 1인)
 *   2002분 단독 입력 → 24,000,000 (단순 1건)
 *   1998분을 추가하면 2002분이 44,000,000 − 7,000,000 = 37,000,000 으로 다시 계산된다.
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, closePriorGiftModal, fillDateAndVerify } from "./_helpers/tax-flow";

async function addPriorGift(page: Page, date: { year: string; month: string; day: string }, amount: string) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await fillDateAndVerify(page, date, { scope: dialog });
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
  const amountInput = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amountInput.click();
  await amountInput.fill(amount);
}

function paidTaxInput(page: Page) {
  return page.getByTestId("prior-gift-edit-dialog").locator('input[placeholder="금액 입력"]').nth(1);
}

test("PG28-1: 1998분을 추가하면 2002분 기납부 증여세가 합산 세액 37,000,000으로 바뀐다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2010", month: "5", day: "31" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "100", unitPrice: "9000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  await addPriorGift(page, { year: "2002", month: "7", day: "1" }, "200000000");
  await expect(paidTaxInput(page)).toHaveValue("24,000,000");
  await closePriorGiftModal(page);

  await addPriorGift(page, { year: "1998", month: "7", day: "1" }, "100000000");
  await expect(paidTaxInput(page)).toHaveValue("7,000,000");
  await closePriorGiftModal(page);

  await page.getByTestId("prior-gift-table-row-0").click();
  await expect(paidTaxInput(page)).toHaveValue("37,000,000");
  await closePriorGiftModal(page);

  // 계산 → request body에 37,000,000 전달 · 결과에 증여세액공제 37,000,000
  await page.getByRole("button", { name: /^다음/ }).click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 40_000 });
  const body = (await reqP).postDataJSON() as { preGiftsWithin10Years?: { giftDate: string; giftTaxPaid: number }[] };
  const paid = (body.preGiftsWithin10Years ?? []).map((g) => [g.giftDate.slice(0, 10), g.giftTaxPaid]);
  expect(paid).toEqual(expect.arrayContaining([["2002-07-01", 37_000_000], ["1998-07-01", 7_000_000]]));
  await expect(page.getByText("37,000,000").first()).toBeVisible();
});
