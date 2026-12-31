/**
 * E2E: 배우자 실제 상속액을 비우면 추정상속재산을 뺀 상속재산만 법정상속분대로 나눈다 (상증법 §19① · 집행기준 19-17-1)
 * 계획서: docs/00-pm/inheritance-presumed-only-estate.plan.md §4 S2
 *
 * 배우자 + 자녀 1 · 토지 20억 + 추정상속재산 10억(1년 이내 처분 12억 − 기준금액 2억)
 *   한도 30억 × 3/5 = 18억 · 실제 상속액 20억 × 3/5 = 12억 → 배우자공제 12억 · 결정세액 347,260,000
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("SAD-1: 추정상속재산이 있어도 배우자공제는 상속재산의 법정상속분까지", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2024", month: "5", day: "10" });
  await addHeir(page, "heir", "spouse");
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "2000", unitPrice: "1000000" });

  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed.getByTestId("presumed-row-add")).toBeFocused();
  await presumed.getByTestId("presumed-row-add").click();
  await presumed.getByLabel("1번째 행 재산명").fill("상가");
  const date = presumed.getByTestId("presumed-row-date-0");
  await date.getByLabel("연도").fill("2024");
  await date.getByLabel("월", { exact: true }).fill("1");
  await date.getByLabel("일", { exact: true }).fill("10");
  await presumed.getByTestId("presumed-row-amount-0").fill("1200000000");
  await expect(presumed).toContainText("추정상속재산 가산 = 1,000,000,000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
  await nextSteps(page, 3);

  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  expect(resp.request().postDataJSON().deductionInput.spouseActualAmount).toBeUndefined();
  await expect(page.getByText("347,260,000").first()).toBeVisible({ timeout: 30_000 });

  await page.getByTestId("deduction-breakdown-toggle").click();
  const box = page.getByTestId("spouse-default-actual-amount").first();
  await page
    .getByTestId("deduction-breakdown-section")
    .getByText(/배우자.*공제.*§19/)
    .first()
    .locator("xpath=..")
    .getByRole("button")
    .click();
  await expect(box).toBeVisible();
  await expect(box).toContainText(/2,000,000,000.*1,200,000,000/);
  if (process.env.SHOT) await box.locator("xpath=..").screenshot({ path: `${process.env.SHOT}/spouse-default.png` });
});
