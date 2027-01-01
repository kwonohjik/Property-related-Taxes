/**
 * 주식 양도소득세 — 비상장주식 보충적 평가 모듈 (PR-2 완전 구현)
 *
 * 소득세법 시행령 §165④1:
 *   가중평균 = (1주당 순손익가치 × 3 + 1주당 순자산가치 × 2) ÷ 5
 *   단서: 가중평균 < 순자산가치 × 80% 시 → max(가중평균, 순자산가치 × 80%)
 *
 * 시행령 §165④3 가~라목: 순자산가치 단독 평가 (80% 하한 미적용)
 * 시행령 §165⑤: 부동산과다보유법인 가중치 반전 (순손익 2/5 + 순자산 3/5)
 *
 * 입력값 규약 (PR-2 정정 확정):
 *   netIncomePerShare = 1주당 순손익가치 (= 1주당 순손익액 ÷ 10% 이미 반영한 값)
 *   netAssetPerShare  = 1주당 순자산가치
 *   → 엔진에서 ÷10% 재적용 금지 (PR-1 인계 사항 정정)
 *
 * 시기별 평가 연혁 — 정본은 `valuation-165-4-basis.ts` `getValuationWeights`(시행본 MST·부칙 근거 포함).
 *   80% 하한은 **2018.4.1. 이후 양도**부터다(대통령령 제28637호 부칙). 2000.4.3.~2007.2.27. 양도는 max(순손익가치,
 *   순자산가치)이고, 2000.4.2. 이전은 ⑧·⑫가 막는다(S-1c-3 2단계 — 계획서 §11).
 *
 * ※ 취득 후 상장 환산비율 계산(분자·분모)에는 80% 하한 미적용
 *    (환산비율 분자·분모는 stock-valuation-post-listing.ts에서 처리)
 */

import type { StockTransferInput } from "./types/stock-transfer.types";
import { isSection165_4_1ReversalCorp } from "./section165-4-reversal-corp";
import {
  resolveNetAssetOnlyBasis,
  netAssetOnlyRuleRef,
  type NetAssetOnlyBasis,
} from "./net-asset-only-basis";
import {
  STOCK,
} from "@/lib/tax-engine/legal-codes/stock";
import { calcAccrualMonths, apply81_4Accrual } from "./apply-81-4-accrual";
import { isBeyondSameBizYear } from "./apply-81-4-accrual";
import { beyondSameBizYearWarning } from "./apply-81-4-accrual";
// §165④ 가중치·80% 하한 연혁은 §165⑤(취득후상장)·validate·UI 프리뷰와 **공용 정본**이다.
// 여기에 사본을 두면 같은 조문이 두 곳에서 갈린다. [[feedback_ui_engine_dual_truth_avoidance]]
import {
  getValuationWeights,
  calcSection165_4Value,
  calcNetAssetOnlyValue,
} from "./valuation-165-4-basis";

// ============================================================
// 평가 결과 타입
// ============================================================

export interface UnlistedValuationResult {
  /** 1주당 최종 평가액 (80% 하한 적용 후) */
  perShareValue: number;
  /** 취득기준시가 총액 (개산공제 계산 기준) */
  acquisitionStdPriceTotal: number;
  /** 환산취득가 총액 = 양도가 × (취득기준시가 / 양도기준시가) */
  totalAcquisitionPrice: number;
  /**
   * 환산(영 §176의2②1호) echo — 실제로 나눈 분자(취득 당시 1주당 기준시가)·분모(보정·하한 후 양도 당시 1주당 기준시가).
   * 환산이 성립한 분기에서만 실린다(신고서 12-1·12-2 — RO2612 r2-misc-output-04). 산식은 바꾸지 않는다.
   */
  conversionAcqStdPerShare?: number;
  conversionTransferStd?: number;
  /** 평가 방법 — [사례 49] "acq_face_value_only" 추가 (취득만 액면가 + 양도 §165④) */
  method: "weighted_avg" | "net_asset_only" | "face_value" | "acq_face_value_only";
  /**
   * [사례 49 — DR-1·M-2] 80% 하한 적용 후 양도기준시가 (환산 분모·UI 표시용).
   *   분자(액면가)는 input.acqFaceValuePerShare에서 그대로 조회.
   *   E-5 정정: float ratio 필드 제거 — 분자·분모 분리.
   */
  transferStdPriceAfterFloor?: number;
  /** 80% 하한 적용 여부 (§165④1 단서) — **양도**기준시가 */
  netAssetFloorApplied: boolean;
  /** 80% 하한값 (netAssetFloorApplied=true 시) */
  netAssetFloorValue?: number;
  /**
   * 80% 하한 적용 여부 — **취득**기준시가 (2026-08-09 신설).
   *
   * 양도측(`netAssetFloorApplied`)과 **독립적으로** 발동한다. 취득연도는 저수익이었으나
   * 양도연도는 수익이 났다면 취득측만 참이 된다. 표시 계층이 「하한 발동」을 양도측만 보고
   * 판단하면 그 경우를 놓친다.
   */
  acquisitionNetAssetFloorApplied?: boolean;
  /** 1주당 가중평균값 (floor 전) */
  weightedAvgRaw?: number;
  /** 1주당 순손익가치 */
  netIncomeValue?: number;
  /** 1주당 순자산가치 */
  netAssetValue?: number;
  /** **양도 당시** 평가의 순자산 단독 근거 — §165④3 사유 또는 §165⑧1호 후단(라목). `resolveNetAssetOnlyBasis` */
  netAssetOnlyReason?: NetAssetOnlyBasis;
  /** **취득 당시** 평가의 순자산 단독 근거 (계획서 `stock-165-4-valuation-followups.plan.md` §14) */
  acquisitionNetAssetOnlyReason?: NetAssetOnlyBasis;
  /**
   * [B-4 §165⑨ 본체] 양도·취득 기준시가 동일 → §81④ 1호 월할 보정 발동 시 echo (미발동 undefined).
   */
  section1659Detail?: {
    prior: number;
    prePrior: number;
    holdingMonths: number;
    priorBizYearMonths: number;
    adjusted: number;
  };
  warnings: string[];
  appliedRules: string[];
}

