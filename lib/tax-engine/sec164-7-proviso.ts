/**
 * 「소득세법 시행령」 §164⑦ 산식 분모의 괄호 단서(§164⑧ 준용) — 발동 판정과 대체 분모의 단일 소스.
 *
 * 「취득당시의 가액과 최초로 공시한 주택가격 공시당시의 가액이 동일한 경우에는 제8항의 규정을 준용한다」
 *   분모 = 취득당시 합계 + (취득당시 합계 − 전기 합계) × 보유월수(취득일~최초공시일) ÷ 조정월수 — 「소득세법 시행규칙」 §80①1호 가목
 *
 * 최초공시가 취득 다음 연도 말일 뒤(같은 항 2호)면 비율 1이 법령 값이라 준용하지 않는다.
 * 비율 100% 한도 적용·분모 하한 미적용은 §164⑥ 준용의 결정을 따른다(`calcSec164_8AdjustedDenominator` 주석 — 재제안 금지).
 * 엔진·서버 검사(⑫)·화면(⑤)·검증(⑧)이 모두 이 함수로 판정한다.
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 */
import { calcStdPriceMonths, classifySameAdjustmentPeriod } from "./same-adjustment-period-std-price";
import { calcSec164_8AdjustedDenominator } from "./commercial-building-valuation";
import { REDEVELOPMENT, TRANSFER } from "./legal-codes";
import { DEEMED_ACQUISITION_DATE } from "./types/inheritance-acquisition.types";

/** 전기(취득당시 기준시가 결정일 전일 현재) 자료 — 사용자가 채우는 3값 */
export interface Sec164_7PriorInputs {
  /** 전기 토지 ㎡당 개별공시지가 (원/㎡) */
  priorLandPricePerSqm?: number;
  /** 전기 건물 기준시가 (원, 총액) — 0 허용, 미입력(undefined)은 자료 없음 */
  priorBuildingStdPrice?: number;
  /** 기준시가 조정월수 — 시행규칙 §80②1호 */
  stdPriceAdjustMonths?: number;
}

/** 준용이 분모에 반영된 내역(결과 표시용 echo) */
export interface Sec164_8AppliedDetail {
  priorLandPricePerSqm: number;
  priorBuildingStdPrice: number;
  /** 전기 토지·건물 기준시가 합계 */
  priorSum: number;
  /** 취득일 ~ 최초공시일 월수(1월 미만은 1월) */
  holdingMonths: number;
  adjustMonths: number;
  /** 보유월수가 조정월수를 넘어 비율을 100%로 제한했는가 */
  capApplied: boolean;
  /** 최초공시 당시 합계를 대신하는 분모 */
  denominator: number;
}

export type Sec164_7Proviso =
  | { kind: "not_applicable" }
  | { kind: "needs_input" }
  | { kind: "applied"; detail: Sec164_8AppliedDetail };

export function resolveSec164_7Proviso(
  args: {
    sumAtAcq: number;
    sumAtFirst: number;
    landArea: number;
    acquisitionDate: Date;
    firstDisclosureDate: Date;
  } & Sec164_7PriorInputs,
): Sec164_7Proviso {
  // 1984.12.31. 이전 취득은 1985.1.1. 취득으로 의제한다 — 연도 판정·보유월수 모두 그날부터(§164⑦ 적용 게이트 `isPhdEligible`과 같다).
  const acquisitionDate =
    args.acquisitionDate.getTime() < DEEMED_ACQUISITION_DATE.getTime() ? DEEMED_ACQUISITION_DATE : args.acquisitionDate;
  // 최초공시일 이후 취득은 §164⑦ 대상이 아니다
  if (acquisitionDate.getTime() >= args.firstDisclosureDate.getTime()) return { kind: "not_applicable" };
  const cls = classifySameAdjustmentPeriod({
    standardPriceAtAcquisition: args.sumAtAcq,
    // §164⑦ 준용에서 「양도」 자리는 「최초공시」다
    standardPriceAtTransfer: args.sumAtFirst,
    acquisitionDate,
    transferDate: args.firstDisclosureDate,
  });
  if (cls !== "clause_1") return { kind: "not_applicable" };

  const { priorLandPricePerSqm: land, priorBuildingStdPrice: building, stdPriceAdjustMonths: adjustMonths } = args;
  if (!land || land <= 0 || building === undefined || building < 0 || !adjustMonths || adjustMonths <= 0) {
    return { kind: "needs_input" };
  }
  const priorSum = land * args.landArea + building;
  const holdingMonths = calcStdPriceMonths(acquisitionDate, args.firstDisclosureDate);
  const denominator = calcSec164_8AdjustedDenominator(args.sumAtAcq, priorSum, holdingMonths, adjustMonths);
  // 전기가 취득당시의 두 배를 넘어 분모가 0 이하면 산식이 성립하지 않는다 — 입력을 다시 받는다.
  if (denominator === null) return { kind: "needs_input" };
  return {
    kind: "applied",
    detail: {
      priorLandPricePerSqm: land,
      priorBuildingStdPrice: building,
      priorSum,
      holdingMonths,
      adjustMonths,
      capApplied: holdingMonths > adjustMonths,
      denominator,
    },
  };
}

