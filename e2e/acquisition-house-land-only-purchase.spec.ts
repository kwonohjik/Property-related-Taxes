/**
 * 주택의 부속토지만 매매 — 전체 주택 환산 세율(「지방세법」 §11①8호 후단)과 건물 소유자 예외(§11④).
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-house-land-only-purchase.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

async function fillLandOnly(page: Page) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "400000000");
  await next(page);
  await page.getByRole("switch", { name: /주택의 부속토지만 취득/ }).click();
  await fillAndVerify(page.getByTestId("house-land-whole-standard"), "1000000000");
}

async function calculate(page: Page) {
  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 6 && !(await calc.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await page.getByText("공동주택", { exact: true }).click(); // 농특세 서민주택 판정
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  return { body: resp.request().postDataJSON(), data: (json.data ?? json) as Record<string, unknown> };
}

const landStd = (page: Page) =>
  page.locator("div.space-y-1\\.5", { has: page.getByText("부속토지의 시가표준액", { exact: true }) }).locator("input").first();

test("부속토지 시가표준액이 비면 막는다", async ({ page }) => {
  await fillLandOnly(page);
  await next(page);
  await expect(page.getByText(/부속토지의 시가표준액과 전체 주택의 시가표준액을 모두 입력/).first()).toBeVisible();
});

test("4억 부속토지 · 전체 10억 → 3% 13,200,000원", async ({ page }) => {
  await fillLandOnly(page);
  await expect(page.getByRole("button", { name: "공시가격 조회" })).toBeHidden(); // 조회 값은 주택 전체 가격이다
  await fillAndVerify(landStd(page), "400000000");
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await page.screenshot({ path: "e2e/_artifacts/house-land-step1.png", fullPage: true });
  const { body, data } = await calculate(page);
  expect(body.isHouseLandOnly).toBe(true);
  expect(data.totalTax).toBe(13_200_000);
  await expect(page.getByText(/부속토지만 취득/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/house-land-result.png", fullPage: true });
});

test("건물 소유자의 부속토지 취득 → 4% 17,600,000원", async ({ page }) => {
  await fillLandOnly(page);
  await fillAndVerify(landStd(page), "400000000");
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await page.getByRole("switch", { name: /건물 소유자\(배우자·직계존비속 포함\)의 부속토지 취득/ }).click();
  const { body, data } = await calculate(page);
  expect(body.isHouseLandBuildingOwner).toBe(true);
  expect(data.totalTax).toBe(17_600_000);
  await page.screenshot({ path: "e2e/_artifacts/house-land-owner-result.png", fullPage: true });
});
