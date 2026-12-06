/**
 * E2E: 입회금·보증금 등 채무가액 현가할인 (상증령 §58② 2010.2.18.~ · 상증칙 §18의2②1호·§18의3)
 * 계획서: docs/02-design/features/liability-present-value-58-2.plan.md §7
 *
 *   G4-E1 부채 행 「현재가치 할인」 → 장기 현가할인 3억 2031-12-20 → 평가액 칸 150,074,690 읽기 전용
 *   G4-E2 시설물이용권 5년 간주 1억(장부 1억) → 68,058,320 · 부채 차액 △31,941,680 · 산출근거 카드
 *   G4-E3 상속개시일 2009-12-31 → 두 현가 옵션 비활성 + 시행 전 안내
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function openLiabilityRow(page: Page, date: { year: string; month: string; day: string }) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, date);
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
  const toggle = page.locator('[data-variant="card"]').filter({ hasText: "행 단위 입력 모드" }).getByRole("switch");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await expect(page.getByPlaceholder("계정과목")).toHaveCount(2); // 자산 1 · 부채 1
  await page.getByPlaceholder("계정과목").nth(1).fill("회원입회금");
  const book = page.getByLabel("장부", { exact: true }).nth(1);
  await book.fill("100000000");
  await book.press("Tab");
  const launcher = page.locator('[data-testid^="payable-pv-open-"]').first();
  const rowId = (await launcher.getAttribute("data-testid"))!.replace("payable-pv-open-", "");
  await launcher.click();
  const dialog = page.getByTestId(`payable-pv-dialog-${rowId}`);
  await expect(dialog).toBeVisible();
  return { dialog, rowId };
}

test.describe("채무 현가할인 §58②", () => {
  test("G4-E1 장기 현가할인 3억 n=9 → 150,074,690 읽기 전용", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2022", month: "12", day: "20" });
    await dialog.getByTestId(`payable-method-${rowId}-pv_schedule`).check({ force: true });
    await dialog.getByTestId("payable-row-add").click();
    const row = dialog.getByTestId("payable-row-0");
    await row.getByLabel("연도").first().fill("2031");
    await row.getByLabel("월").first().fill("12");
    await row.getByLabel("일").first().fill("20");
    await dialog.getByTestId("payable-row-0-amount").fill("300000000");
    await expect(dialog.getByTestId(`payable-value-${rowId}`)).toContainText("150,074,690");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId(`payable-derived-${rowId}`)).toHaveText("150,074,690");
  });

  test("G4-E2 시설물이용권 5년 간주 1억 → 68,058,320 · 차액 △31,941,680", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2022", month: "12", day: "20" });
    await dialog.getByTestId(`payable-method-${rowId}-deemed_5y`).check({ force: true });
    await dialog.getByTestId(`payable-principal-${rowId}`).fill("100000000");
    await expect(dialog.getByTestId(`payable-value-${rowId}`)).toContainText("68,058,320");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(`payable-derived-${rowId}`)).toHaveText("68,058,320");
    await expect(page.getByTestId("payable-pv-breakdown-card")).toContainText("상환기간을 5년으로 봅니다");
    await expect(page.getByText("△31,941,680").first()).toBeVisible();
    // ② 부채 합계도 행 차액과 같은 △ 표기
    await expect(page.getByTestId("valuation-delta-liability-total")).toHaveText("△31,941,680");
  });

  test("G4-E3 2009-12-31 상속 → 현가 옵션 비활성", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2009", month: "12", day: "31" });
    await expect(dialog.getByTestId(`payable-method-${rowId}-pv_schedule`)).toBeDisabled();
    await expect(dialog.getByTestId(`payable-method-${rowId}-deemed_5y`)).toBeDisabled();
    await expect(dialog.getByText(/2010\.2\.17\. 이전 상속·증여분/).first()).toBeVisible();
  });
});
