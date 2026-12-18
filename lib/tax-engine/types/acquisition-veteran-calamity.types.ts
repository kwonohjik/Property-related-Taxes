/**
 * 국가유공자 대부금(§29①)·천재지변 피해(§92①⑤) 취득세 감면 입력·결과 타입
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §4)
 *
 * 모두 optional — 토글이 꺼져 있으면 후보를 만들지 않는다. 필수값 미입력은 엔진이 불성립 + 「…입력 필요」 사유로
 * 처리한다(차단은 화면 ⑧·Zod ⑫ 몫). 빈칸을 0·false로 메꾸지 않는다.
 */

/** ⑤ 유족 — 사망자의 부모·배우자·자녀 */
export type CalamityBereavedRelation = "parent" | "spouse" | "child" | "other";

export interface VeteranCalamityReductionInput {
  /** §29① 신청 */
  isVeteranLoanReduction?: boolean;
  /** 대부금(원) — 1호(전용 85㎡ 이하 주택)면 무시, 2호일 때만 필수 */
  veteranLoanAmount?: number;
  /** 대부금 수령일(YYYY-MM-DD) */
  veteranLoanReceiptDate?: string;
  /** §92 신청 */
  isCalamityReduction?: boolean;
  /** ①: 멸실일 또는 파손일(YYYY-MM-DD) */
  calamityLossDate?: string;
  /** ①: 종전·새 건축물 연면적(㎡) */
  calamityOldFloorArea?: number;
  calamityNewFloorArea?: number;
  /** ① 매매·공매·경매·교환: 과세표준 중 건축물분(토지가 없으면 과세표준 전액). 신축 계열이면 무시 */
  calamityBuildingValue?: number;
  /** ⑤: 유족 관계 — other면 불성립 */
  calamityBereavedRelation?: CalamityBereavedRelation;
  /** ⑤: 특별재난지역 선포 재난으로 사망한 사람 소유 부동산을 상속 확인 */
  calamityDeathConfirmed?: boolean;
}

/** 결과 — 결과 카드(⑦) 표시용 */
export interface VeteranLoanDetail {
  isEligible: boolean;
  /** 1호(전용 85㎡ 이하 주택 — 대부금 초과분 포함 전액) / 2호(대부금 초과분 과세) */
  clause?: "ho1" | "ho2";
  /** 취득세 감면세액 */
  amount: number;
  /** 초과분 과세표준 · 그 취득세 */
  excess?: number;
  excessTax?: number;
  /** 수령 기한(YYYY-MM-DD) — 2019.1.1. 이후 취득일+60일, 그 전은 취득일 */
  receiptDeadline?: string;
  /** 초과분 재계산으로 줄어드는 지방교육세·농특세 6호분 */
  localEducationTaxReduction: number;
  ruralSpecialTaxReduction: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}

export interface CalamityDetail {
  isEligible: boolean;
  /** building: ①(건축·개수·대체취득) / bereaved: ⑤(유족 상속) */
  path?: "building" | "bereaved";
  amount: number;
  excess?: number;
  excessTax?: number;
  /** ① 복구·대체취득 기한(YYYY-MM-DD) */
  deadline?: string;
  localEducationTaxReduction: number;
  ruralSpecialTaxReduction: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
