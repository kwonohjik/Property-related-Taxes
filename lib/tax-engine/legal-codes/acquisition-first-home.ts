/**
 * 생애최초 주택등 구입 취득세 감면(지특법 §36의3) — 2027.1.1. 시행분(법률 제22178호) 상수.
 *
 * `legal-codes.ts` barrel이 같이 내보낸다(`acquisition.ts` 800줄 정책). 2026.12.31. 이전 취득은 종전
 * 표기(`ACQUISITION.FIRST_HOME_*`)를 쓴다.
 */
export const ACQUISITION_FIRST_HOME = {
  /** 지특법 §36의3①1호 마목 — 인구감소지역 주택등 (2026년 시행본의 라목) */
  DEPOP_HOUSE_2027: "지방세특례제한법 §36의3①1호 마목",
  /** 지특법 §36의3①1호 바목 — 40세 미만인 사람이 취득하는 주택등 */
  UNDER40: "지방세특례제한법 §36의3①1호 바목",
  /** 부칙 제4조 — §36의3①~④ 개정규정은 이 법 시행 이후 납세의무가 성립하는 경우부터 */
  APPLICATION_22178: "지방세특례제한법 법률 제22178호 부칙 제4조",
} as const;

export const ACQUISITION_FIRST_HOME_CONST = {
  /** 법률 제22178호 시행일 */
  FROM_22178: "2027-01-01",
} as const;
