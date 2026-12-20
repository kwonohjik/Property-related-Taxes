/**
 * 취득세 중과세 판정 통합 오케스트레이터 (Phase 1 리팩터)
 *
 * [P1-7] acquisition-surcharge/ 모듈 분할 후 통합 진입점
 *
 * 판단 순서 (8단계 흐름):
 * 1. [P1-0] 입력 일관성 검증
 * 2. [P1-6.5] §13의2④ 지정 전 계약 보호 → isRegulatedArea 재정의
 * 3. [P1-6] 부담부증여 배우자/직계존비속 → 전체 무상 처리
 * 4. [P1-4] 시가표준액 저가 주택 중과 배제 (수도권 1억 / 비수도권 2억)
 * 5. [P1-1/§13⑦] 사치성 재산 중과 (단독/다주택중복/대도시법인중복)
 * 6. [P1-3] 무상취득(증여) 중과 (§13의2② 3분기 흐름)
 * 7. [P1-5] 일시적 2주택 배제
 * 8. [P1-2] 다주택 중과 (§13의2① — 법인/조정/비조정 × 주택 수)
 * 9. 생애최초 감면 — 요건 충족 시 8단계 §13의2① 중과를 적용하지 않는다(지특법 §36의3① 괄호)
 *
 * 지방세법 §13⑤·§13의2·시행령 §28의2~§28의6
 */

import { resolveFirstHomeRegime } from "../acquisition-first-home-era";
import { judgeFirstHomeEligibility } from "../acquisition-first-home-era";
import { calcFirstHomeReductionAmount } from "../acquisition-first-home-era";
import { reductionWholeHouseValue, reductionWholeHouseValueNotice } from "../acquisition-reduction-whole-value";
import { FIRST_HOME_ONEROUS_CAUSES } from "../acquisition-first-home-era";
import { ACQUISITION, ACQUISITION_CONST } from "../legal-codes";
import { applyRate } from "../tax-utils";
import type { SurchargeDecision } from "../types/acquisition.types";

import {
  validateInputConsistency,
  isExemptFromSurcharge_LowValue,
  resolveRegulatedAreaStatus,
  assessPreRegulationContract,
  assessUnsoldApt17hoExclusion,
} from "./exclusion";
import { assessAcquiredHouseExclusion } from "./acquired-house-exclusion";
import { describeLowValueHouseLimit } from "./low-value-limit";
import {
  assessMultiHouseSurcharge,
  isCorporateHouseAcquirer,
  assessGiftSurcharge,
  assessTemporaryTwoHouse,
} from "./multi-house";
import {
  calcLuxurySurchargeRate,
  isVillaLuxurySurchargeApplicable,
  VILLA_ABOLISHED_MESSAGE,
  type LuxuryPropertyType,
} from "./luxury";
import {
  isBurdenedGiftExcluded,
  getBurdenedGiftExclusionMessage,
} from "./corp-house";

// ============================================================
// 통합 입력 타입 (SurchargeCheckInput 확장)
// ============================================================

export interface SurchargeCheckInput {
  // ── 기본 물건/취득자 정보 ──
  propertyType: string;
  acquisitionCause: string;
  acquisitionValue: number;
  acquiredBy: string;

  // ── 주택 중과 기본 입력 ──
  /** 취득 후 주택 수 (취득 대상 포함) */
  houseCountAfter?: number;
  /** 잔금일 기준 조정대상지역 여부 (§13의2④ 보호 전 원래 값) */
  isRegulatedArea?: boolean;
  /** 사치성 재산 여부 */
  isLuxuryProperty?: boolean;
  /** 사치성 재산 유형 (별장 폐지 판단 포함) */
  luxuryType?: LuxuryPropertyType;
  /** 기본세율 (사치성·§13⑦ 계산용) */
  basicRate?: number;

  // ── [P1-0] 입력 일관성 검증 ──
  /** 잔금일 (별장 폐지 판단용) */
  balanceDate?: string;
  /**
   * 취득하는 주택의 취득일 (YYYY-MM-DD, 지방세법 §20 확정 취득일) — §28의2 1호 저가주택 한도 연혁
   * (대통령령 제35477호 부칙 제2조). 오케스트레이터가 `determineAcquisitionTiming` 결과를 넘긴다.
   * 미전달 시 잔금일 → 오늘 순(엔진의 취득시기 기본값과 같은 규약).
   */
  acquisitionDate?: string;

  // ── [P1-3/v4 M4] 무상취득 단서 ──
  /** 증여자 관계 (수증자 관점) — 단서 배제 여부 판단 */
  giftorRelation?:
    | "spouse"
    | "lineal_ascendant"
    | "lineal_ascendant_spouse"
    | "lineal_descendant"
    | "lineal_descendant_step"
    | "other";
  /** 증여자가 무상취득 직전 1세대 1주택자인지 */
  giftorIs1HHHolder?: boolean;
  /** 세율특례 사유 (divorce_division 시 단서 배제) */
  specialRateType?: string;

