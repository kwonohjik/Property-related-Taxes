/**
 * 재산세 별도합산과세대상 판정 및 계산 엔진 (P4-04~07, P4-13)
 *
 * 지방세법 §106①2호  — 별도합산과세대상 (영업용 건축물 부속토지)
 * 지방세법 시행령 §101 — 기준면적 산정 (바닥면적 × 용도지역 배율) · §101① 단서 허가·사용승인 요건(PSA-E3)
 *   ⚠️ 공장입지기준면적(별표6)은 §102①1호 **분리과세** 소관 — 여기서 쓰지 않는다(2026-08-05 정정)
 * 지방세법 시행령 §103의2 1호 — 철거·멸실 후 일정 기간 별도합산 유지 특례 (과세기준일 시행본별: 2016.6.1.~ 6개월 · 2026.6.1.~ 1년)
 * 지방세법 §111①1호 나목 — 별도합산 누진세율 0.2%~0.4%
 * 지방세법 §113         — 합산 단위: 납세의무자 × 해당 지방자치단체 관할구역(«인별 전국»은 종부세 개념 — PSA-E4 Q-17 정정)
 * 지방세법 §122         — 세부담 상한 150%
 *
 * 판정 4단계 우선순위:
 *   1. 분리과세 제외 여부 (이미 상위에서 처리, 여기서는 수신 데이터가 분리과세 비해당이어야 함)
 *   2. 비철거: 허가·사용승인 단서(영 §101① 단서 · 과세기준일 2011.6.1.~, 공장용·영업용 공통) — `buildingPermit`이 yes가 아니면 전량 종합합산.
 *      결과를 확정하는 접힘이라 건축물 존재·용도지역·바닥면적보다 **먼저** 읽는다(PSA-S2 — 뒤 칸이 없어도 같은 접힘·고지)
 *   3. 건축물 존재 여부 (없으면 → 종합합산)
 *   4. 철거·멸실 후 유예기간 이내 특례 확인 (기간은 과세기준일 시행본 — `demolishedStatusPeriodMonths`)
 *   5. 기준면적 내/초과 면적 분리
 *
 * 핵심 원칙:
 *   - 합산: 동일 납세자 별도합산 토지 공시지가 합산(이 다필지 함수는 전국 합산 후 지자체 안분 — 법문의 관할구역 단위 부합성 미판정, V-16)
 *   - 초과분 → 종합합산 이관 (별도합산 세율 미적용)
 *   - 누진세율 1회 적용 후 지자체별 안분 (세율 재적용 금지)
 *   - DB 세율 맵 fallback: 상수(PROPERTY_SEPARATE_CONST) 사용 (P4-13)
 */

import { applyRate } from "./tax-utils";
import { applyFairMarketRatio } from "./tax-utils";
import { PROPERTY_SEPARATE, PROPERTY_SEPARATE_CONST } from "./legal-codes";
import { getZoneAreaMultiplier } from "./local-tax-zone-multiplier";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { getCurrentPropertyRateSet } from "./data/property-rate-history";
import type { PropertyRateSet } from "./data/property-rate-history";
import { judgePropertyDemolishedLand } from "./property-separate-requirements";
import { propertyBuildingPermitHolds } from "./property-separate-requirements";
import { PROPERTY_BUILDING_PERMIT_NO_NOTICE } from "./property-separate-requirements";
import { PROPERTY_BUILDING_PERMIT_UNKNOWN_NOTICE } from "./property-separate-requirements";
import { resolvePropertyTaxBaseDate } from "./property-separate-requirements";
import type { PropertyDemolishedKind } from "./property-separate-requirements";
import type { PropertyDemolishedVerdict } from "./property-separate-requirements";
import type { PropertyRequirementFact } from "./property-separate-requirements";
import { format } from "./utc-date";
import { parseISO } from "./utc-date";

// ============================================================
// 타입 정의
// ============================================================

/**
 * 용도지역 코드 — 「지방세법 시행령」 제101조 제2항 [표] 구분.
 *
 * 배율 정본은 `local-tax-zone-multiplier.ts`. 주거지역은 전용(5배)·일반(4배)·준주거(3배)가
 * 모두 달라 통합 `residential` 키로는 배율을 결정할 수 없으므로 **세분 값만 허용**한다.
 */
