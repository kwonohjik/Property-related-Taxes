/**
 * E2E: 교재 「(1) 순손익가치의 계산사례」(한국세무사회, 2009 주식변동실무해설 pp.237-239 일부 편집)
 *      화면 출력 고정 — 별지 제4호 부표3 제6쪽 「7. 순손익액」 표 ①~차.
 *
 * 자료:
 *   - 평가기준일 2022.6.30. · 사업개시일 2001.3.1.(12월말 법인) · 1주당 액면 5,000원
 *   - 2021.6.30. 유상증자 50,000주(액면 발행) · 2021.10.30. 무상증자 30,000주 → 2021말 180,000주
 *     (교재 자본금 표의 2021 「기초 150,000」은 오기 — 100,000 + 50,000 + 30,000 = 180,000)
 *   - 순손익액: 2019 80,000천원 · 2020 110,000천원 · 2021 사업연도소득 140,000천원
 *   - 2021 신고조정: 환급가산금 1,000,000 / 접대비 한도초과 6,000,000 / 기부금 한도초과 3,800,000 /
 *     원천세 징수불이행 가산세 500,000 / 업무무관 지급이자 3,000,000 / 법인세 7,000,000 / 지방소득세 700,000
 *
 * 교재 해답(제6쪽): 다. 120,000,000 · 110,000,000 · 80,000,000 / 라. 12,500,000 · 25,000,000 · 25,000,000 /
 *   마. 132,500,000 · 135,000,000 · 105,000,000 / 바. 180,000 × 3 / 사. 736 · 750 · 583 /
 *   아. 715 / 자. 10% / 차. 7,150
 *
 * 엔진 anchor: __tests__/tax-engine/property-valuation/pdf-case-1-formal-valuation.test.ts
 * 진입 경로·입력 헬퍼: inheritance-unlisted-capital-increase-section56-5.spec.ts 와 동일
 */
import { test, expect, type Page, type Locator } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";

async function gotoV2FormalValuationCard(page: Page) {
  await page.goto("/calc/inheritance-tax");

  // Step0: 상속개시일(= 평가기준일)
  await page.getByLabel("연도").first().fill("2022");
  await page.getByLabel("월").first().fill("6");
  await page.getByLabel("일").first().fill("30");

  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
}

/** FieldCard(라벨 exact span 기준) 안의 DateInput 채우기 — 같은 라벨 카드가 여럿이면 nth */
async function fillFieldCardDate(page: Page, label: string, y: string, m: string, d: string, nth = 0) {
  const card = page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .nth(nth);
  await card.getByLabel("연도").fill(y);
  await card.getByLabel("월").fill(m);
  await card.getByLabel("일").fill(d);
}

/** 사업연도 열의 개시일·종료일을 모두 채운다(종료일만 덮어쓰면 자동 개시일과 어긋나 0개월이 된다). */
async function fillFiscalYear(col: Locator, y: string) {
  await col.getByLabel("연도").nth(0).fill(y);
  await col.getByLabel("월").nth(0).fill("1");
  await col.getByLabel("일").nth(0).fill("1");
  await col.getByLabel("연도").nth(1).fill(y);
  await col.getByLabel("월").nth(1).fill("12");
  await col.getByLabel("일").nth(1).fill("31");
}

/** 입력표 한 행(라벨 기준)의 [2021, 2020, 2019] 칸 채우기 — 빈 문자열은 건너뜀 */
async function fillAdjRow(page: Page, label: string, values: [string, string, string]) {
  const row = page.locator('[role="row"]').filter({ hasText: label });
  await expect(row).toHaveCount(1);
  for (let i = 0; i < 3; i++) {
    if (values[i]) await row.getByPlaceholder("0").nth(i).fill(values[i]);
  }
}

/** 제6쪽 한 행의 금액 칸 3개(2021·2020·2019) */
function p6Values(page: Page, cell: string) {
  return page.getByTestId(`p6-${cell}`).locator("td.text-right");
}