  // ── [P1-4] 시가표준액 저가 배제 ──
  /** 전체 주택 시가표준액 (지분/부속토지 취득 시 전체 주택 기준) */
  wholeHouseStandardValue?: number;
  /**
   * 해당 주택 시가표준액 — §13의2② 3억 임계 판정의 fallback.
   * R3-03: 단일주택 증여 등 wholeHouseStandardValue 미입력 시 이 값으로 3억 임계를
   * 판정한다. 미전달 시 assessGiftSurcharge의 stdValue가 0이 되어 12% 중과가 영구 미발동.
   */
  standardValue?: number;
  /** 수도권 여부 (1억/2억 한도 결정) */
  isMetropolitanRegion?: boolean;
  /** §28의2 17호 — 취득 주택이 비수도권 미분양 아파트라는 선언 */
  isUnsoldApt17ho?: boolean;
  /** §28의2 2~16·18호 — 취득 주택 자체가 해당하는 호 (`acquired-house-exclusion.ts`) */
  acquiredHouseExclusion?: string;
  /** 취득 주택 전용면적 ㎡ (§28의2 17호 85㎡ 판정) */
  areaSqm?: number;
  /** 정비구역(재개발·재건축·소규모정비) 소재 여부 */
  isUrbanRegenerationArea?: boolean;

  // ── [P1-5] 일시적 2주택 ──
  /** 일시적 2주택 (종전 주택 처분 예정) */
  isTemporaryTwoHouse?: boolean;
  /** 종전 주택 소재 지역 */
  previousHouseRegion?: "regulated" | "non_regulated";
  /** 신규 주택 소재 지역 */
  newHouseRegion?: "regulated" | "non_regulated";
  /** 매매계약일(분양계약 포함) — §28의5① 2026.9.30. 개정 부칙 제2조② 종전 계약 판정 */
  saleContractDate?: string;

  // ── [P1-6] 부담부증여 관계 ──
  /** 부담부증여 시 증여자 관계 (배우자·직계존비속 간 → 전체 무상 처리) */
  giftRelation?: "spouse_or_lineal" | "other";

  // ── [P1-6.5] §13의2④ 지정 전 계약 보호 ──
  /** 계약일이 조정지역 지정고시일 이전인지 */
  contractDateBeforeRegulation?: boolean;
  /** 조정대상지역 지정고시일 — §13의2④ 날짜 확인(U5) */
  regulationDesignationDate?: string;
  /** 계약금 지급 증빙 보유 여부 */
  hasContractDepositProof?: boolean;

  // ── [§13⑦] 사치성 + 대도시 법인 중복 ──
  /** 대도시 법인 중과(§13②) 적용 여부 */
  isCorpMetroSurcharge?: boolean;

  // ── [E-6] 법률 제17473호 부칙 제6조 ──
  /**
   * 부칙 제6조가 적용되면 그 사유(결과 화면용). 주어지면 §13의2(다주택·법인 주택 중과·사치성 중복)를
   * 판정하지 않는다 — 종전 세율은 호출자가 `basicRate`(4주택 4%)·법인 중과로 넘긴다.
   */
  pre17473Exception?: string;
  /** 종전 규정을 쓰는 이유 — 근거 조문 선택(부칙 제2조 시행 전 취득 / 부칙 제6조 이전 매매계약) */
  pre17473Regime?: "before_enforcement" | "addenda_6";

  // ── 생애최초 감면 ──
  isFirstHome?: boolean;
  isMetropolitan?: boolean;
  acquisitionTax?: number;
  /** 종전 §36의3①(2022.6.20. 이전 취득) 합산소득 7천만원 이하 */
  firstHomeIncomeWithin70M?: boolean;
  /** §36의3①1호 소형주택 (2025.1.1. 이후 취득분만 300만원) */
  isSmallHouseFirstHome?: boolean;
  /** §36의3①1호 라목 인구감소지역 주택 (2026.1.1. 이후 취득분만 300만원) */
  isDepopulationAreaFirstHome?: boolean;
  /** 취득 지분율 (0~1) — 1 미만이면 §36의3② 공동취득 총 감면액 한도를 본다 */
  acquisitionOwnershipShare?: number;
}

// ============================================================
// 확장된 SurchargeDecision 타입
// ============================================================

export interface ExtendedSurchargeDecision extends SurchargeDecision {
  /** 적용된 분기 식별자 */
  appliedBranch?: "luxury_solo" | "luxury_multi" | "luxury_corp" | "corp_housing" | "multi_house_8" | "multi_house_12" | "gift_12" | "basic" | "villa_abolished";
  /** 일시적 2주택 처분기한 (YYYY-MM-DD) */
  temporaryTwoHouseDeadlineDate?: string;
  /** 일시적 2주택 처분기한 연수 */
  temporaryTwoHouseDeadlineYears?: number;
  /** §13의2④ 지정 전 계약 보호 적용 여부 */
  preRegulationContractApplied?: boolean;
  /** 무상취득 단서 배제 사유 */
  giftExclusionReason?: string;
}

