/**
 * 상증법 §63③ 최대주주 할증 연혁 게이트 — U-04 (비상장주식 리뷰 2026-11-28) · 평가기준일별 할증률(2026-12-06).
 *
 * 할증률·배제 사유·필수 입력을 평가기준일(상속개시일·증여일)로 가르는 단일 소스다. 상장(listed-stock.ts)·비상장 V2(max-shareholder-premium.ts)·
 * 간편 V1(property-valuation-stock.ts)·증여의제 상장이익(gift-deemed/listing-gain.ts)·⑧·⑫ 검증이 모두 이 모듈의 술어를 부른다.
 *
 * | 평가기준일 D          | 가산율                                  | 중소기업                       | 배제 사유                      |
 * |----------------------|----------------------------------------|-------------------------------|-------------------------------|
 * | ~1996.12.31.         | 구 상속세법 — 계산 범위 밖(⑧·⑫ 차단)      | —                             | —                             |
 * | 1997.1.1.~1999.12.31.| 100분의 10                              | 구분 없음                      | 없음                           |
 * | 2000.1.1.~2002.12.31.| 100분의 20, 50% 초과 100분의 30          | 구분 없음                      | 3년 계속 결손법인만             |
 * | 2003.1.1.~2004.12.31.| 100분의 20/30                           | 100분의 10/15                  | 결손 + 령 §53⑤ 1~6호          |
 * | 2005.1.1.~2019.12.31.| 100분의 20/30                           | 조특법 §100의2·§101로 제외      | 같음                           |
 * | 2020.1.1.~           | 100분의 20                              | 상증령 §53⑧9호로 제외           | 현행                           |
 *
 * 근거(KoreanLaw MCP 시행본 실독 2026-12-06): 1997.1.1.본 MST 51688 · 2000.1.1.본 MST 52170 · 2003.1.1.본 MST 51829 ·
 * 2019.12.25.본 MST 206048 · 령 §53 1999.1.1.(60446)·2000.1.1.(60437)·2001.1.1.(60434)·2002.1.1.(60450)·2003.1.1.(58327) ·
 * 조특법 §100의2(66205)·§101(205929). 적용례는 모두 「시행 후 최초로 상속이 개시되거나 증여하는 분부터」 — 평가기준일 기준.
 *
 * - 중견기업 제외: 2022.12.31. 개정(법률 제19195호)으로 신설. 부칙 §2 「이 법 시행 이후 상속이 개시되거나
 *   증여를 받는 경우부터 적용」 → 평가기준일(상속개시일·증여일) 2023.1.1. 이후만 배제. 그 전은 일반기업과 같이 가산.
 * - 중견기업 정의(상증령 §53⑦)는 대통령령 제33278호(2023.2.28.)로 신설됐고 §53에 대한 적용례가 없다.
 *   2023.1.1.~2.27. 구간은 법률 부칙대로 배제하되 「확인 필요」를 고지한다(사용자 결정 Q-1).
 * - 날짜를 모르면(간편 미리보기 등) 현행(중견기업 배제 · 50% 초과 단계 없음)으로 본다 — U-03 선례.
 * - 50% 초과 입력이 없는 2000~2019 구간 엔진 fallback은 100분의 20(중소 2003~2004는 10)이다 — 도달 불가 방어(⑧·⑫가 입력을 요구).
 *
 * 연혁 확인(KoreanLaw MCP 2026-12-06):
 * - 50% 판단 분모: 2017.1.1.부터 「의결권 있는 발행주식총수 또는 출자총액」(법률 제14388호 부칙 §2), 그 전 「발행주식총수등」 — 고지 문구에 반영.
 * - 령 §53⑧ 7호(상속·증여로 최대주주 아님)는 2003.1.1. 령 §53⑤6호부터 있었다. 8호(명의신탁)는 대통령령 제26960호(2016.2.5.) 신설 —
 *   부칙 §7 「시행 이후 평가하는 분부터」(평가 시점 기준). 4호는 제31446호(2021.2.17.)로 넓어짐 — 부칙 §8 「시행 이후 신고하는 경우부터」.
 *   2000~2002 법률은 결손만 제외하고 시행령에 위임하지 않았으므로 배제 사유 게이트는 평가기준일 2003.1.1.이 맞다.
 * - 2003~2004 중소기업 정의: 령 §53⑥이 소득세법 시행령 §167의2(2003)·§167의4(2004)를 인용 — 둘 다 직전 사업연도 종료일 현재 중소기업기본법 §2.
 * 확인 필요(범위 밖): 2009.1.1.부터 §60②(시가) 인정액에도 가산(MST 90469).
 */

