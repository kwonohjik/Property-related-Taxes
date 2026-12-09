/**
 * E2E: 영리법인 면제(§3의2②) 요약 반영 + §69 신고세액공제 산식 정합 (2026-06-01)
 *
 * 계획서: docs/00-pm/inheritance-filing-credit-corporate-exemption.plan.md
 * 정책: [[feedback_browser_verify_with_playwright]] — spec 통과로 브라우저 확인 충족
 *
 * 버그(이미지6 vs 이미지7): 요약 화면이 영리법인 면제(§3의2②)를 §69 신고세액공제 기준·결정세액에서
 *   누락 → 신고세액공제·결정세액이 배부표보다 과다. 면제 카드는 "−150,000,000"으로 표시되나
 *   결정세액엔 미반영(시각적 모순).
 * 수정: ① 요약 산식 행에 영리법인 차감 행 추가 (2026-11-30: 사전증여분은 「영리법인 사전증여 증여세액공제 (§28)」)
 *       ② §69 산출근거 펼침 등식에 "− 영리법인 면제" 항 추가(등식 균형)
 *       ③ "상속인별 합산" fine-print 추가
 *
 * 시나리오 CE-1: 자녀1 + 영리법인 + 토지 3억 + 영리법인 사전증여 7억(증여세 1.5억)
 *   → 결과 화면에 영리법인 면제 요약 행 + §69 펼침 면제 항 노출.
 */

import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset,
  nextSteps,
  calcAndWaitResult,
  addHeir,
  closePriorGiftModal,
} from "./_helpers/tax-flow";

/** Step0: 상속개시일 2024-06-10 + 자녀1 + 영리법인 → Step1 */
async function gotoStep0(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });

  await addHeir(page, "heir", "child");
  await addHeir(page, "corporate");

  await page.getByRole("button", { name: /^다음/ }).click();
}

/** Step1: 토지 30억 → Step3(사전증여)
 *  (산출세액 ≫ 영리법인 면제여야 §69 신고세액공제 기준 > 0 → 신고세액공제 행 렌더) */
async function addLandAndGotoStep3(page: Page) {
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 2); // Step2 → Step3
}

/** Step3: 영리법인 사전증여 7억 추가 */
async function addCorporatePriorGift(page: Page) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const giftCard = page.getByTestId("prior-gift-edit-dialog");
  await expect(giftCard).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(
    page,
    { year: "2021", month: "8", day: "10" },
    { scope: giftCard },
  );
  const amountInput = giftCard.getByPlaceholder("금액 입력").first();
  await amountInput.fill("700000000");
  await amountInput.press("Tab");
  // 수증자 → 영리법인 (옵션: [선택안함, 자녀, 법인] → index 2)
  const doneeSelect = giftCard.getByTestId("gift-donee-select");
  await expect(doneeSelect).toBeVisible({ timeout: 5_000 });
  await doneeSelect.selectOption({ index: 2 });
  await expect(giftCard.getByText("⑩a 상속인외 증여세 산출세액")).toBeVisible();
}

/** Step4 → 계산하기 → 결과 대기 */
async function gotoResult(page: Page) {
  await closePriorGiftModal(page); // 편집 모달 닫기 (backdrop 제거)
  await page.getByRole("button", { name: /^다음/ }).click(); // Step4
  await calcAndWaitResult(page);
}

test.describe("영리법인 면제 요약 반영 + §69 산식 정합", () => {
  test("CE-1: 요약 영리법인 면제 행 + §69 펼침 면제 항 노출", async ({ page }) => {
    test.setTimeout(90_000);

    await gotoStep0(page);
    await addLandAndGotoStep3(page);
    await addCorporatePriorGift(page);
    await gotoResult(page);

    // ① 과세요약 산식 행 — 사전증여 영리법인은 §28 증여세액공제(상속증여세과-544, §3의2② 면제 아님)
    //   (카드 메인 제목과 같은 문구라 요약 행은 SummaryRow 범위로 첫 번째)
    await expect(
      page.getByText("영리법인 사전증여 증여세액공제 (§28)", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("영리법인 면제 (§3의2②)", { exact: true })).toHaveCount(0);

    // ② §69 신고세액공제 산출근거 펼침 → "영리법인 면제" 차감 항 + 총액 반올림·상속인별 배분 fine-print
    const filingExpandBtn = page.getByRole("button", {
      name: /신고세액공제 \(3%\) 산출근거 펼치기/,
    });
    await expect(filingExpandBtn).toBeVisible();
    await filingExpandBtn.click();
    // 펼침 영역(fine-print 포함 div) 스코프 → 면제 항 포함 확인 (텍스트 노드 분할·−문자 무관)
    const filingFormula = page
      .locator("div.space-y-1")
      .filter({ hasText: "상속인별 금액은 합계가 같도록 나머지가 큰 상속인부터 1원씩 배분" })
      .last();
    await expect(filingFormula).toBeVisible();
    await expect(filingFormula).toContainText("영리법인 공제·면제");
  });

  test("CE-2: 사전증여 영리법인 — §28 공제 단일 섹션 · 부표5(유증 전용) 미렌더", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await gotoStep0(page);
    await addLandAndGotoStep3(page);
    await addCorporatePriorGift(page);
    await gotoResult(page);

    // 카드 제목 = §28 (사전증여 영리법인은 §3의2② 면제 대상 아님 — 특별연고자·수유자만)
    await expect(page.getByText("영리법인 상속세 면제 (§3의2②)", { exact: true })).toHaveCount(0);

    // 구 분리 인라인 카드 제목 제거 확인
    await expect(page.getByText(/영리법인 사전증여 면제/)).toHaveCount(0);

    // 면제 산출 요약(차감) — 헤더 ExpandToggleButton 클릭 후 펼침 확인
    // (summaryOpen 기본값 false → 토글 후 visible)
    // 영리법인 면제 섹션 전체 컨테이너를 testid 없이 filter로 범위 한정
    const corpSection = page
      .locator("div.rounded-lg")
      .filter({ hasText: "상속증여세과-544" })
      .first();
    // 첫 번째 ▼ 펼치기 버튼 = summaryOpen 토글
    await corpSection.getByRole("button", { name: /펼치기/ }).first().click();
    await expect(page.getByText(/상속세 산출세액에서 차감/)).toBeVisible();

    // 부표 5(④ = 분여·유증 재산가액)는 유증 영리법인 전용 — 사전증여만 있으면 렌더하지 않는다
    await expect(page.getByText("🏢 부표 5 — 영리법인 상속세 면제 및 납부 명세서")).toHaveCount(0);
    await expect(page.getByTestId("corp-exemption-shareholder-payment-total")).toHaveCount(0);
  });
});
