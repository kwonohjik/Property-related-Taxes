/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 취득세 감면 입력·결과 타입
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4)
 *
 * 모두 optional — 토글이 꺼져 있으면 후보를 만들지 않는다. 필수값 미입력은 엔진이 불성립 + 「…입력 필요」 사유로 처리한다
 * (차단은 화면 ⑧·Zod ⑫ 몫). 빈칸을 0·false로 메꾸거나 면적·시점으로 안분하지 않는다.
 */

import type { AdditionalTaxResult } from "../acquisition-tax-rate";
import type { ReplacementRecalc } from "../acquisition-replacement-reduction";

/** §58의3④ 1~12호 업종 */
export type StartupIndustry =
  | "mining" | "manufacturing" | "construction" | "info_comm" | "professional_sci_tech" | "facility_mgmt_support"
  | "creative_arts" | "waste_recycling" | "logistics" | "vocational_training" | "tourism" | "exhibition";

export interface BusinessReductionInput {
  // ─── §58의2 지식산업센터 ───
  isKnowledgeCenterReduction?: boolean;
  /** 카드에서 따로 입력한 지식산업센터 소재지 시군구(5자리 이상) — Step0 `regionCode`와 별개(Q-2) */
  knowledgeCenterRegionCode?: string;
  /** ① 설립자 용도 */
  knowledgeCenterPurpose?: "direct_use" | "lease_sale_to_sme";
  /** 산집법 §28의5①1·2호 사업시설용 */
  knowledgeCenterBusinessFacility?: boolean;
  /** ② 입주자 중소기업 영위 / ① 분양·임대 대상 중소기업 */
  knowledgeCenterSme?: boolean;
  /** ② 설립자로부터 최초 분양 */
  knowledgeCenterFirstSale?: boolean;
  /** ① 2026+ 수도권만 필요 — 설립승인일 */
  knowledgeCenterApprovalDate?: string;

  // ─── §58의3 창업중소기업·창업벤처중소기업 ───
  isStartupReduction?: boolean;
  startupKind?: "startup_sme" | "startup_venture";
  /** 법인 설립등기일 / 개인 사업자등록일 */
  startupDate?: string;
  /** 벤처 최초 확인일 */
  ventureConfirmDate?: string;
  /** 청년창업(벤처)기업 — 미입력(undefined)은 불성립 + 입력 필요 */
  startupYouth?: boolean;
  /** 창업 장소 과밀억제권역 외 — 미응답 `""` */
  startupOutsideCongestion?: "" | "yes" | "no";
  /** 창업지 시·군·구 코드 — 2027.1.1. 이후 취득의 창업중소기업(①)만 */
  startupFoundedRegionCode?: string;
  /** 취득 부동산 시·군·구 코드 — 위와 같다 */
  startupPropertyRegionCode?: string;
  startupIndustry?: StartupIndustry;
  /** 업종 안 제외 항목(정보통신 3종 등) 해당 — 미입력(undefined)은 불성립 + 입력 필요 */
  startupIndustryExcluded?: boolean;
  /** §58의3⑥ 창업으로 보지 않는 경우가 아님 */
  startupNotExcludedCase?: boolean;
  /** 창업일 당시 업종 계속 영위 */
  startupSameBusiness?: boolean;
  startupSme?: boolean;
  /** 영 §29의2④ 창업벤처 대상 기업 */
  startupVentureQualified?: boolean;
  /** 전부 직접 사용(Q-6 — 일부 임대는 범위 밖) */
  startupDirectUseWhole?: boolean;

  // ─── §80 공장의 지방 이전 ───
  isFactoryRelocReduction?: boolean;
  /** 이전 전 공장이 대도시(과밀억제권역, 산업단지 제외) */
  factoryRelocFromMajorCity?: boolean;
  /** 이전지 과밀억제권역 외·공장 설치 제한 없음 — 미응답 `""` */
  factoryRelocToOutsideCongestion?: "" | "yes" | "no";
  /** 2022.1.1. 이후 이전(Q-7) */
  factoryRelocMovedAfter2022?: boolean;
  /** 규칙 §8① 업종·200㎡ */
  factoryRelocIndustryScale?: boolean;
  /** 규칙 §8②2호 대도시 공장 조업 시작일·중단일·임차 여부 */
  factoryRelocOldOperationStartDate?: string;
  factoryRelocOldOperationStopDate?: string;
  factoryRelocOldLeased?: "" | "yes" | "no";
  /** 규칙 §8②1·3·4호 이전지 사업 시작일(예정일 가능) */
  factoryRelocNewBusinessStartDate?: string;
  /** 규칙 §8②3호 시운전 기간(일) */
  factoryRelocTrialRunDays?: number;
  /** 규칙 §8②3호 대도시 공장 철거·폐쇄일(예정일 가능) */
  factoryRelocOldClosedDate?: string;
  /** 규칙 §8②4호 토지를 건축물과 동시에 취득했는가(토지일 때만) — 「예」면 착공일 대신 6개월 안 사업 시작으로 판정 · 미응답 `""` */
  factoryRelocLandWithBuilding?: "" | "yes" | "no";
  /** 규칙 §8②4호 토지만 취득할 때 착공일(예정일 가능) */
  factoryRelocConstructionStartDate?: string;
  /** 규칙 §8②4호 단서 정당한 사유 */
  factoryRelocJustCause?: boolean;
  factoryRelocValueBasis?: "actual_price" | "standard_value";
  /** 이전 전 공장용 부동산 가액 합계 */
  factoryRelocOldTotal?: number;
  /** 이전 후 토지 합계(이번 취득 포함) */
  factoryRelocNewLandTotal?: number;
  /** 이전 후 건축물 합계(이번 취득 포함) */
  factoryRelocNewBuildingTotal?: number;
}

