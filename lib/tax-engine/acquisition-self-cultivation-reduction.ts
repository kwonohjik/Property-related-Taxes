/**
 * 자경농지 취득세 감면 — 지방세특례제한법 §6
 *
 * [P2-5] 자경농민이 직접 경작할 목적으로 취득하는 농지 취득세 50% 경감 (지특법 §6①, 2026.12.31.까지)
 *
 * 감면 요건:
 *   - 본문(§6①): 자경농민(2년 이상 영농 — 시행령 §3① · 또는 후계농업경영인·청년창업형 후계농업경영인)
 *     이 직접 경작 목적으로 「취득하는」 농지 — 취득원인 제한 없음(조심 2026방2669: 상속)
 *   - 시행령 §3①(2년 영농형): 2년 영농 + 동일·인접 시·군·구 또는 30km(2021.1.1. 전 20km) 거주 + 농업 외 소득 미만(2015.1.1.~)
 *   - 대상: 농지(지방세법 시행령 §21 — 논·밭·과수원 + 축산용 목장용지 → land_farmland)
 *     · 「관계 법령에 따라 농지를 조성하기 위하여 취득하는 임야」(→ land)
 *   - 시행령 §3②(모두): 도시지역 밖 + 주소지 요건 + 본인·배우자 소유분과 합한 면적이 지목별 한도 이내
 *     (논·밭·과수원 3만㎡·농업진흥지역 20만㎡ / 목장용지 25만㎡ / 임야 30만㎡) — 초과부분만 제외
 *   - 「확인되지 않음」은 요건 불성립 + 확인 필요(memory `feedback_unknown_fact_applies_unfavorably`)
 *
 * 감면액: 취득세 본세 × 50%
 *
 * 감면 중복배제 (지방세특례제한법 §180):
 *   생애최초 감면(지특법 §36의3)과 동시 해당 시 감면되는 세액이 큰 1건만 적용
 *   (취득세는 조특법 §127이 아닌 지특법 §180이 근거 — KoreanLaw 2026-06-11 확인)
 */

import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { round2 } from "./area-utils";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 면적(소수 2자리) → 0.01㎡ 정수 — 안분을 정수로 해 부동소수 곱 뒤 floor의 1원 과소를 피한다(리뷰 AR-09 · `acquisition-calamity-reduction.ts`와 같은 방식) */
const centi = (a: number) => Math.round(round2(a) * 100);
import type { SelfCultivationLandKind } from "./types/acquisition.types";

/** 지특령 §3②3호 지목 표기 */
export const SELF_CULTIVATION_LAND_KIND_LABEL: Record<SelfCultivationLandKind, string> = {
  field: "논·밭·과수원",
  pasture: "목장용지",
  forest: "임야",
};

// ============================================================
// 자경농지 감면 입력 타입
// ============================================================

export interface SelfCultivationInput {
  /** 취득자가 2년 이상 영농 종사자 여부 */
  isSelfCultivatedFarmer?: boolean;
  /** 영농 종사 연수 */
  farmingYears?: number;
  /** 취득 농지 면적 (㎡) */
  farmlandArea?: number;
  /** 농지 소재지에서 거주지까지 거리 (km) */
  farmlandLocationDistance?: number;
  /**
   * [R3-12] 농지 소재 시·군·구 또는 잇닿은(인접) 시·군·구 거주 여부.
   * 지특령 §3①2호·§3②2호 거주요건은 '동일·인접 시·군·구 거주' OR '30km 이내' 선택.
   * true이면 거리(km)와 무관하게 거주요건 충족.
   */
  residesInSameOrAdjacentJurisdiction?: boolean;
  /** 취득세 본세 (감면 계산 기준) */
  acquisitionTax: number;
  /** 물건 유형 (농지 여부 확인) */
  propertyType: string;
  /** 취득 원인 (원시·간주취득 제외) */
  acquisitionCause: string;
  /** §20 취득일 (YYYY-MM-DD) — §6① 일몰·영 §3 연혁 판정 */
  acquisitionDate: string;
  /** §6① 「후계농업경영인 및 청년창업형 후계농업경영인」 — 2년 영농(영 §3①) 대신 자경농민 */
  isSuccessorFarmer?: boolean;
  /** 영 §3①3호 직전 연도 농업 외 종합소득금액이 기준 금액 미만 — 미확인이면 불성립 */
  nonFarmIncomeBelowLimit?: boolean;
  /** 영 §3②1호 농지 소재지가 도시지역(개발제한구역·녹지지역 제외) 밖 — 미확인이면 불성립 */
  farmlandOutsideUrbanArea?: boolean;
  /** 영 §3②3호 지목 구분 — 미입력 + 농지(land_farmland)는 논·밭·과수원 */
  selfCultivationLandKind?: SelfCultivationLandKind;
  /** 영 §3②3호 본인·배우자가 이미 소유한 같은 지목의 면적(㎡, 도시지역 안 포함) — 미입력이면 불성립 */
  existingFarmlandArea?: number;
  /** 영 §3②3호 괄호 — 농업진흥지역 안의 논·밭·과수원(한도 20만㎡) */
  isFarmlandPromotionArea?: boolean;
}