export type ZoningDistrict =
  | "exclusive_residential" // 전용주거지역 5배
  | "semi_residential"      // 준주거지역 3배
  | "commercial"            // 상업지역 3배
  | "general_residential"   // 일반주거지역 4배
  | "industrial"            // 공업지역 4배
  | "green"                 // 녹지지역 7배
  | "unplanned"             // 미계획지역 4배
  | "management"            // 관리지역 (도시지역 외) 7배
  | "agricultural"          // 농림지역 (도시지역 외) 7배
  | "nature_preserve";      // 자연환경보전지역 (도시지역 외) 7배

/** 단일 필지 입력 */
export interface SeparateAggregateLandItem {
  /** 필지 식별자 */
  id: string;
  /** 관할 지자체 코드 */
  jurisdictionCode: string;
  /** 토지 면적 (㎡) */
  landArea: number;
  /** 개별공시지가 (원/㎡) */
  officialLandPrice: number;
  /** 용도지역 — 배율을 읽을 때만 필수(비철거 · 철거 건축물 ∧ 2024.6.1.~ — PSA-E2 Q-8). 읽는데 없으면 입구(⑧·⑫)가 막고 엔진은 던진다 */
  zoningDistrict?: ZoningDistrict;
  /** 건축물 바닥면적 (㎡) — 기준면적 계산 기초 */
  buildingFloorArea?: number;
  /** 공장용지 여부 */
  isFactory?: boolean;
  /** 공장입지기준면적 (㎡) — 공장용지의 별도합산 한도 */
  factoryStandardArea?: number;
  /** 건축물 철거 여부 */
  demolished?: boolean;
  /** 철거일 (YYYY-MM-DD) */
  demolishedDate?: string;
  /**
   * 철거 요건 입력(PSA-E2 · 영 §103의2) — 철거된 것의 종류와 사실 칸 5종. `demolished`일 때 `demolishedKind`는 필수(없으면 종합합산 + 확인 필요).
   * 사실 칸은 사슬 걷기(`propertyDemolishedChain`)가 읽는 칸만 읽는다(앞 답이 접힘을 확정한 뒤 칸 등 읽히지 않은 칸의 stale 값은 판정을 바꾸지 못한다).
   */
  demolishedKind?: PropertyDemolishedKind;
  demolishedPermit?: PropertyRequirementFact;
  demolishedOtherUse?: PropertyRequirementFact;
  demolishedVacantHouse?: PropertyRequirementFact;
  demolishedPublicUse?: PropertyRequirementFact;
  demolishedPublicUsePaid?: PropertyRequirementFact;
  /**
   * 본 경로(비철거) 건축물의 허가·사용승인 요건(PSA-E3 · 영 §101① 단서 — 공장용·영업용 건축물 공통). 과세기준일 2011.6.1.~에서 `yes`가 아니면
   * 별도합산 불성립 → 종합합산 이관(미선택·모름 포함 — 엔진 직접 호출은 던지지 않고 접는다. 입구 차단은 ⑧·⑫). 철거 필지는 `demolishedPermit`이 맡아 읽지 않는다.
   */
  buildingPermit?: PropertyRequirementFact;
  /** 과세기준일 (YYYY-MM-DD, 기본: 당해년도 6월 1일) */
  taxBaseDate?: string;
}

/** 별도합산 계산 입력 */
export interface SeparateAggregateInput {
  /** 납세자 식별자 */
  taxpayerId: string;
  /** 과세연도 */
  targetYear: number;
  /** 전국 보유 별도합산 대상 토지 목록 */
  landList: SeparateAggregateLandItem[];
  /** 전년도 세부담 상당세액 (세부담상한용, 없으면 상한 미적용) */
  previousYearTax?: number;
}

/** 단일 필지 별도합산 판정 결과 */
export interface LandSeparateCheckResult {
  landId: string;
  /** 별도합산 인정 여부 */
  isSeparateAggregate: boolean;
  /** 별도합산 인정 면적 (㎡) */
  recognizedArea: number;
  /** 종합합산 이관 초과 면적 (㎡) */
  excessArea: number;
  /** 적용 기준면적 (㎡) */
  baseArea: number;
  /** 적용 배율 (공장: 0 = 공장입지기준면적 직접 적용) */
  multiplier: number;
  /** 철거 특례 적용 여부 */
  demolishedGraceApplied: boolean;
  /** 판정 근거 법령 상수 */
  legalBasis: string;
  /** 경고 메시지 */
  warnings: string[];
  /** 본 경로 허가·사용승인 요건에 걸려 종합합산으로 접었는가(PSA-E3 · 영 §101① 단서) — 비철거 필지에서만 true */
  buildingPermitFolded?: boolean;
  /** 철거 특례 판정 echo(PSA-E2) — 철거 필지에서만. 접힘 사유·적용 기간·읽은 칸 집합(UI 결과 표시용 — 판정 불변) */
  demolishedVerdict?: LandDemolishedVerdictEcho;
}

