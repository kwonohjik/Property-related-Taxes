/**
 * 조특법 특례(창업자금 §30의5 · 가업승계 §30의6) 상속세 연계 조항 인용 — 상속개시일에 시행 중이던 항 번호.
 *
 * 항 번호 연혁(2026-12-20 KoreanLaw MCP 실독 — 상수 주석에 MST):
 *   - §30의5 기간 무관 가산·§24 3호 제외: 2022.12.31.까지 ⑧ · 2023.1.1.부터 ⑨ (2006.1.1. 신설본부터 2022까지 ⑧)
 *   - §30의5 §28② 배제 공제·비환급: 2022.12.31.까지 ⑨ · 2023.1.1.부터 ⑩
 *   - §30의6 준용 항: 2019.12.31.까지 ③ · 2020.1.1.~2023.12.31. ④ · 2024.1.1.부터 ⑤ (§30의6은 2008.1.1. 신설 — 그 전 개시분은 ③으로 둔다)
 *
 *   - §30의5 신고세액공제 배제(증여세 — 증여일 기준): 2022.12.31.까지 ⑩ · 2023.1.1.부터 ⑪
 *
 * 날짜가 비어 있으면(입력 전) 현행 번호. 날짜는 "YYYY-MM-DD" 문자열 비교.
 */

import { TAX_CREDIT } from "./legal-codes";

/** §30의5 기간 무관 가산·§24 3호 제외 조항 */
export function startupAggregationCitation(deathDate?: string): string {
  return deathDate && deathDate < "2023-01-01"
    ? TAX_CREDIT.STARTUP_FUND_AGGREGATION_PRE_2023
    : TAX_CREDIT.STARTUP_FUND_AGGREGATION;
}

/** §30의5 특례 증여세액 공제(§28② 배제)·비환급 조항 */
export function startupTaxCreditCitation(deathDate?: string): string {
  return deathDate && deathDate < "2023-01-01"
    ? TAX_CREDIT.STARTUP_FUND_TAX_CREDIT_PRE_2023
    : TAX_CREDIT.STARTUP_FUND_TAX_CREDIT;
}

/**
 * §30의5 신고세액공제(상증법 §69②) 배제 조항 — 증여세 쪽이라 **증여일** 시행본의 항 번호를 받는다.
 * 2006.1.1. 신설본부터 2022.12.31.까지 ⑩ · 2023.1.1.(법률 제19199호)부터 ⑪. 가업승계 준용 항
 * (`familyBusinessAppliesStartupCitation`)의 준용 범위는 전 시기 이 항을 포함한다(③·④ ⑦~⑫, 2023 ④·현행 ⑤ ⑧~⑬).
 */
export function startupNoFilingCreditCitation(giftDate?: string): string {
  return giftDate && giftDate < "2023-01-01"
    ? TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT_PRE_2023
    : TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT;
}

/** §30의6 — 가업승계 주식등 증여에 §30의5 상속세 연계 항을 준용하는 항 */
export function familyBusinessAppliesStartupCitation(deathDate?: string): string {
  if (!deathDate) return TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES;
  if (deathDate < "2020-01-01") return TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES_PRE_2020;
  if (deathDate < "2024-01-01") return TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES_2020_2023;
  return TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES;
}

/** 「{§30의5 항}[ part], 가업승계는 {§30의6 항} 준용」 */
function withFamilyBusiness(startup: string, deathDate: string | undefined, part: string): string {
  return `${startup}${part ? ` ${part}` : ""}, 가업승계는 ${familyBusinessAppliesStartupCitation(deathDate)} 준용`;
}

/** 특례 증여세액 공제 인용 + 가업승계 준용 항 (예: 「조특법 §30의5⑩ 후단, 가업승계는 조특법 §30의6⑤ 준용」) */
export function specialCreditCitation(deathDate?: string, part = ""): string {
  return withFamilyBusiness(startupTaxCreditCitation(deathDate), deathDate, part);
}

/**
 * 특례 재산에 일반 증여를 가산하지 않는 조항 — 신고세액공제 배제와 같은 항(§30의5, **증여일** 기준).
 * 예: 「조특법 §30의5⑪, 가업승계는 조특법 §30의6⑤ 준용」
 */
export function specialNoPriorAdditionCitation(giftDate?: string): string {
  return withFamilyBusiness(startupNoFilingCreditCitation(giftDate), giftDate, "");
}

/** 기간 무관 가산·§24 3호 제외 인용 + 가업승계 준용 항 (예: 「조특법 §30의5⑨, 가업승계는 조특법 §30의6⑤ 준용」) */
export function specialAggregationCitation(deathDate?: string): string {
  return withFamilyBusiness(startupAggregationCitation(deathDate), deathDate, "");
}
