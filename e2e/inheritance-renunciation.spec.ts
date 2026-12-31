/**
 * E2E: 상속포기 칸 — 자녀가 모두 포기하면 다음 순위(모)가 상속인이 된다 (상속공제 리뷰 N-09·N-42, 2026-12-25)
 *
 * RN-1 자녀 갑·을 + 모, 토지 10억(나누지 않음). 포기 전 모는 「후순위 — 상속인 아님」이다.
 *      둘 다 「상속포기」를 켜면 모가 전부 상속하고, 모가 받은 재산이 §24 2호로 자동 반영돼 공제 한도가 0원이 된다.
 *      과세표준 1,000,000,000 − 장례비 5,000,000 = 995,000,000 → 산출 238,500,000 → × 97% = 231,345,000
 * RN-2 같은 가족에서 토지를 모에게 협의분할 — 포기 전에는 모가 배분 후보에 없고 방법이 나온다. 둘 다 포기하면 고를 수 있고 결과가 RN-1과 같다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, addHeir, closeHeirEditModal, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

async function addNamed(page: Page, relation: "child" | "lineal_ascendant", name: string) {
  await addHeir(page, "heir", relation, { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill(name);
  await closeHeirEditModal(page);
}

async function addFamily(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addNamed(page, "child", "갑");
  await addNamed(page, "child", "을");
  await addNamed(page, "lineal_ascendant", "모친");
}
const row = (page: Page, name: string) => page.locator('[data-testid^="heir-table-row-"]').filter({ hasText: name });
async function renounce(page: Page, name: string) {
  await row(page, name).click();
  const toggle = page.getByRole("dialog", { name: "상속인 편집" }).getByRole("switch", { name: /^상속포기/ });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await closeHeirEditModal(page);
  await expect(row(page, name)).toContainText("상속포기");
}

test("RN-1: 자녀가 모두 상속을 포기하면 모가 상속인이 되고 공제 한도에서 모의 몫이 빠진다", async ({ page }) => {
  test.setTimeout(150_000);
  await addFamily(page);
  await expect(row(page, "모친")).toContainText("상속인 아님");
  for (const name of ["갑", "을"]) await renounce(page, name);
  await expect(row(page, "모친")).not.toContainText("상속인 아님");

  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "1000", unitPrice: "1000000" });
  await nextSteps(page, 3);
  await expect(page.getByText("자동 반영 995,000,000원").first()).toBeAttached();

  const response = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page);
  const { result } = await (await response).json();
  expect(result.finalTax).toBe(231_345_000);
  expect(result.deductionDetail.deductionLimitDetail).toMatchObject({ heirWaiverAmount: 995_000_000, limitedDeduction: 0 });
  const taxes = Object.values(result.heirAllocationResult.perHeir as Record<string, { finalTax: number }>).map((h) => h.finalTax);
  expect(taxes).toEqual([0, 0, 231_345_000]);
});

test("RN-2: 자녀가 모두 상속을 포기해야 모에게 협의분할할 수 있다", async ({ page }) => {
  test.setTimeout(150_000);
  await addFamily(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "1000", unitPrice: "1000000", keepModalOpen: true });
  const dialog = page.getByTestId("estate-edit-dialog");
  await dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  const rows = dialog.getByTestId("heir-allocation-rows");
  await expect(rows.getByRole("button", { name: /갑/ })).toBeVisible();
  await expect(rows.getByRole("button", { name: /모친/ })).toHaveCount(0);
  await expect(dialog.getByText(/모친.*선순위 상속인의 「상속포기」를 켜세요/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "이전", exact: true }).click();
  for (const name of ["갑", "을"]) await renounce(page, name);
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.locator('[data-testid^="estate-table-row-"]').first().click();
  await expect(dialog).toBeVisible();
  if (!(await rows.isVisible())) await dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  await rows.getByRole("button", { name: /모친/ }).click();
  await expect(dialog.getByText(/합계 1,000,000,000 ✓/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(dialog).toBeHidden();
  await nextSteps(page, 3);

  const response = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page);
  const { result } = await (await response).json();
  const taxes = Object.values(result.heirAllocationResult.perHeir as Record<string, { finalTax: number }>).map((h) => h.finalTax);
  expect(taxes).toEqual([0, 0, 231_345_000]);
});
