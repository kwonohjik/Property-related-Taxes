/**
 * 장기거주 1세대1주택 기본공제 2,500만원(소득세법 §103① 단서 · 2027.1.1. 이후 양도) — 요건 질문 → 계산 → 결과 고지.
 *
 * 20억/10억 · 2015-01-01 취득 · 거주 10년: 확인하면 산출세액 7,440,000, 답하지 않으면 12,840,000. 대조군은 2026년 양도(질문 없음).
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gotoTransferHoldingsStep } from "./_helpers/transfer-seed";

async function seed(page: Page, transferDate: string) {
  await gotoTransferHoldingsStep(page, {
    houses: [],
    assetOver: {
      addressJibun: "제주특별자치도 제주시 1-1", regionCode: "5011010100", acquisitionDate: "2015-01-01", actualSalePrice: "2000000000", fixedAcquisitionPrice: "1000000000",
      residenceInputMode: "direct", residencePeriodMonthsAsset: "120",
    },
    formOver: {
      transferDate, filingDate: transferDate, contractTotalPrice: "2000000000", isRegulatedArea: false, householdHousingCount: "1",
      householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    },
  });
}
async function calculate(page: Page) {
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await response;
  expect(res.ok()).toBe(true);
  return (await res.json()).data.result;
}

test("요건을 모두 확인하면 2,500만원을 공제한다", async ({ page }) => {
  await seed(page, "2027-06-01");
  for (const id of ["relatedBuyer", "nonResident"]) await page.getByTestId(`long-residence-${id}`).getByText("아니오", { exact: true }).click();
  await expect(page.getByTestId("long-residence-coOwnerSpouse")).toHaveCount(0);
  const r = await calculate(page);
  expect([r.basicDeduction, r.calculatedTax]).toEqual([25_000_000, 7_440_000]);
  await expect(page.getByRole("listitem").filter({ hasText: /연 250만원을 넘는 22,500,000원을 그 주택의 양도소득금액에서 더 뺐습니다/ })).toHaveCount(1);
});

test("답하지 않으면 250만원으로 계산하고 이유를 적는다", async ({ page }) => {
  await seed(page, "2027-06-01");
  const r = await calculate(page);
  expect([r.basicDeduction, r.calculatedTax]).toEqual([2_500_000, 12_840_000]);
  await expect(page.getByRole("listitem").filter({ hasText: /양수인이 특수관계인인지 확인하지 못했습니다/ })).toHaveCount(1);
});

test("비거주자라고 답하면 세액은 거주자 기준임을 질문 카드와 결과가 알린다", async ({ page }) => {
  await seed(page, "2027-06-01");
  await page.getByTestId("long-residence-relatedBuyer").getByText("아니오", { exact: true }).click();
  const note = page.getByTestId("long-residence-non-resident-note");
  await expect(note).toHaveCount(0);
  await page.getByTestId("long-residence-nonResident").getByText("예", { exact: true }).click();
  await expect(note).toContainText("이 세액은 거주자 기준으로 계산한 금액");
  const r = await calculate(page);
  expect([r.basicDeduction, r.calculatedTax]).toEqual([2_500_000, 12_840_000]);
  await expect(page.getByRole("listitem").filter({ hasText: /1세대1주택 비과세도 적용받지 못합니다/ })).toHaveCount(1);
});

test("대조군 — 2026-12-31 양도에는 질문도 고지도 없다", async ({ page }) => {
  await seed(page, "2026-12-31");
  await expect(page.getByTestId("long-residence-relatedBuyer")).toHaveCount(0);
  const r = await calculate(page);
  expect(r.calculatedTax).toBe(12_840_000);
  expect((r.lawChangeNotices ?? []).some((n: { id: string }) => n.id.startsWith("basic_deduction"))).toBe(false);
});