import { isInhGift2028 } from "../inheritance-gift-2028";
import { isBefore } from "../utc-date";
import { isValid } from "../utc-date";
import { parseISO } from "../utc-date";
import { applyRateFraction } from "../tax-utils";
import { VALUATION } from "../legal-codes";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { migrateListedPremiumReason } from "../types/stock-premium-exclusion.types";

/** 중견기업 할증 제외 적용 시작 평가기준일 (상증법 법률 제19195호 부칙 §2) */
export const MID_SIZED_PREMIUM_EXCLUSION_FROM = parseISO("2023-01-01");
/** 중견기업 정의(상증령 §53⑦) 시행일 (대통령령 제33278호) */
export const MID_SIZED_DECREE_DEFINITION_FROM = parseISO("2023-02-28");
/** 100분의 30 가산 단계 폐지 평가기준일 (상증법 법률 제16846호 부칙 §2) */
export const PREMIUM_30_TIER_ABOLISHED_FROM = parseISO("2020-01-01");
/** 상증법 시행일 — 이 날 전 평가기준일은 구 상속세법 (법률 제5193호 부칙 §1·§13) */
export const PREMIUM_SUPPORTED_FROM = parseISO("1997-01-01");
/** 결손법인 제외·50% 초과 100분의 30 단계 신설 (법률 제6048호 부칙 §2) */
export const PREMIUM_TIER_ERA_FROM = parseISO("2000-01-01");
/** 중소기업 별도 가산율(법 §63③ 괄호)·령 §53⑤⑥ 신설 (법률 제6780호 부칙 §2 · 대통령령 제17828호) */
export const PREMIUM_DECREE_ERA_FROM = parseISO("2003-01-01");
/** 조특법 §100의2 시행 — 중소기업 최대주주등 할증 제외 */
export const PREMIUM_SME_TAX_SPECIAL_FROM = parseISO("2005-01-01");
/** §63③ 100분의 50 판단 분모가 「의결권 있는 발행주식총수 또는 출자총액」이 된 평가기준일 (법률 제14388호 부칙 §2) */
export const OVER50_VOTING_SHARES_BASE_FROM = parseISO("2017-01-01");
/** 상증령 §53⑥이 인용한 중소기업 정의 조문이 소득세법 시행령 §167의4로 바뀐 평가기준일 (대통령령 제18177호) */
const SME_DEF_167_4_FROM = parseISO("2004-01-01");

/** 평가기준일의 100분의 50 판단 분모 문구 */
function over50Base(d: Date): string {
  return isBefore(d, OVER50_VOTING_SHARES_BASE_FROM)
    ? "발행주식총수등"
    : `의결권 있는 발행주식총수 또는 출자총액(${VALUATION.PREMIUM_VOTING_SHARES_ADDENDA})`;
}

/** 같은 분모 문구 — §41의3 상장이익 할증 고지(정산기준일)가 쓴다. 날짜 없음 = 현행 문구 */
export function over50BaseLabel(valuationDate: EraDate): string {
  return over50Base(eraDate(valuationDate) ?? OVER50_VOTING_SHARES_BASE_FROM);
}

export type PremiumPercent = 0 | 10 | 15 | 20 | 30;
/** 평가기준일 당시 존재한 §63③ 배제 사유 범위 — none(없음) · loss_only(3년 계속 결손만) · all(현행 목록) */
export type PremiumReasonScope = "none" | "loss_only" | "all";
type EraDate = Date | string | undefined;

