import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: cap-table 고가 혼합(일부 재배정 + 일부 소멸) — 나목분을 자기 몫 인수 신주수 비율로 배분(사용자 결정 2026-12-04).
 * 증자 전 100,000주 × 10,000 · 인수가 30,000. 갑(을의 특수관계) 40,000 + 재배정 10,000 · 을 30,000 포기 · 병 30,000.
 * 갑→을 199,988,571 (종전 227,748,341 · 호별 손계산 200,016,000). 엔진 anchor: capital-increase-allocation-high-mixed.anchor.test.ts
 */
async function fillRow(page: Page, idx: number, name: string, pre: string, sub: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(pre);
  await row.getByPlaceholder("실제 인수 신주수").fill(sub);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

test("고가 혼합 — 갑→을 199,988,571 · 비특수관계 병 0", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2025");
  await gd.getByLabel("월").fill("7");
  await gd.getByLabel("일", { exact: true }).fill("1");
  await page.getByTestId("ci-alloc-direction-high").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("30000");
  await page.getByTestId("ci-alloc-add-row").click();
  await fillRow(page, 0, "갑", "40000", "50000", "10000");
  await fillRow(page, 1, "을", "30000", "0", "0");
  await fillRow(page, 2, "병", "30000", "30000", "0");
  await page.getByTestId("ci-alloc-related-0-sh-2").click(); // 갑 ↔ 을
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("199,988,571");
  await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-3")).toHaveText("0");
});
