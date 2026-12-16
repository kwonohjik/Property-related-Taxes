/**
 * 민간임대사업자 취득세 감면 입력·결과 타입 — 지방세특례제한법 §31①②(~2024.12.31.) · §31의3①②(2025.1.1.~)
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §4)
 *
 * 모두 optional — `isPrivateRentalReduction`이 꺼져 있으면 후보를 만들지 않는다.
 * 필수값 미입력은 엔진이 감면 불성립 + 사유로 처리한다(차단은 화면 ⑧ · Zod ⑫ 몫).
 */

export type RentalRegistrationType = "public_support" | "long_general" | "short_term" | "short_converted";
export type RentalUnitKind = "apartment" | "other_multi_unit" | "officetel" | "dormitory";
/** 감면 경로 — build: ① 건축 · presale: ② 건축주로부터 최초 분양·유상거래 · land: ① 가목 토지 */
export type RentalReductionPath = "build" | "presale" | "land";
/** exempt: 면제 · exempt_min_tax: §177의2 85% · half: 50% · quarter: 25%(2015.12.31.까지 장기임대) */
export type RentalReductionTier = "exempt" | "exempt_min_tax" | "half" | "quarter";

export interface RentalReductionInput {
  /** 카드 토글 — 꺼져 있으면 후보 없음 */
  isPrivateRentalReduction?: boolean;
  rentalRegistrationType?: RentalRegistrationType;
  /** 임대사업자 등록일(YYYY-MM-DD) — 취득 전 등록이면 그 날. 기한은 엔진이 날짜로 판정 */
  rentalRegistrationDate?: string;
  /** 임대사업자등록 신청일 — 장기일반 + 아파트 + 2022.1.1. 이후 취득 + 분양 경로에서만 */
  rentalRegistrationApplyDate?: string;
  /** 토지 경로 — 사업계획승인(주택법 §15) 또는 건축허가(건축법 §11)를 받은 날 */
  rentalPermitDate?: string;
  rentalUnitKind?: RentalUnitKind;
  /** ② 경로 — 건축주로부터 최초 분양(2025.1.1.~ 「실제 입주한 사실이 없는」 최초 유상거래) 확인 */
  rentalFirstFromBuilder?: boolean;
  /** 60㎡ 초과 85㎡ 이하 — 장기임대주택 20호 이상(취득·보유 합산) 확인 */
  rentalLongTerm20Units?: boolean;
  /** ② 경로 + 2015.7.24. 전 취득 — 주택거래신고지역 소재(제외) */
  rentalInHousingTradeReportArea?: boolean;
  /** §177의2①1호 괄호 — 1년 이내 동일 소유자·연접 부동산 취득의 산출 취득세 합계(이번 취득 제외, 원). 2022.1.1. 이후 취득 면제 경로만 */
  minTaxSameOwnerPriorTax?: number;
}

/** 결과 — 결과 카드(⑦) 표시용 */
export interface PrivateRentalDetail {
  isEligible: boolean;
  path?: RentalReductionPath;
  tier?: RentalReductionTier;
  /** 취득세 감면율(지방교육세 연동) — 1 · 0.85 · 0.5 · 0.25 */
  reductionRate?: number;
  /** 근거 조문 — §31 또는 §31의3 */
  provision?: "sec31" | "sec31_3";
  amount: number;
  /** §177의2 85% 적용 여부 */
  minTaxApplied: boolean;
  /** §177의2 200만원 판정에 쓴 세액(이번 산출세액 + 합산분) */
  minTaxJudgedTax?: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