/** 할증률(소수) 표현 — 부동소수 산식을 피하려고 리터럴 맵으로만 만든다 */
const RATE_BY_PERCENT: Record<PremiumPercent, number> = { 0: 0, 10: 0.1, 15: 0.15, 20: 0.2, 30: 0.3 };
const PERCENT_BY_RATE = new Map<number, PremiumPercent>([
  [0, 0],
  [0.1, 10],
  [0.15, 15],
  [0.2, 20],
  [0.3, 30],
]);

export function premiumRateOf(percent: PremiumPercent): number {
  return RATE_BY_PERCENT[percent];
}

/** 소수 할증률 → 정수 퍼센트. 표에 없는 값은 undefined */
export function premiumPercentOfRate(rate: number): PremiumPercent | undefined {
  return PERCENT_BY_RATE.get(rate);
}

/** 금액 × (100 + 할증 퍼센트) ÷ 100 — 정수 곱셈 먼저·원 미만 절사. `1 + 0.15` 부동소수 곱 금지(100원 → 114원 오류) */
export function applyPremiumPercent(amount: number, percent: PremiumPercent): number {
  return applyRateFraction(amount, 100 + percent, 100);
}

function known(d: Date | undefined): d is Date {
  return !!d && isValid(d);
}

function eraDate(d: EraDate): Date | undefined {
  const x = toOptionalDate(d);
  return known(x) ? x : undefined;
}

/** 평가기준일에 중견기업이 할증 배제 대상인지. 날짜 없음·invalid = 현행(배제). */
export function isMidSizedPremiumExcluded(valuationDate: Date | undefined): boolean {
  if (!known(valuationDate)) return true;
  return !isBefore(valuationDate, MID_SIZED_PREMIUM_EXCLUSION_FROM);
}

/** 평가기준일이 상증법 시행(1997.1.1.) 전인가 — 구 상속세법 구간. 날짜 없음 = false */
export function isPremiumBeforeSupportedEra(d: EraDate): boolean {
  const D = eraDate(d);
  return !!D && isBefore(D, PREMIUM_SUPPORTED_FROM);
}

/**
 * 기업 규모(중소·중견·일반)가 할증률에 쓰이는 평가기준일인가. 2003.1.1. 전에는 중소기업 별도 가산율도,
 * 중견기업 구분도 없다(법률 제6780호 부칙 §2). 날짜 없음 = true(현행). UI는 이 술어로 규모 칸을 숨기고 ⑧·⑫는 요구하지 않는다.
 */
export function isCompanySizeRelevant(d: EraDate): boolean {
  const D = eraDate(d);
  return !D || !isBefore(D, PREMIUM_DECREE_ERA_FROM);
}

/** 평가기준일 당시 존재한 배제 사유 범위. 날짜 없음 = all(현행) */
export function premiumReasonScope(d: EraDate): PremiumReasonScope {
  const D = eraDate(d);
  if (!D) return "all";
  if (isBefore(D, PREMIUM_TIER_ERA_FROM)) return "none";
  if (isBefore(D, PREMIUM_DECREE_ERA_FROM)) return "loss_only";
  return "all";
}

export interface PremiumEraSubject {
  isMaxShareholder?: boolean;
  premiumExclusionReason?: string;
  companySize?: string;
  /** V2 「3년 계속 결손」 사실 토글(영업권 판정과 공용) — 상장·간편은 없음 */
  isContinuousLossLastThreeYears?: boolean;
  isMaxShareholderOver50?: boolean;
}

/**
 * 평가기준일 당시 없던 배제 사유를 골랐는가 — 엔진은 그 사유를 무시하고 고지하고, ⑧·⑫는 계산 전에 막는다.
 * 1999.12.31. 이전: 사유 선택 전부·결손 토글(V2) / 2000~2002: 결손 외 사유.
 * (V2의 결손 토글은 영업권 판정에도 쓰이는 사실 입력이라 최대주주 항목일 때만 본다.)
 */
