/**
 * E2E: R-6 §47② 회차 임계 — 가장 최근 회차의 「그 회차 증여세 과세가액」 칸(anchor [T1] 화면 재현)
 *
 * anchor: __tests__/calc/gift-r6-round-threshold.anchor.test.ts [T1]
 *   2013-06-01 부 500만(조부 2008 증여로 공제 소진 → ⑤500만·⑦50만) · 2019-01-01 부 1억(⑤5천만·⑦500만)
 *   · 금번 2025-06-01 부 현금 1억.
 *   2019 회차는 앞 부 500만 < 1천만이라 합산하지 않았을 수 있어 입력 행만으로 못 정한다 → 2019 행에 칸이 열리고
 *   ⑧이 차단 → 과세가액 1억(자기 증여만) 입력 → 탈락 회차 없음 · 결정세액 14,550,000.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { fillAndVerify } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

async function addFatherPriorGift(
  page: Page,
  opts: { year: string; month: string; day: string; amount: string; filed?: { taxBase: string; computedTax: string } },
): Promise<void> {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).fill(opts.year);
  await dialog.getByRole("textbox", { name: "월" }).fill(opts.month);
  await dialog.getByRole("textbox", { name: "일" }).fill(opts.day);
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill(opts.amount);
  await amount.press("Tab");
  if (opts.filed) {
    const taxBase = dialog.getByRole("textbox", { name: "과세표준 ⑤" });
    // 자동 채움과 같은 값이면 React가 onChange를 안 불러 「직접 입력」이 안 켜진다 — 먼저 비운다
    await taxBase.click();
    await taxBase.fill("");
    await fillAndVerify(taxBase, opts.filed.taxBase);
    const computedTax = dialog.getByTestId("gift-prior-computed-tax");
    await computedTax.click();
    await computedTax.fill("");
    await fillAndVerify(computedTax, opts.filed.computedTax);
  }
  await closePriorGiftModal(page);
}

test("[E2E-R6-T1] 2019 행 「그 회차 증여세 과세가액」 칸 → 1억 입력 → 결정세액 14,550,000", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2025", month: "6", day: "1" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.getByRole("textbox", { name: "현금 금액" }).fill("100000000");
  await itemDialog.getByRole("button", { name: "닫기" }).click();
  await expect(itemDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await addFatherPriorGift(page, {
    year: "2013", month: "6", day: "1", amount: "5000000",
    filed: { taxBase: "5000000", computedTax: "500000" },
  });
  // 앞 회차가 있어 자동 채움 값은 ⑧이 막는다(기존 게이트) — 신고서 ⑤·⑦을 직접 입력
  await addFatherPriorGift(page, {
    year: "2019", month: "1", day: "1", amount: "100000000",
    filed: { taxBase: "50000000", computedTax: "5000000" },
  });

  // 과세가액 없이 다음 → ⑧이 2019 회차 과세가액을 요구
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/가장 최근 회차\(2019-01-01\)/).first()).toBeVisible();

  const rows = page.locator('[data-testid^="prior-gift-table-row-"]');
  await expect(rows).toHaveCount(2);
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  const field = dialog.getByTestId("gift-prior-round-taxable-value");
  // 2019 값 넣기 전 2013 행 — 아직 탈락 회차 후보라 탈락 회차 확인 칸(역산 공제 < 한도)도 열려 있다
  await rows.filter({ hasText: "2013-06-01" }).click();
  await expect(field).toHaveCount(1);
  await closePriorGiftModal(page);
  // 2019 행 — 칸이 보이고 1억(자기 증여만 = 합산 안 함) 입력
  await rows.filter({ hasText: "2019-01-01" }).click();
  await expect(field).toBeVisible();
  await field.click();
  await fillAndVerify(field, "100000000");
  await closePriorGiftModal(page);
  // 2019 회차가 합산하지 않았으므로 2013은 더 이상 탈락 회차가 아니다 → 2013 행 칸이 닫힌다
  await rows.filter({ hasText: "2013-06-01" }).click();
  await expect(field).toHaveCount(0);
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const resPromise = page.waitForResponse((r) => r.url().includes("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const res = await resPromise;
  const reqBody = res.request().postDataJSON() as { priorGiftsWithin10Years: { giftDate: string; roundGiftTaxableValue?: number }[] };
  const json = (await res.json()) as Record<string, unknown>;
  const result = (json.result ?? json.data ?? json) as { finalTax?: number };
  expect(reqBody.priorGiftsWithin10Years.find((g) => String(g.giftDate).startsWith("2019"))?.roundGiftTaxableValue).toBe(100_000_000);
  expect(result.finalTax).toBe(14_550_000);
  await expect(page.getByText("14,550,000").first()).toBeVisible();
});
