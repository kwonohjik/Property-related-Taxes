import { test, expect, type Page } from "@playwright/test";
import { fillListingFacts } from "./_helpers/listing-gain-facts";

/**
 * E2E: §41의3 상장이익 — §63③ 단서 할증 배제 사유 구분(중소·결손 / 중견) × 정산기준일.
 * 중견기업 할증 제외는 정산기준일 2023.1.1. 이후분부터(상증법 법률 제19195호 부칙 §2).
 * 상장일 2022-09-30 → 정산기준일 2022-12-31 · 시료 50,000 · 10,000 · 5,000 · 20,000주 → 할증 없음 7억 · 20% 9억.
 */
async function openListingWithExempt(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-listing_gain").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const gd = dialog.getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2020");
  await gd.getByLabel("월").fill("3");
  await gd.getByLabel("일", { exact: true }).fill("15");
  await dialog.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("50000");
  await dialog.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("10000");
  await dialog.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("5000");
  await dialog.getByPlaceholder("증여·유상취득 주식수").fill("20000");
  await fillListingFacts(page, { event: ["2022", "9", "30"], market: "kospi" });
  await expect(page.getByTestId("lg-settlement-date-echo")).toContainText("2022-12-31");
  await dialog.getByTestId("lg-major-shareholder-toggle").click();
  await dialog.getByTestId("lg-surcharge-exempt-toggle").click();
  return dialog;
}

test.describe("§41의3 할증 배제 사유 구분", () => {
  test("LX-1 중견기업 · 정산기준일 2022-12-31 → 20% 가산 9억 · 2023.1.1. 고지 · body 전송", async ({ page }) => {
    const dialog = await openListingWithExempt(page);
    await dialog.getByTestId("lg-surcharge-exempt-kind-mid-sized").click();
    await page.getByTestId("deemed-detail-confirm").click();
    const request = page.waitForRequest((r) => r.url().includes("/api/calc/") && r.method() === "POST");
    await page.getByTestId("deemed-calc-btn").click();
    expect((await request).postDataJSON()).toMatchObject({
      type: "listing_gain",
      isMajorShareholder: true,
      isSurchargeExemptEntity: true,
      surchargeExemptKind: "mid_sized",
    });
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await expect(page.getByText("중견기업 할증 제외는 정산기준일 2023.1.1. 이후분부터 적용").first()).toBeVisible();
  });

  test("LX-2 중소기업·결손법인 · 같은 정산기준일 → 할증 없음 7억", async ({ page }) => {
    const dialog = await openListingWithExempt(page);
    await dialog.getByTestId("lg-surcharge-exempt-kind-sme-or-loss").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("700,000,000");
  });
});