export function isPremiumExclusionUnavailable(v: PremiumEraSubject, d: EraDate): boolean {
  if (!v.isMaxShareholder) return false;
  const scope = premiumReasonScope(d);
  if (scope === "all") return false;
  const reason = migrateListedPremiumReason(v.premiumExclusionReason);
  const chosen = reason !== "none";
  if (scope === "none") return chosen || v.isContinuousLossLastThreeYears === true;
  return chosen && reason !== "continuous_loss_3y";
}

/** 엔진용 — 당시 없던 사유를 걸러 낸 유효 사유(없으면 undefined) */
export function effectivePremiumReason(reason: string | undefined, d: EraDate): string | undefined {
  const scope = premiumReasonScope(d);
  const r = migrateListedPremiumReason(reason);
  if (r === "none") return undefined;
  if (scope === "all") return r;
  if (scope === "loss_only" && r === "continuous_loss_3y") return r;
  return undefined;
}

/**
 * 100분의 50 초과 보유 여부를 알아야 할증률이 정해지는가 (⑧·⑫·UI 단일 술어).
 * D∈[2000.1.1., 2019.12.31.] + 최대주주 + 할증이 0이 되는 사유가 없고 + (2005~2019 중소기업)이 아닐 때.
 * §53⑧2호(전부매각)는 게이트 결과를 모르므로 필수로 본다. 날짜 없음 = false(현행 — 50% 초과 단계 없음).
 */
export function isOver50InputRequired(v: PremiumEraSubject, d: EraDate): boolean {
  if (!v.isMaxShareholder) return false;
  const D = eraDate(d);
  if (!D) return false;
  if (isBefore(D, PREMIUM_TIER_ERA_FROM) || !isBefore(D, PREMIUM_30_TIER_ABOLISHED_FROM)) return false;
  if (v.companySize === "small" && !isBefore(D, PREMIUM_SME_TAX_SPECIAL_FROM)) return false;
  if (v.isContinuousLossLastThreeYears === true && premiumReasonScope(D) !== "none") return false;
  const reason = effectivePremiumReason(v.premiumExclusionReason, D);
  if (reason && reason !== "small_medium_enterprise" && reason !== "all_sold_within_6m") return false;
  return true;
}

export const PREMIUM_BEFORE_1997_MESSAGE =
  "§63③ 최대주주 할증 — 평가기준일이 1997.1.1. 전이면 구 상속세법 구간이라 이 계산이 지원하지 않습니다(1주당 평가 산식·할증 대상이 현행과 다릅니다). 직접 검토하세요.";

export const PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE =
  "§63③ 할증 배제 사유 — 평가기준일이 1999.12.31. 이전이면 배제 사유(결손법인 등)가 없었습니다(1997.1.1.~1999.12.31. 시행본은 최대주주등 주식에 일률 100분의 10 가산). 배제 사유를 「배제 사유 없음」으로 두고 3년 계속 결손 선택을 해제하세요.";

export const PREMIUM_REASON_UNAVAILABLE_2000_2002_MESSAGE =
  "§63③ 할증 배제 사유 — 평가기준일이 2002.12.31. 이전이면 배제 사유는 3년 계속 결손법인(법 본문)뿐이었습니다(상증령 §53⑤의 배제 사유는 2003.1.1. 신설). 배제 사유를 「배제 사유 없음」 또는 「3년 계속 결손」으로 바꾸세요.";

export const MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE =
  "§63③ 최대주주 할증 — 평가기준일이 2019.12.31. 이전(2000.1.1. 이후)이면 최대주주등이 발행주식총수등의 100분의 50을 초과 보유하는지에 따라 가산율이 다릅니다(100분의 20·30, 2003~2004 중소기업 100분의 10·15). 50% 초과 보유 여부를 선택해야 합니다.";

/** 배제 사유 불가 문구 — 평가기준일 구간별 */
export function premiumReasonUnavailableMessage(d: EraDate): string {
  return premiumReasonScope(d) === "none"
    ? PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE
    : PREMIUM_REASON_UNAVAILABLE_2000_2002_MESSAGE;
}

