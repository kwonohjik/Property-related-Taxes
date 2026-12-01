/**
 * STEP 0.35: 상업용건물·오피스텔 환산취득가 사전 처리 (소령 §164⑥ + §176조의2②2호 + §164⑨ 수용)
 *
 * transfer-tax-helpers.ts 800줄 정책 준수를 위해 분리 (2026-07-20, 상가 상속 §163⑨ 가드 추가 시).
 * 단방향 의존: transfer-tax.ts → applyCommercialBuildingStep → commercial-building-valuation.ts
 * 순환 방지: transfer-tax.ts / transfer-tax-helpers.ts를 import하지 않는다.
 */

import {
  applyExpropriationValuation,
  type ExpropriationValuationDetail,
} from "./transfer-tax-expropriation-valuation";
import {
  calculateCommercialBuildingValuation,
  type CommercialBuildingValuationResult,
} from "./commercial-building-valuation";
import type { TransferTaxInput } from "./types/transfer.types";
import { calcStdPriceMonths } from "./same-adjustment-period-std-price";
import { COMMERCIAL_FIRST_DISCLOSURE_FLOOR } from "./commercial-first-disclosure";
import { format, parseISO } from "./utc-date";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { round2 } from "@/lib/tax-engine/area-utils";

export interface CommercialBuildingStepResult {
  /** 엔진 input 덮어쓰기용 업데이트된 acquisitionPrice·expenses */
  acquisitionPrice: number;
  /** 개산공제액 (§163⑥ 취득당시기준시가 × 3%) */
  lumpSumDeduction: number;
  /** 상세 결과 (결과 카드 산식 표시용) */
  detail: CommercialBuildingValuationResult;
  /**
   * 공익수용 §164⑨ 1호 특례 산출근거 — 발동 시에만 존재.
   * 양도시 호별총액(환산 분모)을 min[호별고시가, 보상액, 보상기초] × 연면적으로 낮춘 근거.
   */
  expropriationValuationDetail?: ExpropriationValuationDetail;
  /**
   * §97②2호 단서 swap 발동 여부. 가목(환산취득가+개산공제) < 나목(자본적지출+양도비)이면 true.
   * swap은 이 STEP(단건 엔진 밖 재구성)에서 판정 → transfer-tax.ts가 result.swapApplied로 승격.
   */
  swapApplied?: boolean;
  /** §97②2호 단서 swap 비교 (capitalExpenditure·transferExpense 중 하나라도 입력 시). */
  swapComparison?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };
}

/**
 * STEP 0.35: 상업용건물·오피스텔 환산취득가 처리 (소령 §164⑥ + §176조의2②2호)
 *
 * propertyType === "commercial_building" + useEstimatedAcquisition === true +
 * commercialBuildingValuation 제공 시 환산취득가·개산공제를 계산하여
 * 파이프라인 input에 주입할 값을 반환.
 *
 * 단방향 의존: transfer-tax.ts → 이 함수 → commercial-building-valuation.ts
 *
 * @returns CommercialBuildingStepResult | undefined (분기 해당 없음 시 undefined)
 */