// ============================================================
// 시기별 평가 연혁 — 양도일 기준 (§165④ 개정 이력)
// ============================================================

// 연혁 게이트(`getValuationWeights`)는 `valuation-165-4-basis.ts`로 이관했다 — §165⑤ 경로와
// 공용이다. 사본을 되살리지 말 것.

// 가중평균 산식(`calcWeightedAvgPerShare`)은 `valuation-165-4-basis.ts` 정본을 쓴다 — 사본 금지.

/**
 * **한쪽 시점만** 내는 경로 셋은 `stock-valuation-unlisted-single-side.ts`로 나갔다(800줄 정책).
 * 기존 import 경로를 깨지 않도록 여기서 재수출한다.
 */
export {
  calcFaceValueTransferEstimated,
  calcTransferStdPriceForFaceValue,
  calcAcquisitionStdPerShareSupplementary,
} from "./stock-valuation-unlisted-single-side";
export type { AcquisitionSideSupplementaryResult } from "./stock-valuation-unlisted-single-side";

// ============================================================
// §165⑨ 월할 보정 — 가중평균·순자산 단독 **공용**
// ============================================================

interface Section165_9Applied {
  /** 보정 후 양도기준시가 (분모) — 미발동 시 입력 그대로 */
  appliedTransferStd: number;
  section1659Detail?: UnlistedValuationResult["section1659Detail"];
  appliedRulesDelta: string[];
  warningsDelta: string[];
}

/**
 * [B-4 §165⑨ 본체] 양도·취득 기준시가 동일 시 §81④ 1호 월할 보정.
 *
 * 양도 당시 기준시가 == 취득 당시 기준시가(= 동일 사업연도 취득·양도)인 경우,
 * 양도 당시 기준시가를 §81④ 월할 상승분으로 교체한다(취득 당시 기준시가는 불변).
 * 보정 대상은 환산 **분모**(transferStd)뿐 — 분자(acqStd)·개산공제 base 불변.
 *
 * 🔑 **가중평균 분기와 순자산 단독(§165④3) 분기가 이 함수 하나를 쓴다.**
 *    종전에는 순자산 단독 분기가 이 블록에 닿기 전에 return 해 보정을 통째로 건너뛰었다.
 *    §165⑨은 「법 제99조제1항제3호 및 **제4호에 따라 산정한** … 기준시가가 같은 경우」로
 *    **호를 가르지 않고**, §165④3호도 「제1호나목의 계산식에 따라 평가한 가액」이라
 *    여전히 §99①4호 기준시가다. 순자산 단독 법인이 동일 사업연도에 취득·양도하면
 *    직전 사업연도가 같아 양측이 **필연적으로 일치**하므로 오히려 전형적 발동 케이스다.
 *
 * @param prePriorValue 전전 사업연도 평가액. **직전연도를 평가한 것과 같은 기준**으로
 *   호출부가 산정해 넘긴다(가중평균 분기는 가중평균, 순자산 단독 분기는 순자산 단독).
 *   같은 산식의 양변을 서로 다른 기준으로 재면 안 되기 때문이다. 미입력이면 undefined.
 */
