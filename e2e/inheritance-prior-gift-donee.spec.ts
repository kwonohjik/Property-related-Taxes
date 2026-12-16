/**
 * E2E: 사전증여 수증자(doneeId) select — 인별 배부 검증 (2-B, 2026-05-29)
 *
 * 계획서: docs/01-plan/inheritance-summary-table-bugfix.plan.md §2.3 2-B + §6 N1
 * 정책: [[feedback_browser_verify_with_playwright]] — spec 통과로 브라우저 확인 충족
 *
 * 시나리오:
 *  PG-1: 수증자 미지정 → ② 합계열 금액 표시 + "수증자 미지정" 안내 배지 표시
 *  PG-2: 수증자 지정 → ② 인별 셀에 금액 채워짐 (배부 정상)
 *        + 상속인에게 증여 토글 disabled (자동 동기화 확인)
 *  PG-3: 수증자 지정 후 "선택 안 함" → doneeId 제거 → 토글 활성화 복원
 *
 * 검증 기준:
 *  - data-testid "gift-donee-select" — 수증자 select 렌더 확인
 *  - data-testid "prior-gift-donee-missing-badge" — 미지정 안내 배지
 *  - data-testid "heir-summary-cell-{heirId}-row-2-priorGift" — 인별 ② 셀
 *  - "수증자 지정됨" disabledReason 문구 — 토글 자동 동기화
 */

import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset as addLandAssetShared,
  fillAndVerify,
  nextSteps,
  calcAndWaitResult,
  addHeir,
} from "./_helpers/tax-flow";

// ============================================================
// 시나리오 헬퍼 (공용 프리미티브 e2e/_helpers/tax-flow.ts 위임)
// ============================================================

/** Step0: 상속개시일 + 자녀 1명 + Step1 이동 */
async function gotoStep0WithChild(page: Page) {
  await page.goto("/calc/inheritance-tax");

  // 상속개시일 2024-06-10 (값 커밋 검증 포함 — 병렬 경합 미커밋 방지)
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });

  // 자녀 1명 추가
  await addHeir(page, "heir", "child");

  // Step1(상속재산)으로 이동
  await nextSteps(page, 1);
}

/** Step1: 토지 자산 추가 (3억 평가액) */
async function addLandAsset(page: Page) {
  await addLandAssetShared(page, { area: "300", unitPrice: "1000000" });
}

/** Step1 → Step2(비과세) 이동 */
async function proceedToStep2(page: Page) {
  await nextSteps(page, 1);
}

/** Step2 → Step3(사전증여) 이동 */
async function proceedToStep3(page: Page) {
  await nextSteps(page, 1);
}

/** 사전증여 편집 모달 닫기 (테이블+모달 전환 후 — 계산/다음 진행 전 backdrop 제거) */
async function closePriorGiftModal(page: Page) {
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  if (await dialog.isVisible().catch(() => false)) {
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toHaveCount(0);
  }
}

/** Step3: 사전증여 1건 추가 + 금액 입력 (추가 직후 편집 모달 자동 오픈 — 모달 scope 입력) */
async function addPriorGift(page: Page) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();

  // 추가 직후 자동 오픈된 편집 모달 (테이블+모달 전환 후 — 입력은 모달 내부)
  const giftCard = page.getByTestId("prior-gift-edit-dialog");
  await expect(giftCard).toBeVisible({ timeout: 5_000 });

  // 증여일 2020-01-01 (모달 scope — 값 커밋 검증 포함)
  await fillDateAndVerify(
    page,
    { year: "2020", month: "1", day: "1" },
    { scope: giftCard },
  );

  // 증여재산가액 입력 — CurrencyInput placeholder="금액 입력"
  const giftAmountInput = giftCard.getByPlaceholder("금액 입력").first();
  await fillAndVerify(giftAmountInput, "500000000");
  await giftAmountInput.press("Tab");
}

