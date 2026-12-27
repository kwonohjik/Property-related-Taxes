import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { openHouseModal, closeHouseModal } from "./_helpers/tax-flow";

/**
 * 종합부동산세 — 2021 귀속의 직전연도(2020) 자동계산에 2020년 법 적용 (시행령 §5②2호)
 *
 * 2021 귀속 10억 + 직전 공시 8억(일반): 직전 종부세상당액 468,000(공제 6억·비율 90%),
 * 상당액 합계 1,758,000 × 150% → 주택분 결정세액 960,000.
 *
 * worktree: E2E_PORT=3107 npx playwright test e2e/comprehensive-prior-year-2020.spec.ts
 */

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^다음/ }).click();
}

test("2021 귀속 직전연도 자동계산 → 2020년 법 (결정세액 960,000)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/comprehensive-tax");
  // hydration 대기 — React 키가 붙기 전 클릭은 조용히 유실된다(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="switch"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await selectAssessmentYear(page, 2021);
  await clickNext(page); // → Step2
  await openHouseModal(page, 0);
  await page.getByPlaceholder("금액 입력").first().fill("1000000000");
  await page.getByPlaceholder("0.00").first().fill("84");
  await closeHouseModal(page);
  await page.getByTestId("cap-mode-auto").click();
  await openHouseModal(page, 0);
  await page.getByLabel("직전연도 공시가격").first().fill("800000000");
  await closeHouseModal(page);
  await clickNext(page); // → Step3
  await clickNext(page); // → Step4
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/comprehensive") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  expect((await calcResponse).ok()).toBe(true);

  await expect(page.getByText(/960,000/).first()).toBeVisible();
  await page.getByRole("button", { name: /신고서 서식/ }).click();
  await expect(page.locator('[data-besshi-cell="comp-b5sub-⑫-housing"]')).toContainText("468,000");
  await expect(page.locator('[data-besshi-cell="comp-b5sub-⑦-housing"]')).toContainText("1,290,000");
});
