/**
 * 다필지 분리 계산 Pure Engine
 *
 * 환지된 토지 등 여러 필지를 총 양도가액 기준으로 면적 안분하여
 * 필지별 양도차익·장기보유특별공제·양도소득금액을 독립 계산한 뒤 합산.
 *
 * Layer 2 원칙: DB 직접 호출 없음. 세율 데이터는 외부 주입.
 * 모든 금액 정수 연산. 면적은 소수점 허용(㎡ 단위).
 *
 * 근거 조문:
 *   - 소득세법 §97 — 양도소득 필요경비 (환산취득가액 포함)
 *   - 소득세법 §95 ② — 장기보유특별공제
 *   - 소득세법 시행령 §162 ① 9호 단서 — 환지 증감면적분 취득시기 = 환지처분의 공고가 있은 날의
 *     다음날 (TRANSFER.REPLOTTING_ACQ_DATE)
 */

import { addDays } from "./utc-date";
import { TRANSFER } from "./legal-codes";
import {
  safeMultiplyThenDivide,
  computeEstimatedDeduction,
} from "./tax-utils";
import { applyExpropriationValuation } from "./transfer-tax-expropriation-valuation";
import type { TransferTaxInput } from "./types/transfer.types";
import type { ExpropriationValuationDetail } from "./transfer-tax-expropriation-valuation";
import { estimatedDeductionRate } from "./legal-codes/transfer-nbl";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { resolveParcelLthd, sumParcelNblParts, type ParcelLthd } from "./multi-parcel-lthd";
import type { NblPartLthdDetail } from "./types/transfer-result.types";
import { resolveParcelSec163_9, type ParcelSec163_9Detail } from "./multi-parcel-sec163-9";

// ============================================================
// 타입 정의
// ============================================================

export type ParcelAcquisitionMethod = "actual" | "estimated";

export interface ParcelInput {
  /** 필지 식별자 (표시용) */
  id: string;
  /** 양도 면적 (㎡) */
  transferArea: number;
  /** 취득 면적 (㎡) — estimated 방식일 때 기준시가 계산에 사용 */
  acquisitionArea: number;
  /** 취득일 */
  acquisitionDate: Date;
  /**
   * 환지처분 공고일 익일을 취득일로 의제할지 여부.
   * true + replottingConfirmDate 지정 시 effectiveAcquisitionDate = replottingConfirmDate + 1일.
   * 소득세법 시행령 §162 ① 9호 단서 (증감 면적분 취득시기 = 환지처분의 공고가 있은 날의 다음날).
   */
  useDayAfterReplotting?: boolean;
  /** 환지처분 공고일 */
  replottingConfirmDate?: Date;
  /** 취득가액 산정 방식 */
  acquisitionMethod: ParcelAcquisitionMethod;
  /** 실지취득가액 (actual 방식 시 사용, 원) */
  acquisitionPrice?: number;
  /**
   * 취득 당시 단가 (원/㎡, estimated 방식 시 사용).
   * standardAtAcq = acquisitionArea × standardPricePerSqmAtAcq
   */
  standardPricePerSqmAtAcq?: number;
  /**
   * 양도 당시 단가 (원/㎡, estimated 방식 시 사용).
   * standardAtTransfer = transferArea × standardPricePerSqmAtTransfer
   * ※ 공익수용 §164⑨ 1호 특례 발동 시에는 이 단가 대신 **min[이 값, 보상액, 보상기초]**가 쓰인다.
   */
  standardPricePerSqmAtTransfer?: number;
  /**
   * 실거래가 방식 기타 필요경비 (원, actual 방식 시 사용) — deprecated.
   * 신규 입력은 `capitalExpenditure` + `transferExpense` 분리 사용.
   */
  expenses?: number;
  /** 자본적 지출액 (§97①2호) — §97② 단서 swap 비교에 사용 (actual/estimated 모드 공통) */
  capitalExpenditure?: number;
  /** 양도비 (§97①3호) — §97② 단서 swap 비교에 사용 */
  transferExpense?: number;
  /** 미등기 여부 (true이면 장기보유특별공제 0%) */
  isUnregistered?: boolean;

