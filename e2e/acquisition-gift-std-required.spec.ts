/**
 * 조정대상지역 주택 증여 — 시가표준액을 비우면 증여 중과(지방세법 §13의2②)의 3억 판정을 할 수 없어 막는다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-gift-std-required.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();
const BLOCK = /조정대상지역 주택의 증여 중과/;

test("조정대상지역 주택 증여 · 시가표준액 비움 → 4단계에서 차단 → 7억 입력 → 12% 124,000,000원", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("housing");
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await next(page);

  // 1단계 — 시가인정액만. 조정대상지역을 아직 묻기 전이라 「선택」이다
  await expect(page.getByText("주택공시가격 (시가표준액, 선택)")).toBeVisible();
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "1000000000");
  await next(page);
  await next(page); // 2단계 주택 현황
  await page.getByRole("switch", { name: /조정대상지역 내 주택/ }).click();
  await page.getByText("기타 (중과 배제 불가)", { exact: true }).click();
  await next(page);
  await next(page); // 4단계 — 여기서 막힌다
  await expect(page.getByText(BLOCK)).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/gift-std-blocked.png", fullPage: true });

  const back = page.getByRole("button", { name: "이전", exact: true });
  await back.click();
  await back.click();
  await back.click();
  await expect(page.getByText("주택공시가격 (시가표준액)", { exact: true })).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/gift-std-step1.png", fullPage: true });
  await expect(page.getByText("조정대상지역 증여의 중과 판정에 필요합니다")).toBeVisible();
  await fillAndVerify(page.getByPlaceholder("금액 입력"), "700000000");

  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calc.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await page.getByRole("radio", { name: /^공동주택/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.totalTax).toBe(124_000_000);
  await expect(page.getByText(/124,000,000/).filter({ visible: true }).first()).toBeVisible();
});

test("지분 증여 · 전체 주택 시가표준액 비움 → 6단계에서 차단 → 그 자리에서 4억 입력 → 12% 37,200,000원", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("housing");
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await next(page);

  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "300000000");
  await fillAndVerify(page.getByPlaceholder("금액 입력"), "200000000"); // 지분분
  await next(page);
  await next(page);
  await page.getByRole("switch", { name: /조정대상지역 내 주택/ }).click();
  await page.getByText("기타 (중과 배제 불가)", { exact: true }).click();

  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calc.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await page.getByRole("radio", { name: /^공동주택/ }).click();
  await page.getByRole("switch", { name: /지분 취득/ }).click();
  const whole = page.getByTestId("gift-share-whole-standard");
  await expect(whole).toBeVisible();
  await calc.click();
  await expect(page.getByText(/지분만 증여받으면/)).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/gift-std-share-blocked.png", fullPage: true });

  await fillAndVerify(whole, "400000000");
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.totalTax).toBe(37_200_000);
  await expect(page.getByText(/37,200,000/).filter({ visible: true }).first()).toBeVisible();
});

test("부속토지만 증여 · 전체 값 비움 → 4단계에서 차단 → 「물건 상세」에서 4억 입력 → 12% 37,200,000원", async ({ page }) => {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("housing");
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("07");
  await page.getByPlaceholder("DD").first().fill("01");
  await next(page);

  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "300000000");
  await fillAndVerify(page.getByPlaceholder("금액 입력"), "200000000"); // 부속토지
  await page.getByRole("switch", { name: /주택의 부속토지만 취득/ }).click();
  await next(page);
  await next(page);
  await page.getByRole("switch", { name: /조정대상지역 내 주택/ }).click();
  await page.getByText("기타 (중과 배제 불가)", { exact: true }).click();
  await next(page);
  await next(page); // 4단계 — 여기서 막힌다
  await expect(page.getByText(/부속토지만 증여받으면/)).toBeVisible();

  const back = page.getByRole("button", { name: "이전", exact: true });
  await back.click();
  await back.click();
  await back.click();
  const whole = page.getByTestId("house-land-whole-standard");
  await expect(whole).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/gift-std-house-land.png", fullPage: true });
  await fillAndVerify(whole, "400000000");

  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calc.isVisible()); i++) {
    await next(page);
    await page.waitForTimeout(300);
  }
  await page.getByRole("radio", { name: /^공동주택/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  expect(resp.request().postDataJSON()).toMatchObject({ isHouseLandOnly: true, wholeHouseStandardValue: 400_000_000 });
  const json = (await resp.json()) as Record<string, unknown>;
  const data = (json.data ?? json) as Record<string, unknown>;
  expect(data.totalTax).toBe(37_200_000);
});
