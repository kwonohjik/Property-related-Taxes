/**
 * 취득세 중과 배제 판정 모듈
 *
 * [P1-0] 입력 일관성 검증 (validateInputConsistency)
 * [P1-4] 시가표준액 1억(수도권)/2억(비수도권) 이중 기준 중과 배제
 * [P1-6.5] §13의2④ 조정대상지역 지정 전 매매계약 보호
 *
 * 지방세법 §13의2④ — 지정 전 계약·계약금 증빙 시 비조정지역 취득 간주
 * 지방세법 시행령 §28의2 1호 — 시가표준액 한도 충족 시 중과 배제
 */

import { ACQUISITION, ACQUISITION_CONST } from "../legal-codes";
import { getLowValueHouseLimit } from "./low-value-limit";
import { isVillaLuxurySurchargeApplicable } from "./luxury";
import { VILLA_ABOLISHED_MESSAGE } from "./luxury";

// ============================================================
// P1-0: 입력 일관성 검증
// ============================================================

/** 입력 일관성 검증 결과 */
export interface InputValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * [P1-0] 취득세 중과 입력 일관성 검증 헬퍼
 *
 * 비논리 조합 차단:
 * 1. 법인 + 가족증여 관계 → 불가 (법인에 가족 개념 없음)
 * 2. 법인 + 생애최초 → 불가 (법인은 생애최초 해당 없음)
 * 3. 부담부증여 + 채무 0 → 불가 (부담이 없으면 부담부증여 아님)
 * 4. 별장 + 2023-03-14 이후 취득 → 별장 중과 폐지 안내
 */