  // ─── 공익수용 양도당시 기준시가 차감 특례 (소득세법 시행령 §164⑨ 1호) ─────────
  // **필지별**이다 — 필지마다 개별공시지가(standardPricePerSqmAtTransfer)가 다르므로
  // min[] 선택도 필지별로 독립 판정된다. 수용 보상도 실무상 필지별로 산정·명시된다.
  // 게이트: acquisitionMethod === "estimated" + MultiParcelInput.transferCause === "public_expropriation"
  //         + 양도일 ≥ 2009.02.04 + 두 필드 모두 > 0. 미충족 시 현행 분모 유지.
  /** 보상가액 (원/㎡) */
  compensationPerSqm?: number;
  /** 보상액 산정의 기초가 되는 기준시가 (원/㎡) */
  compensationBasisStdPrice?: number;

  // ─── 1990.8.30. 전 상속·증여 토지 (소득세법 시행령 §163⑨ 단서 1호 · 필지별) ─────────
  // `MultiParcelInput.sec163_9Cause`가 있고 실가 필지 ∧ 취득일 < 1990-08-30일 때만 읽는다(`multi-parcel-sec163-9.ts`).
  // 그때 `acquisitionPrice`는 상속개시일·증여일 현재 평가액(①)이다.
  /** 영 §164④ 가액 (원, 필지 100%) — ② · 의제취득일 전이면 ③ 환산 분자 */
  inheritedSec164Value?: number;
  /** 그 필지분 취득세 등 부대비용 (원) — max 뒤 가산(소득세법 시행령 §163①1호 → §89①3호) */
  inheritedIncidentalCost?: number;

  // ─── 환지 감환지/증환지 (소득세법 시행령 §162①9호 단서) ─────────────
  // 3필드가 모두 제공되고 entitlementArea > allocatedArea 이면 감환지로 판정하여
  // 환산취득가액 계산 시 취득면적을 다음과 같이 자동 산정한다:
  //   effectiveAcquisitionArea = priorLandArea × (allocatedArea / entitlementArea)
  // (예: 773.25㎡ × 595 / 651.7 ≈ 705.9748㎡)
  // 감환지 별건(entitlement - allocated)은 환지처분공고일 익일에 별도 양도로
  // 간주되므로 본 엔진에서는 현재 양도분에만 집중하고 별건 신고는 범위 외로 둔다.
  /** 환지예정지 지정 시 받기로 한 권리면적 (㎡) */
  entitlementArea?: number;
  /** 환지처분확정 후 실제 교부받은 면적 (㎡) */
  allocatedArea?: number;
  /** 환지 전 종전토지면적 (㎡) */
  priorLandArea?: number;
}

