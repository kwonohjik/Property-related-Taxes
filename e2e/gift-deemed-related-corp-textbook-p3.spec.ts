import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재 §45의3 일감몰아주기 계산 사례 3건 화면 대조 (「상증법」§45의3 · 「상증령」§34의3).
 * 손계산·근거: __tests__/tax-engine/gift-deemed/related-corp-textbook-p3.anchor.test.ts
 *   ① 사례2 일반기업 甲 20% → 690,000,000
 *   ② 간접 0.05% 관계 §⑬ 제외(중견) → 11,000,000 + 1,072,500 = 12,072,500
 *   ③ 사례3 배당 공제(§⑮) → 직접 15억 + 간접 903,846,154(교재 9.04억)
 */

type Sh = [name: string, rel: "self" | "relative" | "other", pct: string, kind: "person" | "corp"];
type Int = { corp: string; stake: string; owner: string; ownerPct: string };
type Sale = [name: string, amount: string, related: "y" | "n", excl: string];

async function fill(
  page: Page,
  o: {
    size: "small" | "medium" | "large";
    totalSales: string; opIncome: string; taxableIncome: string; corporateTax: string;
    shareholders: Sh[]; intermediaries: Int[]; sales: Sale[];
    dividend?: { distributable: string; benef0: string; corps: { distributable: string; owner0: string }[] };
  },
) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2026");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  await dialog.getByTestId(`rc-size-${o.size}`).click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill(o.totalSales);
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill(o.opIncome);
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill(o.taxableIncome);
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill(o.corporateTax);

  for (let i = 0; i < o.shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < o.shareholders.length; i++) {
    const [name, rel, pct, kind] = o.shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
    await row.getByLabel(`주주 ${i + 1} 유형`).selectOption(kind);
  }

  for (let i = 0; i < o.intermediaries.length; i++) {
    const it = o.intermediaries[i];
    await dialog.getByTestId("rc-add-intermediary").click();
    const row = dialog.getByTestId(`rc-int-row-${i}`);
    await row.getByLabel(`간접출자법인 ${i + 1} 법인주주`).selectOption({ label: it.corp });
    await row.getByPlaceholder("수혜법인 지분율").fill(it.stake);
    await row.getByText("+ 개인소유주 추가").click();
    await row.getByLabel(`간접출자법인 ${i + 1} 소유주 1`).selectOption({ label: it.owner });
    await row.getByPlaceholder("소유 지분율").nth(0).fill(it.ownerPct);
  }

  for (let i = 0; i < o.sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < o.sales.length; i++) {
    const [name, amount, related, excl] = o.sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption(excl);
  }

  if (o.dividend) {
    await dialog.getByTestId("rc-dividend-toggle").click();
    await dialog.getByTestId("rc-distributable-profit").fill(o.dividend.distributable);
    await dialog.getByTestId("rc-div-benef-0").fill(o.dividend.benef0);
    for (let i = 0; i < o.dividend.corps.length; i++) {
      await dialog.getByTestId(`rc-corp-distributable-${i}`).fill(o.dividend.corps[i].distributable);
      await dialog.getByTestId(`rc-div-corp-${i}-0`).fill(o.dividend.corps[i].owner0);
    }
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("사례2 일반기업 — 세후영업이익 60억 × (62.5% − 5%) × 20% = 690,000,000", async ({ page }) => {
  // 과세제외 20억(B법인)의 사유는 교재에 없다 — 전액 제외 호(⑩2호)로 둔다(산식 동일)
  await fill(page, {
    size: "large", totalSales: "10000000000", opIncome: "10000000000", taxableIncome: "12000000000", corporateTax: "3000000000",
    shareholders: [["甲", "self", "20", "person"], ["기타", "other", "80", "person"]],
    intermediaries: [],
    sales: [
      ["A법인", "1000000000", "y", ""],
      ["B법인", "2000000000", "y", "sec10_2"],
      ["C법인", "4000000000", "y", ""],
      ["기타 법인", "3000000000", "n", ""],
    ],
  });
  const row = page.getByTestId("rc-recipient-row-0");
  await expect(row).toContainText("甲");
  await expect(row).toContainText("6,000,000,000"); // 세후영업이익
  await expect(page.getByTestId("rc-trade-over-0")).toContainText("57.5");
  await expect(page.getByTestId("rc-recipient-row-1")).toHaveCount(0);
  await expect(page.getByTestId("deemed-result-value")).toContainText("690,000,000");
  await expectNoPageHScroll(page);
});

test("간접보유 0.05% 관계는 §⑬으로 제외 — 중견기업 11,000,000 + 1,072,500 = 12,072,500", async ({ page }) => {
  await fill(page, {
    size: "medium", totalSales: "10000000000", opIncome: "100000000", taxableIncome: "100000000", corporateTax: "0",
    shareholders: [
      ["갑", "self", "20", "person"],
      ["P1법인", "other", "13.9", "corp"],
      ["P2법인", "other", "0.1", "corp"],
      ["기타", "other", "66", "person"],
    ],
    intermediaries: [
      { corp: "P1법인", stake: "13.9", owner: "갑", ownerPct: "50" }, // 6.95%
      { corp: "P2법인", stake: "0.1", owner: "갑", ownerPct: "50" }, // 0.05% → §⑬ 제외
    ],
    sales: [["D", "7500000000", "y", ""], ["기타", "2500000000", "n", ""]],
  });
  const row = page.getByTestId("rc-recipient-row-0");
  await expect(row).toContainText("11,000,000"); // 직접 1억 × 55% × 20%
  await expect(row).toContainText("1,072,500"); // 간접 1억 × 55% × (6.95% − 5%)
  await expect(page.getByTestId("rc-sec13-excluded-0")).toContainText("§⑬ 제외 1");
  await expect(page.getByTestId("deemed-result-value")).toContainText("12,072,500");
  await expectNoPageHScroll(page);
});

test("사례3 배당 공제 §⑮ — 직접 20억 → 15억 · 간접 10억 → 903,846,154(교재 9.04억)", async ({ page }) => {
  await fill(page, {
    size: "large", totalSales: "10000000000", opIncome: "10000000000", taxableIncome: "10000000000", corporateTax: "0",
    shareholders: [["갑", "self", "40", "person"], ["B법인", "other", "50", "corp"], ["기타", "other", "10", "person"]],
    intermediaries: [{ corp: "B법인", stake: "50", owner: "갑", ownerPct: "40" }],
    sales: [["D", "5500000000", "y", ""], ["기타", "4500000000", "n", ""]],
    dividend: { distributable: "10000000000", benef0: "1000000000", corps: [{ distributable: "8000000000", owner0: "500000000" }] },
  });
  const row = page.getByTestId("rc-recipient-row-0");
  await expect(row).toContainText("2,000,000,000"); // 직접 공제 전
  await expect(row).toContainText("1,000,000,000"); // 간접 공제 전
  // 1호 10억×20억/(100억×40%) = 5억 + 2호 floor(5억×10억/52억) = 96,153,846
  await expect(page.getByTestId("rc-dividend-deduction-0")).toContainText("596,153,846");
  await expect(page.getByTestId("deemed-result-value")).toContainText("2,403,846,154");
  await expectNoPageHScroll(page);
});
