/**
 * E2E: 상속세 잔여 갭 5a·4 (2026-06-19)
 *
 * 정책: [[feedback_browser_verify_with_playwright]] · [[feedback_e2e_worktree_port_isolation]] (E2E_PORT=3102)
 *
 * 갭5a: 공익법인 출연 → 특수관계법인 주식 한도(§16②) 토글 → 주식수 입력 → 초과분 실시간 미리보기
 * 갭4 : 부동산 자산 편집 모달 → 상속인 거주주택(§74②6호) 토글 노출·체크
 *
 * 엔진 numeric은 unit anchor(public-interest-stock-limit.test·payment-in-kind.test)로 검증됨.
 * 본 spec은 UI 위젯 배선(폼→엔진 헬퍼 미리보기·flag 토글)을 브라우저에서 검증.
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, addLandAsset, fillDateAndVerify } from "./_helpers/tax-flow";

/** Step0(상속인·상속개시일) → Step1(재산) → Step2(비과세·불산입) */
async function gotoExemptionStep(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await page.getByLabel("연도").first().fill("2026");
  await page.getByLabel("월").first().fill("5");
  await page.getByLabel("일").first().fill("15");
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click(); // Step0 → Step1
  await addLandAsset(page, { area: "100", unitPrice: "1000000" });
  await page.getByRole("button", { name: /^다음/ }).click(); // Step1 → Step2
  await expect(page.getByText(/비과세.*불산입 선택/)).toBeVisible();
}

async function openPublicInterestStockLimit(page: Page) {
  await page.getByRole("button", { name: /공익법인 출연/ }).first().click();
  await expect(page.getByText("공익법인 출연 재산")).toBeVisible();
  await page.getByRole("switch", { name: /특수관계법인 주식 한도/ }).click();
}

test.describe("갭5a — 공익법인 특수관계법인 주식 한도 자동계산 (§16②)", () => {
  test("GAP5A-1: 일반 10% — 발행10만·출연1.5만 → 초과 5,000주·50,000,000 미리보기", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await gotoExemptionStep(page);
    await openPublicInterestStockLimit(page);

    await page.getByTestId("pi-total-shares").locator("input").fill("100000");
    await page.getByTestId("pi-donated-shares").locator("input").fill("15000");
    await page.getByTestId("pi-value-per-share").locator("input").fill("10000");

    const preview = page.getByTestId("pi-excess-preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("5,000");
    await expect(preview).toContainText("50,000,000");
  });

  test("GAP5A-2: 가목 20% — 한도 2만주 ≥ 출연 1.5만 → 전액 불산입(초과 0)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await gotoExemptionStep(page);
    await openPublicInterestStockLimit(page);

    await page.getByRole("radio", { name: /자선·장학·사회복지/ }).click();
    await page.getByTestId("pi-total-shares").locator("input").fill("100000");
    await page.getByTestId("pi-donated-shares").locator("input").fill("15000");
    await page.getByTestId("pi-value-per-share").locator("input").fill("10000");

    await expect(page.getByTestId("pi-excess-preview")).toContainText("한도 이내");
  });
});

test.describe("갭4 — 물납 상속인 거주주택 분류 (§74②6호)", () => {
  test("GAP4-1: 부동산 편집 모달에 거주주택 토글 노출·체크", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/calc/inheritance-tax");
    await page.getByLabel("연도").first().fill("2026");
    await page.getByLabel("월").first().fill("5");
    await page.getByLabel("일").first().fill("15");
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // Step0 → Step1
    // 편집 모달 유지 — 모달 안 거주주택 토글 조작
    await addLandAsset(page, {
      area: "100",
      unitPrice: "1000000",
      keepModalOpen: true,
    });

    const toggle = page.getByRole("switch", { name: /상속인 거주 주택/ });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(toggle).toBeChecked();
  });
});

test.describe("갭3 — 영농 사후관리 prefill 강화 (deathDate·filingDeadline)", () => {
  test("GAP3-1: 쿼리 prefill → 시뮬레이터 신고기한 사전 입력", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(
      "/calc/inheritance-postmgmt?originalDeduction=1000000000&deathDate=2025-01-01&filingDeadline=2025-07-31",
    );
    await expect(
      page.getByRole("heading", { name: "영농상속공제 사후관리 시뮬레이터" }),
    ).toBeVisible();
    // prefill 안내 배너 + 신고기한 값 노출 (배너 고유 텍스트로 한정 — 입력란 라벨과 구분)
    await expect(page.getByText(/메인 마법사에서 진입/)).toBeVisible();
    await expect(page.getByText("2025-07-31")).toBeVisible();
    // ⚠️ 첫 DateInput은 「상속개시일」이다(신고기한은 두 번째) — 인덱스 대신 라벨로 스코프 한정.
    const deadlineBlock = page.locator("div").filter({ hasText: /^상속세 신고기한/ }).last();
    await expect(deadlineBlock.getByLabel("연도")).toHaveValue("2025");
    // deathDate 쿼리 → 상속개시일도 prefill돼야 한다
    // (종전에는 페이지가 inheritanceStartDate만 읽어 동작하지 않았다 — page.tsx:94 정정).
    const startBlock = page.locator("div").filter({ hasText: /^상속개시일/ }).last();
    await expect(startBlock.getByLabel("연도")).toHaveValue("2025");
  });
});

