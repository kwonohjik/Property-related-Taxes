/**
 * E2E: 상속세 §28② 한도 분자 — 증여세 부과제척기간 만료 증여도 「가산한 증여재산의 과세표준」으로 분자에 남는다 (2026-12-21)
 *
 * 2023.6.1. 상속 · 자녀 1 · 토지 9억 · 자녀 증여 2014.1.1. 5억(만료 표시) + 2020.1.1. 1억(기납부 4천만 직접 입력).
 *   만료 회차는 증여세만 공제에서 빠지고(⑫a 중 만료분 행), ⑫b 분자는 직접배부(두 회차 과세표준 합) 그대로다.
 *   request body에 giftTaxTimeBarred=true(④·⑬) · 응답 ⑫b = round(배부대상 산출세액 × 직접배부 / 분모) · ⑫c = Min(4천만, ⑫b)
 *   · ⑫ 카드 분자에 「− 제척기간 만료 증여 과세표준」 줄이 없다.
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, closePriorGiftModal, fillDateAndVerify } from "./_helpers/tax-flow";

async function addChildGift(page: Page, date: { year: string; month: string; day: string }, amount: string) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await fillDateAndVerify(page, date, { scope: dialog });
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
  const amountInput = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amountInput.click();
  await amountInput.fill(amount);
  await amountInput.press("Tab");
  return dialog;
}

test("TB28-2: 만료 증여 과세표준은 ⑫b 분자에 남고 증여세만 공제에서 빠진다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2023", month: "6", day: "1" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "100", unitPrice: "9000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  const d1 = await addChildGift(page, { year: "2014", month: "1", day: "1" }, "500000000");
  const toggle = d1.getByRole("switch", { name: /증여세 부과제척기간 만료/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await closePriorGiftModal(page);

  const d2 = await addChildGift(page, { year: "2020", month: "1", day: "1" }, "100000000");
  const paid = d2.locator('input[placeholder="금액 입력"]').nth(1);
  await paid.click();
  await paid.fill("40000000");
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as { preGiftsWithin10Years: { giftDate: string; giftTaxTimeBarred?: boolean }[] };
  const barredRow = body.preGiftsWithin10Years.find((g) => g.giftDate.startsWith("2014-01-01"));
  expect(barredRow?.giftTaxTimeBarred).toBe(true);

  const json = (await (await respP).json()) as {
    result: {
      creditDetail: { giftTaxCredit: number };
      heirAllocationResult: {
        distributableTax: number;
        computedTaxShareDenominator: number;
        perHeir: Record<string, { directTaxBaseShare: number; priorGiftCreditLimit?: number; priorGiftCredit: number; priorGiftTimeBarredTax?: number }>;
      };
    };
  };
  const a = json.result.heirAllocationResult;
  const child = Object.values(a.perHeir)[0];
  expect(child.priorGiftTimeBarredTax).toBeGreaterThan(0);
  // round-half-up(배부대상 산출세액 × 직접배부 / 분모) — 직접배부 = 두 회차 과세표준 합(만료분 포함)
  const num = BigInt(a.distributableTax) * BigInt(child.directTaxBaseShare);
  const den = BigInt(a.computedTaxShareDenominator);
  const limit = Number(2n * (num % den) >= den ? num / den + 1n : num / den);
  expect(child.priorGiftCreditLimit).toBe(limit);
  expect(child.priorGiftCredit).toBe(Math.min(40_000_000, limit));
  expect(json.result.creditDetail.giftTaxCredit).toBe(child.priorGiftCredit);

  await page.getByTestId("allocation-breakdown-toggle").click();
  const card = page.getByTestId("calc-basis-card-heir-credit");
  await card.getByRole("button").first().click();
  await expect(card).toContainText("ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외");
  await expect(card).toContainText(`직접배부 ${child.directTaxBaseShare.toLocaleString("ko-KR")}`);
  await expect(card).not.toContainText("제척기간 만료 증여 과세표준");
});
