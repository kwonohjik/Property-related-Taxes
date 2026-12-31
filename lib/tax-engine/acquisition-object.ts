/**
 * 취득세 과세 대상 판정 모듈
 *
 * 지방세법 §6(취득의 정의), §7(과세 대상 물건), §9(비과세)
 * - 과세 대상 8종 해당 여부 확인
 * - 비과세·면제 사유 판정
 */

import { ACQUISITION } from "./legal-codes";
import type {
  PropertyObjectType,
  AcquisitionCause,
  AcquirerType,
  AcquisitionExemptionType,
} from "./types/acquisition.types";

// ============================================================
// 과세 대상 판정 결과 타입
// ============================================================

export interface TaxableObjectResult {
  isSubjectToTax: boolean;
  isExempt: boolean;
  exemptionType?: AcquisitionExemptionType;
  warnings: string[];
  legalBasis: string;
}

// ============================================================
// 과세 대상 판정 (지방세법 §7 열거주의)
// ============================================================

/**
 * 과세 대상 물건 8종 확인 — 지방세법 §7
 * 열거주의: 나열된 물건에만 과세, 목록 외 물건은 과세 불가
 */
export function isTaxableObject(propertyType: PropertyObjectType): boolean {
  const taxableObjects: PropertyObjectType[] = [
    "housing",       // 주택 (지방세법 §7①1 — 부동산)
    "land",          // 토지 (지방세법 §7①1 — 부동산)
    "land_farmland", // 농지 (지방세법 §7①1 — 부동산)
    "building",      // 건물 비주거용 (지방세법 §7①1 — 부동산)
    "vehicle",       // 차량 (지방세법 §7①2)
    "machinery",     // 기계장비 (지방세법 §7①3)
    "aircraft",      // 항공기 (지방세법 §7①4)
    "vessel",        // 선박 (지방세법 §7①5)
    "mining_right",  // 광업권 (지방세법 §7①6)
    "fishing_right", // 어업권 (지방세법 §7①6)
    "membership",    // 회원권 (지방세법 §7①7)
    "standing_tree", // 입목 (지방세법 §7①8)
  ];
  return taxableObjects.includes(propertyType);
}

// ============================================================
// 비과세 판정 (지방세법 §9)
// ============================================================

interface ExemptionCheckInput {
  propertyType: PropertyObjectType;
  acquisitionCause: AcquisitionCause;
  acquiredBy: AcquirerType;
  /** 신탁 위탁자 반환 여부 */
  isTrustReturn?: boolean;
  /** 임시건축물 (1년 내 철거 예정) 여부 */
  isTemporaryBuilding?: boolean;
  /** 사용할 수 없는 차량의 상속(§9⑦) — `judgeInheritedVehicleExempt` 판정 */
  isUnusableInheritedVehicle?: boolean;
}

/**
 * 비과세 사유 판정 — 지방세법 §9
 *
 * 비과세 우선 확인: 과세 대상이라도 비과세 사유 해당 시 취득세 없음
 *
 * ※ 묘지·종교·비영리 용도·자경농지는 현행 §9에 없는 사유라 여기서 판정하지 않는다 (RO2612 X-acq-nontax):
 *   - 종교·비영리 용도 비과세는 구 지방세법 §107 1호(2010.12.31.까지) — 현행 종교단체·향교 취득은
 *     지방세특례제한법 §50① 면제(감면). 이 계산기는 반영하지 않는다(Step0 안내).
 *   - 자경농민 농지는 지방세특례제한법 §6① 50% 경감 — `acquisition-self-cultivation-reduction.ts` 감면 경로.
 *   - 묘지 취득세 비과세 규정은 현행 §9·구 지방세법 §106·§107·§110에 없다.
 */
