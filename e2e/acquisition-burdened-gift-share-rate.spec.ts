/**
 * 지분 부담부증여 — 채무액 부분의 세율 구간은 전체 주택 가액 (조심 2022지1413).
 * 지분 50%(5억)·채무 1억 · 전체 10억 → 채무액 부분 3%, 합계 18,500,000원.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-burdened-gift-share-rate.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

test("지분 50% 부담부증여 — 채무액 부분은 전체 주택 가액 기준 3%", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("burdened_gift");
  await fillAndVerify(page.getByPlaceholder("부담부증여 전체 시가"), "500000000");
  await fillAndVerify(page.getByPlaceholder("유상분 (채무 승계 금액)"), "100000000");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await next(page);
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  const share = page.getByRole("switch", { name: /^지분 취득 \(공유지분\)/ });
  for (let i = 0; i < 4 && !(await share.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await share.click(); // 지분 칸은 마지막 「감면 확인」 단계에 있다
  await page.getByText("공동주택", { exact: true }).click(); // 농특세 서민주택 판정

  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  expect(resp.request().postDataJSON()).toMatchObject({ acquisitionCause: "burdened_gift", acquisitionOwnershipShare: 0.5, encumbrance: 100_000_000 });
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.housingShareRateBasis).toBe(1_000_000_000);
  expect(data.totalTax).toBe(18_500_000);
  await expect(page.getByText(/18,500,000/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/채무액 부분\(유상분\)의 세율 구간/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/burdened-share.png", fullPage: true });
});
