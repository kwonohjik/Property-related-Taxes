import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: §39 cap-table 실권처리(나목) 3억 금액기준 — 증여자·수증자 쌍별 판정(사용자 결정 2026-12-03).
 * 저가 · 평가 10,000 · 인수가 7,500 · A가 특수관계 G1·G2의 실권(각 300,000주)으로 각 214,000,000(30% 미달).
 *   선행 이익 없음 → 쌍마다 3억 미만 → 0 (종전 수증자 합산 428,000,000)
 *   G1에게서 1년 이내 같은 호 이익 1억 → G1 쌍만 3.14억 → 214,000,000
 * 엔진 anchor: capital-increase-allocation-3eok-per-pair.anchor.test.ts · 배선: capital-allocation-3eok-per-pair-wiring.anchor.test.tsx
 */
async function fillRow(page: Page, idx: number, name: string, pre: string, sub: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(pre);
  await row.getByPlaceholder("실제 인수 신주수").fill(sub);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill("0");
}

async function fill(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_increase_allocation").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2025");
  await gd.getByLabel("월").fill("6");
  await gd.getByLabel("일", { exact: true }).fill("2");
  await page.getByTestId("ci-alloc-direction-low").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("7500");
  await page.getByTestId("ci-alloc-add-row").click();
  await fillRow(page, 0, "A", "400000", "400000");
  await fillRow(page, 1, "G1", "300000", "0");
  await fillRow(page, 2, "G2", "300000", "0");
  await page.getByTestId("ci-alloc-related-0-sh-2").click(); // A ↔ G1
  await page.getByTestId("ci-alloc-related-0-sh-3").click(); // A ↔ G2
}

async function calc(page: Page) {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("선행 이익 없음 — 특수관계 증여자 2명이 각 2.14억이어도 쌍별로 0 · 판정 단위 고지", async ({ page }) => {
  await fill(page);
  // 종전 수증자 합계 칸은 없고, 특수관계 주주마다 칸이 있다
  await expect(page.getByTestId("ci-alloc-prior-0-sh-2")).toBeVisible(); // 렌더 확인 후에 부재를 묻는다
  await expect(page.getByTestId("ci-alloc-prior-0")).toHaveCount(0);
  await calc(page);
  await expect(page.getByTestId("ci-alloc-total-sh-1")).toHaveText("0");
  await expect(page.getByTestId("ci-alloc-threshold-per-pair")).toContainText("증여자·수증자별로 판정");
});

test("G1에게서 1년 이내 1억 — G1 쌍만 3억 이상 → 214,000,000 · body는 증여자별 키", async ({ page }) => {
  await fill(page);
  await page.getByTestId("ci-alloc-prior-0-sh-2").fill("100000000");
  const request = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await calc(page);
  const body = (await request).postDataJSON();
  expect(body.shareholders[0].priorSameClauseGainByDonor).toEqual({ "sh-2": 100_000_000 });
  expect("priorSameClauseGain" in body.shareholders[0]).toBe(false);
  await expect(page.getByTestId("ci-alloc-total-sh-1")).toHaveText("214,000,000");
  await expect(page.getByTestId("ci-alloc-split-value-sh-1-sh-2")).toHaveText("214,000,000");
  await expect(page.getByTestId("ci-alloc-split-value-sh-1-sh-3")).toHaveText("0");
});
