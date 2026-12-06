/**
 * E2E: 양도세 부담부증여 ④ 「증여재산 평가」 미리보기 — 임대평가 환산율이 양도일(= 증여일)을 따른다.
 *   상증칙 §15의2: 2009.4.22. 이전 증여 100분의 18 · 2009.4.23. 이후 100분의 12.
 *   보증금 2억 + 연 임대료 3,600만 → 18% 400,000,000 / 12% 500,000,000 (엔진 `computeSangjeungbeopValuation`과 같은 값)
 */
import { test, expect, type Page } from "@playwright/test";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

const SEED_ASSET = {
  ...makeDefaultAsset(1),
  addressJibun: "서울 강남구 테스트동 1-1",
  assetKind: "housing" as const,
  transferType: "burdened_gift" as const,
  bgValuationMode: "sangjeungbeop_standard" as const,
  bgDonorRelation: "lineal_descendant" as const,
  acquisitionCause: "purchase" as const,
  acquisitionDate: "2000-03-01",
  standardPriceAtTransfer: "300000000",
  standardPriceAtAcq: "100000000",
  bgLendingDepositTotal: "200000000",
  bgMortgageDebtAmount: "0",
  bgAnnualRentTotal: "36000000",
};

async function seed(page: Page, transferDate: string) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    {
      state: {
        formData: {
          assets: [SEED_ASSET],
          transferDate,
          filingDate: transferDate.replace(/-\d\d$/, "-30"),
          householdHousingCount: "2",
          isRegulatedArea: false,
          wasRegulatedAtAcquisition: false,
          isUnregistered: false,
        },
        pendingMigration: false,
      },
      version: 0,
    },
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await expandAssetSection(page, 2);
}

const rentalLine = (page: Page) => page.locator('[data-asset-card-index="0"]').getByText(/^임대평가:/);

test("2009.4.1. 양도(증여) — 임대평가 400,000,000원 (18%)", async ({ page }) => {
  await seed(page, "2009-04-01");
  await expect(rentalLine(page)).toContainText("400,000,000원");
});

test("2009.4.23. 양도(증여) — 임대평가 500,000,000원 (12%)", async ({ page }) => {
  await seed(page, "2009-04-23");
  await expect(rentalLine(page)).toContainText("500,000,000원");
});
