/**
 * E2E: 상속세 §23의2 동거주택 상속공제 — 공제요건을 충족하는 상속인의 지분 상당액 (2026-12-18)
 *
 * 검증:
 *   - CS-1: 동거주택으로 지정한 주택에 상속인별 지분(협의분할)이 없으면 1단계 「다음」이 막힌다
 *           (자동 안분 없음 — ⑧ cohabitShareIssue)
 *   - CS-2: 2024 상속 · 주택 8억을 동거 자녀 4억 · 배우자 4억으로 분할 →
 *           공제 = 8억 × 4억/8억 = 4억(100%, 한도 6억). 종전 엔진은 주택 전체 8억 → 6억이었다.
 *
 * 근거: 재산세과-97(2010.2.16.) 「공제요건을 충족하는 상속인의 지분 상당액」 · 별지 제6호의2서식 ⑤~⑩
 */
import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  fillAndVerify,
  nextSteps,
  calcAndWaitResult,
  addHeir,
  closeHeirEditModal,
} from "./_helpers/tax-flow";

/** Step0: 2024-06-01 · 배우자 + 동거 자녀 → Step1: 주택 8억 동거주택 지정. 자산 모달은 열어 둔 채 반환. */
async function setupCohabitHouse(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
  await addHeir(page, "heir", "spouse", { residentNumber: "600101-2000000" });
  await addHeir(page, "heir", "child", { residentNumber: "900101-1000000", keepModalOpen: true });
  await page.getByRole("switch", { name: /동거주택 상속공제 해당/ }).click();
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /주택/ }).click();
  const dialog = page.getByTestId("estate-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("switch", { name: /보충적 평가방법/ }).click();
  await fillAndVerify(dialog.getByPlaceholder("금액 입력").first(), "800000000");
  await dialog.getByRole("switch", { name: /담보·임대/ }).click();
  const cohabitToggle = dialog.getByRole("switch", { name: /동거주택 공제 대상/ });
  await cohabitToggle.click();
  await expect(cohabitToggle).toHaveAttribute("aria-checked", "true");
  return dialog;
}

test.describe("§23의2 동거주택공제 — 요건 충족 상속인의 지분 상당액", () => {
  test("CS-1: 동거주택 지분(협의분할) 미입력 → 1단계 「다음」 차단", async ({ page }) => {
    test.setTimeout(60_000);
    const dialog = await setupCohabitHouse(page);
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/상속인별 지분이 없습니다/).first()).toBeVisible();
    // 1단계에 머문다
    await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
  });

  test("CS-2: 주택 8억을 동거 자녀 4억 · 배우자 4억 → 공제 4억 (지분 상당액)", async ({ page }) => {
    test.setTimeout(90_000);
    const dialog = await setupCohabitHouse(page);

    const allocChip = dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first();
    await allocChip.scrollIntoViewIfNeeded();
    await allocChip.click();
    const rows = dialog.getByTestId("heir-allocation-rows");
    await expect(rows).toBeVisible();
    // 칩 순서 = 상속인 등록 순서 [배우자, 자녀]. 자녀 먼저 → 잔여 8억이 채워지면 4억으로 고친다.
    const chips = rows.locator("button[aria-pressed]");
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true");
    const childAmount = dialog.getByPlaceholder("분배 금액").first();
    await expect(childAmount).toHaveValue("800,000,000");
    // CurrencyInput은 빈 값을 0으로 되돌리지 않고 이전 값을 유지한다 — 전체 선택 후 덮어쓴다
    await childAmount.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("400000000");
    await expect(childAmount).toHaveValue(/^400,?000,?000$/); // 입력 중엔 콤마 없이 보인다
    await chips.nth(0).click(); // 배우자 — 잔여 4억 자동
    await expect(chips.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByPlaceholder("분배 금액")).toHaveCount(2);
    await dialog.getByRole("button", { name: "패널 닫기" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    const reqP = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
    );
    await calcAndWaitResult(page);
    const body = (await reqP).postDataJSON();
    const house = body.estateItems.find((i: { isCohabitantHouse?: boolean }) => i.isCohabitantHouse === true);
    expect(house.heirAllocations.map((a: { amount: number }) => a.amount).sort()).toEqual([400_000_000, 400_000_000]);

    await page.getByRole("button", { name: /상속공제 상세 내역/ }).click();
    const card = page.getByText("동거주택 공제 (§23의2)").locator("..");
    await card.getByRole("button", { name: "펼치기" }).click();
    await expect(card.getByText("400,000,000").first()).toBeVisible();
    await expect(page.getByText("공제요건을 충족하는 상속인의 지분 상당액").first()).toBeVisible();
  });
});