export interface PremiumEraInputIssue {
  field: "valuationDate" | "companySize" | "premiumExclusionReason" | "isMaxShareholderOver50";
  message: string;
}

/**
 * 연혁 입력 이슈 전부(⑧·⑫ 공용) — 1997 전이면 그것 하나만, 아니면 기업 규모(2003.1.1. 이후만 필수) · 당시 없던 사유 · 50% 초과 미입력 순.
 * `requireSize`는 상장·간편처럼 규모를 사용자가 고르는 입력에만 켠다(V2는 규모가 필수 enum이라 불필요).
 */
export function premiumEraInputIssues(
  v: PremiumEraSubject,
  d: EraDate,
  opts: { requireSize?: boolean } = {},
): PremiumEraInputIssue[] {
  if (!v.isMaxShareholder) return [];
  if (isPremiumBeforeSupportedEra(d)) return [{ field: "valuationDate", message: PREMIUM_BEFORE_1997_MESSAGE }];
  const issues: PremiumEraInputIssue[] = [];
  if (opts.requireSize && isCompanySizeRequiredButMissing(v, d)) {
    issues.push({ field: "companySize", message: MAX_SHAREHOLDER_COMPANY_SIZE_REQUIRED_MESSAGE });
  }
  if (isPremiumExclusionUnavailable(v, d)) {
    issues.push({ field: "premiumExclusionReason", message: premiumReasonUnavailableMessage(d) });
  }
  if (isOver50InputRequired(v, d) && v.isMaxShareholderOver50 === undefined) {
    issues.push({ field: "isMaxShareholderOver50", message: MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE });
  }
  return issues;
}

/** 첫 이슈 하나 (⑧ 단일 메시지 경로용) */
export function premiumEraInputIssue(v: PremiumEraSubject, d: EraDate): PremiumEraInputIssue | null {
  return premiumEraInputIssues(v, d)[0] ?? null;
}

export interface PremiumEraRate {
  percent: PremiumPercent;
  /** 규모(중소·중견)로 0이 된 근거 — 상증령 §53⑧9호 / 조특법 §100의2·§101 */
  smeExcludedBy?: "decree_53_8_9" | "tax_special";
  /** 100분의 50 초과 단계(30 · 중소 2003~2004 15)가 적용됐나 */
  tierApplied: boolean;
  /** 이 구간에서 50% 초과 여부가 필요한데 입력이 없어 낮은 가산율로 계산했나(도달 불가 방어) */
  over50Missing: boolean;
  /** 평가기준일이 1997.1.1. 전이라 1997.1.1. 시행본 규칙으로 계산했나(도달 불가 방어) */
  beforeSupport: boolean;
}

/**
 * 평가기준일별 할증률 — 배제 사유(§53⑧ 1~8호)는 호출처가 먼저 걸러 낸 뒤 호출한다. 규모·50% 초과만 본다.
 * 규모를 모르는 2003.1.1. 이후는 호출처 책임(상장: 0 · 간편: 할증 안 함) — 이 함수는 일반기업(large)으로 계산한다.
 */
export function resolveMaxShareholderPremiumEra(a: {
  valuationDate: EraDate;
  companySize?: string;
  isOver50?: boolean;
}): PremiumEraRate {
  const D = eraDate(a.valuationDate);
  const size = a.companySize;
  if (!D) {
    if (size === "small" || size === "medium") return { percent: 0, smeExcludedBy: "decree_53_8_9", tierApplied: false, over50Missing: false, beforeSupport: false };
    return { percent: 20, tierApplied: false, over50Missing: false, beforeSupport: false };
  }
  const beforeSupport = isBefore(D, PREMIUM_SUPPORTED_FROM);
  if (isBefore(D, PREMIUM_TIER_ERA_FROM)) return { percent: 10, tierApplied: false, over50Missing: false, beforeSupport };

  const tierEra = isBefore(D, PREMIUM_30_TIER_ABOLISHED_FROM);
  const over50Missing = tierEra && a.isOver50 === undefined;
  const tier = tierEra && a.isOver50 === true;
  const sizeRelevant = !isBefore(D, PREMIUM_DECREE_ERA_FROM);

  if (sizeRelevant && size === "small") {
    if (!isBefore(D, PREMIUM_SME_TAX_SPECIAL_FROM)) {
      return {
        percent: 0,
        smeExcludedBy: tierEra ? "tax_special" : "decree_53_8_9",
        tierApplied: false,
        over50Missing: false,
        beforeSupport: false,
      };
    }
    return { percent: tier ? 15 : 10, tierApplied: tier, over50Missing, beforeSupport: false };
  }
  if (sizeRelevant && size === "medium" && isMidSizedPremiumExcluded(D)) {
    return { percent: 0, smeExcludedBy: "decree_53_8_9", tierApplied: false, over50Missing: false, beforeSupport: false };
  }
  return { percent: tier ? 30 : 20, tierApplied: tier, over50Missing, beforeSupport: false };
}

