/**
 * 비상장 보충평가 — **한쪽 시점만** 산출하는 경로 모음
 *
 * `stock-valuation-unlisted.ts`가 800줄 정책을 넘겨 분리했다.
 * 이음매는 **산출 범위**다 — 본체 `calcUnlistedValuation`은 양도·취득 **양측**을 함께
 * 평가하고 환산까지 마치지만, 여기 셋은 한쪽만 낸다:
 *   · `calcTransferStdPriceForFaceValue` — 액면가(§99①4 후단) 경로의 **양도**기준시가(분모)
 *   · `calcFaceValueTransferEstimated`    — 그 분모로 환산취득가만 계산
 *   · `calcAcquisitionStdPerShareSupplementary` — [C-1] 취득일 거래정지의 **취득**측(분자)
 *
 * 연혁 게이팅·가중평균·80% 하한은 전부 `valuation-165-4-basis.ts` 정본에 위임한다.
 * import 경로 호환을 위해 본체 파일이 이 셋을 재수출한다.
 */

import type { StockTransferInput } from "./types/stock-transfer.types";
import type { StockTransferResult } from "./types/stock-transfer.types";
import { isSection165_4_1ReversalCorp } from "./section165-4-reversal-corp";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { resolveNetAssetOnlyBasis, netAssetOnlyRuleRef } from "./net-asset-only-basis";
import {
  calcSection165_4Value,
  calcNetAssetOnlyValue,
} from "./valuation-165-4-basis";
import { zeroFlooredSection165_4Inputs } from "./valuation-165-4-basis";
import { getValuationWeights } from "./valuation-165-4-basis";

// ============================================================
// 비상장 장부분실 액면가 취득가 + 환산취득가 분리 헬퍼
// ============================================================

/**
 * 비상장 장부분실 액면가 환산취득가
 *
 * §99①4: 장부분실 시 취득기준시가 = 액면가
 * 환산취득가 = 양도가 × (액면가 / 양도기준시가)
 *
 * 양도기준시가 = calcUnlistedValuation()에서 반환된 transferStdPricePerShare
 *
 * 사례 49 anchor:
 *   양도가 = 6,000,000,000
 *   액면가 = 12,500
 *   양도기준시가 = 160,000 (80% 하한 적용 후)
 *   → 환산취득가 = 6,000,000,000 × 12,500 / 160,000 = 468,750,000
 */
export function calcFaceValueTransferEstimated(
  transferPrice: number,
  faceValuePerShare: number,
  transferStdPricePerShare: number,
): number {
  if (transferStdPricePerShare <= 0) return 0;
  const numerator = BigInt(transferPrice) * BigInt(faceValuePerShare);
  const denominator = BigInt(transferStdPricePerShare);
  return Number(numerator / denominator);
}

/**
 * 비상장 장부분실 시 양도기준시가 계산
 * (액면가는 취득기준시가 — 양도기준시가는 별도 보충 평가 필요)
 *
 * 사례 49: isHeavyRealEstateForValuation=false, niPerShare=30,000, naPerShare=200,000
 * weighted = 30,000×3/5 + 200,000×2/5 = 98,000
 * floor80  = 200,000×0.80 = 160,000
 * → max(98,000, 160,000) = 160,000 (80% 하한 발동)
 */
