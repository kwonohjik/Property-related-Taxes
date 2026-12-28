/**
 * 「토지」를 고른 증여·유상취득 — 주택의 부속토지라면 「주택」을 고르라는 안내(「지방세법」 §13의2① 괄호).
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-gift-house-land-notice.spec.ts
 */
import { test, expect } from "@playwright/test";

test("토지 × 증여·매매에서 부속토지 안내 → 「주택」을 고르면 사라지고 다음 단계에 「부속토지만 취득」 칸", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  const type = page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) });
  const cause = page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) });
  const notice = page.getByTestId("acq-gift-house-land-notice");

  await type.selectOption("land");
  await expect(notice).toContainText("주택 세율"); // 기본 원인 「매매」
  await cause.selectOption("gift");
  await expect(notice).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/gift-house-land-notice.png", fullPage: true });
  await cause.selectOption("burdened_gift");
  await expect(notice).toBeVisible();

  await cause.selectOption("gift");
  await type.selectOption("housing");
  await expect(notice).toBeHidden();
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByRole("switch", { name: /주택의 부속토지만 취득/ })).toBeVisible();
});