/** 배제 사유(small_medium_enterprise) 화면·고지 문구 — 2005.1.1.~2019.12.31.은 조특법 근거 */
export function smePremiumExclusionBasisLabel(by: "decree_53_8_9" | "tax_special" | undefined): string {
  return by === "tax_special"
    ? `${VALUATION.SME_PREMIUM_TAX_SPECIAL} — 중소기업 최대주주등 주식 할증 제외`
    : "§53 ⑧ 9호 — 중소·중견기업";
}

export interface PremiumEraNoticeInput {
  companySize?: "small" | "medium" | "large";
  /** 엔진이 정한 할증률 (0 | 0.1 | 0.15 | 0.2 | 0.3) */
  premiumRate: number;
  /** 엔진이 정한 배제 사유 */
  exclusionReason?: string;
  valuationDate?: Date;
  /** 사용자가 입력한 50% 초과 보유 여부 */
  isOver50?: boolean;
  /** 상장주식 — 1997~1999 평가기간 고지용 */
  isListed?: boolean;
  /** 평가기준일 당시 없던 배제 사유를 골라 엔진이 무시했나 */
  reasonIgnored?: boolean;
  /** 규모(중소·중견)로 0이 된 근거 — 엔진 결과 echo */
  smeExcludedBy?: "decree_53_8_9" | "tax_special";
}

/** §63④ 저평가 상장주식 — 순자산가치·업종 구분·대상 최대주주가 대통령령 위임이라 계산하지 않는다 */
export const LISTED_STOCK_NAV_FLOOR_2028_NOTICE =
  `확인 필요: 평가기준일 2028.1.1. 이후 — 대통령령으로 정하는 최대주주등의 상장주식은 평가액이 순자산가치의 80%보다 낮으면 비상장주식 방식으로 평가합니다(${VALUATION.LISTED_STOCK_NAV_FLOOR}, 주가순자산비율 순위·밸류업 요건·자본잠식·조세회피 목적 없음 증명 등 예외). 순자산가치 계산 등이 시행령에 위임돼 이 평가액에는 반영하지 않았습니다.`;