test.describe("영농 사후관리 — 당초 공제적용한도액 0원", () => {
  test("추징 0원 + 입력·결과 안내, 산입 행·신고기한 없음", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(
      "/calc/inheritance-postmgmt?originalDeduction=1000000000&estateValue=500000000&rawDeduction=1500000000&deductionLimit=0&deathDate=2024-01-10&filingDeadline=2024-07-31",
    );
    await expect(page.getByTestId("postmgmt-zero-limit-notice")).toHaveCount(1); // 입력 화면
    await expect(page.getByTestId("postmgmt-recapture-basis")).toHaveCount(0);
    const block = page.locator("label", { hasText: "위반 발생일" }).locator("..");
    await fillDateAndVerify(page, { year: "2026", month: "3", day: "15" }, { scope: block });
    await page.getByRole("button", { name: "추징세액 계산" }).click();
    const result = page.locator("section", { has: page.getByRole("heading", { name: "사후관리 추징 결과" }) });
    await expect(result.getByText("추징세액·이자상당액 0원 (공제받은 금액 없음)")).toBeVisible();
    await expect(result.getByTestId("postmgmt-zero-limit-notice")).toContainText("(확인 필요)");
    await expect(result).not.toContainText("산입");
    await expect(result).not.toContainText("신고기한");
  });
});

test.describe("영농 사후관리 — 조세포탈 행위일 (§18의2⑧ 괄호 · §18의3⑥2호)", () => {
  test("행위일 칸 — 비우면 계산 불가, 대상 기간 안이면 추징·밖이면 대상 아님", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(
      "/calc/inheritance-postmgmt?originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000&deathDate=2024-01-10&filingDeadline=2024-07-31",
    );
    await page.getByText("조세포탈 형 확정", { exact: true }).click();
    const block = (label: string) => page.locator("label", { hasText: label }).locator("..");
    await fillDateAndVerify(page, { year: "2026", month: "3", day: "15" }, { scope: block("위반 발생일") });
    const button = page.getByRole("button", { name: "추징세액 계산" });
    await expect(button).toBeDisabled();
    await fillDateAndVerify(page, { year: "2024", month: "5", day: "1" }, { scope: block("조세포탈·회계부정 행위일") });
    await button.click();
    await expect(page.getByText("399,106,191", { exact: true }).first()).toBeVisible(); // 총액(산식 상세에도 같은 값)

    await fillDateAndVerify(page, { year: "2022", month: "12", day: "31" }, { scope: block("조세포탈·회계부정 행위일") });
    await button.click();
    await expect(page.getByText("✓ 추징 대상 아님 (2023.1.1. 전 행위)")).toBeVisible();
  });
});

test.describe("영농 사후관리 — 영농상속재산 일부 처분", () => {
  test("처분·전체 가액의 비율만 산입하고, 2030년 위반은 가액을 묻지 않는다", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(
      "/calc/inheritance-postmgmt?originalDeduction=1500000000&estateValue=2500000000&rawDeduction=1500000000&deductionLimit=2500000000&deathDate=2024-03-10&filingDeadline=2024-09-30",
    );
    const block = page.locator("label", { hasText: "위반 발생일" }).locator("..");
    await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" }, { scope: block });
    const button = page.getByRole("button", { name: "추징세액 계산" });
    await expect(button).toBeDisabled();
    await page.getByLabel("처분한 영농상속재산 가액").fill("599616000");
    await expect(page.getByTestId("postmgmt-disposal-error")).toContainText("전체 가액을 입력하세요");
    await page.getByLabel("영농상속받은 재산 전체 가액").fill("3837230000");
    await button.click();
    const result = page.locator("section", { has: page.getByRole("heading", { name: "사후관리 추징 결과" }) });
    await expect(result).toContainText("98,607,084"); // 93,757,632 + 이자 4,849,452
    await result.getByRole("button", { name: /산식 상세/ }).click();
    await expect(result).toContainText("234,394,081");

    await fillDateAndVerify(page, { year: "2030", month: "6", day: "1" }, { scope: block });
    await expect(page.getByTestId("postmgmt-disposal-values")).toHaveCount(0);
    await button.click();
    await expect(page.getByText("✓ 추징 대상 아님 (5년 사후관리기간 경과)")).toBeVisible();
  });
});
