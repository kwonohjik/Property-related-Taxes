/**
 * E2E: 무체재산권 평가 — 특허권 (상증법 §64·상증령 §59⑤·상증규 §19②③④)
 *
 * 계획서: docs/00-pm/inheritance-gift-intangible-ip-valuation.plan.md
 * 설계: docs/02-design/features/inheritance-gift-intangible-ip-valuation.{engine,ui}.design.md
 *
 * 검증: 무체재산권 자산 카드 추가 → 권리종류·수입모드 RadioCardGroup + 잔존연수 자동 산정(§19③ 20년 한도).
 * 정책: [[feedback_browser_verify_with_playwright]]
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeHeirEditModal, nextSteps } from "./_helpers/tax-flow";

async function gotoStep1WithChild(page: Page) {
  await page.goto("/calc/inheritance-tax");
  // hydration 전 fill은 조용히 유실된다(e2e/CLAUDE.md §6) — React가 붙인 키를 기다린다
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="연도"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByLabel("연도").first().fill("2026");
  await page.getByLabel("월").first().fill("5");
  await page.getByLabel("일").first().fill("15");
  await addHeir(page, "heir", "child");
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
}

test.describe("무체재산권 자산 카드 — 특허권 평가", () => {
  test("특허권 fixed 입력 → 권리·수입모드 위젯 + 잔존연수 자동 산정(20년 한도)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await gotoStep1WithChild(page);

    // 무체재산권 카드 추가 → 편집 모달
    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();

    // 섹션 헤더
    await expect(page.getByText("무체재산권 평가").first()).toBeVisible();

    // ① 권리종류 = 특허권 (RadioCardGroup)
    await page.getByText("특허권", { exact: true }).click();
    // ② 수입모드 = 미래 확정수입
    await page.getByText("미래 확정수입", { exact: true }).click();

    // ③ 연수입 입력
    await page.getByTestId(/^intangible-ip-annual-income-/).fill("15000000");

    // 출원일 2015-07-01 (래퍼 div scope)
    const originWrap = page.getByTestId(/^intangible-ip-origin-date-/);
    await originWrap.getByLabel("연도").fill("2015");
    await originWrap.getByLabel("월").fill("7");
    await originWrap.getByLabel("일").fill("1");

    // 잔존연수 자동: 출원2015.7.1 + 20년 = 만료2035.7.1, 평가2026.5.15 → 9년
    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveValue("9");
    await expect(page.getByText(/자동 산정\s*9년/)).toBeVisible();
  });

  test("감정가액 모드 → 존속기간 필드 숨김", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithChild(page);

    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();

    await page.getByText("저작권", { exact: true }).click();
    await page.getByText("감정가액", { exact: true }).click();

    // 감정가액 필드 노출, 잔존연수·기산일 숨김
    await expect(page.getByTestId(/^intangible-ip-appraised-/)).toBeVisible();
    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveCount(0);
  });

  test("실용신안 avg3y → 직전3년 합계·연수 입력 + 잔존연수 자동", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithChild(page);

    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();

    await page.getByText("실용신안권", { exact: true }).click();
    await page.getByText("직전 3년 평균", { exact: true }).click();

    // avg3y 전용 필드 노출
    await page.getByTestId(/^intangible-ip-prior3y-total-/).fill("45000000");
    await page.getByTestId(/^intangible-ip-prior3y-years-/).fill("3");

    // 출원 2018.1.1 + 10년 = 만료 2028.1.1, 평가 2026.5.15 → 잔존 1년(floor)
    const originWrap = page.getByTestId(/^intangible-ip-origin-date-/);
    await originWrap.getByLabel("연도").fill("2018");
    await originWrap.getByLabel("월").fill("1");
    await originWrap.getByLabel("일").fill("1");

    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveValue("1");
  });

  test("저작권 fixed → 사망일 입력 + 잔존연수 20년 cap", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithChild(page);

    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();

    await page.getByText("저작권", { exact: true }).click();
    await page.getByText("미래 확정수입", { exact: true }).click();
    await page.getByTestId(/^intangible-ip-annual-income-/).fill("5000000");

    // 저작권은 출원일 대신 사망일 필드 노출
    const deathWrap = page.getByTestId(/^intangible-ip-author-death-date-/);
    await expect(deathWrap).toBeVisible();
    await deathWrap.getByLabel("연도").fill("2000");
    await deathWrap.getByLabel("월").fill("1");
    await deathWrap.getByLabel("일").fill("1");

    // 사망 2000 + 70년 = 만료 2070, 평가 2026 → 잔존 44 → 20년 cap (§19③)
    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveValue("20");
    await expect(page.getByText(/자동 산정\s*20년/)).toBeVisible();
  });

  test("특허권 연도별 확정 수입 → 행 수=잔존연수 · 일괄 채우기 · 초과 입력 지우기", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoStep1WithChild(page);

    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();

    await page.getByText("특허권", { exact: true }).click();
    await page.getByText("미래 확정수입 (연도별)", { exact: true }).click();

    // 기산일 전에는 행 수를 알 수 없어 안내만 — 단일 수입 칸은 없다
    await expect(page.getByText(/입력하면 연도별 수입금액 입력 칸이 나타납니다/)).toBeVisible();
    await expect(page.getByTestId(/^intangible-ip-annual-income-/)).toHaveCount(0);

    // 출원 2015-07-01 → 만료 2035-07-01, 평가 2026-05-15 → 잔존 9년 → 9행
    const originWrap = page.getByTestId(/^intangible-ip-origin-date-/);
    await originWrap.getByLabel("연도").fill("2015");
    await originWrap.getByLabel("월").fill("7");
    await originWrap.getByLabel("일").fill("1");
    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveValue("9");
    const rows = page.locator('[data-testid^="intangible-ip-yearly-income-"]');
    await expect(rows).toHaveCount(9);

    // 9년차만 먼저 입력 → 앞 칸은 빈 칸 그대로(0으로 채우지 않는다)
    await rows.nth(8).fill("7000000");
    await rows.nth(8).blur(); // CurrencyInput은 포커스 중 숫자만, 해제하면 콤마 표시
    await expect(rows.nth(8)).toHaveValue("7,000,000");
    await expect(rows.nth(0)).toHaveValue("");

    // 일괄 채우기 1회 → 9개 전부 채움
    await page.getByTestId(/^intangible-ip-yearly-fill-value-/).fill("2500000");
    await page.getByTestId(/^intangible-ip-yearly-fill-apply-/).click();
    for (let i = 0; i < 9; i++) await expect(rows.nth(i)).toHaveValue("2,500,000");

    // 잔존연수를 5로 줄이면 표는 5행 + 초과 4개 안내 — 저장 배열은 자동으로 자르지 않는다
    await page.getByTestId(/^intangible-ip-remaining-years-/).fill("5");
    await expect(rows).toHaveCount(5);
    const clear = page.getByTestId(/^intangible-ip-yearly-excess-clear-/);
    await expect(clear).toBeVisible();
    await expect(clear).toContainText("4개");

    // 지우기 클릭 → 안내 사라짐, 5행 값은 보존
    await clear.click();
    await expect(clear).toHaveCount(0);
    await expect(rows.nth(0)).toHaveValue("2,500,000");
  });

  test("연도별 확정 수입 → 계산 요청 body 도달 + 평가액 48,159,278원 + 결과 연도별 현재가치 표", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStep1WithChild(page);

    await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
    await page.getByText("무체재산권", { exact: true }).click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    // 상표권 설정등록일 2019-07-01 + 10년 = 만료 2029-07-01, 평가 2026-05-15 → 잔존 3년(floor)
    await page.getByText("상표권", { exact: true }).click();
    await page.getByText("미래 확정수입 (연도별)", { exact: true }).click();
    const originWrap = page.getByTestId(/^intangible-ip-origin-date-/);
    await originWrap.getByLabel("연도").fill("2019");
    await originWrap.getByLabel("월").fill("7");
    await originWrap.getByLabel("일").fill("1");
    await expect(page.getByTestId(/^intangible-ip-remaining-years-/)).toHaveValue("3");

    // 손계산 anchor: [10M,20M,30M] → 9,090,909 + 16,528,925 + 22,539,444 = 48,159,278
    const rows = page.locator('[data-testid^="intangible-ip-yearly-income-"]');
    await expect(rows).toHaveCount(3);
    await rows.nth(0).fill("10000000");
    await rows.nth(1).fill("20000000");
    await rows.nth(2).fill("30000000");
    await rows.nth(2).blur();
    await expect(rows.nth(2)).toHaveValue("30,000,000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toHaveCount(0);

    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
      { timeout: 30_000 },
    );
    const respPromise = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await calcAndWaitResult(page);

    // ⑬ 요청 body — 신규 필드가 Zod strip 없이 서버에 도달
    const body = (await reqPromise).postDataJSON() as {
      estateItems: { intangibleIncomeMode?: string; intangibleYearlyIncomes?: (number | null)[]; intangibleRemainingYears?: number }[];
    };
    const sent = body.estateItems.find((it) => it.intangibleIncomeMode === "fixed_yearly");
    expect(sent?.intangibleYearlyIncomes).toEqual([10_000_000, 20_000_000, 30_000_000]);
    expect(sent?.intangibleRemainingYears).toBe(3);

    // 엔진 응답 — 평가액·echo
    const json = (await (await respPromise).json()) as {
      result: {
        valuationResults: {
          valuatedAmount: number;
          intangibleSchedule?: { rows: { n: number; income: number; presentValue: number }[]; presentValueTotal: number };
        }[];
      };
    };
    const vr = json.result.valuationResults[0];
    expect(vr.valuatedAmount).toBe(48_159_278);
    expect(vr.intangibleSchedule?.rows.map((r) => r.presentValue)).toEqual([9_090_909, 16_528_925, 22_539_444]);

    // 결과 화면 — 「재산 평가 내역」을 펼치면 연도별 현재가치 표
    await page.getByRole("button", { name: /재산 평가 내역/ }).click();
    const table = page.getByTestId("intangible-schedule-table");
    await expect(table).toBeVisible();
    await expect(table.getByTestId("intangible-schedule-row-3")).toContainText("22,539,444");
    await expect(table).toContainText("48,159,278");
  });
});
