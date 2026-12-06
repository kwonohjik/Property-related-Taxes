/**
 * E2E: §60² 가상화폐(가상자산) 평가 — UI 통합 검증
 *
 * 법령: 상증법 §65² → 상증령 §60²
 *   1호(고시사업장): 평가기준일 전·후 각 1개월 일평균가액의 평균액
 *   2호(그 밖): 거래일 일평균가액·종료시각 시세
 *   적용시기: 2022.1.1. 이후 상속개시·증여분 (부칙 1단서)
 *
 * 검증 케이스:
 *   TC-1: direct 모드 — 단가 50,000 × 수량 1.5 → 평가액 75,000 미리보기
 *   TC-2: timeseries 모드 — 1호 토글 ON + 거래일 [10,000·20,000] → 평균단가 15,000 표시
 *   TC-3: 부칙 게이트 — 평가기준일 2021년 → amber 안내(적용 대상 아님) 표시
 *   TC-4: 평가 기간 — 평가기준일 2022.2.5. → 2022.1.5. ~ 2022.3.4. (59일) 안내 + 입력 일수 불일치 경고 (교재 문1·문2)
 *   TC-5: 미리보기 = 엔진 산식 — 100원 × 0.57개 → 57원 (부동소수 곱이면 56)
 *   TC-6: 2022.1.1. 전 평가기준일 · 시계열 · 고시사업장 → 서버 평가방법 「시가」(상증법 §60①) + 결과 화면 안내
 *   TC-7: 카드 「예상 평가 우선순위 → 적용 방법」 = 엔진 평가방법 (2026 → 가상자산 법정평가 · 종전 「보충적 평가」)
 *
 * 정책: [[feedback_browser_verify_with_playwright]] · [[feedback_e2e_gift_modal_chip_switch_selectors]]
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeHeirEditModal, nextSteps } from "./_helpers/tax-flow";

async function gotoInheritanceStep1(page: Page, year: string, month = "5", day = "15") {
  await page.goto("/calc/inheritance-tax");
  await page.getByLabel("연도").first().fill(year);
  await page.getByLabel("월").first().fill(month);
  await page.getByLabel("일").first().fill(day);
  await addHeir(page, "heir", "child");
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
}

/** 상속재산 추가 → 가상화폐(가상자산) 선택 → 편집 모달 열기 */
async function addCryptoCardAndOpen(page: Page) {
  await page.getByRole("button", { name: /재산 추가|상속재산 추가/ }).first().click();
  await page.getByText("가상화폐 (가상자산)").first().click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();
}

