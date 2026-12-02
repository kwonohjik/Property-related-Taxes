import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재 계산사례 「저가 발행 실권주를 제3자 배정 및 주주에게 초과배정하는 경우」 화면 출력 대조.
 * 「상증법」§39①1호 다목·라목 · 「상증령」§29②1호 — 특수관계·30%·3억 요건 불문 과세.
 * 증자 전 100,000주(㉮ 30,000) · 2025.8.1. 신주 100,000주 × 10,000 · 갑 60,000주 포기 → 을 초과배정 20,000 · 병 직접배정 40,000.
 * 해답: 을 200,000,000 · 병 400,000,000 (증여자 갑).
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-increase-textbook-case3.anchor.test.ts
 */

async function fillGiftDate(page: Page) {
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2025");
  await gd.getByLabel("월").fill("8");
  await gd.getByLabel("일", { exact: true }).fill("1");
}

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
  await fillGiftDate(page);

  await page.getByTestId("ci-alloc-direction-low").click();
  await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("30000");
  await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
  await page.getByTestId("ci-alloc-add-row").click();
  await page.getByTestId("ci-alloc-add-row").click();

  await fillRow(page, 0, "갑", "60000", "60000", "0", "0"); // 父 전량 포기(증여자)
  await fillRow(page, 1, "을", "30000", "30000", "50000", "20000"); // 子 인수 30,000 + 초과배정 20,000
  await fillRow(page, 2, "병", "0", "0", "40000", "40000"); // 子 주주 아님 · 직접배정 40,000
  await fillRow(page, 3, "소액주주", "10000", "10000", "10000", "0");
  if (related) {
    await page.getByTestId("ci-alloc-related-1-sh-1").click(); // 을 ↔ 갑
    await page.getByTestId("ci-alloc-related-2-sh-1").click(); // 병 ↔ 갑
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("교재 사례3 — 저가 증자 · 초과배정 + 제3자 직접배정", () => {
  for (const related of [true, false]) {
    test(`cap-table 특수관계 ${related ? "있음" : "없음"} — 을 200,000,000 · 병 400,000,000 · 검증내역`, async ({ page }) => {
      await calcCapTable(page, related);

      await expect(page.getByTestId("ci-alloc-total-sh-2")).toHaveText("200,000,000"); // 을
      await expect(page.getByTestId("ci-alloc-split-value-sh-2-sh-1")).toHaveText("200,000,000"); // 을 ← 갑
      await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("400,000,000"); // 병
      await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("400,000,000"); // 병 ← 갑
      await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveCount(0); // 소액주주 — 증감 0

      const rec = page.getByTestId("ci-alloc-reconciliation");
      await expect(rec).toContainText("증감 합계 = 0");
      const cells = (name: string) => rec.getByRole("row").filter({ hasText: name }).locator("td");
      await expect(cells("갑")).toHaveText(["갑", "1,800,000,000", "0", "1,200,000,000", "-600,000,000"]);
      await expect(cells("을")).toHaveText(["을", "900,000,000", "500,000,000", "1,600,000,000", "200,000,000"]);
      await expect(cells("병")).toHaveText(["병", "0", "400,000,000", "800,000,000", "400,000,000"]);
      await expect(cells("소액주주")).toHaveText(["소액주주", "300,000,000", "100,000,000", "400,000,000", "0"]);
      await expectNoPageHScroll(page);
    });
  }

  for (const c of [
    { subtype: "third_party", label: "병 제3자 직접배정(다목)", placeholder: "직접배정 신주수", shares: "40000", value: "400,000,000" },
    { subtype: "excess", label: "을 초과배정(라목)", placeholder: "초과배정 신주수", shares: "20000", value: "200,000,000" },
  ]) {
    test(`단건 ${c.label} — ${c.value}`, async ({ page }) => {
      await page.goto("/calc/gift-deemed");
      await page.getByTestId("deemed-type-capital_increase").click();
      await fillGiftDate(page);
      await page.getByTestId(`ci-subtype-${c.subtype}`).click();
      await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("30000");
      await page.getByPlaceholder("증자 전 발행주식총수").fill("100000");
      await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("10000");
      await page.getByPlaceholder("증자 주식수").fill("100000");
      await page.getByPlaceholder(c.placeholder).fill(c.shares);
      await page.getByTestId("deemed-detail-confirm").click();
      await page.getByTestId("deemed-calc-btn").click();
      await expect(page.getByTestId("deemed-result-value")).toContainText(c.value);
    });
  }
});
