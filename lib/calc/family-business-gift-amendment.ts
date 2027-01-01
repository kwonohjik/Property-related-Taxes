/**
 * 가업승계 증여세 과세특례(조특법 §30의6) 2027.7.1. 개정 — 금번 증여 차단 문구(⑤·⑧·⑫ 단일 소스는
 * special-treatment-era-rule.ts `specialTreatmentEraMessage`)와 사전증여 행 안내
 *
 * 법률 제22152호(2026.12.22., MST 292831 — KoreanLaw MCP 2027-01-02 원문 실독): §30의6① 가업 요건이 상증법 §18의2①1호
 * (20년 이상), 한도가 경영 연수 × 20억(50년 이상 1,000억)으로 바뀌고 ⑦ 업종 안분(대통령령 위임)이 신설됐다.
 * 부칙 §1 1호(2027.7.1. 시행) · §49 「2027년 7월 1일 전에 증여받은 경우 … 종전의 규정에 따른다」.
 * 상속 가업상속공제의 `FAMILY_BUSINESS_AMENDED_FROM`과 날짜는 같지만 근거 법률이 달라 따로 둔다.
 */
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

export const FAMILY_BUSINESS_GIFT_AMENDED_FROM = "2027-07-01";

/** 금번 증여(동시증여 추가 건 포함) 차단 문구 */
export const FAMILY_BUSINESS_GIFT_AMENDED_MESSAGE =
  `2027.7.1. 이후 증여의 가업승계 과세특례는 계산하지 않습니다. 2027.7.1.부터 개정 ${TAX_CREDIT.FAMILY_BUSINESS}` +
  `(${TAX_CREDIT.FAMILY_BUSINESS_AMENDMENT_2027_ADDENDA})가 적용되어 가업 요건·과세가액 한도가 바뀌며, 후속 시행령을 ` +
  "확인하지 못해 이 계산기는 개정 규정의 이번 증여를 계산하지 않습니다. 「해당 없음」을 고르면 일반 증여세로 계산합니다.";

/**
 * 사전증여 행 — 2027.7.1. 이후 특례 회차는 막지 않는다(이미 신고한 금액 · 한도·세율은 법률로 확정, 사용자 결정 Q-7).
 * §30의6⑦ 업종 안분은 대통령령 위임이라 한도 검사·자동값에 반영하지 않는다 — ⑤ 안내.
 */
export const FAMILY_BUSINESS_GIFT_AMENDED_PRIOR_NOTE =
  `확인 필요 — 2027.7.1. 이후 증여분은 2개 이상 업종이면 안분한 금액에만 특례를 적용합니다(${TAX_CREDIT.FAMILY_BUSINESS}⑦). ` +
  "이 계산기는 안분하지 않으므로 증여세 신고서의 산출세액을 확인해 입력하세요.";
