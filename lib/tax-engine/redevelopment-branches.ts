/**
 * 재개발 §166 — **분기 실행부** (800줄 분리, 2026-09-11)
 *
 * `redevelopment.ts` 가 833줄로 정책(트리거 800 · 착지 ≤700)을 넘겨 분리했다.
 * 이음매는 **함수 단위 이동**이다:
 *
 * · 오케스트레이터 `runRedevelopment` 는 원본에 남고, 여기의 분기 3개를 부른다.
 * · 분기 전용 헬퍼 2개(`toBranchHolding`·`apportionPreApprovalExpenses`)도 함께 옮겼다 —
 *   **오케스트레이터는 그 둘을 쓰지 않는다**(실측). 원본에 남기면 「원본 → 여기 → 원본」
 *   순환이 됐을 것이다([[feedback_800line_split_playbook]]).
 * · 본문에 남은 `runRedevelopment` 언급은 **주석뿐**이라 참조가 아니다.
 */

import { computeLumpSumDeductionBase, calculateHoldingPeriod, safeMultiplyThenDivide } from "./tax-utils";
import { estimatedDeductionRate } from "./legal-codes";
import {
  computeRedevelopmentSplit,
  preApprovalNecessaryExpense,
} from "./redevelopment-split";
import { computeRedevelopmentLthd, applyLthdToGain } from "./redevelopment-lthd";
import { existingBuildingLthdBases } from "./redevelopment-existing-netting";
import { aptSettlementExclusion } from "./transfer-tax-redevelopment-settlement";
import {
  calcRedevLandContribEstimated,
} from "./redevelopment-land-contribution";
import {
  calcRedevHousingContribReceiveEstimated,
} from "./redevelopment-housing-contribution";
import type { RedevelopmentOrchestratorInput } from "./redevelopment";
import type {
  RedevelopmentResult,
  RedevelopmentBranchDetail,
} from "./types/transfer-redevelopment.types";

import { isLandContributedNewBuild, resolveRedevEffectiveOneHouseSingle, resolveRightResidenceMonths } from "./redevelopment-lthd";
import { resolveAptResidenceMonths } from "./redevelopment-lthd";

/** rationale 표시용 개산공제율(미등기 3/1000) — `estimatedDeductionRate` 단일 판정점. 「× 3%」 고정은 미등기에서 거짓 등식이 된다. */
const lumpRatePct = (isUnregistered?: boolean): string =>
  `${(estimatedDeductionRate(isUnregistered) * 100).toFixed(1).replace(/\.0$/, "")}%`;

export function toBranchHolding(
  from: Date,
  to: Date,
): { holdingMonths: number; holdingDays: number } {
  const hp = calculateHoldingPeriod(from, to);
  return { holdingMonths: hp.years * 12 + hp.months, holdingDays: hp.days };
}


/**
 * 인가전 분 표시용 필요경비를 §166①2호 나목 비율로 안분한다.
 *
 * 나목은 인가전 양도차익 **전체**에 (평가액 − 지급받은 청산금) / 평가액 을 곱한다. 그 차익은
 * 필요경비를 원액으로 차감한 뒤 곱해지므로 **실효 차감액은 이미 안분값**이다. 같은 객체의
 * 양도가액·취득가액도 안분된 값이 표시되므로, 필요경비만 원액을 두면 신고서 인가전 분 열이
 * 「양도가액 − 취득가액 − 필요경비 ≠ 양도차익」으로 어긋난다(2026-08-13 제보).
 *
 * 수령 분기 전용 — 납부·완공APT 분기는 안분 자체가 없어 호출하지 않는다.
 *
 * @param apportionedTransfer 안분된 의제양도가액 (= 평가액 − 수령청산금, 나목의 분자와 동일)
 * @param rightsValue 권리가액 (나목의 분모)
 */
export function apportionPreApprovalExpenses(
  rawExpenses: number,
  apportionedTransfer: number,
  rightsValue: number,
): number {
  if (rightsValue <= 0) return rawExpenses;
  return safeMultiplyThenDivide(rawExpenses, apportionedTransfer, rightsValue);
}



