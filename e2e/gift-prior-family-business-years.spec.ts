/**
 * E2E: 증여세 사전증여 가업승계 행 「부모 가업 영위기간」 칸 — 조특법 §30의6① 각 호(2023.1.1. 이후 영위기간별 한도, 2026-12-21)
 *
 * [E2E-FBY-1] 2024-06-01 부 → 현금 1억 + 사전증여 2023-06-01 부 가업승계 특례 350억
 *   영위기간 빈칸 → 10년 기준 300억 초과로 다음 단계가 막힌다(⑧ 문구) · 25년 입력 → 통과 ·
 *   request body priorGiftsWithin10Years[0].familyBusinessYears === 25(④·⑬·⑫ strip 없음 — 결과 화면 도달)
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";

test("[E2E-FBY-1] 2023 가업승계 사전증여 350억 — 영위기간 빈칸은 막고 25년이면 통과", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.getByRole("textbox", { name: "현금 금액" }).fill("100000000");
  await itemDialog.getByRole("button", { name: "닫기" }).click();
  await expect(itemDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).fill("2023");
  await dialog.getByRole("textbox", { name: "월" }).fill("6");
  await dialog.getByRole("textbox", { name: "일" }).fill("1");
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill("35000000000");
  await amount.press("Tab");
  const fb = dialog.getByRole("radio", { name: /가업승계/ });
  await fb.click();
  await expect(fb).toBeChecked();
  const years = dialog.getByTestId("prior-gift-family-business-years-0");
  await expect(years).toBeVisible();
  await closePriorGiftModal(page);

  // 빈칸 = 10년 기준 300억 → 다음 단계에서 막힌다
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/이 증여일의 한도 300억원\(영위기간을 비워 10년 기준\)/).first()).toBeVisible();

  await page.getByTestId("prior-gift-table-row-0").click();
  await expect(years).toBeVisible();
  await years.fill("25");
  await expect(years).toHaveValue("25");
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  const reqPromise = page.waitForRequest((req) => req.url().includes("/api/calc/gift") && req.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const body = (await reqPromise).postDataJSON() as { priorGiftsWithin10Years: { familyBusinessYears?: number }[] };
  expect(body.priorGiftsWithin10Years[0].familyBusinessYears).toBe(25);
});