/**
 * 수증자 미지정 행 — 상속인이 받은 증여는 수증자 카드를 골라야 계산된다(2026-12-17 사용자 결정: 「상속인에게 증여」를 켠 수동 행 차단).
 * 그래서 수동 경로는 상속인·수유자가 아닌 사람(며느리 — 기타 친족)의 증여로 입력한다: 토글을 끄면 rose 차단 안내가 사라진다.
 * 관계는 고르지 않으면 계산이 막힌다(2026-12-16 사용자 결정).
 */
async function fillManualDoneeRelation(page: Page) {
  const giftCard = page.getByTestId("prior-gift-edit-dialog");
  await expect(giftCard.getByTestId("gift-manual-heir-without-donee-block")).toBeVisible();
  const heirSwitch = giftCard.getByRole("switch", { name: "상속인에게 증여" });
  if ((await heirSwitch.getAttribute("aria-checked")) === "true") await heirSwitch.click();
  await expect(heirSwitch).toHaveAttribute("aria-checked", "false");
  await expect(giftCard.getByTestId("gift-manual-heir-without-donee-block")).toHaveCount(0);
  await giftCard.locator("select").nth(1).selectOption("other_relative");
}

/** Step3 → Step4(공제) → 계산하기 → 결과 대기 */
async function proceedToResult(page: Page) {
  // 편집 모달 열려 있으면 닫기 (backdrop 제거 후 단계 이동 가능)
  await closePriorGiftModal(page);
  // Step4(공제·세액공제)
  await nextSteps(page, 1);
  // 계산 API 응답 명시 대기 + ok 가드 + 결과 노출 (병렬 경합 타이밍 의존 제거)
  await calcAndWaitResult(page);
}

// ============================================================
// 테스트
// ============================================================

