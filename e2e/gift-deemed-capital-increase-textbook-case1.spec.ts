import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재 «증자에 따른 이익의 증여» 사례1(저가 발행 · 부친 인수포기분을 子가 인수) 화면 출력 대조.
 * 「상증법」§39①1호 가목 · 「상증령」§29②3호 — 신주 저가 발행 + 실권주 재배정은 특수관계·30%·3억 요건 불문 과세.
 * 증자 전 50,000주(㉮ 30,000) · 신주 50,000주 × 10,000 · 갑(父) 25,000 포기 → 을(子) 재배정.
 * 손계산: ㉯ (50,000×30,000 + 50,000×10,000) ÷ 100,000 = 20,000 · 을 이익 = (20,000−10,000) × 25,000 = 250,000,000 (증여자 갑).
 * 검증내역: 갑 750M→500M(−250M) · 을 450M+400M→1,100M(+250M) · 소액주주 300M+100M→400M(0) · 합계 증감 0.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-increase-case-anchor.test.ts [CI-S39-C1] · [CI-S39-C1-TABLE]
 */

async function fillRow(page: Page, idx: number, name: string, pre: string, entitled: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(entitled);
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

test("교재 사례1 — 수증자 을 · 증여자 갑 · 증여재산가액 250,000,000 · 검증내역 갑 −250,000,000 · 소액주주 0", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("7");
  await dialog.getByLabel("일", { exact: true }).fill("1");

  await page.getByTestId("ci-alloc-direction-low").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("30000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
  await page.getByTestId("ci-alloc-add-row").click();

  await fillRow(page, 0, "갑", "25000", "25000", "0", "0"); // 父 포기자(증여자) — 25,000주 포기
  await fillRow(page, 1, "을", "15000", "15000", "40000", "25000"); // 子 인수 15,000 + 재배정 25,000
  await fillRow(page, 2, "소액주주", "10000", "10000", "10000", "0"); // 균등 인수 · 특수관계 없음

  // 특수관계: 을 ← 갑(sh-1)
  await page.getByTestId("ci-alloc-related-1-sh-1").click();

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("ci-alloc-total-sh-2")).toHaveText("250,000,000"); // 을 합계
  await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("250,000,000"); // 을 ← 갑
  await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveCount(0); // 소액주주 — 증감 0 · 과세 수증자 아님
  await expect(page.getByTestId("ci-alloc-donee-select")).toHaveCount(0); // 과세 수증자 1명 — 선택 UI 없음

  // 교재 «검증내역» 표 — 증자 전 · 납입대금 · 증자 후 · 증감
  const rec = page.getByTestId("ci-alloc-reconciliation");
  await expect(rec).toContainText("증감 합계 = 0");
  const cells = (name: string) => rec.getByRole("row").filter({ hasText: name }).locator("td");
  await expect(cells("갑")).toHaveText(["갑", "750,000,000", "0", "500,000,000", "-250,000,000"]);
  await expect(cells("을")).toHaveText(["을", "450,000,000", "400,000,000", "1,100,000,000", "250,000,000"]);
  await expect(cells("소액주주")).toHaveText(["소액주주", "300,000,000", "100,000,000", "400,000,000", "0"]);
  await expectNoPageHScroll(page);
});