export interface ParcelResult {
  /** 필지 식별자 */
  id: string;
  /** 면적 안분 후 양도가액 (원) */
  allocatedTransferPrice: number;
  /** 취득가액 (원) — actual: 실가, estimated: 환산취득가액 */
  acquisitionPrice: number;
  /**
   * 개산공제액 (원) — estimated 방식일 때 취득기준시가 × 3%.
   * actual 방식이면 0, 대신 expenses가 별도 표시.
   */
  estimatedDeduction: number;
  /** 기타 필요경비 (원) — actual 방식, 또는 estimated 방식에서 §97②단서 swap 발동 시 자본적지출+양도비 */
  expenses: number;
  /**
   * §97②2호 단서 swap 발동 여부 (estimated 방식 전용).
   * true이면 환산취득가+개산공제 대신 자본적지출+양도비를 필요경비로 적용 →
   * estimatedDeduction은 0으로 표시(미적용), expenses에 directSide 노출.
   */
  swapApplied?: boolean;
  /**
   * 공익수용 §164⑨ 1호 특례 산출근거 — 발동 시에만 존재.
   * 양도당시 기준시가(환산 분모)를 min[기준시가, 보상액, 보상기초]로 낮춘 근거.
   */
  expropriationValuationDetail?: ExpropriationValuationDetail;
  /** 양도차익 (원) = allocatedTransferPrice - acquisitionPrice - estimatedDeduction - expenses */
  transferGain: number;
  /** 보유기간 연수 (장기보유특별공제 계산용) */
  holdingYears: number;
  /** 장기보유특별공제율 (0 ~ 0.30) */
  longTermHoldingRate: number;
  /** 장기보유특별공제액 (원) */
  longTermHoldingDeduction: number;
  /** 비사업용 토지 연혁(2016.1.1. 전 양도 배제 · 2016년 양도 기산 단서)이 걸린 필지의 공제 근거 문구 — 있을 때만 */
  lthdBasis?: string;
  /** 양도소득금액 (원) = transferGain - longTermHoldingDeduction */
  transferIncome: number;
  /** 한 필지 중 일부만 비사업용일 때 두 부분의 양도소득금액(합 = `transferIncome`) — 필지별 세율 파트의 재료 */
  nblPartIncome?: { nonBusiness: number; business: number };
  /** 필지 취득일로 정한 적용 세율 문구 — 필지마다 세율 판정이 갈린 자산에만 있다(표시 전용 · `parcelRateBasisText`) */
  rateBasis?: string;
  /** 조특법 §77·§77의2·§77의3 감면의 취득 시기 판정 문구 — 필지마다 갈린 자산에만 있다(표시 전용 · `splittingParcelReduction`) */
  reductionBasis?: string;
  /** 환산 방식에서의 취득기준시가 합계 (standardAtAcq, 표시용) */
  standardAtAcq?: number;
  /**
   * 환산 방식에서의 양도기준시가 합계 (환산 분모, 표시용).
   * 공익수용 §164⑨ 1호 특례 발동 시에는 **min[] 적용 후 값**이다(= expropriationValuationDetail.denominator).
   */
  standardAtTransfer?: number;
  /**
   * 환산 방식에서 실제 사용된 취득 면적 (㎡).
   * 감환지 자동 산정이 적용된 경우 priorLandArea × allocatedArea / entitlementArea,
   * 아니면 parcel.acquisitionArea 그대로.
   */
  effectiveAcquisitionArea?: number;
  /** 감환지 자동 산정 적용 여부 (소득세법 시행령 §162①9호 단서) */
  exchangeLandReductionApplied?: boolean;
  /** 취득일 의제 적용 여부 */
  didUseReplotting: boolean;
  /** 실제 사용된 취득일 (의제 적용 후) */
  effectiveAcquisitionDate: Date;
  /** 법적 근거 (환지 의제 적용 시 포함) */
  legalBasis?: string;
  /** 소득세법 시행령 §163⑨ 단서 1호 비교 — 1990.8.30. 전 상속·증여 필지에 §164④ 가액·부대비용이 있을 때만 */
  sec163_9Proviso1?: ParcelSec163_9Detail;
  /** 자산 몫 공통 양도비(함께 양도의 총 양도비 등) 중 이 필지 몫 — 필지 양도비에 더해졌다(「소득세법」 §100② 후단). 0이면 없음 */
  commonTransferExpenseShare?: number;
  /** [echo · 표시 전용] 자산 취득원인이 상속·증여면 그 원인 — 실가 필지의 취득가액은 평가액이다(영 §163⑨) */
  acquisitionCause?: "inheritance" | "gift";
  /**
   * [echo · 표시 전용] `expenses` 중 자본적지출(0 포함) — 나머지가 양도비다. 자본적지출·양도비를 나누지 않은 legacy `expenses` 입력이면 없다
   * (둘을 가를 수 없다 — 0으로 싣지 않는다).
   */
  capitalExpenditure?: number;
  /** [echo · 표시 전용] §97②2호 본문이라 차감하지 않은 필지 입력 자본적지출 + 양도비(공통 양도비 몫 제외). 0이면 없다 */
  notDeductedExpense?: number;
}

