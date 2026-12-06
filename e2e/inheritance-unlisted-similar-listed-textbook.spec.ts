import { test, expect, type Page } from "@playwright/test";

import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 교재 「(4) 유사상장법인 주가 비교평가액의 계산사례」 화면 출력 대조
 *      — 비상장주식 정식평가(V2) · 평가심의위원회 신청(상증령 §54⑥) · 유사상장법인 비교평가 계산기.
 *
 * 교재 자료: 평가기준일 2022.2.1. · 발행주식 600,000주 · 순자산가액 17,299,200,000원(1주당 28,832원)
 *   평가대상 1주당 경상이익 4,205 · 1주당 순자산가액 28,832
 *   F 1,957/296/7,506 · I 725/309/2,881 · J 6,244/3,628/23,057 · K 650/182/987
 * 교재 해답: 비율 10.06·12.17·1.20·25.55 → 19,687·8,823·7,492·16,607 · 합계 52,609 · 평균 13,152
 *   최소 평가액 28,832 × 80% = 23,065 → 비교평가액 23,065
 *   (교재 4) 제목의 「23,832원」은 본문 ③ 23,065원의 오기)
 *
 * 화면 입력: 순손익 0(입력 안 함) · 자산 17,299,200,000 · 부채 0 → 1주당 순자산가치 28,832
 * 엔진 anchor: __tests__/tax-engine/property-valuation/similar-listed-comparison.anchor.test.ts
 */

async function fillCurrency(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true }).first();
  await input.fill(value);
  await input.press("Tab");
}

const COMPANIES: Array<[string, string, string, string]> = [
  ["F", "1957", "296", "7506"],
  ["I", "725", "309", "2881"],
  ["J", "6244", "3628", "23057"],
  ["K", "650", "182", "987"],
];

test("교재 유사상장법인 비교평가 — 평균 13,152 · 최소 평가액 23,065 → 비교평가액 23,065", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2022", month: "2", day: "1" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();

  await page.getByTestId("unlisted-v2-corp-name").fill("甲");
  const start = page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText("사업개시일", { exact: true }) })
    .first();
  await start.getByLabel("연도").fill("2000");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", "600000");
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", "600000");
  await fillCurrency(page, "재무상태표상 자산가액", "17299200000");

  // 평가심의위 신청 → 유사상장사례비교법(기본) → 계산기 ON
  await page.getByRole("switch", { name: /§54⑥ 평가심의위원회 신청 옵션/ }).click();
  await page.getByRole("switch", { name: /유사상장법인 주가 비교평가액 계산/ }).click();
  await expect(page.getByTestId("evaluation-committee-clm-applied-note")).toBeVisible();

  await fillCurrency(page, "평가대상 1주당 경상이익", "4205");
  await fillCurrency(page, "평가대상 1주당 순자산가액", "28832");
  for (let i = 0; i < COMPANIES.length; i++) {
    if (i > 0) await page.getByTestId("similar-listed-add").click();
    const [name, price, income, netAsset] = COMPANIES[i];
    await page.getByTestId(`similar-listed-name-${i}`).fill(name);
    await fillCurrency(page, `유사상장법인 ${i + 1} 2개월간 종가평균액`, price);
    await fillCurrency(page, `유사상장법인 ${i + 1} 1주당 경상이익`, income);
    await fillCurrency(page, `유사상장법인 ${i + 1} 1주당 순자산가액`, netAsset);
  }

  const table = page.getByTestId("similar-listed-result");
  await expect(table).toBeVisible();
  for (const [i, ratio, value] of [
    [0, "10.06", "19,687"],
    [1, "12.17", "8,823"],
    [2, "1.20", "7,492"],
    [3, "25.55", "16,607"],
  ] as const) {
    await expect(page.getByTestId(`similar-listed-ratio-${i}`)).toHaveText(ratio);
    await expect(page.getByTestId(`similar-listed-value-${i}`)).toHaveText(value);
  }
  await expect(page.getByTestId("similar-listed-sum")).toHaveText("52,609");
  await expect(page.getByTestId("similar-listed-average")).toHaveText("13,152");
  await expect(page.getByTestId("similar-listed-minimum")).toHaveText("23,065");
  await expect(page.getByTestId("similar-listed-comparison-value")).toHaveText("23,065");
  await expect(table).toContainText("1주당 순자산가치 28,832원 × 80%");
  await expect(table).toContainText("최소 평가액 적용");
});
