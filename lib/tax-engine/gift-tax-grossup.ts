/**
 * 증여세 대납(代納) Gross-up 순환계산 엔진
 *
 * 법령 근거:
 *   §36 채무면제 등에 따른 증여 — 증여자가 수증자의 증여세(채무)를 대납(변제)하면
 *   수증자가 면한 이익 = 재차증여가액 (§36 직접 근거)
 *   §47② 동일인 10년 합산 — 대납분(§36 재차증여)은 합산배제증여재산 아님 → 합산 대상
 *   §4의2⑥ 연대납세의무 단서 — 연대의무자 대납은 재차증여 아님(국세청 해석[207328])
 *   §69② 신고세액공제 — 대납액 = finalTax(신고세액공제 후 결정세액)
 *
 * 수렴:
 *   유효 한계세율 ≤ 0.5 × 1.4 = 0.7 < 1(기한 후 신고·무신고는 신고세액공제 없음) → 축약사상이라 한 금액 근처로 모인다.
 *   단 원 미만 절사 때문에 두 금액을 번갈아 오가며 멈추지 않을 수 있다(농지 감면이 있으면 대납액이 1원 늘 때 결정세액이 1원 줄기도
 *   한다 — 「결정세액 = 대납액 + 수증자 납부액」인 원 단위 금액이 없다). 그때는 작은 쪽을 대납액으로 하고 남는 금액(보통 1원)은 수증자가 낸 것으로 본다.
 *
 * 주입 지점:
 *   _donorPaidTaxAddition → gift-tax.ts STEP3 aggregatedGiftValue에만 가산
 *   netCurrentGiftValue 불변 → §53/§53의2 공제 안분 1회 동결 보장
 *
 * 차단 조합 (⑫ Zod superRefine + ⑧ validateStep 동일 메시지):
 *   ⓐ 동시증여(simultaneousGifts) + 대납 — 상증령 §46①2호 안분 ↔ 대납 fold-back 미검증
 *   ⓑ 2-스트림 특례(specialTreatment) + 대납 — aggregatedOrdinaryValue 주입 미지원
 *   ⓒ 세대생략(donorGroup=B) + 대납 — §57 grossGiftValue 조정 미구현
 *
 * Pure function. DB 호출 없음. 외부에서 _donorPaidTaxAddition 직접 세팅 금지.
 */

import type { GiftTaxInput, GiftTaxResult } from "./types/inheritance-gift.types";
import { calcGiftTax } from "./gift-tax";
import type { GiftTaxEngineOptions } from "./gift-tax";
import { assertGiftReportedFiling } from "./credits/gift-filing-credit";

// ============================================================
// 상수
// ============================================================

/** 반복 최대 횟수 — 이론상 10~15회 내 수렴, 안전 상한 */
const MAX_ITER = 100;
/** 수렴 허용 오차 — 1원 미만 차이 시 수렴 (floor 누적 허용) */
const TOLERANCE = 1;

// ============================================================
// 내부 헬퍼: runGrossUpIteration
// ============================================================

/**
 * 내부 전용 — calcGiftTaxWithDonorPaidTax 반복 회차에서만 호출.
 * input._donorPaidTaxAddition = addition으로 세팅하여 calcGiftTax 실행.
 * echoGrossUp이 있으면 options._echoGrossUp으로 전달 → buildBesshi10Rows가 donorPaidTax 참조.
 */
function runGrossUpIteration(
  input: GiftTaxInput,
  options: GiftTaxEngineOptions,
  addition: number,
  echoGrossUp?: GiftTaxResult["donorPaidTaxGrossUp"],
  farmlandBase?: GiftTaxEngineOptions["_farmlandBaseWithoutDonorPaid"],
): GiftTaxResult {
  return calcGiftTax(
    { ...input, _donorPaidTaxAddition: addition },
    {
      ...options,
      ...(echoGrossUp !== undefined ? { _echoGrossUp: echoGrossUp } : {}),
      ...(addition > 0 && farmlandBase ? { _farmlandBaseWithoutDonorPaid: farmlandBase } : {}),
    },
  );
}

// ============================================================
// 공개 함수: calcGiftTaxWithDonorPaidTax
// ============================================================

/**
 * 증여세 대납 gross-up 계산 (§36 재차증여 고정점 수렴).
 *
 * - 게이트 OFF (donorPaysGiftTax !== true || donorHasJointLiability === true):
 *   calcGiftTax 그대로 호출 + donorPaidTaxGrossUp = { applied: false, ... } echo 첨부
 * - 게이트 ON:
 *   STEP G-1 baseline → STEP G-2 반복 수렴 → echo 첨부 후 결과 반환
 */
