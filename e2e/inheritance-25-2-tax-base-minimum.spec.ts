/**
 * E2E: 상속세 §25② 과세최저한 — 과세표준 50만원 미만이면 상속세를 부과하지 않는다.
 *
 * 주택 505,300,000(보충적 평가) − 장례비 최소 5,000,000 = 과세가액 500,300,000
 * − 일괄공제 500,000,000 = 과세표준(최저한 적용 전) 300,000 → 과세표준 0 · 결정세액 0.
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify, nextSteps, calcAndWaitResult, addHeir } from "./_helpers/tax-flow";

test.describe("상속세 §25② 과세최저한", () => {
  test("과세표준 300,000 → 0 · 과세 요약 카드에 최저한 사유 표시", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/inheritance-tax");

    await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /주택/ }).first().click();
    await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
    await page.getByPlaceholder("금액 입력").first().fill("505300000");
    const assetDialog = page.getByRole("dialog");
    await assetDialog.getByRole("button", { name: "닫기" }).click();
    await expect(assetDialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);

    await expect(
      page.getByText("과세표준 (상증법 §25② 과세최저한 50만원 미만(300,000) — 과세 없음)").first(),
    ).toBeVisible();
  });
});
