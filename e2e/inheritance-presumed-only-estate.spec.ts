/**
 * E2E: 상속재산 0건 — 추정상속재산(상증법 §15)만으로 계산 → 결과·부표 2·부표 4·출력 항목
 * 계획서: docs/00-pm/inheritance-presumed-only-estate.plan.md §3·§4 Z1·Z2·Z6
 *
 * 자녀 1 · 1년 이내 처분 30억 − 기준금액 2억 = 추정 28억 → 과세가액 27.95억 → 결정세액 735,260,000
 */
import { test, expect } from "@playwright/test";
import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("PO-1: 추정상속재산만 입력해도 계산되고, 아무것도 없으면 2단계에서 막는다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2024", month: "5", day: "10" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);

  // 아무것도 없으면 이 단계에서 막는다
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/남은 재산이 없으면 상속개시 전에 처분·인출한 재산이나/).first()).toBeVisible();

  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed.getByTestId("presumed-row-add")).toBeFocused();
  await presumed.getByTestId("presumed-row-add").click();
  await presumed.getByLabel("1번째 행 재산명").fill("상가");
  const date = presumed.getByTestId("presumed-row-date-0");
  await date.getByLabel("연도").fill("2024");
  await date.getByLabel("월", { exact: true }).fill("1");
  await date.getByLabel("일", { exact: true }).fill("10");
  await presumed.getByTestId("presumed-row-amount-0").fill("3000000000");
  await expect(presumed).toContainText("추정상속재산 가산 = 2,800,000,000");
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
  expect(resp.request().postDataJSON().estateItems).toEqual([]);

  await expect(page.getByText("735,260,000").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("buppyo2-root")).toBeVisible();
  await expect(page.getByTestId("bp4-root")).toBeVisible();
  await expect(page.getByText(/재산 평가 내역 \(/)).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/presumed-only.png`, fullPage: true });

  // 전체 선택 인쇄 — 부표 2·부표 4가 함께 찍히고 빈 「재산 평가 내역」은 없다
  await page.getByRole("button", { name: "전체 선택" }).first().click();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("buppyo2-root")).toBeVisible();
  await expect(page.getByTestId("bp4-root")).toBeVisible();
});