/** `judgePropertyDemolishedLand` 결과 중 화면·이관 사유 매핑이 읽는 부분 */
export type LandDemolishedVerdictEcho = Pick<
  PropertyDemolishedVerdict,
  "kind" | "foldReason" | "inputAt" | "periodMonths" | "periodAllKinds" | "areaClauseApplied" | "vacantHouseExtensionUnconfirmed" | "required"
>;

/** 지자체별 안분 결과 */
export interface JurisdictionSeparateAllocation {
  jurisdictionCode: string;
  /** 해당 지자체 별도합산 인정분 공시지가 합계 */
  allocatedOfficialValue: number;
  /** 안분 비율 (0~1) */
  allocationRatio: number;
  /** 안분 세액 (원) */
  allocatedTax: number;
}

/** 면적·가액 분리 결과 */
export interface SplitResult {
  landId: string;
  /** 별도합산 인정분 공시지가 (원) */
  separateOfficialValue: number;
  /** 종합합산 이관분 공시지가 (원) */
  excessOfficialValue: number;
}

/** 별도합산과세 계산 최종 결과 */
export interface SeparateAggregateResult {
  // ── 필지별 판정 ──
  landChecks: LandSeparateCheckResult[];

  // ── 별도합산 집계 ──
  /** 별도합산 인정분 공시지가 합계 */
  totalSeparateOfficialValue: number;
  /** 종합합산 이관분 공시지가 합계 (초과분) */
  totalExcessOfficialValue: number;
  /** 공정시장가액비율 (0.70) */
  fairMarketValueRatio: number;
  /** 전국 합산 별도합산 과세표준 (원) */
  taxBase: number;

  // ── 세액 계산 ──
  /** 산출세액 (누진세율 적용) */
  grossTax: number;
  /** 세부담상한 적용 후 세액 */
  taxAfterCap: number;
  /** 적용 상한율 (1.50, 미적용 시 undefined) */
  appliedCapRate?: number;

  // ── 지자체별 안분 ──
  jurisdictionAllocation: JurisdictionSeparateAllocation[];

  // ── 메타 ──
  legalBasis: string[];
  warnings: string[];
}

// ============================================================
// P4-04: isSeparateAggregateLand — 4단계 판정
// ============================================================

/**
 * 단일 필지 별도합산 판정 (지방세법 §106①2호, 시행령 §101)
 *
 * 판정 4단계 (비철거 본 경로는 그 앞에 «0. 허가·사용승인 — 영 §101① 단서, 아니면 즉시 종합합산 이관»을 읽는다):
 * 1. 건축물 없음 → 종합합산 (별도합산 불가)
 * 2. 철거 후 과세기준일까지 경과월 계산 → 유예기간(과세기준일 시행본 6개월·1년) 이내: 별도합산 유지 (§103의2 1호 특례)
 * 3. 철거 후 유예기간 초과 → 나대지 처리 → 종합합산
 * 4. 기준면적 계산 → 이내: 별도합산 / 초과: split
 */