test.describe("교재 순손익가치 계산사례 — 별지 제6쪽 7. 순손익액 화면 일치", () => {
  test("①~차 전 행이 교재 해답과 같다 (1주당 순손익가치 7,150원)", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoV2FormalValuationCard(page);

    // 법인 기본 정보
    await page.getByPlaceholder("법인명 입력").fill("△△기계(주)");
    await fillFieldCardDate(page, "사업개시일", "2001", "3", "1");
    await fillFieldCardDate(page, "평가기준일", "2022", "6", "30");
    await page.getByLabel("1주당 액면가액", { exact: true }).fill("5000");
    await page.getByPlaceholder("발행주식총수").fill("180000");
    await page.getByPlaceholder("보유 주식수").fill("180000");

    // 사업연도 라벨·기간
    const yearLabels = page.getByPlaceholder("사업연도 라벨");
    const years = ["2021", "2020", "2019"];
    for (let i = 0; i < 3; i++) {
      await yearLabels.nth(i).fill(years[i]);
      await fillFiscalYear(yearLabels.nth(i).locator(".."), years[i]);
    }

    // ① 소득금액 + 2021 신고조정(2020·2019는 조정 없음 가정)
    await fillAdjRow(page, "각 사업연도 소득금액", ["140000000", "110000000", "80000000"]);
    await fillAdjRow(page, "국세·지방세 환급금 이자", ["1000000", "", ""]); // ②
    await fillAdjRow(page, "법인세 총결정세액", ["7000000", "", ""]); // ⑧
    await fillAdjRow(page, "법인세 부가세·농특세·지방소득세", ["700000", "", ""]); // ⑨
    await fillAdjRow(page, "징수불이행 세액", ["500000", "", ""]); // ⑬
    await fillAdjRow(page, "기부금 한도초과액", ["3800000", "", ""]); // ⑮
    await fillAdjRow(page, "기업업무추진비 한도초과액", ["6000000", "", ""]); // ⑯
    await fillAdjRow(page, "지급이자 손금불산입", ["3000000", "", ""]); // ⑲

    // 자본금 변동 ① 유상증자 2021.6.30. 50,000주 @ 5,000원
    await page.getByRole("button", { name: /변동 추가/ }).click();
    await fillFieldCardDate(page, "변동일", "2021", "6", "30", 0);
    await page.getByPlaceholder("증가·감소 주식수").nth(0).fill("50000");
    await page.getByPlaceholder("1주당 납입·지급금액").fill("5000");

    // 자본금 변동 ② 무상증자 2021.10.30. 30,000주
    await page.getByRole("button", { name: /변동 추가/ }).click();
    await page
      .locator("select")
      .filter({ has: page.locator('option[value="free_issue"]') })
      .nth(1)
      .selectOption("free_issue");
    await fillFieldCardDate(page, "변동일", "2021", "10", "30", 1);
    await page.getByPlaceholder("증가·감소 주식수").nth(1).fill("30000");

    // 별지 제4호 부표3 미리보기 펼침
    await page.getByTestId("besshi-form-toggle").click();
    await expect(page.getByTestId("p6-①")).toBeVisible({ timeout: 5_000 });

    // ① ~ 가.
    await expect(p6Values(page, "①")).toHaveText(["140,000,000", "110,000,000", "80,000,000"]);
    await expect(p6Values(page, "②")).toHaveText(["1,000,000", "0", "0"]);
    await expect(p6Values(page, "가")).toHaveText(["141,000,000", "110,000,000", "80,000,000"]);

    // ⑧ ~ 나.
    await expect(p6Values(page, "⑧")).toHaveText(["7,000,000", "0", "0"]);
    await expect(p6Values(page, "⑨")).toHaveText(["700,000", "0", "0"]);
    await expect(p6Values(page, "⑬")).toHaveText(["500,000", "0", "0"]);
    await expect(p6Values(page, "⑮")).toHaveText(["3,800,000", "0", "0"]);
    await expect(p6Values(page, "⑯")).toHaveText(["6,000,000", "0", "0"]);
    await expect(p6Values(page, "⑲")).toHaveText(["3,000,000", "0", "0"]);
    await expect(p6Values(page, "나")).toHaveText(["21,000,000", "0", "0"]);

    // 다. ~ 사.
    await expect(p6Values(page, "다")).toHaveText(["120,000,000", "110,000,000", "80,000,000"]);
    await expect(p6Values(page, "라")).toHaveText(["12,500,000", "25,000,000", "25,000,000"]);
    await expect(p6Values(page, "마")).toHaveText(["132,500,000", "135,000,000", "105,000,000"]);
    await expect(p6Values(page, "바")).toHaveText(["180,000주", "180,000주", "180,000주"]);
    await expect(p6Values(page, "사")).toHaveText(["736", "750", "583"]);

    // 아. 715 · 자. 10% · 차. 7,150
    const section = page.getByRole("region", { name: "제6쪽 순손익액 명세" });
    await expect(section).toContainText(/아\. 가중평균액.*=\s*715(?!\d)/);
    await expect(section).toContainText(/자\. 기획재정부령이 정하는 율\s*=\s*10%/);
    await expect(page.getByTestId("p6-차")).toContainText(/=\s*7,150(?!\d)/);
  });
});
