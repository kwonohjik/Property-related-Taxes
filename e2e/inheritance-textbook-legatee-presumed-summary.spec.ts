/**
 * E2E: 상속세 교재 사례(갑) — 비상속인 유증·추정상속재산·배우자공제 한도·§24 종합한도 (2026-12-01)
 *
 * 사례(2026.6.10. 사망·거주자, 상속인 = 배우자·자녀 1(성년)):
 *   · 토지 시가 3억 · 아파트 기준시가 8.5억(시가 없음, 은행 담보 1억) · 예금 5억 · 보험금 1억(§8, 보험료 전액 피상속인)
 *   · 비상장주식 병 10,000주(10%, 최대주주 아님) × 20,000 = 2억 · 상장주식 500주 × 전후 2개월 평균 30,000 = 1,500만
 *   · §15 토지 처분 2025.7.10. 3억(1년 이내), 용도 입증 1억 → 2억 − min(3억 × 20%, 2억) = 1.4억
 *   · 사전증여: 형(비상속인) 2025.1.1. 2억(증여 당시 시가 — 상속개시일 평가액 2.5억 아님) → 5년 이내 합산
 *   · 은행 차입금 1억(금융채무) · 장례비 500만(봉안시설 200만 포함) → 일반 300만은 최소 500만 + 봉안 200만 = 700만
 *   · 유증: 친구(비상속인) 5억 · 배우자 실제 상속 10억
 *
 * 기대값(제 계산 = 엔진 = 화면, 3자 일치 확인):
 *   [물음 1] 과세가액 = 1,965,000,000 + 추정 140,000,000 − 107,000,000 + 200,000,000 = 2,198,000,000
 *   [물음 2] 배우자공제 한도 = (A 2,005,000,000 − B 500,000,000 + C 0) × 3/5 − E 0 = 903,000,000
 *            (A = 상속재산 1,965,000,000 + 추정 140,000,000 − 채무 100,000,000 — 시행령 §17①은 장례비를 빼지 않는다)
 *            실제 상속 10억 > 한도 → 903,000,000
 *   [물음 3] 배우자공제 9억 가정(실제 상속액 9억 입력) → 일괄 5억 + 배우자 9억 + 금융 1.43억((8.15억 − 금융채무 1억) × 20%) = 15.43억
 *            §24 한도 = 2,198,000,000 − 유증 500,000,000 − 형 증여 과세표준 190,000,000(2억 − 기타친족 1천만) = 1,508,000,000
 *            과세표준 690,000,000 · 산출세액 9천만 + 1.9억 × 30% = 147,000,000
 *
 * 회귀 대상(2026-12-01 이 사례로 찾은 결함):
 *   결과 요약 카드에 «추정상속재산 합산» 행이 없어 행 합계(2,058,000,000)가 과세가액 2,198,000,000과 어긋났다.
 *
 * ⚠️ 입력 경로 전제: 채무는 «협의분할 입력» 모드의 금융채무 항목으로 넣어야 §22 금융채무 차감이 된다
 *    (합계 단일 금액 모드면 순 금융재산 8.15억 → 금융공제 1.63억. 이 사례는 §24 한도에 걸려 과세표준은 같다).
 *
 * 법령 근거(KoreanLaw 원문 확인): §8 · §13①2호 · §14①·시행령 §9② · §15·시행령 §11④ · §19①(한도 산식)·시행령 §17① ·
 *   §21 · §22·시행령 §19①·시행규칙 §8 1호(금융회사 미취급 비상장주식 = 금융재산) · §24 · §53 4호 · §60 · §63①
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

async function closeEstateDialog(page: Page) {
  const dialog = page.getByTestId("estate-edit-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
}

/** 상속재산 추가 — 금액 칸은 종류마다 라벨이 달라 라벨로 지정. 주택·토지는 `시가` 또는 `보충적 평가방법` 스위치를 켠다. */
async function addEstateItem(
  page: Page,
  opts: { group?: RegExp; kind: RegExp | string; name: string; value: string; amountLabel?: string; supplementary?: boolean },
) {
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  if (opts.group) await page.getByRole("button", { name: opts.group }).first().click();
  await page.getByRole("button", { name: opts.kind }).first().click();
  const dialog = page.getByTestId("estate-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill(opts.name);
  if (opts.amountLabel) {
    await fillAndVerify(dialog.getByLabel(opts.amountLabel), opts.value);
  } else {
    await dialog.getByRole("switch", { name: opts.supplementary ? /^보충적 평가방법/ : /^시가 \(매매/ }).click();
    await fillAndVerify(dialog.getByPlaceholder("금액 입력").first(), opts.value);
  }
  await closeEstateDialog(page);
}

/** 채무·장례비 협의분할 모드 항목 추가 */
async function addDebt(page: Page, button: RegExp, name: string, amount: string, bongan = false) {
  await page.getByRole("button", { name: button }).click();
  const debt = page.getByTestId("debt-edit-dialog");
  await expect(debt).toBeVisible();
  await debt.getByPlaceholder("채권자·내용").fill(name);
  await debt.getByPlaceholder("금액").first().fill(amount);
  if (bongan) await debt.getByRole("switch", { name: /봉안시설 사용료/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(debt).toBeHidden();
}

/** 결과 요약 카드의 «라벨 → 값» 행 값 칸. SummaryRow는 testid가 없어 `라벨 span + 값 span` 구조로 집는다. */
function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

async function fillCase(page: Page, spouseActual: string) {
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });

  // Step0: 2026.6.10. 사망 · 배우자 · 자녀(성년)
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "10" });
  await addHeir(page, "heir", "spouse", { residentNumber: "600101-2000000" });
  await addHeir(page, "heir", "child", { residentNumber: "900101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step1: 토지 시가 · 아파트 기준시가 · 예금 · 보험금(§8)
  await addEstateItem(page, { kind: /^🏔 토지/, name: "토지", value: "300000000" });
  await addEstateItem(page, { kind: /^🏠 주택/, name: "아파트", value: "850000000", supplementary: true });
  await addEstateItem(page, { kind: "예금·펀드·채권·공제금", name: "예금", value: "500000000", amountLabel: "잔액 또는 시가" });
  await addEstateItem(page, {
    group: /보험금 \(§8\)/,
    kind: "예금·펀드·채권·공제금",
    name: "보험금",
    value: "100000000",
    amountLabel: "잔액 또는 시가",
  });

  // 비상장주식 — 1주당 20,000원이 되도록: 발행 100,000주 · 순손익 2억 × 3년(÷10% = 20억) · 순자산 20억 → 20억/10만주
  await page.getByTestId("estate-add-header-stock").click();
  await page.getByRole("button", { name: /비상장주식/ }).first().click();
  const stock = page.getByRole("dialog").first();
  await expect(stock).toBeVisible();
  await stock.getByLabel(/회사명/).fill("병 주식회사");
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(0), "100000");
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(1), "10000");
  await fillAndVerify(stock.getByLabel(/직전 1사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/직전 2사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/직전 3사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/순자산가치 \(회사 전체/), "2000000000");
  await stock.getByRole("button", { name: "닫기" }).click();
  await expect(stock).toBeHidden();

  // 상장주식 500주 × 전후 2개월 종가 평균 30,000 (상속개시일 종가 35,000 아님)
  await page.getByTestId("estate-add-header-stock").click();
  await page.getByText("상장주식", { exact: true }).click();
  const listed = page.getByRole("dialog", { name: "상장주식 편집" });
  await listed.getByRole("combobox").first().fill("상장사");
  await listed.getByPlaceholder("6자리 숫자").fill("123450");
  await fillAndVerify(listed.getByPlaceholder("주식 수 입력"), "500");
  await fillAndVerify(listed.getByRole("textbox", { name: /전후 2개월 종가 단순평균/ }), "30000");
  await listed.getByRole("button", { name: "닫기" }).click();
  await expect(listed).toBeHidden();

  // §15 부동산 처분 — 입력칸 3개 = [1년 이내, 1년 초과~2년 이내, 사용처 확인 금액]
  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed).toBeVisible();
  await presumed.getByPlaceholder("0").nth(0).fill("300000000");
  await presumed.getByPlaceholder("0").nth(2).fill("100000000");
  await expect(presumed).toContainText("추정상속재산 가산 = 140,000,000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step2: 협의분할 입력 모드 — 금융채무 1억 + 장례비 300만 + 봉안시설 200만
  await page.getByRole("switch", { name: /협의분할 입력/ }).click();
  await addDebt(page, /\+ 금융채무 추가/, "은행 차입금(아파트 담보)", "100000000");
  await addDebt(page, /\+ 장례비 추가/, "장례비", "3000000");
  await addDebt(page, /\+ 장례비 추가/, "납골시설 사용료", "2000000", true);
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step3: 사전증여 — 형(비상속인·기타 친족) 2025.1.1. 2억
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const gift = page.getByTestId("prior-gift-edit-dialog");
  await expect(gift).toBeVisible();
  await fillDateAndVerify(page, { year: "2025", month: "1", day: "1" }, { scope: gift });
  await gift.getByRole("switch", { name: "상속인에게 증여" }).click();
  await expect(gift.getByRole("switch", { name: "상속인에게 증여" })).toHaveAttribute("aria-checked", "false");
  await gift.locator("select").nth(1).selectOption({ label: "기타 친족" });
  await fillAndVerify(gift.getByLabel("증여재산가액"), "200000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(gift).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step4: 배우자 실제 상속액 · 순 금융재산 자동 채움(8.15억 − 금융채무 1억) · 친구 유증 5억
  await page.getByRole("button", { name: /상속공제 — 배우자·금융재산/ }).click();
  await fillAndVerify(page.getByLabel(/^배우자 실제 상속액/), spouseActual);
  await expect(page.getByLabel(/^순 금융재산/)).toHaveValue("715,000,000");
  await page.getByRole("button", { name: /상속외자 유증 §19·§24/ }).click();
  await fillAndVerify(page.getByLabel("상속외자 유증 금액 (§19·§24 분자 차감)"), "500000000");

  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  const deductionInput = resp.request().postDataJSON()?.deductionInput;
  expect(deductionInput?.spouseActualAmount).toBe(Number(spouseActual));
  expect(deductionInput?.legateeAmountNonHeir).toBe(500_000_000);
  const { result } = await resp.json();
  await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });
  return result;
}