export function calcGiftTaxWithDonorPaidTax(
  input: GiftTaxInput,
  options: GiftTaxEngineOptions = {},
): GiftTaxResult {
  // ─────────────────────────────────────────────
  // STEP G-0: 게이트 판정
  // ─────────────────────────────────────────────
  const grossUpOn =
    input.donorPaysGiftTax === true && input.donorHasJointLiability !== true;

  if (!grossUpOn) {
    const reasonNotApplied = input.donorPaysGiftTax === true
      ? "joint_liability" as const
      : "toggle_off" as const;
    const baseResult = calcGiftTax(input, options);
    assertGiftReportedFiling(baseResult);
    return {
      ...baseResult,
      donorPaidTaxGrossUp: {
        applied: false,
        reasonNotApplied,
        iterations: 0,
        originalNetGift: Math.max(
          0,
          baseResult.grossGiftValue - baseResult.exemptAmount - (baseResult.debtAssumed ?? 0),
        ),
        grossedUpNetGift: Math.max(
          0,
          baseResult.grossGiftValue - baseResult.exemptAmount - (baseResult.debtAssumed ?? 0),
        ),
        donorPaidTax: 0,
        baselineTax: baseResult.finalTax,
      },
    };
  }

  // ─────────────────────────────────────────────
  // STEP G-1: baseline 계산 (addition=0)
  // ─────────────────────────────────────────────
  const baselineResult = runGrossUpIteration(input, options, 0);
  const baseline = baselineResult.finalTax;
  // §71 감면 농지 — 대납액을 더하지 않은 ㉡·㉠ (감면세액은 같고 ㉣·㉮만 달라져 수렴에는 닿지 않는다)
  const farmlandDetail = baselineResult.farmlandReductionDetail;
  const farmlandBase = farmlandDetail
    ? { aggregatedComputedTax: farmlandDetail.aggregatedComputedTax!, priorComputedTax: farmlandDetail.priorComputedTax! }
    : undefined;

  // originalNetGift(A) = netCurrentGiftValue = grossGiftValue − exemptAmount − debtAssumed
  // (공제 §53는 STEP4에서 차감되므로 여기 미포함)
  const originalNetGift = Math.max(
    0,
    baselineResult.grossGiftValue
      - baselineResult.exemptAmount
      - (baselineResult.debtAssumed ?? 0),
  );

  // ─────────────────────────────────────────────
  // STEP G-2: 고정점 반복 수렴 (부분 대납 지원)
  //   P = 수증자 본인 납부액 (doneePaidGiftTax, 고정). 증여자는 부족분만 대납.
  //   addition(증여자 대납분 D) = max(0, finalTax − P)
  //   addition_0 = 0, tax_0 = baseline
  //   addition_n+1 = max(0, tax_n − P)
  //   tax_n+1 = calcGiftTax(input with _donorPaidTaxAddition=addition_n+1).finalTax
  //   |tax_n+1 - tax_n| < TOLERANCE → 수렴
  //   수렴과 원 단위 해가 없는 경우: 파일 머리말
  // ─────────────────────────────────────────────
  const doneePaid = Math.max(0, input.doneePaidGiftTax ?? 0);
  const shortfall = (tax: number) => Math.max(0, tax - doneePaid);
  let addition = 0; // 증여자 대납분 D
  let totalGiftTax = baseline; // 그 D로 계산한 결정세액 T(D)
  let iterations = 0;
  let roundingGap = 0;

  for (let n = 0; n < MAX_ITER; n++) {
    const nextAddition = shortfall(totalGiftTax);
    const nextTax = runGrossUpIteration(input, options, nextAddition).finalTax;
    iterations = n + 1;

    // 두 금액을 오간다(다음 대납액이 직전 대납액으로 돌아간다) — 작은 쪽에서 멈춘다
    if (nextAddition !== addition && shortfall(nextTax) === addition) {
      roundingGap = Math.abs(nextAddition - addition);
      if (nextAddition < addition) {
        addition = nextAddition;
        totalGiftTax = nextTax;
      }
      break;
    }
    const converged = Math.abs(nextTax - totalGiftTax) < TOLERANCE;
    addition = nextAddition;
    totalGiftTax = nextTax;
    if (converged) break;
  }

  const donorPaidTax = addition;
  // D + doneePaidTax == T* — 보통은 min(입력 P, T*), 원 단위 해가 없으면 남는 금액이 더해진다
  const doneePaidTax = totalGiftTax - donorPaidTax;
  const grossedUpNetGift = originalNetGift + addition;

  // STEP G-3: echo를 포함하여 최종 결과 재계산
  // _echoGrossUp 주입 → buildBesshi10Rows 내 derivePriorGiftAddition이 donorPaidTax(=addition) 차감
  const finalEcho: GiftTaxResult["donorPaidTaxGrossUp"] = {
    applied: true,
    iterations,
    originalNetGift,
    grossedUpNetGift,
    donorPaidTax,
    totalGiftTax,
    doneePaidTax,
    ...(roundingGap > 0 ? { roundingGap } : {}),
    baselineTax: baseline,
  };
  const lastResult = runGrossUpIteration(input, options, addition, finalEcho, farmlandBase);
  assertGiftReportedFiling(lastResult);

  return {
    ...lastResult,
    donorPaidTaxGrossUp: finalEcho,
  };
}
