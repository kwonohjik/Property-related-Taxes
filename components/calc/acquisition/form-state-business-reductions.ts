/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 — 폼 칸 · 초기값
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4·§7)
 *
 * `form-state.ts`가 700줄을 넘지 않도록 나눴다 — `FormState`가 이 인터페이스를 확장하고 `INITIAL_FORM`이 초기값을 펼친다.
 * 칸 가시성은 `lib/calc/acquisition-business-reduction-fields.ts`(⑤ 카드·④ 변환·⑧ 검증의 단일 술어).
 * 금액·일수·날짜는 문자열 — 미입력 ""과 "0"을 구분한다(엔진은 undefined=미입력). 「예·아니오」 질문은 `YesNo` — 미응답 ""과 「아니오」를 구분한다.
 * `knowledgeCenterRegionCode`는 지식산업센터 카드에서 따로 고른 소재지(Q-2) — Step0 주소 코드(`regionCode`·`regionCodeManual`)와 무관하다.
 * `factoryRelocExceeds`는 화면 전용 질문(엔진 입력 아님) — 「예」일 때만 초과액 네 칸을 ④가 싣고 ⑧이 요구한다.
 */
import type { StartupIndustry } from "@/lib/tax-engine/types/acquisition-business.types";
import type { YesNo } from "./form-state-local-reductions";

export interface BusinessReductionFormFields {
  // ─── 지식산업센터(§58의2) ───
  isKnowledgeCenterReduction: boolean;
  /** ① 설립자 용도 */
  knowledgeCenterPurpose: "" | "direct_use" | "lease_sale_to_sme";
  knowledgeCenterBusinessFacility: boolean;
  knowledgeCenterSme: boolean;
  knowledgeCenterFirstSale: boolean;
  /** 지식산업센터 소재지 시군구 코드(5자리) — 취득일 2026.1.1. 이후 설립자(①)만 */
  knowledgeCenterRegionCode: string;
  /** 설립승인일 — 소재지가 수도권(인구감소지역 제외)일 때만 */
  knowledgeCenterApprovalDate: string;

  // ─── 창업중소기업·창업벤처중소기업(§58의3) ───
  isStartupReduction: boolean;
  startupKind: "" | "startup_sme" | "startup_venture";
  startupDate: string;
  ventureConfirmDate: string;
  startupYouth: YesNo;
  startupOutsideCongestion: YesNo;
  /** 창업지·취득 부동산 시·군·구 코드(5자리) — 취득일 2027.1.1. 이후 창업중소기업(①)만 */
  startupFoundedRegionCode: string;
  startupPropertyRegionCode: string;
  startupIndustry: "" | StartupIndustry;
  startupIndustryExcluded: YesNo;
  startupNotExcludedCase: boolean;
  startupSameBusiness: boolean;
  startupSme: boolean;
  startupVentureQualified: boolean;
  startupDirectUseWhole: boolean;

  // ─── 공장 지방 이전(§80) ───
  isFactoryRelocReduction: boolean;
  factoryRelocFromMajorCity: boolean;
  factoryRelocToOutsideCongestion: YesNo;
  factoryRelocMovedAfter2022: boolean;
  factoryRelocIndustryScale: boolean;
  factoryRelocOldOperationStartDate: string;
  factoryRelocOldOperationStopDate: string;
  factoryRelocOldLeased: YesNo;
  factoryRelocNewBusinessStartDate: string;
  /** 시운전 기간(일) — 선택 · 비면 미입력 */
  factoryRelocTrialRunDays: string;
  factoryRelocOldClosedDate: string;
  /** 토지 취득일 때만 — 건축물과 동시에 취득했는가(규칙 §8②4호: 「예」면 6개월 안 사업 시작, 「아니오」면 6개월 안 착공) */
  factoryRelocLandWithBuilding: YesNo;
  /** 토지만 취득(동시 취득 「아니오」)일 때만 */
  factoryRelocConstructionStartDate: string;
  factoryRelocJustCause: boolean;
  /** 화면 전용 — 이전 후 공장용 부동산 가액이 이전 전보다 큰가 */
  factoryRelocExceeds: YesNo;
  factoryRelocValueBasis: "" | "actual_price" | "standard_value";
  factoryRelocOldTotal: string;
  factoryRelocNewLandTotal: string;
  factoryRelocNewBuildingTotal: string;
}

export const INITIAL_BUSINESS_REDUCTIONS: BusinessReductionFormFields = {
  isKnowledgeCenterReduction: false,
  knowledgeCenterPurpose: "",
  knowledgeCenterBusinessFacility: false,
  knowledgeCenterSme: false,
  knowledgeCenterFirstSale: false,
  knowledgeCenterRegionCode: "",
  knowledgeCenterApprovalDate: "",
  isStartupReduction: false,
  startupKind: "",
  startupDate: "",
  ventureConfirmDate: "",
  startupYouth: "",
  startupOutsideCongestion: "",
  startupFoundedRegionCode: "",
  startupPropertyRegionCode: "",
  startupIndustry: "",
  startupIndustryExcluded: "",
  startupNotExcludedCase: false,
  startupSameBusiness: false,
  startupSme: false,
  startupVentureQualified: false,
  startupDirectUseWhole: false,
  isFactoryRelocReduction: false,
  factoryRelocFromMajorCity: false,
  factoryRelocToOutsideCongestion: "",
  factoryRelocMovedAfter2022: false,
  factoryRelocIndustryScale: false,
  factoryRelocOldOperationStartDate: "",
  factoryRelocOldOperationStopDate: "",
  factoryRelocOldLeased: "",
  factoryRelocNewBusinessStartDate: "",
  factoryRelocTrialRunDays: "",
  factoryRelocOldClosedDate: "",
  factoryRelocLandWithBuilding: "",
  factoryRelocConstructionStartDate: "",
  factoryRelocJustCause: false,
  factoryRelocExceeds: "",
  factoryRelocValueBasis: "",
  factoryRelocOldTotal: "",
  factoryRelocNewLandTotal: "",
  factoryRelocNewBuildingTotal: "",
};
