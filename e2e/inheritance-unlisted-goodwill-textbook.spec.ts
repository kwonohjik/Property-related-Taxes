import { test, expect, type Page } from "@playwright/test";

import {
  addHeir,
  calcAndWaitResult,
  closeStockModal,
  fillDateAndVerify,
  nextSteps,
} from "./_helpers/tax-flow";

/**
 * E2E: 교재 «영업권 평가» 사례 화면 출력 대조 — 비상장주식 정식평가(V2) · 6. 영업권.
 * 상증령 §59②·③ · 상증규 §19①(10%) · 영업권 지속연수 5년.
 * 엔진 손계산 anchor: __tests__/tax-engine/property-valuation/goodwill-sigma.test.ts (GW-2 — 초과이익 15,000,000 같음)
 *
 * 교재 자료: 평가기준일 2023.2.20. · 순손익액 2020년 90,000천원 · 2021년 150,000천원 · 2022년 50,000천원 ·
 *   자기자본 300,000천원 · 율 10%.
 *   가중평균 (90,000×1 + 150,000×2 + 50,000×3) ÷ 6 = 90,000천원 → × 50% = 45,000천원
 *   자기자본이익 300,000천원 × 10% = 30,000천원 → 초과이익 15,000천원
 *   영업권 = Σ 15,000천원 ÷ 1.1ⁿ (n = 1~5) = 56,861천원
 *
 * ⚠️ 교재 산식의 분모 «(1 + 0.1)⁵»는 오기다 — (1 + 0.1)ⁿ이어야 56,861천원이 나온다.
 * ⚠️ 교재 간편법 56,862천원(15,000 × 3.7908)은 연금현가 계수를 4자리로 반올림한 값이다.
 *    화면은 해마다 원 미만 절사해 합산한 56,861,799원(교재 정식 계산 56,861천원과 같다)을 보인다.
 *
 * 화면 입력: 순손익액 = 연도별 ①소득금액(법인세 등 차감 없음). 자기자본 = 자산 400,000,000 − 부채 100,000,000.
 * 평가기준일 이전 1·2·3년 = 2022·2021·2020년(col 0·1·2).
 */

function fieldCard(page: Page, label: string) {
  return page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).first();
}

async function fillCurrency(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true }).first();
  await input.fill(value);
  await input.press("Tab");
}

/** 연도별 순손익 표 — col 0~2 = 평가기준일 이전 1·2·3년, row 0 = ①소득금액 */
async function fillFy(page: Page, col: number, value: string) {
  const input = page.locator(`[data-fy-col="${col}"][data-fy-row="0"] input`);
  await input.fill(value);
  await input.press("Tab");
}

/** 별지 5쪽 행의 금액 칸(셋째 칸) */
function p5Amount(page: Page, testid: string) {
  return page.getByTestId(testid).locator("td").nth(2);
}

test("교재 영업권 사례 — 가중평균 90,000,000 · 초과이익 15,000,000 · 영업권 56,861,799(교재 56,861천원)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2023", month: "2", day: "20" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();

  await page.getByTestId("unlisted-v2-corp-name").fill("교재법인");
  const start = fieldCard(page, "사업개시일");
  await start.getByLabel("연도").fill("2010");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", "10000");
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", "10000");
  await fillFy(page, 0, "50000000"); // 2022년
  await fillFy(page, 1, "150000000"); // 2021년
  await fillFy(page, 2, "90000000"); // 2020년
  await fillCurrency(page, "재무상태표상 자산가액", "400000000");
  await fillCurrency(page, "재무상태표상 부채액", "100000000");

  // 입력 화면 — 영업권 평가 카드
  const dialog = page.getByTestId("stock-edit-dialog");
  await expect(dialog.getByRole("row", { name: /^가\. 3년 가중평균 순손익액 .* 90,000,000원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^나\. 가 × 50% 45,000,000원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^다\. 평가기준일 현재 자기자본 .* 300,000,000원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^마\. 다 × 라 30,000,000원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^초과이익\. \(나 − 마\) 15,000,000원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^사\. 영업권 계산액 .* 56,861,799원$/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^자\. 영업권 평가액 = 사 − 아 \(음수면 0\) 56,861,799원$/ })).toBeVisible();

  // 결과 화면 — 별지 제4호 부표3 제5쪽 6. 영업권
  await closeStockModal(page);
  await nextSteps(page, 3);
  await calcAndWaitResult(page);
  await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();

  await expect(p5Amount(page, "p5-가-①")).toHaveText("50,000,000");
  await expect(p5Amount(page, "p5-가-②")).toHaveText("150,000,000");
  await expect(p5Amount(page, "p5-가-③")).toHaveText("90,000,000");
  await expect(p5Amount(page, "p5-가")).toHaveText("90,000,000");
  await expect(p5Amount(page, "p5-나")).toHaveText("45,000,000");
  await expect(p5Amount(page, "p5-다")).toHaveText("300,000,000");
  await expect(p5Amount(page, "p5-마")).toHaveText("30,000,000");
  await expect(p5Amount(page, "p5-사")).toHaveText("56,861,799");
  await expect(p5Amount(page, "p5-자")).toHaveText("56,861,799");
});