export function isSeparateAggregateLand(
  land: SeparateAggregateLandItem,
): LandSeparateCheckResult {
  const warnings: string[] = [];
  const taxBaseDate = land.taxBaseDate ?? deriveDefaultTaxBaseDate();

  // ── 0단계: 허가·사용승인(비철거 본 경로 — 영 §101① 단서 · PSA-S2) ──
  // 허가 등을 받지 않은 건축물 · 사용승인 없이 사용 중인 건축물의 부속토지는 공장용·영업용 모두 별도합산 제외다. `yes`가 아니면(미선택 포함) 접는다.
  // 이 접힘은 결과를 확정하므로 «건축물 존재·용도지역·바닥면적»보다 **앞**에서 읽는다 — 뒤 칸을 읽지 않으니 그 칸이 비어 있어도(요구되지 않아 보내지 않은 칸) 접힘 판정·고지·합산 칸 요구가 같다.
  // 철거 경로는 영 §103의2 본문 후단이 같은 요건을 `demolishedPermit`으로 맡는다(아래 철거 분기).
  if (land.demolished !== true && !propertyBuildingPermitHolds({ taxBaseDate: parseISO(taxBaseDate), permit: land.buildingPermit })) {
    return {
      landId: land.id,
      isSeparateAggregate: false,
      recognizedArea: 0,
      excessArea: land.landArea,
      baseArea: 0,
      multiplier: 0,
      demolishedGraceApplied: false,
      legalBasis: PROPERTY_SEPARATE.BUILDING_PERMIT_101,
      warnings: [land.buildingPermit === "no" ? PROPERTY_BUILDING_PERMIT_NO_NOTICE : PROPERTY_BUILDING_PERMIT_UNKNOWN_NOTICE],
      buildingPermitFolded: true,
    };
  }

  // ── 1단계: 건축물 존재 여부 ──
  // 공장입지기준면적(§102①1호 분리과세 한도)은 「건축물이 있다」는 근거가 될 수 없다 —
  // 별도합산은 §101①1호가 「공장용 **건축물**의 부속토지」를 요구하므로 바닥면적으로만 판정한다(2026-08-05 정정).
  const hasBuilding =
    (land.buildingFloorArea !== undefined && land.buildingFloorArea > 0) ||
    land.demolished === true; // 철거 중인 경우도 건축물 존재로 처리 (특례 판단 대상)

  if (!hasBuilding) {
    return {
      landId: land.id,
      isSeparateAggregate: false,
      recognizedArea: 0,
      excessArea: land.landArea,
      baseArea: 0,
      multiplier: 0,
      demolishedGraceApplied: false,
      legalBasis: PROPERTY_SEPARATE.SUBJECT,
      warnings: ["건축물이 없는 토지는 종합합산과세대상입니다."],
    };
  }

  // ── 2~3단계: 철거 특례 판정 — 과세기준일 한 점(영 §103의2 · PSA-E2) ──
  // 기간(과세기준일 시행본 6개월·1년·빈집 3년)·허가·사용승인·건축 외 용도·2호 단서·면적 범위는 판정 leaf가 단일 소스다 —
  // 요구 술어가 연 칸만 읽고, 접힘이면 부속토지 전체를 종합합산으로 이관한다.
  if (land.demolished === true) {
    const verdict = judgePropertyDemolishedLand({
      // 과세기준일은 호출자가 정한 그대로 읽는다 — 6.1.로 맞추는 일은 오케스트레이터(`calculateLandSplitPropertyTax`·Zod·⑧이 `resolvePropertyTaxBaseDate`)가 한다
      taxBaseDate: parseISO(taxBaseDate),
      removedOn: land.demolishedDate ? parseISO(land.demolishedDate) : undefined,
      kind: land.demolishedKind,
      facts: {
        permit: land.demolishedPermit,
        otherUse: land.demolishedOtherUse,
        vacantHouse: land.demolishedVacantHouse,
        publicUse: land.demolishedPublicUse,
        publicUsePaid: land.demolishedPublicUsePaid,
      },
      landArea: land.landArea,
      buildingFloorArea: land.buildingFloorArea,
      zoningDistrict: land.zoningDistrict,
    });
    const echo: LandDemolishedVerdictEcho = {
      kind: verdict.kind,
      foldReason: verdict.foldReason,
      ...(verdict.inputAt ? { inputAt: verdict.inputAt } : {}),
      periodMonths: verdict.periodMonths,
      ...(verdict.periodAllKinds ? { periodAllKinds: verdict.periodAllKinds } : {}),
      areaClauseApplied: verdict.areaClauseApplied,
      vacantHouseExtensionUnconfirmed: verdict.vacantHouseExtensionUnconfirmed,
      required: verdict.required,
    };

    if (verdict.kind === "fold") {
      return {
        landId: land.id,
        isSeparateAggregate: false,
        recognizedArea: 0,
        excessArea: land.landArea,
        baseArea: 0,
        multiplier: 0,
        demolishedGraceApplied: false,
        // 한시 규정이 없거나(2016.6.1. 전) 판정할 수 없으면 «건축물 없는 토지»와 같은 근거(§106①2호), 그 밖의 접힘은 접힌 요건의 조문
        legalBasis:
          verdict.foldReason === "not_yet" || verdict.foldReason === "input"
            ? PROPERTY_SEPARATE.SUBJECT
            : verdict.legalBasis[0] ?? PROPERTY_SEPARATE.DEMOLISHED_GRACE,
        warnings: verdict.notices,
        demolishedVerdict: echo,
      };
    }

    // 별도합산 유지 — 면적 범위 문언(건축물 ∧ 2024.6.1.~)이면 철거 전 바닥면적 × 배율 범위만, 그 밖(주택·문언 전 시행본)은 부속토지 전체
    const elapsedMonths = calcElapsedMonths(land.demolishedDate ?? "", taxBaseDate);
    const graceWarning = `철거ㆍ멸실 후 ${elapsedMonths}개월 경과 — 유예기간(${verdict.periodMonths}개월) 이내이므로 별도합산 특례가 적용됩니다.`;
    const area = verdict.areaClauseApplied ? calculateBaseArea(land) : undefined;
    if (verdict.excessArea > 0) {
      warnings.push(
        `토지 ${land.landArea}㎡ 중 ${verdict.recognizedArea}㎡는 별도합산, ` +
        `${verdict.excessArea}㎡는 기준면적 초과로 종합합산에 이관됩니다.`,
      );
    }
    return {
      landId: land.id,
      isSeparateAggregate: verdict.recognizedArea > 0,
      recognizedArea: verdict.recognizedArea,
      excessArea: verdict.excessArea,
      // 면적 범위 문언이 없는 시행본(주택·2024.6.1. 전)은 적용한 기준면적이 없다 — 0
      baseArea: area?.baseArea ?? 0,
      multiplier: area?.multiplier ?? 0,
      demolishedGraceApplied: true,
      legalBasis: area?.legalBasis ?? PROPERTY_SEPARATE.DEMOLISHED_GRACE,
      warnings: [graceWarning, ...verdict.notices, ...warnings],
      demolishedVerdict: echo,
    };
  }

  // ── 4단계: 기준면적 계산 및 면적 분리 ──
  const { baseArea, multiplier, legalBasis: areaLegal } =
    calculateBaseArea(land);

  if (baseArea <= 0) {
    return {
      landId: land.id,
      isSeparateAggregate: false,
      recognizedArea: 0,
      excessArea: land.landArea,
      baseArea: 0,
      multiplier,
      demolishedGraceApplied: false, // 철거 필지는 위 철거 특례 분기에서 이미 반환했다
      legalBasis: areaLegal,
      warnings: [...warnings, "기준면적을 산정할 수 없어 종합합산으로 처리합니다."],
    };
  }

  const recognizedArea = Math.min(land.landArea, baseArea);
  const excessArea = Math.max(0, land.landArea - baseArea);

  if (excessArea > 0) {
    warnings.push(
      `토지 ${land.landArea}㎡ 중 ${recognizedArea}㎡는 별도합산, ` +
      `${excessArea}㎡는 기준면적 초과로 종합합산에 이관됩니다.`,
    );
  }

  return {
    landId: land.id,
    isSeparateAggregate: recognizedArea > 0,
    recognizedArea,
    excessArea,
    baseArea,
    multiplier,
    demolishedGraceApplied: false, // 철거 필지는 위 철거 특례 분기에서 이미 반환했다
    legalBasis: areaLegal,
    warnings,
  };
}

