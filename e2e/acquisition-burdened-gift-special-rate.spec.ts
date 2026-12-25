/**
 * 부담부증여 × 세율특례 §15① — 사용자 결정 2026-12-25.
 * 환매 등은 「다음」에서 막히고 이유가 보이며, 이혼 재산분할은 채무를 나누지 않고 전체 1.5%로 계산한다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-burdened-gift-special-rate.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

test("부담부증여 토지 10억·채무 4억 — 환매는 차단, 이혼 재산분할은 20,000,000원", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("land");
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("burdened_gift");
  await fillAndVerify(page.getByPlaceholder("부담부증여 전체 시가"), "1000000000");
  await fillAndVerify(page.getByPlaceholder("유상분 (채무 승계 금액)"), "400000000");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("06");
  await page.getByPlaceholder("DD").first().fill("10");
  await next(page);
  const sw = page.getByRole("switch", { name: /^세율특례 §15 해당/ });
  for (let i = 0; i < 3 && !(await sw.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await sw.click();
  // 켜면 부담부증여와 함께 성립하는 재산분할이 먼저 선택된다
  await expect(page.getByRole("radio", { name: /이혼 재산분할/ })).toBeChecked();
  await expect(page.getByTestId("burdened-special-rate-notice")).toContainText("확인 필요");

  await page.getByText("환매등기 병행 매매의 환매 (§15①1호)").click();
  await expect(page.getByTestId("burdened-special-rate-issue")).toContainText("부담부증여와 함께 적용할 수 없습니다");
  await next(page);
  await expect(sw).toBeVisible(); // 넘어가지 않는다

  await page.getByText("이혼 재산분할 (§15①6호)").click();
  await expect(page.getByTestId("burdened-special-rate-issue")).toHaveCount(0);
  await next(page);

  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  expect(resp.request().postDataJSON()).toMatchObject({ acquisitionCause: "burdened_gift", specialRateType: "divorce_division", encumbrance: 400_000_000 });
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.appliedRate).toBe(0.015);
  expect(data.totalTax).toBe(20_000_000);
  await expect(page.getByText(/20,000,000/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/이혼 재산분할은 증여가 아니라/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/burdened-divorce.png", fullPage: true });
});
