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
 * 중견기업은 정산기준일 2023.1.1. 이후만 배제(법률 제19195호 부칙 §2) — 「할증 배제 대상」 토글 안내 문구가 이를 알린다(declared 값을 따른다).
 */
import { applyPremiumPercent } from "../property-valuation/max-shareholder-premium-era";
import { resolveMaxShareholderPremiumEra } from "../property-valuation/max-shareholder-premium-era";
import { isOver50InputRequired } from "../property-valuation/max-shareholder-premium-era";
import type { PremiumPercent } from "../property-valuation/max-shareholder-premium-era";
import { isRealIsoDate } from "../utc-date";
import { deriveSettlementDate } from "./listing-gain-judge";
import type { ListingGainInput } from "./gift-deemed-input-phase3";

type PremiumSubject = Pick<
  ListingGainInput,
  "isMajorShareholder" | "isSurchargeExemptEntity" | "eventDate" | "settlementEvent" | "isMajorShareholderOver50"
>;

export const LISTING_GAIN_OVER_50_REQUIRED_MESSAGE =
  "§41의3 정산기준일이 2019.12.31. 이전이면 최대주주등의 100분의 50 초과 보유 여부에 따라 §63③ 가산율이 다릅니다(100분의 20·30). 50% 초과 보유 여부를 선택해야 합니다.";

/** 정산기준일 — 상장일(합병등기일)이 없으면 undefined(요건 판정을 안 하는 종전 경로) */
export function listingGainSettlementDate(a: Pick<ListingGainInput, "eventDate" | "settlementEvent">): string | undefined {
  // 날짜 오류는 요건 판정(`listingGainDateError`)이 따로 막는다 — 여기서는 던지지 않고 날짜 없음으로 본다
  return a.eventDate && isRealIsoDate(a.eventDate) ? deriveSettlementDate(a.eventDate, a.settlementEvent) : undefined;
}

/** 100분의 50 초과 입력이 필요한가 — 최대주주 + 배제 대상 아님 + 정산기준일이 2000.1.1.~2019.12.31. (⑧·⑫·UI 단일 술어) */
export function isListingGainOver50Required(a: PremiumSubject): boolean {
  if (a.isMajorShareholder !== true || a.isSurchargeExemptEntity === true) return false;
  return isOver50InputRequired({ isMaxShareholder: true, companySize: "large" }, listingGainSettlementDate(a));
}

export interface ListingGainPremium {
  percent: PremiumPercent;
  /** 정산기준일 1주당 평가가액 × (100+가산율) ÷ 100 */
  apply: (settlementPerSharePrice: number) => number;
  /** 정산기준일 2019.12.31. 이전인데 50% 초과 입력이 없어 20%로 계산했나(도달 불가 방어) */
  over50Missing: boolean;
  settlementDate?: string;
}

/** 최대주주 할증 가산율 — 할증 대상이 아니면 0 */
export function resolveListingGainPremium(a: PremiumSubject): ListingGainPremium {
  const on = a.isMajorShareholder === true && a.isSurchargeExemptEntity !== true;
  const settlementDate = listingGainSettlementDate(a);
  if (!on) return { percent: 0, apply: (v) => v, over50Missing: false, settlementDate };
  const era = resolveMaxShareholderPremiumEra({
    valuationDate: settlementDate,
    companySize: "large",
    isOver50: a.isMajorShareholderOver50,
  });
  return {
    percent: era.percent,
    apply: (v) => applyPremiumPercent(v, era.percent),
    over50Missing: era.over50Missing,
    settlementDate,
  };
}
