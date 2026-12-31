/**
 * 부동산 외 취득의 세율(지방세법 §12①) — 종류를 고르지 않으면 다음 단계로 가지 않고, 고르면 그 세율로 계산한다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-non-realty-rate.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

async function start(page: Page, propertyType: string, price = "50000000") {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption(propertyType);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), price);
  await page.getByPlaceholder("YYYY").first().fill("2026");
  await page.getByPlaceholder("MM").first().fill("06");
  await page.getByPlaceholder("DD").first().fill("10");
}

async function calculate(page: Page) {
  const calc = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 7 && !(await calc.isVisible()); i++) {
    await page.getByRole("button", { name: /다음/ }).click();
    await page.waitForTimeout(300);
  }
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calc.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  return { sent: resp.request().postDataJSON() as Record<string, unknown>, data: (json.data ?? json) as Record<string, unknown> };
}

test("비영업용 승용차 5천만원 — 종류 미선택은 막고, 선택하면 7% = 3,500,000원", async ({ page }) => {
  await start(page, "vehicle");
  const kind = page.getByTestId("acq-non-realty-kind");
  await expect(kind).toBeVisible();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText(/차량 종류를 선택하세요/).first()).toBeVisible();
  await kind.getByText("비영업용 승용자동차 — 7%").click();
  await page.screenshot({ path: "e2e/_artifacts/non-realty-kind.png", fullPage: true });
  const { sent, data } = await calculate(page);
  expect(sent.nonRealtyKind).toBe("car_passenger");
  expect(data).toMatchObject({ acquisitionTax: 3_500_000, localEducationTax: 0, ruralSpecialTax: 0, totalTax: 3_500_000 });
  await expect(page.getByText(/3,500,000/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/지방세법 §12①2호/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/non-realty-result.png", fullPage: true });
});

test("회원권 5천만원 — 종류를 묻지 않고 2%, 지방교육세 없음", async ({ page }) => {
  await start(page, "membership");
  await expect(page.getByTestId("acq-non-realty-kind")).toHaveCount(0);
  const { data } = await calculate(page);
  expect(data).toMatchObject({ acquisitionTax: 1_000_000, localEducationTax: 0, ruralSpecialTax: 100_000, totalTax: 1_100_000 });
});

test("승용차 신고 5천만원 · 시가표준액 6천만원 — 시가표준액으로 과세", async ({ page }) => {
  await start(page, "vehicle");
  await page.getByTestId("acq-non-realty-kind").getByText("비영업용 승용자동차 — 7%").click();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText("특수관계인 간 거래")).toHaveCount(0);
  await expect(page.getByTestId("vehicle-price-exception")).toHaveCount(0);
  await fillAndVerify(page.getByTestId("acq-standard-value"), "60000000");
  await expect(page.getByTestId("vehicle-price-exception")).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/vehicle-tax-base.png", fullPage: true });
  const first = await calculate(page);
  expect(first.sent.vehiclePriceException).toBeUndefined();
  expect(first.data).toMatchObject({ taxBase: 60_000_000, acquisitionTax: 4_200_000 });
  await expect(page.getByText(/원보다 적어 시가표준액을 과세표준으로/).filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/vehicle-tax-base-result.png", fullPage: true });
});

test("승용차 수입 — 시가표준액보다 적어도 신고가액으로 과세", async ({ page }) => {
  await start(page, "vehicle");
  await page.getByTestId("acq-non-realty-kind").getByText("비영업용 승용자동차 — 7%").click();
  await page.getByRole("button", { name: /다음/ }).click();
  await fillAndVerify(page.getByTestId("acq-standard-value"), "60000000");
  await page.getByTestId("vehicle-price-exception").getByText("수입으로 취득").click();
  const { sent, data } = await calculate(page);
  expect(sent.vehiclePriceException).toBe("import");
  expect(data).toMatchObject({ taxBase: 50_000_000, acquisitionTax: 3_500_000 });
});

test("주택의 부속토지만 특수관계인에게서 취득 — 전체 주택으로 환산한 차액 3억원으로 판정", async ({ page }) => {
  await start(page, "land", "3850000000");
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText("주택의 부속토지만 취득", { exact: true })).toHaveCount(0);
  await fillAndVerify(page.getByPlaceholder("공시지가 단가"), "2000000");
  await page.getByPlaceholder("면적 입력").fill("1000");
  await page.getByText("특수관계인 간 거래").click();
  await fillAndVerify(page.getByPlaceholder("시가 기준 금액"), "4000000000");
  await page.getByText("주택의 부속토지만 취득", { exact: true }).click();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText(/시가표준액을 모두 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("house-land-whole-standard"), "4000000000");
  await page.screenshot({ path: "e2e/_artifacts/house-land-only.png", fullPage: true });
  const { sent, data } = await calculate(page);
  expect(sent).toMatchObject({ isHouseLandOnly: true, wholeHouseStandardValue: 4_000_000_000 });
  expect(data).toMatchObject({ taxBase: 4_000_000_000 });
  await page.screenshot({ path: "e2e/_artifacts/house-land-only-result.png", fullPage: true });
});

test("건물에서 특수관계인을 켠 뒤 선박으로 바꾸면 칸이 없고 거래금액으로 과세 — 부당행위계산은 부동산만(영 §18의2)", async ({ page }) => {
  await start(page, "building", "600000000");
  // 건축물은 3단계가 「지역·관계」(수도권만)
  await expect(page.getByText("지역·관계").filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /다음/ }).click();
  await page.getByText("특수관계인 간 거래").click();
  await fillAndVerify(page.getByPlaceholder("시가 기준 금액"), "1000000000");
  await page.getByRole("button", { name: "이전", exact: true }).click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("vessel");
  await page.getByTestId("acq-non-realty-kind").getByText("그 밖의 선박 — 2%").click();
  await page.getByRole("button", { name: /다음/ }).click();
  await expect(page.getByText("특수관계인 간 거래")).toHaveCount(0);
  await page.screenshot({ path: "e2e/_artifacts/vessel-no-related-party.png", fullPage: true });
  const { sent, data } = await calculate(page);
  expect(sent.isRelatedParty).toBeUndefined();
  expect(data).toMatchObject({ taxBase: 600_000_000, acquisitionTax: 12_000_000 });
  // 「선택 · 없으면 신고가액으로 과세」이므로, 거래금액으로 과세한 선박에 시가표준액을 입력하라고 하지 않는다
  await expect(page.getByText(/시가표준액 미입력|0으로 처리/)).toHaveCount(0);
  await expect(page.getByText(/주택공시가격 또는 개별공시지가/)).toHaveCount(0);
  // 주택이 아닌 물건에는 주택용 판정 흐름·주택 수 검산이 없다
  await expect(page.getByText("중과세율 결정 흐름")).toHaveCount(0);
  await expect(page.getByText(/보유 주택 목록을 입력하면/)).toHaveCount(0);
  for (const s of ["주택 현황", "중과 분기", "지역·관계", "감면·배제 가능성"]) await expect(page.getByText(s, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: "e2e/_artifacts/vessel-no-related-party-result.png", fullPage: true });
});
