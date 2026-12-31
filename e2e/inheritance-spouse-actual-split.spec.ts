/**
 * E2E: 배우자 실제 상속액을 비우면 협의분할에서 정한다 (상증법 §19①·④ · 집행기준 19-17-1)
 * 계획서: docs/00-pm/inheritance-spouse-actual-split.plan.md §5
 *
 * 배우자 + 자녀 1 · 토지 40억을 자녀가 전부 받음 → 배우자 실제 상속액 0원 → 배우자공제 5억
 *   과세표준 40억 − 장례비 500만 − 일괄 5억 − 배우자 5억 = 2,995,000,000 → 결정세액 1,006,860,000
 *   (종전에는 자동값 0이 버려져 법정상속분 24억을 공제했다)
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("SAS-1: 자녀가 전부 받으면 4단계 제안 0원 · 배우자공제 5억", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "10" });
  await addHeir(page, "heir", "spouse");
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);

  await addLandAsset(page, { area: "4000", unitPrice: "1000000", keepModalOpen: true });
  const dialog = page.getByTestId("estate-edit-dialog");
  const allocChip = dialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first();
  await allocChip.scrollIntoViewIfNeeded();
  await allocChip.click();
  const chips = dialog.getByTestId("heir-allocation-rows").locator("button[aria-pressed]");
  await chips.nth(1).click(); // [배우자, 자녀] 중 자녀 — 전액 자동
  await expect(dialog.getByPlaceholder("분배 금액").first()).toHaveValue("4,000,000,000");
  await dialog.getByRole("button", { name: "패널 닫기" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(dialog).toBeHidden();
  await nextSteps(page, 3);

  const autoChip = page.getByTestId("step4-group-deduction");
  await autoChip.getByRole("button").first().click();
  await expect(page.getByText("자동 제안 — 배우자 실제 상속액")).toBeVisible();
  await expect(page.getByText(/배우자공제는 5억원입니다/)).toBeVisible();
  if (process.env.SHOT) await autoChip.screenshot({ path: `${process.env.SHOT}/split-step4.png` });

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page);
  expect((await reqP).postDataJSON().deductionInput.spouseActualAmount).toBeUndefined();
  await expect(page.getByText("1,006,860,000").first()).toBeVisible();

  await page.getByTestId("deduction-breakdown-toggle").click();
  const section = page.getByTestId("deduction-breakdown-section");
  await section
    .getByText(/배우자.*공제.*§19/)
    .first()
    .locator("xpath=..")
    .getByRole("button")
    .click();
  await expect(section.getByText("배우자 귀속 상속재산가액")).toBeVisible();
  await expect(section.getByText(/5억 최소보장 적용/)).toBeVisible();
  if (process.env.SHOT) await section.screenshot({ path: `${process.env.SHOT}/split-card.png` });
});
