import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";

/**
 * E2E: SV-B4 — 단계 표시줄로 「증여재산」 단계를 건너뛰고 계산하면, 건너뛴 단계 검사가 실행돼
 * 그 단계로 돌아가 단계 이름과 함께 안내한다(종전에는 검사 없이 계산 호출).
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
test.describe("증여세 — 건너뛴 단계 재검사", () => {
  test("SB4-1: 증여재산 없이 마지막 단계로 건너뛰고 계산하기 → 「증여재산」 단계로 이동 + 안내", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/gift-tax");

    await fillDateAndVerify(page, { year: "2025", month: "3", day: "15" });
    await page.locator("select").first().selectOption({ index: 1 });

    // 단계 표시줄로 마지막 단계(공제·세액공제)로 바로 이동
    await page.getByRole("button", { name: /^공제·세액공제 단계로 이동/ }).click();
    await expect(page.getByRole("button", { name: "계산하기" })).toBeVisible();

    let calcCalled = false;
    page.on("request", (req) => {
      if (req.url().includes("/api/calc/gift")) calcCalled = true;
    });
    await page.getByRole("button", { name: "계산하기" }).click();

    await expect(page.getByText("「증여재산」 단계 입력을 확인하세요 — 증여재산을 1개 이상 입력하세요.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^증여재산 단계로 이동/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("button", { name: /증여재산 추가/ })).toBeVisible();
    expect(calcCalled).toBe(false);
  });
});
