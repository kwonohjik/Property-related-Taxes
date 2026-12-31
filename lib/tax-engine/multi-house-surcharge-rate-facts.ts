/**
 * 다주택 중과 판정 메뉴 — 세율 영향 사실 묶음(MHS2612-MS-28 · MHS2612-MS-44).
 *
 * 세율 영향 카드(`rateImpact`)와 설명문 결론이 **같은 사실·같은 문장**을 쓰도록 한 곳에서 만든다 — 카드와 결론이 갈릴 수 없다.
 * 순수 모듈이다(서버 전용 의존 없음) — ⑤(클라이언트)는 `shortTermCompareEra`만 쓴다.
 *
 * 세율용 보유 월수는 엔진과 같은 leaf(`rateHoldingBasis`)가 센다 — 계산식을 다시 만들지 않는다.
 * 연혁 날짜도 새로 쓰지 않는다(엔진 연혁표 `resolveShortTermRate`에서 구한다).
 *
 * 여기서 다루지 않는 엔진 축: `suppressShortTermRate`(소득공제형 감면 — 판정 메뉴 5호·3호 선언은 감면을 싣지 않아 켜지지 않는다, P-09-V9 실측),
 * 자산 분류(판정 메뉴 양도 자산은 주택뿐이라 `housing_or_right`로 고정).
 */
