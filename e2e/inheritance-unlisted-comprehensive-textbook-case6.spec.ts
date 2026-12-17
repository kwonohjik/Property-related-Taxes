/**
 * E2E: 교재 「(6) 비상장주식 종합평가사례」 화면 출력 고정 — 별지 제4호 부표3 제1·2·4·5·6쪽.
 *
 * 자료: ㈜향기 · 상속개시일(평가기준일) 2025.1.20. · 발행 50,000주 · 액면 5,000원 · 상속 26,000주
 *   · 최대주주 등(50% 초과) · 중소·중견기업 아님 · 부동산과다보유법인 아님 · 자본금 변동 없음
 *   · 사업연도 2024·2023·2022 소득금액과 가산·차감 항목, 평가차액 자산 8행·부채 3행(교재 제4쪽)
 *
 * 교재 해답: 다 76,842,660 / 62,416,500 / △5,311,910 · 사 1,536 / 1,248 / △106 · 아 1,166 · 차 11,660
 *   · 평가차액 107,324,150 − 15,775,800 = 91,548,350 · 순자산가액 489,351,700 · 영업권 0
 *   · ④ 9,787 · ⑥ 10,910 · ⑦ 13,092 · 26,000주 × 13,092 = 340,392,000원
 *
 * 교재 표기 차이(정답 무관):
 *   - 제6쪽 2024 「가. 소계」 138,867,000 → 화면 138,876,000(105,780,000 + 2,350,500 + 30,745,500)
 *   - 제1쪽 7,829는 교재 표에서 ⑥㉮ 줄에 찍혀 있으나 ㉯(④ 9,787 × 80%) 값이다. ㉮는 10,910.
 *
 * 엔진 anchor: __tests__/tax-engine/property-valuation/textbook-comprehensive-case6.anchor.test.ts
 * 입력 헬퍼: inheritance-unlisted-textbook-q19.spec.ts · valuation-delta-default-rows.spec.ts 와 같은 경로
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function openV2Formal(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "1", day: "20" });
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

/** 사업연도 표 — col 0=2024 · 1=2023 · 2=2022, row = ①~㉒ 순서(0부터) */
async function fillFy(page: Page, row: number, values: [string, string, string]) {
  for (let col = 0; col < 3; col++) {
    if (!values[col]) continue;
    const input = page.locator(`[data-fy-col="${col}"][data-fy-row="${row}"] input`);
    await input.fill(values[col]);
    await input.press("Tab");
  }
}

const ASSET_ROWS: [string, string, string][] = [
  ["미수이자", "5744770", "5300000"],
  ["매출채권", "299050000", "298534500"],
  ["단기대여금", "493000000", "495000000"],
  ["상품및제품", "49527500", "55027500"],
  ["투자유가증권", "275554500", "250887000"],
  ["외화채권", "145300200", "150670350"],
  ["토지", "400550000", "330500000"],
  ["기계장치", "334410000", "309893470"],
];
const LIABILITY_ROWS: [string, string, string][] = [
  ["외화채무", "185335800", "200560000"],
  ["손해배상금", "26000000", ""],
  ["보증채무", "5000000", ""],
];

async function fillDeltaRows(page: Page) {
  const toggle = page.locator('[data-variant="card"]').filter({ hasText: "행 단위 입력 모드" }).getByRole("switch");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await expect(page.getByPlaceholder("계정과목")).toHaveCount(2); // 기본 자산 1 · 부채 1

  for (let i = 1; i < ASSET_ROWS.length; i++) await page.getByRole("button", { name: "+ 자산 행 추가" }).click();
  for (let i = 1; i < LIABILITY_ROWS.length; i++) await page.getByRole("button", { name: "+ 부채 행 추가" }).click();
  await expect(page.getByPlaceholder("계정과목")).toHaveCount(ASSET_ROWS.length + LIABILITY_ROWS.length);

  // 화면 순서: 자산 행 전부 → 부채 행 전부. 「금액」 placeholder는 다른 섹션에도 있어(13개) 라벨로 찾는다.
  const all = [...ASSET_ROWS, ...LIABILITY_ROWS];
  const evalInputs = page.getByLabel("평가액", { exact: true });
  const bookInputs = page.getByLabel("장부", { exact: true });
  await expect(evalInputs).toHaveCount(all.length);
  await expect(bookInputs).toHaveCount(all.length);
  for (let i = 0; i < all.length; i++) {
    const [name, evaluation, book] = all[i];
    await page.getByPlaceholder("계정과목").nth(i).fill(name);
    await evalInputs.nth(i).fill(evaluation);
    if (book) await bookInputs.nth(i).fill(book);
  }

  // D-10 — 새 자산 행은 평가 방법을 골라야 계산된다. 교재 해답은 §55① 후단 장부가액 하한을 따지지 않았으므로 「기타」.
  const otherBasis = page.locator('input[data-testid^="delta-basis-"][data-testid$="-other"]');
  await expect(otherBasis).toHaveCount(ASSET_ROWS.length);
  for (let i = 0; i < ASSET_ROWS.length; i++) {
    await otherBasis.nth(i).check();
    await expect(otherBasis.nth(i)).toBeChecked();
  }
  await expect(page.locator('[data-testid^="delta-floor-error-"]')).toHaveCount(0);
}

