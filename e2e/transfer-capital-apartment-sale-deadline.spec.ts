/**
 * §97의2① 양도기한 — 폼 → 계산 → 결과 (2027.1.1. 시행: 2031.12.31., 수도권 소재 아파트 2029.12.31.)
 *
 * worktree 실행: E2E_PORT=3972 npx playwright test e2e/transfer-capital-apartment-sale-deadline.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoTransferHoldingsStep, otherHouse } from "./_helpers/transfer-seed";
import { expandReductionCategory } from "./_helpers/expandReductionCategory";
import { getReductionDefault } from "../components/calc/transfer/UnifiedReductionPanel-defaults";

const REDUCTION = {
  ...getReductionDefault("rental_97_2"),
  registrationDate: "2000-07-01",
  rentalStartDate: "2000-07-01",
  isTaxRegistered: true,
  rentIncreaseViolationMode: "none",
  hasVacancyOverGrace: false,
  rental972Type: "construction",
  isNationalHousing: true,
  hasNewRentalPlus2Units: true,
};

async function run(page: Page, answer: "yes" | "no") {
  await gotoTransferHoldingsStep(page, {
    houses: [otherHouse("h2", "2010-01-01")],
    assetOver: { acquisitionDate: "2000-06-01", reductions: [REDUCTION] },
    formOver: { transferDate: "2030-07-03", filingDate: "2030-09-30" },
  });
  await page.getByRole("button", { name: "감면·공제" }).first().click();
  await expandReductionCategory(page, /장기임대주택/);
  await page.locator(`input[name="isCapitalAreaApartment_rental_97_2"][value="${answer}"]`).check({ force: true });
  await page.getByRole("button", { name: "가산세" }).first().click();
  const rp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await rp;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  expect(resp.request().postData()).toContain(`"isCapitalAreaApartment":${answer === "yes"}`);
  const body = (await resp.json()) as { data: { result: { rental97TaxDetail: { isEligible: boolean } } } };
  return body.data.result.rental97TaxDetail;
}

test("2030-07-03 양도 · 수도권 소재 아파트 → 적용 불가 사유 표시", async ({ page }) => {
  test.setTimeout(90_000);
  expect((await run(page, "yes")).isEligible).toBe(false);
  await expect(page.getByText(/수도권에 소재하는 아파트는 2029\.12\.31\.까지 양도해야/).first()).toBeVisible();
});

test("2030-07-03 양도 · 수도권 소재 아파트 아님 → 면제 적용", async ({ page }) => {
  test.setTimeout(90_000);
  expect((await run(page, "no")).isEligible).toBe(true);
});
