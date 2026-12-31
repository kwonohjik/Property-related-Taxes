/**
 * E2E: 상속세 교재 사례(허무해) — 분할 미신고 → 배우자 실제 상속액 0 → 배우자공제 5억 (2026-12-01)
 *
 * 사례(2026.5.15. 사망·거주자, 배우자 53세·아들 27세, 분할 신고 안 함, 상속세 부담 최소화):
 *   · 예금 5억 · 퇴직금 1.5억(§10 간주) · 비상장 중소기업 ㈜대박 보통주 4만주(발행 5만주 = 80% 최대주주)
 *       1주당 순손익가치 3만 · 순자산가치 2만 → (3만×3 + 2만×2)/5 = 26,000 (순자산 80% 하한 16,000 미달 아님)
 *       → 4만주 × 26,000 = 1,040,000,000 (중소기업이라 §63③ 최대주주 할증 0%)
 *   · 은행차입 3.5억(2025.10.1. · 사망 전 1년 내) 중 2.5억 용도 불분명 → §15①2호
 *       미소명 2.5억 − min(3.5억 × 20%, 2억) = 1.8억 (영 §11④)
 *   · 장례비 300만(봉안시설 없음) → 최소 500만 (영 §9②1호)
 *
 * 기대값(제 계산 = 엔진 calcInheritanceTax 직접 호출 = 화면, 3자 일치 확인):
 *   상속재산 1,690,000,000 + 추정 180,000,000 − (채무 350,000,000 + 장례비 5,000,000) = 과세가액 1,515,000,000
 *   일괄공제 5억(기초 2억 + 자녀 5천만 = 2.5억 < 5억) + 배우자공제 5억(§19④ 실제 상속 없음)
 *   + 금융재산공제 3천만(순금융재산 = 예금 5억 − 금융채무 3.5억 = 1.5억 × 20%; 최대주주 주식은 §22② 제외)
 *   → 과세표준 485,000,000
 *
 * 🔴 이 spec이 잠그는 결함: 「배우자 실제 상속액」 칸의 "0"이 `parseAmount(raw) || undefined`로 undefined가 되어
 *    요청에서 빠졌고, 엔진이 법정상속분(9.12억)을 배우자공제로 잡아 과세표준이 73,000,000으로 4.12억 과소했다.
 *    0(=없음·분할 미신고)과 빈칸(=상속재산을 법정상속분대로 안분)은 다른 뜻이다.
 *    (2026-12-25: 빈칸 기본값에서 추정상속재산을 뺐다 — 9.12억 → 8.04억)
 *
 * ⚠️ 입력 경로 전제: 채무는 «협의분할 입력» 모드의 금융채무 항목으로 넣어야 §22 금융채무 차감이 된다
 *    (합계 단일 금액 모드는 금융채무로 표시되지 않는다). 최대주주 주식은 §22② 토글을 직접 켠다(자동 판정 없음).
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

async function closeDialog(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
}

/** 결과 요약 카드의 «라벨 → 값» 행 값 칸 (e2e/inheritance-textbook-taxbase-deemed-presumed.spec.ts와 동일 구조) */
function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

