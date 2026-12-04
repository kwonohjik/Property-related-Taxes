import { test, expect, type Page } from "@playwright/test";
import { fillListingFacts } from "./_helpers/listing-gain-facts";

/**
 * E2E: §41의3·§41의5 요건 판정 S1 — 상장일·시장 입력 → request body → 결과 요건 판정표.
 * 계획서: docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md
 */
async function openListing(page: Page) {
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
}

test.describe("§41의3 요건 판정 S1", () => {
  test("LJ-1 유가증권시장 5년 이내 → 7억 · 판정표 · 정산기준일 2023-09-01 · body 전송", async ({ page }) => {
    await openListing(page);
    await fillListingFacts(page, { event: ["2023", "6", "1"], market: "kospi" });
    await expect(page.getByTestId("lg-settlement-date-echo")).toContainText("2023-09-01");
    await page.getByTestId("deemed-detail-confirm").click();
    const request = page.waitForRequest((r) => r.url().includes("/api/calc/") && r.method() === "POST");
    await page.getByTestId("deemed-calc-btn").click();
    expect((await request).postDataJSON()).toMatchObject({
      type: "listing_gain",
      acquisitionDate: "2020-03-15",
      eventDate: "2023-06-01",
      listedMarket: "kospi",
    });
    await expect(page.getByTestId("deemed-result-value")).toContainText("700,000,000");
    await expect(page.getByTestId("lg-judge-period")).toContainText("충족");
    await expect(page.getByTestId("lg-judge-settlement")).toContainText("2023-09-01");
    await expect(page.getByTestId("lg-judge-filing")).toContainText("§68① 단서");
  });

  test("LJ-2 코넥스 → 증여세 미적용 · 시장 불충족", async ({ page }) => {
    await openListing(page);
    await fillListingFacts(page, { event: ["2023", "6", "1"], market: "konex" });
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-exclusion")).toContainText("코넥스시장");
    await expect(page.getByTestId("lg-judge-market")).toContainText("불충족");
  });
});
