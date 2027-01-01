/**
 * 주식 리뷰 묶음 F — 합산 입력(ST-03) · 포괄적 교환·이전(ST-05)
 * 설계: docs/02-design/features/stock-review-medium-F.design.md
 */
import { expect, test, type Page } from "@playwright/test";
import { chooseAcqPerShare } from "./_helpers/stock-acq-input-mode";
import { fillByLabel, fillCombinedHolding, gotoStockTransferTax } from "./_helpers/stock-item-fill";

async function fillBasics(page: Page, market: "비상장" | "코스피", name: string) {
  await page.getByPlaceholder("종목명을 입력하세요").fill(name);
  await page.getByRole("radio", { name: market }).first().click();
  const y = page.locator('input[type="text"][aria-label="연도"]');
  const m = page.locator('input[type="text"][aria-label="월"]');
  const d = page.locator('input[type="text"][aria-label="일"]');
  await y.nth(0).fill("2021");
  await m.nth(0).fill("01");
  await d.nth(0).fill("02");
  await y.nth(1).fill("2026");
  await m.nth(1).fill("03");
  await d.nth(1).fill("16");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "양도 주식수" }).locator("input").first().fill("1000");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "발행주식 총수" }).locator("input").first().fill("10000000");
}

test("F-1: 비상장 — 토글 없이 합산 칸을 묻고, 비우면 다음 단계로 가지 못한다", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
  await fillBasics(page, "비상장", "예제비상장F");

  await expect(page.getByTestId("aggregated-holding-inputs")).toBeVisible();
  await expect(page.getByRole("switch", { name: /최대주주그룹 여부/ })).toHaveCount(0);

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/합산 지분율\(본인 포함\)을 입력하세요/).first()).toBeVisible();

  await fillCombinedHolding(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
});

test("F-2: 코스피 비대주주 장외 — 포괄적 교환·이전을 켜면 과세 제외", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
  await fillBasics(page, "코스피", "예제교환F");

  await page.getByRole("switch", { name: /거래소 장내 거래/ }).click();
  await page.getByRole("switch", { name: /주식의 포괄적 교환·이전/ }).click();

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "50000000");
  await chooseAcqPerShare(page);
  await fillByLabel(page, "1주당 취득가액", "30000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2026");
  await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
  await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("31");

  const response = page.waitForResponse(
    (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.request().postDataJSON()).toMatchObject({ isComprehensiveShareExchange: true });
  await expect(page.getByText(/주식의 포괄적 교환·이전 과세 제외/).first()).toBeVisible({ timeout: 20_000 });
});
