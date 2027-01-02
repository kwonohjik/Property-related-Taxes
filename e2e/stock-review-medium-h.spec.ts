/**
 * 주식 리뷰 묶음 H — 합계 총액(ST-32) · 교환 × 일자별 다건(ST-30) · 증여 건별 이월과세(ST-28) · 증여자 환산 기준시가(ST-26)
 * 설계: docs/02-design/features/stock-review-medium-H.design.md
 *
 * 모두 비상장 비대주주 · 양도 2026-04-20. 세액은 설계서의 손계산이다.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { fillByLabel, fillCombinedHolding, gotoStockTransferTax } from "./_helpers/stock-item-fill";

type Ymd = [string, string, string];

const field = (page: Page, label: string) =>
  page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();

async function fillDate(scope: Locator, [y, m, d]: Ymd) {
  await scope.locator('input[aria-label="연도"]').first().fill(y);
  await scope.locator('input[aria-label="월"]').first().fill(m);
  await scope.locator('input[aria-label="일"]').first().fill(d);
}

async function fillStep1(page: Page, acquisition: Ymd, shares: string) {
  await page.getByPlaceholder("종목명을 입력하세요").fill("예제가나");
  await page.getByRole("radio", { name: "비상장" }).first().click();
  await fillCombinedHolding(page);
  await fillDate(field(page, "취득일"), acquisition);
  await fillDate(field(page, "양도일"), ["2026", "04", "20"]);
  await field(page, "양도 주식수").locator("input").first().fill(shares);
  await field(page, "발행주식 총수").locator("input").first().fill("1000000");
}

async function toStep2(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
}

/** 매수 lot 카드 — 「매수 #n」 라벨을 가진 가장 바깥 카드(`stock-fb-97-2-4-lots.spec.ts`와 같은 셀렉터) */
const lotCard = (page: Page, n: number) =>
  page.locator("div.rounded.border.border-amber-300").filter({ hasText: `매수 #${n}` }).first();
const lotInput = (card: Locator, label: string) => card.locator(`div:has(> label:has-text('${label}')) input[type="text"]`).first();

async function fillLot(card: Locator, date: Ymd, shares: string, perShare: string) {
  await fillDate(card, date);
  await card.locator('[data-slot="field-card"]').filter({ hasText: /^주식수/ }).locator("input").first().fill(shares);
  await lotInput(card, "1주당 단가").fill(perShare);
}

/** 3단계 신고일을 넣고 계산한다 — 응답의 result */
async function calculate(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await fillDate(page.locator("body"), ["2026", "08", "31"]);
  const response = page.waitForResponse(
    (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok(), await resp.text()).toBeTruthy();
  return (await resp.json()).result;
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
});

test("H-1: 나누어떨어지지 않는 합계 + 일자별 다건 — 합계가 그대로 양도가액이다", async ({ page }) => {
  await fillStep1(page, ["2020", "01", "02"], "300");
  await toStep2(page);
  await fillByLabel(page, "양도가액 합계", "1000000");
  await page.getByText("일자별 다건", { exact: true }).click();
  await page.getByRole("button", { name: /매수 행 추가/ }).click();
  await fillLot(lotCard(page, 1), ["2020", "01", "02"], "100", "300");
  await fillLot(lotCard(page, 2), ["2025", "08", "04"], "200", "300");
  await expect(page.getByText("역산합니다")).toHaveCount(0);

  const result = await calculate(page);
  expect(result.transferPrice).toBe(1_000_000);
  await expect(page.getByTestId("lot-detail-row-sale")).toHaveText(["333,333", "666,667"], { timeout: 30_000 });
  await expect(page.getByTestId("lot-detail-sale-price-note")).toBeVisible();
});

test("H-2: 교환 + 일자별 다건 — 계산되고 양도가액은 교환 합계다", async ({ page }) => {
  await fillStep1(page, ["2020", "01", "02"], "1000");
  await toStep2(page);
  await page.locator('input[name="transferPriceMode"][value="exchange"]').first().check();
  await page.getByRole("textbox", { name: "부동산 가액" }).fill("100000000");
  await page.getByRole("textbox", { name: "채무면제액" }).fill("50000000");
  await page.getByRole("textbox", { name: "현금" }).first().fill("30000000");
  await page.getByText("일자별 다건", { exact: true }).click();
  await fillLot(lotCard(page, 1), ["2020", "01", "02"], "1000", "100000");

  const result = await calculate(page);
  expect(result.transferPrice).toBe(180_000_000);
  expect(result.finalTax).toBe(15_500_000);
  await expect(page.getByTestId("lot-detail-row-sale")).toHaveText(["180,000,000"], { timeout: 30_000 });
});

test("H-3: 한 종목에 증여 두 건 — 건마다 적용 여부를 정하고 비교표를 따로 보인다", async ({ page }) => {
  await fillStep1(page, ["2025", "08", "04"], "1000");
  await toStep2(page);
  await fillByLabel(page, "양도가액 합계", "100000000");
  await page.getByText("일자별 다건", { exact: true }).click();
  await page.getByRole("button", { name: /매수 행 추가/ }).click();
  for (const [n, donorPrice] of [[1, "10000"], [2, "65000"]] as const) {
    const card = lotCard(page, n);
    await card.locator('[data-slot="field-card"]').filter({ hasText: /^취득원인/ }).locator('[role="combobox"]').click();
    await page.getByRole("option", { name: "이월과세(증여)" }).click();
    await fillLot(card, ["2025", "08", "04"], "500", "40000");
    await fillDate(card.locator('[data-slot="field-card"]').filter({ hasText: /^증여자 취득일/ }), ["2015", "03", "02"]);
    await lotInput(card, "증여자 취득가액 (1주당)").fill(donorPrice);
    await card.getByRole("radio", { name: "배우자" }).first().click();
  }

  const result = await calculate(page);
  expect(result.finalTax).toBe(14_500_000);
  const units = page.getByTestId("carryover-unit");
  await expect(units).toHaveCount(2, { timeout: 30_000 });
  await expect(units.nth(0)).toContainText("적용(①) ← 채택");
  await expect(units.nth(1)).toContainText("미적용 ← 채택");
  await expect(page.getByTestId("carryover-multi-unit-note")).toBeVisible();
});

test("H-4: 증여자 환산인데 취득 당시 기준시가가 비면 다음 단계로 가지 못하고, 넣으면 간다", async ({ page }) => {
  await fillStep1(page, ["2025", "08", "04"], "1000");
  await page.getByRole("radio", { name: "이월과세(증여)" }).first().click();
  await fillDate(page.locator('[data-slot="field-card"]').filter({ hasText: "증여자 취득일 (§104②2)" }).first(), ["2015", "03", "02"]);
  await page.getByRole("radio", { name: "배우자" }).first().click();
  await page.getByRole("radio", { name: "환산취득가" }).click();

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/증여자 취득 당시 기준시가\(1주당\)를 입력하세요/).first()).toBeVisible({ timeout: 10_000 });
  const std = page.locator('[data-slot="field-card"]').filter({ hasText: "증여자 취득 당시 기준시가" }).locator("input").first();
  await expect(std).toBeVisible();

  await std.fill("50000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByRole("textbox", { name: "양도가액 합계" })).toBeVisible({ timeout: 10_000 });
});