// ============================================================
// 자경농지 감면 결과 타입
// ============================================================

export interface SelfCultivationReductionResult {
  /** 감면 요건 충족 여부 */
  isEligible: boolean;
  /** 감면액 (원) */
  reductionAmount: number;
  /** 미충족 요건 */
  ineligibleReasons: string[];
  /** 법적 근거 */
  legalBasis: string;
  /** 경고·안내 메시지 */
  warnings: string[];
  /**
   * 면적 한도 초과 시 경감대상 비율(지특령 §3②3호 「초과부분만을 경감대상에서 제외」) — 한도 면적/취득 농지 면적.
   * 본세 감면과 같은 비율을 지방교육세 감면(지방세법 §151①1호 다목1))에도 쓴다. 한도 이내면 undefined(전부 경감대상).
   */
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
}

/** 경감대상 면적 비율 문구 — 「30,000㎡를 취득 면적 60,000㎡로 나눈 비율」 (계산 과정 「경감대상(…)」 안에 들어간다) */
export function selfCultivationShareText(share: { eligibleArea: number; totalArea: number }): string {
  return `${share.eligibleArea.toLocaleString("ko-KR")}㎡를 취득 면적 ${share.totalArea.toLocaleString("ko-KR")}㎡로 나눈 비율`;
}

/** 지특법 §6① 「취득하는」 — 취득원인 제한 없음(조심 2026방2669: 상속 농지에도 §6①·영 §3 적용). 원시·간주취득은 농지 취득이 아니다. */
export const NON_FARMLAND_ACQUISITION_CAUSES = [
  "new_construction", "extension", "reconstruction", "reclamation",
  "deemed_major_shareholder", "deemed_land_category", "deemed_renovation",
];

// ============================================================
// 자경농민 자격·소재지·면적 공용 헬퍼 — §6①·§6②·§6④가 같이 쓴다 (D-3 · 계획: acquisition-agri-seomin-6-33.plan.md)
// ============================================================

/**
 * 영 §3① 자경농민 자격 — 후계농업경영인·청년창업형 후계농업경영인이거나 2년 이상 영농 + 직전 연도 농업 외 소득(2015.1.1.~).
 * 자경농민 정의 연혁(2015.12.31.까지 농업계열 학생 등 — 계획서 V-6)은 다루지 않는다: 영농 연수·후계농업경영인·소득 3요건만 판정한다.
 */
