/**
 * 상속인이 아닌 곳이 재산을 받았는데 비과세·불산입 항목의 받은 사람을 고르지 않으면 단계에서 막고,
 * 화면에서 풀 수 있다 (상속공제 리뷰 N-07).
 */
import { test, expect } from "@playwright/test";
import {
  addHeir,
  addLandAsset,
  closeHeirEditModal,
  fillDateAndVerify,
} from "./_helpers/tax-flow";

test("공익재단 유증 + 출연 항목 미선택 → 차단 → 영리 토글을 끄고 재단을 고르면 진행", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" });
  await addHeir(page, "heir", "child");
  // 「영리법인 여부」를 끄지 않은 채 추가한다(기본 켜짐)
  await addHeir(page, "corporate", undefined, { keepModalOpen: true });
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();

  await addLandAsset(page, { area: "500", unitPrice: "1000000", keepModalOpen: true });
  const estateDialog = page.getByTestId("estate-edit-dialog");
  await estateDialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  await estateDialog.getByTestId("heir-allocation-rows").getByRole("button", { name: /법인/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(estateDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /공익법인 출연/ }).first().click();
  await page.getByPlaceholder("금액 입력").first().fill("100000000");
  await page.getByRole("button", { name: /^다음/ }).click();

  const message = page.getByText(/항목의 「협의분할」을 켜고 받은 사람을 고르세요/);
  await expect(message).toBeVisible();
  await expect(message).toContainText("「영리법인 여부」를 끄세요");

  // 안내대로: 1단계 법인 카드에서 영리법인 여부를 끄고 돌아온다
  await page.getByRole("button", { name: "이전", exact: true }).click();
  await page.getByRole("button", { name: "이전", exact: true }).click();
  await page.locator('[data-testid^="heir-table-row-"]').filter({ hasText: "법인" }).click();
  const heirDialog = page.getByRole("dialog", { name: "상속인 편집" });
  await heirDialog.getByRole("switch", { name: /영리법인 여부/ }).click();
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("switch", { name: /협의분할 \(상속인별 분배\)/ }).click();
  await page.getByTestId("heir-allocation-rows").getByRole("button", { name: /법인/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(message).toHaveCount(0);
  await expect(page.getByText(/비과세.*불산입 선택/)).toHaveCount(0);
});
