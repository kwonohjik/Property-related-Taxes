/**
 * E2E: 2016년 상속의 가업상속공제 — 중견기업은 「규모의 확대 등」을 확인해야 공제한다 (상증법 §18②1).
 * 추가 가업은 기업 규모와 그 규모의 금액(자산총액·직전 사업연도 매출액)을 넣기 전에는 계산을 막는다. 이력 「수정」 경로로 폼을 채운다.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const E = 100_000_000;
const TITLE = /규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업/;
const factory = (id: string, value: number) =>
  ({ id, category: "real_estate_building", name: id, marketValue: value, familyBusinessCategory: "business_real_estate" });
const form = (estateItems: unknown[], familyBusiness: Record<string, unknown>) => ({
  deathDate: "2016-06-01",
  heirs: [{ id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" }],
  estateItems,
  deductionChecklistOverrides: { familyBusiness: true },
  familyBusiness: {
    businessType: "individual", operatingYears: 25, enterpriseSize: "medium", priorYearRevenue: 2000 * E, isEligibleIndustry: true,
    decedentCEORequirementMet: true, heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false,
    heirCEOWithinTwoYears: false, heirEngagementStartDate: "2000-01-01", heirOfficerAppointDate: "2016-07-01",
    heirCEOAppointDate: "2017-06-01", unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false,
    ...familyBusiness,
  },
});

async function open(page: Page, seed: unknown) {
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("fbScaleSeeded")) {
      sessionStorage.setItem("fbScaleSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, seed);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("step-circle-4").click();
  await openDeductionGroup(page);
}

async function openDeductionGroup(page: Page) {
  const group = page.getByTestId("step4-group-deduction");
  await expect(group).toBeVisible();
  if ((await group.getAttribute("data-open")) !== "true") await group.locator("button[aria-expanded]").first().click();
  await expect(group).toHaveAttribute("data-open", "true");
}

async function calculate(page: Page) {
  const request = page.waitForRequest("**/api/calc/inheritance");
  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  const body = (await request).postDataJSON();
  await expect(page.getByTestId("deduction-breakdown-section")).toBeVisible({ timeout: 30_000 });
  return body;
}

const breakdown = (page: Page) => page.getByTestId("deduction-breakdown-section");
const back = async (page: Page) => {
  await page.getByRole("button", { name: "바로 앞 단계로 돌아가기" }).first().click();
  await openDeductionGroup(page);
};

test("단일 가업 — 끄면 공제 0과 이유, 켜면 공제", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, form([factory("공장", 100 * E), { id: "현금", category: "cash", name: "현금", marketValue: 50 * E }], {}));
  await expect(page.getByRole("switch", { name: TITLE })).toHaveAttribute("aria-checked", "false");

  const off = await calculate(page);
  expect(off.deductionInput.familyBusiness.scaleUpFromSmeConfirmed).toBeUndefined();
  await expect(breakdown(page)).toContainText("인지 확인되지 않음");
  await expect(page.getByText("6,108,750,000").first()).toBeVisible();

  await back(page);
  await page.getByRole("switch", { name: TITLE }).click();
  await expect(page.getByRole("switch", { name: TITLE })).toHaveAttribute("aria-checked", "true");
  const on = await calculate(page);
  expect(on.deductionInput.familyBusiness.scaleUpFromSmeConfirmed).toBe(true);
  await expect(breakdown(page)).not.toContainText("인지 확인되지 않음");
  await expect(page.getByText("1,608,750,000").first()).toBeVisible();
});

test("추가 가업 — 규모를 골라야 계산되고, 확인하지 않은 주 가업만 빠진다", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, form(
    [factory("공장", 100 * E), factory("제2공장", 300 * E), { id: "현금", category: "cash", name: "현금", marketValue: 50 * E }],
    { operatingYears: 12, additionalFamilyBusinesses: [{
      operatingYears: 25, businessValue: 0, estateItemIds: ["제2공장"], businessType: "individual", isEligibleIndustry: true,
      decedentCEORequirementMet: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true,
    }] },
  ));
  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  await expect(page.getByTestId("inheritance-step-error")).toContainText("추가 가업 1 — 기업 규모");

  await page.getByTestId("fb-additional-size-0").getByRole("radio", { name: "중소기업" }).click();
  await page.getByTestId("fb-additional-size-0").getByRole("textbox", { name: "이 가업의 자산총액 (원)" }).fill(String(1000 * E));
  await expect(page.getByTestId("fb-main-excluded-note")).toBeVisible();

  const body = await calculate(page);
  expect(body.deductionInput.familyBusiness.additionalFamilyBusinesses[0].enterpriseSize).toBe("sme");
  const excluded = page.getByTestId("fb-excluded-businesses");
  await expect(excluded).toContainText("주 가업");
  await expect(breakdown(page)).toContainText("30,000,000,000");
  await expect(page.getByText("6,108,750,000").first()).toBeVisible();

  await back(page);
  await page.getByTestId("fb-additional-size-0").getByRole("radio", { name: "중견기업" }).click();
  await page.getByTestId("fb-additional-size-0").getByRole("textbox", { name: "이 가업의 직전 사업연도 매출액 (원)" }).fill(String(2000 * E));
  await page.getByTestId("fb-additional-size-0").getByRole("switch", { name: TITLE }).click();
  const group = page.getByTestId("step4-group-deduction");
  await group.getByRole("switch", { name: TITLE }).first().click();
  const all = await calculate(page);
  expect(all.deductionInput.familyBusiness.additionalFamilyBusinesses[0]).toMatchObject({ enterpriseSize: "medium", scaleUpFromSmeConfirmed: true });
  expect(all.deductionInput.familyBusiness.scaleUpFromSmeConfirmed).toBe(true);
  await expect(page.getByText("1,608,750,000").first()).toBeVisible();
});
