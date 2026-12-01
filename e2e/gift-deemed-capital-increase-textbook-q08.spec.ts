import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재(회계사 16 · 문제 08 «불공정자본거래 — 증자(2)») 화면 출력 대조.
 * 「상증법」§39①2호 가목 · 「상증령」§29②3호 — 고가 증자 · 실권주 지분비율 재배정.
 * 손계산: ㉯ 30,000 · 홍미진 이익 = (40,000−30,000) × 30,000주 × (40,000 ÷ 50,000) = 240,000,000 (증여자 홍길동).
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-increase-case-anchor.test.ts [CI-S39-T08]
 */

async function fillRow(page: Page, idx: number, name: string, pre: string, entitled: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(entitled);
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

test("교재 문제08 — 수증자 홍미진 · 증여자 홍길동 · 증여재산가액 240,000,000 · 김대원 과세 제외", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("7");
  await dialog.getByLabel("일", { exact: true }).fill("1");

  await page.getByTestId("ci-alloc-direction-high").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("20000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("40000");
  await page.getByTestId("ci-alloc-add-row").click();
  await page.getByTestId("ci-alloc-add-row").click();

  await fillRow(page, 0, "홍길동", "40000", "40000", "80000", "40000"); // 인수자(증여자)
  await fillRow(page, 1, "김대원", "20000", "20000", "0", "0"); // 포기자 · 특수관계 없음
  await fillRow(page, 2, "홍미진", "30000", "30000", "0", "0"); // 포기자 · 홍길동의 딸
  await fillRow(page, 3, "박이안", "10000", "10000", "20000", "10000"); // 인수자 · 특수관계 없음

  // 특수관계: 홍미진 ← 홍길동(sh-1)
  await page.getByTestId("ci-alloc-related-2-sh-1").click();

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("240,000,000"); // 홍미진 합계
  await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("240,000,000"); // 홍미진 ← 홍길동
  await expect(page.getByTestId("ci-alloc-reconciliation")).toContainText("증감 합계 = 0");
  await expect(page.getByTestId("ci-alloc-donee-select")).toHaveCount(0); // 과세 수증자 1명 — 선택 UI 없음
  await expectNoPageHScroll(page);

});
