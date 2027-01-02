/**
 * 주식 리뷰 묶음 I — 단기·장기 혼합 세율(ST-48·50) · 분할의 증권거래세(ST-49) · 개별법 배정(ST-42) · 이동평균 안내(ST-52)
 * 설계: docs/02-design/features/stock-review-medium-I.design.md
 *
 * 모두 코스피 · 본인 지분율 5%(대주주) · 중소기업 아님. 세액은 설계서의 손계산이다.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { gotoStockTransferTax } from "./_helpers/stock-item-fill";

type Row = [date: string, shares: string, perShare: string];

const field = (scope: Page | Locator, label: string | RegExp) =>
  scope.locator('[data-slot="field-card"]').filter({ hasText: label }).first();

async function fillDate(scope: Locator, ymd: string) {
  const [y, m, d] = ymd.split("-");
  await scope.locator('input[aria-label="연도"]').first().fill(y);
  await scope.locator('input[aria-label="월"]').first().fill(m);
  await scope.locator('input[aria-label="일"]').first().fill(d);
}

async function fillLot(card: Locator, [date, shares, perShare]: Row) {
  await fillDate(card, date);
  await field(card, /^주식수/).locator("input").first().fill(shares);
  await card.locator(`div:has(> label:has-text('1주당 단가')) input[type="text"]`).first().fill(perShare);
}

/** 1단계 — 분할 양도. 대주주 판정은 양도일을 쓰므로 지분율을 마지막에 넣는다 */
async function fillSplit(page: Page, buys: Row[], sale: Row) {
  await page.getByPlaceholder("종목명을 입력하세요").fill("예제라마");
  await page.getByRole("radio", { name: "코스피" }).first().click();
  await page.getByRole("radio", { name: "분할 양도" }).first().click();
  for (const [i, row] of buys.entries()) {
    await page.getByRole("button", { name: /매수 행 추가/ }).click();
    await fillLot(page.locator("div.border-amber-300").filter({ hasText: `매수 #${i + 1}` }), row);
  }
  await page.getByRole("button", { name: /매도 행 추가/ }).click();
  await fillLot(page.locator("div.border-emerald-300").filter({ hasText: "매도 #1" }), sale);
  await field(page, "발행주식 총수").locator("input").first().fill("10000000");
  await field(page, "본인 단독 지분율").locator("input").first().fill("5");
}

async function toStep3(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
}

async function calculate(page: Page) {
  await fillDate(page.locator("body"), "2026-08-31"); // 신고일 (3단계 첫 날짜 칸)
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
  test.setTimeout(150_000);
  await gotoStockTransferTax(page);
});

test("I-1: 단기·장기 혼합 — 세율 구분별 합계에 세율을 적용하고 신고서가 두 과세표준을 나눠 적는다", async ({ page }) => {
  await fillSplit(
    page,
    [
      ["2020-01-02", "5000", "9000"],
      ["2026-01-02", "5000", "10000"],
    ],
    ["2026-04-20", "10000", "30000"],
  );
  await page.getByText("선입선출법", { exact: true }).click();
  await toStep3(page);

  const result = await calculate(page);
  expect(result.calculatedTax).toBe(50_250_000);
  await expect(page.getByTestId("lot-detail-row-rate-group")).toHaveText(["20~25%", "30%"], { timeout: 30_000 });
  await expect(page.getByTestId("lot-detail-mixed-rate")).toContainText("단기분 과세표준 97,500,000 × 30% = 29,250,000");
  await expect(page.getByTestId("lot-detail-mixed-rate")).toContainText("장기분 과세표준 105,000,000 × 20% = 21,000,000");
  await expect(page.locator("tr").filter({ hasText: "22-1." }).first()).toContainText("97,500,000");
  await expect(page.locator("tr").filter({ hasText: "22-2." }).first()).toContainText("105,000,000");
  await expect(page.locator("tr").filter({ hasText: "23. 적용 세율" }).first()).toContainText("단기 30% · 장기 20%");
});

test("I-2: 분할 · 이동평균 — 안내 문구와 3단계 증권거래세가 매도 건 합계를 쓴다", async ({ page }) => {
  await fillSplit(page, [["2020-01-02", "2000", "10000"]], ["2026-04-20", "2000", "30000"]);
  await page.getByText("이동평균법", { exact: true }).click();
  await expect(page.getByText("총평균법")).toHaveCount(0);
  await expect(page.getByText(/참고용 평균단가/).first()).toContainText("10,000");
  await toStep3(page);

  const stx = page.locator("div").filter({ has: page.getByText("증권거래세 참고 (정보용)", { exact: true }) }).last();
  await expect(stx).toContainText("양도가액 60,000,000");
  await expect(stx).toContainText("120,000");
  const result = await calculate(page);
  expect(result.securitiesTransactionTax.totalTax).toBe(120_000);
});

test("I-3: 개별법 — 매도일 뒤에 산 매수 건에 배정하면 막고, 앞선 매수 건으로 바꾸면 간다", async ({ page }) => {
  await fillSplit(
    page,
    [
      ["2021-03-02", "1000", "10000"],
      ["2026-05-15", "1000", "10000"],
    ],
    ["2026-04-20", "1000", "50000"],
  );
  await page.getByText("개별법", { exact: true }).click();
  await page.getByRole("button", { name: "+ 매칭 추가" }).click();
  await field(page, "매칭 주식수").locator("input").first().fill("1000");
  const lot = field(page, /^매수 건/).locator('[role="combobox"]');
  await lot.click();
  await page.getByRole("option", { name: "매수 #2 · 2026-05-15" }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/매도일\(2026-04-20\) 뒤에 취득해/).first()).toBeVisible({ timeout: 10_000 });

  await lot.click();
  await page.getByRole("option", { name: "매수 #1 · 2021-03-02" }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
});