export interface MultiParcelInput {
  /** 총 양도가액 (원) — 면적 안분의 분모 합 */
  totalTransferPrice: number;
  /** 양도일 */
  transferDate: Date;
  /**
   * 양도원인 — "public_expropriation" 시 필지별 §164⑨ 1호 특례 게이트 후보.
   * 자산-수준 값이며 필지별로 다를 수 없다(수용은 사업 단위).
   */
  transferCause?: "general" | "public_expropriation";
  /**
   * 자산 종류 — §164⑨ 적격 판정(가목~라목). 다필지는 정의상 토지(가목)이나
   * (`transfer-tax-api.ts:96` `parcelModeActive = parcelMode && assetKind === "land"`),
   * **암묵 가정 대신 명시 전달**한다 — 엔진이 자체 판정하도록 두면 3층 게이트가 갈라진다.
   *
   * ⚠️ **필수** — optional이면 호출부 누락 시 특례가 조용히 죽는다(`ExpropriationValuationParams`와 동일 이유).
   */
  propertyType: TransferTaxInput["propertyType"];
  /**
   * 주택에 딸린 토지로 선언한 필지 자산만 — 2028.1.1. 이후 양도는 §95② 표1(거주기간 포함)이다.
   * 없으면 주택이 아닌 토지(§95③ 보유기간 표).
   */
  appurtenantHouseResidenceYears?: number;
  /** 필지 목록 (2개 이상 권장, 1개도 허용) */
  parcels: ParcelInput[];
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
   * 자산 취득원인이 상속·증여(부담부증여 양도·가업상속공제 제외)면 그 원인 — 필지별 §163⑨ 단서 1호 게이트.
   * 호출부(`transfer-tax-multi-parcel-branch.ts`)가 정한다. 없으면 필지 칸 값을 그대로 쓴다.
   */
  sec163_9Cause?: "inheritance" | "gift";
  /**
   * 자산에 배분된 공통 양도비(원) — 함께 양도의 총 양도비 몫(`bundled-route.ts` `allocatedExpenses`)처럼 필지로 나뉘지 않은 금액.
   * 필지 안분 양도가액 비율로 나눠(마지막 필지 잔액 흡수) 각 필지 양도비에 더한다 — 자산 간 배분과 같은 「소득세법」 §100② 후단 규칙.
   * 종전에는 필지 칸만 읽어 이 몫이 사라졌다(계획서 docs/00-pm/parcel-bundled-common-expense.plan.md F-1 · Q-1 a).
   */
  commonTransferExpense?: number;
  /** 비사업용 면적비율(정밀판정 반영 후) — 1이면 전량, 비사업용이 아니면 없다. 필지별 장기보유특별공제 규칙이 갈린다. */
  nonBusinessLandRatio?: number;
}

export interface MultiParcelResult {
  /** 필지별 계산 결과 */
  parcelResults: ParcelResult[];
  /** 총 양도가액 (원) */
  totalTransferPrice: number;
  /** 총 양도차익 (원) */
  totalTransferGain: number;
  /** 총 장기보유특별공제액 (원) */
  totalLongTermHoldingDeduction: number;
  /** 총 양도소득금액 (원) */
  totalTransferIncome: number;
  /** 부분 비사업용 자산의 파트별 장기보유특별공제 합계 — 두 파트의 공제 규칙이 갈릴 때만 */
  nblPartLthd?: NblPartLthdDetail;
  /** 경고 메시지 (양도손실 필지 발생 등) */
  warnings: string[];
}

// ============================================================
// 내부 유틸
// ============================================================

/**
 * 환지처분 공고일 익일 취득일 의제 적용.
 * useDayAfterReplotting=true + replottingConfirmDate 있으면 replottingConfirmDate + 1일.
 * 그 외에는 parcel.acquisitionDate 그대로 반환.
 */
function resolveEffectiveAcquisitionDate(parcel: ParcelInput): {
  effectiveAcquisitionDate: Date;
  didUseReplotting: boolean;
} {
  if (parcel.useDayAfterReplotting && parcel.replottingConfirmDate) {
    return {
      effectiveAcquisitionDate: addDays(parcel.replottingConfirmDate, 1),
      didUseReplotting: true,
    };
  }
  return {
    effectiveAcquisitionDate: parcel.acquisitionDate,
    didUseReplotting: false,
  };
}

// ============================================================
// 메인 함수: calculateMultiParcelTransfer
// ============================================================

/**
 * 다필지 분리 계산 메인 함수.
 *
 * 알고리즘:
 *   P-6 취득일 보정 (환지의제) →
 *   P-1 면적 안분 →
 *   P-2 취득가액·필요경비 →
 *   P-3 양도차익 →
 *   P-4 장기보유특별공제 →
 *   P-5 합산
 *
 * 잔여값 처리: 마지막 필지 allocatedTransferPrice =
 *   totalTransferPrice - Σ(앞 필지 allocatedTransferPrice)
 * → 원 단위 오차 없는 합산 보장.
 */
