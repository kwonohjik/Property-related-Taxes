/**
 * E2E: 외국납부세액공제 1997.11.10. 시기 구분 안내 (상증령 §21① · §48 준용)
 *
 * 대통령령 제15509호(1997.11.10.) 부칙 ② — 시행 후 최초 상속개시·증여분부터 과세표준 비율.
 * 그 전 개시분은 재산가액 비율(미구현) → 상속세 외국납부세액공제 입력 블록에 amber 안내만 표시.
 * 증여세는 증여일 2000.1.1. 전을 Step0에서 차단하므로 대상 아님.
 * 정책: [[feedback_browser_verify_with_playwright]]
 */

import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, nextSteps, addHeir } from "./_helpers/tax-flow";

const NOTICE = "foreign-credit-pre-1997-notice";

async function gotoInheritanceStep4(page: Page, day: string) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "1997", month: "11", day });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 3); // → Step4
  await page.getByText("외국납부세액공제 §29").click();
  await expect(page.getByText("외국납부세액공제 (§29)")).toBeVisible();
}

test.describe("외국납부세액공제 — 1997.11.10. 전 상속개시분 안내", () => {
  test("FCE-1: 상속개시일 1997-11-09 → 안내 노출", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoInheritanceStep4(page, "9");
    await expect(page.getByTestId(NOTICE)).toContainText("상속재산가액 중 외국에서 상속세가 부과된");
  });

  test("FCE-2: 상속개시일 1997-11-10(시행일) → 안내 없음", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoInheritanceStep4(page, "10");
    await expect(page.getByTestId(NOTICE)).toHaveCount(0);
  });
});
