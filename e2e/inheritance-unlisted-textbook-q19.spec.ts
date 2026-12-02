import { test, expect, type Page } from "@playwright/test";

import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 교재(회계사 18 · 문제 19 «비상장주식 평가(1)») 화면 출력 대조 — 정식평가(V2).
 * 「상증법」§63 · 「상증령」§54·§55·§56 · 「상증규」§17·§17의2 — (주)대한 상속개시일 2026.7.1.
 * 손계산·근거: __tests__/tax-engine/property-valuation/textbook-q19-unlisted.anchor.test.ts
 *
 * ⚠️ 교재는 «세무상 영업권 평가액 5억원»을 **주어진 값**으로 준다. 엔진은 영업권을 입력받지 않고
 *    §59②로 자체 산출한다(이 자료로는 0원) → 교재 값 재현은 ② 평가차액 칸에 5억원을 넣어 한다.
 */

async function openV2Formal(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "7", day: "1" });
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

/** 연도별 순손익 표 — col 0=평가기준일 이전 1년(2025)·1=2년(2024)·2=3년(2023), row = ①~㉒ 순서(0부터) */
async function fillFy(page: Page, col: number, row: number, value: string) {
  const input = page.locator(`[data-fy-col="${col}"][data-fy-row="${row}"] input`);
  await input.fill(value);
  await input.press("Tab");
}

async function fillCase(page: Page, opts: { goodwillAsDelta: boolean }) {
  await openV2Formal(page);

  // 1쪽 — 법인 정보
  await page.getByTestId("unlisted-v2-corp-name").fill("㈜대한");
  const start = fieldCard(page, "사업개시일");
  await start.getByLabel("연도").fill("2011");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", "70000");
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", "100000");

  // 할증 — 일반기업(중소·중견 아님) + 최대주주 등 해당(70,000주/100,000주)
  //   «일반기업» 라디오는 «최대주주 등 해당» 칩을 켜야 펼쳐진다.
  await page.getByText("최대주주 등 해당", { exact: true }).click();
  await page.getByText("일반기업", { exact: true }).click();

  // 사업연도별 순손익액 (별지 6쪽): row 0=①소득금액 · 1=②환급금이자 · 7=⑧법인세 · 15=⑯기업업무추진비 · 18=⑲지급이자
  await fillFy(page, 0, 0, "650000000");
  await fillFy(page, 0, 1, "5000000");
  await fillFy(page, 0, 7, "150000000");
  await fillFy(page, 1, 0, "580000000");
  await fillFy(page, 1, 15, "20000000");
  await fillFy(page, 1, 7, "110000000");
  await fillFy(page, 2, 0, "470000000");
  await fillFy(page, 2, 18, "15000000");
  await fillFy(page, 2, 7, "80000000");

  // 순자산가액 (별지 2~3쪽)
  await fillCurrency(page, "재무상태표상 자산가액", "10000000000");
  if (opts.goodwillAsDelta) await fillCurrency(page, "평가차액", "500000000"); // 교재: 영업권 평가액 5억(주어진 값)
  await fillCurrency(page, "선급비용 + 무형자산", "500000000"); // 개발비 — 상증규 §17의2 2호
  await fillCurrency(page, "재무상태표상 부채액", "5000000000");
  await fillCurrency(page, "퇴직급여 추계액", "1600000000"); // 계상액 8억 = 추계액의 50% → 16억 (상증규 §17의2 3호 다)
  await fillCurrency(page, "제충당금", "800000000"); // 퇴직급여충당금 계상액 차감 (상증규 §17의2 4호)
}

test("교재 문제19 — 영업권을 §59②로 자체 산출하는 경우(이 자료로는 0원): 순자산 37,000 · 평가 42,700 · 할증 51,240", async ({ page }) => {
  test.setTimeout(90_000);
  await fillCase(page, { goodwillAsDelta: false });
  const card = page.getByText("1주당 순자산가치", { exact: true }).locator("xpath=ancestor::div[contains(@class,'space-y')][1]");
  await expect(page.getByText("37,000원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("46,500원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("42,700원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("51,240원", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("3,586,800,000원", { exact: true }).first()).toBeVisible();
  void card;
});

test("교재 문제19 — 영업권 5억(주어진 값)을 평가차액으로 반영: 순자산 42,000 · 순손익 46,500 · 평가 44,700 · 3,754,800,000", async ({ page }) => {
  test.setTimeout(90_000);
  await fillCase(page, { goodwillAsDelta: true });
  await expect(page.getByText("42,000원", { exact: true }).first()).toBeVisible(); // ④ 1주당 순자산가치
  await expect(page.getByText("46,500원", { exact: true }).first()).toBeVisible(); // ⑤ 1주당 순손익가치
  await expect(page.getByText("44,700원", { exact: true }).first()).toBeVisible(); // ⑥ 1주당 평가액
  await expect(page.getByText("53,640원", { exact: true }).first()).toBeVisible(); // ⑧ 최대주주 할증 후
  await expect(page.getByText("3,754,800,000원", { exact: true }).first()).toBeVisible(); // 비상장주식 평가액
});