/** 상장·비상장 공용 연혁 고지 문구 (문구 이원화 방지 — 단일 소스) */
export function maxShareholderPremiumEraNotices(p: PremiumEraNoticeInput): string[] {
  const notices: string[] = [];
  const d = known(p.valuationDate) ? p.valuationDate : undefined;
  const applied = p.premiumRate > 0;
  if (p.companySize === "medium" && applied) {
    notices.push(
      `${VALUATION.MAX_SHAREHOLDER_PREMIUM} 중견기업 할증 제외는 평가기준일 2023.1.1. 이후분부터 적용(${VALUATION.MID_SIZED_PREMIUM_EXCLUSION_ADDENDA}) — 그 전 평가기준일이라 중견기업 최대주주 주식에 일반기업과 같은 할증을 가산했습니다.`,
    );
  }
  if (
    d &&
    p.companySize === "medium" &&
    p.exclusionReason === "small_medium_enterprise" &&
    isBefore(d, MID_SIZED_DECREE_DEFINITION_FROM)
  ) {
    notices.push(
      `평가기준일 2023.1.1.~2023.2.27. — 법률 부칙(${VALUATION.MID_SIZED_PREMIUM_EXCLUSION_ADDENDA})대로 중견기업 할증을 배제했습니다. ${VALUATION.MID_SIZED_DEF} 중견기업 정의 시행(2023.2.28.) 전 구간 — 확인 필요.`,
    );
  }
  if (!d) return notices;

  if (isBefore(d, PREMIUM_SUPPORTED_FROM)) {
    notices.push(
      `확인 필요: 평가기준일 1997.1.1. 전은 구 상속세법 구간(${VALUATION.PREMIUM_PRE_1997_ADDENDA})이라 계산 범위 밖입니다. 1997.1.1. 시행본 규칙(100분의 10)으로 계산했습니다.`,
    );
  }
  if (isBefore(d, PREMIUM_TIER_ERA_FROM) && applied) {
    notices.push(
      `평가기준일 1999.12.31. 이전 — ${VALUATION.PREMIUM_10_ERA}: 결손법인·중소기업 제외와 50% 초과 단계가 없던 시기라 최대주주등 주식에 일률 100분의 10을 가산했습니다(적용례 ${VALUATION.PREMIUM_2000_ADDENDA} 이전 — 평가기준일 기준).`,
    );
    notices.push(
      p.isListed
        ? "확인 필요: 이 시기 상장주식 평가기간은 「평가기준일 전 3개월」(1997.1.1. 시행본 §63①1호 가목)이라 전후 2개월 평균과 다릅니다. 입력한 평균가가 당시 평가기간으로 계산됐는지 확인하세요."
        : "확인 필요: 이 시기 비상장주식 1주당 평가 산식은 현행 규정으로 계산했습니다(당시 상증령 §54 확인 필요).",
    );
  }
  if (p.reasonIgnored) {
    notices.push(
      `평가기준일 당시 없던 할증 배제 사유라 무시했습니다(${isBefore(d, PREMIUM_TIER_ERA_FROM) ? "1999.12.31. 이전은 배제 사유 없음" : "2002.12.31. 이전은 3년 계속 결손 외 배제 사유 없음 — 법 §63③ 본문 · " + VALUATION.PREMIUM_DECREE_53_ERA + " 2003.1.1. 신설"}).`,
    );
  }
  const tierEra = !isBefore(d, PREMIUM_TIER_ERA_FROM) && isBefore(d, PREMIUM_30_TIER_ABOLISHED_FROM);
  if (tierEra && applied) {
    if (p.isOver50 === true) {
      notices.push(
        `평가기준일 2019.12.31. 이전 — 최대주주등이 ${over50Base(d)}의 100분의 50을 초과 보유(입력)해 100분의 ${p.premiumRate === 0.15 ? 15 : 30}을 가산했습니다(종전 ${VALUATION.MAX_SHAREHOLDER_PREMIUM} 단서, ${VALUATION.PREMIUM_2000_ADDENDA}; 2020.1.1. 폐지 ${VALUATION.PREMIUM_30_TIER_ADDENDA}).`,
      );
    } else if (p.isOver50 === false) {
      notices.push(
        `평가기준일 2019.12.31. 이전 — 최대주주등이 ${over50Base(d)}의 100분의 50 이하를 보유(입력)해 100분의 ${p.premiumRate === 0.1 ? 10 : 20}을 가산했습니다(100분의 50 초과면 100분의 ${p.premiumRate === 0.1 ? 15 : 30} — 종전 ${VALUATION.MAX_SHAREHOLDER_PREMIUM} 단서, ${VALUATION.PREMIUM_2000_ADDENDA}).`,
      );
    } else if (p.isOver50 === undefined) {
      notices.push(
        `확인 필요: 평가기준일 2019.12.31. 이전 — 최대주주등이 ${over50Base(d)}의 100분의 50을 초과 보유하면 가산율이 100분의 30(중소기업 15)입니다. 50% 초과 보유 여부 입력이 없어 100분의 ${p.premiumRate === 0.1 ? 10 : 20}으로 계산했습니다.`,
      );
    }
  }
  if (isBefore(d, PREMIUM_DECREE_ERA_FROM) && !isBefore(d, PREMIUM_TIER_ERA_FROM) && applied && (p.companySize === "small" || p.companySize === "medium")) {
    notices.push(
      `평가기준일 2002.12.31. 이전 — 중소기업·중견기업 구분 없이 최대주주등 주식에 가산합니다(중소기업 별도 가산율은 ${VALUATION.PREMIUM_SME_RATE_ADDENDA}로 2003.1.1. 신설).`,
    );
  }
  if (p.companySize === "small" && applied && !isBefore(d, PREMIUM_DECREE_ERA_FROM) && isBefore(d, PREMIUM_SME_TAX_SPECIAL_FROM)) {
    notices.push(
      `평가기준일 2003.1.1.~2004.12.31. — 중소기업 최대주주등 주식은 100분의 10(50% 초과 100분의 15)을 가산합니다(${VALUATION.MAX_SHAREHOLDER_PREMIUM} 괄호, ${VALUATION.PREMIUM_SME_RATE_ADDENDA}). 중소기업 정의는 당시 상증령 §53⑥이 인용한 ${isBefore(d, SME_DEF_167_4_FROM) ? VALUATION.PREMIUM_SME_DEF_2003 : VALUATION.PREMIUM_SME_DEF_2004}(직전 사업연도 종료일 현재 「중소기업기본법」 §2에 따른 중소기업)입니다.`,
    );
  }
  if (p.isListed && isInhGift2028(d)) notices.push(LISTED_STOCK_NAV_FLOOR_2028_NOTICE);
  if (p.smeExcludedBy === "tax_special") {
    notices.push(
      `평가기준일 2005.1.1.~2019.12.31. — 중소기업 최대주주등 주식은 ${VALUATION.SME_PREMIUM_TAX_SPECIAL}에 따라 할증하지 않습니다(§63③ 본문 100분의 10·15 대신). 이 구간의 근거는 상증령 §53⑧9호가 아닙니다.`,
    );
  }
  return notices;
}

