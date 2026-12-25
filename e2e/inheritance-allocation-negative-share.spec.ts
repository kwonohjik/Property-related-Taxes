/**
 * E2E: 상속인별 배부 — 받은 재산보다 분담이 큰 상속인 · 상속인이 아닌 사람 배분 (세액공제 리뷰 N-06 · N-07, 2026-12-25)
 *
 * AL-1 자녀 갑·을·병, 토지 10억을 갑·을이 5억씩, 병은 0원. 장례비 최소 500만원이 법정상속분으로 나뉘어 병은 순재산이 음수다.
 *      갑·을의 자진납부세액이 같고 병은 0원, 배부표에 「0원으로 봤습니다」 고지가 나온다.
 *      과세표준 1,000,000,000 − 5,000,000 − 500,000,000 = 495,000,000 → 산출 89,000,000 → × 97% = 86,330,000 → 각 43,165,000
 * AL-2 사위(기타)는 배분 후보에 없고 이유가 나온다. 「관계 변경」으로 수유자가 되면 후보에 들어온다.
 */
import { test, expect, type Page } from "@playwright/test";
import {
  numericValue,
  fillDateAndVerify,
  addLandAsset,
  addHeir,
  closeHeirEditModal,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

async function addNamed(page: Page, kind: "heir" | "other", name: string) {
  await addHeir(page, kind, kind === "heir" ? "child" : undefined, { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill(name);
  await closeHeirEditModal(page);
}

async function openAllocation(page: Page) {
  await addLandAsset(page, { area: "1000", unitPrice: "1000000", keepModalOpen: true });
  const dialog = page.getByTestId("estate-edit-dialog");
  await dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  const rows = dialog.getByTestId("heir-allocation-rows");
  await expect(rows).toBeVisible();
  return { dialog, rows };
}

test.describe("상속인별 배부 — N-06 · N-07", () => {
  test("AL-1: 재산을 받지 않은 상속인의 장례비 분담은 나머지가 비율로 나눈다", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
    for (const n of ["갑", "을", "병"]) await addNamed(page, "heir", n);
    await page.getByRole("button", { name: /^다음/ }).click();

    const { dialog, rows } = await openAllocation(page);
    await rows.getByRole("button", { name: /갑/ }).click();
    const amount = dialog.getByPlaceholder("분배 금액").first();
    await expect(amount).toHaveValue("1,000,000,000"); // 칩을 누르면 남은 금액이 들어온다 — 그 뒤에 고친다
    // 초점이 오면 한 프레임 뒤 전체 선택된다(SelectOnFocusProvider) — 그 전에 넣으면 앞 값에 이어 붙는다
    await amount.click();
    await expect
      .poll(() => amount.evaluate((el: HTMLInputElement) => (el.selectionEnd ?? 0) - (el.selectionStart ?? 0)))
      .toBe("1000000000".length);
    await page.keyboard.type("500000000");
    await expect(amount).toHaveValue(numericValue("500000000"));
    await rows.getByRole("button", { name: /을/ }).click();
    await expect(dialog.getByText(/합계 1,000,000,000 ✓/)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toBeHidden();
    await nextSteps(page, 3);

    const response = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await calcAndWaitResult(page);
    const { result } = await (await response).json();
    expect(result.finalTax).toBe(86_330_000);
    const taxes = Object.values(result.heirAllocationResult.perHeir as Record<string, { finalTax: number }>).map((h) => h.finalTax);
    expect(taxes).toEqual([43_165_000, 43_165_000, 0]);
    const note = page.getByTestId("heir-summary-negative-net-share-note").first();
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeVisible();
    await expect(note).toContainText("0원으로 봤습니다");
    await expect(note).toContainText("병");
  });

  test("AL-2: 사위(기타)는 배분 후보에 없고, 수유자로 바꾸면 배분할 수 있다", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
    await addNamed(page, "heir", "갑");
    await addNamed(page, "other", "사위");
    await page.getByRole("button", { name: /^다음/ }).click();

    const { dialog, rows } = await openAllocation(page);
    await expect(rows.getByRole("button", { name: /갑/ })).toBeVisible();
    await expect(rows.getByRole("button", { name: /사위/ })).toHaveCount(0);
    await expect(dialog.getByText(/기타 \(사위\): 상속인·수유자가 아니어서 배분 대상에서 뺐습니다/)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toBeHidden();

    // 1단계 상속인 편집 → 관계 변경 → 수유자
    await page.getByRole("button", { name: "이전", exact: true }).click();
    await page.locator("table tr").filter({ hasText: "사위" }).first().click();
    const heirDialog = page.getByRole("dialog", { name: "상속인 편집" });
    await heirDialog.getByRole("button", { name: "관계 변경" }).click();
    await heirDialog.locator('[data-testid^="heir-relation-picker-"]').getByRole("button", { name: /수유자/ }).click();
    await closeHeirEditModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.locator('[data-testid^="estate-table-row-"]').first().click();
    await expect(dialog).toBeVisible();
    if (!(await rows.isVisible())) await dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
    await expect(rows.getByRole("button", { name: /사위/ })).toBeVisible();
  });
});