// ============================================================
// P4-05: calculateBaseArea — 용도지역 7종 배율 기준면적 계산
// ============================================================

/** 기준면적 계산 결과 */
interface BaseAreaResult {
  baseArea: number;
  multiplier: number;
  legalBasis: string;
}

/**
 * 기준면적 계산 (지방세법 시행령 §101①·②)
 *
 * 공장용지(§101①1호)·공장용 외(§101①2호) **모두** `buildingFloorArea × 용도지역 배율`이다.
 *
 * ## 🔴 공장입지기준면적은 여기 쓰이지 않는다 (2026-08-05 정정)
 *
 * 「지방세법 시행령」의 두 조문은 **소재 지역으로 배타 분기**하고 한도 산식이 다르다:
 *
 * | 조문 | 과세구분 | 한도 |
 * |---|---|---|
 * | §101①1호 | **별도합산**(이 함수) | 공장용 건축물 **바닥면적 × §101② 적용배율** |
 * | §102①1호 | **분리과세** | **공장입지기준면적**(시행규칙 §50 [별표6]) |
 *
 * §101①1호 본문에는 공장입지기준면적 개념이 **아예 없다**(법제처 MST 287223 실측).
 * 종전에는 `factoryStandardArea`가 입력되면 그것을 별도합산 기준면적으로 삼았는데,
 * 이는 **분리과세 한도를 별도합산 판정에 끌어다 쓴 것**이라 조문상 근거가 없었다.
 * ⇒ 해당 분기를 제거했다. `factoryStandardArea`는 이 엔진에서 소비하지 않는다.
 *
 * 배율은 `local-tax-zone-multiplier.ts`(§101② 표)가 단일 정본 — 여기서 재선언 금지.
 *
 * @throws 표에 없는 용도지역(세분 전 `residential` 등)은 배율 결정 불가 → 차단.
 *   추정 배율로 대체하면 기준면적이 과대·과소 산정되어 종합합산 이관 면적이 조용히 틀어진다.
 */