export function assessFarmerQualification(a: {
  isSuccessorFarmer?: boolean;
  farmingYears?: number;
  nonFarmIncomeBelowLimit?: boolean;
  acquisitionDate: string;
}): { ineligibleReasons: string[]; warnings: string[] } {
  const ineligibleReasons: string[] = [];
  const warnings: string[] = [];
  const D = ACQUISITION.SELF_CULTIVATION_CRITERIA;
  const C = ACQUISITION_CONST;
  const acq = a.acquisitionDate.slice(0, 10);
  if (a.isSuccessorFarmer) {
    warnings.push(`후계농업경영인·청년창업형 후계농업경영인(「후계농어업인 및 청년농어업인 육성ㆍ지원에 관한 법률」 제8조) 해당 여부는 입력값을 그대로 믿고 계산합니다 — 영농 연수·소득 요건(${D}①)은 보지 않습니다.`);
  } else {
    const farmingYears = a.farmingYears ?? 0;
    if (farmingYears < C.SELF_CULTIVATION_MIN_YEARS) {
      ineligibleReasons.push(
        `영농 종사 연수 부족 (현재 ${farmingYears}년, 요건 ${C.SELF_CULTIVATION_MIN_YEARS}년 이상)`
      );
    }
    // 영 §3①3호 — 2015.1.1. 이후 취득부터(대통령령 제25556호 부칙 제1조 단서·제3조)
    if (acq >= C.SELF_CULTIVATION_INCOME_TEST_FROM && !a.nonFarmIncomeBelowLimit) {
      ineligibleReasons.push(`(확인 필요) 직전 연도 농업 외 종합소득금액이 기준 금액 미만인지 확인되지 않았습니다 (${D}①3호)`);
    }
    if (acq >= C.SELF_CULTIVATION_INCOME_REF_DELETED_FROM) {
      warnings.push(`${D}①3호가 가리키는 「농업ㆍ농촌 공익기능 증진 직접지불제도 운영에 관한 법률 시행령」 제6조제1항(3,700만원)이 2026.11.13. 삭제되어, 그 뒤 취득분의 소득 기준 금액은 확인 필요입니다.`);
    }
  }
  return { ineligibleReasons, warnings };
}

/** 영 §3②2호·§3④2호 거주 거리 한도(km) — 2021.1.1. 전 취득 20km(대통령령 제31344호 부칙 제2조) */
export function residenceMaxKm(acquisitionDate: string): number {
  return acquisitionDate.slice(0, 10) < ACQUISITION_CONST.SELF_CULTIVATION_30KM_FROM
    ? ACQUISITION_CONST.SELF_CULTIVATION_MAX_DISTANCE_KM_PRE_2021
    : ACQUISITION_CONST.SELF_CULTIVATION_MAX_DISTANCE_KM;
}

/** 영 §3② 소재지 요건 — 도시지역 밖(1호, `requireOutsideUrban`이면) + 주소지 거리(2호, `requireResidence`이면). 사유 목록을 돌려준다 */
export function assessFarmlandLocation(a: {
  acquisitionDate: string;
  outsideUrbanArea?: boolean;
  residesInSameOrAdjacentJurisdiction?: boolean;
  distanceKm?: number;
  /** 사유 문구의 대상 — 농지(§6①·§6④ 농지·임야) · 시설(§6②·§6④ 시설) */
  subject: "농지" | "시설";
  /** 근거 조항 접두 — 「지방세특례제한법 시행령 §3②」 · 「지방세특례제한법 시행령 §3④」 */
  clauseRef: string;
  requireOutsideUrban?: boolean;
  requireResidence?: boolean;
}): string[] {
  const reasons: string[] = [];
  const ga = a.subject === "시설" ? "이" : "가";
  const subj = a.subject;
  // 영 §3②1호 — 소재지가 도시지역(개발제한구역·녹지지역 제외) 밖
  if ((a.requireOutsideUrban ?? true) && !a.outsideUrbanArea) {
    reasons.push(`(확인 필요) ${subj}${ga} 도시지역(개발제한구역·녹지지역 제외) 밖에 있는지 확인되지 않았습니다 (${a.clauseRef}1호)`);
  }
  // 영 §3①2호·②2호 거주 — 동일·인접 시·군·구 거주 또는 거리 이내
  if ((a.requireResidence ?? true) && a.residesInSameOrAdjacentJurisdiction !== true) {
    const maxKm = residenceMaxKm(a.acquisitionDate);
    if (a.distanceKm === undefined) {
      reasons.push(`(확인 필요) 거주 요건을 판정할 수 없습니다 — 동일·인접 시·군·구 거주 여부나 ${subj}까지 거리를 입력하세요 (${a.clauseRef}2호)`);
    } else if (a.distanceKm > maxKm) {
      reasons.push(
        `거주 요건 미충족 — 동일·인접 시·군·구 미거주 + 거리 초과 (현재 ${a.distanceKm}km, 요건 ${maxKm}km 이내)`
      );
    }
  }
  return reasons;
}