export function runCommercialBuildingStep(
  input: TransferTaxInput,
): CommercialBuildingStepResult | undefined {
  if (
    input.propertyType !== "commercial_building" ||
    !input.useEstimatedAcquisition ||
    !input.commercialBuildingValuation
  ) {
    return undefined;
  }

  const cbInput = input.commercialBuildingValuation;

  // 공익수용 §164⑨ 1호 — 양도시 호별총액(환산 분모)을 낮춘다. CB의 양도시 기준시가는
  // `unitPriceAtTransfer(원/㎡) × 연면적`이므로(§99①1호다목) 단건과 **동일 함수 재사용**
  // (원/㎡ ← unitPriceAtTransfer, 면적 ← 연면적). min[] 재구현 금지(dual-truth). 미발동 시 null.
  // 연면적은 CB 엔진(`calculateCommercialBuildingValuation`)과 같은 round2 값 — 분모 표시값이 실제 분모와 같아야 한다(G-15).
  const floorAreaTotal = round2(cbInput.exclusiveArea + cbInput.commonArea);
  const exprVal = applyExpropriationValuation({
    propertyType: input.propertyType,
    useEstimatedAcquisition: input.useEstimatedAcquisition,
    transferCause: input.transferCause,
    transferDate: input.transferDate,
    standardPricePerSqmAtTransfer: cbInput.unitPriceAtTransfer,
    transferArea: floorAreaTotal,
    compensationPerSqm: input.compensationPerSqm,
    compensationBasisStdPrice: input.compensationBasisStdPrice,
  });

  // 특례 발동 시 낮아진 ㎡당가액으로 재계산 — `:151`이 이 값 × 연면적으로 호별총액을 만든다.
  const effectiveCbInput = exprVal
    ? { ...cbInput, unitPriceAtTransfer: exprVal.detail.chosenPerSqm }
    : cbInput;

  // ⚠️ 표시-엔진 단일 진실: `applyExpropriationValuation`의 detail.denominator는 표시용으로 면적을
  //    round2(소수 2자리)해 산출한다. CB 실제 분모(`calculateCommercialBuildingValuation`)도 2026-11(G-15)부터
  //    round2 연면적을 쓰지만, 두 곳이 갈라지지 않도록 detail.denominator를 **실제 분모**(위 floorAreaTotal)로
  //    덮어쓰는 것은 그대로 둔다 — 결과 카드가 실제 계산과 일치하게 한다.
  const exprDetail = exprVal
    ? { ...exprVal.detail, denominator: multiplyByArea(exprVal.detail.chosenPerSqm, floorAreaTotal) }
    : undefined;

  // §164⑥ 단서 판정용 취득연도 — 이미 있는 acquisitionDate에서 파생한다.
  //
  // C(취득일 ~ 최초고시일 보유월수)는 **자산별 최초고시일**(`commercialBuildingValuation.firstDisclosureDate` — 영 §164⑥ 「해당 자산에 대하여
  // 국세청장이 최초로 고시한」, 리뷰 2026-11 G-12 (b))에서 파생한다. §164⑥ 산식 괄호 단서(§164⑧ 준용)에서만 쓰인다.
  // 날짜가 없는 입력(옛 API 호출·이 필드 신설 전 저장분)은 종전 의미인 2005-01-01로 읽는다.
  const firstDisclosure = resolveFirstDisclosureDate(cbInput.firstDisclosureDate);
  const monthsToFirst = monthsBetween(input.acquisitionDate, firstDisclosure);
  const detail = calculateCommercialBuildingValuation(
    {
      ...effectiveCbInput,
      acquisitionYear: input.acquisitionDate.getUTCFullYear(),
      ownershipRatio: input.ownershipRatio,
      // §163⑥1호 단서 — 미등기양도자산 개산공제율 0.3%. `ownershipRatio`와 같은 파생 주입이라
      // API 신규 필드가 없다(⑫⑬⑭ 동기화 불필요). 서브엔진 재판정 금지 — 원값을 그대로 내린다.
      isUnregistered: input.isUnregistered,
      ...(monthsToFirst > 0 && { holdingMonthsToFirstDisclosure: monthsToFirst }),
    },
    input.transferPrice,
  );

  return {
    acquisitionPrice: detail.estimatedAcquisitionTotal,
    lumpSumDeduction: detail.estimatedDeductionTotal,
    // 표시 echo — 계산은 위 C(`holdingMonthsToFirstDisclosure`)가 이미 반영했다(결과 카드 「최초고시시(YYYY-MM-DD)」 라벨용)
    //   날짜를 받은 pre_disclosure 입력만 싣는다 — post_disclosure는 C를 쓰지 않고, 날짜 없는 옛 호출의 결과는 종전과 같은 모양이다.
    detail: cbInput.isPreDisclosure === true && cbInput.firstDisclosureDate ? { ...detail, firstDisclosureDate: format(firstDisclosure, "yyyy-MM-dd") } : detail,
    expropriationValuationDetail: exprDetail,
  };
}

