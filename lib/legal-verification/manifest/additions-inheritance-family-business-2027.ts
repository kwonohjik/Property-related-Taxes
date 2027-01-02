/**
 * 검증 매니페스트 추가분 — 조특법 §30의6 2027.7.1. 시행 개정(법률 제22152호, MST 292831 본문 2027-01-02 실독).
 * 시행 전이라 announced. 2027.7.1. 시행 뒤에는 basis·announcedMst를 지운다.
 */
import type { VerificationRule } from "../verifier-types";

export const INHERITANCE_FAMILY_BUSINESS_2027_ADDITIONS: VerificationRule[] = [
  {
    id: "TAX_CREDIT.FAMILY_BUSINESS_AMENDMENT_2027",
    citation: "조특법 §30의6①③⑦",
    basis: "announced",
    announcedMst: "292831",
    keywords: ["경영 연수(年數, 1년 미만의 기간은 산입하지 아니한다", "주식등을 증여받은 날부터 10년 이내", "안분(按分)하여 계산한 금액"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift-tax-credit.ts TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_FROM_2027_07
    // 2027.7.1.에 additions-inheritance.ts의 「TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP」(§30의6⑦) 항 번호가 어긋난다.
    id: "TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_FROM_2027_07",
    citation: "조특법 §30의6⑧",
    basis: "announced",
    announcedMst: "292831",
    keywords: ["제1항을 적용받는 거주자는 제30조의5를 적용하지 아니한다"],
    keywordMode: "ALL",
  },
];
