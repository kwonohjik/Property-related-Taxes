/**
 * §41의3 상장이익 — 정산기준일 1주당 평가가액의 §63③ 최대주주 할증 (평가기준일별 가산율).
 *
 * 평가기준일 = 정산기준일: 령 §31의3① 1호 「정산기준일 현재 1주당 평가가액(법 제63조에 따라 평가한 가액)」(KoreanLaw MCP 2026-12-06 실독).
 * 정산기준일(`deriveSettlementDate`) = 상장일(합병등기일)부터 3개월이 되는 날, 보유자의 사망·증여·양도가 3개월 안에 있었으면 그날.
 * 구 상증령 §31의6 구간(2016.2.5. 전 취득)은 계산하지 않으므로 정산기준일은 2016년 이후다 — 2019.12.31. 이전 정산기준일이면
 * 법 §63③ 100분의 50 초과 단서(100분의 30)가 적용된다(법률 제16846호 부칙 §2). 규모(중소·중견)는 화면의 「할증 배제 대상」 토글로 이미 받는다.
 *
 * 중소기업: 2020.1.1. 전 정산기준일도 구 조특법 §101로 할증하지 않는다 — 국세청 재산세과-3673(2008.11.07.)이 §41의3 정산기준일
 * 1주당 평가가액(§63 평가)에 §101 특례가 적용된다고 회신(최대주주로부터 양도받은 주식 질의). 2020.1.1. 이후는 상증령 §53⑧9호.
 * 중견기업은 정산기준일 2023.1.1. 이후만 배제(법률 제19195호 부칙 §2) — 배제 사유 구분(`surchargeExemptKind`)이 `mid_sized`이면
 * 그 전 정산기준일은 일반기업과 같이 할증한다(`isListingGainSurchargeExempt`).
 */
import { applyPremiumPercent } from "../property-valuation/max-shareholder-premium-era";
import { resolveMaxShareholderPremiumEra } from "../property-valuation/max-shareholder-premium-era";
import { isOver50InputRequired } from "../property-valuation/max-shareholder-premium-era";
import { isMidSizedPremiumExcluded } from "../property-valuation/max-shareholder-premium-era";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { PremiumPercent } from "../property-valuation/max-shareholder-premium-era";
import { isRealIsoDate } from "../utc-date";
import { deriveSettlementDate } from "./listing-gain-judge";
import type { ListingGainInput } from "./gift-deemed-input-phase3";

type PremiumSubject = Pick<
  ListingGainInput,
  | "isMajorShareholder"
  | "isSurchargeExemptEntity"
  | "surchargeExemptKind"
  | "eventDate"
  | "settlementEvent"
  | "isMajorShareholderOver50"
>;

export const LISTING_GAIN_EXEMPT_KIND_REQUIRED_MESSAGE =
  "§63③ 단서 할증 배제 — 중견기업은 정산기준일 2023.1.1. 이후만 배제됩니다(법률 제19195호 부칙 §2). 배제 사유(중소기업·3년연속 결손법인 / 중견기업)를 선택해야 합니다.";

export const LISTING_GAIN_OVER_50_REQUIRED_MESSAGE =
  "§41의3 정산기준일이 2019.12.31. 이전이면 최대주주등의 100분의 50 초과 보유 여부에 따라 §63③ 가산율이 다릅니다(100분의 20·30). 50% 초과 보유 여부를 선택해야 합니다.";

/** 정산기준일 — 상장일(합병등기일)이 없으면 undefined(요건 판정을 안 하는 종전 경로) */
export function listingGainSettlementDate(a: Pick<ListingGainInput, "eventDate" | "settlementEvent">): string | undefined {
  // 날짜 오류는 요건 판정(`listingGainDateError`)이 따로 막는다 — 여기서는 던지지 않고 날짜 없음으로 본다
  return a.eventDate && isRealIsoDate(a.eventDate) ? deriveSettlementDate(a.eventDate, a.settlementEvent) : undefined;
}

/** 할증 배제 사유를 골랐는데 구분이 없는가 (⑧·⑫ 단일 술어) */
export function isListingGainExemptKindMissing(a: PremiumSubject): boolean {
  return a.isMajorShareholder === true && a.isSurchargeExemptEntity === true && !a.surchargeExemptKind;
}

/**
 * §63③ 단서로 할증하지 않는가 — 중소기업·3년연속 결손법인은 정산기준일과 관계없이(재산세과-3673 · §53⑧9호),
 * 중견기업은 정산기준일 2023.1.1. 이후만(법률 제19195호 부칙 §2). 정산기준일 없음 = 현행(배제).
 */
export function isListingGainSurchargeExempt(a: PremiumSubject): boolean {
  if (a.isSurchargeExemptEntity !== true) return false;
  if (a.surchargeExemptKind !== "mid_sized") return true;
  return isMidSizedPremiumExcluded(toOptionalDate(listingGainSettlementDate(a)));
}

/** 중견기업인데 정산기준일이 2023.1.1. 전이라 할증 배제를 받지 못했나 (결과 고지용) */
export function isListingGainMidSizedBeforeExclusion(a: PremiumSubject): boolean {
  return a.isSurchargeExemptEntity === true && a.surchargeExemptKind === "mid_sized" && !isListingGainSurchargeExempt(a);
}

/** 100분의 50 초과 입력이 필요한가 — 최대주주 + 배제 대상 아님 + 정산기준일이 2000.1.1.~2019.12.31. (⑧·⑫·UI 단일 술어) */
export function isListingGainOver50Required(a: PremiumSubject): boolean {
  if (a.isMajorShareholder !== true || isListingGainSurchargeExempt(a)) return false;
  return isOver50InputRequired({ isMaxShareholder: true, companySize: "large" }, listingGainSettlementDate(a));
}

export interface ListingGainPremium {
  percent: PremiumPercent;
  /** 정산기준일 1주당 평가가액 × (100+가산율) ÷ 100 */
  apply: (settlementPerSharePrice: number) => number;
  /** 정산기준일 2019.12.31. 이전인데 50% 초과 입력이 없어 20%로 계산했나(도달 불가 방어) */
  over50Missing: boolean;
  /** 정산기준일 2019.12.31. 이전이고 50% 이하 입력이라 100분의 20으로 계산했나(결과 고지용, SV-C1) */
  over50Within: boolean;
  settlementDate?: string;
}

/** 최대주주 할증 가산율 — 할증 대상이 아니면 0 */
export function resolveListingGainPremium(a: PremiumSubject): ListingGainPremium {
  const on = a.isMajorShareholder === true && !isListingGainSurchargeExempt(a);
  const settlementDate = listingGainSettlementDate(a);
  if (!on) return { percent: 0, apply: (v) => v, over50Missing: false, over50Within: false, settlementDate };
  const era = resolveMaxShareholderPremiumEra({
    valuationDate: settlementDate,
    companySize: "large",
    isOver50: a.isMajorShareholderOver50,
  });
  return {
    percent: era.percent,
    apply: (v) => applyPremiumPercent(v, era.percent),
    over50Missing: era.over50Missing,
    over50Within: isListingGainOver50Required(a) && a.isMajorShareholderOver50 === false,
    settlementDate,
  };
}