export function validateInputConsistency(input: {
  acquiredBy?: string;
  giftRelation?: string;
  isFirstHome?: boolean;
  acquisitionCause?: string;
  encumbrance?: number;
  isLuxuryProperty?: boolean;
  luxuryType?: string;
  /** §20 취득일 — 별장 폐지 판단 기준 (법률 제19230호 부칙 제2조) */
  acquisitionDate?: string;
}): InputValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 규칙 1: 법인 + 가족증여 (giftRelation) — 법인에게 가족 관계는 존재하지 않음
  if (input.acquiredBy === "corporation" && input.giftRelation === "spouse_or_lineal") {
    errors.push(
      "법인(corporation)에는 배우자·직계존비속 관계가 적용되지 않습니다. " +
      "giftRelation을 'other'로 변경하거나 acquiredBy를 'individual'로 수정하세요."
    );
  }

  // 규칙 2: 법인 + 생애최초 — 법인은 생애최초 감면 대상 아님
  if (input.acquiredBy === "corporation" && input.isFirstHome === true) {
    errors.push(
      "법인(corporation)은 생애최초 주택 감면(지방세특례제한법 §36의3) 대상이 아닙니다. " +
      "isFirstHome을 false로 수정하세요."
    );
  }

  // 규칙 3: 부담부증여 + 채무 0 — 부담이 없으면 부담부증여 성립 불가
  if (input.acquisitionCause === "burdened_gift" && input.encumbrance === 0) {
    errors.push(
      "부담부증여(burdened_gift)는 승계 채무가 0원이면 성립하지 않습니다. " +
      "encumbrance를 실제 채무액으로 입력하거나 acquisitionCause를 'gift'로 변경하세요."
    );
  }

  // 규칙 4: 별장 타입 + 2023-03-14 이후 취득 → 별장 중과 폐지 안내 (기준일 = §20 취득일)
  if (
    input.isLuxuryProperty === true &&
    input.luxuryType === "villa" &&
    input.acquisitionDate &&
    !isVillaLuxurySurchargeApplicable(input.acquisitionDate)
  ) {
    warnings.push(VILLA_ABOLISHED_MESSAGE);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

// ============================================================
// P1-4: 시가표준액 1억(수도권)/2억(비수도권) 이중 기준 중과 배제
// ============================================================

/**
 * [P1-4] 시가표준액 저가 주택 중과 배제 여부 판정
 *
 * 지방세법 시행령 §28의2 1호:
 * - 가목: 수도권 소재 — 시가표준액(전체 주택 기준) 1억원 이하
 * - 나목: 수도권 외 소재 — 시가표준액(전체 주택 기준) 2억원 이하
 * - 단서: 정비구역(재개발·재건축조합·소규모주택정비) 소재 주택은 배제 불가
 * - 연혁: 가목·나목 구분은 2025.1.2. 이후 취득 주택부터(대통령령 제35477호 부칙 제2조).
 *   그 전 취득은 전국 1억 — `getLowValueHouseLimit`
 *
 * @param wholeStdValue 전체 주택 시가표준액 (지분/부속토지 취득 시 전체 주택 기준)
 * @param isMetropolitanRegion 수도권 여부
 * @param isUrbanRegenerationArea 정비구역(재개발·재건축·소규모주택정비) 소재 여부
 * @param taxableHouseAcquisitionDate 취득하는 주택의 취득일 (YYYY-MM-DD) — 한도 연혁 판정
 *
 * 주의: 지분 50% 취득 + 전체 시가 2억 → 중과 배제 불가 (전체 기준이므로)
 */
export function isExemptFromSurcharge_LowValue(
  wholeStdValue: number,
  isMetropolitanRegion = true,
  isUrbanRegenerationArea = false,
  taxableHouseAcquisitionDate: string,
): boolean {
  // 정비구역은 단서에 의해 배제 불가
  if (isUrbanRegenerationArea) return false;

  return wholeStdValue <= getLowValueHouseLimit(isMetropolitanRegion, taxableHouseAcquisitionDate);
}

// ============================================================
// §28의2 17호: 2026.1.1. 이후 비수도권 미분양 아파트
// ============================================================

const ONEROUS_CAUSES = ["purchase", "exchange", "auction", "in_kind_investment"];

/**
 * 지방세법 시행령 §28의2 17호 — 사업주체가 사용검사·사용승인 후 분양하지 못한 아파트를
 * 2026.1.1.~2027.12.31.(종료일은 `ACQUISITION_CONST.UNSOLD_17HO_END` 주석 참조)에 최초로
 * 유상승계취득하고, 수도권 외·전용 85㎡ 이하·취득당시가액 6억원 이하이면 「중과세 대상으로 보지 않는다」.
 *
 * 미분양·최초 유상승계 여부는 사용자 선언(`isUnsoldApt`)을 믿는다. 면적·수도권 여부를 모르면
 * 적용하지 않고 경고만 남긴다(「모름」=혜택 불성립).
 */
export function assessUnsoldApt17hoExclusion(input: {
  isUnsoldApt?: boolean;
  acquisitionCause: string;
  acquisitionDate: string;
  areaSqm?: number;
  acquisitionValue: number;
  isMetropolitanRegion?: boolean;
}): { excluded: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (!input.isUnsoldApt || !ONEROUS_CAUSES.includes(input.acquisitionCause)) {
    return { excluded: false, warnings };
  }
  const d = input.acquisitionDate;
  if (d < ACQUISITION_CONST.UNSOLD_17HO_START || d > ACQUISITION_CONST.UNSOLD_17HO_END) {
    return { excluded: false, warnings };
  }
  const basis = ACQUISITION.SURCHARGE_EXCLUSION_UNSOLD_17HO;
  if (input.isMetropolitanRegion !== false) {
    warnings.push(
      input.isMetropolitanRegion === undefined
        ? `미분양 아파트 중과 배제(${basis}) — 수도권 여부를 알 수 없어 적용하지 않았습니다. 수도권 외 소재인지 확인하세요.`
        : `미분양 아파트 중과 배제(${basis}) — 수도권 소재 주택은 적용되지 않습니다.`
    );
    return { excluded: false, warnings };
  }
  if (input.areaSqm === undefined) {
    warnings.push(`미분양 아파트 중과 배제(${basis}) — 전용면적을 입력하지 않아 적용하지 않았습니다. 85㎡ 이하인지 확인하세요.`);
    return { excluded: false, warnings };
  }
  if (input.areaSqm > ACQUISITION_CONST.HANSI_UNSOLD_MAX_AREA) {
    warnings.push(`미분양 아파트 중과 배제(${basis}) — 전용면적 ${input.areaSqm}㎡가 85㎡를 넘어 적용되지 않습니다.`);
    return { excluded: false, warnings };
  }
  if (input.acquisitionValue > ACQUISITION_CONST.HANSI_UNSOLD_PRICE_LIMIT) {
    warnings.push(`미분양 아파트 중과 배제(${basis}) — 취득당시가액 ${input.acquisitionValue.toLocaleString("ko-KR")}원이 6억원을 넘어 적용되지 않습니다.`);
    return { excluded: false, warnings };
  }
  return { excluded: true, warnings };
}

// ============================================================
// P1-6.5: §13의2④ 조정대상지역 지정 전 계약 보호
// ============================================================

/**
 * [P1-6.5] 조정대상지역 지정고시일 이전 계약 여부 판정
 *
 * 지방세법 §13의2④:
 * "조정대상지역 지정고시일 이전에 주택에 대한 매매계약(공동주택 분양계약 포함)을
 * 체결한 경우(계약금을 지급한 사실 등이 증빙서류에 의하여 확인되는 경우에 한함)에는
 * 조정대상지역으로 지정되기 전에 주택을 취득한 것으로 본다."
 *
 * 조건 만족 시 assessSurcharge 진입부에서 isRegulatedArea = false 강제 적용.
 *
 * @param contractDateBeforeRegulation 계약일이 조정지역 지정고시일 이전인지
 * @param hasContractDepositProof 계약금 지급 증빙 보유 여부
 */
export function isPreRegulationContractProtected(
  contractDateBeforeRegulation: boolean | undefined,
  hasContractDepositProof: boolean | undefined
): boolean {
  // 두 조건 모두 충족해야 보호 적용 (§13의2④ 단서)
  if (!contractDateBeforeRegulation) return false;
  if (!hasContractDepositProof) return false;
  return true;
}

export interface PreRegulationContractInput {
  contractDateBeforeRegulation?: boolean;
  hasContractDepositProof?: boolean;
  /** 취득 원인 — §13의2④는 「주택에 대한 매매계약(공동주택 분양계약을 포함한다)」만 (U5) */
  acquisitionCause?: string;
  /** 매매계약일(분양계약일 포함) */
  saleContractDate?: string;
  /** 조정대상지역 지정고시일 */
  regulationDesignationDate?: string;
}

/**
 * §13의2④ 지정 전 계약 보호 판정 (교재 대조 U5)
 *
 * - 매매계약(분양계약 포함)만 대상 — 증여·부담부증여·교환·경매는 매매계약이 아니다.
 * - 매매계약일과 지정고시일이 모두 있으면 「지정고시일 이전」(당일 포함)인지 날짜로 확인한다.
 *   토글이 켜져 있어도 계약일이 고시일보다 늦으면 적용하지 않고 경고한다.
 */
export function assessPreRegulationContract(input: PreRegulationContractInput): {
  isProtected: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!isPreRegulationContractProtected(input.contractDateBeforeRegulation, input.hasContractDepositProof)) {
    return { isProtected: false, warnings };
  }
  if (input.acquisitionCause !== undefined && input.acquisitionCause !== "purchase") {
    warnings.push(
      `조정대상지역 지정 전 계약 보호(${ACQUISITION.PRE_REGULATION_CONTRACT})는 매매계약(공동주택 분양계약 포함)에만 적용됩니다 — 이 취득 원인에는 적용하지 않았습니다.`
    );
    return { isProtected: false, warnings };
  }
  const c = input.saleContractDate;
  const d = input.regulationDesignationDate;
  if (c && d && c > d) {
    warnings.push(
      `조정대상지역 지정 전 계약 보호(${ACQUISITION.PRE_REGULATION_CONTRACT}) — 매매계약일(${c})이 지정고시일(${d})보다 늦어 적용하지 않았습니다.`
    );
    return { isProtected: false, warnings };
  }
  if (!c || !d) {
    warnings.push(
      `조정대상지역 지정 전 계약 보호(${ACQUISITION.PRE_REGULATION_CONTRACT}) — 매매계약일·지정고시일이 모두 입력되지 않아 날짜 확인 없이 「지정 전 계약」 선택을 그대로 적용했습니다.`
    );
  }
  return { isProtected: true, warnings };
}

/**
 * [P1-6.5] §13의2④ 보호 적용 시 isRegulatedArea 재정의
 *
 * 계약금 증빙과 계약일이 지정 전임이 확인되면 비조정지역 취득 간주.
 *
 * @param isRegulatedArea 현재 잔금일 기준 조정대상지역 여부
 * @param input §13의2④ 관련 입력
 */
export function resolveRegulatedAreaStatus(
  isRegulatedArea: boolean | undefined,
  input: PreRegulationContractInput
): boolean {
  const isProtected = assessPreRegulationContract(input).isProtected;

  // 보호 적용 시 비조정지역 취득으로 간주
  if (isProtected && isRegulatedArea) {
    return false; // 비조정으로 강제
  }

  return isRegulatedArea ?? false;
}

export const EXCLUSION_LEGAL_BASIS = [
  ACQUISITION.SURCHARGE_EXCLUSION,
  ACQUISITION.PRE_REGULATION_CONTRACT,
] as const;