export function calculateBaseArea(land: SeparateAggregateLandItem): BaseAreaResult {
  const floorArea = land.buildingFloorArea ?? 0;
  // 공장용지·공장용 외 모두 같은 산식이다 — 조문 라벨만 호(號)에 맞춰 구분한다.
  const legalBasis = land.isFactory
    ? PROPERTY_SEPARATE.BASE_AREA_FACTORY   // §101①1호
    : PROPERTY_SEPARATE.BASE_AREA_GENERAL;  // §101①2호

  // 건축물이 없으면 부속토지 개념이 성립하지 않는다 → 기준면적 0 (전량 종합합산)
  if (floorArea <= 0) {
    return { baseArea: 0, multiplier: 0, legalBasis };
  }

  const multiplier = resolveZoneMultiplier(land.zoningDistrict);
  return { baseArea: floorArea * multiplier, multiplier, legalBasis };
}

/** §101② 표에서 적용배율을 조회한다. 미등재 용도지역은 추정하지 않고 차단한다. */
function resolveZoneMultiplier(zoningDistrict: string | undefined): number {
  const resolved = getZoneAreaMultiplier(zoningDistrict ?? "");
  if (!resolved) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `별도합산 기준면적 산정: 용도지역 "${zoningDistrict}"은 「지방세법 시행령」 제101조 제2항 ` +
        `적용배율표에 대응 항목이 없습니다. 세분된 용도지역(전용주거·일반주거·준주거 등)을 선택하세요.`,
    );
  }
  return resolved.multiplier;
}

// ============================================================
// P4-06: splitByBaseArea — 면적·가액 안분
// ============================================================

/**
 * 면적·가액 안분 (기준면적 이내 / 초과분)
 *
 * 공시지가 = 개별공시지가(원/㎡) × 면적(㎡)
 * 정수 연산 원칙: BigInt overflow guard 적용
 */
export function splitByBaseArea(
  land: SeparateAggregateLandItem,
  check: LandSeparateCheckResult,
): SplitResult {
  if (!check.isSeparateAggregate) {
    const totalValue = safeMultiplyArea(land.officialLandPrice, land.landArea);
    return {
      landId: land.id,
      separateOfficialValue: 0,
      excessOfficialValue: totalValue,
    };
  }

  const separateOfficialValue = safeMultiplyArea(
    land.officialLandPrice,
    check.recognizedArea,
  );
  const excessOfficialValue = safeMultiplyArea(
    land.officialLandPrice,
    check.excessArea,
  );

  return {
    landId: land.id,
    separateOfficialValue,
    excessOfficialValue,
  };
}

/** 면적(소수 허용, ㎡) × 단가(정수, 원/㎡) → 정수 변환 (overflow guard) */
function safeMultiplyArea(pricePerSqm: number, area: number): number {
  // 면적 소수점 2자리까지 허용 → ×100으로 정수화
  const areaInt = Math.round(area * 100);
  const result = BigInt(Math.round(pricePerSqm)) * BigInt(areaInt);
  return Number(result / BigInt(100));
}

// ============================================================
// P4-07: calculateSeparateAggregateTax — 누진세율 3구간
// ============================================================

/**
 * 별도합산 토지 세액 계산 (지방세법 §111①1호 나목)
 *
 * 세율표:
 * ┌─────────────┬────────┬───────────────┐
 * │ 과세표준    │ 세율   │ 누진공제       │
 * ├─────────────┼────────┼───────────────┤
 * │ ≤ 2억원     │ 0.2%  │ -             │
 * │ ≤ 10억원    │ 0.3%  │ 200,000원     │
 * │ > 10억원    │ 0.4%  │ 1,200,000원   │
 * └─────────────┴────────┴───────────────┘
 *
 * 계산 순서:
 * 1. 별도합산 공시지가 합산(다필지 전국 합산 — V-16)
 * 2. × 공정시장가액비율(70%) → 천원 절사 → 과세표준
 * 3. 누진세율 적용 → 산출세액
 * 4. 세부담상한(150%) 적용
 * 5. 지자체별 안분 (세율 재적용 금지)
 *
 * DB 세율 맵 fallback (P4-13): rates 파라미터 미전달 시 상수 사용
 */
