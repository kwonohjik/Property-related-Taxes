/**
 * 재개발 토지 무상귀속 — §166③ 환산취득가 + §163⑥ 개산공제 + LTHD 산출
 *
 * 근거:
 * - 소득세법 §166③ : 환산취득가 = 관리처분인가 당시 권리가액 × (취득 당시 공시지가 ÷ 관리처분인가 당시 공시지가)
 * - 소득세법 §163⑥ : 개산공제 = 취득 당시 공시지가 × 3% (토지)
 * - 소득세법 §95② 표1·표2 : 인가전 분 LTHD — 취득일 ~ 관리처분인가일 보유기간 기준
 * - 소득세법 §95② 본문 괄호 : 인가후 분 LTHD = 0
 * - 소득세법 §166⑤1호 : 보유기간 기산일 = 토지 취득일, 종기 = 관리처분인가일
 *
 * 지원 범위 (본 PR): 청산금 pay 방향만. receive 방향은 후속 Task.
 */

import { compareRedevConversionProviso } from "./redevelopment-transfer-expense";
import { estimatedDeductionRate } from "./legal-codes";
import { computeEstimatedDeduction, safeMultiplyThenDivide } from "./tax-utils";
import { computeRightLthd, applyLthdToGain } from "./redevelopment-lthd";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { REDEVELOPMENT } from "./legal-codes/transfer";

// ──────────────────────────────────────────────────────────────────────────────
// 결과 타입
// ──────────────────────────────────────────────────────────────────────────────

export interface RedevLandContribResult {
  /** §166③ 환산취득가 = 권리가액 × (취득당시공시지가 ÷ 인가당시공시지가) */
  convertedAcquisition: number;
  /** §163⑥ 개산공제 = floor(취득당시공시지가 × 3%) */
  estimatedDeduction: number;
  /** §97②2호 단서 비교 — direct면 인가 전 분에서 환산취득가액·개산공제 대신 나목을 뺐다. */
  conversionProviso?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };
  /** 인가전 양도차익 = 권리가액 − 환산취득가 − 개산공제 − 이월과세 증여세 상당액 산입액 (음수 → 0) */
  preApprovalGain: number;
  /** 이월과세 증여세 상당액 산입액 — 입력이 있을 때만(한도 = 인가 전 분 양도차익). */
  carryoverGiftTaxApplied?: number;
  /** 위 한도 = max(0, 권리가액 − 환산취득가 − 개산공제). */
  carryoverGiftTaxCap?: number;
  /** 인가후 양도차익 = 양도가액 − 권리가액 − 청산금납부 − 인가후필요경비 (음수 → 0) */
  postApprovalGain: number;
  /** 총 양도차익 = 인가전 + 인가후 */
  totalGain: number;
  /**
   * 인가전 LTHD — §95② 표1(또는 표2 — 세대원 건물 소유 「예」 사안) 공제율 적용
   * 근거: REDEVELOPMENT.LTHD_RIGHT_GAIN_LIMIT
   */
  preApprovalLTHD: number;
  /** 인가전 LTHD 중 보유분 — 표1이면 `preApprovalLTHD`와 같다(거주분 0) */
  preApprovalLTHDHoldingPart: number;
  /**
   * 인가후 LTHD = 0
   * 근거: §95② 본문 괄호 — 인가전 분에 한정 적용
   */
  postApprovalLTHD: number;
  /** 총 LTHD = 인가전 + 인가후 (= 인가전만) */
  totalLTHD: number;
  /** LTHD 보유기간 기산일 = 취득일 (§166⑤1호) */
  lthdHoldingStartDate: Date;
  /** LTHD 보유기간 종기 = 관리처분인가일 (§166⑤1호) */
  lthdHoldingEndDate: Date;
  /** 보유기간(연수) = floor(보유월수 ÷ 12) */
  lthdHoldingYears: number;
  /** 적용 LTHD 율 — computeLthdRateSplit().total (표1이면 보유율과 같다) */
  lthdRate: number;
  /** 표2 단일축 시기(2009~2020 양도)의 보유 연 8% — 거주분이 0이어도 표2라는 표지 */
  holdingOnlyTable2?: true;
}

// ──────────────────────────────────────────────────────────────────────────────
// 입력 타입
// ──────────────────────────────────────────────────────────────────────────────

