/**
 * E2E: 증여세 §58① 단서 — 부과제척기간 만료로 부과되지 아니한 사전증여 회차 세액은 납부세액공제 안 함(합산은 유지)
 *
 * [E2E-TB-1] 2024-06-01 부 → 현금 2억 + 사전증여 2014-06-01 부 1억(⑤·⑦ 자동 채움 5천만·500만)
 *   만료 표시 → request body priorGiftsWithin10Years[0].giftTaxTimeBarred === true(④·⑬) ·
 *   별지 제10호 ㊷ 기납부세액에 5,000,000이 없음 · 합산 과세표준 ㉞은 2.5억 그대로 · 단서 안내
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

test("[E2E-TB-1] 만료 표시한 2014 회차 — 합산은 그대로, 기납부세액 공제 0", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.getByRole("textbox", { name: "현금 금액" }).fill("200000000");
  await itemDialog.getByRole("button", { name: "닫기" }).click();
  await expect(itemDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).fill("2014");
  await dialog.getByRole("textbox", { name: "월" }).fill("6");
  await dialog.getByRole("textbox", { name: "일" }).fill("1");
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill("100000000");
  await amount.press("Tab");
  await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("5,000,000");
  const toggle = dialog.getByTestId("gift-prior-time-barred-toggle").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  const reqPromise = page.waitForRequest((req) => req.url().includes("/api/calc/gift") && req.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const body = (await reqPromise).postDataJSON() as { priorGiftsWithin10Years: { giftTaxTimeBarred?: boolean }[] };
  expect(body.priorGiftsWithin10Years[0].giftTaxTimeBarred).toBe(true);

  await expect(page.locator('[data-testid="besshi10-0-㉞"]')).toContainText("250,000,000");
  await expect(page.locator('[data-testid="besshi10-0-㊷"]')).toBeVisible();
  await expect(page.locator('[data-testid="besshi10-0-㊷"]')).not.toContainText("5,000,000");
  await expect(page.getByText(/2014-06-01 — 증여세 부과제척기간 만료로 부과되지 아니한 회차/).first()).toBeVisible();
});

test("[E2E-TB-2] 합산배제증여재산만 있는 신고 — 만료된 앞 증여에 세금이 붙지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  // 결정세액 232,800,000 = 앞 증여가 없을 때와 같다(수정 전 291,000,000)
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2024-03-15", donor: "father",
      giftItems: [{ id: "x", category: "cash", name: "합산배제 이익", marketValue: 1_000_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" }],
      priorGifts: [{ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 400_000_000, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0, giftTaxTimeBarred: true }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; priorGiftsNotAggregated?: boolean } };
  expect([result.finalTax, result.priorGiftsNotAggregated]).toEqual([232_800_000, true]);

  await expect(page.getByTestId("gift-result-prior-excluded-0")).toHaveText("이번 증여에 합산할 재산 없음 · 합산 제외");
  await expect(page.getByTestId("filing-form-10-empty-notice")).toBeVisible();
  await expect(page.getByText(/앞 증여 1건을 과세가액에 가산하지 않았습니다/).first()).toBeAttached();
});

test("[E2E-TB-3] 인수채무가 증여재산가액과 같은 신고 — 증여가 아니므로 앞 증여를 합산하지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  // 증여세 0원(수정 전에는 만료된 앞 증여만으로 58,200,000)
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2024-03-15", donor: "father",
      giftItems: [{ id: "x", category: "cash", name: "현금", marketValue: 300_000_000, assumedDebtForGift: 300_000_000 }],
      priorGifts: [{ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 400_000_000, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0, giftTaxTimeBarred: true }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; aggregatedGiftValue: number } };
  expect([result.finalTax, result.aggregatedGiftValue]).toEqual([0, 0]);

  await expect(page.getByTestId("gift-result-prior-excluded-0")).toBeVisible();
  await expect(page.locator('[data-testid="besshi10-0-㉓"]')).not.toContainText("400,000,000");
  await expect(page.getByText(/인수한 채무가 증여재산가액 이상이라 이번에 증여받은 재산이 없어/).first()).toBeAttached();
});

test("[E2E-TB-4] 전액 비과세 신고 — 과세할 재산이 없으므로 앞 증여를 합산하지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  // 증여세 0원(수정 전에는 만료된 앞 증여만으로 58,200,000)
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2024-03-15", donor: "father",
      giftItems: [{ id: "x", category: "cash", name: "현금", marketValue: 300_000_000 }],
      exemptionItems: [{ ruleId: "gift_disabled_trust", claimedAmount: 300_000_000 }],
      priorGifts: [{ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 400_000_000, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0, giftTaxTimeBarred: true }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; aggregatedGiftValue: number } };
  expect([result.finalTax, result.aggregatedGiftValue]).toEqual([0, 0]);

  await expect(page.getByTestId("gift-result-prior-excluded-0")).toHaveText("이번 증여에 합산할 재산 없음 · 합산 제외");
  await expect(page.locator('[data-testid="besshi10-0-㉓"]')).not.toContainText("400,000,000");
  await expect(page.getByText(/비과세·과세가액 불산입 금액을 빼면 과세할 금액이 없어/).first()).toBeAttached();
});

test("[E2E-TB-5] 특정법인 증여의제 한도(§45의5②) — 합산하지 않는 앞 증여(다른 증여자)만 있으면 그대로 적용한다", async ({ page }) => {
  test.setTimeout(120_000);
  // 교재 사례2: 결정세액 183,330,000(수정 전에는 한도가 빠져 387,612,000)
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2026-03-02", donor: "father",
      giftItems: [{ id: "x", category: "other", name: "특정법인 거래이익", marketValue: 1_449_000_000, deemedGiftTaxCap: { limitAmount: 189_000_000, basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 } } }],
      priorGifts: [{ giftDate: "2020-05-01", donor: "spouse", isHeir: true, giftAmount: 100_000_000, giftTaxBase: 0, computedTax: 0, giftTaxPaid: 0 }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; computedTax: number } };
  expect([result.computedTax, result.finalTax]).toEqual([189_000_000, 183_330_000]);
  await expect(page.getByTestId("gift-result-prior-excluded-0")).toHaveText("다른 증여자 · 합산 제외");
});

test("[E2E-TB-6] 특정법인 한도(§45의5②)가 걸린 조부모 증여 — 한도를 먼저 적용하고 그 산출세액에 할증을 더한다", async ({ page }) => {
  test.setTimeout(120_000);
  // 한도 540,000,000 − 351,000,000 = 189,000,000 → 할증 30% 56,700,000(수정 전 ㊱ 351,000,000 · ㊲ 0)
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2026-03-02", donor: "grandparent",
      giftItems: [{ id: "x", category: "other", name: "특정법인 거래이익", marketValue: 1_449_000_000, deemedGiftTaxCap: { limitAmount: 189_000_000, basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 }, directGift: { value: 1_800_000_000, corpTaxShare: 351_000_000 } } }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("grandparent");
  await nextSteps(page, 3);
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  await expect(page.locator('[data-testid="besshi10-0-㊱"]')).toContainText("189,000,000");
  await expect(page.locator('[data-testid="besshi10-0-㊲"]')).toContainText("56,700,000");
  await expect(page.locator('[data-testid="besshi10-0-㊳"]')).toContainText("245,700,000");
  await expect(page.locator('[data-testid="besshi10-0-㊿"]')).toContainText("238,329,000");
});

const CORP_ITEM = { id: "x", category: "other", name: "특정법인 거래이익", marketValue: 1_449_000_000, deemedGiftTaxCap: { limitAmount: 189_000_000, basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 } } };
const STARTUP_FORM = { giftDate: "2026-03-02", donor: "father", specialTreatment: "startup", startupInvestmentCompleted: true, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" };

test("[E2E-TB-7] 특정법인 이익 1건에 창업자금 특례를 고르면 까닭을 보이고 계산을 막는다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript((f) => sessionStorage.setItem("giftTaxResumeInput", JSON.stringify(f)), { ...STARTUP_FORM, giftItems: [CORP_ITEM] });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  await expect(page.getByText(/창업에 직접 쓰는 자금이 아니어서 창업자금 과세특례 대상으로 보지 않습니다/).first()).toBeVisible();
  let called = false;
  page.on("request", (r) => { if (r.url().endsWith("/api/calc/gift")) called = true; });
  await page.getByRole("button", { name: /계산하기/ }).first().click();
  await expect(page.getByText(/특례 귀속 불가 재산 1개/).first()).toBeVisible();
  expect(called).toBe(false);
});

test("[E2E-TB-8] 현금만 창업자금 특례 + 특정법인 이익은 일반 — 일반분에 한도를 적용한다", async ({ page }) => {
  test.setTimeout(120_000);
  // 특례분 50,000,000 + 일반분 183,330,000(수정 전 합계 437,612,000)
  await page.addInitScript((f) => sessionStorage.setItem("giftTaxResumeInput", JSON.stringify(f)), {
    ...STARTUP_FORM,
    giftItems: [
      { id: "f", category: "cash", name: "창업자금", marketValue: 1_000_000_000, isSpecialTreatmentAsset: true },
      { ...CORP_ITEM, isSpecialTreatmentAsset: false },
    ],
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  await expect(page.getByText("특례 대상 아님")).toHaveCount(1);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; ordinaryStreamTax: number } };
  expect([result.finalTax, result.ordinaryStreamTax]).toEqual([233_330_000, 183_330_000]);
  await expect(page.locator('[data-testid="besshi10-0-㊳"]')).toContainText("189,000,000");
});

test("[E2E-TB-9] 특정법인 이익 + 합산하는 앞 증여 1억 — 앞 증여를 더한 한도를 적용한다", async ({ page }) => {
  test.setTimeout(120_000);
  // 교재 사례2에 앞 증여를 더한 신고(수정 전에는 한도가 빠져 421,562,000)
  await page.addInitScript((item) => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2026-03-02", donor: "father", giftItems: [item],
      priorGifts: [{ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 0 }],
    }));
  }, { ...CORP_ITEM, deemedGiftTaxCap: { ...CORP_ITEM.deemedGiftTaxCap, directGift: { value: 1_800_000_000, corpTaxShare: 351_000_000 } } });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 3);
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number; computedTax: number } };
  expect([result.computedTax, result.finalTax]).toEqual([229_000_000, 217_280_000]);
  await expect(page.locator('[data-testid="besshi10-0-㊳"]')).toContainText("229,000,000");
  await expect(page.locator('[data-testid="besshi10-0-㊿"]')).toContainText("217,280,000");
});
