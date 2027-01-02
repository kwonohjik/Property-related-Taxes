/**
 * 재산세 입력 Zod 스키마 (P1-12)
 *
 * POST /api/calc/property 요청 본문 검증
 */

import { propertyLowValueFactIssue } from "@/lib/tax-engine/property-separate-low-value";
import { z } from "zod";
import {
  HOUSE_SPLIT_MISSING_MESSAGE,
  PRIOR_URBAN_TAX_MISSING_MESSAGE,
  missingHouseSplitInputs,
  needsPriorUrbanTax,
} from "@/lib/calc/property-required-inputs";
import { needsPriorNonHousingUrbanTaxFor } from "@/lib/calc/property-required-inputs";
import { PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE } from "@/lib/calc/property-required-inputs";
import { needsUrbanLandCategoryAnswer } from "@/lib/calc/property-required-inputs";
import { URBAN_LAND_CATEGORY_MISSING_MESSAGE } from "@/lib/calc/property-required-inputs";
import { isNonHousingUrbanCapTarget } from "@/lib/tax-engine/property-tax-urban-cap";
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { jeonseFraudPropertyArticle } from "@/lib/tax-engine/legal-codes";
import {
  PROPERTY_LAND_SPLIT_INPUT_MESSAGE,
  missingLandSplitInputs,
  propertyLandSplitRequiredFor,
} from "@/lib/tax-engine/property-land-split-tax";
import {
  propertyBuildingFactIssue,
  propertyDemolishedFactIssue,
  resolvePropertyTaxBaseDate,
} from "@/lib/tax-engine/property-separate-requirements";
import { parseISO } from "@/lib/tax-engine/utc-date";

/**
 * 용도지역 코드 — 「지방세법 시행령」 제101조 제2항 [표] 구분.
 * 배율 정본 `lib/tax-engine/local-tax-zone-multiplier.ts`의 키와 일치해야 한다.
 */
const zoningDistrictSchema = z.enum([
  "exclusive_residential",
  "semi_residential",
  "commercial",
  "general_residential",
  "industrial",
  "green",
  "unplanned",
  "management",
  "agricultural",
  "nature_preserve",
]);

/**
 * 철거 요건 사실 칸 3지선다(영 §103의2) — `""` = 미선택. 요구된 칸이 비어 있으면 superRefine이 400으로 막고(⑧과 같은 `propertyDemolishedFactIssue`),
 * 요구되지 않은 칸에 들어온 값은 400이 아니라 무시한다(엔진이 안 읽음). 3지선다 밖의 값은 400.
 */
const demolishedFactSchema = z.enum(["", "yes", "no", "unknown"]);