/** 결과 — 결과 카드(⑦) 표시용. 3종이 같은 모양이다 */
export interface BusinessReductionDetail {
  isEligible: boolean;
  /** 취득세 감면세액 — 불성립 0 */
  amount: number;
  /** 지방교육세 연동 감면율(§58의2 35%·15% · §58의3 75% · §80 면제 1/85%) */
  reductionRate?: number;
  /** §58의2 경로 — founder 설립자 · first_buyer 최초 분양 입주자 */
  path?: "founder" | "first_buyer";
  /** §58의3 취득기간 만료일(YYYY-MM-DD) */
  periodEnd?: string;
  /** §58의3①1호 단서 — 인구감소지역 취득 부동산 면제(최소납부 전) */
  exempt?: boolean;
  /** §80 초과액(이번 취득분 몫) · 초과액 세액 · 최소납부 85% 적용 여부 */
  excess?: number;
  excessTax?: number;
  minTaxApplied?: boolean;
  /** §80 초과액으로 다시 계산한 지방교육세·6호 감면 — 초과액이 있을 때만 */
  localEducationTaxReduction?: number;
  ruralSpecialTaxReduction?: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}

/** 3종 판정 함수가 같이 받는 인자 — 후보 수집(`acquisition-business-candidates.ts`)이 만든다 */
export interface BusinessAssessArgs {
  input: BusinessReductionInput & { acquiredBy?: string; isLuxuryProperty?: boolean; luxuryType?: string; minTaxSameOwnerPriorTax?: number; isMetropolitanCongestion?: boolean };
  propertyType: string;
  /** 부담부증여 재정의 뒤 원인 */
  acquisitionCause: string;
  /** §20 확정 취득일 */
  acquisitionDate: string;
  /** 지방세법 §10 취득세 과세표준 */
  taxBase: number;
  /** 감면을 거는 산출 취득세(중과 반영) — 순차 적용이면 남은 세액 */
  acquisitionTax: number;
  /** 중과(§13①~⑤·§13의2 등)가 걸렸는가 — 중과 반영 세액에 감면을 건 사실의 고지 */
  isSurcharged: boolean;
}

/** §80 판정 인자 — 면제 → 초과액 → 최소납부 순서에 필요한 세액·재계산 */
export interface FactoryRelocAssessArgs extends BusinessAssessArgs {
  /** 감면 전 산출 취득세(중과 반영) — 순차 적용에서도 1차 감면 전 값(초과액 세액 차감의 기준) */
  fullTax: number;
  /** 감면 전 부가세 · 농특세 6호(비과세 판정 반영 후) */
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  /** 초과액에 부과하는 취득세·부가세 재계산(`acquisition-tax.ts` `recalcOnExcess`) */
  recalc: ReplacementRecalc;
  /** §177의2 85%를 거는 세액 — §13①~④ 중과분을 뺀 세액(중과가 없으면 `acquisitionTax`) */
  minTaxBaseTax: number;
  /** §177의2 200만원 판정 세액 — 「「지방세법」에 따라 산출한 취득세의 세액」(1차 감면 전 산출세액) */
  minTaxJudgeTax: number;
  /** §13①~④ 법인·공장 중과 해당 — §80은 취득 부동산이 과밀억제권역 안이라는 뜻이라 불성립(후속 리뷰 2026-12-22 Q-2) */
  isCorpSurcharged13: boolean;
  /** §73·§92·종전 §74 1차 감면 뒤 남은 교육세·6호·6호 과세표준 — 초과액 경로의 교육세·6호는 이 값과 면제 대상 몫 중 작은 것에 감면율(본세와 같은 상한 뒤 율 · AF-05). 단독이면 없음 */
  remainingSurtax?: { localEducationTax: number; ruralSpecialTax: number; ruralSpecialTaxBase: number | undefined };
}