import { format } from "./utc-date";
import { rateHoldingBasis } from "./rate-holding-months";
import { MULTI_HOUSE_SURCHARGE_START_DATE } from "./data/multi-house-surcharge-rate-history";
import { isRetroSurchargeReliefPeriod } from "./data/multi-house-surcharge-rate-history";
import { RETRO_SHORT_TERM_UNSETTLED } from "./data/amendment-2027-notice";
import { resolveShortTermRate } from "./data/short-term-rate-history";
import { MULTI_HOUSE, TRANSFER } from "./legal-codes";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import type { SurchargeReliefAnswer } from "./data/multi-house-surcharge-rate-history";
import type { TransferTaxInput } from "./types/transfer.types";
import type { SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import { judgeCarryoverEligibility } from "./transfer-tax-carryover-eligibility";
import { surchargeSimulationUnsupported } from "./surcharge-simulation-scope";

export type ShortTermClause = "104-1-2" | "104-1-3";

export interface ShortTermFact {
  holdingMonths: number;
  clause: ShortTermClause;
  /** 비교 임계(개월) — 2021.6.1. 전 양도(1년 미만 3호만)는 12, 그 뒤(2년 미만 2·3호)는 24 */
  thresholdMonths: 12 | 24;
}

export interface SurchargeRateFacts {
  isUnregistered: boolean;
  /** 카드 `rateLine`이 읽는 값과 같은 출처(`application.isRateSurchargeApplied`) */
  isRateSurchargeApplied: boolean;
  shortTerm: ShortTermFact | null;
  /** 판정 메뉴가 선언할 수 없는 사실 때문에 단기 줄이 달라질 수 있는 경우 — 확인 필요 문장을 붙인다 */
  shortTermCaveats: "gift_carryover"[];
  /** 단기 비교 규정의 인용 — 양도일 시행본의 항(`shortTermCompareCitation`) */
  compareCitation: string;
  /** ⑤ 세부담 시뮬레이션이 이 구성을 계산하는가 — 아니면 단기 줄이 ⑤를 가리키지 않는다(SR1225-62) */
  simulationSupported: boolean;
  /** 가산율 완화(§104⑧) 대상 답 — 완화 기간의 중과 주택에만 있다 */
  reliefHouse?: SurchargeReliefAnswer;
  /** SR1225-122 — 2026년 소급분(부칙 §14②) 완화 「예」: 비교 근거는 §104①2호 · 3호이고 부칙에 비교 규정이 없어 확인 필요다 */
  retroReliefShortTerm?: true;
}

/** 중과세율과 단기세율의 비교 — 2027.1.1. 이후 양도는 §104⑨(종전 ⑦ 후단이 옮겨 갔다 · 법률 제22151호). */
export const shortTermCompareCitation = (transferDate: Date): string =>
  format(transferDate, "yyyy-MM-dd") >= "2027-01-01" ? TRANSFER_AMENDMENT_2027.SURCHARGE_SHORT_TERM_COMPARE : MULTI_HOUSE.SURCHARGE_SHORT_TERM_COMPARE;

/**
 * 양도일의 §104⑦ 후단 단기 비교 임계. §104⑦ 시행(2018.4.1.) 전 양도는 null이다 — 연혁표만으로 고르면 시행 전 양도에 「§104 ⑦ 후단」을 인용하게 된다.
 * 연혁(P09-08 실측): 2018.4.1.~2021.5.31. 양도는 1년 미만(3호 40%)만 주택 특례세율이고, 2021.6.1. 이후는 1년 미만 70%(3호) · 1~2년 60%(2호)다.
 */
export function shortTermCompareEra(transferDate: Date): { thresholdMonths: 12 | 24; clauses: ShortTermClause[] } | null {
  if (format(transferDate, "yyyy-MM-dd") < MULTI_HOUSE_SURCHARGE_START_DATE) return null;
  if (resolveShortTermRate(transferDate, 17, "housing_or_right").rate !== null) return { thresholdMonths: 24, clauses: ["104-1-2", "104-1-3"] };
  if (resolveShortTermRate(transferDate, 5, "housing_or_right").rate !== null) return { thresholdMonths: 12, clauses: ["104-1-3"] };
  return null;
}

/** 엔진 세율 보유기간(leaf)으로 단기세율 호가 서는지 — 2·3호일 때만 non-null */
export function surchargeShortTermFact(input: TransferTaxInput): ShortTermFact | null {
  const era = shortTermCompareEra(input.transferDate);
  if (!era) return null;
  const { months } = rateHoldingBasis(input);
  const r = resolveShortTermRate(input.transferDate, months, "housing_or_right");
  if (r.rate === null || (r.clause !== "104-1-2" && r.clause !== "104-1-3")) return null;
  return { holdingMonths: months, clause: r.clause, thresholdMonths: era.thresholdMonths };
}

/**
 * MHS2612-MS-28 — 증여 취득의 이월과세 「확인 필요」 문장을 붙일지. 증여 사실(`giftHouseholdBasis`)을 알면 MS-02 반사실과 같은 leaf(`judgeCarryoverEligibility`)로 거른다 —
 * 관계가 배우자·직계존비속이 아니거나 부적격이면 이월과세가 서지 않아 확인할 것이 없다. 증여 사실을 모르면(직접 API 등) 모름 = 확인 필요로 붙인다.
 */
function giftCarryoverMayApply(engineInput: TransferTaxInput): boolean {
  if (engineInput.acquisitionCause !== "gift") return false;
  const basis = engineInput.giftHouseholdBasis;
  if (!basis) return true;
  const relation = basis.donorRelation;
  if (relation !== "spouse" && relation !== "lineal") return false;
  return judgeCarryoverEligibility(
    {
      giftRegistryDate: basis.giftDate,
      donorAcquisitionDate: basis.donorAcquisitionDate,
      useEstimatedAcquisition: false,
      giftTaxAmount: 0,
      giftDateValuation: 0,
      donorRelation: relation,
      donorDeceased: basis.donorDeceased,
    },
    engineInput.transferDate,
  ).isEligible;
}

export function buildSurchargeRateFacts(
  engineInput: TransferTaxInput,
  application: Pick<SurchargeApplication, "isRateSurchargeApplied" | "reliefHouse">,
  /** 판정 메뉴 비과세 판정의 전액 비과세 여부(`exemption.judgment.isExempt`) — 부분 과세는 과세분에 단기세율이 걸리므로 false여야 한다 */
  exemptionIsExempt: boolean,
): SurchargeRateFacts {
  const isUnregistered = engineInput.isUnregistered === true;
  // 미등기는 엔진 T-1이 ⑦·단기 비교 전에 70%를 돌려준다. 전액 비과세(§154① 단서 등)는 세액 0이라 단기세율을 말하지 않는다.
  const shortTerm = isUnregistered || exemptionIsExempt ? null : surchargeShortTermFact(engineInput);
  return {
    isUnregistered,
    isRateSurchargeApplied: application.isRateSurchargeApplied,
    shortTerm,
    // 엔진 `resolveRateBasis`는 단순 증여(`gift`)를 §104②2호 대상으로 보지 않고, 판정 메뉴에는 이월과세(§97의2①) 선언 칸이 없다 — 모름 = 확인 필요.
    shortTermCaveats: shortTerm && giftCarryoverMayApply(engineInput) ? ["gift_carryover"] : [],
    // SR1225-122(Q-48) — 소급분 완화 「예」는 종전 ⑦(후단 포함)을 부칙이 배제하므로 그 주택에 그대로 적용되는 단기세율 호를 인용한다.
    ...(shortTerm && application.reliefHouse === "yes" && isRetroSurchargeReliefPeriod(engineInput.transferDate)
      ? { compareCitation: CLAUSE_LABEL[shortTerm.clause], retroReliefShortTerm: true as const }
      : { compareCitation: shortTermCompareCitation(engineInput.transferDate) }),
    simulationSupported: surchargeSimulationUnsupported(engineInput) === null,
    ...(application.reliefHouse ? { reliefHouse: application.reliefHouse } : {}),
  };
}

const CLAUSE_LABEL: Record<ShortTermClause, string> = {
  "104-1-2": TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y,
  "104-1-3": TRANSFER.TAX_RATE_SHORT_UNDER_1Y,
};

/** 카드 단기 줄과 설명문 결론 추가 문장이 **같은 문자열**을 쓴다. 단기 비교가 없으면 null. 수치는 싣지 않는다(⑤에서 비교). */
export function shortTermRateNote(facts: SurchargeRateFacts): string | null {
  const s = facts.shortTerm;
  if (!s) return null;
  const years = s.thresholdMonths / 12;
  const base = facts.isRateSurchargeApplied
    ? facts.retroReliefShortTerm
      ? `보유 ${s.holdingMonths}개월로 ${years}년 미만이라 ${CLAUSE_LABEL[s.clause]} 세율로 계산한 세액과 비교해 큰 세액을 산출세액으로 합니다${facts.simulationSupported ? " — 금액은 ⑤ 세부담 시뮬레이션에서 확인하세요" : ""}. ${RETRO_SHORT_TERM_UNSETTLED}`
      : `보유 ${s.holdingMonths}개월로 ${years}년 미만이라 ${facts.compareCitation}에 따라 ${CLAUSE_LABEL[s.clause]} 세율로 계산한 세액과 비교해 큰 세액을 산출세액으로 합니다${facts.simulationSupported ? " — 금액은 ⑤ 세부담 시뮬레이션에서 확인하세요" : ""}.`
    : `보유 ${s.holdingMonths}개월이라 ${CLAUSE_LABEL[s.clause]} 세율로 계산한 세액과 기본세율 세액 중 큰 세액을 적용합니다(${TRANSFER.HIGHER_TAX_RULE}).`;
  return facts.shortTermCaveats.includes("gift_carryover")
    ? `${base} 배우자·직계존비속에게 증여받은 주택이면 이월과세(${TRANSFER.CARRYOVER_TAXATION})가 적용될 수 있고, 그때는 보유기간을 증여자가 취득한 날부터 세므로(${MULTI_HOUSE.SHORT_TERM_DONOR_START}) 달라질 수 있습니다 — 확인이 필요합니다.`
    : base;
}

/** ⑤ 입력 카드의 단기 보유 고지(MS-44) — 양도일 연혁에 맞춘다. era가 null(시행 전)이면 null → li를 그리지 않는다. 양도일을 모르면 기간 없는 문장. */
export function simulationShortTermNote(transferDate: Date | undefined): string | null {
  if (transferDate === undefined) {
    return `보유기간이 짧으면 단기 보유 세율과 비교해 큰 세액으로 계산합니다(${MULTI_HOUSE.SURCHARGE_SHORT_TERM_COMPARE}).`;
  }
  const era = shortTermCompareEra(transferDate);
  if (!era) return null;
  const rates = era.clauses.map((c) => CLAUSE_LABEL[c]);
  return `보유 ${era.thresholdMonths / 12}년 미만이면 단기 보유 세율(${rates.join("·")})과 중과세율 중 큰 세액으로 계산합니다(${shortTermCompareCitation(transferDate)}).`;
}