/**
 * ⑧·⑫ 공용 술어 — 배제 사유 9호(중소·중견기업)를 골랐는데 기업 규모가 일반기업.
 * 엔진은 9호를 규모·날짜로만 판정하므로 이 조합은 계산 전에 막는다(사용자 결정 Q-2 (a′)).
 */
export function isSmeReasonWithLargeSize(v: {
  isMaxShareholder?: boolean;
  premiumExclusionReason?: string;
  companySize?: string;
}): boolean {
  return (
    !!v.isMaxShareholder &&
    // 레거시 저장 코드(smb_med)도 9호다 — ⑫ preprocess·엔진과 같은 매핑
    migrateListedPremiumReason(v.premiumExclusionReason) === "small_medium_enterprise" &&
    v.companySize === "large"
  );
}

/** U-26 — 최대주주등인데 기업 규모 미입력 (비상장 간편평가 ⑧·⑫ 공용 문구 — 상장 ⑧과 같은 요구) */
export const MAX_SHAREHOLDER_COMPANY_SIZE_REQUIRED_MESSAGE =
  "§63③ 최대주주 할증 — 기업 규모(중소·중견·대기업)를 선택해야 합니다.";

export const SME_REASON_LARGE_SIZE_MESSAGE =
  "할증 배제 사유 「중소·중견기업」(9호)은 기업 규모로 판정합니다 — 기업 규모를 중소기업·중견기업으로 고르거나 배제 사유를 「배제 사유 없음」으로 바꾸세요.";

/** ⑧·⑫ 공용 — 최대주주등인데 기업 규모를 요구해야 하는가(규모가 할증률과 무관한 2003.1.1. 전에는 요구하지 않는다) */
export function isCompanySizeRequiredButMissing(v: { isMaxShareholder?: boolean; companySize?: string }, d: EraDate): boolean {
  return !!v.isMaxShareholder && !v.companySize && isCompanySizeRelevant(d);
}
