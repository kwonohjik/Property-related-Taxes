import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 계산사례 「신주를 저가발행하여 일부는 재배정하고 일부는 실권처리하는 경우」 화면 출력 대조.
 * 「상증법」§39①1호 가목·나목 · 「상증령」§29②1호·2호 · 교재 인용 재산-60(2010.2.1. — 원문 확인 필요).
 * 손계산·근거: __tests__/tax-engine/gift-deemed/capital-increase-textbook-case2-split.anchor.test.ts
 *            (cap-table 합계는 capital-increase-case-anchor.test.ts [CI-S39-C2])
 *
 * A법인 50,000주 · 1주당 30,000 · 2025.7.1. 10,000원 신주 · 갑 30,000주 포기 → 을 10,000주 재배정 · 20,000주 실권.
 * 해답: 을 175,000,000(재배정 125,000,000 + 실권 50,000,000) · 병 25,000,000 · 소액주주 0(특수관계 없음).
 */

const GIFT_DATE = ["2025", "7", "1"] as const;

async function fillGiftDate(page: Page) {
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill(GIFT_DATE[0]);
  await gd.getByLabel("월").fill(GIFT_DATE[1]);
  await gd.getByLabel("일", { exact: true }).fill(GIFT_DATE[2]);
}

async function fillRow(page: Page, idx: number, name: string, pre: string, entitled: string, subscribed: string, realloc: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(entitled);
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill(realloc);
}

/** 단건 §39 — 공통 입력(증자 전 50,000주 · 30,000 · 인수가 10,000 · 실제 발행 30,000주) */
async function openSingle(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase").click();
  await fillGiftDate(page);
}
async function fillSingleCommon(page: Page) {
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("30000");
  await page.getByPlaceholder("증자 전 발행주식총수").fill("50000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
  await page.getByPlaceholder("증자 주식수").fill("30000");
}

/** 실권처리분(나목) — 균등증자 가정 50,000주 · 실권 20,000주(모두 특수관계인 갑의 실권) · 증자 후 총 80,000주 */
async function fillForfeit(page: Page, subscriberPostShares: string) {
  await openSingle(page);
  await page.getByTestId("ci-subtype-no_realloc").click();
  await fillSingleCommon(page);
  await page.getByPlaceholder("실권주수").fill("20000");
  await page.getByLabel("균등증자 가정 증가주식수", { exact: true }).fill("50000");
  await page.getByPlaceholder("특수관계인 실권주 주식수").fill("20000");
  await page.getByLabel("증자 후 신주인수자 보유주식수", { exact: true }).fill(subscriberPostShares);
  await page.getByLabel("증자 후 발행주식총수", { exact: true }).fill("80000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("교재 사례2 — 저가 증자 · 일부 재배정 + 일부 실권처리", () => {
  test("cap-table — 갑↔을·병 특수관계: 을 175,000,000 · 병 25,000,000 · 소액주주 0 · 검증내역 0", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-capital_increase_allocation").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await dialog.getByLabel("연도").fill(GIFT_DATE[0]);
    await dialog.getByLabel("월").fill(GIFT_DATE[1]);
    await dialog.getByLabel("일", { exact: true }).fill(GIFT_DATE[2]);

    await page.getByTestId("ci-alloc-direction-low").click();
    await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("30000");
    await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
    await page.getByTestId("ci-alloc-add-row").click();
    await page.getByTestId("ci-alloc-add-row").click();

    await fillRow(page, 0, "갑", "30000", "30000", "0", "0"); // 전량 포기
    await fillRow(page, 1, "을", "10000", "10000", "20000", "10000"); // 자기분 10,000 + 재배정 10,000
    await fillRow(page, 2, "병", "5000", "5000", "5000", "0");
    await fillRow(page, 3, "소액주주", "5000", "5000", "5000", "0");
    await page.getByTestId("ci-alloc-related-1-sh-1").click(); // 을 ↔ 갑
    await page.getByTestId("ci-alloc-related-2-sh-1").click(); // 병 ↔ 갑

    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("ci-alloc-total-sh-2")).toHaveText("175,000,000"); // 을
    await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("175,000,000"); // 을 ← 갑
    await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("25,000,000"); // 병
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("25,000,000"); // 병 ← 갑
    await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveText("0"); // 소액주주 — 특수관계 없음
    await expect(page.getByTestId("ci-alloc-reconciliation")).toContainText("증감 합계 = 0");
  });

  test("단건 재배정분(가목) — ㉯ 22,500 · 을 125,000,000", async ({ page }) => {
    await openSingle(page);
    await fillSingleCommon(page);
    await page.getByPlaceholder("배정받은 실권주수").fill("10000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("125,000,000");
  });

  test("단건 실권처리분(나목) 을 — 지분비율 (30,000−재배정 10,000)/80,000 → 50,000,000", async ({ page }) => {
    await fillForfeit(page, "20000");
    await expect(page.getByTestId("deemed-result-value")).toContainText("50,000,000");
    await expect(page.getByTestId("deemed-result-value")).not.toContainText("150,000,000");
  });

  test("단건 실권처리분(나목) 병 — 지분비율 10,000/80,000 → 25,000,000", async ({ page }) => {
    await fillForfeit(page, "10000");
    await expect(page.getByTestId("deemed-result-value")).toContainText("25,000,000");
    await expect(page.getByTestId("deemed-result-value")).not.toContainText("125,000,000");
  });
});
