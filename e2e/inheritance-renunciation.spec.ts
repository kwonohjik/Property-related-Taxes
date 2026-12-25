/**
 * E2E: 상속포기 칸 — 자녀가 모두 포기하면 다음 순위(모)가 상속인이 된다 (상속공제 리뷰 N-09·N-42, 2026-12-25)
 *
 * RN-1 자녀 갑·을 + 모, 토지 10억(나누지 않음). 포기 전 모는 「후순위 — 상속인 아님」이다.
 *      둘 다 「상속포기」를 켜면 모가 전부 상속하고, 모가 받은 재산이 §24 2호로 자동 반영돼 공제 한도가 0원이 된다.
 *      과세표준 1,000,000,000 − 장례비 5,000,000 = 995,000,000 → 산출 238,500,000 → × 97% = 231,345,000
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, addHeir, closeHeirEditModal, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

async function addNamed(page: Page, relation: "child" | "lineal_ascendant", name: string) {
  await addHeir(page, "heir", relation, { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill(name);
  await closeHeirEditModal(page);
}

test("RN-1: 자녀가 모두 상속을 포기하면 모가 상속인이 되고 공제 한도에서 모의 몫이 빠진다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addNamed(page, "child", "갑");
  await addNamed(page, "child", "을");
  await addNamed(page, "lineal_ascendant", "모친");
  const row = (name: string) => page.locator('[data-testid^="heir-table-row-"]').filter({ hasText: name });
  await expect(row("모친")).toContainText("상속인 아님");

  for (const name of ["갑", "을"]) {
    await row(name).click();
    const toggle = page.getByRole("dialog", { name: "상속인 편집" }).getByRole("switch", { name: /^상속포기/ });
    await toggle.click();
    await expect(toggle).toBeChecked();
    await closeHeirEditModal(page);
    await expect(row(name)).toContainText("상속포기");
  }
  await expect(row("모친")).not.toContainText("상속인 아님");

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
