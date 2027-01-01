/**
 * 주거환경개선·재개발사업 취득세 감면 입력·결과 타입 — 지방세특례제한법 §74④⑤ (종전 §74①·③ 포함)
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §4)
 *
 * 모두 optional — `isUrbanRedevReduction`이 꺼져 있으면 후보를 만들지 않는다.
 * 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ · Zod ⑫ 몫). 빈칸을 0·false로 메꾸지 않는다.
 */

/** housing_improvement: ④ 주거환경개선사업 · redevelopment: ⑤ 재개발사업 */
export type UrbanRedevProject = "housing_improvement" | "redevelopment";
/**
 * developer_site: 시행자 대지조성 취득(④1·⑤1) · developer_reserved: 시행자 체비지·보류지(④2 · 2020.1.1. 전 인가 재개발 종전 ①) ·
 * developer_plan_house: 재개발 시행자 관리처분계획 주택(⑤2) · developer_compulsory: 재개발 시행자 협의·수용·매도청구 취득(⑥) · owner: 고시일 현재 소유자(④3·⑤3)
 */
export type UrbanRedevClause = "developer_site" | "developer_reserved" | "developer_plan_house" | "developer_compulsory" | "owner";
export type UrbanRedevOwnerStatus = "owner" | "heir" | "none";
/** self_improve: 도시정비법 §23①1호 스스로 개량 · method_4: §23①4호 사업 시행 */
export type UrbanRedevImproveMethod = "self_improve" | "method_4";
/** 영 §35③~⑤ — 1가구 1주택 · 일시적 2주택 · 그 밖 */
export type UrbanRedevHousehold = "one_house" | "temp_two" | "other";
/** current: 현행 ④⑤ · legacy_a: 2020.1.1. 전 사업시행계획 인가(종전 ①·③) · legacy_bc: 재개발 소유자 종전 ①② + 종전 ⑤3호 */
export type UrbanRedevRoute = "current" | "legacy_a" | "legacy_bc";

export interface UrbanRedevReductionInput {
  /** 카드 토글 — 꺼져 있으면 후보 없음 */
  isUrbanRedevReduction?: boolean;
  urbanRedevProject?: UrbanRedevProject;
  urbanRedevClause?: UrbanRedevClause;
  /** 사업시행계획 인가일(YYYY-MM-DD) — ④2호(체비지·보류지) 외 */
  urbanRedevPlanApprovalDate?: string;
  /** 관리처분계획 인가일(YYYY-MM-DD) — 재개발 소유자 */
  urbanRedevMgmtPlanDate?: string;
  /** 정비구역지정 고시일 현재 지위 — 소유자 호 */
  urbanRedevOwnerStatus?: UrbanRedevOwnerStatus;
  /** ④3호 — 개량 방법 */
  urbanRedevImproveMethod?: UrbanRedevImproveMethod;
  /** ⑤3호 — 취득일 현재 세대 주택 */
  urbanRedevHousehold?: UrbanRedevHousehold;
  /** 종전 ① 소유자 — 청산금 부담액(원). 없으면 0을 직접 입력(빈칸≠0) */
  urbanRedevLiquidationAmount?: number;
  /** 종전 ① 소유자 — 사업시행인가 이후 환지 이전 승계취득 여부 */
  urbanRedevIsSuccessor?: boolean;
  /** 승계취득자 — 승계취득 당시 취득세 과세표준(원) */
  urbanRedevSuccessorPriorBase?: number;
  /** 종전 §74③ 대상 유형 해당(재개발 = 주거환경개선형 · 주거환경개선 = 도시저소득 집단거주·극히 열악형) */
  urbanRedevOldScopeType?: boolean;
}

/** 결과 — 결과 카드(⑦) 표시용 */
export interface UrbanRedevDetail {
  isEligible: boolean;
  route?: UrbanRedevRoute;
  project?: UrbanRedevProject;
  clause?: UrbanRedevClause;
  /** 취득세 감면세액 */
  amount: number;
  /** 단일 감면율(지방교육세 연동) — 75%·50%·면제 1·§177의2 85%. 면제분·과세분이 갈리는 종전 ① 소유자 경로는 undefined */
  reductionRate?: number;
  /** §177의2 85% 적용 여부 */
  minTaxApplied: boolean;
  /** §177의2 200만원 판정에 쓴 세액(이번 산출세액 + 합산분) */
  minTaxJudgedTax?: number;
  /** 종전 ① 소유자 — 면제분 / 과세분 세액·과세표준(청산금·초과액) */
  exemptTax?: number;
  taxablePart?: number;
  taxablePartTax?: number;
  /** 종전 ① 소유자 — 면제분·과세분 비율로 다시 계산한 지방교육세·6호 농특세 감면 */
  localEducationTaxReduction?: number;
  ruralSpecialTaxReduction?: number;
  /** §180 종전 단서 — 다른 감면과 함께 적용(순차) · 그 밖은 큰 1건 */
  stackWithOthers: boolean;
  /** 감면분 농어촌특별세 비과세 근거 — 적용 조문(종전 §74① = 12호 목록 · 그 밖 = 8호 목록) × 취득일(`urbanRedevRuralBasis`). 성립한 경우만 */
  ruralExemptBasis?: string[];
  /** 적용한 감면 조문(계산 단계·2차 감면 카드 근거) — 종전 ① 면제 「§74①」 · 종전 ③ 「§74③」. 현행 경로는 비워 두고 사업별 §74④/⑤ */
  reductionSection?: string;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
