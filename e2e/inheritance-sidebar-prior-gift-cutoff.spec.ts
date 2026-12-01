/**
 * E2E: 상속세 사이드바 «+ 사전증여 가산»·합산 요약 패널 — §13 합산 기간 밖 증여 제외 (2026-12-01)
 *
 * 사이드바 합계가 입력한 사전증여를 합산 기간과 무관하게 전부 더하던 결함의 회귀 방지.
 * 엔진은 상속인 10년·비상속인 5년 밖 증여를 가산하지 않는데, 사이드바가 이를 걸러내지 않아
 * 계산 전 미리보기가 결과보다 컸다. 지금은 엔진과 같은 `isWithin13Cutoff`를 쓴다.
 *
 * 시나리오: 상속개시일 2026-04-01, 자녀 1명. 새 증여 행의 기본값은 상속인(§13①1호 10년 — 경계 2016-04-01).
 *   · 2020-01-01 증여 500,000,000 → 합산 기간 안
 *   · 2010-01-01 증여 300,000,000 → 10년 초과, 합산 안 함
 * 기대: 사이드바 «+ 사전증여 가산» = 500,000,000 (800,000,000이 아니다).
 *       «사전증여 합산 요약» 패널도 상속인 합계·총합 500,000,000, 10년 밖 3억은 «합산 기간 밖 1건»으로만 표시.
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, addLandAsset, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/** Step4(사전증여)에서 사전증여 1건 추가 + 증여일·금액 입력 후 편집 모달을 닫는다. */
async function addPriorGift(page: Page, year: string, amount: string) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(page, { year, month: "1", day: "1" }, { scope: dialog });
  const amountInput = dialog.getByPlaceholder("금액 입력").first();
  await fillAndVerify(amountInput, amount);
  await amountInput.press("Tab");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe("상속세 사이드바 — 사전증여 §13 합산 기간", () => {
  test("SB-1: 상속인 10년 밖 증여는 «+ 사전증여 가산»에서 빠진다 (500,000,000)", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/calc/inheritance-tax");
    // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });

    await fillDateAndVerify(page, { year: "2026", month: "4", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step2 상속재산(1건 이상 필수) → Step3 비과세·장례비 → Step4 사전증여
    await addLandAsset(page, { area: "100", unitPrice: "1000000" });
    await nextSteps(page, 2);

    await addPriorGift(page, "2020", "500000000");
    await addPriorGift(page, "2010", "300000000");

    // 사이드바 Row = <div><p>라벨</p><span class="font-mono">값</span></div>
    const row = page.locator('div:has(> p:text-is("+ 사전증여 가산")) > span.font-mono');
    await expect(row).toHaveText("500,000,000");

    // «사전증여 합산 요약» 패널도 같은 기준 — 10년 밖 3억은 합계에서 빠지고 «합산 기간 밖»으로만 안내된다.
    const panel = page.locator("div.rounded-md", { hasText: "사전증여 합산 요약" });
    await expect(panel).toContainText("상속인 증여 합계 (10년 합산)500,000,000");
    await expect(panel).toContainText("증여가액 총합500,000,000");
    await expect(panel.getByTestId("prior-gift-out-of-window")).toContainText("합산 기간 밖 1건 (가산 제외)300,000,000");
  });
});
