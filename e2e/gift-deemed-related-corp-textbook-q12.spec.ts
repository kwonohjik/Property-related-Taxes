import { test, expect, type Page } from "@playwright/test";

import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/**
 * E2E: 교재(회계사 16 · 문제 12 «특수관계법인과의 거래를 통한 이익의 증여의제(2)») 화면 출력 대조.
 * 「상증법」§45의3 · 「상증령」§34의3 — (주)산돌(중소·중견 모두 아님 = 일반기업) 제25기(2026).
 * 손계산·근거: __tests__/tax-engine/gift-deemed/related-corp-textbook-q12.anchor.test.ts
 *   물음1 지배주주 이영희(10%+36%) · 납세의무자 이영희·김철원 · 거래비율 (700−200)/(1,000−200)=62.5%
 *   물음2 세후영업이익 (330억 − 80억×330/440) × 과세매출비율 80% = 216억
 *   물음3 세후영업이익 300억 가정 → 간접 6,210,000,000 / 직접 5,175,000,000 = 300억×(62.5%−5%)×(36% / 10%+20%) — 교재 해답
 */

async function fillCase(page: Page, opIncome: string, taxableIncome: string, corporateTax: string) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2026");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  await dialog.getByTestId("rc-size-large").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("100000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill(opIncome);
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill(taxableIncome);
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill(corporateTax);

  // 주주 4행 — 이영희=지배주주, 김철원=친족(배우자), 한돌·두돌=법인
  const shareholders: [string, string, string, "person" | "corp"][] = [
    ["김철원", "relative", "20", "person"],
    ["이영희", "self", "10", "person"],
    ["한돌", "other", "60", "corp"],
    ["두돌", "other", "10", "corp"],
  ];
  for (let i = 0; i < shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < shareholders.length; i++) {
    const [name, rel, pct, kind] = shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
    await row.getByLabel(`주주 ${i + 1} 유형`).selectOption(kind);
  }

  // 간접출자법인: 한돌(산돌 60%) ← 이영희 60%
  await dialog.getByTestId("rc-add-intermediary").click();
  const int0 = dialog.getByTestId("rc-int-row-0");
  await int0.getByLabel("간접출자법인 1 법인주주").selectOption({ label: "한돌" });
  await int0.getByPlaceholder("수혜법인 지분율").fill("60");
  await int0.getByText("+ 개인소유주 추가").click();
  await int0.getByLabel("간접출자법인 1 소유주 1").selectOption({ label: "이영희" });
  await int0.getByPlaceholder("소유 지분율").nth(0).fill("60");

  // 매출처 3행 — 이군은 수혜법인이 100% 보유 → 영 §34의3⑩2호 과세제외
  const sales: [string, string, "y" | "n", string][] = [
    ["일군", "50000000000", "y", ""],
    ["이군", "20000000000", "y", "sec10_2"],
    ["삼군", "30000000000", "n", ""],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related, excl] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption(excl);
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("교재 문제12 물음1·2 — 지배주주 이영희 · 거래비율 62.50% · 세후영업이익 21,600,000,000", async ({ page }) => {
  // 세무조정 후 영업손익 330억(영업 300억 + 퇴직급여충당금 10억 + 대손충당금 20억; 인정이자 제외) ·
  // 각 사업연도 소득금액 440억 · 법인세 80억 → 법인세 상당액 60억 → (330−60)×0.8 = 216억
  await fillCase(page, "33000000000", "44000000000", "8000000000");

  await expect(page.getByTestId("rc-tax-requirement")).toContainText("충족");
  await expect(page.getByTestId("rc-tax-requirement")).toContainText("나목1)"); // 일반기업 · 정상거래비율 30%
  const card = page.getByText("수혜법인 단위 과세요건").locator("..");
  await expect(card).toContainText("이영희"); // 지배주주
  await expect(card).toContainText("62.50%"); // 특수관계법인 거래비율
  await expect(card).toContainText("20,000,000,000"); // 공통 과세제외매출(이군)

  // 수증자 = 김철원(row 0) · 이영희(row 1) 두 명뿐
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("김철원");
  await expect(page.getByTestId("rc-recipient-row-1")).toContainText("이영희");
  await expect(page.getByTestId("rc-recipient-row-2")).toHaveCount(0);
  // 물음2 — 수증자별 세후영업이익 216억
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("21,600,000,000");
  await expect(page.getByTestId("rc-recipient-row-1")).toContainText("21,600,000,000");
  await expectNoPageHScroll(page);
});

test("교재 문제12 물음3 — 세후영업이익 300억 가정: 간접 6,210,000,000 · 직접 5,175,000,000", async ({ page }) => {
  // 세후영업이익 300억 = 조정 영업손익 375억 × 과세매출비율 0.8 (법인세 0 → 차감 없음)
  await fillCase(page, "37500000000", "37500000000", "0");

  const kim = page.getByTestId("rc-recipient-row-0");
  const lee = page.getByTestId("rc-recipient-row-1");
  await expect(kim).toContainText("30,000,000,000");
  await expect(lee).toContainText("30,000,000,000");
  // 거래비율차감후 57.5%(=62.5%−5%) · 한계보유비율 차감 없음(일반기업)
  await expect(page.getByTestId("rc-trade-over-1")).toContainText("57.5");
  await expect(page.getByTestId("rc-direct-over-0")).toContainText("20"); // 김철원 직접 20%
  await expect(page.getByTestId("rc-direct-over-1")).toContainText("10"); // 이영희 직접 10%
  // 이영희 — 직접 1,725,000,000(10%) · 간접 6,210,000,000(36%)
  await expect(lee).toContainText("1,725,000,000");
  await expect(lee).toContainText("6,210,000,000");
  await expect(lee).toContainText("7,935,000,000");
  // 김철원 — 직접 3,450,000,000(20%) · 간접 없음
  await expect(kim).toContainText("3,450,000,000");
  await expect(kim).not.toContainText("6,210,000,000");
  // 직접 합계 = 1,725,000,000 + 3,450,000,000 = 5,175,000,000(교재) · 총합 11,385,000,000
  await expect(page.getByTestId("deemed-result-value")).toContainText("11,385,000,000");
  await expectNoPageHScroll(page);
});