/** 영 §3②3호 면적 한도 — 본인·배우자 소유분 + 새로 취득하는 면적의 합이 지목별 한도 이내. 사유 + 한도 면적을 돌려준다 */
export function assessFarmlandAreaLimit(a: {
  kind: SelfCultivationLandKind | undefined;
  farmlandArea?: number;
  existingArea?: number;
  isFarmlandPromotionArea?: boolean;
}): { ineligibleReasons: string[]; maxArea: number; kindLabel: string } {
  const ineligibleReasons: string[] = [];
  const C = ACQUISITION_CONST;
  const D = ACQUISITION.SELF_CULTIVATION_CRITERIA;
  const kindLabel = SELF_CULTIVATION_LAND_KIND_LABEL[a.kind ?? "field"];
  const maxArea =
    a.kind === "pasture" ? C.SELF_CULTIVATION_MAX_AREA_PASTURE
    : a.kind === "forest" ? C.SELF_CULTIVATION_MAX_AREA_FOREST
    : a.isFarmlandPromotionArea ? C.SELF_CULTIVATION_MAX_AREA_PROMOTION
    : C.SELF_CULTIVATION_MAX_AREA;
  if (a.farmlandArea === undefined || a.farmlandArea <= 0) {
    ineligibleReasons.push(`(확인 필요) 취득 ${kindLabel} 면적이 없어 면적 한도를 판정할 수 없습니다 (${D}②3호)`);
  }
  if (a.existingArea === undefined) {
    ineligibleReasons.push(`(확인 필요) 본인·배우자가 이미 소유한 ${kindLabel} 면적(없으면 0)이 없어 면적 한도를 판정할 수 없습니다 (${D}②3호)`);
  } else if (a.existingArea >= maxArea) {
    ineligibleReasons.push(
      `면적 한도 초과 — 이미 소유한 ${kindLabel} ${a.existingArea.toLocaleString("ko-KR")}㎡가 ${kindLabel} 한도 ${maxArea.toLocaleString("ko-KR")}㎡ 이상이라 새로 취득하는 ${kindLabel} 전부가 초과부분입니다 (${D}②3호)`
    );
  }
  return { ineligibleReasons, maxArea, kindLabel };
}

// ============================================================
// 메인 함수: assessSelfCultivationReduction
// ============================================================

/**
 * 자경농지 취득세 50% 감면 적용 판정
 *
 * 순수 함수 — DB 직접 호출 없음.
 *
 * @param input 자경농지 감면 입력
 * @returns 감면 적용 여부 + 감면액
 *
 * @example
 * // 농지 매매 3%, 취득세 본세 1,500만원
 * assessSelfCultivationReduction({
 *   isSelfCultivatedFarmer: true,
 *   farmingYears: 5,
 *   farmlandArea: 3000,
 *   farmlandLocationDistance: 15,
 *   acquisitionTax: 15_000_000,
 *   propertyType: "land_farmland",
 *   acquisitionCause: "purchase",
 * })
 * // → reductionAmount: 7_500_000 (50%)
 */