export function calcTransferStdPriceForFaceValue(
  input: StockTransferInput,
): { perShare: number; weightedRaw: number; netAssetFloorApplied: boolean; netAssetFloorValue?: number } {
  const { transferDate } = input;
  // §165④1호 괄호(2:3) 대상 법인 — 양측 경로와 같은 leaf(S-1c-2)
  const isHeavyRealEstateForValuation = isSection165_4_1ReversalCorp(input);
  const transferNi = input.transferYearNetIncomePerShare ?? 0;
  const transferNa = input.transferYearNetAssetPerShare ?? 0;

  /**
   * 순자산 단독 평가 4사유(§165④3 가~라목) — MAIN 경로(`calcUnlistedValuation`)와
   * C-1 경로(`calcAcquisitionStdPerShareSupplementary`)는 모두 처리하는데 여기만 빠져 있었다.
   * 같은 조문의 같은 규율이므로 경로에 따라 갈릴 이유가 없다.
   * 단독 평가에서는 가중평균도 80% 하한도 개입하지 않는다(순자산 그 자체가 평가액이다).
   *
   * ⚠️ 이 분기는 PR #1350이 넣은 것이고, 이 파일은 PR #1351이 800줄 정책으로 본체에서
   *    떼어낸 것이라 머지 시 조용히 소실됐다. anchor AP-FV-4가 잡았다.
   */
  // §165⑧1호 후단(라목)도 같은 단독이다 — 근거는 `resolveNetAssetOnlyBasis` 하나. 양도 당시 평가라 양도 사유.
  if (resolveNetAssetOnlyBasis(input, "transfer")) {
    const perShare = calcNetAssetOnlyValue(transferNa, transferDate);
    return { perShare, weightedRaw: transferNa, netAssetFloorApplied: false };
  }

  // 가중평균·연혁·80% 하한·0 하한 — §165④ 정본(종전 인라인 사본은 0 하한이 빠졌다 · anchor ZM-8)
  const evaluated = calcSection165_4Value(transferNi, transferNa, isHeavyRealEstateForValuation, transferDate);
  const { value: perShare, weightedRaw } = evaluated;
  return evaluated.floorApplied
    ? { perShare, weightedRaw, netAssetFloorApplied: true, netAssetFloorValue: perShare }
    : { perShare, weightedRaw, netAssetFloorApplied: false };
}

// ============================================================
// [C-1] 취득일 거래정지 — 취득시 1주당 보충평가 단독 산출
// ============================================================

export interface AcquisitionSideSupplementaryResult {
  /** 취득시 1주당 보충평가액 (floor) — §165④1 단서 80% 하한 적용 후 */
  perShare: number;
  /** floor 전 가중평균 raw (NA 단독 시 NA 그대로) */
  weightedRaw: number;
  /** §165④1 단서 80% 하한이 발동했는지 — 호출부가 결과뷰·신고서에 그대로 싣는다 */
  floorApplied: boolean;
  /** 비타입 문자열 규칙 (호출부 warnings로 전달 — calcUnlistedValuation 호출부 패턴) */
  appliedRules: string[];
  warnings: string[];
}

/**
 * [C-1] 취득시 1주당 §165④ 보충평가 단독 산출 (취득일 거래정지 전용)
 *
 * 소령 §165③ 후문 "양도일ㆍ취득일 이전 1개월" — 취득일 이전 1개월 거래정지·관리종목 시
 * 취득시 기준시가만 §99①4 → §165④ 보충 평가로 대체 (양도시는 1개월 종가평균 유지).
 * §165⑤ 비적용 판정(계산식이 상장일 기반 취득 후 상장 전제).
 *
 * - 가중치 연혁: getValuationWeights(transferDate) — 양측 경로(calcUnlistedValuation)와 동일 (양도시점 과세)
 * - 취득 당시 사유(`acquisitionNetAssetOnlyReason`) 시 취득연도 NA 단독 (§165④3 — 평가 시점의 사실, 계획서 §14)
 * - isHeavyRealEstateForValuation 시 2:3 반전 (§165④1 괄호)
 * - **80% 하한 적용** (§165④1 단서) — 공용 정본 `calcSection165_4Value` 위임
 *
 * 🔑 종전에는 이 경로만 하한을 걸지 않았고, 근거로 「양측 경로 분자 관행」을 적었다.
 *    그 양측 경로(`calcUnlistedValuation`)는 이미 취득측에도 하한을 걸도록 정정됐고(#1150),
 *    인용된 줄 번호는 전혀 다른 코드를 가리키고 있었다 — **stale 자기참조**였다.
 *    §165③ 후문은 분자만 §165④로 대체하도록 명령하므로 그 1호 **단서까지 함께** 딸려온다.
 *    하한은 값을 **올리는** 장치라, 여기서만 빼면 분자가 낮아져
 *    환산취득가 과소 → 세액 과대로 한쪽으로만 찌그러진다.
 */