export function calculateSeparateAggregateTax(
  input: SeparateAggregateInput,
  _rates?: Record<string, unknown>, // DB 세율 맵 (현재 상수 fallback)
  rateSet: PropertyRateSet = getCurrentPropertyRateSet(),
): SeparateAggregateResult {
  const warnings: string[] = [];
  const legalBasis: string[] = [
    PROPERTY_SEPARATE.SUBJECT,
    PROPERTY_SEPARATE.RATE,
    PROPERTY_SEPARATE.PERSONAL_AGGREGATION,
  ];

  // ── Step 1: 필지별 판정 및 면적·가액 분리 ──
  const landChecks: LandSeparateCheckResult[] = [];
  const splitResults: SplitResult[] = [];

  // H-04: targetYear로 과세기준일 사전 설정 (deriveDefaultTaxBaseDate의 연도 오류 방지)
  const defaultTaxBaseDate = `${input.targetYear}-06-01`;
  const normalizedLandList = input.landList.map(land => ({
    ...land,
    taxBaseDate: land.taxBaseDate ?? defaultTaxBaseDate,
  }));

  for (const land of normalizedLandList) {
    const check = isSeparateAggregateLand(land);
    landChecks.push(check);
    splitResults.push(splitByBaseArea(land, check));

    if (check.warnings.length > 0) {
      warnings.push(...check.warnings);
    }
  }

  // ── Step 2: 합산(다필지 전국 합산 — 관할구역 단위 부합성 미판정, V-16) ──
  let totalSeparateOfficialValue = 0;
  let totalExcessOfficialValue = 0;

  for (const split of splitResults) {
    totalSeparateOfficialValue += split.separateOfficialValue;
    totalExcessOfficialValue += split.excessOfficialValue;
  }

  if (totalExcessOfficialValue > 0) {
    legalBasis.push(PROPERTY_SEPARATE.SUBJECT + " (초과분 → 종합합산 이관)");
  }

  // ── Step 3: 과세표준 계산 (공정시장가액비율 70%, 지방세법상 절사 규정 없음) ──
  const fairMarketValueRatio = PROPERTY_SEPARATE_CONST.FAIR_MARKET_RATIO;
  const taxBase = applyFairMarketRatio(totalSeparateOfficialValue, fairMarketValueRatio);
  legalBasis.push(PROPERTY_SEPARATE.FAIR_MARKET_RATIO);

  // ── Step 4: 누진세율 적용 ──
  const grossTax = calcProgressiveSeparateTax(taxBase, rateSet);

  // ── Step 5: 세부담상한 적용 ──
  const { taxAfterCap, appliedCapRate } = applySeparateBurdenCap(
    grossTax,
    input.previousYearTax,
  );

  if (appliedCapRate !== undefined) {
    legalBasis.push(PROPERTY_SEPARATE.BURDEN_CAP);
    warnings.push(
      `세부담상한(150%) 적용: 산출세액 ${grossTax.toLocaleString("ko-KR")} → 상한 세액 ${taxAfterCap.toLocaleString("ko-KR")}`,
    );
  }

  if (input.previousYearTax === undefined) {
    warnings.push("전년도 세부담 상당세액이 입력되지 않아 세부담상한(150%)을 적용하지 않습니다.");
  }

  // ── Step 6: 지자체별 안분 ──
  const jurisdictionAllocation = allocateSeparateByJurisdiction(
    input.landList,
    landChecks,
    splitResults,
    taxAfterCap,
    totalSeparateOfficialValue,
  );

  return {
    landChecks,
    totalSeparateOfficialValue,
    totalExcessOfficialValue,
    fairMarketValueRatio,
    taxBase,
    grossTax,
    taxAfterCap,
    appliedCapRate,
    jurisdictionAllocation,
    legalBasis,
    warnings,
  };
}

// ============================================================
// 내부 함수
// ============================================================

/**
 * 별도합산 누진세율 계산 (지방세법 §111①1호 나목)
 */
