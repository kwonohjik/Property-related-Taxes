/**
 * 민간임대사업자 취득세 감면(지특법 §31①② → §31의3①②) — 취득일 연혁 단일 소스
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §2.1)
 *
 * 화면(연혁 disabled 선택지)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 * 날짜는 `YYYY-MM-DD` 문자열 비교(경계 당일은 새 체계 — 부칙 「이후」).
 *
 * | 취득일 | 바뀐 것 |
 * |---|---|
 * | ~2010.12.31. | 감면 판정 안 함(근거 미조회) |
 * | 2011.1.1.~ | §31 · 등록 기한 30일 |
 * | 2012.1.1.~ | 등록 기한 60일 |
 * | 2012.4.27.~ | 오피스텔 분양 추가 |
 * | ~2015.7.23. | ② 분양 경로 주택거래신고지역 제외 |
 * | 2016.1.1.~ | 장기임대 경감 25% → 50% |
 * | 2018.1.1.~ | §177의2 최소납부(85%) — §31 면제에 적용 |
 * | 2020.8.12.~ | ② 3억원(수도권 6억원) 초과 제외 |
 * | 2022.1.1.~ | 단기·변경 신고·아파트 매입임대 제외 · 토지 감면 · 1년 내 합산 |
 * | 2025.1.1.~ | §31의3 · 임대형기숙사 |
 * | 2028.1.1.~ | 일몰 |
 */
import { ACQUISITION_RENTAL_CONST as C } from "./legal-codes";

export type RentalOutOfRange = "before_2011" | "sunset";

export interface RentalRegime {
  /** 근거 조문 — 2025.1.1.부터 §31의3 */
  provision: "sec31" | "sec31_3";
  /** 판정 범위(2011.1.1.~2027.12.31.) 밖이면 사유 */
  outOfRange?: RentalOutOfRange;
  /** 취득일부터 등록 기한(일) — 건축·분양 경로 */
  registrationDays: number;
  officetelAllowed: boolean;
  dormitoryAllowed: boolean;
  /** ② 분양 경로에서 주택거래신고지역 제외를 적용하는 취득 */
  housingTradeReportExcluded: boolean;
  /** 장기임대(60㎡ 초과 85㎡ 이하·20호) 경감률 */
  longTermRate: number;
  /** ② 경로 취득 당시 가액 3억원(수도권 6억원) 초과 제외 */
  priceCapApplies: boolean;
  /** 등록 괄호 제외(단기·변경 신고·아파트 매입임대) · 토지 감면 · 1년 내 합산 시작 */
  exclusionApplies: boolean;
  landAllowed: boolean;
  /** §177의2 85% 적용(면제 경로) */
  minTaxApplies: boolean;
  minTaxAggregation: boolean;
}

export function resolveRentalRegime(acquisitionDate: string): RentalRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    provision: d >= C.SECTION_31_3_FROM ? "sec31_3" : "sec31",
    outOfRange: d < C.FROM ? "before_2011" : d > C.UNTIL ? "sunset" : undefined,
    registrationDays: d >= C.REGISTRATION_60_DAYS_FROM ? C.REGISTRATION_DAYS : C.REGISTRATION_DAYS_2011,
    officetelAllowed: d >= C.OFFICETEL_FROM,
    dormitoryAllowed: d >= C.SECTION_31_3_FROM,
    housingTradeReportExcluded: d < C.HOUSING_TRADE_REPORT_UNTIL_EXCLUSIVE,
    longTermRate: d >= C.LONG_TERM_HALF_FROM ? C.LONG_TERM_RATE : C.LONG_TERM_RATE_BEFORE,
    priceCapApplies: d >= C.PRICE_CAP_FROM,
    exclusionApplies: d >= C.REGISTRATION_EXCLUSION_FROM,
    landAllowed: d >= C.REGISTRATION_EXCLUSION_FROM,
    minTaxApplies: d >= C.MIN_TAX_FROM,
    minTaxAggregation: d >= C.MIN_TAX_AGGREGATION_FROM,
  };
}
