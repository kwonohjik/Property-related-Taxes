/**
 * 주식 리뷰 묶음 G — 종목 변경(ST-18) · 일자별 평균(ST-19) · 상장일 변경(ST-17) · 없는 날짜(ST-22)
 * 설계: docs/02-design/features/stock-review-medium-G.design.md
 */
import { expect, test, type Page } from "@playwright/test";
import { setStockConversionMode, setTransferStdInputMode, transferStdPriceInput } from "./_helpers/stock-conversion";
import { fillByLabel, gotoStockTransferTax } from "./_helpers/stock-item-fill";

const field = (page: Page, label: string) =>
  page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();
const dateCell = (page: Page, iso: string) => page.locator("[data-slot-idx]").filter({ hasText: iso }).locator("input");

/** 키움은 부르지 않는다 — 종목명 검색은 「예제다라」만 찾고, 코드 조회는 미설정으로 답한다 */
async function mockKiwoom(page: Page) {
  await page.route("**/api/kiwoom/search-by-name", async (route) => {
    const { query } = route.request().postDataJSON() as { query: string };
    const matches =
      query === "예제다라"
        ? [
            {
              stockCode: "222222",
              stockName: "예제다라",
              marketCode: "10",
              marketName: "코스닥",
              marketTypeStore: "kosdaq",
              tradingHalt: false,
              adminIssue: false,
            },
          ]
        : [];
    await route.fulfill({ json: { matches } });
  });
  await page.route("**/api/kiwoom/search", (route) =>
    route.fulfill({ status: 503, json: { error: "missing_env", message: "키움 API 미설정" } }),
  );
}

async function fillStep1(page: Page) {
  await page.getByPlaceholder("종목명을 입력하세요").fill("예제가나");
  await page.getByRole("radio", { name: "코스닥" }).first().click();
  const y = page.locator('input[type="text"][aria-label="연도"]');
  const m = page.locator('input[type="text"][aria-label="월"]');
  const d = page.locator('input[type="text"][aria-label="일"]');
  await y.nth(0).fill("2020");
  await m.nth(0).fill("01");
  await d.nth(0).fill("02");
  await y.nth(1).fill("2026");
  await m.nth(1).fill("06");
  await d.nth(1).fill("10");
  await field(page, "양도 주식수").locator("input").first().fill("10000");
  await field(page, "발행주식 총수").locator("input").first().fill("1000000");
}

async function gotoStep2Estimated(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "300000000");
  await page.getByRole("radio", { name: "환산취득가" }).first().click();
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await mockKiwoom(page);
  await gotoStockTransferTax(page);
  await fillStep1(page);
});

test("G-1: 목록에서 다른 종목을 고르면 발행주식총수를 비우고 알린다", async ({ page }) => {
  const code = page.getByPlaceholder("6자리 숫자");
  await code.fill("111111");
  await code.blur();
  await expect(field(page, "발행주식 총수").locator("input").first()).toHaveValue("1,000,000");

  await page.getByPlaceholder("종목명을 입력하세요").fill("예제다라");
  await page.locator("li").filter({ hasText: "222222" }).click();

  await expect(code).toHaveValue("222222");
  await expect(page.getByTestId("stock-change-reset-notice")).toBeVisible();
  await expect(field(page, "발행주식 총수").locator("input").first()).toHaveValue("");
});

test("G-2: 일자별 → 직접 → 일자별로 돌아오면 표 평균이 다시 쓰인다", async ({ page }) => {
  await gotoStep2Estimated(page);
  await setTransferStdInputMode(page, "daily");
  await dateCell(page, "2026-06-10").fill("20000");
  await setTransferStdInputMode(page, "direct");
  await transferStdPriceInput(page).fill("25000");
  await setTransferStdInputMode(page, "daily");
  await setTransferStdInputMode(page, "direct");
  await expect(transferStdPriceInput(page)).toHaveValue("20,000");
});

test("G-3: 상장일을 바꾸면 옛 구간의 종가가 새 날짜 칸에 남지 않는다", async ({ page }) => {
  await gotoStep2Estimated(page);
  await setStockConversionMode(page, "post_listing");
  const listing = field(page, "상장일");
  await listing.getByLabel("연도").fill("2021");
  await listing.getByLabel("월").fill("03");
  await listing.getByLabel("일").fill("02");
  await dateCell(page, "2021-03-02").fill("20000");
  await listing.getByLabel("월").fill("06");
  await listing.getByLabel("일").fill("01");
  await expect(dateCell(page, "2021-06-01")).toHaveValue("");
});

test("G-4: 양도일의 월을 0에서 멈추면 다음 단계로 가지 못한다", async ({ page }) => {
  await page.locator('input[type="text"][aria-label="월"]').nth(1).fill("0");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/양도일을 입력하세요/).first()).toBeVisible();
  await expect(page.locator('input[type="text"][aria-label="월"]').nth(1)).toHaveValue("0");
});