export interface RedevLandContribInput {
  /** 토지 취득일 */
  acquisitionDate: Date;
  /** 관리처분인가일 */
  approvalDate: Date;
  /** 관리처분인가 당시 권리가액 (원) */
  rightsValue: number;
  /** 양도가액 (원) */
  transferPrice: number;
  /** 청산금 납부액 (원) — pay 방향. receive는 후속 PR */
  settlementPaid: number;
  /** 취득 당시 개별공시지가 (원) */
  landStdPriceAtAcq: number;
  /** 관리처분인가 당시 개별공시지가 (원) */
  landStdPriceAtApproval: number;
  /** 인가후 필요경비 (원) — 사용자 직접 입력. 미입력 시 0 */
  postApprovalExpenses: number;
  /**
   * 공유지분율 (0 < r ≤ 1, 미전달 시 1). **개산공제(소득령 §163⑥) base 축소 전용**.
   *
   * 기준시가·면적은 물건 전체(100%) 값을 유지한다 — 환산 산식에서 분자·분모로 함께 나타나 상쇄되고,
   * §166⑥ 안분 비율도 100% 스케일을 전제하기 때문이다. 호출부가 `TransferTaxInput.ownershipRatio`를
   * 그대로 내려준다(서브엔진 재판정 금지).
   *
   * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.engine.design.md §2.1
   */
  ownershipRatio?: number;
  /**
   * 미등기양도자산 여부(소득세법 §104③) — §163⑥ 개산공제율 3/100 → **3/1000** 전환.
   * 호출부가 `TransferTaxInput.isUnregistered`를 그대로 내려준다(서브엔진 재판정 금지).
   * 율 산출은 `estimatedDeductionRate()` 단일 경유.
   */
  isUnregistered?: boolean;
  /**
   * 표2(1세대1주택) 대상 — 같은 세대가 철거 대상 건물을 소유했다는 선언이 「예」라 §89①4호 가·나목이 성립한 사안만 true
   * (#13 조건 4 · 2026-10-12 결정). 호출부가 실가 경로와 같은 leaf(`resolveRedevEffectiveOneHouseSingle`)로 넘긴다. 미전달 = 표1.
   */
  isOneHouseSingle?: boolean;
  /** 표2 거주월수 — 실가 경로와 같은 leaf(`resolveRightResidenceMonths`). 미전달 = 0 */
  residencePeriodMonths?: number;
  /** 양도일 — 표2 연혁 축(2009~2020 양도분은 보유 연 8% 단일축). 호출부가 실가 경로와 같은 값을 넘긴다. 미전달 = 현행 식 */
  transferDate?: Date;
  /**
   * 이월과세 A의 증여세 상당액(「소득세법」 §97의2①3호) — 인가 전 분 필요경비에 택일(개산공제) 밖의 독립 항으로 더한다.
   * 한도는 인가 전 분 양도차익이고 넘친 몫은 버린다(`redevelopment-split.ts` Step C와 같은 규약). 미전달 = 산입 없음.
   */
  carryoverGiftTaxExpense?: number;
  /** 「소득세법」 §97②2호 단서 나목(자본적지출·양도비 합계) — 오케스트레이터가 환산 · 부담부증여 아님일 때만 싣는다(2026-12-23 B안). */
  conversionProvisoDirectSide?: number;
}

// ──────────────────────────────────────────────────────────────────────────────
// 메인 함수
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 재개발 토지 무상귀속 — 환산취득가 방식 세액 산출
 *
 * 순서:
 *   Step 0. 분모 0 방어 (§166③ 공시지가 분모)
 *   Step 1. §166③ 환산취득가
 *   Step 2. §163⑥ 개산공제 (토지 3%)
 *   Step 3. 인가전 양도차익
 *   Step 4. 인가후 양도차익
 *   Step 5. LTHD 율 산출 (computeRightLthd 재사용 — 사례 36 mirror)
 *   Step 6. LTHD 금액 산출 (applyLthdToGain 별도 호출)
 */