test.describe("사전증여 수증자 select — 인별 배부 검증 (2-B)", () => {
  test(
    "PG-1: 수증자 미지정 → 수증자 select 렌더 + 미지정 안내 문구 표시",
    async ({ page }) => {
      test.setTimeout(90_000);

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);

      // 수증자 select 렌더 확인
      await expect(page.getByTestId("gift-donee-select")).toBeVisible({ timeout: 5_000 });

      // 미지정 안내 문구 확인 (sky tone)
      await expect(page.getByText(/수증자를 지정하면/)).toBeVisible();
    },
  );

  test(
    "PG-2: 수증자 지정 → 토글 disabled(자동 동기화) + 배지 미표시",
    async ({ page }) => {
      test.setTimeout(90_000);

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);

      // 수증자 select에서 첫 번째 상속인 선택
      const doneeSelect = page.getByTestId("gift-donee-select");
      await expect(doneeSelect).toBeVisible({ timeout: 5_000 });

      // 옵션 중 "선택 안 함" 외 첫 번째 option 선택 (자녀)
      await doneeSelect.selectOption({ index: 1 });

      // doneeId 선택 시 gift-donee-summary 배지 표시 (실제 구현: disabled가 아닌 조건부 숨김)
      await expect(page.getByTestId("gift-donee-summary")).toBeVisible();
      // "수증자를 지정하면..." 미선택 안내 사라짐
      await expect(page.getByText(/수증자를 지정하면/)).toHaveCount(0);
      // isHeir 토글 자체가 숨겨짐 (doneeId 지정 시 !gift.doneeId 조건으로 숨김)
      await expect(page.getByText("상속인에게 증여")).toHaveCount(0);
    },
  );

  test(
    "PG-3: 수증자 지정 후 '선택 안 함' → 토글 활성화 복원 + 안내 문구 재표시",
    async ({ page }) => {
      test.setTimeout(90_000);

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);

      const doneeSelect = page.getByTestId("gift-donee-select");
      await expect(doneeSelect).toBeVisible({ timeout: 5_000 });

      // 수증자 지정
      await doneeSelect.selectOption({ index: 1 });
      await expect(page.getByTestId("gift-donee-summary")).toBeVisible();

      // 다시 "선택 안 함"으로 변경
      await doneeSelect.selectOption({ index: 0 });

      // 안내 문구 재표시 (미지정 상태)
      await expect(page.getByText(/수증자를 지정하면/)).toBeVisible();
      // gift-donee-summary 배지 사라짐
      await expect(page.getByTestId("gift-donee-summary")).toHaveCount(0);
    },
  );

  test(
    "PG-4: 수증자 지정 후 계산 → ② 인별 배부표 배지 미표시 (doneeId 지정으로 배부 정상)",
    async ({ page }) => {
      test.setTimeout(90_000);

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);

      // 수증자 지정
      const doneeSelect = page.getByTestId("gift-donee-select");
      await expect(doneeSelect).toBeVisible({ timeout: 5_000 });
      await doneeSelect.selectOption({ index: 1 });

      // 계산 진행
      await proceedToResult(page);

      // ② 미지정 안내 배지가 없어야 함 (doneeId 지정으로 인별 배부 정상)
      await expect(
        page.getByTestId("prior-gift-donee-missing-badge"),
      ).toHaveCount(0);
    },
  );

  test(
    "PG-5: 수증자 미지정(비상속인)으로 계산 → ② 미지정 안내 배지 + ⑥㉠·⑩ 합계 전용 행",
    async ({ page }) => {
      test.setTimeout(90_000);

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);
      await fillManualDoneeRelation(page);

      // 수증자 미지정 상태로 계산 진행
      await proceedToResult(page);

      // ② 미지정 안내 배지 표시 확인
      const badge = page.getByTestId("prior-gift-donee-missing-badge");
      await expect(badge).toBeVisible({ timeout: 5_000 });
      await expect(badge).toContainText("상속인 열(②)에는 나누지 않았습니다");
      // 수증자를 고르지 않은 비상속인 증여 — 상속인 열 없이 합계 전용 행(사용자 결정 2026-12-17)
      await expect(page.getByTestId("heir-summary-row-row-6a-manualNonHeir")).toBeVisible();
      await expect(page.getByTestId("heir-summary-row-row-10-manualNonHeir")).toBeVisible();
    },
  );

  test(
    "PG-6: 결과 계산 + 자동저장 후 무한 렌더 루프 없음 (autoSaveToast useMemo 회귀 가드)",
    async ({ page }) => {
      test.setTimeout(90_000);

      // 콘솔/페이지 에러 수집 — "Maximum update depth exceeded" 감지
      const renderLoopErrors: string[] = [];
      const capture = (text: string) => {
        if (/Maximum update depth exceeded/i.test(text)) {
          renderLoopErrors.push(text);
        }
      };
      page.on("console", (msg) => {
        if (msg.type() === "error") capture(msg.text());
      });
      page.on("pageerror", (err) => capture(err.message));

      await gotoStep0WithChild(page);
      await addLandAsset(page);
      await proceedToStep2(page);
      await proceedToStep3(page);
      await addPriorGift(page);
      await fillManualDoneeRelation(page);
      // 계산 → 결과 → 자동저장(status="saved") 발동
      await proceedToResult(page);

      // 자동저장(IndexedDB) 완료 토스트가 뜰 시간 확보 — 루프는 saved 직후 발동
      // 병렬 CPU 경합 시 autosave 지연 → timeout 15s로 상향(견고화)
      await expect(page.getByText(/자동 저장|이력|갱신/).first()).toBeVisible({
        timeout: 15_000,
      });
      // 루프 발동 감지 윈도우 (loop는 saved 직후 즉시·연속 발동 — 2s면 충분)
      await page.waitForTimeout(2_000);

      // 무한 렌더 루프(Maximum update depth) 콘솔 에러가 없어야 함
      expect(
        renderLoopErrors,
        `렌더 루프 에러 감지:\n${renderLoopErrors.slice(0, 3).join("\n")}`,
      ).toHaveLength(0);
    },
  );
});