export function calculateMultiParcelTransfer(input: MultiParcelInput): MultiParcelResult {
  const { totalTransferPrice, transferDate, parcels } = input;

  const parcelLthds: ParcelLthd[] = [];

  // P-1: 총 양도 면적 합산 (면적 안분 분모)
  const totalArea = parcels.reduce((sum, p) => sum + p.transferArea, 0);

  // 필지별 allocatedTransferPrice 계산 (잔여값 처리)
  const allocatedPrices: number[] = [];
  let accumulated = 0;
  for (let i = 0; i < parcels.length; i++) {
    if (i === parcels.length - 1) {
      // 마지막 필지: 잔여값으로 처리 (원 단위 오차 방지)
      allocatedPrices.push(totalTransferPrice - accumulated);
    } else {
      // calculateProration을 사용하지 않고 직접 계산
      // (calculateProration 내부의 "numerator >= denominator → amount 전액" 가드 때문에
      //  마지막 필지 별도 처리가 더 명확)
      const allocated = Math.floor(
        safeMultiplyThenDivide(totalTransferPrice, parcels[i].transferArea, totalArea),
      );
      allocatedPrices.push(allocated);
      accumulated += allocated;
    }
  }

  const warnings: string[] = [];
  const parcelResults: ParcelResult[] = [];
  const commonShares = splitCommonTransferExpense(input.commonTransferExpense ?? 0, allocatedPrices);

  for (let i = 0; i < parcels.length; i++) {
    const parcel = withCommonTransferExpense(parcels[i], commonShares[i]);
    const allocatedPrice = allocatedPrices[i];

    // P-6: 환지처분 공고일 익일 취득일 의제
    const { effectiveAcquisitionDate, didUseReplotting } = resolveEffectiveAcquisitionDate(parcel);

    // P-2: 취득가액·필요경비 계산
    let acquisitionPrice: number;
    let estimatedDeduction = 0;
    let expenses = 0;
    let standardAtAcq: number | undefined;
    let standardAtTransfer: number | undefined;
    /** §164⑨ 1호 특례 산출근거 — 발동 시에만 채워진다 */
    let expropriationValuationDetail: ExpropriationValuationDetail | undefined;
    let effectiveAcquisitionArea: number | undefined;
    let exchangeLandReductionApplied = false;
    let swapApplied = false;
    let estimatedMode = parcel.acquisitionMethod === "estimated";
    let sec163_9Proviso1: ParcelSec163_9Detail | undefined;

    if (parcel.acquisitionMethod === "estimated") {
      // 환산취득가액 방식
      // standardAtAcq = 취득 면적 × 취득 당시 단가
      // standardAtTransfer = 양도 면적 × 양도 당시 단가
      //
      // 감환지 판정 (소득세법 시행령 §162①9호 단서 · 국세청 예규 재일46014-1813):
      // 3필드 모두 제공 + 권리면적 > 교부면적일 때 취득면적을 자동 산정한다.
      // 입력 parcel.acquisitionArea가 있어도 감환지 계산 결과로 덮어쓴다.
      let acqArea: number;
      if (
        parcel.entitlementArea !== undefined &&
        parcel.allocatedArea !== undefined &&
        parcel.priorLandArea !== undefined &&
        parcel.entitlementArea > 0 &&
        parcel.entitlementArea > parcel.allocatedArea
      ) {
        acqArea = (parcel.priorLandArea * parcel.allocatedArea) / parcel.entitlementArea;
        exchangeLandReductionApplied = true;
      } else {
        acqArea = parcel.acquisitionArea;
      }
      effectiveAcquisitionArea = acqArea;

      // 증환지(권리면적 < 교부면적) 경고 — 증가 면적은 별도 취득으로 처리 필요
      if (
        parcel.entitlementArea !== undefined &&
        parcel.allocatedArea !== undefined &&
        parcel.entitlementArea > 0 &&
        parcel.entitlementArea < parcel.allocatedArea
      ) {
        warnings.push(
          `필지 ${parcel.id}: 증환지(권리면적 ${parcel.entitlementArea}㎡ < 교부면적 ${parcel.allocatedArea}㎡) — 증가면적은 필지를 따로 두고 「환지처분으로 늘어난 면적」을 켜 계산해야 합니다 (시행령 §162①9호 단서)`,
        );
      }

      const sqmAtAcq = parcel.standardPricePerSqmAtAcq ?? 0;
      const sqmAtTransfer = parcel.standardPricePerSqmAtTransfer ?? 0;

      // 면적 × 단가는 소수 곱셈 가능 → Math.floor로 정수화
      standardAtAcq = multiplyByArea(sqmAtAcq, acqArea);
      standardAtTransfer = multiplyByArea(sqmAtTransfer, parcel.transferArea);

      // 공익수용 §164⑨ 1호 — 양도당시 기준시가 차감 특례 (필지별 독립 판정).
      // 판정식은 단건 경로와 **동일 함수**를 재사용한다(dual-truth 회피 — 여기서 min[]을
      // 재구현하면 단건↔다필지 드리프트가 재발한다).
      // 게이트의 useEstimatedAcquisition은 **필지별 환산 여부**를 넘긴다 — 다필지는 자산-수준
      // 플래그가 API에서 false로 강제되므로(transfer-tax-api.ts:256) 그것을 쓰면 항상 미발동한다.
      const exprVal = applyExpropriationValuation({
        propertyType: input.propertyType,
        useEstimatedAcquisition: true, // 이 분기 자체가 parcel.acquisitionMethod === "estimated"
        transferCause: input.transferCause,
        transferDate: input.transferDate,
        standardPricePerSqmAtTransfer: sqmAtTransfer,
        transferArea: parcel.transferArea,
        compensationPerSqm: parcel.compensationPerSqm,
        compensationBasisStdPrice: parcel.compensationBasisStdPrice,
      });
      if (exprVal) {
        standardAtTransfer = exprVal.denominator;
        expropriationValuationDetail = exprVal.detail;
      }

      // 환산취득가액 = allocatedPrice × (standardAtAcq / standardAtTransfer)
      acquisitionPrice = safeMultiplyThenDivide(allocatedPrice, standardAtAcq, standardAtTransfer);
      // 개산공제 = 취득기준시가 × 3/100 (소득세법 시행령 §163⑥1호·2호가목).
      // 단, §104③ 미등기양도자산은 3/1000(0.3%).
      estimatedDeduction = computeEstimatedDeduction(
        standardAtAcq,
        // §163⑥ 개산공제율은 `estimatedDeductionRate`가 단일 판정점이다(리터럴 금지 규약).
        // 토지에서는 값이 같지만 미등기 분기가 조용히 누락되는 것을 막는다(A02).
        estimatedDeductionRate(parcel.isUnregistered),
        input.ownershipRatio,
      );

      ({ expenses, swapApplied } = estimatedExpenses(parcel, acquisitionPrice, estimatedDeduction));
    } else {
      // 1990.8.30. 전 상속·증여 필지 — §163⑨ 단서 1호 비교(의제취득일 전이면 ③ 환산까지 3자 max · 단건 정본 호출).
      const sec = resolveParcelSec163_9({
        cause: input.sec163_9Cause,
        acquisitionMethod: parcel.acquisitionMethod,
        acquisitionDate: parcel.acquisitionDate,
        reportedValue: parcel.acquisitionPrice,
        sec164Value: parcel.inheritedSec164Value,
        incidentalCost: parcel.inheritedIncidentalCost,
        standardPricePerSqmAtTransfer: parcel.standardPricePerSqmAtTransfer,
        transferArea: parcel.transferArea,
        allocatedTransferPrice: allocatedPrice,
        ownershipRatio: input.ownershipRatio,
      });
      sec163_9Proviso1 = sec?.detail;
      if (sec?.converted) {
        // ③ 환산취득가액 채택 — 추계라 환산 필지와 같이 개산공제(§163⑥ · 의제취득일 기준시가 base)·§97② 단서 비교.
        estimatedMode = true;
        acquisitionPrice = sec.detail.acquisitionPrice;
        standardAtAcq = sec.converted.standardAtAcq;
        standardAtTransfer = sec.converted.standardAtTransfer;
        estimatedDeduction = computeEstimatedDeduction(standardAtAcq, estimatedDeductionRate(parcel.isUnregistered), input.ownershipRatio);
        ({ expenses, swapApplied } = estimatedExpenses(parcel, acquisitionPrice, estimatedDeduction));
      } else {
        // 실지취득가액 방식(①② 채택이면 실지거래가액 의제 — 부대비용 가산까지 끝난 값)
        acquisitionPrice = sec ? sec.detail.acquisitionPrice : parcel.acquisitionPrice ?? 0;

        // 실가 모드도 swap 가능: 자본+양도비 분리 입력 시 합산, 아니면 legacy expenses
        const capExp = parcel.capitalExpenditure ?? 0;
        const trExp = parcel.transferExpense ?? 0;
        const swapEligible = parcel.capitalExpenditure !== undefined || parcel.transferExpense !== undefined;
        expenses = swapEligible ? (capExp + trExp) : (parcel.expenses ?? 0);
      }
    }

    // P-3: 양도차익
    // §97② 2호 단서 swap 시 필요경비 = 자본+양도비(expenses) 단독 → 환산취득가액 미차감.
    const rawGain = swapApplied
      ? allocatedPrice - expenses
      : allocatedPrice - acquisitionPrice - expenses;
    // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 손실 필지를 `Math.max(0, rawGain)`으로
    //   **절사**해 이익 필지와 통산되지 않았다(총차익이 손실분만큼 과대 → 세액 과대).
    //   소득세법 §102②·시행령 §167의2는 양도소득금액을 **소득별로 통산**하도록 한다 —
    //   같은 과세기간·같은 소득의 필지 간 차손은 차익에서 공제된다.
    //   다건 집계 경로(`transfer-tax-aggregate`의 손익통산)는 이미 통산하고 있어
    //   다필지 경로만 어긋난 내부 불일치였다.
    //   ⇒ 필지별 차익은 **부호를 보존**하고, 합산 단계에서 통산한다.
    const transferGain = rawGain;

    if (rawGain < 0) {
      warnings.push(
        `필지 ${parcel.id}: 양도손실 발생 (차익 ${rawGain.toLocaleString("ko-KR")}) — 이익 필지와 통산 (§102②)`,
      );
    }

    // P-4: 장기보유특별공제 (보유기간 기산일: effectiveAcquisitionDate 익일)
    // 장기보유특별공제는 §95②상 **양도차익에 공제율을 곱한 금액**이므로 차손 필지에는 없다.
    // (차손에 공제율을 곱하면 손실이 줄어 통산액이 왜곡된다.)
    // 표1(미등기 0%) + 비사업용 토지 연혁은 `multi-parcel-lthd.ts`.
    const lthd = resolveParcelLthd({
      gain: rawGain,
      acquisitionDate: effectiveAcquisitionDate,
      transferDate,
      isUnregistered: parcel.isUnregistered ?? false,
      nonBusinessLandRatio: input.nonBusinessLandRatio,
      ...(input.appurtenantHouseResidenceYears !== undefined
        ? { assetClass: "house" as const, residenceYears: input.appurtenantHouseResidenceYears }
        : { assetClass: "non_house" as const, residenceYears: 0 }),
    });
    parcelLthds.push(lthd);
    const { holdingYears, rate: longTermHoldingRate, deduction: longTermHoldingDeduction } = lthd;

    // 양도소득금액 — 차손 필지는 음수 그대로 넘겨 합산 단계에서 통산된다.
    const transferIncome = rawGain > 0 ? Math.max(0, rawGain - longTermHoldingDeduction) : rawGain;

    parcelResults.push({
      id: parcel.id,
      allocatedTransferPrice: allocatedPrice,
      // swap 발동 시 필요경비 = 나목(자본+양도비) 단독 → 환산취득가액은 차감·표시에서 제외(0).
      // 개산공제도 미적용(0), expenses에 directSide 노출 → 산식 reconcile(양도가 − 0 − 0 − directSide).
      acquisitionPrice: swapApplied ? 0 : acquisitionPrice,
      estimatedDeduction: swapApplied ? 0 : estimatedDeduction,
      expenses:
        estimatedMode
          ? (swapApplied ? expenses : 0)
          : expenses,
      swapApplied: swapApplied || undefined,
      expropriationValuationDetail,
      transferGain,
      holdingYears,
      longTermHoldingRate,
      longTermHoldingDeduction,
      ...(lthd.basis ? { lthdBasis: lthd.basis } : {}),
      transferIncome,
      ...(lthd.nblParts
        ? { nblPartIncome: { nonBusiness: lthd.nblParts.nonBusinessGain - lthd.nblParts.nonBusinessDeduction, business: lthd.nblParts.businessGain - lthd.nblParts.businessDeduction } }
        : {}),
      standardAtAcq,
      standardAtTransfer,
      effectiveAcquisitionArea,
      exchangeLandReductionApplied,
      didUseReplotting,
      effectiveAcquisitionDate,
      legalBasis: didUseReplotting
        ? TRANSFER.REPLOTTING_ACQ_DATE
        : exchangeLandReductionApplied
          ? TRANSFER.EXCHANGE_LAND_REDUCTION
          : undefined,
      ...(sec163_9Proviso1 && { sec163_9Proviso1 }),
      ...(commonShares[i] > 0 && { commonTransferExpenseShare: commonShares[i] }),
      ...(input.sec163_9Cause && { acquisitionCause: input.sec163_9Cause }),
      ...parcelExpenseEcho(parcels[i], estimatedMode && !swapApplied),
    });
  }

  // P-5: 합산
  const totalTransferGain = parcelResults.reduce((sum, r) => sum + r.transferGain, 0);
  const totalLongTermHoldingDeduction = parcelResults.reduce(
    (sum, r) => sum + r.longTermHoldingDeduction,
    0,
  );
  // 통산 후 합계가 음수면 과세 소득은 0이다(결손금 이월은 양도소득에 없다 — §102②).
  const totalTransferIncome = Math.max(
    0,
    parcelResults.reduce((sum, r) => sum + r.transferIncome, 0),
  );

  const nblPartLthd = sumParcelNblParts(parcelLthds, transferDate);
  return {
    parcelResults,
    ...(nblPartLthd ? { nblPartLthd } : {}),
    totalTransferPrice,
    totalTransferGain,
    totalLongTermHoldingDeduction,
    totalTransferIncome,
    warnings,
  };
}