function calcProgressiveSeparateTax(
  taxBase: number,
  rateSet: PropertyRateSet = getCurrentPropertyRateSet(),
): number {
  if (taxBase <= 0) return 0;

  const {
    bracket1: B1,
    bracket2: B2,
    rate1: R1,
    rate2: R2,
    rate3: R3,
    deduction2: D2,
    deduction3: D3,
  } = rateSet.landSeparateAggregate;

  // P0-2: 세액 계산 시 applyRate() 사용 (Math.floor 직접 사용 금지)
  if (taxBase <= B1) {
    return applyRate(taxBase, R1);
  } else if (taxBase <= B2) {
    return applyRate(taxBase, R2) - D2;
  } else {
    return applyRate(taxBase, R3) - D3;
  }
}

/**
 * 세부담상한 적용 (지방세법 §122, 토지 150%)
 */
function applySeparateBurdenCap(
  grossTax: number,
  previousYearTax?: number,
): { taxAfterCap: number; appliedCapRate?: number } {
  if (previousYearTax === undefined || previousYearTax <= 0) {
    return { taxAfterCap: grossTax };
  }

  const capRate = PROPERTY_SEPARATE_CONST.TAX_CAP_RATE; // 1.50
  const capAmount = applyRate(previousYearTax, capRate);

  if (grossTax > capAmount) {
    return { taxAfterCap: capAmount, appliedCapRate: capRate };
  }

  return { taxAfterCap: grossTax };
}

/**
 * 지자체별 세액 안분 (지방세법 §113)
 *
 * 전국 합산 세액을 각 지자체 별도합산 인정분 공시지가 비율로 안분.
 * 세율 재적용 금지 — 비율 안분만 수행.
 */
function allocateSeparateByJurisdiction(
  landList: SeparateAggregateLandItem[],
  checks: LandSeparateCheckResult[],
  splits: SplitResult[],
  totalTax: number,
  totalSeparateValue: number,
): JurisdictionSeparateAllocation[] {
  // 지자체별 별도합산 인정분 공시지가 합산
  const jurisdictionMap = new Map<string, number>();
  const checkMap = new Map(checks.map((c) => [c.landId, c]));
  const splitMap = new Map(splits.map((s) => [s.landId, s]));

  for (const land of landList) {
    const check = checkMap.get(land.id);
    const split = splitMap.get(land.id);
    if (!check?.isSeparateAggregate || !split) continue;

    const current = jurisdictionMap.get(land.jurisdictionCode) ?? 0;
    jurisdictionMap.set(
      land.jurisdictionCode,
      current + split.separateOfficialValue,
    );
  }

  if (totalSeparateValue <= 0) return [];

  const entries = [...jurisdictionMap.entries()];
  let distributed = 0;
  const result: JurisdictionSeparateAllocation[] = [];

  for (let i = 0; i < entries.length; i++) {
    const [jurisdictionCode, allocatedOfficialValue] = entries[i];
    const allocationRatio = allocatedOfficialValue / totalSeparateValue;
    const isLast = i === entries.length - 1;
    // M-07: 절사 잔여분은 마지막 지자체에 귀속 (공유재산 안분과 동일 원칙)
    const allocatedTax = isLast
      ? totalTax - distributed
      : applyRate(totalTax, allocationRatio);
    if (!isLast) distributed += allocatedTax;
    result.push({ jurisdictionCode, allocatedOfficialValue, allocationRatio, allocatedTax });
  }

  return result;
}

/**
 * 과세기준일 기본값 도출 — 당해 연도 6월 1일(UTC 연도 — 서버·브라우저 시간대에 흔들리지 않게 `resolvePropertyTaxBaseDate` 단일 소스, PSA-E2)
 */
function deriveDefaultTaxBaseDate(): string {
  return format(resolvePropertyTaxBaseDate(), "yyyy-MM-dd");
}

/**
 * 두 날짜 사이 경과 개월 수 계산 (일 수 기반, 30일 = 1개월)
 * @returns 경과 개월 수 (음수이면 파싱 오류)
 */
export function calcElapsedMonths(fromDateStr: string, toDateStr: string): number {
  const from = parseISO(fromDateStr);
  const to = parseISO(toDateStr);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) return -1;
  if (from > to) return 0; // 철거일이 과세기준일 이후 → 0개월

  // 연·월 기반 계산 (일 수 차이는 고려하지 않고 월 단위로 판정)
  const yearDiff = to.getUTCFullYear() - from.getUTCFullYear();
  const monthDiff = to.getUTCMonth() - from.getUTCMonth();
  const totalMonths = yearDiff * 12 + monthDiff;

  // 동일 월 내 일 수 차이 (절상)
  const dayAdjust = to.getUTCDate() >= from.getUTCDate() ? 0 : -1;
  return totalMonths + dayAdjust;
}
