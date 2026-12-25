/**
 * E2E: 증여세 과소신고 — 신고세액공제는 신고한 과세표준분에만 (상증법 §69② · 상증령 §65의2)
 *
 * [E2E-GRB-1] 2024-03-15 부 → 현금 6억 + 앞 증여 2020-05-01 부 4억(⑤·⑦ 자동 채움 3.5억·6천만)을 이번 신고서에 합산하지 않음
 *   신고한 과세표준을 비우면 4단계에서 막히고, 넣으면 요청 본문에 실린다(④·⑬).
 *   결정 과세표준 9.5억 · 산출 225,000,000 · 신고 6억 → 142,105,263 × 3% = 4,263,157(합산했다고 두면 2,463,157)
 *   결정세액 160,736,843 · 가산세 (160,736,843 − 116,400,000) × 10% = 4,433,684
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

test("[E2E-GRB-1] 신고서에 합산하지 않은 앞 증여 — 신고분에만 공제하고 기납부세액은 빼지 않는다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "3", day: "15" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.getByRole("textbox", { name: "현금 금액" }).fill("600000000");
  await itemDialog.getByRole("button", { name: "닫기" }).click();
  await expect(itemDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await fillDateAndVerify(page, { year: "2020", month: "5", day: "1" }, { scope: dialog });
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill("400000000");
  await amount.press("Tab");
  await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("60,000,000");
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  await page.getByRole("switch", { name: /과소신고/ }).click();
  await page.getByRole("textbox", { name: "당초 신고세액" }).fill("116400000");
  await page.getByRole("button", { name: /계산하기/ }).click();
  await expect(page.getByText(/신고한 과세표준을 입력하세요/).first()).toBeVisible();

  await page.getByTestId("gift-reported-tax-base").fill("600000000");
  const omitted = page.getByTestId("gift-omitted-prior-0").getByRole("switch");
  await omitted.click();
  await expect(omitted).toHaveAttribute("aria-checked", "true");

  const reqP = page.waitForRequest((r) => r.url().endsWith("/api/calc/gift") && r.method() === "POST");
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", resultText: /증여세 총 납부세액/, timeout: 60_000 }); // 가산세가 있으면 제목이 바뀐다
  const body = (await reqP).postDataJSON() as { creditInput: { reportedTaxBase?: number }; priorGiftsWithin10Years: { filedGiftTaxBase?: number }[] };
  expect(body.creditInput.reportedTaxBase).toBe(600_000_000);
  expect(body.priorGiftsWithin10Years[0].filedGiftTaxBase).toBe(0);
  const { result } = (await (await respP).json()) as { result: { taxBase: number; finalTax: number; underreportPenalty: number; creditDetail: { filingCredit: number } } };
  expect([result.taxBase, result.creditDetail.filingCredit, result.finalTax, result.underreportPenalty]).toEqual([950_000_000, 4_263_157, 160_736_843, 4_433_684]);

  // 화면 — 별지 ㊹ · 산출근거 · 주의 사항
  await expect(page.locator('[data-testid="besshi10-0-㊹"]')).toContainText("4,263,157");
  await page.getByRole("button", { name: /신고세액공제 \(3%\)/ }).first().click();
  await expect(page.getByTestId("filing-credit-reported-formula")).toContainText("142,105,263");
  await expect(page.getByText(/이 비율 산식을 받지 않은 증여세 재결/).first()).toBeAttached();
});