// ──────────────────────────────────────────────────────────────────────────────
// 사례 37 분기 — 토지 출자 입주권 + 환산취득가
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 토지 출자 입주권 환산취득가 분기 — §166③ 공시지가 비율 환산.
 *
 * calcRedevLandContribEstimated 결과를 RedevelopmentResult 형태로 변환.
 * 3분할 구조 유지 (preApproval / postApproval / settlement):
 *   - preApproval  : 인가전 분 (§166⑤1호 기산일 = 취득일, 종기 = 인가일)
 *   - postApproval : gain=0, lthd=0 (§95② 본문 괄호 — 토지 입주권 인가후 LTHD 미적용)
 *   - settlement   : 인가후 분 (입주권 양도가 − 권리가액 − 청산금납부, LTHD 없음)
 *
 * 법령 근거:
 *   §166③  : 환산취득가 = floor(권리가액 × 취득당시공시지가 / 인가당시공시지가)
 *   §163⑥  : 개산공제 = floor(취득당시공시지가 × 3%)
 *   §95②   : 본문 괄호 — 인가전 분에만 LTHD (표1 · 세대원 건물 소유 「예」로 §89①4호가 성립하면 표2 — #13 조건 4)
 *   §166⑤1호: LTHD 보유기간 = 취득일 ~ 인가일
 *
 * landStdPriceAtAcq / landStdPriceAtApproval 미입력 시 —
 *   validation에서 차단되어야 하므로 엔진에서 방어만 (TaxRateNotFoundError via calcRedevLandContribEstimated)
 */
export function runLandContribEstimated(
  input: RedevelopmentOrchestratorInput,
): RedevelopmentResult {
  const { redevelopment, acquisitionDate, transferDate, transferPrice } = input;

  // landStdPriceAt* 미입력 방어 — validation에서 차단이 주 방어선이나 엔진 레벨도 방어
  // calcRedevLandContribEstimated 내부에서 landStdPriceAtApproval <= 0 시 throw
  const landResult = calcRedevLandContribEstimated({
    acquisitionDate,
    approvalDate: redevelopment.approvalDate,
    rightsValue: redevelopment.rightsValue,
    transferPrice,
    settlementPaid: redevelopment.settlementAmount,    // pay 방향만 지원 (청산금 납부액)
    landStdPriceAtAcq: redevelopment.landStdPriceAtAcq ?? 0,
    landStdPriceAtApproval: redevelopment.landStdPriceAtApproval ?? 0,
    postApprovalExpenses: redevelopment.postApprovalExpenses ?? 0,
    ownershipRatio: input.ownershipRatio,
    isUnregistered: input.isUnregistered,
    // 실가 경로(`computeRedevelopmentLthd` right 분기)와 같은 leaf — 표2 대상·거주월수가 경로에 따라 갈리지 않게
    isOneHouseSingle: resolveRedevEffectiveOneHouseSingle(input),
    residencePeriodMonths: resolveRightResidenceMonths(input),
    transferDate,
    carryoverGiftTaxExpense: input.carryoverGiftTaxExpense,
    conversionProvisoDirectSide: input.conversionProvisoDirectSide,
  });
  const landProvisoDirect = landResult.conversionProviso?.chosen === "direct";
  const landGiftTax = landResult.carryoverGiftTaxApplied ?? 0;

  // ─ RedevelopmentBranchDetail 로 변환 ─
  
// preApproval: 인가전 분 (LTHD 적용)
  const preApprovalDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: redevelopment.rightsValue,             // 의제 양도가액 = 권리가액
    apportionedAcquisition: landProvisoDirect ? 0 : landResult.convertedAcquisition, // §166③ 환산취득가(§97②2호 단서면 차감 안 함)
    gain: landResult.preApprovalGain,
    // 취득일 ~ 인가일 보유기간 (§166⑤1호). 2026-07-29 정정(#591 감사 R7 — 표시 전용, 세액 불변):
    //   종전 `lthdHoldingYears × 12`는 **연단위 절사**라 잔여월·일수가 소실됐다
    //   (2007-04-09 → 2014-10-23 이 84개월로 표시 — 실제 90개월 13일).
    //   LTHD 공제율은 만년수만 쓰므로 세액에는 영향이 없었으나 신고서 표시가 틀렸다.
    //   전 세목 공통 헬퍼 `calculateHoldingPeriod`(윤년·월경계 처리 단일 진실)로 교체한다.
    ...toBranchHolding(acquisitionDate, redevelopment.approvalDate),
    lthd: landResult.preApprovalLTHD,
    lthdRate: landResult.lthdRate,
    branchAcqDate: acquisitionDate,
    branchTransferDate: redevelopment.approvalDate,             // §166⑤1호 종기 = 인가일
    // §166①2호 나목 택일 — 개산공제와 실제 필요경비를 합산하지 않는다. 이월과세 증여세 상당액은 택일 밖의 독립 항이라 더한다.
    expenses: landProvisoDirect
      ? landResult.conversionProviso!.directSide + landGiftTax
      : preApprovalNecessaryExpense(landResult.estimatedDeduction, redevelopment.preApprovalExpenses ?? 0, landGiftTax),
    ...(landGiftTax > 0 ? { carryoverGiftTaxExpense: landGiftTax } : {}),
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    // 표2(거주분 > 0)일 때만 — 신고서 거주기간 칸이 「-」인데 거주분 공제가 찍히지 않게(표1이면 거주 개념 없음)
    residenceMonths:
      landResult.preApprovalLTHD > landResult.preApprovalLTHDHoldingPart ? resolveRightResidenceMonths(input) : undefined,
    ...(landResult.holdingOnlyTable2 ? { lthdHoldingOnlyTable2: true as const } : {}),
    lthdHoldingPart: landResult.preApprovalLTHDHoldingPart,    // 표1이면 전액 보유분 (거주분 0)
    lthdResidencePart: landResult.preApprovalLTHD - landResult.preApprovalLTHDHoldingPart,
  };

  // postApprovalExistingHouse: 항상 0 (토지 입주권 — §95② 본문 괄호)
  const postApprovalDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: 0,
    apportionedAcquisition: 0,
    gain: 0,
    holdingMonths: 0,
    holdingDays: undefined,
    lthd: 0,
    lthdRate: 0,
    branchAcqDate: undefined,
    branchTransferDate: undefined,
    expenses: 0,
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    residenceMonths: undefined,
    lthdHoldingPart: 0,
    lthdResidencePart: 0,
  };

  // settlement: 인가후 분 (§166①1호 인가후양도차익, LTHD 없음)
  // 신고서 양식 표 표기:
  //   - 양도가액 = transferPrice (520M, 실제 양도가 전체)
  //   - 취득가액 = rightsValue (300M, 권리가액 = 의제 취득가)
  //   - 필요경비 = settlementAmount + postApprovalExpenses (청산금 불입액 + 기타 부대비용)
  //   - 양도차익 = transferPrice − rightsValue − (settlementAmount + postApprovalExpenses) = postApprovalGain
  const settlementExpenses = redevelopment.settlementAmount + (redevelopment.postApprovalExpenses ?? 0);
  const settlementDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: transferPrice,                              // 실제 양도가 (전체)
    apportionedAcquisition: redevelopment.rightsValue,               // 권리가액 = 의제 취득가
    gain: landResult.postApprovalGain,                               // 520M − 300M − 100M = 120M
    holdingMonths: 0,                                                // LTHD 없음 — 월수 불필요
    holdingDays: undefined,
    lthd: 0,                                                         // postApprovalLTHD = 0
    lthdRate: 0,
    branchAcqDate: redevelopment.approvalDate,                       // 인가일~양도일
    branchTransferDate: transferDate,
    expenses: settlementExpenses,                                    // 청산금 불입액 + 기타 부대비용
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    residenceMonths: undefined,
    lthdHoldingPart: 0,
    lthdResidencePart: 0,
  };

  const totalGain = preApprovalDetail.gain + settlementDetail.gain;  // postApproval=0
  const totalLthd = preApprovalDetail.lthd;                          // postApproval=0, settlement=0
  const taxableIncome = Math.max(0, totalGain - totalLthd);

  return {
    preApproval: preApprovalDetail,
    postApprovalExistingHouse: postApprovalDetail,
    settlement: settlementDetail,
    total: {
      gain: totalGain,
      lthd: totalLthd,
      taxableIncome,
    },
    salePriceTotal: undefined, // 토지 입주권 — 분양가 개념 없음
    receiveOnlyMode: undefined,
    valuationMeta: {
      method: "estimated_post_disclosure_decree_166_3",
      numerator: redevelopment.landStdPriceAtAcq,
      lumpBaseIsLandPrice: true, // 표시 echo — 개산공제 근거가 §163⑥1호(토지)다
      // 개산공제 산식 표시 base — 100% 공시지가가 아니라 엔진이 실제로 쓴 지분 기준시가.
      lumpDeductionBase: computeLumpSumDeductionBase(
        redevelopment.landStdPriceAtAcq ?? 0,
        input.ownershipRatio,
      ),
      denominator: redevelopment.landStdPriceAtApproval,
      rationale: `§166③ 토지 환산취득가 = 권리가액 ${redevelopment.rightsValue.toLocaleString("ko-KR")} × 취득시공시지가 ${(redevelopment.landStdPriceAtAcq ?? 0).toLocaleString("ko-KR")} / 인가시공시지가 ${(redevelopment.landStdPriceAtApproval ?? 0).toLocaleString("ko-KR")} = ${landResult.convertedAcquisition.toLocaleString("ko-KR")} / 개산공제 §163⑥ = ${computeLumpSumDeductionBase(redevelopment.landStdPriceAtAcq ?? 0, input.ownershipRatio).toLocaleString("ko-KR")} × ${lumpRatePct(input.isUnregistered)} = ${landResult.estimatedDeduction.toLocaleString("ko-KR")}`,
    },
    estimatedLumpDeduction: landProvisoDirect ? 0 : landResult.estimatedDeduction,
    ...(landResult.conversionProviso ? { conversionProvisoComparison: landResult.conversionProviso } : {}),
    ...(landResult.carryoverGiftTaxApplied !== undefined
      ? { carryoverGiftTaxApplied: landResult.carryoverGiftTaxApplied, carryoverGiftTaxCap: landResult.carryoverGiftTaxCap }
      : {}),
    // ── echo 필드 (UI 결과 카드 표시용) ──
    landContribDetail: {
      convertedAcquisition: landResult.convertedAcquisition,
      estimatedDeduction: landResult.estimatedDeduction,
      // 개산공제 산식 표시 base·율 — 엔진이 실제로 쓴 지분 기준시가와 율(미등기 3/1000). 100% 공시지가 × 3%로 적으면 지분·미등기에서 거짓 등식이 된다.
      estimatedDeductionBase: computeLumpSumDeductionBase(redevelopment.landStdPriceAtAcq ?? 0, input.ownershipRatio),
      estimatedDeductionRate: estimatedDeductionRate(input.isUnregistered),
      landStdPriceAtAcq: redevelopment.landStdPriceAtAcq ?? 0,
      landStdPriceAtApproval: redevelopment.landStdPriceAtApproval ?? 0,
      preApprovalLTHD: landResult.preApprovalLTHD,
      postApprovalLTHD: 0,
      lthdHoldingStartDate: landResult.lthdHoldingStartDate,
      lthdHoldingEndDate: landResult.lthdHoldingEndDate,
    },
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 사례 39 분기 — 주택 출자 입주권 + 청산금 수령 + 환산취득가
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 주택 출자 입주권(right+receive) 환산취득가 분기 — §166③ PHD 비율 환산.
 *
 * calcRedevHousingContribReceiveEstimated 결과를 RedevelopmentResult 형태로 변환.
 * 3분할 구조 유지 (preApproval / postApprovalExistingHouse / settlement):
 *   - preApproval  : 인가전 분 (§166①2호 나목 + §166③ 환산, LTHD 표1 적용)
 *   - postApproval : gain=0, lthd=0 (§95② 본문 괄호 — 입주권 §94①2호 자산)
 *   - settlement   : 인가후 분 (§166①2호 가목, LTHD 없음)
 *
 * 법령 근거:
 *   §166③  : 환산취득가 = floor(권리가액 × 취득당시PHD / 인가당시PHD)
 *   §163⑥  : 개산공제 = floor(취득당시PHD × 3%)
 *   §166①2호 나목: 인가전 = (권리가액 − 환산 − 개산공제) × (권리가액 − 청산금수령) / 권리가액
 *   §166①2호 가목: 인가후 = 양도가액 − (권리가액 − 청산금수령) − 인가후필요경비
 *   §95②   : 본문 괄호 — 인가전 분에만 LTHD 표1 적용
 *   §166⑤1호: LTHD 보유기간 = 취득일 ~ 인가일
 *
 * housingStdPriceAtAcq / housingStdPriceAtApproval 미입력 시 —
 *   validation에서 차단되어야 하므로 엔진에서 방어만 (TaxRateNotFoundError via calc 함수)
 */
export function runHousingContribReceiveEstimated(
  input: RedevelopmentOrchestratorInput,
): RedevelopmentResult {
  const { redevelopment, acquisitionDate, transferDate, transferPrice } = input;

  // housingStdPriceAt* 미입력 방어 — validation에서 차단이 주 방어선이나 엔진 레벨도 방어
  // calcRedevHousingContribReceiveEstimated 내부에서 분모/분자 <= 0 시 throw
  const housingResult = calcRedevHousingContribReceiveEstimated({
    acquisitionDate,
    approvalDate: redevelopment.approvalDate,
    rightsValue: redevelopment.rightsValue,
    transferPrice,
    settlementReceived: redevelopment.settlementAmount, // receive 방향 — 절댓값
    housingStdPriceAtAcq: redevelopment.housingStdPriceAtAcq ?? 0,
    housingStdPriceAtApproval: redevelopment.housingStdPriceAtApproval ?? 0,
    preApprovalExpenses: redevelopment.preApprovalExpenses ?? 0,
    postApprovalExpenses: redevelopment.postApprovalExpenses ?? 0,
    // 실가 경로(`computeRedevelopmentLthd`)와 **같은 leaf**로 파생한다 — 인자 동일성까지
    // 맞춰야 「같은 함수를 쓰는데 결과가 다른」 상태가 생기지 않는다 (E2-03).
    isOneHouseSingle: resolveRedevEffectiveOneHouseSingle(input),
    residencePeriodMonths: resolveRightResidenceMonths(input),
    transferDate,
    ownershipRatio: input.ownershipRatio,
    isUnregistered: input.isUnregistered,
    carryoverGiftTaxExpense: input.carryoverGiftTaxExpense,
    conversionProvisoDirectSide: input.conversionProvisoDirectSide,
  });
  const housingProvisoDirect = housingResult.conversionProviso?.chosen === "direct";
  // 증여세 산입액(안분 전)과 나목 비율로 안분한 표시값 — 원조합원 분기(`runOriginalMember`)의 입주권 수령과 같은 규약.
  const housingGiftTax = housingResult.carryoverGiftTaxApplied ?? 0;
  const housingDisplayGiftTax =
    housingGiftTax > 0
      ? apportionPreApprovalExpenses(housingGiftTax, housingResult.preApprovalApportionedTransfer, redevelopment.rightsValue)
      : 0;

  // ─ RedevelopmentBranchDetail 로 변환 ─
  // preApproval: 인가전 분 (§166①2호 나목, LTHD 적용)
  const preApprovalDetail: RedevelopmentBranchDetail = {
    // 의제양도가액 = salePriceTotal (평가액 − 수령청산금)
    apportionedTransfer: housingResult.preApprovalApportionedTransfer,
    // 취득가액 안분 = floor(환산취득가 × salePriceTotal / 권리가액)
    apportionedAcquisition: housingResult.preApprovalApportionedAcquisition,
    gain: housingResult.preApprovalGain,
    // §166⑤1호 — 위 토지 경로와 동일 정정(연단위 절사 → 공통 헬퍼).
    ...toBranchHolding(acquisitionDate, redevelopment.approvalDate),
    lthd: housingResult.preApprovalLTHD,
    lthdRate: housingResult.lthdRate,
    branchAcqDate: acquisitionDate,
    branchTransferDate: redevelopment.approvalDate,   // §166⑤1호 종기 = 인가일
    // 필요경비 (신고서 양식 표 표시용) — §166①2호 나목 택일 **후 안분**.
    //
    // 나목은 (권리가액 − 환산취득가 − 개산공제)에 salePriceTotal / 권리가액 을 곱한다
    // (`redevelopment-housing-contribution.ts:189~197`). 즉 실효 차감액은 이미 안분값이다.
    // 위 양도가액·취득가액도 같은 비율로 안분된 값을 표시하므로 필요경비만 원액을 두면
    // 신고서 인가전 분 열이 「양도가액 − 취득가액 − 필요경비 ≠ 양도차익」으로 어긋난다.
    expenses: apportionPreApprovalExpenses(
      preApprovalNecessaryExpense(
        housingProvisoDirect ? 0 : housingResult.estimatedDeduction,
        housingProvisoDirect ? housingResult.conversionProviso!.directSide : redevelopment.preApprovalExpenses ?? 0,
        housingGiftTax,
      ),
      housingResult.preApprovalApportionedTransfer, // = salePriceTotal (평가액 − 수령청산금)
      redevelopment.rightsValue,
    ),
    ...(housingDisplayGiftTax > 0 ? { carryoverGiftTaxExpense: housingDisplayGiftTax } : {}),
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    // 표2(거주분 > 0)일 때만 — 토지 경로와 같다(거주분 공제가 찍히는데 신고서 거주기간 칸이 「-」가 되지 않게)
    residenceMonths:
      housingResult.preApprovalLTHD > housingResult.preApprovalLTHDHoldingPart ? resolveRightResidenceMonths(input) : undefined,
    ...(housingResult.holdingOnlyTable2 ? { lthdHoldingOnlyTable2: true as const } : {}),
    // 표2(거주분 > 0)면 보유분·거주분으로 나눈다 — 토지 경로·실가 경로와 같은 분해(표시 echo · 공제액 불변). 종전 상수 0은 결과 카드를 「표1」로 떨어뜨렸다(R-c08-05).
    lthdHoldingPart: housingResult.preApprovalLTHDHoldingPart,
    lthdResidencePart: housingResult.preApprovalLTHD - housingResult.preApprovalLTHDHoldingPart,
  };

  // postApprovalExistingHouse: 항상 0 (입주권 right — §95② 본문 괄호)
  const postApprovalDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: 0,
    apportionedAcquisition: 0,
    gain: 0,
    holdingMonths: 0,
    holdingDays: undefined,
    lthd: 0,
    lthdRate: 0,
    branchAcqDate: undefined,
    branchTransferDate: undefined,
    expenses: 0,
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    residenceMonths: undefined,
    lthdHoldingPart: 0,
    lthdResidencePart: 0,
  };

  // settlement: 인가후 분 (§166①2호 가목, LTHD 없음)
  // 신고서 양식 표 표기:
  //   - 양도가액 = transferPrice (실제 입주권 양도가 전체)
  //   - 취득가액 = salePriceTotal (평가액 − 수령청산금 = §166①2호 가목 공제값)
  //   - 필요경비 = postApprovalExpenses
  //   - 양도차익 = postApprovalGain
  const settlementDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: transferPrice,                           // 실제 양도가 전체
    apportionedAcquisition: housingResult.salePriceTotal,         // 평가액 − 수령청산금
    gain: housingResult.postApprovalGain,
    holdingMonths: 0,                                             // LTHD 없음
    holdingDays: undefined,
    lthd: 0,
    lthdRate: 0,
    branchAcqDate: redevelopment.approvalDate,                    // 인가일~양도일
    branchTransferDate: transferDate,
    expenses: redevelopment.postApprovalExpenses ?? 0,
    residenceStartDate: undefined,
    residenceEndDate: undefined,
    residenceMonths: undefined,
    lthdHoldingPart: 0,
    lthdResidencePart: 0,
  };

  const totalGain = preApprovalDetail.gain + settlementDetail.gain; // postApproval=0
  const totalLthd = preApprovalDetail.lthd;                         // postApproval=0, settlement=0
  const taxableIncome = Math.max(0, totalGain - totalLthd);

  return {
    preApproval: preApprovalDetail,
    postApprovalExistingHouse: postApprovalDetail,
    settlement: settlementDetail,
    total: {
      gain: totalGain,
      lthd: totalLthd,
      taxableIncome,
    },
    salePriceTotal: housingResult.salePriceTotal,
    receiveOnlyMode: undefined,
    valuationMeta: {
      method: "estimated_post_disclosure_decree_166_3",
      numerator: redevelopment.housingStdPriceAtAcq,
      // 개산공제 산식 표시 base — 100% PHD가 아니라 엔진이 실제로 쓴 지분 기준시가.
      lumpDeductionBase: computeLumpSumDeductionBase(
        redevelopment.housingStdPriceAtAcq ?? 0,
        input.ownershipRatio,
      ),
      denominator: redevelopment.housingStdPriceAtApproval,
      rationale:
        `§166③ 주택 환산취득가 = 권리가액 ${redevelopment.rightsValue.toLocaleString("ko-KR")}` +
        ` × 취득 당시 주택공시가격 ${(redevelopment.housingStdPriceAtAcq ?? 0).toLocaleString("ko-KR")}` +
        ` ÷ 인가 당시 주택공시가격 ${(redevelopment.housingStdPriceAtApproval ?? 0).toLocaleString("ko-KR")}` +
        ` = ${housingResult.convertedAcquisition.toLocaleString("ko-KR")}` +
        ` / 개산공제 §163⑥ = ${computeLumpSumDeductionBase(redevelopment.housingStdPriceAtAcq ?? 0, input.ownershipRatio).toLocaleString("ko-KR")} × ${lumpRatePct(input.isUnregistered)}` +
        ` = ${housingResult.estimatedDeduction.toLocaleString("ko-KR")}`,
    },
    estimatedLumpDeduction: housingProvisoDirect ? 0 : housingResult.estimatedDeduction,
    ...(housingResult.conversionProviso ? { conversionProvisoComparison: housingResult.conversionProviso } : {}),
    // 입주권 청산금 수령 — 실제 양도차익에서 빠진 산입액은 나목이 안분한 몫이다(`runOriginalMember` 결과 echo와 같은 규약).
    ...(housingResult.carryoverGiftTaxApplied !== undefined
      ? { carryoverGiftTaxApplied: housingDisplayGiftTax, carryoverGiftTaxCap: housingResult.carryoverGiftTaxCap }
      : {}),
    // ── echo 필드 (UI 결과 카드 표시용) ──
    housingContribDetail: {
      convertedAcquisition: housingResult.convertedAcquisition,
      estimatedDeduction: housingResult.estimatedDeduction,
      housingStdPriceAtAcq: redevelopment.housingStdPriceAtAcq ?? 0,
      housingStdPriceAtApproval: redevelopment.housingStdPriceAtApproval ?? 0,
      preApprovalLTHD: housingResult.preApprovalLTHD,
      postApprovalLTHD: 0,
      lthdHoldingStartDate: housingResult.lthdHoldingStartDate,
      lthdHoldingEndDate: housingResult.lthdHoldingEndDate,
    },
  };
}