/**
 * 환산 필지의 필요경비 — §97②2호 단서: 환산취득가액 + 개산공제 < 자본적지출 + 양도비면 뒤쪽을 필요경비 전체로(택일).
 * 환산 방식 필지와 §163⑨ 단서 1호에서 ③ 환산이 채택된 실가 필지가 같이 쓴다.
 */
function estimatedExpenses(
  parcel: ParcelInput,
  acquisitionPrice: number,
  estimatedDeduction: number,
): { expenses: number; swapApplied: boolean } {
  const capExp = parcel.capitalExpenditure ?? 0;
  const trExp = parcel.transferExpense ?? 0;
  const directSide = capExp + trExp;
  const swapEligible = parcel.capitalExpenditure !== undefined || parcel.transferExpense !== undefined;
  // 단서 적용: 자본+양도비를 필요경비로 (개산공제 대체) · 본문: 개산공제만 인정
  if (swapEligible && directSide > acquisitionPrice + estimatedDeduction) return { expenses: directSide, swapApplied: true };
  return { expenses: estimatedDeduction, swapApplied: false };
}

/**
 * 필요경비 구성 echo — **공통 양도비를 더하기 전 입력**에서 읽는다. `withCommonTransferExpense`는 legacy `expenses`를 자본적지출 자리로 옮기므로
 * 더한 뒤의 필지를 읽으면 나누지 않은 금액이 「자본적지출」로 적힌다.
 */
