import { expect, type Locator } from "@playwright/test";

/**
 * 동거주택 자산 카드(편집 모달) 칩 행의 「법정분할」 칩으로 협의분할을 켜고 상속인 1명에게 평가액 전액을 분배한다.
 *
 * §23의2 동거주택 상속공제는 「공제요건을 충족하는 상속인의 지분 상당액」에만 적용되므로(재산세과-97),
 * 동거주택으로 지정한 주택에 상속인별 지분이 없으면 1단계 「다음」이 막힌다(⑧ cohabitShareIssue).
 *
 * @param dialog 주택 편집 모달
 * @param heirIndex 분배 대상 상속인 칩 순서(상속인 등록 순서, 0부터)
 * @param expectedAmount 칩 클릭 후 「분배 금액」 칸에 채워져야 할 값(콤마 포함)
 */
export async function allocateCohabitHouseToHeir(
  dialog: Locator,
  heirIndex: number,
  expectedAmount: string,
): Promise<void> {
  // 자산 카드 칩 행의 「법정분할」 칩 → 협의분할 인라인 패널(heirAllocations=[])
  const allocChip = dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first();
  await allocChip.scrollIntoViewIfNeeded();
  await allocChip.click();
  const rows = dialog.getByTestId("heir-allocation-rows");
  await expect(rows).toBeVisible();
  const chip = rows.locator("button[aria-pressed]").nth(heirIndex);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByPlaceholder("분배 금액")).toHaveValue(expectedAmount);
  // 인라인 패널을 접는다 — 펼친 채면 모달 「닫기」와 「패널 닫기」가 함께 잡힌다(분배값은 유지)
  await dialog.getByRole("button", { name: "패널 닫기" }).click();
  await expect(rows).toBeHidden();
}
