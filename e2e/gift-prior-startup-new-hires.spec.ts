/**
 * E2E: 증여세 사전증여 창업자금 행 「10명 이상 신규 고용」 토글 — 조특법 §30의5① 괄호(2016.1.1. 이후 고용 인원별 한도, 2026-12-22)
 *
 * [E2E-SNH-1] 2024-06-01 부 → 현금 1억 + 사전증여 2023-06-01 부 창업자금 특례 80억
 *   토글 꺼짐 → 50억 한도 초과로 다음 단계가 막힌다(⑧ 문구) · 켜면 → 통과 ·
 *   request body priorGiftsWithin10Years[0].startupNewHiresAtLeast10 === true(④·⑬·⑫ strip 없음 — 결과 화면 도달)
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";

test("[E2E-SNH-1] 2023 창업자금 사전증여 80억 — 고용 토글 꺼짐은 막고 켜면 통과", async ({ page }) => {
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
  await amount.fill("8000000000");
  await amount.press("Tab");
  const st = dialog.getByRole("radio", { name: /창업자금/ });
  await st.click();
  await expect(st).toBeChecked();
  const hires = dialog.getByTestId("prior-gift-startup-new-hires-0").getByRole("switch");
  await expect(hires).toHaveAttribute("aria-checked", "false");
  await closePriorGiftModal(page);

  // 꺼짐 = 낮은 한도 50억 → 다음 단계에서 막힌다
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/이 증여일의 한도 50억원\(10명 이상 신규 고용 표시 없음 기준\)/).first()).toBeVisible();

  await page.getByTestId("prior-gift-table-row-0").click();
  await expect(hires).toBeVisible();
  await hires.click();
  await expect(hires).toHaveAttribute("aria-checked", "true");
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  const reqPromise = page.waitForRequest((req) => req.url().includes("/api/calc/gift") && req.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const body = (await reqPromise).postDataJSON() as { priorGiftsWithin10Years: { startupNewHiresAtLeast10?: boolean }[] };
  expect(body.priorGiftsWithin10Years[0].startupNewHiresAtLeast10).toBe(true);
});