export function calcAcquisitionStdPerShareSupplementary(
  input: StockTransferInput,
): AcquisitionSideSupplementaryResult {
  const { transferDate } = input;
  // §165④1호 괄호(2:3) 대상 법인 — 양측 경로와 같은 leaf(S-1c-2)
  const isHeavyRealEstateForValuation = isSection165_4_1ReversalCorp(input);
  const netAssetOnlyBasis = resolveNetAssetOnlyBasis(input, "acquisition");
  const acquisitionNi = input.acquisitionYearNetIncomePerShare ?? 0;
  const acquisitionNa = input.acquisitionYearNetAssetPerShare ?? 0;

  const warnings: string[] = [];
  const appliedRules: string[] = [
    STOCK.ENFORCEMENT_DECREE_165_3_TRADING_HALT,
  ];

  // 순자산 단독 — §165④3 가~라목 4사유 + §165⑧1호 후단(라목 주식등). 취득측 NA 단독
  if (netAssetOnlyBasis) {
    appliedRules.push(netAssetOnlyRuleRef(netAssetOnlyBasis));
    // §165④3호는 「제1호 각 목 외의 부분에도 불구하고」라 1호 단서(하한)도 함께 비껴간다.
    return {
      perShare: calcNetAssetOnlyValue(acquisitionNa, transferDate),
      weightedRaw: acquisitionNa,
      floorApplied: false,
      appliedRules,
      warnings,
    };
  }

  // 가중평균 + §165④1 단서 — 공용 정본에 위임 (연혁 분기·부동산과다보유 반전·하한 일괄)
  const evaluated = calcSection165_4Value(
    acquisitionNi,
    acquisitionNa,
    isHeavyRealEstateForValuation === true,
    transferDate,
  );
  appliedRules.push(STOCK.ENFORCEMENT_DECREE_165_4_1_WEIGHTED_AVG);
  // max 산식(2007.2.27. 이전 양도)에는 가중치가 없어 반전도 없다.
  if (isHeavyRealEstateForValuation && evaluated.model === "weighted") {
    appliedRules.push("부동산과다보유가중치반전");
  }
  if (evaluated.floorApplied) {
    appliedRules.push("80%하한(취득기준시가)");
    appliedRules.push(STOCK.ENFORCEMENT_DECREE_165_4_1_FLOOR_80);
  }

  if (evaluated.value <= 0) {
    warnings.push("취득시 보충평가액이 0 이하 — 취득연도 순손익·순자산가치를 확인하세요");
  }

  return {
    perShare: evaluated.value,
    weightedRaw: evaluated.weightedRaw,
    floorApplied: evaluated.floorApplied,
    appliedRules,
    warnings,
  };
}

/**
 * [표시 전용 echo] 취득일 거래정지(`halt_acquisition_conversion`) 결과 카드 산식 — 본체(stock-acquisition-basis)와
 * 비과세 정보용(exempt-informational-acquisition) 두 분기가 이 함수 하나를 spread한다(U-34).
 *
 * - `acquisitionNetAssetFloorApplied` — 이 분기의 80% 하한은 **취득**기준시가 쪽이다.
 * - `niPerShare`·`naPerShare` — 가중평균에 실제로 들어간 0 하한 적용 후 값(적힌 숫자로 계산하면 `weightedAvgPerShare`).
 */
export function haltAcquisitionValuationEcho(
  input: StockTransferInput,
  acqSide: AcquisitionSideSupplementaryResult,
): Pick<
  NonNullable<StockTransferResult["valuationDetail"]>,
  | "acquisitionNetAssetFloorApplied"
  | "weightedAvgPerShare"
  | "niPerShare"
  | "naPerShare"
  | "isHeavyRE"
  | "section165_4Model"
  | "acquisitionNetAssetOnlyReason"