// ============================================================
// 메인 assessSurcharge 함수 (Phase 1 리팩터)
// ============================================================

/**
 * 취득세 중과세 종합 판정 — Phase 1 리팩터
 *
 * 이전 getSurchargeRateForLuxury(basicRate × 5) 공식 폐지 → calcLuxurySurchargeRate로 교체.
 *
 * 중과 판단 순서:
 * 1. 입력 일관성 검증 (P1-0)
 * 2. §13의2④ 지정 전 계약 보호 → isRegulatedArea 재정의 (P1-6.5)
 * 3. 부담부증여 배우자/직계존비속 → 취득 원인 재정의 (P1-6)
 * 4. 시가표준액 저가 배제 (P1-4)
 * 5. 사치성 중과 (P1-1) — 별장 폐지 포함, §13⑦ 포함
 * 6. 증여 중과 (P1-3) — 3분기 흐름
 * 7. 일시적 2주택 배제 (P1-5)
 * 8. 다주택 중과 (P1-2) — §13의2①
 * 9. 생애최초 감면
 */
export function assessSurcharge(input: SurchargeCheckInput): ExtendedSurchargeDecision {
  const warnings: string[] = [];
  const exceptions: string[] = [];

  const isHousing = input.propertyType === "housing";

  // ── 1단계: 입력 일관성 검증 (P1-0) ──
  const validation = validateInputConsistency({
    acquiredBy: input.acquiredBy,
    giftRelation: input.giftRelation,
    isFirstHome: input.isFirstHome,
    acquisitionCause: input.acquisitionCause,
    encumbrance: undefined, // SurchargeCheckInput은 encumbrance 없음 (base에서 검증)
    isLuxuryProperty: input.isLuxuryProperty,
    luxuryType: input.luxuryType,
    acquisitionDate: input.acquisitionDate ?? input.balanceDate,
  });

  if (!validation.isValid) {
    warnings.push(...validation.errors.map(e => `[입력 오류] ${e}`));
  }
  warnings.push(...validation.warnings);

  // ── 2단계: §13의2④ 지정 전 계약 보호 → isRegulatedArea 재정의 (P1-6.5) ──
  const preRegulationInput = {
    contractDateBeforeRegulation: input.contractDateBeforeRegulation,
    hasContractDepositProof: input.hasContractDepositProof,
    acquisitionCause: input.acquisitionCause,
    saleContractDate: input.saleContractDate,
    regulationDesignationDate: input.regulationDesignationDate,
  };
  const effectiveIsRegulatedArea = resolveRegulatedAreaStatus(input.isRegulatedArea, preRegulationInput);
  if (input.isRegulatedArea) warnings.push(...assessPreRegulationContract(preRegulationInput).warnings);
  const preRegulationContractApplied =
    input.isRegulatedArea === true && effectiveIsRegulatedArea === false;

  if (preRegulationContractApplied) {
    exceptions.push(
      `조정대상지역 지정고시일 이전 계약 + 계약금 증빙 확인 → 비조정지역 취득으로 간주 (${ACQUISITION.PRE_REGULATION_CONTRACT})`
    );
  }

  // ── 3단계: 부담부증여 배우자/직계존비속 → 취득 원인 재정의 (P1-6) ──
  let effectiveCause = input.acquisitionCause;
  if (input.acquisitionCause === "burdened_gift") {
    const excluded = isBurdenedGiftExcluded(input.giftRelation);
    if (excluded) {
      effectiveCause = "gift"; // 전체 무상 처리
      exceptions.push(getBurdenedGiftExclusionMessage());
    }
  }

  // ── 3.5단계: [E-6] 법률 제17473호 부칙 제6조 — §13의2 개정규정 대신 종전 규정 ──
  //   사치성(§13⑤)은 부칙 대상이 아니므로 5단계로 가되, §13의2③ 중복(다주택 세율)은 쓰지 않는다.
  if (isHousing && input.pre17473Exception && !input.isLuxuryProperty) {
    exceptions.push(input.pre17473Exception);
    return {
      isSurcharged: false,
      appliedBranch: "basic",
      preRegulationContractApplied,
      firstHomeReduction: calcFirstHomeReduction(input),
      exceptions,
      warnings,
      legalBasis: [
        input.pre17473Regime === "before_enforcement"
          ? ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION
          : ACQUISITION.SURCHARGE_17473_TRANSITION,
      ],
    };
  }

  // ── 4단계: 시가표준액 저가 주택 중과 배제 (P1-4) ──
  if (isHousing) {
    const stdValue = input.wholeHouseStandardValue ?? 0;
    // 저가 배제는 wholeHouseStandardValue가 입력된 경우에만 적용
    if (stdValue > 0) {
      // 폼 기본값(false=비수도권)과 일치시키고, 명문부재 시 납세자 유리(2억 한도) 방향으로 default.
      const isMetro = input.isMetropolitanRegion ?? false;
      const isUrbanRegen = input.isUrbanRegenerationArea ?? false;
      const lowValueDate =
        input.acquisitionDate ?? input.balanceDate ?? new Date().toISOString().slice(0, 10);
      if (isExemptFromSurcharge_LowValue(stdValue, isMetro, isUrbanRegen, lowValueDate)) {
        const limit = describeLowValueHouseLimit(isMetro, lowValueDate);
        exceptions.push(
          `시가표준액 ${stdValue.toLocaleString("ko-KR")}원이 ${limit}원 이하 — 중과 배제 (${ACQUISITION.SURCHARGE_EXCLUSION} 1호)`
        );
        // 생애최초 감면 처리 후 배제 결과 반환
        const firstHomeReduction = calcFirstHomeReduction(input);
        return {
          isSurcharged: false,
          appliedBranch: "basic",
          exceptions,
          warnings,
          firstHomeReduction,
          legalBasis: [ACQUISITION.SURCHARGE_EXCLUSION],
        };
      }
    }
  }

  // ── 4.1단계: §28의2 17호 비수도권 미분양 아파트 중과 배제 (2026.1.1.~) ──
  if (isHousing) {
    const unsold = assessUnsoldApt17hoExclusion({
      isUnsoldApt: input.isUnsoldApt17ho,
      acquisitionCause: input.acquisitionCause,
      acquisitionDate: input.acquisitionDate ?? input.balanceDate ?? new Date().toISOString().slice(0, 10),
      areaSqm: input.areaSqm,
      acquisitionValue: input.acquisitionValue,
      isMetropolitanRegion: input.isMetropolitanRegion,
    });
    warnings.push(...unsold.warnings);
    if (unsold.excluded) {
      exceptions.push(
        `비수도권 미분양 아파트(85㎡·6억원 이하) 최초 유상승계취득 — 중과 배제 (${ACQUISITION.SURCHARGE_EXCLUSION_UNSOLD_17HO})`
      );
      return {
        isSurcharged: false,
        appliedBranch: "basic",
        exceptions,
        warnings,
        firstHomeReduction: calcFirstHomeReduction(input),
        legalBasis: [ACQUISITION.SURCHARGE_EXCLUSION_UNSOLD_17HO],
      };
    }
  }

  // ── 4.2단계: §28의2 2~16·18호 — 취득 주택 자체의 중과 예외 (§13의2①만 — 사치성·무상취득 중과는 그대로) ──
  const acquiredExclusion = isHousing
    ? assessAcquiredHouseExclusion({
        code: input.acquiredHouseExclusion,
        acquisitionCause: effectiveCause, // 배우자·직계존비속 부담부증여는 전부 증여(3단계) — §13의2① 없음
        acquisitionDate: input.acquisitionDate ?? input.balanceDate ?? new Date().toISOString().slice(0, 10),
        areaSqm: input.areaSqm,
        isMetropolitanRegion: input.isMetropolitanRegion,
        wholeStdValue: input.wholeHouseStandardValue ?? input.standardValue,
        specialRateType: input.specialRateType,
      })
    : { excluded: false, warnings: [] as string[] };
  warnings.push(...acquiredExclusion.warnings);

  // ── 5단계: 사치성 재산 중과 (P1-1, §13⑦) ──
  if (input.isLuxuryProperty) {
    // 별장 중과 폐지 시점 확인
    // 기준일 = §20 취득일 (법률 제19230호 부칙 제2조). balanceDate는 하위 엔진 직접 호출자용 fallback.
    if (input.luxuryType === "villa" && !isVillaLuxurySurchargeApplicable(input.acquisitionDate ?? input.balanceDate)) {
      exceptions.push(VILLA_ABOLISHED_MESSAGE);
      const firstHomeReduction = calcFirstHomeReduction(input);
      return {
        isSurcharged: false,
        appliedBranch: "villa_abolished",
        exceptions,
        warnings,
        firstHomeReduction,
        legalBasis: [ACQUISITION.LUXURY_SURCHARGE],
      };
    }

    // 사치성 + 다주택 중복 여부: 고급주택이면서 다주택 중과에도 해당 시
    let multiHouseRateForLuxury: number | undefined;
    if (input.pre17473Exception) exceptions.push(input.pre17473Exception);
    // §28의2 예외 주택은 §13의2①이 아니다 — §13의2③(다주택 세율 + 8%p) 대신 §13⑤만
    if (acquiredExclusion.exception) exceptions.push(acquiredExclusion.exception);
    if (isHousing && input.isLuxuryProperty && !input.pre17473Exception && !acquiredExclusion.excluded) {
      const multiResult = assessMultiHouseSurcharge({
        acquiredBy: input.acquiredBy,
        isHousing,
        isRegulatedArea: effectiveIsRegulatedArea,
        houseCount: input.houseCountAfter ?? 1,
        isOnerousAcquisition: isOnerousForMultiHouseCheck(effectiveCause),
      });
      if (multiResult.isSurcharged) {
        multiHouseRateForLuxury = multiResult.surchargeRate;
      }
    }

    // [R3-06] 사치성 + 증여 중과 중복(§13의2③): 무상취득(증여) 고급주택이 §13의2②(조정 3억↑
    //   12%)에 해당하면 그 세율을 multiHouseRate로 전달 → calcLuxurySurchargeRate 분기2에서
    //   12% + 중과기준세율×400%(8%p) = 20%. 미전달 시 luxury_solo 11.5%로 과소산정되던 결함.
    //   2020.8.12. 전 취득(부칙 제2조)에는 §13의2②·③이 없다 → pre17473Exception이면 건너뛴다.
    if (
      multiHouseRateForLuxury === undefined &&
      !input.pre17473Exception &&
      isHousing &&
      (effectiveCause === "gift" || effectiveCause === "donation")
    ) {
      const giftResult = assessGiftSurcharge({
        isHousing,
        isRegulatedArea: effectiveIsRegulatedArea,
        wholeStdValue: input.wholeHouseStandardValue ?? input.standardValue ?? 0,
        giftorIs1HHHolder: input.giftorIs1HHHolder,
        giftorRelation: input.giftorRelation,
        specialRateType: input.specialRateType,
      });
      if (giftResult.isSurcharged && giftResult.surchargeRate !== undefined) {
        multiHouseRateForLuxury = giftResult.surchargeRate;
      }
    }

    const luxuryResult = calcLuxurySurchargeRate({
      basicRate: input.basicRate ?? ACQUISITION_CONST.LUXURY_BASE_RATE,
      multiHouseRate: multiHouseRateForLuxury,
      isCorpMetroSurcharge: input.isCorpMetroSurcharge,
      isHousing,
      // §13⑦ 단서는 §11①8호(유상거래) 주택만 — 증여·상속·원시취득 주택은 본문
      isOnerousHousing: isHousing && isOnerousForMultiHouseCheck(effectiveCause),
      luxuryType: input.luxuryType,
      acquisitionDate: input.acquisitionDate ?? input.balanceDate,
    });

    const branch = luxuryResult.appliedBranch === "luxury_multi"
      ? "luxury_multi"
      : luxuryResult.appliedBranch === "luxury_corp"
      ? "luxury_corp"
      : "luxury_solo";

    warnings.push(luxuryResult.reason);

    return {
      // 지특법 §177 — 고급주택 등은 이 법의 감면대상에서 제외(생애최초 토글을 조용히 버리지 않고 고지)
      ...(isHousing && input.isFirstHome
        ? {
            firstHomeReduction: {
              isEligible: false,
              reductionAmount: 0,
              warnings: [
                `생애최초 감면 미적용 — 사치성 재산(${ACQUISITION.LUXURY_SURCHARGE_PROVISION})인 ${input.luxuryType === "villa" ? "별장" : "고급주택"}은 ${ACQUISITION.REDUCTION_EXCLUDED_PROPERTY}에 따라 감면대상에서 제외됩니다.`,
              ],
            },
          }
        : {}),
      isSurcharged: luxuryResult.isSurcharged,
      surchargeRate: luxuryResult.surchargeRate,
      surchargeReason: luxuryResult.reason,
      appliedBranch: branch as ExtendedSurchargeDecision["appliedBranch"],
      preRegulationContractApplied,
      exceptions,
      warnings,
      legalBasis: luxuryResult.legalBasis,
    };
  }

  // ── 6단계: 무상취득(증여) 중과 (P1-3 — §13의2②) ──
  // 증여 원인: gift 또는 부담부증여가 gift로 재정의된 경우
  if (isHousing && (effectiveCause === "gift" || effectiveCause === "donation")) {
    const stdValue = input.wholeHouseStandardValue
      ?? input.standardValue
      ?? 0;

    const giftResult = assessGiftSurcharge({
      isHousing,
      isRegulatedArea: effectiveIsRegulatedArea,
      wholeStdValue: stdValue,
      giftorIs1HHHolder: input.giftorIs1HHHolder,
      giftorRelation: input.giftorRelation,
      specialRateType: input.specialRateType,
    });

    if (giftResult.exclusionReason) {
      exceptions.push(giftResult.exclusionReason);
    }

    if (giftResult.isSurcharged) {
      warnings.push(giftResult.reason);
    } else {
      exceptions.push(giftResult.reason);
    }

    // 증여는 유상거래가 아니어서 §36의3 감면 대상이 아니다(calcFirstHomeReduction이 원인으로 거른다)
    const firstHomeReduction = calcFirstHomeReduction(input);

    return {
      isSurcharged: giftResult.isSurcharged,
      surchargeRate: giftResult.surchargeRate,
      surchargeReason: giftResult.isSurcharged ? giftResult.reason : undefined,
      appliedBranch: giftResult.appliedBranch as ExtendedSurchargeDecision["appliedBranch"],
      giftExclusionReason: giftResult.exclusionReason,
      preRegulationContractApplied,
      firstHomeReduction,
      exceptions,
      warnings,
      legalBasis: giftResult.legalBasis,
    };
  }

  // ── 6.5단계: §28의2 2~16·18호 중과 예외 (4.2단계 판정) ──
  if (acquiredExclusion.exception) {
    exceptions.push(acquiredExclusion.exception);
    return {
      isSurcharged: false,
      appliedBranch: "basic",
      preRegulationContractApplied,
      firstHomeReduction: calcFirstHomeReduction(input),
      exceptions,
      warnings,
      legalBasis: [ACQUISITION.SURCHARGE_EXCLUSION],
    };
  }

  // ── 7단계: 일시적 2주택 배제 (P1-5) ──
  // §28의5①은 법 §13의2①2호(1세대 2주택)의 일시적 2주택 — 법인(1호)에는 없다(교재 대조 T5).
  const tempTwoHouseResult = assessTemporaryTwoHouse({
    houseCount: input.houseCountAfter ?? 1,
    isTemporaryTwoHouse: input.isTemporaryTwoHouse && !isCorporateHouseAcquirer(input.acquiredBy),
    // 「신규 주택을 추가로 취득한 후」(시행령 §28의5①) · 2년 체제 적용례(대통령령 제36736호 부칙 제2조①
    // 납세의무 성립) → 기산일·체제 모두 §20 취득일. balanceDate는 하위 엔진 직접 호출자용 fallback.
    balanceDate: input.acquisitionDate ?? input.balanceDate,
    previousHouseRegion: input.previousHouseRegion,
    newHouseRegion: input.newHouseRegion,
    saleContractDate: input.saleContractDate,
    hasContractDepositProof: input.hasContractDepositProof,
  });

  if (tempTwoHouseResult.isExcluded) {
    exceptions.push(`일시적 2주택 — 중과 배제 (${ACQUISITION.TEMP_2HOUSE_EXCLUSION})`);
    if (tempTwoHouseResult.warning) warnings.push(tempTwoHouseResult.warning);

    const firstHomeReduction = calcFirstHomeReduction(input);
    return {
      isSurcharged: false,
      appliedBranch: "basic",
      temporaryTwoHouseDeadlineDate: tempTwoHouseResult.disposalDeadlineDate,
      temporaryTwoHouseDeadlineYears: tempTwoHouseResult.disposalDeadlineYears,
      preRegulationContractApplied,
      firstHomeReduction,
      exceptions,
      warnings,
      legalBasis: [ACQUISITION.TEMP_2HOUSE_EXCLUSION],
    };
  }

  // ── 8단계: 다주택 중과 (P1-2 — §13의2①) ──
  const isOnerousForMulti = isOnerousForMultiHouseCheck(effectiveCause);

  if (isHousing) {
    const multiResult = assessMultiHouseSurcharge({
      acquiredBy: input.acquiredBy,
      isHousing,
      isRegulatedArea: effectiveIsRegulatedArea,
      houseCount: input.houseCountAfter ?? 1,
      isOnerousAcquisition: isOnerousForMulti,
    });

    if (multiResult.isSurcharged) {
      // 지특법 §36의3① 「감면(이 경우 「지방세법」 제13조의2의 세율을 적용하지 아니한다)」 — 생애최초
      // 감면 요건을 충족하면 다주택 중과 대신 §11①8호 세율로 산출하고 감면한다. 조합원입주권·주택분양권·
      // 주거용 오피스텔(지방세법 §13의3 — 주택 수에 가산, §36의3 주택 소유엔 불포함)이나 ③ 의제 무주택으로 닿는다.
      const firstHomeReduction = calcFirstHomeReduction(input);
      if (firstHomeReduction?.isEligible) {
        exceptions.push(
          `생애최초 감면 대상 — 「지방세법」 제13조의2의 세율(${((multiResult.surchargeRate ?? 0) * 100).toFixed(0)}%)을 적용하지 아니하고 기본세율로 산출합니다 (${ACQUISITION.FIRST_HOME_REDUCTION}①)`,
        );
        return {
          isSurcharged: false,
          appliedBranch: "basic",
          preRegulationContractApplied,
          firstHomeReduction: { ...firstHomeReduction, liftedSurchargeRate: multiResult.surchargeRate },
          exceptions,
          warnings,
          legalBasis: [ACQUISITION.FIRST_HOME_REDUCTION],
        };
      }
      warnings.push(multiResult.reason);
      return {
        isSurcharged: true,
        surchargeRate: multiResult.surchargeRate,
        surchargeReason: multiResult.reason,
        appliedBranch: multiResult.appliedBranch as ExtendedSurchargeDecision["appliedBranch"],
        preRegulationContractApplied,
        firstHomeReduction,
        exceptions,
        warnings,
        legalBasis: multiResult.legalBasis,
      };
    }

    // 다주택 중과 미해당 — exceptions에 사유 추가.
    // 부담부증여(분리 계산)는 유상분 §13의2①을 `acquisition-tax-burdened.ts`가 따로 판정한다 — 전체를
    // 무상취득으로 본 「미적용」 문구는 사실과 다르다(V-3).
    exceptions.push(
      effectiveCause === "burdened_gift"
        ? "부담부증여 — 유상분(채무 승계액)·무상분 중과는 부분별로 따로 판정합니다 (세액 명세 참고)"
        : multiResult.reason,
    );
  } else {
    exceptions.push("비주택 취득 — 다주택 중과 §13의2① 미적용");
  }

  // ── 9단계: 생애최초 감면 (다주택 중과 미해당) ──
  const firstHomeReduction = isHousing ? calcFirstHomeReduction(input) : undefined;

  return {
    isSurcharged: false,
    appliedBranch: "basic",
    preRegulationContractApplied,
    firstHomeReduction: firstHomeReduction ?? undefined,
    exceptions,
    warnings,
    legalBasis: [ACQUISITION.SURCHARGE],
  };
}