/** [물음 1] 과세가액 — 요약 카드 행 합계가 과세가액과 맞아야 한다(회귀: 추정상속재산 행 누락) */
async function expectTaxableSummary(page: Page) {
  await expect(summaryValue(page, "상속재산 평가액")).toHaveText("1,965,000,000");
  await expect(summaryValue(page, "추정상속재산 합산")).toHaveText("+ 140,000,000");
  await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 107,000,000");
  await expect(summaryValue(page, "사전증여재산 합산")).toHaveText("+ 200,000,000");
  await expect(summaryValue(page, "상속세 과세가액")).toHaveText("2,198,000,000");
}

test.describe("상속세 교재 사례(갑) — 비상속인 유증·추정상속재산·배우자공제 한도", () => {
  test("LP-1: [물음 1·2] 과세가액 2,198,000,000 · 배우자공제 한도 903,000,000 (실제 상속 10억)", async ({ page }) => {
    test.setTimeout(180_000);
    const result = await fillCase(page, "1000000000");
    await expectTaxableSummary(page);

    const table = result.deductionDetail.spouseDeductionDetail.legalShareTable;
    expect(table.grossPlusPresumed).toBe(2_105_000_000);
    expect(table.debtDeducted).toBe(100_000_000); // 장례비는 빼지 않는다(시행령 §17①)
    expect(table.legateeNonHeirDeducted).toBe(500_000_000);
    expect(table.numerator).toBe(1_505_000_000);
    expect(result.deductionDetail.spouseDeduction).toBe(903_000_000);
  });

  test("LP-2: [물음 3] 배우자공제 9억 → §24 한도 1,508,000,000 · 과세표준 690,000,000 · 산출세액 147,000,000", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const result = await fillCase(page, "900000000");
    await expectTaxableSummary(page);

    expect(result.deductionDetail.chosenMethod).toBe("lump_sum");
    expect(result.deductionDetail.spouseDeduction).toBe(900_000_000);
    expect(result.deductionDetail.financialDeduction).toBe(143_000_000);
    expect(result.deductionDetail.rawTotalDeduction).toBe(1_543_000_000);
    await expect(summaryValue(page, "상속공제 합계")).toHaveText("- 1,508,000,000");
    await expect(summaryValue(page, "과세표준")).toHaveText("690,000,000");
    await expect(summaryValue(page, "산출세액 (누진세율)")).toHaveText("147,000,000");
  });
});