> {
  const floored = zeroFlooredSection165_4Inputs(
    input.acquisitionYearNetIncomePerShare ?? 0,
    input.acquisitionYearNetAssetPerShare ?? 0,
    input.transferDate,
  );
  return {
    acquisitionNetAssetFloorApplied: acqSide.floorApplied,
    weightedAvgPerShare: Math.floor(acqSide.weightedRaw),
    niPerShare: floored.netIncomeValue,
    naPerShare: floored.netAssetValue,
    isHeavyRE: isSection165_4_1ReversalCorp(input),
    section165_4Model: getValuationWeights(input.transferDate).model,
    // 결과뷰가 «순자산 단독» 산식을 고르는 신호 — 엔진 분기와 같은 근거(라목 후단 포함). 취득 당시 평가뿐이다
    acquisitionNetAssetOnlyReason: resolveNetAssetOnlyBasis(input, "acquisition"),
  };
}

// ============================================================
// 양도일만 거래정지 — 분모만 보충평가 (영 §165③·⑤)
// ============================================================

export interface HaltTransferOnlyConversion {
  acquisitionPrice: number;
  estimatedBase: number;
  valuationDetail: NonNullable<StockTransferResult["valuationDetail"]>;
  warnings: string[];
}

/**
 * 환산취득가 = 양도가 × 취득일 1개월 종가평균 ÷ 양도 당시 §165④ 보충평가액.
 * 취득 당시에는 §165③ 주식이 아니므로 기준시가는 법 §99①3 그대로다(이월과세면 증여자 취득 당시 값).
 * 본체(`stock-acquisition-basis`)와 비과세 참고(`exempt-informational-acquisition`)가 함께 쓴다.
 */
export function calcHaltTransferOnlyConversion(
  input: StockTransferInput,
  transferPrice: number,
): HaltTransferOnlyConversion {
  const transfer = calcTransferStdPriceForFaceValue(input);
  const acqStd = input.acquisitionStdPriceOverridePerShare ?? Math.floor(input.acquisitionDatePriceAvg1Month ?? 0);
  const computable = acqStd > 0 && transfer.perShare > 0;
  const warnings: string[] = [];
  if (acqStd <= 0) warnings.push("취득일 이전 1개월 종가평균이 0 이하 — 환산취득가 산출 불가");
  if (transfer.perShare <= 0) {
    warnings.push("양도 당시 보충평가액이 0 이하 — 양도연도 순손익·순자산가치를 확인하세요");
  }
  // 두 시점의 평가방법이 달라 §165⑨·소칙 §81④를 준용하는지 확인되지 않았다 — 보정하지 않고 알리기만 한다.
  if (computable && acqStd === transfer.perShare) {
    warnings.push(
      "§165⑨ — 양도·취득 기준시가가 같습니다. 두 시점의 평가방법이 다른 경우의 §165⑨·소칙 §81④ 적용은 확인 필요라 보정하지 않았습니다.",
    );
  }
  const estimatedBase = computable ? acqStd * input.shareCount : 0;
  const floored = zeroFlooredSection165_4Inputs(
    input.transferYearNetIncomePerShare ?? 0,
    input.transferYearNetAssetPerShare ?? 0,
    input.transferDate,
  );
  return {
    // 총액 1회 절사(BigInt) — 취득일 거래정지 분기와 같은 방식
    acquisitionPrice: computable
      ? Number((BigInt(transferPrice) * BigInt(acqStd)) / BigInt(transfer.perShare))
      : 0,
    estimatedBase,
    valuationDetail: {
      method: "halt_transfer_conversion",
      netAssetFloorApplied: transfer.netAssetFloorApplied,
      netAssetFloorValue: transfer.netAssetFloorValue,
      finalPerShareValue: transfer.perShare,
      weightedAvgPerShare: Math.floor(transfer.weightedRaw),
      niPerShare: floored.netIncomeValue,
      naPerShare: floored.netAssetValue,
      isHeavyRE: isSection165_4_1ReversalCorp(input),
      section165_4Model: getValuationWeights(input.transferDate).model,
      netAssetOnlyReason: resolveNetAssetOnlyBasis(input, "transfer"),
      acquisitionStdPriceTotal: estimatedBase,
      // 신고서 12-1·12-2 — 환산이 성립한 때만
      ...(computable ? { conversionAcqStdPerShare: acqStd, conversionTransferStd: transfer.perShare } : {}),
    },
    warnings,
  };
}
