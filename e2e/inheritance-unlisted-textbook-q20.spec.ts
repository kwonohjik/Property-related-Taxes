import { test, expect, type Page } from "@playwright/test";

import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 교재(회계사 21 · 문제 20 «비상장주식 평가(2)») 화면 출력 대조 — 정식평가(V2).
 * 「상증법」§63 · 「상증령」§54·§55·§56 · 「상증규」§17의2 — ㈜한국 상속개시일 2026.6.15.
 * 손계산·근거·입력 구성: __tests__/tax-engine/property-valuation/textbook-q20-unlisted.anchor.test.ts
 *
 * ⚠️ 문제19와 같은 사안: 교재는 «영업권 평가액 1,000M»을 **주어진 값**으로 준다. 엔진은 영업권을 §59②로
 *    자체 산출한다(이 자료로는 0원) → 교재 값 재현은 ② 평가차액 칸에 1,000M을 넣어 한다.
 */

async function openV2Formal(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "15" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
}

function fieldCard(page: Page, label: string) {
  return page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).first();
}

async function fillCurrency(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true }).first();
  await input.fill(value);
  await input.press("Tab");
}

/** 연도별 순손익 표 — col 0=평가기준일 이전 1년(2025)·1=2년(2024)·2=3년(2023), row 0=①소득금액 */
async function fillFy(page: Page, col: number, row: number, value: string) {
  const input = page.locator(`[data-fy-col="${col}"][data-fy-row="${row}"] input`);
  await input.fill(value);
  await input.press("Tab");
}

async function fillCase(page: Page, opts: { goodwillAsDelta: boolean }) {
  await openV2Formal(page);

  // 1쪽 — 법인 정보
  await page.getByTestId("unlisted-v2-corp-name").fill("㈜한국");
  const start = fieldCard(page, "사업개시일");
  await start.getByLabel("연도").fill("2011");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", "50000");
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", "125000");

  // 할증 — 일반기업(교재 할증률 20%) + 최대주주 등 해당. «일반기업» 라디오는 칩을 켜야 펼쳐진다.
  await page.getByText("최대주주 등 해당", { exact: true }).click();
  await page.getByText("일반기업", { exact: true }).click();

  // 사업연도별 순손익액 — 교재가 조정 후 금액을 주므로 ①소득금액에만 넣는다.
  await fillFy(page, 0, 0, "300000000");
  await fillFy(page, 1, 0, "200000000");
  await fillFy(page, 2, 0, "140000000");

  // 순자산가액 — 교재는 합계 7,000M만 준다: 자산 8,800M(영업권 1,000M 포함) − 부채 1,800M(두 충당금)
  await fillCurrency(page, "재무상태표상 자산가액", "7800000000"); // 영업권 1,000M 제외
  if (opts.goodwillAsDelta) await fillCurrency(page, "평가차액", "1000000000"); // 교재: 영업권 평가액 1,000M(주어진 값)
  await fillCurrency(page, "선급비용 + 무형자산", "100000000"); // 선급비용 — 상증규 §17의2 2호
  await fillCurrency(page, "재무상태표상 부채액", "1800000000");
  await fillCurrency(page, "퇴직급여 추계액", "1200000000"); // 상증규 §17의2 3호 다목
  await fillCurrency(page, "제충당금", "1800000000"); // 수선충당금 600M + 퇴직급여충당금 1,200M — §17의2 4호
}

test("교재 문제20 — 영업권을 §59②로 자체 산출하는 경우(이 자료로는 0원): 순자산 52,000 · 하한 41,600 · 할증 49,920", async ({ page }) => {
  test.setTimeout(90_000);
  await fillCase(page, { goodwillAsDelta: false });
  await expect(page.getByText("52,000원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("19,200원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("41,600원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("49,920원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("2,496,000,000원", { exact: true }).first()).toBeVisible();
});

test("교재 문제20 — 영업권 1,000M(주어진 값)을 평가차액으로 반영: 순자산 60,000 · 순손익 19,200 · 평가 48,000 · 2,880,000,000", async ({ page }) => {
  test.setTimeout(90_000);
  await fillCase(page, { goodwillAsDelta: true });
  await expect(page.getByText("60,000원", { exact: true }).first()).toBeVisible(); // ④ 1주당 순자산가치
  await expect(page.getByText("19,200원", { exact: true }).first()).toBeVisible(); // ⑤ 1주당 순손익가치
  await expect(page.getByText("48,000원", { exact: true }).first()).toBeVisible(); // ⑥ 1주당 평가액(80% 하한)
  await expect(page.getByText("57,600원", { exact: true }).first()).toBeVisible(); // ⑧ 최대주주 할증 후
  await expect(page.getByText("2,880,000,000원", { exact: true }).first()).toBeVisible(); // 비상장주식 평가액
});