/**
 * STEP 0.35 오케스트레이션 — 상가 환산 성공 시 `effectiveInput`을 실가 경로로 교체.
 *
 * `runCommercialBuildingStep`이 §164⑥·§176의2②2호·§164⑨ 환산을 수행하면, 그 결과
 * (환산취득가·개산공제)를 실가처럼 주입하고 `useEstimatedAcquisition: false`로 내린다.
 */
export function applyCommercialBuildingStep(
  input: TransferTaxInput,
  /** 의제취득일 전 상속에서 3자 max가 ③(환산·추계)을 채택했는가 — STEP 0.45 결과 */
  preDeemedConvertedSelected = false,
): {
  effectiveInput: TransferTaxInput;
  cbStep: CommercialBuildingStepResult | undefined;
} {
  if (input.propertyType !== "commercial_building" || !input.useEstimatedAcquisition) {
    return { effectiveInput: input, cbStep: undefined };
  }
  // §163⑨: 상속 자산은 상속개시일 상증법 §60~66 평가액을 취득당시 실지거래가액으로 본다(환산 아님).
  // STEP 0.45(transfer-tax.ts:126)가 STEP 0.35(:325)보다 먼저 실행되어 input.acquisitionPrice를
  // 상속개시일 평가액으로 이미 세팅했으므로, 상속이면 환산을 건너뛴다.
  // ⚠️ useEstimatedAcquisition=false 명시 해제 필수 — calcTransferGain 실가 경로(transfer-tax-helpers.ts:351)가
  //    input.acquisitionPrice(상속평가액)를 직접 차감한다. true로 두면 환산식(:318, standardPriceAtAcquisition
  //    기반)으로 빠져 상속평가액이 무시된다. 개산공제(§163⑥)는 환산 전용 → 상속 미적용.
  // ⚠️ 단, 의제취득일 전 상속에서 3자 max가 **③(§176조의2④ 환산)을 채택**했으면 그 결과는 추계다 —
  //    STEP 0.45(`applyResultToInput`)가 이미 추계 플래그·의제취득일 기준시가를 실었으므로 그대로 둔다.
  //    여기서 실가로 내리면 ③ 금액을 실가로 차감해 개산공제(§163⑥)와 §97②2호 단서 swap이 빠지고,
  //    자본적지출까지 함께 차감된다(probe C4: ③ 460M + 자본적지출 5억 → 양도차익 −40,000,000).
  //    상가 자체 환산(runCommercialBuildingStep)도 타지 않는다 — 비교에 쓴 ③과 같은 산식이어야 한다.
  if (input.acquisitionCause === "inheritance") {
    if (preDeemedConvertedSelected) return { effectiveInput: input, cbStep: undefined };
    return { effectiveInput: { ...input, useEstimatedAcquisition: false }, cbStep: undefined };
  }
  const cbStep = runCommercialBuildingStep(input);
  if (!cbStep) return { effectiveInput: input, cbStep: undefined };
  // §97②2호 단서 swap: 가목(환산취득가+개산공제) < 나목(자본적지출+양도비)이면 나목을 필요경비 '전체'로.
  // 이 STEP은 useEstimatedAcquisition=true 확정(진입 게이트 :108) → 환산 전용 단서 대상.
  // 재구성 후 useEstimatedAcquisition=false로 내려 calcTransferGain 실가 경로를 타므로 엔진 내장 swap이
  // 발동하지 못한다 → 여기서 직접 판정하고 acquisitionPrice=0(환산취득가 미차감)·expenses=나목으로 재구성.
  const directSide = (input.capitalExpenditure ?? 0) + (input.transferExpense ?? 0);
  const swapEligible = input.capitalExpenditure !== undefined || input.transferExpense !== undefined;
  // §97③ 감가상각비 — 가목은 공제 **전** 값으로 비교한다(`calcNecessaryExpense`와 같은 비교식 · 사용자 결정 2026-10-20).
  const estimatedSide = cbStep.acquisitionPrice + cbStep.lumpSumDeduction;
  const swapToDirect = swapEligible && directSide > estimatedSide; // 동률은 본문(단서 "적은 경우")
  return {
    effectiveInput: {
      ...input,
      useEstimatedAcquisition: false,
      // §97②2호: 나목 채택 시 환산취득가 미차감(=0)·필요경비=나목. 본문은 환산취득가+개산공제.
      acquisitionPrice: swapToDirect ? 0 : cbStep.acquisitionPrice,
      expenses: swapToDirect ? directSide : cbStep.lumpSumDeduction,
      capitalExpenditure: undefined,
      transferExpense: undefined,
      // 본문이면 `calcTransferGain` 실가 축이 환산취득가에서 감가상각비를 공제한다(여기서 또 빼지 않는다).
      // swap이면 환산취득가를 차감하지 않으므로(acquisitionPrice 0) 공제할 취득가액이 없다.
      depreciationAmount: swapToDirect ? undefined : input.depreciationAmount,
    },
    cbStep: {
      ...cbStep,
      swapApplied: swapToDirect,
      swapComparison: swapEligible
        ? { estimatedSide, directSide, chosen: swapToDirect ? "direct" : "estimated" }
        : undefined,
    },
  };
}

