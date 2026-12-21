/**
 * E2E: 증여세 §58① 단서 — 부과제척기간 만료로 부과되지 아니한 사전증여 회차 세액은 납부세액공제 안 함(합산은 유지)
 *
 * [E2E-TB-1] 2024-06-01 부 → 현금 2억 + 사전증여 2014-06-01 부 1억(⑤·⑦ 자동 채움 5천만·500만)
 *   만료 표시 → request body priorGiftsWithin10Years[0].giftTaxTimeBarred === true(④·⑬) ·
 *   별지 제10호 ㊷ 기납부세액에 5,000,000이 없음 · 합산 과세표준 ㉞은 2.5억 그대로 · 단서 안내
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

test("[E2E-TB-1] 만료 표시한 2014 회차 — 합산은 그대로, 기납부세액 공제 0", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.getByRole("textbox", { name: "현금 금액" }).fill("200000000");
  await itemDialog.getByRole("button", { name: "닫기" }).click();
  await expect(itemDialog).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).fill("2014");
  await dialog.getByRole("textbox", { name: "월" }).fill("6");
  await dialog.getByRole("textbox", { name: "일" }).fill("1");
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill("100000000");
  await amount.press("Tab");
  await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("5,000,000");
  const toggle = dialog.getByTestId("gift-prior-time-barred-toggle").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  const reqPromise = page.waitForRequest((req) => req.url().includes("/api/calc/gift") && req.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const body = (await reqPromise).postDataJSON() as { priorGiftsWithin10Years: { giftTaxTimeBarred?: boolean }[] };
  expect(body.priorGiftsWithin10Years[0].giftTaxTimeBarred).toBe(true);

  await expect(page.locator('[data-testid="besshi10-0-㉞"]')).toContainText("250,000,000");
  await expect(page.locator('[data-testid="besshi10-0-㊷"]')).toBeVisible();
  await expect(page.locator('[data-testid="besshi10-0-㊷"]')).not.toContainText("5,000,000");
  await expect(page.getByText(/2014-06-01 — 증여세 부과제척기간 만료로 부과되지 아니한 회차/).first()).toBeVisible();
});
