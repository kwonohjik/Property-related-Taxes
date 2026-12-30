/**
 * E2E: 양도세 계산기 부담부증여 — 받는 사람의 세대를 답하지 않으면 자산 카드로 돌려보내고, 「같은 세대」면 일시적 2주택 비과세를
 * 적용하지 않는다. 세액은 `__tests__/api/donee-same-household-155.route.anchor.test.ts`가 고정한다.
 */
import { test, expect } from "@playwright/test";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

const asset = {
  ...makeDefaultAsset(1), addressJibun: "충청남도 서산시 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
  bgLendingDepositTotal: "600000000", bgMortgageDebtAmount: "0", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "400000000",
  residenceInputMode: "direct", residencePeriodMonthsAsset: "36",
};
const other = {
  id: "h2", acquisitionDate: "2024-01-01", region: "non_capital", officialPrice: "500000000", isInherited: false, isLongTermRental: false,
  isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general",
};

test("[TBSH-1] 답이 없으면 막고 · 같은 세대면 과세 + 이유", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), {
    state: {
      formData: {
        assets: [asset], houses: [other], presaleRights: [], transferDate: "2025-06-01", filingDate: "2025-08-31", contractTotalPrice: "600000000",
        householdHousingCount: "2", isOneHousehold: true, residencePeriodMonths: "36", householdNoPresaleRightsConfirmed: true,
      },
      pendingMigration: false,
    },
    version: 0,
  });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const question = page.locator('[data-asset-card-index="0"]').getByTestId("donee-same-household");
  await expandAssetSection(page, 2);
  await expect(question).toBeVisible();

  const steps = async () => {
    for (const s of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: s }).first().click();
  };
  await steps();
  await page.getByRole("button", { name: /계산하기/ }).click();
  await expect(page.getByText(/받는 사람이 증여자와 같은 세대인지 선택하세요/).first()).toBeVisible();

  await question.getByText("같은 세대", { exact: true }).click();
  await steps();
  const rp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await rp;
  expect(res.status(), await res.text()).toBe(200);
  expect((await res.json()).data.result.isExempt).toBe(false);
  await expect(page.getByText(/수증자가 증여자와 같은 세대라 일시적 2주택/).first()).toBeVisible();
});