// ============================================================
// 중과 배제 확인 유틸 (기존 호환성 유지)
// ============================================================

/**
 * 공시가격 저가 주택 중과 배제 여부 (기존 API 호환 — 단일 인자)
 *
 * @deprecated 신규 코드에서는 isExemptFromSurcharge_LowValue(value, isMetro, isUrbanRegen) 사용 권장.
 *
 * ⚠️ 이 Legacy 함수는 수도권 1억 단일 기준만 적용한다. 비수도권 주택(시행령 §28의2 1호
 * 나목 — 2억 이하 배제)에 호출하면 1.5억~2억 구간을 잘못 false(중과)로 판정한다.
 * 비수도권 케이스는 반드시 V2(isExemptFromSurcharge_LowValue)에 isMetropolitanRegion=false를
 * 전달할 것. (엔진 내부 경로는 이미 V2 사용 — 외부 직접 호출자만 주의)
 */
export function isExemptFromSurcharge_LowValueLegacy(
  standardValue: number,
  isInUrbanRegenerationArea = false
): boolean {
  // 구 API: 수도권 1억 기준만, 정비구역 배제 옵션만 (비수도권 2억 미반영 — 위 경고 참조)
  const THRESHOLD = 100_000_000;
  if (isInUrbanRegenerationArea) return false;
  return standardValue <= THRESHOLD;
}

