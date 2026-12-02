import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 계산사례 「고가발행 실권주를 재배정하는 경우」 — 「상증법」§39①2호 가목 · 「상증령」§29②3호.
 * 수증자 합계·증여자별 분할 화면은 gift-deemed-capital-increase.spec.ts 「사례4」가 고정한다.
 * 여기는 교재 「4. 검증내역」 표의 전 칸과 단건 입력 경로다.
 * 손계산·근거: __tests__/tax-engine/gift-deemed/capital-increase-textbook-case4.anchor.test.ts
 */

async function openType(page: Page, type: "capital_increase" | "capital_increase_allocation") {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId(`deemed-type-${type}`).click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").first().fill("2025");
  await dialog.getByLabel("월").first().fill("7");
  await dialog.getByLabel("일", { exact: true }).first().fill("1");
}

async function fillRow(page: Page, idx: number, name: string, pre: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(pre); // 100% 증자라 당초배정 = 증자 전 보유
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

test.describe("교재 사례 — 고가 증자 · 실권주 재배정", () => {
  test("cap-table 검증내역 표 — 주주별 4칸이 교재와 일치", async ({ page }) => {
    await openType(page, "capital_increase_allocation");
    await page.getByTestId("ci-alloc-direction-high").click();
    await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
    await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("30000");
    await page.getByTestId("ci-alloc-add-row").click();
    await page.getByTestId("ci-alloc-add-row").click();

    await fillRow(page, 0, "갑", "50000", "80000", "30000");
    await fillRow(page, 1, "을", "10000", "20000", "10000");
    await fillRow(page, 2, "병", "30000", "0", "0");
    await fillRow(page, 3, "정", "10000", "0", "0");
    for (const id of ["2-sh-1", "2-sh-2", "3-sh-1", "3-sh-2"]) await page.getByTestId(`ci-alloc-related-${id}`).click();

    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const rows = page.getByTestId("ci-alloc-reconciliation").locator("tbody tr");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0).locator("td")).toHaveText(["갑", "500,000,000", "2,400,000,000", "2,600,000,000", "-300,000,000"]);
    await expect(rows.nth(1).locator("td")).toHaveText(["을", "100,000,000", "600,000,000", "600,000,000", "-100,000,000"]);
    await expect(rows.nth(2).locator("td")).toHaveText(["병", "300,000,000", "0", "600,000,000", "300,000,000"]);
    await expect(rows.nth(3).locator("td")).toHaveText(["정", "100,000,000", "0", "200,000,000", "100,000,000"]);
  });

  // [이익 귀속 주식수(= 포기자 본인의 실권주수), 특수관계인이 인수한 실권주수, 기대값]
  for (const [label, forfeited, related, expected] of [
    ["병 ← 갑(부)", "30000", "30000", "225,000,000"],
    ["정 ← 을(모)", "10000", "10000", "25,000,000"],
  ] as const) {
    test(`단건 가목 ${label} → ${expected}`, async ({ page }) => {
      await openType(page, "capital_increase");
      await page.getByTestId("ci-direction-high").click();
      await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
      await page.getByPlaceholder("증자 전 발행주식총수").fill("100000");
      await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("30000");
      await page.getByPlaceholder("증자 주식수").fill("100000");
      await page.getByPlaceholder("포기한 주주의 실권주수").fill(forfeited);
      await page.getByPlaceholder("특수관계인이 인수한 신주수").fill(related);
      await page.getByPlaceholder("분모 신주수").fill("40000");

      await page.getByTestId("deemed-detail-confirm").click();
      await page.getByTestId("deemed-calc-btn").click();

      // 정확 일치 — 부분 일치는 "25,000,000" ⊂ "225,000,000"이라 구별력이 없다
      await expect(page.getByTestId("deemed-result-value")).toHaveText(expected);
    });
  }
});
