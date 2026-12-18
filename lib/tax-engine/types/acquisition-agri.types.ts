/**
 * 농업용 시설(지특법 §6②)·귀농인(§6④) 취득세 감면 입력·결과 타입
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4)
 *
 * 모두 optional — 카드 토글이 꺼져 있으면 후보를 만들지 않는다.
 * 필수값 미입력은 엔진이 감면 불성립 + 「(확인 필요)」 사유로 처리한다(차단은 화면 ⑧ · Zod ⑫ 몫). 빈칸을 false·0으로 메꾸지 않는다.
 * 자경농민 자격·소재지·면적 칸은 §6①이 쓰는 기존 입력(`farmingYears`·`farmlandOutsideUrbanArea` 등)을 그대로 공유한다.
 */

/** 영 §3④·지특법 §6② 각 호 — greenhouse·sericulture_mushroom: 1호 · livestock: 2호 · warehouse·sorting: 3호 */
export type AgriFacilityKind = "greenhouse" | "sericulture_mushroom" | "livestock" | "warehouse" | "sorting";

export interface AgriReductionInput {
  /** §6② 카드 토글 — 꺼져 있으면 후보 없음 */
  isAgriFacilityReduction?: boolean;
  agriFacilityKind?: AgriFacilityKind;
  /** 영 §3①2호 — 본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내 거주. 미확인이면 불성립 */
  farmerResidesNearOwnFarmland?: boolean;
  /** §6④ 카드 토글 — 꺼져 있으면 후보 없음 */
  isReturnFarmerReduction?: boolean;
  /** 귀농일(YYYY-MM-DD) — 영 §3⑦ 새로 이주한 농촌에 전입신고를 하고 거주를 시작한 날 */
  returnFarmDate?: string;
  /** 영 §3⑥1호 — 농촌 외의 지역에서 귀농일 1년 이전부터 전입신고하고 계속 실제 거주 */
  returnFarmerPriorResidence?: boolean;
  /** 영 §3⑥2호 — 귀농일 전까지 계속하여 1년 이상 농업에 종사하지 않음 */
  returnFarmerNoFarming1yr?: boolean;
  /** 영 §3⑥3호 — 농촌에 전입신고를 하고 실제 거주 */
  returnFarmerRuralResidence?: boolean;
}

/** §6②·§6④ 결과 — 결과 카드(⑦) 표시용 */
export interface AgriReductionDetail {
  isEligible: boolean;
  /** 취득세 감면세액 */
  amount: number;
  /** 취득세 감면율(지방교육세 연동) — 0.5 */
  reductionRate?: number;
  /** 영 §3②3호 면적 한도 초과 시 경감대상 비율(§6④ 농지·임야) */
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