export function assessSelfCultivationReduction(
  input: SelfCultivationInput
): SelfCultivationReductionResult {
  const warnings: string[] = [];
  const ineligibleReasons: string[] = [];

  // 기본 확인: 자경농지 감면 여부 플래그가 없으면 미신청
  if (!input.isSelfCultivatedFarmer) {
    return {
      isEligible: false,
      reductionAmount: 0,
      ineligibleReasons: ["자경농지 감면 미신청"],
      legalBasis: ACQUISITION.SELF_CULTIVATION_REDUCTION,
      warnings,
    };
  }

  // 물건 유형 — 농지(논·밭·과수원·목장용지)는 land_farmland, 농지 조성용 임야는 land
  const kind: SelfCultivationLandKind | undefined =
    input.selfCultivationLandKind ?? (input.propertyType === "land_farmland" ? "field" : undefined);
  if (kind === "forest") {
    if (input.propertyType !== "land") {
      ineligibleReasons.push(`임야는 물건 유형 「토지」로 계산합니다 — 지방세법 시행령 §21의 농지가 아닙니다 (${ACQUISITION.SELF_CULTIVATION_REDUCTION}①)`);
    }
  } else if (input.propertyType !== "land_farmland") {
    ineligibleReasons.push(
      `취득 물건이 농지가 아님`
    );
  }
  const kindLabel = SELF_CULTIVATION_LAND_KIND_LABEL[kind ?? "field"];
  const isForest = kind === "forest";

  // 일몰: §6① 「2026년 12월 31일까지 경감한다」
  if (input.acquisitionDate.slice(0, 10) > ACQUISITION_CONST.SELF_CULTIVATION_UNTIL) {
    ineligibleReasons.push(
      `감면 기한 경과 — ${ACQUISITION.SELF_CULTIVATION_REDUCTION}①은 2026년 12월 31일까지 취득하는 농지에 적용합니다 (취득일 ${input.acquisitionDate.slice(0, 10)})`
    );
  }

  // 취득 원인 — §6①은 원인을 한정하지 않는다(유상·상속·증여 모두 「취득」)
  if (NON_FARMLAND_ACQUISITION_CAUSES.includes(input.acquisitionCause)) {
    ineligibleReasons.push("자경농지 감면은 매매·상속·증여 등으로 농지를 취득하는 경우에 적용합니다 — 신축·증축·개축·매립·간척 등 원시취득과 간주취득은 대상이 아닙니다");
  }
  if (isForest && (input.acquisitionCause === "inheritance" || input.acquisitionCause === "inheritance_farmland")) {
    warnings.push(`상속 임야 — ${ACQUISITION.SELF_CULTIVATION_REDUCTION}①은 취득 원인을 한정하지 않아 감면 대상으로 계산했습니다. 「지방세법」 §15①2호 나목 세율 특례는 감면대상 「농지」 상속에만 적용되어 임야에는 적용하지 않습니다.`);
  } else if (input.acquisitionCause === "inheritance" || input.acquisitionCause === "inheritance_farmland") {
    warnings.push("상속 농지 — 조세심판원 2026방2669(2026.11.19.)는 상속 취득에도 §6①과 시행령 §3 요건을 적용했습니다. 감면은 「지방세법」 §15①2호 나목 세율 특례(표준세율에서 중과기준세율을 뺀 세율)로 산출한 세액에 적용합니다 — 조세심판원 2020지0918(2020.10.30.)은 특례세율 0.3%로 산출한 세액의 50%를 감면세액으로 보았고, 감면세액을 추징해도 세율 특례는 유지된다고 판단했습니다.");
  }

  const L = ACQUISITION.SELF_CULTIVATION_REDUCTION;
  const D = ACQUISITION.SELF_CULTIVATION_CRITERIA;
  const C = ACQUISITION_CONST;
  const acq = input.acquisitionDate.slice(0, 10);

  // 자경농민: 「2년 이상 영농에 종사한 사람」(영 §3①) 또는 「후계농업경영인 및 청년창업형 후계농업경영인」(§6①)
  const qualification = assessFarmerQualification({
    isSuccessorFarmer: input.isSuccessorFarmer,
    farmingYears: input.farmingYears,
    nonFarmIncomeBelowLimit: input.nonFarmIncomeBelowLimit,
    acquisitionDate: acq,
  });
  ineligibleReasons.push(...qualification.ineligibleReasons);
  warnings.push(...qualification.warnings);

  // 영 §3②1호 도시지역 밖 · 영 §3①2호·②2호 거주
  ineligibleReasons.push(...assessFarmlandLocation({
    acquisitionDate: acq,
    outsideUrbanArea: input.farmlandOutsideUrbanArea,
    residesInSameOrAdjacentJurisdiction: input.residesInSameOrAdjacentJurisdiction,
    distanceKm: input.farmlandLocationDistance,
    subject: "농지",
    clauseRef: `${D}②`,
  }));

  // 영 §3②3호 — 본인·배우자 소유분 + 새로 취득하는 면적의 합이 지목별 한도 이내. 초과부분만 경감 제외.
  const farmlandArea = input.farmlandArea;
  const existingArea = input.existingFarmlandArea;
  const areaLimit = assessFarmlandAreaLimit({
    kind, farmlandArea, existingArea, isFarmlandPromotionArea: input.isFarmlandPromotionArea,
  });
  const { maxArea } = areaLimit;
  ineligibleReasons.push(...areaLimit.ineligibleReasons);

  // 요건 불충족 시 감면 불가
  if (ineligibleReasons.length > 0) {
    return {
      isEligible: false,
      reductionAmount: 0,
      ineligibleReasons,
      legalBasis: L,
      warnings,
    };
  }

  const newArea = farmlandArea as number;
  // 면적은 반올림 2자리(area-utils) — 소수 면적 뺄셈의 부동소수 꼬리를 남기지 않는다
  const eligibleArea = Math.min(newArea, round2(maxArea - (existingArea as number)));
  const isAreaExceeded = eligibleArea < newArea;

  // 경감대상 본세: 합계 면적 한도 초과 시 경감대상 면적 비율만 (초과분 제외)
  const eligibleBaseTax = isAreaExceeded
    ? safeMultiplyThenDivide(input.acquisitionTax, centi(eligibleArea), centi(newArea))
    : input.acquisitionTax;

  if (isAreaExceeded) {
    warnings.push(
      `이미 소유한 ${kindLabel} ${(existingArea as number).toLocaleString("ko-KR")}㎡와 취득 ${kindLabel} ${newArea.toLocaleString("ko-KR")}㎡의 합계가 ${kindLabel} 한도 ${maxArea.toLocaleString("ko-KR")}㎡ 초과 — ` +
      `초과분은 경감대상에서 제외되어 경감대상 면적 ${eligibleArea.toLocaleString("ko-KR")}㎡분만 감면 적용 (${D}②3호).`
    );
  }
  if (acq < C.SELF_CULTIVATION_INCOME_TEST_FROM) {
    warnings.push(`2015.1.1. 전 취득 — 농업 외 소득 요건(${D}①3호)은 2015.1.1. 이후 취득분부터 적용되어 보지 않았습니다.`);
  }

  // 감면액 계산: 경감대상 본세 × 50%
  const reductionAmount = Math.floor(
    eligibleBaseTax * ACQUISITION_CONST.SELF_CULTIVATION_REDUCTION_RATE
  );

  // 사후 관리 안내 (추징 사유 — §6① 단서 1·2호)
  warnings.push(
    isForest
      ? `자경농민의 농지 조성용 임야 감면 적용 — ${L}①. ` +
        "정당한 사유 없이 취득일부터 2년이 지날 때까지 농지 조성을 시작하지 않거나, 직접 경작한 기간이 2년 미만인 상태에서 매각·증여하거나 다른 용도로 사용하면 감면세액을 추징합니다."
      : `자경농지 감면 적용 — ${L}①. ` +
        "정당한 사유 없이 취득일부터 2년이 지날 때까지 직접 경작하지 않거나, 직접 경작한 기간이 2년 미만인 상태에서 매각·증여하거나 다른 용도로 사용하면 감면세액을 추징합니다."
  );

  return {
    isEligible: true,
    reductionAmount,
    ineligibleReasons: [],
    legalBasis: L,
    warnings,
    ...(isAreaExceeded ? { eligibleAreaShare: { eligibleArea, totalArea: newArea } } : {}),
  };
}