/**
 * 최종 적용 세율 결정
 */
export function resolveFinalRate(
  basicRate: number,
  surchargeDecision: { isSurcharged: boolean; surchargeRate?: number }
): number {
  if (surchargeDecision.isSurcharged && surchargeDecision.surchargeRate !== undefined) {
    return surchargeDecision.surchargeRate;
  }
  return basicRate;
}

// ============================================================
// 내부 헬퍼
// ============================================================

/** 다주택 중과 대상 유상취득 원인 여부 */
function isOnerousForMultiHouseCheck(cause: string): boolean {
  return ["purchase", "exchange", "auction", "in_kind_investment"].includes(cause);
}

/**
 * 생애최초 주택 감면 계산 (지방세특례제한법 §36의3)
 */
function calcFirstHomeReduction(
  input: Pick<SurchargeCheckInput,
    | "isFirstHome" | "propertyType" | "acquisitionCause" | "acquisitionValue" | "acquisitionTax"
    | "acquisitionDate" | "balanceDate" | "isMetropolitanRegion" | "firstHomeIncomeWithin70M" | "isSmallHouseFirstHome"
    | "isDepopulationAreaFirstHome" | "areaSqm" | "acquisitionOwnershipShare" | "acquiredBy"
  >,
): ExtendedSurchargeDecision["firstHomeReduction"] {
  if (!input.isFirstHome) return undefined;
  if (input.propertyType !== "housing") return undefined;

  // §36의3① 「주택 취득일 현재 본인(대한민국 국민으로 한정한다) 및 배우자 … 가 주택 … 을 소유한 사실이 없는 경우」 — 개인만.
  // 법인·비영리에 성립시키면 아래 §13의2 중과 해제(「제13조의2의 세율을 적용하지 아니한다」)까지 따라온다.
  if (input.acquiredBy !== "individual") {
    return {
      isEligible: false,
      reductionAmount: 0,
      warnings: [
        `생애최초 감면 미적용 — ${ACQUISITION.FIRST_HOME_REDUCTION}①은 본인(대한민국 국민) 및 배우자가 주택을 소유한 사실이 없는 개인이 취득하는 경우에만 감면합니다.`,
      ],
    };
  }

  if (!FIRST_HOME_ONEROUS_CAUSES.includes(input.acquisitionCause)) {
    return {
      isEligible: false,
      reductionAmount: 0,
      warnings: [
        `생애최초 감면 미적용 — ${ACQUISITION.FIRST_HOME_REDUCTION}①은 주택을 유상거래(부담부증여는 제외한다)로 취득하는 경우에만 감면합니다.`,
      ],
    };
  }

  // §20 취득일 — 미전달 시 잔금일 → 오늘(엔진 취득시기 기본값과 같은 규약)
  const acquisitionDate = input.acquisitionDate ?? input.balanceDate ?? new Date().toISOString().slice(0, 10);
  const regime = resolveFirstHomeRegime(acquisitionDate);
  // 가액 요건(12억·소형 3억/6억·종전 3억/4억·1.5억)은 공유지분이어도 주택 전체 가액으로 판정 — 조세심판원 2025지2487
  const wholeValue = reductionWholeHouseValue(input.acquisitionValue, input.acquisitionOwnershipShare);
  const shareNotice = reductionWholeHouseValueNotice({
    reductionName: "생애최초 감면", legalBasis: `${ACQUISITION.FIRST_HOME_REDUCTION}①`,
    shareValue: input.acquisitionValue, share: input.acquisitionOwnershipShare, byAnalogy: false,
  });
  const shareNotices = shareNotice ? [shareNotice] : [];
  const judged = judgeFirstHomeEligibility({
    regime,
    acquisitionDate,
    acquisitionValue: wholeValue,
    isMetropolitanRegion: input.isMetropolitanRegion,
    incomeWithin70M: input.firstHomeIncomeWithin70M,
    isSmallHouseFirstHome: input.isSmallHouseFirstHome,
    isDepopulationAreaFirstHome: input.isDepopulationAreaFirstHome,
    areaSqm: input.areaSqm,
  });
  if (!judged.isEligible) {
    return { isEligible: false, reductionAmount: 0, maxReductionAmount: judged.maxReductionAmount, regime, warnings: [...shareNotices, ...judged.warnings] };
  }

  // §36의3② 「2인 이상이 공동으로 주택을 취득하는 경우에는 해당 주택에 대한 … 총 감면액은 300만원(200만원) 이하」
  //   — 2022.6.21. 이후 취득(법률 제19232호 부칙 제5조) = 한도가 있는 구간. 취득자별 한도 = 총 한도 × 취득 지분.
  //   다른 공동취득자의 감면 여부와 무관하다(조세심판원 2025지2487, 2026.5.28. — 행정안전부 지방세특례제도과-1198, 2023.5.11.).
  let maxReductionAmount = judged.maxReductionAmount;
  const warnings = [...shareNotices, ...judged.warnings];
  const share = input.acquisitionOwnershipShare;
  if (maxReductionAmount !== undefined && share !== undefined && share > 0 && share < 1) {
    const total = maxReductionAmount;
    maxReductionAmount = applyRate(total, share);
    warnings.push(`공동취득 — 그 주택의 총 감면액 한도 ${total.toLocaleString("ko-KR")}원에 취득 지분 ${share}를 곱한 ${maxReductionAmount.toLocaleString("ko-KR")}원이 이 취득자의 한도입니다. 다른 공동취득자가 감면을 받는지와 관계없습니다 (${ACQUISITION.FIRST_HOME_JOINT_CAP} · 조세심판원 2025지2487).`);
  }

  // §36의3① 단서 「취득자가 미성년자인 경우는 제외한다」(2022.1.1.~ · 그 전은 「20세 미만」) — 입력 칸이 없어 성년 취득으로 계산(리뷰 AR-10)
  warnings.push(acquisitionDate.slice(0, 10) >= "2022-01-01"
    ? `생애최초 감면은 취득자가 미성년자인 경우 제외합니다(${ACQUISITION.FIRST_HOME_REDUCTION}① 단서) — 성년 취득으로 계산했습니다.`
    : `생애최초 감면은 취득자가 20세 미만인 경우 제외합니다(종전 ${ACQUISITION.FIRST_HOME_REDUCTION}① 단서) — 20세 이상 취득으로 계산했습니다.`);

  const acquisitionTax = input.acquisitionTax ?? 0;
  const reductionAmount = calcFirstHomeReductionAmount({
    regime,
    acquisitionTax,
    acquisitionValue: wholeValue,
    maxReductionAmount,
  }).amount;

  return {
    isEligible: true,
    reductionAmount,
    maxReductionAmount,
    smallTierBasis: judged.smallTierBasis,
    regime,
    warnings,
  };
}
