/**
 * E2E: 감정평가수수료 공제 (상속 §25①2호·§20의3 / 증여 §55①·§46의2) — UI 검증 (2026-06-05)
 *
 * 설계: docs/02-design/features/appraisal-fee-deduction.{engine,ui}.design.md
 * 정책: [[feedback_browser_verify_with_playwright]] — spec 통과로 브라우저 확인 충족
 *
 * 검증:
 *   AF-E2E-1  상속 Step4에 감정평가수수료 공제 섹션(violet) + 3종 입력란 노출
 *   AF-E2E-2  유형재산(3호) 700만 입력 → 계산 → 결과 과세표준에 "감정평가수수료 공제" 차감 행
 *   AF-E2E-3  증여 Step3에 감정평가수수료 공제 섹션(§55①·§46의2) 노출
 */

import { test, expect, type Page } from "@playwright/test";
import { expectDarkContrast } from "./_helpers/dark-contrast";
import {
  fillDateAndVerify,
  addLandAsset,
  addHeir,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

/** 상속 Step0(2024-06-10 + 자녀1) → Step1(토지 30억) → 다음×3 → Step4 */
async function gotoInheritanceStep4(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });

  await addHeir(page, "heir", "child"); // 2단계 picker(상속인 → 자녀) + 주민번호 자동 입력 + 모달 닫기
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 3); // → Step2 → Step3 → Step4
}

test.describe("감정평가수수료 공제 — UI", () => {
  test("AF-E2E-1: 상속 Step4 감정평가수수료 섹션 + 3종 입력란 노출", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoInheritanceStep4(page);

    // 체크리스트 칩 "감정평가수수료 §25" 클릭 → 입력 섹션 노출
    await page.getByText("감정평가수수료 §25").click();

    await expect(
      page.getByText("감정평가수수료 공제 (§25①2호·시행령 §20의3)"),
    ).toBeVisible();
    await expect(page.getByText("1호 · 부동산 등 감정평가")).toBeVisible();
    await expect(page.getByText("2호 · 비상장주식 신용평가")).toBeVisible();
    await expect(page.getByText("3호 · 서화·골동품 등 유형재산")).toBeVisible();
    // CurrencyInput label은 <label> 텍스트 (htmlFor 미연결) → getByText로 확인
    await expect(page.getByText("유형재산 감정수수료")).toBeVisible();
    // 다크 대비 — 감정평가수수료 섹션 안내문(드리프트 방지. 실제 바탕에서는 수정 전 400/80도 통과 — 게이트 ⑦의 최악 바탕 가정에서만 4.45)
    await expectDarkContrast(
      page,
      page.getByText("감정평가수수료 공제 (§25①2호·시행령 §20의3)").locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]"),
    );
    // 다크 대비 — 완료 단계 원 「✓」(흰 글자 + emerald-500/600 이었다)
    await expectDarkContrast(page, page.locator('[data-testid^="step-circle-"]'));
  });

  test("AF-E2E-2: 유형재산(3호) 700만 입력 → 결과 과세표준 '감정평가수수료 공제' 차감", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoInheritanceStep4(page);

    // 체크리스트 칩 "감정평가수수료 §25" 클릭 → 입력 섹션 노출
    await page.getByText("감정평가수수료 §25").click();

    // 3호 유형재산 700만 (한도 500만 cap) — eligibility 무관.
    // 감정평가수수료 섹션 스코프 내 3번째 입력란(부동산·비상장·유형재산 순)
    const feeSection = page
      .locator("div")
      .filter({ hasText: "감정평가수수료 공제 (§25①2호·시행령 §20의3)" })
      .last();
    await feeSection.getByRole("textbox").nth(2).fill("7000000");
    await calcAndWaitResult(page);
    // 과세표준 CalculationStep 차감 행 (입력 섹션은 결과 화면에서 미표시 → exact 매칭)
    await expect(
      page.getByText("감정평가수수료 공제", { exact: true }),
    ).toBeVisible();
    // 다크 대비 — 인쇄 패널 「✓」·「선택 항목 인쇄」(흰 글자 + sky-600 4.02였다)
    await expectDarkContrast(page, page.getByTestId("print-selection-panel"));
  });

  test("AF-E2E-4: 비상장 2법인 × 2기관 — 한도는 칸마다 1천만원 → 3,700만", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoInheritanceStep4(page);
    await page.getByText("감정평가수수료 §25").click();

    const add = page.getByRole("button", { name: "법인·평가기관 추가" });
    for (let i = 0; i < 3; i++) await add.click();
    const section = page
      .locator("div")
      .filter({ hasText: "감정평가수수료 공제 (§25①2호·시행령 §20의3)" })
      .last();
    // 입력란 순서: 부동산 · 비상장 4칸 · 유형재산
    for (const [i, v] of ["9000000", "8000000", "13000000", "15000000"].entries()) {
      await section.getByRole("textbox").nth(i + 1).fill(v);
    }
    const res = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await calcAndWaitResult(page);
    expect(await (await res).text()).toContain('"appraisalFeeDeduction":37000000');
  });

  test("AF-E2E-3: 증여 Step3 감정평가수수료 섹션(§55①·§46의2) 노출", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/gift-tax");
    // Step0 증여일 + 증여자(기본 父) → 다음
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

    // Step1 증여재산 — 현금 1건
    await page.getByRole("button", { name: /증여재산 추가|재산 추가/ }).first().click();
    await page.getByRole("button", { name: /현금/ }).first().click();
    // 현금 추가 직후 편집 모달 자동 오픈(E-1) — backdrop이 '다음'을 가리므로 닫는다.
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
    await nextSteps(page, 2); // → Step2 → Step3

    // 체크리스트 칩 "감정평가수수료 (§55①)" 클릭 → 입력 섹션 노출 (상속 AF-E2E-1과 동일 패턴)
    await page.getByText("감정평가수수료 (§55①)").click();

    await expect(
      page.getByText("감정평가수수료 공제 (§55①·시행령 §46의2)"),
    ).toBeVisible();
    await expect(page.getByText("유형재산 감정수수료")).toBeVisible();
  });
});
