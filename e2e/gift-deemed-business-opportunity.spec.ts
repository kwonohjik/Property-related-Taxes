import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 증여로 보는 경우 — §45의4 사업기회 제공(당초 증여의제이익).
 * 손계산: 이익 10억 × 40% = 4억 − 법인세 상당액(2억 × 10억/20억 = 1억) = 3억 → ÷12 × 12 × 3 = 9억.
 */

async function fillBase(page: Page, date: [string, string, string]) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-business_opportunity").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill(date[0]);
  await giftDate.getByLabel("월").fill(date[1]);
  await giftDate.getByLabel("일", { exact: true }).fill(date[2]);
  for (const id of ["bo-provider-related", "bo-provision-method"]) {
    const sw = dialog.getByTestId(id).getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
  }
  await dialog.getByTestId("bo-division-profit").fill("1000000000");
  await dialog.getByTestId("bo-group-ratio").fill("40");
  await dialog.getByTestId("bo-donee-ratio").fill("40");
  await dialog.getByTestId("bo-corp-tax-computed").fill("200000000");
  await dialog.getByTestId("bo-corp-tax-credits").fill("0");
  await dialog.getByTestId("bo-corp-income").fill("2000000000");
  await page.getByTestId("deemed-detail-confirm").click();
}

test.describe("증여로 보는 경우 — §45의4 사업기회 제공", () => {
  test("이익 10억·지분 40%·법인세 상당액 1억·12개월 → 9억 + 산출근거", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await expect(page.getByTestId("bo-r-share-profit")).toContainText("400,000,000");
    await expect(page.getByTestId("bo-r-corp-tax")).toContainText("100,000,000");
  });

  test("개시사업연도 2016.1.1.~12.31.(2016 시행본 구간) → 현행과 같은 9억", async ({ page }) => {
    await fillBase(page, ["2016", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
  });

  test("개시사업연도 종료일 2016.6.30.(2016.1.1. 전 시작) → 계산하지 않음(시기 차단)", async ({ page }) => {
    await fillBase(page, ["2016", "06", "30"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-detail-dialog")).toBeVisible();
    await expect(page.getByTestId("deemed-detail-error")).toContainText("계산하지 않습니다");
  });
});