test.describe("§60² 가상자산 평가 UI — EstateBodyCryptoAsset", () => {
  test.setTimeout(60_000);

  test("TC-1: direct 모드 — 단가 × 수량 → 평가액 미리보기", async ({ page }) => {
    await gotoInheritanceStep1(page, "2026");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");

    // 섹션 타이틀
    await expect(dialog.getByText("가상화폐(가상자산) 평가")).toBeVisible();

    // 평가 방법 RadioCardGroup — direct 기본 선택
    const directRadio = dialog.getByRole("radio", { name: /평가단가 직접입력/ });
    await expect(directRadio).toBeChecked();

    // 단가·수량 입력
    await dialog.getByTestId(/crypto-unit-price-/).fill("50000");
    await dialog.getByTestId(/crypto-quantity-/).fill("1.5");

    // 평가액 = 50,000 × 1.5 = 75,000 미리보기 (미리보기 고유 패턴 "= N 원")
    await expect(dialog.getByText(/= 75,000 원/)).toBeVisible();
  });

  test("TC-2: timeseries 모드 — 1호 토글 + 거래일 시계열 → 평균단가 표시", async ({ page }) => {
    await gotoInheritanceStep1(page, "2026");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");

    // 일평균가액 시계열 모드 선택
    await dialog.getByRole("radio", { name: /일평균가액 시계열/ }).click();

    // 1호(고시사업장) 토글 — 기본 ON 확인 (ToggleCard = role switch)
    const listedSwitch = dialog.getByRole("switch", { name: /국세청 고시사업장/ });
    await expect(listedSwitch).toBeChecked();

    // 거래일 2건 추가 — [10,000 · 20,000]
    const addBtn = dialog.getByTestId(/crypto-daily-add-/);
    await addBtn.click();
    await dialog.getByTestId(/crypto-daily-price-.*-0$/).fill("10000");
    await addBtn.click();
    await dialog.getByTestId(/crypto-daily-price-.*-1$/).fill("20000");

    // 수량 입력
    await dialog.getByTestId(/crypto-quantity-/).fill("1");

    // 일평균가액의 평균액 = (10,000 + 20,000) / 2 = 15,000 표시 (미리보기 고유 "평균액: N 원")
    await expect(dialog.getByText(/일평균가액의 평균액: 15,000 원/)).toBeVisible();
  });

  test("TC-3: 부칙 게이트 — 2022.1.1. 이전 평가기준일 → 적용 대상 아님 안내", async ({ page }) => {
    await gotoInheritanceStep1(page, "2021");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");

    // 부칙 안내 (amber) — §60² 평균평가 신설규정 적용 대상 아님
    await expect(
      dialog.getByText(/2022\.1\.1\. 이전.*적용 대상이 아닙니다/),
    ).toBeVisible();
  });

  test("TC-4: 평가 기간 — 2022.2.5. → 2022.1.5. ~ 2022.3.4. (59일) · 일수 불일치 경고", async ({ page }) => {
    await gotoInheritanceStep1(page, "2022", "2", "5");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");
    await dialog.getByRole("radio", { name: /일평균가액 시계열/ }).click();

    // 교재 문1·문2: 기산일 2022.1.5. · 종료일 2022.3.4. · 59일
    await expect(dialog.getByText(/평가 기간 2022\.1\.5\. ~ 2022\.3\.4\. \(59일\)/)).toBeVisible();

    // 2일만 입력 → 59일과 다르다는 경고
    const addBtn = dialog.getByTestId(/crypto-daily-add-/);
    await addBtn.click();
    await dialog.getByTestId(/crypto-daily-price-.*-0$/).fill("12250");
    await addBtn.click();
    await dialog.getByTestId(/crypto-daily-price-.*-1$/).fill("21750");
    await expect(dialog.getByText("입력한 거래일 2일이 평가 기간 59일과 다릅니다. 빠진 날짜가 없는지 확인하세요.")).toBeVisible();
  });

  test("TC-5: 미리보기 = 엔진 산식 — 100원 × 0.57개 → 57원", async ({ page }) => {
    await gotoInheritanceStep1(page, "2026");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");
    await dialog.getByTestId(/crypto-unit-price-/).fill("100");
    await dialog.getByTestId(/crypto-quantity-/).fill("0.57");

    await expect(dialog.getByText(/= 57 원/)).toBeVisible();
  });

  test("TC-6: 2021.5.15. 상속 · 시계열 · 고시사업장 → 결과 평가방법 시가(§60①) + 적용 전 안내", async ({ page }) => {
    await gotoInheritanceStep1(page, "2021");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");
    await dialog.getByRole("radio", { name: /일평균가액 시계열/ }).click();
    await dialog.getByTestId(/crypto-daily-add-/).click();
    await dialog.getByTestId(/crypto-daily-price-.*-0$/).fill("50000000");
    await dialog.getByTestId(/crypto-quantity-/).fill("2");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toHaveCount(0);

    await nextSteps(page, 3);
    const respPromise = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await calcAndWaitResult(page);
    const json = (await (await respPromise).json()) as {
      result: { valuationResults: { method: string; valuatedAmount: number; breakdown: { lawRef?: string }[] }[] };
    };
    const vr = json.result.valuationResults[0];
    expect(vr.valuatedAmount).toBe(100_000_000);
    expect(vr.method).toBe("market_value");
    expect(vr.breakdown[0].lawRef).toBe("상증법 §60①");
    // 「재산 평가 내역」은 접혀 있다 — 펼친 뒤 평가방법·안내 확인
    await page.getByRole("button", { name: /재산 평가 내역/ }).click();
    await expect(page.getByText("평가방법: 시가").first()).toBeVisible();
    await expect(
      page.getByText("평가기준일이 2022.1.1. 전 — 가상자산 평가 규정(상증법 §65②·상증령 §60②) 적용 전이라 평가기준일 현재의 시가(상증법 §60①)로 봅니다.").first(),
    ).toBeVisible();
  });

  test("TC-7: 카드 고급 패널 「적용 방법」 = 가상자산 법정평가 (보충적 평가 아님)", async ({ page }) => {
    await gotoInheritanceStep1(page, "2026");
    await addCryptoCardAndOpen(page);

    const dialog = page.getByTestId("estate-edit-dialog");
    await dialog.getByRole("radio", { name: /일평균가액 시계열/ }).click();
    await dialog.getByTestId(/crypto-daily-add-/).click();
    await dialog.getByTestId(/crypto-daily-price-.*-0$/).fill("50000000");
    await dialog.getByTestId(/crypto-quantity-/).fill("2");

    await dialog.getByTestId(/estate-advanced-panel-toggle-/).click();
    const panel = dialog.getByTestId(/^estate-advanced-panel-(?!toggle)/);
    await expect(panel.getByText("적용 방법")).toBeVisible();
    await expect(panel.getByText("가상자산 법정평가")).toBeVisible();
    await expect(panel.getByText("보충적 평가")).toHaveCount(0);
  });
});