export function calcRedevLandContribEstimated(
  input: RedevLandContribInput,
): RedevLandContribResult {
  // ── Step 0: 분모 0 방어 ──────────────────────────────────────────────────
  if (input.landStdPriceAtApproval <= 0) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT,
      "redev-land-contrib: landStdPriceAtApproval must be > 0 (§166③ 분모)",
    );
  }

  // ── Step 1: §166③ 환산취득가 ────────────────────────────────────────────
  // 권리가액 × (취득당시공시지가 ÷ 인가당시공시지가)
  // safeMultiplyThenDivide: 곱셈 먼저 후 나눗셈 — BigInt overflow 방어 내장
  const convertedAcquisition = safeMultiplyThenDivide(
    input.rightsValue,
    input.landStdPriceAtAcq,
    input.landStdPriceAtApproval,
  );

  // ── Step 2: §163⑥ 개산공제 (토지 3%) ───────────────────────────────────
  // applyRate = Math.floor(amount * rate) — 정수 절사
  const estimatedDeduction = computeEstimatedDeduction(
    input.landStdPriceAtAcq,
    estimatedDeductionRate(input.isUnregistered),
    input.ownershipRatio,
  );

  // ── Step 3: 인가전 양도차익 ─────────────────────────────────────────────
  // 권리가액 − 환산취득가 − 개산공제 (음수 = 손실 → 0)
  // 인가전 필요경비는 본 PR 범위 외 (개산공제에 흡수됨)
  // 「소득세법」 §97②2호 단서 — 가목(환산취득가액 + 개산공제) < 나목이면 나목을 필요경비로 하고 환산취득가액·개산공제는 빼지 않는다.
  const conversionProviso = compareRedevConversionProviso(input.conversionProvisoDirectSide, convertedAcquisition, estimatedDeduction);
  const preApprovalDeduction =
    conversionProviso?.chosen === "direct" ? conversionProviso.directSide : convertedAcquisition + estimatedDeduction;
  const preApprovalGainBeforeGift = Math.max(0, input.rightsValue - preApprovalDeduction);
  // 이월과세 증여세 상당액 — 택일 밖의 독립 산입항. LTHD는 산입 뒤 양도차익에 곱한다(Step 6).
  const carryoverGiftTaxApplied =
    input.carryoverGiftTaxExpense === undefined ? undefined : Math.min(input.carryoverGiftTaxExpense, preApprovalGainBeforeGift);
  const preApprovalGain = preApprovalGainBeforeGift - (carryoverGiftTaxApplied ?? 0);

  // ── Step 4: 인가후 양도차익 ─────────────────────────────────────────────
  // 양도가액 − 권리가액 − 청산금납부 − 인가후필요경비 (음수 → 0)
  const postApprovalGain = Math.max(
    0,
    input.transferPrice -
      input.rightsValue -
      input.settlementPaid -
      input.postApprovalExpenses,
  );

  // ── Step 5: LTHD 율 산출 ────────────────────────────────────────────────
  // computeRightLthd 재사용 (사례 36 mirror · 실가 경로와 같은 함수):
  //   - 토지 무상귀속도 원조합원 기준 → isSuccessorRightToMoveIn = false
  //   - 표2 대상·거주월수는 호출부가 실가 경로와 같은 leaf로 넘긴다. 종전에는 false·0 고정이라
  //     세대원 건물 소유 「예」 사안이 실가 경로에서는 표2, 환산 경로에서는 표1로 갈렸을 것이다(#13 조건 4).
  const lthdResult = computeRightLthd({
    acquisitionDate: input.acquisitionDate,
    approvalDate: input.approvalDate,
    isSuccessorRightToMoveIn: false,
    isOneHouseSingle: input.isOneHouseSingle ?? false,
    residencePeriodMonths: input.residencePeriodMonths ?? 0,
    transferDate: input.transferDate,
  });

  // preApproval 브랜치에서 보유율·월수 추출
  const preApprovalBranch = lthdResult.preApproval;
  const holdingYears = Math.floor(preApprovalBranch.holdingMonths / 12);

  // ── Step 6: LTHD 금액 산출 ──────────────────────────────────────────────
  // §95② 공제율 전체(표1 = 보유율 · 표2 = 보유율 + 거주율). 보유분은 따로 떼어 결과 분해에 쓴다.
  // 법령 근거: REDEVELOPMENT.LTHD_RIGHT_GAIN_LIMIT
  void REDEVELOPMENT.LTHD_RIGHT_GAIN_LIMIT; // 상수 참조 (dead-code 방어)

  const preApprovalLTHD = applyLthdToGain(preApprovalGain, preApprovalBranch.rate);
  const preApprovalLTHDHoldingPart = applyLthdToGain(preApprovalGain, preApprovalBranch.holdingRate);

  // 인가후 LTHD = 0 (§95② 본문 괄호 — 인가전 분에 한정)
  const postApprovalLTHD = 0 as number; // TS 좁힘 회피를 위해 as number

  return {
    convertedAcquisition,
    estimatedDeduction,
    ...(conversionProviso ? { conversionProviso } : {}),
    preApprovalGain,
    ...(carryoverGiftTaxApplied !== undefined
      ? { carryoverGiftTaxApplied, carryoverGiftTaxCap: preApprovalGainBeforeGift }
      : {}),
    postApprovalGain,
    totalGain: preApprovalGain + postApprovalGain,
    preApprovalLTHD,
    preApprovalLTHDHoldingPart,
    postApprovalLTHD,
    totalLTHD: preApprovalLTHD + postApprovalLTHD,
    lthdHoldingStartDate: input.acquisitionDate,
    lthdHoldingEndDate: input.approvalDate,
    lthdHoldingYears: holdingYears,
    lthdRate: preApprovalBranch.rate,
    ...(preApprovalBranch.holdingOnlyTable2 ? { holdingOnlyTable2: true as const } : {}),
  };
}
