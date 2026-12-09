import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 집행기준 39-29-3 「저가발행 실권주 재배정 증여이익 계산사례」 화면 출력 대조.
 * 「상증법」§39①1호 가목 · 「상증령」§29②1호 — A사 20,000주 · 2008.10.31. 유상증자 20,000주 × 10,000원 ·
 * 甲 10,000주 전부 실권 → 乙이 실권주 10,000주 전부 인수(재배정).
 * 증자 전 1주당: 상장 20,000 · 비상장 15,000. 증자 후 1주당: 상장 Min[18,000, 15,000] = 15,000 · 비상장 12,500.
 * 교재 답: 상장 乙 50,000,000 · 비상장 乙 25,000,000.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-increase-39-29-3.anchor.test.ts
 */

async function fillDate(page: Page) {
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2008");
  await dialog.getByLabel("월").fill("10");
  await dialog.getByLabel("일", { exact: true }).fill("31");
}

async function fillRow(page: Page, idx: number, name: string, pre: string, entitled: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(entitled);
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

/** 단건 — 재배정분(가목). 증자 전 평가가액만 상장/비상장이 다르다. */
async function openSingle(page: Page, preIssuePrice: string) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase").click();
  await fillDate(page);
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill(preIssuePrice);
  await page.getByPlaceholder("증자 전 발행주식총수").fill("20000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
  await page.getByPlaceholder("증자 주식수").fill("20000");
  await page.getByPlaceholder("배정받은 실권주수").fill("10000");
}

/** cap-table — 주주 4인 표(甲 실권 · 乙 자기분 5,000 + 재배정 10,000 인수). */
async function openCapTable(page: Page, preIssuePrice: string) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  await fillDate(page);
  await page.getByTestId("ci-alloc-direction-low").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill(preIssuePrice);
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
  await page.getByTestId("ci-alloc-add-row").click();
  await page.getByTestId("ci-alloc-add-row").click();
  await fillRow(page, 0, "甲", "10000", "10000", "0", "0"); // 전량 실권
  await fillRow(page, 1, "乙", "5000", "5000", "15000", "10000"); // 자기분 5,000 + 재배정 10,000
  await fillRow(page, 2, "丙", "2000", "2000", "2000", "0");
  await fillRow(page, 3, "소액주주", "3000", "3000", "3000", "0");
  await page.getByTestId("ci-alloc-related-1-sh-1").click(); // 乙 ← 甲
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("집행기준 39-29-3 — 저가발행 실권주 재배정(2008.10.31.)", () => {
  test("단건 비상장 — 증자 후 12,500 → 乙 (12,500−10,000) × 10,000주 = 25,000,000", async ({ page }) => {
    await openSingle(page, "15000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("25,000,000");
    await expect(page.getByTestId("deemed-result-value")).not.toContainText("125,000,000");
  });

  test("단건 상장 — 종가평균 ① 18,000 · 이론가 ② 15,000 → Min = 15,000 → 乙 50,000,000", async ({ page }) => {
    await openSingle(page, "20000");
    await page.getByRole("switch", { name: /주권상장법인등/ }).click();
    await page.getByLabel("증자 후 1주당 평가가액", { exact: true }).fill("18000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("50,000,000");
  });

  test("cap-table 비상장 — 乙 25,000,000 · 검증내역 甲 −25,000,000 · 丙·소액주주 0", async ({ page }) => {
    await openCapTable(page, "15000");
    await expect(page.getByTestId("ci-alloc-total-sh-2")).toHaveText("25,000,000");
    await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("25,000,000");
    await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveCount(0);
    await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveCount(0);
    const rec = page.getByTestId("ci-alloc-reconciliation");
    await expect(rec).toContainText("증감 합계 = 0");
    const cells = (name: string) => rec.getByRole("row").filter({ hasText: name }).locator("td");
    await expect(cells("甲")).toHaveText(["甲", "150,000,000", "0", "125,000,000", "-25,000,000"]);
    await expect(cells("乙")).toHaveText(["乙", "75,000,000", "150,000,000", "250,000,000", "25,000,000"]);
    await expectNoPageHScroll(page);
  });

  test("cap-table 상장(증자 전 20,000 · 이론가 15,000) — 乙 50,000,000 · 甲 −50,000,000", async ({ page }) => {
    await openCapTable(page, "20000");
    await expect(page.getByTestId("ci-alloc-total-sh-2")).toHaveText("50,000,000");
    await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("50,000,000");
    await expect(page.getByTestId("ci-alloc-reconciliation")).toContainText("증감 합계 = 0");
  });
});