/**
 * 원조합원 분기 — 종전부동산 취득자 기준 §166 안분 산식.
 *
 * 본 함수는 사례 44~47의 기존 동작을 그대로 캡슐화한 것이며, runRedevelopment 의
 * 본문이 분기 라우팅을 받기 위해 추출되었다 (사례 48 승계조합원 도입 동반 리팩토링).
 * 함수명만 변경, 동작은 100% 동일 — 사례 44~47 회귀 anchor 보존.
 */
export function runOriginalMember(
  input: RedevelopmentOrchestratorInput,
): RedevelopmentResult {
  const { acquisitionDate, transferDate } = input;

  // ─ Step 1: 3분할 양도차익 ─
  // 청산금분 양도일이 다른 해이거나 청산금분을 따로 계산하기로 했으면 이 계산에서 뺀다(`aptSettlementExclusion`).
  const settlementExclusion = aptSettlementExclusion(input.redevelopment, transferDate);
  const rawSplit = computeRedevelopmentSplit(input);
  // §97②2호 단서로 나목을 택했으면 split이 나목을 인가 전 분 실비 자리에 두고 계산했다 — 표시도 같은 값을 읽는다.
  const redevelopment =
    rawSplit.conversionProviso?.chosen === "direct"
      ? { ...input.redevelopment, preApprovalExpenses: rawSplit.conversionProviso.directSide }
      : input.redevelopment;
  const split = settlementExclusion
    ? { ...rawSplit, settlement: { ...rawSplit.settlement, apportionedTransfer: 0, apportionedAcquisition: 0, gain: 0 } }
    : rawSplit;

  // ─ Step 2: 분기별 LTHD 보유기간·율 ─
  const lthd = computeRedevelopmentLthd({
    redevelopment,
    acquisitionDate,
    transferDate,
    isSuccessorRightToMoveIn: input.isSuccessorRightToMoveIn,
    isOneHouseSingle: input.isOneHouseSingle,
    residencePeriodMonths: input.residencePeriodMonths,
    priorHouseResidenceMonths: input.priorHouseResidenceMonths,
    newHouseResidenceMonths: input.newHouseResidenceMonths,
    carriedResidenceMonths: input.carriedResidenceMonths,
  });

  // ─ Step 3: 분기별 LTHD 금액 적용 (묶음 동일 율 — §166⑤2호나목 분배법칙 산술) ─
  //
  // 신고서 양식 표 표시용 메타(branchAcqDate·branchTransferDate·expenses·residence*·lthdHoldingPart·lthdResidencePart)
  // 도 함께 부착. §166⑤ 호별 기산일 정의:
  //   - subject="apt": 인가전·인가후 모두 취득일~신축양도일 (§166⑤2호나목 묶음 동일)
  //                    청산금분 = 인가일~신축양도일 (납부, §166⑤2호가목) 또는 취득일~settlementSaleDate (수령)
  //   - subject="right": 인가전 = 취득일~인가일 (§166⑤1호), 나머지 LTHD 대상 부존재
  const subject = redevelopment.subject;
  const isApt = subject === "apt";
  const isRight = subject === "right";

  // 신고서 표시용 거주기간 분배 — 인가전=prior, 인가후·청산금=new
  // #12 — 토지만 출자한 원조합원은 종전주택이 없어 종전 거주를 표시하지 않는다(LTHD가 신축 거주만 센다 — `computeRedevelopmentLthd`).
  const landNewBuild = isLandContributedNewBuild(redevelopment);
  const priorResStart = landNewBuild ? undefined : redevelopment.priorResidenceStartDate;
  const priorResEnd = landNewBuild ? undefined : redevelopment.priorResidenceEndDate;
  const newResStart = redevelopment.newResidenceStartDate;
  const newResEnd = redevelopment.newResidenceEndDate;
  const newMonths = redevelopment.newHouseResidenceMonths;
  // 배우자 이월과세 — 종전주택 거주에 증여 전 거주를 더해 센다(공제율과 같은 값 · 날짜 칸은 입력한 증여 뒤 입주일 그대로).
  const carriedMonths = isApt ? (input.carriedResidenceMonths ?? 0) : 0;
  const existingMonths = resolveAptResidenceMonths(input) + carriedMonths;
  const priorMonths = landNewBuild ? undefined : carriedMonths > 0 ? existingMonths - (newMonths ?? 0) : redevelopment.priorHouseResidenceMonths;

  // 분기별 LTHD 금액 분리 헬퍼 — total = holdingPart + residencePart (분배법칙 보존)
  function splitLthdAmount(gainAmt: number, branch: typeof lthd.preApproval) {
    if (!branch.applicable || gainAmt <= 0 || branch.rate <= 0) {
      return { total: 0, holdingPart: 0, residencePart: 0 };
    }
    const total = applyLthdToGain(gainAmt, branch.rate);
    const holdingPart = applyLthdToGain(gainAmt, branch.holdingRate);
    const residencePart = total - holdingPart; // 잔여 = 거주분 (정수연산 보존)
    return { total, holdingPart, residencePart };
  }

  // 완공 아파트의 두 분기는 기존건물분양도차익 한 금액이다(§166②1호) — 부호가 다르면 상계한 금액에 공제한다.
  const netBases = isApt
    ? existingBuildingLthdBases(
        { gain: split.preApproval.gain, lthdRate: lthd.preApproval.applicable ? lthd.preApproval.rate : 0 },
        { gain: split.postApprovalExistingHouse.gain, lthdRate: lthd.postApprovalExistingHouse.applicable ? lthd.postApprovalExistingHouse.rate : 0 },
      )
    : undefined;
  const preApprovalLthdAmt = splitLthdAmount(netBases?.pre ?? split.preApproval.gain, lthd.preApproval);
  const postApprovalLthdAmt = splitLthdAmount(netBases?.post ?? split.postApprovalExistingHouse.gain, lthd.postApprovalExistingHouse);
  const settlementLthdAmt = splitLthdAmount(split.settlement.gain, lthd.settlement);

  // 인가전 분 표시용 필요경비 — 청산금 **수령** 분기는 §166①2호 나목 비율로 안분
  // (`apportionPreApprovalExpenses` 주석 참조 · 산식은 `redevelopment-settlement.ts:169`).
  // 납부 분기는 안분이 없어 원액이 그대로 정합이다.
  //
  // 🔴 2026-08-26 정정(E1-05 — **표시 전용**): 종전 게이트는 `isRight &&`가 붙어 있었고
  //    주석도 「완공APT 분기는 안분이 없어」라고 적었다. 그러나 `computeAptReceive`는
  //    완공APT **수령**에도 §166①2호 나목 안분을 그대로 적용한다(§166②2호 준용) —
  //    양도가액·취득가액·양도차익이 모두 축소되는데 필요경비만 원액으로 남아
  //    인가전 분 열이 어긋났다(실측 Δ5,000,000). 주석 자체가 오판의 근거였다.
  // 이월과세 증여세 상당액(한도 적용 후)은 택일 밖의 독립 산입항이라 택일 결과에 더한다(`preApprovalNecessaryExpense` 3번째 인자).
  const preApprovalGiftTax = split.carryoverGiftTaxApplied ?? 0;
  const rawPreApprovalExpenses = preApprovalNecessaryExpense(
    split.estimatedLumpDeduction ?? 0,
    redevelopment.preApprovalExpenses,
    preApprovalGiftTax,
  );
  const preApprovalDisplayExpenses =
    redevelopment.settlementDirection === "receive"
      ? apportionPreApprovalExpenses(
          rawPreApprovalExpenses,
          split.preApproval.apportionedTransfer, // = 평가액 − 청산금 (splitReceive의 분자와 동일)
          redevelopment.rightsValue,
        )
      : rawPreApprovalExpenses;
  // 신고서 필요경비 줄이 증여세 산입분을 따로 보일 수 있게, 표시 필요경비와 같은 비율로 안분한 값을 분기에 싣는다.
  const preApprovalDisplayGiftTax =
    preApprovalGiftTax > 0 && redevelopment.settlementDirection === "receive"
      ? apportionPreApprovalExpenses(preApprovalGiftTax, split.preApproval.apportionedTransfer, redevelopment.rightsValue)
      : preApprovalGiftTax;

  /**
   * 인가전 필요경비의 **청산금분 몫** (2026-08-27 · 완공APT 수령 전용).
   *
   * 나목이 `×(평가액−청산금)÷평가액`만 부담하므로 나머지는 **청산금 분할양도**의 필요경비다
   * (엔진 차감은 `redevelopment-split.ts` `computeAptReceive`가 이미 한다 — 여기는 **표시**).
   * **잔액으로 구한다** — 비율을 다시 곱하면 floor 때문에 엔진과 1원 갈릴 수 있다.
   *
   * ⚠️ 입주권(`isRight`)의 settlement은 §166①2호 **가목**(인가후 분)이라 이 축이 아니다.
   */
  const settlementPreExpenseShare = settlementExclusion
    ? 0
    : redevelopment.receiveOnlyMode === true && split.receiveOnlyExpenseShare !== undefined
      ? split.receiveOnlyExpenseShare
      : !isRight && redevelopment.settlementDirection === "receive"
        ? rawPreApprovalExpenses - preApprovalDisplayExpenses
        : 0;

  /**
   * 인가후 필요경비 **표시 몫** — 엔진이 한 번만 차감한 금액을 열에 나눠 붙인다.
   *
   * 🔴 2026-08-26 신설(E1-06 — **표시 전용**): 종전에는 인가후 기존주택분과 청산금분에
   *    **각각 원액**이 붙어 신고서 필요경비 열 합계가 정확히 2배가 됐다(실측 9,000,000 → 18,000,000).
   *
   * 분기별로 「엔진이 어디서 차감했는가」가 다르다 — 그 자리에만 붙인다:
   *
   * | 분기 | 차감 위치 | 표시 |
   * |---|---|---|
   * | 완공APT + 납부 | `splitAptPay` 이전 인가후양도차익에서 1회 → 평가액:청산금 비율로 갈림 | 같은 비율로 안분 |
   * | 완공APT + 수령 | `computeAptReceive`의 인가후 기존주택분에서만 | 기존주택분 전액 · 청산금분 0 |
   * | 완공APT + 수령(단독신고) | 인가전 필요경비와 합쳐 안분(`receiveOnlyExpenseShare` · 집행기준 100-166-10) | 양쪽 0(청산금분은 위 몫으로 표시) |
   * | 입주권 (납부·수령) | 청산금분(§166①1호·①2호 가목)에서 1회 | 청산금분 전액 (종전과 동일) |
   */
  const rawPostApprovalExpenses = redevelopment.postApprovalExpenses ?? 0;
  const postApprovalExpenseShare = ((): { existingHouse: number; settlement: number } => {
    if (!isApt) return { existingHouse: 0, settlement: rawPostApprovalExpenses };
    if (redevelopment.receiveOnlyMode === true) return { existingHouse: 0, settlement: 0 };
    if (redevelopment.settlementDirection === "receive") {
      return { existingHouse: rawPostApprovalExpenses, settlement: 0 };
    }
    // §166②1호 — 분양가 = 평가액 + 납부청산금. floor 잔차는 청산금분이 흡수한다
    // (`splitAptPay`의 양도차익 분할과 같은 규약 — memory `feedback_floor_residual_absorption`).
    const salePriceTotal = redevelopment.rightsValue + redevelopment.settlementAmount;
    if (salePriceTotal <= 0) return { existingHouse: rawPostApprovalExpenses, settlement: 0 };
    /*
     * 기존주택분 몫 = 그 열의 양도가액 − 취득가액 − 양도차익(잔액). 양도가액·양도차익이 각각 절사돼 비율을 따로 곱하면
     * 열 산식이 1원 어긋났다(평가 3억·청산 5천만·양도 4.2억·인가후 4백만: 3,428,571 ↔ 산식 3,428,572 — 2026-11-12 실측).
     * 청산금분은 원액에서 뺀 나머지라 두 몫의 합은 원액 그대로다. 잔액이 범위를 벗어나면(엔진 밖 보정) 종전 비율 몫을 쓴다.
     */
    const ex = split.postApprovalExistingHouse;
    const residual = ex.apportionedTransfer - ex.apportionedAcquisition - ex.gain;
    const existingHouse =
      residual >= 0 && residual <= rawPostApprovalExpenses
        ? residual
        : safeMultiplyThenDivide(rawPostApprovalExpenses, redevelopment.rightsValue, salePriceTotal);
    return { existingHouse, settlement: rawPostApprovalExpenses - existingHouse };
  })();

  const preApprovalDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: split.preApproval.apportionedTransfer,
    apportionedAcquisition: split.preApproval.apportionedAcquisition,
    gain: split.preApproval.gain,
    holdingMonths: lthd.preApproval.holdingMonths,
    holdingDays: lthd.preApproval.holdingDays,
    lthd: preApprovalLthdAmt.total,
    ...(netBases && split.preApproval.gain > 0 ? { lthdBaseGain: netBases.pre } : {}),
    lthdRate: lthd.preApproval.applicable ? lthd.preApproval.rate : 0,
    ...(lthd.preApproval.rateBasis ? { lthdRateBasis: lthd.preApproval.rateBasis } : {}),
    ...(lthd.preApproval.holdingOnlyTable2 ? { lthdHoldingOnlyTable2: true as const } : {}),
    branchAcqDate: acquisitionDate,
    branchTransferDate: isRight ? redevelopment.approvalDate : transferDate,
    expenses: preApprovalDisplayExpenses,
    ...(preApprovalDisplayGiftTax > 0 ? { carryoverGiftTaxExpense: preApprovalDisplayGiftTax } : {}),
    residenceStartDate: priorResStart,
    residenceEndDate: priorResEnd,
    residenceMonths: priorMonths,
    lthdHoldingPart: preApprovalLthdAmt.holdingPart,
    lthdResidencePart: preApprovalLthdAmt.residencePart,
  };

  // 인가후 기존건물분 거주기간 — §154⑧ 통산 (prior + new)
  // 표시용 거주월수만 통산 적용. 입주일·퇴거일은 종전·신축 어느 한쪽도 단독 대표값이 아니므로 미부착.
  const postApprovalResidenceMonths =
    priorMonths !== undefined || newMonths !== undefined
      ? (priorMonths ?? 0) + (newMonths ?? 0)
      : undefined;

  const postApprovalDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: split.postApprovalExistingHouse.apportionedTransfer,
    apportionedAcquisition: split.postApprovalExistingHouse.apportionedAcquisition,
    gain: split.postApprovalExistingHouse.gain,
    holdingMonths: lthd.postApprovalExistingHouse.holdingMonths,
    holdingDays: lthd.postApprovalExistingHouse.holdingDays,
    lthd: postApprovalLthdAmt.total,
    ...(netBases && split.postApprovalExistingHouse.gain > 0 ? { lthdBaseGain: netBases.post } : {}),
    lthdRate: lthd.postApprovalExistingHouse.applicable
      ? lthd.postApprovalExistingHouse.rate
      : 0,
    ...(lthd.postApprovalExistingHouse.rateBasis ? { lthdRateBasis: lthd.postApprovalExistingHouse.rateBasis } : {}),
    ...(lthd.postApprovalExistingHouse.holdingOnlyTable2 ? { lthdHoldingOnlyTable2: true as const } : {}),
    branchAcqDate: isApt ? acquisitionDate : undefined,
    branchTransferDate: isApt ? transferDate : undefined,
    expenses: postApprovalExpenseShare.existingHouse,
    // 인가후 분 입주일 = 종전주택 입주일 (없으면 신축주택 입주일 fallback)
    // 인가후 분 퇴거일 = 신축주택 퇴거일 (없으면 종전주택 퇴거일 fallback)
    // §154⑧ 통산 거주 — 가장 이른 입주~가장 늦은 퇴거 구간 표시.
    residenceStartDate: isApt ? (priorResStart || newResStart) : undefined,
    residenceEndDate: isApt ? (newResEnd || priorResEnd) : undefined,
    residenceMonths: isApt ? postApprovalResidenceMonths : undefined,
    lthdHoldingPart: postApprovalLthdAmt.holdingPart,
    lthdResidencePart: postApprovalLthdAmt.residencePart,
  };

  // 청산금분 기산일
  //   - 완공APT(isApt): 납부=인가일~양도일(토지만 출자한 원조합원의 표2는 사용승인일~양도일 — `lthd.settlement.holdingStartDate`), 수령=취득일~settlementSaleDate
  //   - 입주권(isRight): 인가일~양도일 (납부·수령 공통)
  //
  // 입주권은 종전에 `isApt ? ... : undefined`라 일자가 비어 신고서 인가후 분 열의
  // 취득일자·양도일자가 "-"로 표시됐다(2026-08-13 제보 — 실가 모드에서 노출).
  // 환산 경로는 이미 인가일~양도일을 넣고 있어(`:293·294`, `:457·458`) 같은 값으로 맞춘다.
  // §166①2호 가목의 인가후 분은 인가일 이후 기간이다(LTHD 미적용은 §95② 본문 괄호 — 일자 표시와 별개).
  const settlementAcqDate = isApt
    ? redevelopment.settlementDirection === "pay"
      ? (lthd.settlement.holdingStartDate ?? redevelopment.approvalDate)
      : acquisitionDate
    : isRight
      ? redevelopment.approvalDate
      : undefined;
  const settlementTransferDate = isApt
    ? redevelopment.settlementDirection === "pay"
      ? transferDate
      : (redevelopment.settlementSaleDate ?? transferDate)
    : isRight
      ? transferDate
      : undefined;

  const settlementDetail: RedevelopmentBranchDetail = {
    apportionedTransfer: split.settlement.apportionedTransfer,
    apportionedAcquisition: split.settlement.apportionedAcquisition,
    gain: split.settlement.gain,
    holdingMonths: lthd.settlement.holdingMonths,
    holdingDays: lthd.settlement.holdingDays,
    lthd: settlementLthdAmt.total,
    lthdRate: lthd.settlement.applicable ? lthd.settlement.rate : 0,
    ...(lthd.settlement.rateBasis ? { lthdRateBasis: lthd.settlement.rateBasis } : {}),
    ...(lthd.settlement.holdingOnlyTable2 ? { lthdHoldingOnlyTable2: true as const } : {}),
    branchAcqDate: settlementAcqDate,
    branchTransferDate: settlementTransferDate,
    // §166①2호 가목(입주권): 인가후 분 필요경비 전액 · 완공APT는 위 `postApprovalExpenseShare` 참조.
    // 완공APT 수령은 여기에 **인가전 필요경비의 청산금분 몫**이 더해진다(분할양도의 필요경비).
    expenses: postApprovalExpenseShare.settlement + settlementPreExpenseShare,
    residenceStartDate: isApt ? newResStart : undefined,
    residenceEndDate: isApt ? newResEnd : undefined,
    residenceMonths: isApt ? newMonths : undefined,
    lthdHoldingPart: settlementLthdAmt.holdingPart,
    lthdResidencePart: settlementLthdAmt.residencePart,
  };

  // ─ Step 4: 합계 ─
  const totalGain = preApprovalDetail.gain + postApprovalDetail.gain + settlementDetail.gain;
  const totalLthd = preApprovalDetail.lthd + postApprovalDetail.lthd + settlementDetail.lthd;
  const taxableIncome = Math.max(0, totalGain - totalLthd);

  return {
    preApproval: preApprovalDetail,
    postApprovalExistingHouse: postApprovalDetail,
    settlement: settlementDetail,
    total: {
      gain: totalGain,
      lthd: totalLthd,
      taxableIncome,
    },
    salePriceTotal: split.salePriceTotal,
    receiveOnlyMode: redevelopment.receiveOnlyMode === true ? true : undefined,
    ...(carriedMonths > 0 ? { carriedResidence: { months: carriedMonths, existingMonths } } : {}),
    ...(settlementExclusion ? { settlementOtherYearExcluded: true as const } : {}),
    ...(settlementExclusion === "separate" ? { settlementSeparateExcluded: true as const } : {}),
    ...(split.receiveOnlyProvisoComparison ? { receiveOnlyProvisoComparison: split.receiveOnlyProvisoComparison } : {}),
    ...(split.conversionProviso ? { conversionProvisoComparison: split.conversionProviso } : {}),
    // 완공APT 양도 + 청산금 **수령** 동시신고에서만 청산금이 폼 양도가액과 **별개의 대가**다.
    // 표시 계층의 합계 양도가액·역산 취득가액이 이것을 더해야 신고 단위와 일치한다.
    // (납부는 취득원가 · receiveOnly는 폼 양도가액이 이미 청산금 · 입주권은 settlement가 양도가액)
    settlementSeparateConsideration:
      isApt &&
      redevelopment.settlementDirection === "receive" &&
      redevelopment.receiveOnlyMode !== true &&
      !settlementExclusion
        ? settlementDetail.apportionedTransfer
        : undefined,
    valuationMeta: split.valuationMeta,
    estimatedLumpDeduction: split.estimatedLumpDeduction,
    // 실제 양도차익에서 빠진 증여세 산입액 — 입주권 청산금 수령은 §166①2호 나목이 인가 전 분만 안분해 차감하고 나머지는 어느 분기에서도 차감하지 않는다
    // (인가 전 필요경비의 다른 항목과 같은 규약). 완공 아파트 수령은 나머지를 청산금 분할양도 분에서 차감해 전액이다.
    ...(split.carryoverGiftTaxApplied !== undefined
      ? {
          carryoverGiftTaxApplied: isRight && redevelopment.settlementDirection === "receive" ? preApprovalDisplayGiftTax : split.carryoverGiftTaxApplied,
          carryoverGiftTaxCap: split.carryoverGiftTaxCap,
        }
      : {}),
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Re-export 편의용
// ──────────────────────────────────────────────────────────────────────────────

// 분기 활성 판정·finalize emit 빌더는 `redevelopment-dispatch.ts`로 분리됐다(2026-08-23, 800줄 정책).
// 기존 import 경로를 유지하기 위해 여기서 re-export한다.
export type { RedevelopmentLthdEmitLine } from "./redevelopment-dispatch";

export type { RedevelopmentResult, RedevelopmentBranchDetail } from "./types/transfer-redevelopment.types";
export { computeRedevelopmentValuation } from "./redevelopment-valuation";
export { computeRedevelopmentSplit } from "./redevelopment-split";
export { computeRedevelopmentLthd } from "./redevelopment-lthd";
export { computeSalePriceTotal, computeSettlementPreview } from "./redevelopment-settlement";