/**
 * 자산별 최초고시일 → Date. 없으면 종전 의미(2005-01-01).
 * ⚠️ 값이 **있는데** Date가 아니거나 Invalid이면 던진다 — `calcStdPriceMonths`는 그런 입력에 0을 돌려줘 변환 누락이 「C가 조용히 빠짐」으로 나타난다
 *    (route가 문자열을 그대로 넘기면 `Date < string` silent false와 같은 함정 — `lib/api/date-coerce.ts`의 `toDate`가 ⑭에서 변환한다).
 */
function resolveFirstDisclosureDate(value: Date | undefined): Date {
  if (value === undefined) return parseISO(COMMERCIAL_FIRST_DISCLOSURE_FLOOR);
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new Error("commercialBuildingValuation.firstDisclosureDate는 유효한 Date여야 합니다 (⑭ route에서 toDate로 변환)");
  }
  return value;
}

/**
 * 두 날짜 사이 개월 수 — §164⑧ 준용의 C(보유기간 월수).
 *
 * ⚠️ **2026-08-24 정정** — 종전 구현은 달력 월 차이(`raw`)를 그대로 썼고, 주석은
 * *"일자가 도달했으면 정확히 raw개월 경과"*라고 단정했다. **끝수를 놓쳤다**:
 * 응당일에 도달한 **뒤에도** 남는 일수가 있으면 시행규칙 §80⑤(*"1월미만의 일수는 1월로
 * 한다"*)에 따라 한 달을 더 올려야 한다. 실측 `2005-09-07 → 2006-06-10`은 만 9개월 경과
 * 후 4일이 남아 **10월**인데 종전 구현은 9를 반환했다.
 *
 * ⇒ §80⑤ 축의 단일 출처인 `calcStdPriceMonths`에 위임한다(초일산입 예규 재산 46014-205 포함).
 *   `transfer-tax-aggregate-helpers.ts`의 동명 `monthsBetween`은 **보유기간 내림** 축
 *   (§95 장기보유특별공제·§104 세율)이라 **별개다 — 통합하지 않는다.**
 */
function monthsBetween(from: Date, to: Date): number {
  return calcStdPriceMonths(from, to);
}
