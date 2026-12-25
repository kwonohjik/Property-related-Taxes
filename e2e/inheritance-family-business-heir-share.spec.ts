/**
 * E2E: 가업상속공제 — 가업상속인을 골라야 계산되고, 그 사람이 받은 몫만 공제한다 (상증령 §15⑤)
 * 이력 「수정」 경로로 폼을 채운다.
 */
import { expect, test } from "@playwright/test";

const E = 100_000_000;
const heirs = ["갑", "을"].map((name) => ({ id: name, relation: "child", name, birthDate: "1980-01-01", gender: "male" }));
const FORM = {
  deathDate: "2026-06-01",
  heirs,
  estateItems: [
    { id: "공장", category: "real_estate_building", name: "공장", marketValue: 200 * E, familyBusinessCategory: "business_real_estate" },
    { id: "현금", category: "cash", name: "현금", marketValue: 20 * E, heirAllocations: [{ heirId: "을", amount: 20 * E }] },
  ],
  deductionChecklistOverrides: { familyBusiness: true },
  familyBusiness: {
    businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true, decedentCEORequirementMet: true,
    heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: false,
    heirEngagementStartDate: "2015-01-01", heirOfficerAppointDate: "2020-01-01", heirCEOAppointDate: "2023-01-01",
    unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false,
  },
};

test("가업상속인 미지정 → 차단 → 고르면 법정상속분만 공제하고 기준을 알린다", async ({ page }) => {
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("fbSeeded")) {
      sessionStorage.setItem("fbSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, FORM);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 }); // 이력이 폼에 들어온 뒤
  await page.getByTestId("step-circle-4").click();
  await expect(page.getByTestId("fb-heir-selector")).toBeVisible();
  await expect(page.getByText("가업상속인을 고르지 않음")).toBeVisible();

  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  await expect(page.getByTestId("inheritance-step-error")).toContainText("가업상속인을 고르세요");

  await page.getByTestId("fb-heir-selector").getByRole("radio", { name: /갑/ }).click();
  await expect(page.getByText("입력한 요건 충족")).toBeVisible();
  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  await expect(page.getByText(/가업상속인의 법정상속분만 가업상속 재산가액에 넣었습니다/).first()).toBeVisible();
  await expect(page.getByText("5,128,875,000").first()).toBeVisible();
});
