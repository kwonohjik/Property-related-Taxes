/**
 * E2E: 집합투자증권 평가 (상증령 §58③) — 금융재산 카드 「집합투자증권」
 *
 * 평가액 = 기준가격 × 보유 좌수 ÷ 기준가격 단위, 원천징수세액 차감 없음 (서일46014-10330)
 *   1,000좌당 1,234.56원 × 10,000,000좌 = 12,345,600원
 *
 * 확인: 카드 전환(§63④ 칸 사라짐) → 미리보기 → 계산 요청 body(⑬) → 결과 평가방법·평가액
 * 정책: [[feedback_browser_verify_with_playwright]]
 */

import { test, expect } from "@playwright/test";
import { addHeir, fillDateAndVerify, calcAndWaitResult, nextSteps } from "./_helpers/tax-flow";

test.describe("집합투자증권 §58③", () => {
  test("FUND-1 1,000좌당 1,234.56원 × 1천만 좌 → 12,345,600", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByText("예금·펀드·채권·공제금").first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    // 종류 미선택 = 예금 → §63④ 평가 방법 칸
    await expect(dialog.getByTestId(/savings-valuation-mode-/)).toBeVisible();
    await dialog.getByText("집합투자증권 (펀드·ETF 등)").click();
    await expect(dialog.getByText("집합투자증권 평가")).toBeVisible();
    await expect(dialog.getByTestId(/savings-valuation-mode-/)).toHaveCount(0);

    await dialog.getByTestId(/fund-base-price-/).fill("1234.56");
    await dialog.getByText("1,000좌당", { exact: true }).click();
    await dialog.getByTestId(/fund-units-/).fill("10000000");
    await expect(dialog.getByTestId(/fund-value-preview-/)).toContainText("12,345,600원");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
    );
    await calcAndWaitResult(page);
    const body = (await reqPromise).postDataJSON() as { estateItems: Record<string, unknown>[] };
    expect(body.estateItems[0]).toMatchObject({
      category: "financial",
      financialKind: "collective_investment",
      fundBasePrice: 1234.56,
      fundPriceUnitShares: 1000,
      fundUnits: 10_000_000,
    });

    await expect(page.getByText("12,345,600").first()).toBeVisible({ timeout: 30_000 });
  });
});
