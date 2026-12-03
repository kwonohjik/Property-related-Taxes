import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재 계산사례 「고가 발행한 신주를 제3자 직접배정 및 주주에게 초과배정한 경우」 화면 출력 대조.
 * 「상증법」§39①2호 다목·라목 · 「상증령」§29②3호 — 인수 포기자와 인수자가 특수관계이면 차액비율·3억 요건 불문 과세.
 * 증자 전 100,000주(㉮ 10,000) · 신주 100,000주 × 20,000 · 병·정 포기 → 갑 초과배정 20,000 · 을(주주 아님) 직접배정 30,000.
 * 해답: 병 200,000,000(갑 80,000,000 + 을 120,000,000) · 정 50,000,000(갑 20,000,000 + 을 30,000,000). 증자일은 교재 미기재(임의).
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-increase-textbook-case6.anchor.test.ts
 */

async function fillRow(page: Page, idx: number, name: string, pre: string, entitled: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(entitled);
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

async function calcCapTable(page: Page, related: boolean) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2025");
  await gd.getByLabel("월").fill("8");
  await gd.getByLabel("일", { exact: true }).fill("1");

  await page.getByTestId("ci-alloc-direction-high").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("20000");
  await page.getByTestId("ci-alloc-add-row").click();
  await page.getByTestId("ci-alloc-add-row").click();

  await fillRow(page, 0, "갑", "50000", "50000", "70000", "20000"); // 父 균등 인수 50,000 + 초과배정 20,000(증여자)
  await fillRow(page, 1, "을", "0", "0", "30000", "30000"); // 母 주주 아님 · 제3자 직접배정 30,000(증여자)
  await fillRow(page, 2, "병", "40000", "40000", "0", "0"); // 子 포기자(수증자)
  await fillRow(page, 3, "정", "10000", "10000", "0", "0"); // 子 포기자(수증자)
  if (related) {
    for (const row of [2, 3]) {
      await page.getByTestId(`ci-alloc-related-${row}-sh-1`).click(); // 병·정 ↔ 갑
      await page.getByTestId(`ci-alloc-related-${row}-sh-2`).click(); // 병·정 ↔ 을
    }
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("교재 사례6 — 고가 증자 · 초과배정 + 제3자 직접배정", () => {
  test("특수관계 있음 — 병 200,000,000(갑 80M+을 120M) · 정 50,000,000(갑 20M+을 30M) · 검증내역", async ({ page }) => {
    await calcCapTable(page, true);

    await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("200,000,000"); // 병
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("80,000,000"); // 병 ← 갑
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-2")).toHaveText("120,000,000"); // 병 ← 을
    await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveText("50,000,000"); // 정
    await expect(page.getByTestId("ci-alloc-split-value-sh-4-sh-1")).toHaveText("20,000,000"); // 정 ← 갑
    await expect(page.getByTestId("ci-alloc-split-value-sh-4-sh-2")).toHaveText("30,000,000"); // 정 ← 을

    const rec = page.getByTestId("ci-alloc-reconciliation");
    await expect(rec).toContainText("증감 합계 = 0");
    const cells = (name: string) => rec.getByRole("row").filter({ hasText: name }).locator("td");
    await expect(cells("갑")).toHaveText(["갑", "500,000,000", "1,400,000,000", "1,800,000,000", "-100,000,000"]);
    await expect(cells("을")).toHaveText(["을", "0", "600,000,000", "450,000,000", "-150,000,000"]);
    await expect(cells("병")).toHaveText(["병", "400,000,000", "0", "600,000,000", "200,000,000"]);
    await expect(cells("정")).toHaveText(["정", "100,000,000", "0", "150,000,000", "50,000,000"]);
    await expectNoPageHScroll(page);
  });

  test("특수관계 없음 — 병·정 과세 제외(§39①2호 특수관계 요건) · 검증내역은 보존", async ({ page }) => {
    await calcCapTable(page, false);

    // 수증자 블록은 남되 0원 — 증여자별 행에 제외 사유가 붙는다 (부재 단언 `toHaveCount(0)`은 결과 렌더 전에도 참이라 쓰지 않는다)
    await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("0"); // 병
    await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveText("0"); // 정
    await expect(page.getByTestId("ci-alloc-split-sh-3-sh-1")).toContainText("특수관계 부재(§39①2호)"); // 병 ← 갑
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("0");
    const rec = page.getByTestId("ci-alloc-reconciliation");
    await expect(rec.getByRole("row").filter({ hasText: "병" }).locator("td")).toHaveText(["병", "400,000,000", "0", "600,000,000", "200,000,000"]);
  });
});