function applySection165_9(
  input: StockTransferInput,
  transferDate: Date,
  transferStdPricePerShare: number,
  acquisitionStdPricePerShare: number,
  prePriorValue: number | undefined,
): Section165_9Applied {
  const appliedRulesDelta: string[] = [];
  const warningsDelta: string[] = [];
  const equalStd =
    transferStdPricePerShare === acquisitionStdPricePerShare && transferStdPricePerShare > 0;

  if (!equalStd) {
    return { appliedTransferStd: transferStdPricePerShare, appliedRulesDelta, warningsDelta };
  }

  if (input.unlistedSameBizYearToggle !== true) {
    // M-3: 동일 기준시가이나 동일 사업연도 아님(§81④ 2호) — 보정 없음
    warningsDelta.push(
      "§165⑨ — 양도·취득 기준시가가 동일하나 동일 사업연도 취득·양도가 아닙니다(§81④ 2호). 양도차익이 0 이하일 수 있습니다.",
    );
    return { appliedTransferStd: transferStdPricePerShare, appliedRulesDelta, warningsDelta };
  }

  // 직접 API 방어 — 보유월수가 사업연도 상한(12개월)을 넘으면 «동일한 사업연도 내 취득·양도»일 수 없다(§81④ 2호).
  // 화면은 토글을 숨기고 ⑧·④·⑫도 같은 술어(`isBeyondSameBizYear`)로 토글을 무시한다.
  if (isBeyondSameBizYear(input.acquisitionDate, transferDate)) {
    warningsDelta.push(beyondSameBizYearWarning(calcAccrualMonths(input.acquisitionDate, transferDate), "양도일"));
    return { appliedTransferStd: transferStdPricePerShare, appliedRulesDelta, warningsDelta };
  }

  // 전전연도 미입력은 validate에서 차단 — 엔진 도달 시 보정 미적용(방어)
  if (prePriorValue === undefined) {
    return { appliedTransferStd: transferStdPricePerShare, appliedRulesDelta, warningsDelta };
  }

  const holdingMonths = calcAccrualMonths(input.acquisitionDate, transferDate); // 본체: 양도일 종점
  const priorBizYearMonths = input.priorBizYearMonths ?? 12;
  const { adjusted } = apply81_4Accrual(
    transferStdPricePerShare,
    prePriorValue,
    holdingMonths,
    priorBizYearMonths,
  );
  if (adjusted <= 0) {
    warningsDelta.push("§81④ 보정 평가액이 0 이하입니다. 보정 미적용.");
    return { appliedTransferStd: transferStdPricePerShare, appliedRulesDelta, warningsDelta };
  }

  appliedRulesDelta.push(STOCK.ENFORCEMENT_DECREE_165_9_MAIN);
  appliedRulesDelta.push(STOCK.ENFORCEMENT_RULE_81_4_MONTHLY_ACCRUAL);
  return {
    appliedTransferStd: adjusted,
    section1659Detail: {
      prior: transferStdPricePerShare,
      prePrior: prePriorValue,
      holdingMonths,
      priorBizYearMonths,
      adjusted,
    },
    appliedRulesDelta,
    warningsDelta,
  };
}

// ============================================================
// 메인: 비상장 보충적 평가 (양도·취득 기준시가)
// ============================================================

/**
 * 비상장 보충적 평가
 *
 * transferPrice: 양도가액 (교환 합계 또는 실가)
 * shareCount: 주식수
 * transferDate: 양도일 (시기별 평가 연혁 분기 기준)
 *
 * 반환:
 *   - acquisitionStdPriceTotal: 취득기준시가 총액 (개산공제 기준)
 *   - totalAcquisitionPrice: 환산취득가 (양도가 × 취득기준시가 / 양도기준시가)
 */
