/**
 * E2E: 증여세 연부연납 일정표 (상증법 §71·§72) — 상속세와 같은 입력·결과 카드
 *
 * 시나리오: 직계존속(성인) — 토지 3억(1,000,000원/㎡ × 300㎡), 증여일 2024-06-10
 *   → 신고기한 2024-09-30(§68①) · 결정세액 2천만 초과(연부연납 적격)
 *   · 희망 5년이면 회분 1천만원 이하 → §71② 단서로 자동 단축
 *
 *   GINST-1 연부연납 ON → 일정표(즉납 2024-09-30 · 허가일 비움 = 신고기한 기준 매년) + 단축 배지
 *   GINST-2 연부연납 ON → 분납 토글 disabled (§70② 단서)
 *   GINST-3 미신청 → 안내 카드만(4단계 안내 문구, 표 없음)
 *
 * 정책: [[feedback_browser_verify_with_playwright]] · worktree E2E_PORT=3100
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

async function giftToStep4(page: Page) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await nextSteps(page, 1); // → Step1
  await addLandAsset(page, {
    area: "300",
    unitPrice: "1000000",
    addButtonName: /증여재산 추가/,
    keepModalOpen: true,
  });
  const editDialog = page.getByRole("dialog");
  await editDialog.getByPlaceholder(/본가 토지/).fill("본가 토지");
  await editDialog.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await nextSteps(page, 2); // Step1→2→3
}

async function turnOnInstallment(page: Page) {
  await page.getByText("연부연납 신청 (§71)").click(); // 칩 펼침
  await page.getByRole("switch", { name: "연부연납 신청 (상증법 §71)" }).click();
  await expect(page.getByText("희망 연부연납 기간")).toBeVisible();
}

test.describe("증여세 연부연납 §71·§72", () => {
  test("GINST-1 연부연납 ON → 일정표 + §71② 단서 단축", async ({ page }) => {
    test.setTimeout(90_000);
    await giftToStep4(page);
    await turnOnInstallment(page);

    await calcAndWaitResult(page, { taxType: "gift" });

    const card = page.getByTestId("installment-schedule-card");
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: /펼치기/ }).click();

    const table = page.getByTestId("installment-schedule-table");
    await expect(table).toBeVisible();
    await expect(table.getByText("즉납")).toBeVisible();
    await expect(table.getByText("2024-09-30")).toBeVisible(); // 회차 0 = 신고기한
    await expect(table.getByText("2025-09-30")).toBeVisible(); // 허가일 비움 → 신고기한부터 매년
    await expect(card.getByText(/§71② 단서로 \d년 적용\(희망 5년\)/)).toBeVisible();
    await expect(card.getByText(/허가일 미입력/)).toBeVisible();
  });

  test("GINST-2 연부연납 ON → 분납 토글 disabled (§70② 단서)", async ({ page }) => {
    test.setTimeout(90_000);
    await giftToStep4(page);
    await turnOnInstallment(page);

    await page.getByText("분납 신청 (§70②)").click(); // 분납 칩 펼침
    await expect(page.getByRole("switch", { name: "분납 신청 (상증법 §70②)" })).toBeDisabled();
    await expect(
      page.getByText(/연부연납\(§71\) 신청 중에는 분납을 신청할 수 없습니다/),
    ).toBeVisible();
  });

  test("GINST-3 미신청 → 안내 카드만", async ({ page }) => {
    test.setTimeout(90_000);
    await giftToStep4(page);

    await calcAndWaitResult(page, { taxType: "gift" });

    const guide = page.getByTestId("installment-schedule-guide");
    await expect(guide).toBeVisible();
    await expect(guide.getByText(/4단계\(공제·세액공제\)/)).toBeVisible();
    await expect(page.getByTestId("installment-schedule-table")).toHaveCount(0);
  });
});