export function checkExemption(input: ExemptionCheckInput): {
  isExempt: boolean;
  exemptionType?: AcquisitionExemptionType;
  legalBasis: string;
} {
  // ① 국가·지방자치단체 등 취득 (§9①)
  if (input.acquiredBy === "government") {
    return {
      isExempt: true,
      exemptionType: "government_acquisition",
      legalBasis: ACQUISITION.NON_TAXABLE,
    };
  }

  // ② 신탁의 종료로 위탁자에게 반환 (§9③2호)
  if (input.isTrustReturn) {
    return {
      isExempt: true,
      exemptionType: "trust_return",
      legalBasis: ACQUISITION.NON_TAXABLE,
    };
  }

  // ③ 임시건축물 (존속기간 1년 이하) (§9⑤)
  if (input.isTemporaryBuilding && (input.propertyType === "building" || input.propertyType === "housing")) {
    return {
      isExempt: true,
      exemptionType: "temporary_building",
      legalBasis: ACQUISITION.NON_TAXABLE,
    };
  }

  // ④ 사용할 수 없는 차량의 상속 (§9⑦)
  if (input.isUnusableInheritedVehicle) {
    return { isExempt: true, exemptionType: "inherited_vehicle", legalBasis: ACQUISITION.NON_TAXABLE };
  }

  return { isExempt: false, legalBasis: ACQUISITION.NON_TAXABLE };
}

// ============================================================
// 메인 과세 대상 판정 함수
// ============================================================

/**
 * 취득세 과세 대상 종합 판정
 *
 * 판정 순서:
 * 1. 열거주의 과세 대상 8종 해당 여부
 * 2. 비과세·면제 사유 해당 여부
 */
export function determineTaxableObject(
  input: ExemptionCheckInput
): TaxableObjectResult {
  const warnings: string[] = [];

  // Step 1: 과세 대상 8종 해당 여부
  if (!isTaxableObject(input.propertyType)) {
    return {
      isSubjectToTax: false,
      isExempt: false,
      warnings: [`${input.propertyType}은 지방세법 §7 과세 대상 물건에 해당하지 않습니다.`],
      legalBasis: ACQUISITION.TAXABLE_OBJECTS,
    };
  }

  // Step 2: 비과세 사유 확인
  const exemption = checkExemption(input);
  if (exemption.isExempt) {
    return {
      isSubjectToTax: true,
      isExempt: true,
      exemptionType: exemption.exemptionType,
      warnings,
      legalBasis: exemption.legalBasis,
    };
  }

  return {
    isSubjectToTax: true,
    isExempt: false,
    warnings,
    legalBasis: ACQUISITION.TAXABLE_OBJECTS,
  };
}

// ============================================================
// 물건 유형 보조 함수
// ============================================================
// ※ 과거 isNonAcquisition(환매·법인합병·협의분할 "비취득") 함수는 제거됨 —
//   지방세법 §6에는 해당 비취득 단서가 존재하지 않으며(KoreanLaw 실측),
//   환매·합병·공유물분할은 §15① 세율특례 과세 대상(specialRateType 입력)이다.

/**
 * 부동산 유형 여부 확인
 */
export function isRealEstate(propertyType: PropertyObjectType): boolean {
  return ["housing", "land", "land_farmland", "building"].includes(propertyType);
}

/**
 * 주택 유형 여부 확인
 */
export function isHousing(propertyType: PropertyObjectType): boolean {
  return propertyType === "housing";
}

/**
 * 농지 유형 여부 확인
 */
export function isFarmland(propertyType: PropertyObjectType): boolean {
  return propertyType === "land_farmland";
}

/**
 * 사치성 재산 여부 판단 (지방세법 §13⑤)
 * - 골프장, 고급주택, 고급오락장, 고급선박 (별장 §13⑤1호는 2023.3.14 삭제)
 * - 실제 판단은 물건의 면적·가액·용도에 따라 다름 → 외부 입력으로 처리
 */
export function isLuxuryProperty(
  propertyType: PropertyObjectType,
  /** 골프장·별장·고급오락장 등 사치성 용도 여부 (외부에서 입력) */
  isLuxuryUse: boolean
): boolean {
  if (isLuxuryUse) return true;
  if (propertyType === "membership") return true; // 회원권은 사치성 중과 대상
  return false;
}