function parcelExpenseEcho(parcel: ParcelInput, lumpDeduction: boolean): Pick<ParcelResult, "capitalExpenditure" | "notDeductedExpense"> {
  const capExp = parcel.capitalExpenditure ?? 0;
  const entered = capExp + (parcel.transferExpense ?? 0);
  if (lumpDeduction) return entered > 0 ? { notDeductedExpense: entered } : {};
  const hasSplit = parcel.capitalExpenditure !== undefined || parcel.transferExpense !== undefined;
  return hasSplit || !((parcel.expenses ?? 0) > 0) ? { capitalExpenditure: capExp } : {};
}

/** 공통 양도비를 필지 안분 양도가액 비율로 나눈다 — 마지막 필지가 잔액을 흡수한다(Σ = 총액). 총액·양도가액이 0이면 모두 0. */
function splitCommonTransferExpense(total: number, allocatedPrices: readonly number[]): number[] {
  const sumPrice = allocatedPrices.reduce((s, v) => s + v, 0);
  if (!(total > 0) || !(sumPrice > 0)) return allocatedPrices.map(() => 0);
  let used = 0;
  return allocatedPrices.map((price, i) => {
    if (i === allocatedPrices.length - 1) return total - used;
    const share = safeMultiplyThenDivide(total, price, sumPrice);
    used += share;
    return share;
  });
}

/**
 * 필지에 공통 양도비 몫을 더한다 — 분리 필드(`capitalExpenditure`·`transferExpense`)로 넣어 §97②2호 단서 비교에도 들어가게 한다.
 * 분리 필드가 없던 필지는 legacy `expenses`(실가 필지의 직접 필요경비)를 자본적지출 자리로 옮겨 값을 잃지 않는다(엔진은 분리 필드가 있으면 그것만 읽는다).
 */
function withCommonTransferExpense(parcel: ParcelInput, share: number): ParcelInput {
  if (!(share > 0)) return parcel;
  const hasSplit = parcel.capitalExpenditure !== undefined || parcel.transferExpense !== undefined;
  return {
    ...parcel,
    capitalExpenditure: hasSplit ? parcel.capitalExpenditure : parcel.acquisitionMethod === "actual" ? parcel.expenses ?? 0 : 0,
    transferExpense: (parcel.transferExpense ?? 0) + share,
  };
}