/** 행 안에 그 금액이 «통째로» 있다(앞뒤에 숫자·콤마 없음) */
async function expectAmount(page: Page, testid: string, amount: string) {
  const escaped = amount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await expect(page.getByTestId(testid)).toContainText(new RegExp(`(?<![\\d,])${escaped}(?![\\d,])`));
}

/** 제6쪽 한 행의 금액 칸 3개(2024·2023·2022) */
function p6Values(page: Page, cell: string) {
  return page.getByTestId(`p6-${cell}`).locator("td.text-right");
}

test.describe("교재 비상장주식 종합평가사례 (6) — 별지 제4호 부표3 화면 일치", () => {
  test("제1·2·4·5·6쪽이 교재 해답과 같다 (26,000주 × 13,092 = 340,392,000원)", async ({ page }) => {
    test.setTimeout(150_000);
    await openV2Formal(page);

    // 1쪽 — 법인 정보
    await page.getByTestId("unlisted-v2-corp-name").fill("㈜향기");
    const start = fieldCard(page, "사업개시일");
    await start.getByLabel("연도").fill("1992");
    await start.getByLabel("월").fill("1");
    await start.getByLabel("일", { exact: true }).fill("1");
    await fillCurrency(page, "보유 주식수", "26000");
    await fillCurrency(page, "1주당 액면가액", "5000");
    await fillCurrency(page, "발행주식총수", "50000");

    // 할증 — 최대주주 등 해당 + 일반기업(«일반기업»은 칩을 켜야 펼쳐진다)
    await page.getByText("최대주주 등 해당", { exact: true }).click();
    await page.getByText("일반기업", { exact: true }).click();

    // 제6쪽 입력 — 교재 해설 제6쪽 칸 배치 그대로
    await fillFy(page, 0, ["105780000", "82558700", "60450730"]); // ① 각 사업연도 소득금액
    await fillFy(page, 1, ["2350500", "", "5450330"]); // ② 환급금 이자
    await fillFy(page, 2, ["30745500", "18500000", ""]); // ③ 수입배당금 익금불산입
    await fillFy(page, 7, ["32627890", "19591370", "19232230"]); // ⑧ 법인세
    await fillFy(page, 8, ["3262780", "1959130", "1923220"]); // ⑨ 농특세·지방소득세
    await fillFy(page, 9, ["1535750", "5295700", "760000"]); // ⑩ 벌금·과태료
    await fillFy(page, 12, ["", "3965500", ""]); // ⑬ 징수불이행
    await fillFy(page, 13, ["9527020", "", "33646720"]); // ⑭ 과다경비 등
    await fillFy(page, 14, ["1213600", "4500000", ""]); // ⑮ 기부금 한도초과
    await fillFy(page, 15, ["10300500", "", "15650800"]); // ⑯ 기업업무추진비 한도초과
    await fillFy(page, 16, ["3565800", "", ""]); // ⑰ 업무무관 비용
    await fillFy(page, 18, ["", "3330500", ""]); // ⑲ 지급이자

    // 제2쪽 입력 — 순자산가액
    await fillCurrency(page, "재무상태표상 자산가액", "2476889520");
    await fillCurrency(page, "선급비용 + 무형자산", "65400500");
    await fillCurrency(page, "재무상태표상 부채액", "1833780000");
    await fillCurrency(page, "법인세", "32627890");
    await fillCurrency(page, "지방소득세", "3262780");
    await fillCurrency(page, "퇴직급여 추계액", "445785000");
    await fillCurrency(page, "제충당금", "301770000");

    // 제4쪽 입력 — 평가차액 행
    await fillDeltaRows(page);

    // 별지 미리보기 펼침
    await page.getByTestId("besshi-form-toggle").click();
    await expect(page.getByTestId("p6-①")).toBeVisible({ timeout: 10_000 });

    // ── 제6쪽 7. 순손익액
    await expect(p6Values(page, "①")).toHaveText(["105,780,000", "82,558,700", "60,450,730"]);
    await expect(p6Values(page, "②")).toHaveText(["2,350,500", "0", "5,450,330"]);
    await expect(p6Values(page, "③")).toHaveText(["30,745,500", "18,500,000", "0"]);
    await expect(p6Values(page, "가")).toHaveText(["138,876,000", "101,058,700", "65,901,060"]);
    await expect(p6Values(page, "⑧")).toHaveText(["32,627,890", "19,591,370", "19,232,230"]);
    await expect(p6Values(page, "⑨")).toHaveText(["3,262,780", "1,959,130", "1,923,220"]);
    await expect(p6Values(page, "⑩")).toHaveText(["1,535,750", "5,295,700", "760,000"]);
    await expect(p6Values(page, "⑬")).toHaveText(["0", "3,965,500", "0"]);
    await expect(p6Values(page, "⑭")).toHaveText(["9,527,020", "0", "33,646,720"]);
    await expect(p6Values(page, "⑮")).toHaveText(["1,213,600", "4,500,000", "0"]);
    await expect(p6Values(page, "⑯")).toHaveText(["10,300,500", "0", "15,650,800"]);
    await expect(p6Values(page, "⑰")).toHaveText(["3,565,800", "0", "0"]);
    await expect(p6Values(page, "⑲")).toHaveText(["0", "3,330,500", "0"]);
    await expect(p6Values(page, "나")).toHaveText(["62,033,340", "38,642,200", "71,212,970"]);
    await expect(p6Values(page, "다")).toHaveText(["76,842,660", "62,416,500", "△5,311,910"]);
    await expect(p6Values(page, "마")).toHaveText(["76,842,660", "62,416,500", "△5,311,910"]);
    await expect(p6Values(page, "바")).toHaveText(["50,000주", "50,000주", "50,000주"]);
    await expect(p6Values(page, "사")).toHaveText(["1,536", "1,248", "△106"]);
    const p6 = page.getByRole("region", { name: "제6쪽 순손익액 명세" });
    await expect(p6).toContainText(/아\. 가중평균액.*=\s*1,166(?!\d)/);
    await expect(page.getByTestId("p6-차")).toContainText(/=\s*11,660(?!\d)/);

    // ── 제4쪽 5. 평가차액
    // ①·② 합계는 같은 행 — testid가 라벨 칸(td)에 있어 그 행으로 본다
    const p4Total = page.getByTestId("p4-①").locator("xpath=ancestor::tr[1]");
    // 교재는 합계 행의 평가액·장부 칸을 비워 두었다 — 화면은 합(평가액 2,003,136,970 · 장부 1,895,812,820)도 보인다
    await expect(p4Total).toHaveText(
      "① 합계2,003,136,9701,895,812,820107,324,150② 합계216,335,800200,560,00015,775,800",
    );
    await expectAmount(page, "p4-가", "91,548,350");
    const p4Row = (name: string) => page.locator("tr").filter({ has: page.getByRole("cell", { name, exact: true }) });
    await expect(p4Row("미수이자")).toContainText("444,770");
    await expect(p4Row("단기대여금")).toContainText("△2,000,000");
    await expect(p4Row("외화채권")).toContainText("△5,370,150");
    await expect(p4Row("기계장치")).toContainText("24,516,530");

    // ── 제2쪽 4. 순자산가액
    await expectAmount(page, "p2-①", "2,476,889,520");
    await expectAmount(page, "p2-②", "91,548,350");
    await expectAmount(page, "p2-⑥", "65,400,500");
    await expectAmount(page, "p2-⑧", "2,503,037,370");
    await expectAmount(page, "p2-⑨", "1,833,780,000");
    await expectAmount(page, "p2-⑩", "32,627,890");
    await expectAmount(page, "p2-⑫", "3,262,780");
    await expectAmount(page, "p2-⑭", "445,785,000");
    await expectAmount(page, "p2-⑰", "301,770,000");
    await expectAmount(page, "p2-⑲", "2,013,685,670");
    await expectAmount(page, "p2-다", "489,351,700");
    await expectAmount(page, "p2-라", "0");
    await expectAmount(page, "p2-마", "489,351,700");

    // ── 제5쪽 6. 영업권
    await expectAmount(page, "p5-가", "58,341,511");
    await expectAmount(page, "p5-가-①", "76,842,660");
    await expectAmount(page, "p5-가-②", "62,416,500");
    await expectAmount(page, "p5-가-③", "△5,311,910");
    await expectAmount(page, "p5-나", "29,170,755");
    await expectAmount(page, "p5-다", "489,351,700");
    await expectAmount(page, "p5-마", "48,935,170");
    await expectAmount(page, "p5-사", "0");
    await expectAmount(page, "p5-자", "0");

    // ── 제1쪽 3. 1주당 가액의 평가
    await expectAmount(page, "p1-③", "489,351,700");
    await expectAmount(page, "p1-④", "9,787");
    await expectAmount(page, "p1-⑤", "11,660");
    await expectAmount(page, "p1-⑥", "10,910");
    await expectAmount(page, "p1-⑥-㉮", "10,910");
    await expectAmount(page, "p1-⑥-㉯", "7,829");
    await expectAmount(page, "p1-⑦", "13,092");
    await expectAmount(page, "p1-⑦-㉮", "2,182");
    await expectAmount(page, "p1-⑦-㉯", "13,092");
    await expectAmount(page, "p1-총", "340,392,000");
  });
});