export function calcUnlistedValuation(
  input: StockTransferInput,
  transferPrice: number,
): UnlistedValuationResult {
  const {
    shareCount,
    transferDate,
    bookLost,
    faceValuePerShare,
  } = input;
  // §165④1호 괄호(2:3) 대상 법인 — 사용자 신고 · 다목 부동산등 50% · 라목. 단일 소스(S-1c-2)
  const isHeavyRealEstateForValuation = isSection165_4_1ReversalCorp(input);
  const isHeavyRE = isHeavyRealEstateForValuation;
  // 순자산 단독 근거 — §165④3 사유(사용자 선택) 또는 §165⑧1호 후단(라목 · 2023.2.28. 이후 양도). 단일 소스.
  // 양도 당시·취득 당시 평가마다 따로다 — 사유는 평가 시점의 사실이다(계획서 §14).
  const netAssetOnlyBasis = resolveNetAssetOnlyBasis(input, "transfer");
  const acquisitionNetAssetOnlyBasis = resolveNetAssetOnlyBasis(input, "acquisition");
  const acqFaceValueOnly = input.acqFaceValueOnly === true;
  const acqFaceValuePerShare = input.acqFaceValuePerShare ?? 0;

  const warnings: string[] = [];
  const appliedRules: string[] = [STOCK.ENFORCEMENT_DECREE_165_4_1_WEIGHTED_AVG];

  // ──────────────────────────────────────────────────────────
  // [사례 49] 취득시 장부분실 액면가 + 양도시 §165④ 보충 평가 (§99①4 후단)
  //   activate: acqFaceValueOnly === true && acqFaceValuePerShare > 0
  //   양도기준시가는 §165④1 가중평균 본칙 + 80% 하한 (NA 단독 사유 시 단독)
  //   취득기준시가 = 액면가 × 주식수 (§163⑥4 개산공제 1% 자동 — calcEstimatedDeductionBase가 처리)
  //   환산취득가 = 양도가 × (액면가 / 양도기준시가) — BigInt overflow 안전
  // ──────────────────────────────────────────────────────────
  if (acqFaceValueOnly && acqFaceValuePerShare > 0) {
    const niPerShare = input.transferYearNetIncomePerShare ?? 0;
    const naPerShare = input.transferYearNetAssetPerShare ?? 0;
    const isNetAssetOnly = !!netAssetOnlyBasis;

    // STEP 1: 양도기준시가 §165④1 — **양도일 시기별 연혁**을 따른다.
    //
    // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 이 분기만 현행 3:2와 80% 하한을
    // 하드코딩해 MAIN 경로(`:292` getValuationWeights)와 **같은 함수 안에서 서로 다른 법을**
    // 적용하고 있었다. 연혁 모델은 이미 `getValuationWeights`에 있다:
    //   · 2000.4.3.~2007.2.27.  max(순손익가치, 순자산가치) (S-1c-3 2단계)
    //   · 2007.2.28.~2018.3.31.  3:2 가중평균, **80% 하한 없음** (S-1c-3 — 종전 경계 2007.2.28.은 근거 없음)
    //   · 2018.4.1.~  3:2 + 80% 하한(§165④1 단서)
    // 하드코딩 탓에 2007.2.28. 이전 양도에 하한이 잘못 걸려 양도기준시가↑ → 환산취득가↓ →
    // **세액 과대**였다.

    // STEP 2: 가중평균 + 80% 하한(§165④1 단서) + 0 하한(상증령 §55①·§56① 후단 준용) — **§165④ 정본에 위임**.
    // 종전에는 가중평균·80% 하한을 여기서 다시 계산해 0 하한이 빠졌다 — 자본잠식 법인의 음수 순자산이
    // 양도기준시가를 깎았다(S-1c-4 · anchor ZM-4). 순자산 단독도 같은 0 하한을 받는다.
    const evaluated = isNetAssetOnly
      ? undefined
      : calcSection165_4Value(niPerShare, naPerShare, isHeavyRE, transferDate);
    const weighted = evaluated ? Math.floor(evaluated.weightedRaw) : calcNetAssetOnlyValue(naPerShare, transferDate);
    const transferStdPerShare = evaluated ? evaluated.value : weighted;
    const floor80Applied = evaluated?.floorApplied ?? false;

    const acquisitionStdPriceTotal = acqFaceValuePerShare * shareCount;
    appliedRules.push(STOCK.SECTION_99_1_4_BACK_BOOK_LOST_AT_ACQ);
    if (floor80Applied) appliedRules.push(STOCK.SECTION_165_4_1_FLOOR_80);

    // STEP 3: division by zero 가드 [DM-1]
    if (transferStdPerShare <= 0) {
      warnings.push(
        niPerShare === 0 && naPerShare === 0
          ? "양도연도 NI/NA 모두 미입력 — 환산취득가 산출 불가. 입력 검증에서 사전에 막아야 하는 값입니다"
          : "양도기준시가가 0 이하 — 환산취득가 산출 불가",
      );
      return {
        perShareValue: 0,
        acquisitionStdPriceTotal,
        totalAcquisitionPrice: 0,
        method: "acq_face_value_only",
        netAssetFloorApplied: floor80Applied,
        transferStdPriceAfterFloor: 0,
        warnings,
        appliedRules,
      };
    }

    // STEP 4: 환산취득가 BigInt 안전 = 양도가 × (액면가 / 양도기준시가)
    const totalAcquisitionPrice = Math.floor(
      Number(
        (BigInt(transferPrice) * BigInt(acqFaceValuePerShare)) /
          BigInt(transferStdPerShare),
      ),
    );

    return {
      perShareValue: transferStdPerShare,
      acquisitionStdPriceTotal,
      totalAcquisitionPrice,
      conversionAcqStdPerShare: acqFaceValuePerShare,
      conversionTransferStd: transferStdPerShare,
      method: "acq_face_value_only",
      netAssetFloorApplied: floor80Applied,
      transferStdPriceAfterFloor: transferStdPerShare,
      netAssetFloorValue: floor80Applied ? transferStdPerShare : undefined,
      weightedAvgRaw: weighted,
      netIncomeValue: niPerShare,
      netAssetValue: naPerShare,
      netAssetOnlyReason: netAssetOnlyBasis,
      warnings,
      appliedRules,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 장부분실 + 액면가 (§99①4)
  // bookLost = true → acquisitionMode="face_value"에서 호출됨
  // ──────────────────────────────────────────────────────────
  if (bookLost && faceValuePerShare) {
    const perShareValue = faceValuePerShare;
    const acquisitionStdPriceTotal = perShareValue * shareCount;

    // 환산취득가 계산 — 액면가 취득기준시가 / 양도기준시가(보충평가) 방식은 별도 계산 필요
    // 단, 사례 49: acquisitionMode="face_value"에서는 직접 취득가 = face_value × shareCount가 아님
    // 올바른 계산: 환산취득가 = 양도가 × (액면가 / 양도기준시가)
    // 양도기준시가는 별도로 입력받아야 하나, face_value 모드의 경우
    // 엔진 STEP 2에서 calcUnlistedValuation 호출 → transferPrice와 함께 전달됨
    // 여기서는 취득기준시가 총액만 반환하고, 환산취득가는 호출부에서 계산

    appliedRules.push(STOCK.SECTION_99_1_4_FACE_VALUE);

    return {
      perShareValue,
      acquisitionStdPriceTotal,
      totalAcquisitionPrice: acquisitionStdPriceTotal, // 호출부에서 환산 재계산
      method: "face_value",
      netAssetFloorApplied: false,
      warnings,
      appliedRules,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 양도일 1주당 평가액 (양도기준시가) — 시기별 연혁 분기
  // ──────────────────────────────────────────────────────────
  const weights = getValuationWeights(transferDate);

  // 양도일 직전 사업연도 입력값
  const transferNi = input.transferYearNetIncomePerShare ?? 0;
  const transferNa = input.transferYearNetAssetPerShare ?? 0;

  // 취득일 직전 사업연도 입력값 (취득기준시가)
  const acquisitionNi = input.acquisitionYearNetIncomePerShare ?? 0;
  const acquisitionNa = input.acquisitionYearNetAssetPerShare ?? 0;

  // ──────────────────────────────────────────────────────────
  // 순자산 단독 평가 — §165④3 사유 + §165⑧1호 후단(라목 주식등) — **양측 모두** 단독인 경우
  // 80% 하한 미적용 (케이스 27). 라목이면 «반전» 토글도 여기서 비켜간다.
  // 이월과세 증여자 값으로 취득측을 덮어쓰면 취득 사유는 읽을 대상이 없다 — 양도측만 보고 들어온다.
  // 한쪽만 단독이면 아래 가중평균 분기가 그 쪽만 순자산가치로 평가한다.
  // ──────────────────────────────────────────────────────────
  if (
    netAssetOnlyBasis &&
    (acquisitionNetAssetOnlyBasis || input.acquisitionStdPriceOverridePerShare !== undefined)
  ) {
    appliedRules.push(netAssetOnlyRuleRef(netAssetOnlyBasis));

    // 양도기준시가 = 순자산 단독
    // 0 하한(상증령 §55① 후단 준용)은 가중평균과 같은 연혁 — 없으면 취득가액이 음수가 된다(anchor ZM-2)
    const transferStdPricePerShare = calcNetAssetOnlyValue(transferNa, transferDate);
    // 취득기준시가 = 순자산 단독 (이월과세면 **증여자 취득 당시** 값으로 대체 — §97의2①1호)
    const acquisitionStdPricePerShare =
      input.acquisitionStdPriceOverridePerShare ?? calcNetAssetOnlyValue(acquisitionNa, transferDate);
    const acquisitionStdPriceTotal = acquisitionStdPricePerShare * shareCount;

    if (transferStdPricePerShare <= 0) {
      warnings.push("양도일 순자산 단독 평가액이 0 이하입니다.");
      return {
        perShareValue: 0,
        acquisitionStdPriceTotal: 0,
        totalAcquisitionPrice: 0,
        method: "net_asset_only",
        netAssetFloorApplied: false,
        netAssetOnlyReason: netAssetOnlyBasis,
        acquisitionNetAssetOnlyReason: acquisitionNetAssetOnlyBasis,
        warnings,
        appliedRules,
      };
    }

    /**
     * §165⑨ 월할 보정 — 가중평균 분기와 **같은 헬퍼**를 탄다.
     * 전전연도도 **순자산 단독**으로 평가한다: 직전을 순자산 단독으로 잡아 놓고
     * 전전만 가중평균으로 재면 같은 산식의 양변이 다른 기준이 된다.
     */
    const naOnlyPrePrior =
      typeof input.prePriorYearNetAssetPerShare === "number"
        ? calcNetAssetOnlyValue(input.prePriorYearNetAssetPerShare, transferDate)
        : undefined;
    const naOnly1659 = applySection165_9(
      input,
      transferDate,
      transferStdPricePerShare,
      acquisitionStdPricePerShare,
      naOnlyPrePrior,
    );
    appliedRules.push(...naOnly1659.appliedRulesDelta);
    warnings.push(...naOnly1659.warningsDelta);

    // 환산취득가 = 양도가 × 취득기준시가 / 보정 후 양도기준시가
    const totalAcquisitionPrice = Number(
      (BigInt(transferPrice) * BigInt(acquisitionStdPricePerShare)) / BigInt(naOnly1659.appliedTransferStd),
    );

    return {
      perShareValue: acquisitionStdPricePerShare,
      acquisitionStdPriceTotal,
      totalAcquisitionPrice,
      conversionAcqStdPerShare: acquisitionStdPricePerShare,
      conversionTransferStd: naOnly1659.appliedTransferStd,
      method: "net_asset_only",
      netAssetFloorApplied: false, // §165④3 단독 사유 — 80% 하한 미적용
      netAssetOnlyReason: netAssetOnlyBasis,
      acquisitionNetAssetOnlyReason: acquisitionNetAssetOnlyBasis,
      netIncomeValue: transferNi,
      netAssetValue: transferNa,
      section1659Detail: naOnly1659.section1659Detail,
      warnings,
      appliedRules,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 가중평균 — 현행 or 시기별
  // ──────────────────────────────────────────────────────────

  // 2000.4.3.~2007.2.27. 양도 — max 산식이라 가중치도 반전도 없다(반전은 2007.2.28. 신설).
  if (weights.model === "max") {
    appliedRules.push("2007.2.27. 이전 양도 — 평가액은 순손익가치·순자산가치 중 큰 금액 (소득세법 시행령 §165④1·2호, 2007.2.28. 개정 전)");
  } else if (isHeavyRealEstateForValuation) {
    // 2026-07-29 정정(#591 감사 R7 — 라벨 전용, 세액 불변): 부동산과다보유 가중치 반전의
    //   근거는 §165④1(법 §94①4 다목) 괄호이지 **취득후상장 규정 §165⑤이 아니다**.
    //   같은 파일 `:650` 주석이 이미 "§165④1 괄호"로 옳게 적고 있어 내부 불일치였다.
    appliedRules.push(STOCK.ENFORCEMENT_DECREE_165_4_1_WEIGHTED_AVG + "가중치반전");
    appliedRules.push("부동산과다보유가중치반전");
  }

  // ─── 양도기준시가 (양도일 직전 사업연도 기준) ───
  // 가중평균·연혁·80% 하한·0 하한은 §165④ 정본 하나다. 종전에는 이 경로만 인라인 사본이라 0 하한이 빠져
  // 간이 모드 음수 순자산이 그대로 들어갔다(S-1c-4 · anchor ZM-1·ZM-3).
  //
  // 한쪽만 순자산 단독(계획서 §14) — 그 쪽은 §165④3호 「제1호 각 목 외의 부분에도 불구하고」라 가중평균도
  // 1호 단서(80% 하한)도 비켜 순자산가치(0 하한)다. 다른 쪽은 가중평균 그대로.
  const transferEval = calcSection165_4Value(transferNi, transferNa, isHeavyRealEstateForValuation, transferDate);
  if (netAssetOnlyBasis) appliedRules.push(`${netAssetOnlyRuleRef(netAssetOnlyBasis)} — 양도 당시 순자산가치 단독`);
  const transferWeightedRaw = netAssetOnlyBasis ? undefined : transferEval.weightedRaw;
  const transferStdPricePerShare = netAssetOnlyBasis
    ? calcNetAssetOnlyValue(transferNa, transferDate)
    : transferEval.value;
  const netAssetFloorApplied = !netAssetOnlyBasis && transferEval.floorApplied;
  const netAssetFloorValue = netAssetFloorApplied ? transferEval.value : undefined;
  if (netAssetFloorApplied) {
    appliedRules.push("80%하한");
    // 반전(2:3) 경로는 종전에도 조문 상수를 싣지 않았다 — 표시 동작 유지
    if (!isHeavyRealEstateForValuation) appliedRules.push(STOCK.ENFORCEMENT_DECREE_165_4_1_FLOOR_80);
  }

  if (transferStdPricePerShare <= 0) {
    warnings.push("양도기준시가가 0 이하입니다. 보충적 평가 불가.");
    return {
      perShareValue: 0,
      acquisitionStdPriceTotal: 0,
      totalAcquisitionPrice: 0,
      method: "weighted_avg",
      netAssetFloorApplied: false,
      warnings,
      appliedRules,
    };
  }

  // ─── 취득기준시가 (취득일 직전 사업연도 기준) ───
  //
  // 가중치·80% 하한 **모두** 양도기준시가와 같은 규칙을 적용한다.
  //
  // 🔴 **2026-08-09 정정 — 종전에는 하한을 양도측에만 걸었다**(주석: "80% 하한은 양도기준시가에만").
  //    그 취급에는 **확인된 근거가 0건**이었다. 코드 주석 → 계획서(「80% 하한 관행」) →
  //    설계서가 서로를 인용하는 **자기참조 루프**였고, 도메인 최초 커밋부터 그대로였다.
  //
  //    반면 §165④1호 단서는 「**그 가중평균한 가액이** … 적은 경우에는 … **평가액으로 한다**」로
  //    양도/취득을 가르지 않는다. §165④1호는 「1주당 가액의 평가」 방법 **전체**이고,
  //    가·나목이 「**양도일 또는 취득일**이 속하는 사업연도…」라 **양쪽 다 이 방법으로 평가**한다.
  //    ⇒ 단서는 그 평가방법의 일부다. **근거가 필요한 것은 「적용한다」가 아니라 「취득측은 뺀다」는 예외**다.
  //
  //    확증 3중: ① 위임 조문(법 §99①4호 **후단**)이 같은 문장에서 「**취득 당시의 기준시가**」를 다룬다
  //             ② §165④1호 가·나목이 「양도일 또는 취득일」 병렬
  //             ③ §165⑤이 「취득 당시의 기준시가는 **제4항에도 불구하고**…」라며 예외를 두고 그 안에서
  //                「취득일 현재의 **제4항에 따른 평가액**」이라 쓴다 — 예외를 둔다는 것 자체가
  //                **원칙적으로 취득 기준시가도 ④(하한 포함)로 평가**함을 전제한다.
  //    조세심판례도 같은 환산 산식에서 「하나의 산식에서 동일한 자산을 2가지의 서로 다른 기준에 의하여
  //    평가하는 것은 타당하지 아니하다」고 배척했다(국심1997경1195 외 5건·참조 국심1996부1246).
  //
  //    ⚠️ **직접 예규는 확보하지 못했다**(국세청 집행기준 99-165에도 하한 자체가 등장하지 않는다 —
  //       단 같은 문서가 상증법 §54① 단서의 하한도 언급하지 않으므로 **침묵은 배제의 근거가 아니다**).
  //       반대 근거는 문언·심판례·집행기준 어디에도 0건이다. 반대 해석이 나오면 재검토할 것.
  //
  // ⚠️ 연혁 게이팅은 정본에 넘기는 `transferDate`(= **양도일** 기준)다. 가중치가 이미
  //    양도일 기준으로 양쪽에 동일 적용되고 있으므로 하한만 취득일 기준으로 가르면 오히려 어긋난다.
  const acquisitionEval = calcSection165_4Value(
    acquisitionNi,
    acquisitionNa,
    isHeavyRealEstateForValuation,
    transferDate,
  );
  if (acquisitionNetAssetOnlyBasis)
    appliedRules.push(`${netAssetOnlyRuleRef(acquisitionNetAssetOnlyBasis)} — 취득 당시 순자산가치 단독`);
  let acquisitionStdPricePerShare = acquisitionNetAssetOnlyBasis
    ? calcNetAssetOnlyValue(acquisitionNa, transferDate)
    : acquisitionEval.value;
  let acquisitionNetAssetFloorApplied = !acquisitionNetAssetOnlyBasis && acquisitionEval.floorApplied;
  if (acquisitionNetAssetFloorApplied) appliedRules.push("80%하한(취득기준시가)");
  /**
   * §97의2①1호 — 이월과세면 취득기준시가는 **증여자 취득 당시**의 것이다.
   * 보충평가·80% 하한을 모두 마친 **뒤에** 덮어쓴다 — 증여자 값은 이미 확정된 사실이라
   * 수증자 취득연도의 순손익·순자산으로 재가공할 대상이 아니기 때문이다.
   * 분모(양도기준시가)는 이월과세와 무관하므로 그대로 둔다.
   */
  if (input.acquisitionStdPriceOverridePerShare !== undefined) {
    acquisitionStdPricePerShare = input.acquisitionStdPriceOverridePerShare;
    acquisitionNetAssetFloorApplied = false;
  }
  const acquisitionStdPriceTotal = acquisitionStdPricePerShare * shareCount;

  // ─── [B-4 §165⑨ 본체] 양도·취득 기준시가 동일 시 §81④ 1호 월할 보정 ───
  // 전전 사업연도 평가 — **§165④ 정본에 위임**한다(연혁 게이트 + 80% 하한 포함).
  //
  // ✅ 2026-09-01 — 소칙 §81④ 본문 확인 후 **하한을 적용**하도록 정정했다.
  //    §81④1호 산식의 항은 「**기준시가**」이고, 위임 조문 영 §165⑨가 그것을
  //    「**법 §99①3호·4호에 따라 산정한** 기준시가」라고 못박는다. 비상장주식의 산정 방법이
  //    곧 §165④(단서 = 80% 하한 「평가액으로 한다」)이므로 전전연도에도 하한이 따라온다.
  //    §165⑤ 경로(`stock-valuation-post-listing.ts`)도 **함께** 고쳤다 — 두 경로 대칭.
  //    anchor: `__tests__/tax-engine/stock-transfer/section81-4-preprior-floor80.anchor.test.ts`
  //    보정 대상은 양도기준시가라 전전연도도 **양도 당시** 평가와 같은 기준(단독이면 단독)으로 잰다.
  const weightedPrePrior = netAssetOnlyBasis
    ? typeof input.prePriorYearNetAssetPerShare === "number"
      ? calcNetAssetOnlyValue(input.prePriorYearNetAssetPerShare, transferDate)
      : undefined
    : typeof input.prePriorYearNetIncomePerShare === "number" &&
        typeof input.prePriorYearNetAssetPerShare === "number"
      ? calcSection165_4Value(
          input.prePriorYearNetIncomePerShare,
          input.prePriorYearNetAssetPerShare,
          isHeavyRealEstateForValuation,
          transferDate,
        ).value
      : undefined;
  const weighted1659 = applySection165_9(
    input,
    transferDate,
    transferStdPricePerShare,
    acquisitionStdPricePerShare,
    weightedPrePrior,
  );
  const appliedTransferStd = weighted1659.appliedTransferStd;
  const section1659Detail = weighted1659.section1659Detail;
  appliedRules.push(...weighted1659.appliedRulesDelta);
  warnings.push(...weighted1659.warningsDelta);

  // ─── 환산취득가 = 양도가 × (취득기준시가 / 보정 후 양도기준시가) ───
  // 정수 정밀도: 곱셈 먼저 (overflow 방지는 BigInt 사용)
  let totalAcquisitionPrice: number;
  if (acquisitionStdPricePerShare === 0 || appliedTransferStd === 0) {
    totalAcquisitionPrice = 0;
    warnings.push("취득기준시가 또는 양도기준시가가 0입니다. 환산취득가 = 0.");
  } else {
    // BigInt로 overflow 방지
    const numerator = BigInt(transferPrice) * BigInt(acquisitionStdPricePerShare);
    const denominator = BigInt(appliedTransferStd);
    totalAcquisitionPrice = Number(numerator / denominator);
  }

  return {
    perShareValue: acquisitionStdPricePerShare,
    acquisitionStdPriceTotal,
    totalAcquisitionPrice,
    // 분자·분모가 0이면 환산이 성립하지 않았다(위 경고) — echo하지 않는다.
    ...(acquisitionStdPricePerShare !== 0 && appliedTransferStd !== 0
      ? { conversionAcqStdPerShare: acquisitionStdPricePerShare, conversionTransferStd: appliedTransferStd }
      : {}),
    method: "weighted_avg",
    netAssetFloorApplied,
    netAssetFloorValue,
    acquisitionNetAssetFloorApplied,
    weightedAvgRaw: transferWeightedRaw,
    netIncomeValue: transferNi,
    netAssetValue: transferNa,
    netAssetOnlyReason: netAssetOnlyBasis,
    acquisitionNetAssetOnlyReason: acquisitionNetAssetOnlyBasis,
    section1659Detail,
    warnings,
    appliedRules,
  };
}

// ============================================================
// 개산공제 기준시가 총액 계산 헬퍼 (§163⑥4)
// ============================================================

/**
 * 개산공제 = 취득당시 기준시가 × 1%
 *
 * 비상장 보충적 평가: 취득기준시가 총액 = acquisitionStdPriceTotal
 * 액면가: 취득기준시가 총액 = faceValuePerShare × shareCount
 *
 * ★ PR-2 정정: estimatedBase = 취득기준시가 총액 (환산취득가 아님)
 */
export function calcEstimatedDeductionBase(
  acquisitionMode: StockTransferInput["acquisitionMode"],
  acquisitionStdPriceTotal: number,
  faceValuePerShare: number | undefined,
  shareCount: number,
): number {
  if (acquisitionMode === "face_value") {
    return (faceValuePerShare ?? 0) * shareCount;
  }
  return acquisitionStdPriceTotal;
}