export const propertyTaxInputSchema = z
  .object({
    /** 물건 유형 (지방세법 §104) */
    objectType: z.enum(["housing", "land", "building", "vessel", "aircraft"]),

    /** 공시가격 (원, 양의 정수) */
    publishedPrice: z
      .number()
      .int({ message: "공시가격은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "공시가격은 0원 이상이어야 합니다." }),

    /** 직전연도 공시가격 (원, 주택 과세표준상한제 §110③ 계산용 — 주택 전용) */
    priorYearPublishedPrice: z
      .number()
      .int({ message: "직전연도 공시가격은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "직전연도 공시가격은 0원 이상이어야 합니다." })
      .optional(),

    /** 주택 건축물 부분 시가표준액 (원, 주택 건물분 소방분 §146④ 단서 — 주택 전용) */
    housingBuildingValue: z
      .number()
      .int({ message: "주택 건축물 부분 시가표준액은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "주택 건축물 부분 시가표준액은 0원 이상이어야 합니다." })
      .optional(),

    /** 1세대 1주택 특례 여부 (주택 전용) */
    isOneHousehold: z.boolean().optional(),

    /** 전세사기피해주택 재산세 경감 (지방세특례제한법 §36의4 — 주택 전용 · 토글 ON이면 아래 두 칸 필수) */
    isJeonseFraudVictimHouse: z.boolean().optional(),
    /** 전용면적 ㎡ (60 이하 50% · 초과 25%) */
    jeonseFraudExclusiveArea: z
      .number()
      .positive({ message: "전용면적은 0보다 커야 합니다." })
      .max(PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_AREA_MAX, { message: "전용면적이 비정상적으로 큽니다." })
      .optional(),
    /** 재산세 납세의무가 최초로 성립한 과세기준일(6.1.) 연도 */
    jeonseFraudFirstLiabilityYear: z
      .number()
      .int({ message: "최초 납세의무 성립 연도는 정수여야 합니다." })
      .min(PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEAR_MIN, { message: "최초 납세의무 성립 연도가 너무 이릅니다." })
      .max(PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEAR_MAX, { message: "최초 납세의무 성립 연도가 너무 늦습니다." })
      .optional(),

    /** 도시지역 여부 */
    isUrbanArea: z.boolean().optional(),

    /**
     * 도시지역 종합합산·별도합산 토지 지목 질문(시행령 §111 1호 — 과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인가).
     * ⚠️ Zod는 선언 없는 키를 조용히 제거한다 — 빠지면 엔진이 늘 미입력(계산 + 확인 필요)으로 받아 「예」여도 도시지역분이 붙는다(침묵 stripping).
     * 요구될 때(`needsUrbanLandCategoryAnswer`) 비어 있으면 아래 superRefine이 400, 요구되지 않을 때 들어온 값은 무시한다(엔진 술어가 도시지역일 때만 읽음).
     */
    urbanExcludedLandCategory: z.enum(["yes", "no", "unknown"]).optional(),

    /** 건축물 유형 (objectType==="building" 시 유효) */
    buildingType: z
      .enum(["general", "golf_course", "luxury", "factory"])
      .optional(),

    /** 선박 유형 (objectType==="vessel" 시 유효) — 고급선박 §111①4호 가목(5%)·§13⑤5호 */
    vesselType: z
      .enum(["general", "luxury"])
      .optional(),

    /** 화재위험 건축물 등급 — 소방분 중과(§146③2호·2의2호, objectType==="building" 시 유효) */
    fireHazardClass: z
      .enum(["none", "fire_hazard", "large_fire_hazard"])
      .optional(),

    /** 직전연도 재산세 본세(§112①1호) 세액 (원, 본세 세부담상한 계산용 — 도시지역분·지방교육세·지역자원시설세 제외) */
    previousYearTax: z
      .number()
      .int({ message: "전년도 납부세액은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "전년도 납부세액은 0원 이상이어야 합니다." })
      .optional(),

    /**
     * 직전연도 도시지역분(§112①2호·②) 세액 (원) — 비주택(건축물·토지, 분리과세 저율 토지 제외) 도시지역분 세부담상한(§122 괄호 「각각의 세액」).
     * 2011년 과세분은 종전 2010년도 도시계획세액 상당액(법률 제10221호 부칙 제6조의2①). recompute 모드에서는 엔진이 읽지 않는다.
     */
    previousYearUrbanTax: z
      .number()
      .int({ message: "직전연도 도시지역분은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "직전연도 도시지역분은 0원 이상이어야 합니다." })
      .optional(),

    /** 직전연도 과세표준 (원) — recompute 모드(§118 본문) 직전 세율 재산정용 */
    previousYearTaxBase: z
      .number()
      .int({ message: "직전연도 과세표준은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "직전연도 과세표준은 0원 이상이어야 합니다." })
      .optional(),

    /** [부칙 제15조] 직전연도 주택 본세 (원) — 주택 세부담상한 경과조치용 (housing 전용) */
    previousYearHousingBaseTax: z
      .number()
      .int({ message: "직전연도 본세는 원 단위 정수여야 합니다." })
      .nonnegative({ message: "직전연도 본세는 0원 이상이어야 합니다." })
      .optional(),

    /** [부칙 제15조 v2] 직전연도 주택 도시지역분 (원) — 도시지역분 세부담상한(§118 본문) (housing 전용) */
    previousYearHousingUrbanTax: z
      .number()
      .int({ message: "직전연도 도시지역분은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "직전연도 도시지역분은 0원 이상이어야 합니다." })
      .optional(),

    /** 세부담상한 모드 — direct(직접입력) | recompute(과세표준 재산정) */
    taxCapMode: z.enum(["direct", "recompute"]).optional(),

    /** 계산 기준일 (YYYY-MM-DD) */
    targetDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, {
        message: "targetDate는 YYYY-MM-DD 형식이어야 합니다.",
      })
      .optional(),

    /**
     * 토지 과세 유형 (objectType==="land" 시 필수)
     * - comprehensive_aggregate: 종합합산 (§106①1호)
     * - separate_aggregate: 별도합산 (§106①2호)
     * - separated: 분리과세 (§106①3호)
     */
    landTaxType: z
      .enum(["comprehensive_aggregate", "separate_aggregate", "separated"])
      .optional(),

    /**
     * 별도합산 단일 필지 데이터 (landTaxType==="separate_aggregate" 시 필수)
     * 지방세법 §106①2호, 시행령 §101
     */
    separateAggregateItem: z
      .object({
        id: z.string(),
        jurisdictionCode: z.string(),
        landArea: z.number().positive({ message: "토지 면적은 0보다 커야 합니다." }),
        officialLandPrice: z
          .number()
          .nonnegative({ message: "개별공시지가는 0 이상이어야 합니다." }),
        // 배율을 읽을 때만 필수 — 비철거는 아래 superRefine이, 철거는 `propertyDemolishedFactIssue`가 요구한다(주택·2024.6.1. 전 철거는 요구 0)
        zoningDistrict: zoningDistrictSchema.optional(),
        // 양수 여부는 아래 superRefine이 «읽을 때만» 요구한다(⑧과 같은 문구 1건) — `.positive()`를 여기 두면 Zod `Too small`과 그 문구가 겹쳐 나온다.
        buildingFloorArea: z.number().optional(),
        isFactory: z.boolean().optional(),
        factoryStandardArea: z.number().positive().optional(),
        demolished: z.boolean().optional(),
        demolishedDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, {
            message: "철거일은 YYYY-MM-DD 형식이어야 합니다.",
          })
          .optional(),
        /**
         * 철거 요건 입력 6칸(PSA-E2 · 영 §103의2). ⚠️ Zod는 선언 없는 키를 조용히 제거한다 — 빠지면 엔진이 항상 «허가·종류 없음»으로 접는다(침묵 stripping).
         * 요구 칸 집합·첫 결함 문구는 `propertyDemolishedFactIssue`(⑧과 같은 함수)가 정한다.
         */
        demolishedKind: z.enum(["house", "building"]).optional(),
        demolishedPermit: demolishedFactSchema.optional(),
        demolishedOtherUse: demolishedFactSchema.optional(),
        demolishedVacantHouse: demolishedFactSchema.optional(),
        demolishedPublicUse: demolishedFactSchema.optional(),
        demolishedPublicUsePaid: demolishedFactSchema.optional(),
        /**
         * 본 경로(비철거) 허가·사용승인 칸(PSA-E3 · 영 §101① 단서). ⚠️ 선언이 빠지면 Zod가 조용히 제거해 엔진이 항상 «허가 없음»으로 접는다(침묵 stripping).
         * 과세기준일 2011.6.1.~이고 철거가 아닐 때 비어 있으면 아래 superRefine이 400(`propertyBuildingFactIssue` — ⑧과 같은 함수 · 허가 «예»일 때만 용도지역·바닥면적도 요구). 철거 필지가 보내면 무시.
         */
        buildingPermit: demolishedFactSchema.optional(),
        /** 저가 건축물 부속토지(영 §101①2호 나·다목) 3칸 — ⚠️ 선언이 빠지면 Zod가 조용히 제거해 요건이 판정되지 않는다. 요구 칸은 `propertyLowValueFactIssue`(⑧과 같은 함수) */
        buildingStandardValue: z
          .number()
          .int({ message: "건축물 시가표준액은 원 단위 정수여야 합니다." })
          .nonnegative({ message: "건축물 시가표준액은 0원 이상이어야 합니다." })
          .optional(),
        corporateOwned: demolishedFactSchema.optional(),
        usedAsWorkplace: demolishedFactSchema.optional(),
      })
      .optional(),

    /**
     * 같은 지방자치단체 관할구역에서 이 필지 외에 소유한 **별도합산**·**종합합산**과세대상 토지 공시가액 합계(원, 0 = 없음).
     * 지방세법 §113①1호·2호 합산 단위. 이 필지가 그 분류의 면적을 가질 때만 필수(`propertyLandSplitRequiredFor` — ⑧과 같은 술어).
     * ⚠️ Zod는 선언 없는 키를 조용히 제거한다 — 빠지면 합산이 사라져 이 필지 단독 세액이 된다(침묵 stripping).
     */
    otherSeparateAggregateValue: z
      .number()
      .int({ message: "같은 관할구역 별도합산 토지 공시가액은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "같은 관할구역 별도합산 토지 공시가액은 0원 이상이어야 합니다." })
      .optional(),
    otherComprehensiveValue: z
      .number()
      .int({ message: "같은 관할구역 종합합산 토지 공시가액은 원 단위 정수여야 합니다." })
      .nonnegative({ message: "같은 관할구역 종합합산 토지 공시가액은 0원 이상이어야 합니다." })
      .optional(),

    /**
     * 분리과세 판정 입력 (landTaxType==="separated" 시 사용)
     * assessedValue는 publishedPrice에서 자동 설정됨
     * 지방세법 §106①3호, 시행령 §102
     */
    separateTaxationItem: z
      .object({
        landCategory: z.string().optional(),
        actualUsage: z.string().optional(),
        isFarmland: z.boolean().optional(),
        isLivestockFarm: z.boolean().optional(),
        // §102①3호 목장용지 면적 한도 판정 입력 — Zod에서 빠지면 조용히 strip되어
        // 한도 판정이 사라진다(전량 0.07% 분리과세 = 유리한 오류).
        pastureTotalLandArea: z.number().nonnegative().optional(),
        pastureLivestockType: z.string().optional(),
        pastureLivestockCount: z.number().nonnegative().optional(),
        pastureHasFacility: z.boolean().optional(),
        pastureHasGrassland: z.boolean().optional(),
        pastureHasFodder: z.boolean().optional(),
        pastureIsUrbanArea: z.boolean().optional(),
        pastureOwnedBefore1990: z.boolean().optional(),
        isProtectedForest: z.boolean().optional(),
        isFactoryLand: z.boolean().optional(),
        factoryLocation: z.enum(["industrial_zone", "urban", "other"]).optional(),
        // 「지방세법 시행령」 §102①1호 면적 한도 판정 입력 (시행규칙 §50 [별표6]).
        // ⚠️ Zod는 스키마에 없는 키를 조용히 strip한다 — 여기 빠지면 엔진에 도달하지 않고
        //    한도 판정이 사라져(전량 분리과세) 눈에 띄지 않는 유리한 오류가 된다.
        factoryTotalLandArea: z.number().nonnegative().optional(),
        factoryFloorArea: z.number().nonnegative().optional(),
        factoryAreaRatePercent: z.number().nonnegative().optional(),
        factoryIsRestrictedZone: z.boolean().optional(),
        factoryAdditionalRecognizedArea: z.number().nonnegative().optional(),
        // 별표6 3호바 종업원용 체육시설 — 표(비고 2-나·다·라)와 10% 상한을 엔진이 산출한다 (E4-06)
        factoryEmployeeSportsFacility: z
          .object({
            employeeCount: z.number().nonnegative().optional(),
            entityType: z.enum(["corporation", "individual"]).optional(),
            playgroundArea: z.number().nonnegative().optional(),
            tennisCourtArea: z.number().nonnegative().optional(),
            indoorFloorArea: z.number().nonnegative().optional(),
            indoorZoneMultiplier: z.number().positive().optional(),
          })
          .optional(),
        factoryIsUnpermitted: z.boolean().optional(),
        isSaltField: z.boolean().optional(),
        isTerminalOrParking: z.boolean().optional(),
        isGolfCourse: z.boolean().optional(),
        golfCourseType: z.enum(["member", "public", "simple"]).optional(),
        isHighClassEntertainment: z.boolean().optional(),
        area: z.number().optional(),
        ownerType: z.enum(["individual", "corporation"]).optional(),
      })
      .optional(),

    /**
     * 납세의무자(지방세법 §107) 판정 입력 — 선택.
     * 미입력 시 납세의무자 판정 생략(계산 100% 불변).
     * TS 미감지 strip 주의 — grep 자가 점검 필수.
     */
    taxpayerInfo: z
      .object({
        /** 공부상 소유자 식별자 (§107②1호 fallback) */
        registeredOwner: z.string().min(1, { message: "공부상 소유자를 입력하세요." }),
        /** 사실상 소유자 — 공부와 불일치 시 납세의무자(§107①본문) */
        actualOwner: z.string().optional(),
        /** 신탁재산 여부 (§107②5호) */
        isTrust: z.boolean().optional(),
        /** 신탁 유형 */
        trustType: z.enum(["self", "other"]).optional(),
        /** 위탁자(신탁 설정자) */
        settlor: z.string().optional(),
        /** 상속 미등기 여부 (§107②2호) */
        isInheritanceUnregistered: z.boolean().optional(),
        /** 상속인 목록 (§107②2호 주된 상속자 판정 — 성명·지분·생년) */
        heirs: z
          .array(
            z.object({
              name: z.string().min(1),
              shareRatio: z.number().positive().max(1).optional(),
              birthDate: z.string().optional(),
            }),
          )
          .optional(),
        /** 공유 지분 목록 (§107①1호) */
        coOwnershipShares: z
          .array(
            z.object({
              ownerId: z.string().min(1),
              shareRatio: z.number().positive().max(1),
            }),
          )
          .optional(),
        // ── 기타 6종 §107 ──
        /** 종중재산 미신고 여부 (§107②3호) — 공부상 소유자가 납세의무자 */
        isClanProperty: z.boolean().optional(),
        /** 연부 매수계약자 식별자 (§107②4호) */
        installmentBuyer: z.string().optional(),
        /** 환지 체비지·보류지 사업시행자 식별자 (§107②6호) */
        projectOperator: z.string().optional(),
        /** 외국인 항공기·선박 수입자 식별자 (§107②7호) */
        importer: z.string().optional(),
        /** 파산재단 여부 (§107②8호) — 공부상 소유자가 납세의무자 */
        isBankruptcyEstate: z.boolean().optional(),
        /** 소유권 귀속 불명 시 사용자 식별자 (§107③) */
        ownershipUnclearUser: z.string().optional(),
        // ── §107①2호: 주택 건물·부속토지 소유자 분리 ──
        /** 건물·부속토지 소유자 분리 여부 (§107①2호, housing 전용) */
        isHouseSplit: z.boolean().optional(),
        /** 건물 소유자 식별자 */
        buildingOwner: z.string().optional(),
        /** 부속토지 소유자 식별자 */
        landOwner: z.string().optional(),
        /** 부속토지 시가표준액 (원, §4①) — 원 단위 정수(소수면 BigInt 안분이 던져 500이 났다 — 2026-09-30) */
        landStdValue: z.number().int().nonnegative().optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    // buildingType은 objectType==="building" 일 때만 유효
    if (data.buildingType && data.objectType !== "building") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["buildingType"],
        message: "buildingType은 objectType이 'building'일 때만 사용합니다.",
      });
    }
    // vesselType은 objectType==="vessel" 일 때만 유효 (고급선박 §111①4호 가목)
    if (data.vesselType && data.objectType !== "vessel") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vesselType"],
        message: "vesselType은 objectType이 'vessel'일 때만 사용합니다.",
      });
    }
    // fireHazardClass는 objectType==="building" 일 때만 유효 (화재위험 중과 §146③2호·2의2호)
    if (
      data.fireHazardClass &&
      data.fireHazardClass !== "none" &&
      data.objectType !== "building"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fireHazardClass"],
        message: "fireHazardClass는 objectType이 'building'일 때만 적용됩니다.",
      });
    }
    // isOneHousehold는 objectType==="housing" 일 때만 유효
    if (data.isOneHousehold && data.objectType !== "housing") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["isOneHousehold"],
        message: "isOneHousehold는 objectType이 'housing'일 때만 적용됩니다.",
      });
    }
    // 전세사기피해주택 경감(§36의4)은 주택 전용 — 3필드 어느 것이든 주택 외에 오면 거부 (④가 안 싣는 값 = 직접 API 방어선)
    if (
      (data.isJeonseFraudVictimHouse === true ||
        data.jeonseFraudExclusiveArea != null ||
        data.jeonseFraudFirstLiabilityYear != null) &&
      data.objectType !== "housing"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["isJeonseFraudVictimHouse"],
        message: `전세사기피해주택 재산세 경감(${jeonseFraudPropertyArticle(resolvePropertyTaxBaseDate(data.targetDate).getUTCFullYear())})은 objectType이 'housing'일 때만 적용됩니다.`,
      });
    }
    // 토글 ON이면 전용면적·최초 성립 연도 필수 — ⑧(`jeonseFraudInputError`)과 같은 규칙(자동 추정 금지)
    if (data.objectType === "housing" && data.isJeonseFraudVictimHouse === true) {
      if (data.jeonseFraudExclusiveArea == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["jeonseFraudExclusiveArea"],
          message: "전세사기피해주택 재산세 경감은 전용면적이 필요합니다.",
        });
      }
      if (data.jeonseFraudFirstLiabilityYear == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["jeonseFraudFirstLiabilityYear"],
          message: "전세사기피해주택 재산세 경감은 재산세 납세의무 최초 성립 연도가 필요합니다.",
        });
      }
    }
    // priorYearPublishedPrice는 objectType==="housing" 일 때만 유효 (과세표준상한제 §110③)
    if (data.priorYearPublishedPrice != null && data.objectType !== "housing") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priorYearPublishedPrice"],
        message: "priorYearPublishedPrice는 objectType이 'housing'일 때만 적용됩니다.",
      });
    }
    // housingBuildingValue는 objectType==="housing" 일 때만 유효 (건물분 소방분 §146④ 단서)
    if (data.housingBuildingValue != null && data.objectType !== "housing") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["housingBuildingValue"],
        message: "housingBuildingValue는 objectType이 'housing'일 때만 적용됩니다.",
      });
    }
    // previousYearHousingBaseTax는 objectType==="housing" 일 때만 유효 (부칙 제15조 경과조치)
    if (data.previousYearHousingBaseTax != null && data.objectType !== "housing") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearHousingBaseTax"],
        message: "previousYearHousingBaseTax는 objectType이 'housing'일 때만 적용됩니다.",
      });
    }
    // previousYearHousingUrbanTax는 objectType==="housing" 일 때만 유효 (부칙 제15조 v2 도시지역분 §118 본문)
    if (data.previousYearHousingUrbanTax != null && data.objectType !== "housing") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearHousingUrbanTax"],
        message: "previousYearHousingUrbanTax는 objectType이 'housing'일 때만 적용됩니다.",
      });
    }
    // 도시지역분 세부담상한(v2)은 본세 세부담상한과 함께만 입력 — 본세 미적용+도시만 적용 경로 차단(echo 일관, UI validate 미러링)
    if (
      data.previousYearHousingUrbanTax != null &&
      data.previousYearHousingBaseTax == null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearHousingUrbanTax"],
        message: "도시지역분 세부담상한은 직전연도 본세(previousYearHousingBaseTax)와 함께 입력해야 합니다.",
      });
    }
    // 도시지역 주택 + 본세 세부담상한(부칙 제15조) → 직전 도시지역분 필수 (2026-09-30 Zod↔엔진 필수 점검 P3).
    // 도시지역분(§112①2호)도 따로 상한을 받는다 — 종전 「지방세법」 §122 본문 괄호 「각각의 세액」 ·
    // 「지방세법 시행령」 §118 「각각에 대하여 … 각각 산출한 세액」. 비우면 엔진이 도시지역분 상한을 건너뛰어
    // 200 + 다른 세액이었다. ⑧(`components/calc/property/shared.ts` step 3)과 같은 술어.
    if (
      needsPriorUrbanTax({
        isHousing: data.objectType === "housing",
        isUrbanArea: data.isUrbanArea === true,
        baseCapApplied: (data.previousYearHousingBaseTax ?? 0) > 0,
      }) &&
      !((data.previousYearHousingUrbanTax ?? 0) > 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearHousingUrbanTax"],
        message: PRIOR_URBAN_TAX_MISSING_MESSAGE,
      });
    }
    // previousYearUrbanTax는 도시지역분 상한 대상(건축물·토지 — 분리과세 저율 토지 제외)일 때만 유효 — 주택은 previousYearHousingUrbanTax,
    // 선박·항공기는 §112① 「토지등」이 아니고 전·답·과수원·목장용지·임야는 시행령 §111 1호가 도시지역분 대상에서 뺀다
    // (도시지역 종합합산·별도합산 지목 질문 「예」 포함 — 술어가 도시지역일 때만 그 답을 읽어 OFF 본문의 남은 답은 거부 사유가 아니다).
    if (data.previousYearUrbanTax != null && !isNonHousingUrbanCapTarget(data)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearUrbanTax"],
        message: "previousYearUrbanTax는 도시지역분 세부담상한 대상(건축물·토지 — 분리과세 전·답·과수원·목장용지·임야와 사실상 지목이 이에 해당한다고 답한 도시지역 토지 제외)일 때만 적용됩니다.",
      });
    }
    // 도시지역 비주택 + 직전 본세 직접 입력 → 직전 도시지역분 필수(§122 괄호 「각각의 세액」·시행령 §118 「각각 산출한 세액」).
    // 비우면 엔진이 도시지역분 상한을 건너뛰어 200 + 다른 세액이 된다. ⑧(`components/calc/property/shared.ts` step 3)과 같은 술어.
    // 0원은 「직전 연도 도시지역분 없음」 입력으로 받는다(⑧·④와 같음 — 엔진이 상한 없이 확인 필요 안내).
    if (needsPriorNonHousingUrbanTaxFor(data) && data.previousYearUrbanTax == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previousYearUrbanTax"],
        message: PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE,
      });
    }
    // 주택 건물·부속토지 소유자 분리(§107①2호) — 두 소유자·두 시가표준액 필수 (P5a).
    // 비우면 엔진이 경고만 남기고 공부상 소유자로 처리했다(안분 없음 · 건축물 값이 없으면 건물분 소방분도 누락).
    // ⑧(`components/calc/property/shared.ts` step 0)과 같은 술어. 건축물 시가표준액은 `housingBuildingValue`를 쓴다.
    if (data.taxpayerInfo?.isHouseSplit === true) {
      const tp = data.taxpayerInfo;
      for (const key of missingHouseSplitInputs({
        buildingOwner: tp.buildingOwner,
        landOwner: tp.landOwner,
        buildingStdValue: data.housingBuildingValue,
        landStdValue: tp.landStdValue,
      })) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: key === "buildingStdValue" ? ["housingBuildingValue"] : ["taxpayerInfo", key],
          message: HOUSE_SPLIT_MISSING_MESSAGE[key],
        });
      }
    }
    // landTaxType은 objectType==="land" 일 때 필수
    if (data.objectType === "land" && !data.landTaxType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["landTaxType"],
        message:
          "토지(land) 계산 시 landTaxType이 필요합니다: " +
          "'comprehensive_aggregate' | 'separate_aggregate' | 'separated'",
      });
    }
    // 도시지역 종합합산·별도합산 토지 지목 질문(시행령 §111 1호) — 필수 3지선다, 기본값 없음. ⑧(`components/calc/property/shared.ts` step 1)과 같은 술어.
    if (needsUrbanLandCategoryAnswer(data) && data.urbanExcludedLandCategory === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["urbanExcludedLandCategory"],
        message: URBAN_LAND_CATEGORY_MISSING_MESSAGE,
      });
    }
    // separateAggregateItem은 landTaxType==="separate_aggregate" 시 필수
    if (data.landTaxType === "separate_aggregate" && !data.separateAggregateItem) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["separateAggregateItem"],
        message:
          "별도합산(separate_aggregate) 계산 시 separateAggregateItem이 필요합니다.",
      });
    }
    // 별도합산 필지 — UI ⑧(`components/calc/property/shared.ts` step 2)과 같은 축.
    // 비우면 엔진이 「건축물 없음」·「철거일 미확인」으로 종합합산 처리해 세액이 조용히 바뀐다.
    // 기준면적은 공장용지도 바닥면적 × 배율이다(「지방세법 시행령」 §101①1호 — `separate-aggregate-input.ts`와 같은 규칙).
    const sa = data.separateAggregateItem;
    if (data.landTaxType === "separate_aggregate" && sa) {
      if (sa.demolished === true) {
        // 철거 — 종류·사실 칸·철거일·바닥면적·용도지역은 «엔진이 읽는 칸만» 요구한다(영 §103의2 · PSA-E2). 과세기준일은 ⑧·엔진과 같은 `resolvePropertyTaxBaseDate`.
        const issue = propertyDemolishedFactIssue({
          taxBaseDate: resolvePropertyTaxBaseDate(data.targetDate),
          removedOn: sa.demolishedDate ? parseISO(sa.demolishedDate) : undefined,
          kind: sa.demolishedKind,
          isFactory: sa.isFactory,
          facts: {
            permit: sa.demolishedPermit,
            otherUse: sa.demolishedOtherUse,
            vacantHouse: sa.demolishedVacantHouse,
            publicUse: sa.demolishedPublicUse,
            publicUsePaid: sa.demolishedPublicUsePaid,
          },
          buildingFloorArea: sa.buildingFloorArea,
          zoningDistrict: sa.zoningDistrict,
        });
        if (issue) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["separateAggregateItem", issue.field],
            message: issue.message,
          });
        }
      } else {
        // 본 경로(비철거) — 허가 → 용도지역 → 바닥면적, «엔진 사슬이 읽는 칸만» 요구한다(PSA-S2). 허가 «아니오»·«모름»이면 결과(전량 종합합산 이관)가 확정이라 용도지역·바닥면적을 요구하지 않는다.
        // ⑧(`validateStep(2)`)과 같은 `propertyBuildingFactIssue`라 같은 필드·같은 문구·같은 순서다. 공장입지기준면적은 별도합산 기준면적이 아니다(§101①1호 — 바닥면적 × 배율).
        const buildingIssue = propertyBuildingFactIssue({
          taxBaseDate: resolvePropertyTaxBaseDate(data.targetDate),
          permit: sa.buildingPermit,
          zoningDistrict: sa.zoningDistrict,
          buildingFloorArea: sa.buildingFloorArea,
        });
        // 저가 건축물 부속토지 3칸은 앞 칸(허가·용도지역·바닥면적)이 채워진 뒤에만 — 화면 순서와 같다
        const issue =
          buildingIssue ??
          propertyLowValueFactIssue({
            taxBaseDate: resolvePropertyTaxBaseDate(data.targetDate),
            isFactory: sa.isFactory,
            zoningDistrict: sa.zoningDistrict,
            permit: sa.buildingPermit,
            landArea: sa.landArea,
            buildingFloorArea: sa.buildingFloorArea,
            buildingStandardValue: sa.buildingStandardValue,
            landStandardValue: data.publishedPrice,
            corporateOwned: sa.corporateOwned,
            usedAsWorkplace: sa.usedAsWorkplace,
          });
        if (issue) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["separateAggregateItem", issue.field],
            message: issue.message,
          });
        }
      }
    }
    // 같은 관할구역 합산 입력(§113①) — 이 필지가 그 분류의 면적을 가질 때 필수. 0은 «없음» 입력이고 빈칸만 막는다(자동 0 금지).
    // ⑧(`components/calc/property/shared.ts` step 3)과 같은 술어 — `propertyLandSplitRequiredFor`.
    if (data.objectType === "land") {
      const required = propertyLandSplitRequiredFor({
        landTaxType: data.landTaxType,
        separateAggregateItem: data.separateAggregateItem,
        // PSE — 분리과세(공장·목장)는 면적 한도 초과가 있을 때만 종합합산 칸을 요구한다(⑧·엔진과 같은 술어)
        separateTaxationItem: data.separateTaxationItem,
        targetDate: data.targetDate,
        publishedPrice: data.publishedPrice,
      });
      for (const key of missingLandSplitInputs(required, data)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: PROPERTY_LAND_SPLIT_INPUT_MESSAGE[key],
        });
      }
    }
  });

export type PropertyTaxInputDto = z.infer<typeof propertyTaxInputSchema>;