/** Step0~Step4(공제) 직전까지 입력 — 배우자 실제 상속액은 건드리지 않는다. */
async function fillUntilDeductionStep(page: Page) {
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });

  // Step0: 상속개시일 2026.5.15. + 배우자(53세) · 아들(27세)
  await fillDateAndVerify(page, { year: "2026", month: "5", day: "15" });
  await addHeir(page, "heir", "spouse", { residentNumber: "730101-2000000" });
  await addHeir(page, "heir", "child", { residentNumber: "990101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step1: 예금 5억
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
  let estate = page.getByTestId("estate-edit-dialog");
  await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
  await fillAndVerify(estate.getByLabel("잔액 또는 시가"), "500000000");
  await closeDialog(page);

  // 퇴직금 1.5억 — 간주상속재산(§10)
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /퇴직금 등 \(§10\)/ }).first().click();
  await page.getByRole("button", { name: "현금" }).first().click();
  estate = page.getByTestId("estate-edit-dialog");
  await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("퇴직금");
  await fillAndVerify(estate.getByLabel("현금 금액"), "150000000");
  await closeDialog(page);

  // 비상장주식 — 1주당 순손익가치 3만 = 연 순손익 1.5억(×3+×2+×1)/6 ÷ 10% ÷ 5만주, 순자산 10억 = 2만 × 5만주
  await page.getByRole("button", { name: /\+ 주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).first().click();
  const stock = page.getByRole("dialog").first();
  await expect(stock).toBeVisible();
  await stock.getByLabel(/회사명/).fill("㈜대박");
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(0), "50000");
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(1), "40000");
  for (const y of ["1", "2", "3"]) {
    await fillAndVerify(stock.getByLabel(new RegExp(`직전 ${y}사업연도 순손익액`)), "150000000");
  }
  await fillAndVerify(stock.getByLabel(/순자산가치 \(회사 전체/), "1000000000");
  await stock.getByRole("switch", { name: /§63③ 최대주주/ }).click();
  await stock.getByText("중소기업", { exact: true }).first().click();
  // 화면 평가액 = 손계산 (26,000원 × 4만주)
  await expect(stock).toContainText("1,040,000,000");
  // 80% 보유 최대주주 → §22② 금융재산공제 배제 (자동 판정이 없어 직접 켠다)
  await stock.getByText("최대주주에 해당", { exact: true }).click();
  await stock.getByRole("button", { name: "닫기" }).click();
  await expect(stock).toBeHidden();

  // 추정상속재산 §15 — 금융기관 채무 3.5억(1년 이내), 사용처 확인 1억 → 용도불분명 2.5억
  await page.getByRole("button", { name: /\+ 채무 부담/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed).toBeVisible();
  await presumed.getByPlaceholder("0").nth(0).fill("350000000");
  await presumed.getByPlaceholder("0").nth(2).fill("100000000");
  await expect(presumed).toContainText("추정상속재산 가산 = 180,000,000");
  await closeDialog(page);
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step2: 협의분할 입력 모드 — 금융채무 3.5억 + 장례비 300만(최소 500만 적용)
  await page.getByRole("switch", { name: /협의분할 입력/ }).click();
  await page.getByRole("button", { name: /\+ 금융채무 추가/ }).click();
  let debt = page.getByTestId("debt-edit-dialog");
  await expect(debt).toBeVisible();
  await debt.getByPlaceholder("채권자 성명(상호)").fill("은행 차입금");
  await debt.getByPlaceholder("금액").first().fill("350000000");
  await closeDialog(page);
  await page.getByRole("button", { name: /\+ 장례비 추가/ }).click();
  debt = page.getByTestId("debt-edit-dialog");
  await debt.getByPlaceholder("채권자·내용").fill("장례비");
  await debt.getByPlaceholder("금액").first().fill("3000000");
  await closeDialog(page);
  await expect(page.getByText("합계 5,000,000")).toBeVisible();
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step3: 사전증여 없음 → Step4(공제·세액공제)
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByRole("button", { name: /계산하기/ })).toBeVisible();
}

async function calculate(page: Page) {
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });
  return resp;
}

test.describe("상속세 교재 사례(허무해) — 분할 미신고 배우자 실제 상속액 0", () => {
  test("HM-1: 배우자 실제 상속액 0 입력 → 요청에 0이 실리고 배우자공제 5억 · 과세표준 485,000,000", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await fillUntilDeductionStep(page);

    await page.getByRole("button", { name: /배우자 공제 §19/ }).first().click();
    const spouse = page.getByLabel(/배우자 실제 상속액/);
    await fillAndVerify(spouse, "0", "0");

    const resp = await calculate(page);
    const body = JSON.parse(resp.request().postData() ?? "{}");
    // 요청에 0이 «명시값»으로 실린다 — undefined(=법정상속분 안분)와 구분
    expect(body.deductionInput.spouseActualAmount).toBe(0);
    expect(body.deductionInput.netFinancialAssets).toBe(150_000_000);

    await expect(summaryValue(page, "상속재산 평가액")).toHaveText("1,690,000,000");
    await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 355,000,000");
    await expect(summaryValue(page, "상속세 과세가액")).toHaveText("1,515,000,000");
    // 일괄 5억 + 배우자 5억 + 금융재산 3천만
    await expect(summaryValue(page, "상속공제 합계")).toHaveText("- 1,030,000,000");
    await expect(summaryValue(page, "과세표준")).toHaveText("485,000,000");
  });

  test("HM-2: 배우자 실제 상속액 빈칸 → 상속재산의 법정상속분(8.04억) 자동 안분 — 0과 다르다(대조)", async ({ page }) => {
    test.setTimeout(180_000);
    await fillUntilDeductionStep(page);

    const resp = await calculate(page);
    const body = JSON.parse(resp.request().postData() ?? "{}");
    expect(body.deductionInput.spouseActualAmount).toBeUndefined();

    // (상속재산 16.9억 − 채무 3.5억) × 3/5 = 804,000,000 — 추정상속재산 1.8억은 실제 상속액이 아니다(집행기준 19-17-1)
    // 한도는 15.2억 × 3/5 = 9.12억 → 일괄 5억 + 배우자 8.04억 + 금융 3천만 = 13.34억
    await expect(summaryValue(page, "상속공제 합계")).toHaveText("- 1,334,000,000");
    await expect(summaryValue(page, "과세표준")).toHaveText("181,000,000");
  });
});