/** 전기 자료가 없을 때의 서버·엔진 공통 문구 */
export const SEC164_7_PRIOR_REQUIRED_MESSAGE =
  `취득당시와 최초공시 당시의 토지·건물 기준시가 합계가 같습니다 — ${REDEVELOPMENT.PRE_DISCLOSURE_PROVISO} 산식 괄호 단서에 따라 ` +
  `${TRANSFER.SAME_ADJ_PERIOD_BASE}을 준용하므로 전기(취득 직전 고시분)의 토지 단가·건물 기준시가와 기준시가 조정월수가 필요합니다`;

/** 토지와 건물을 다른 날 취득한 주택 — 「취득당시」가 하나가 아니라 준용 산정을 하지 않는다 */
export const SEC164_7_SEPARATE_DATES_MESSAGE =
  `취득당시와 최초공시 당시의 토지·건물 기준시가 합계가 같습니다 — ${REDEVELOPMENT.PRE_DISCLOSURE_PROVISO} 산식 괄호 단서에 따라 ` +
  `${TRANSFER.SAME_ADJ_PERIOD_BASE}을 준용해야 하는데, 토지와 건물의 취득일이 달라 준용 가액을 계산하지 않습니다`;

/**
 * 전기 자료를 받지 않는 경로(겸용주택·감면 조문·상속주택)가 준용 대상인가 — 대상이면 계산하지 않고 막는다.
 * 비율 1로 계산하면 최초공시 가격이 그대로 취득당시 가액이 된다.
 */
export function needsSec164_8(args: Omit<Parameters<typeof resolveSec164_7Proviso>[0], keyof Sec164_7PriorInputs>): boolean {
  return resolveSec164_7Proviso(args).kind !== "not_applicable";
}

/** 위 경로의 공통 문구. `clause`는 공동주택 국세청 첫 고시(§164⑥)만 다르고 괄호 단서는 같다. 뒤에 직접 입력하는 방법을 붙인다. */
export function sec164_8UnsupportedMessage(clause: "§164⑥" | "§164⑦" = "§164⑦"): string {
  return (
    `취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다 — 소득세법 시행령 ${clause} 산식 괄호 단서에 따라 §164⑧을 준용해야 하는데, ` +
    `이 화면은 준용 가액을 계산하지 않습니다`
  );
}

/**
 * 직접 받은 준용 가액의 하한 — 준용 가액 = 최초공시 가격 × S ÷ (S + (S − P) × 월수 비율), 전기 합계 P > 0 · 월수 비율 ≤ 1이라
 * 분모가 2S보다 작다. 그래서 가액은 늘 최초공시 가격의 절반보다 크다(전기 자료 없이 알 수 있는 범위는 여기까지다).
 */
export function isSec164_8DirectPriceTooLow(directPrice: number, firstDisclosureHousingPrice: number): boolean {
  return directPrice < Math.floor(firstDisclosureHousingPrice / 2);
}

export const SEC164_8_DIRECT_PRICE_TOO_LOW_MESSAGE =
  "입력한 §164⑧ 준용 가액이 최초공시 개별주택가격의 절반보다 작습니다 — 소득세법 시행규칙 §80①1호 가목 산식으로는 절반보다 큰 금액만 나옵니다. " +
  "건물 전체(지분 100%) 기준으로 산정한 가액인지 확인하세요";
