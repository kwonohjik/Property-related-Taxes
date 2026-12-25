/**
 * 종합부동산세 계산 API Route (T-12)
 *
 * Layer 1 (Orchestrator):
 *   Rate Limit → JSON 파싱 → Zod 검증 → 날짜 변환 → preloadTaxRates → calculateComprehensiveTax → 결과 반환
 *
 * POST /api/calc/comprehensive
 *
 * 2-레이어 아키텍처:
 *   Layer 1 (여기): Rate Limit, 검증, 세율 로드 (종부세 + 재산세 통합)
 *   Layer 2 (comprehensive-tax.ts): 순수 계산 엔진 — property-tax.ts를 내부에서 자동 호출
 *
 * 과세기준일: assessmentYear-06-01 (종합부동산세법 §16①)
 */

import { NextRequest, NextResponse } from "next/server";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import { checkRateLimit, getClientIp, shouldBypassRateLimit } from "@/lib/api/rate-limit";
import { finiteJson } from "@/lib/api/non-finite-guard";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type {
  ComprehensiveTaxInput,
  ComprehensiveProperty,
  RentalExclusionInput,
  OtherExclusionInput,
} from "@/lib/tax-engine/types/comprehensive.types";
import type { ComprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { toDate } from "@/lib/api/date-coerce";
import { toOptionalDate } from "@/lib/api/date-coerce";

// ─────────────────────────────────────────────────────────────
// 날짜 변환 헬퍼 — Zod 검증된 string 날짜 → Date 객체
// ─────────────────────────────────────────────────────────────

/**
 * "YYYY-MM-DD" 문자열을 Date 객체로 변환
 * Zod 검증 후에만 호출되므로 형식은 보장된 상태
 */
function parseDate(dateStr: string): Date {
  return new Date(dateStr);
}

/**
 * Zod 파싱 결과를 순수 엔진 입력 타입으로 변환
 *
 * Zod 스키마는 날짜를 string으로 받고, 엔진은 Date 객체를 요구함.
 * RentalExclusionInput의 rentalRegistrationDate, rentalStartDate,
 * OtherExclusionInput의 unsoldFirstPropertyTaxDate·daycareNumberDate를 변환.
 */
function toEngineInput(
  schema: ComprehensiveTaxInputSchema,
  assessmentDate: Date,
): ComprehensiveTaxInput {
  const properties: ComprehensiveProperty[] = schema.properties.map((p) => {
    const rentalInfo: RentalExclusionInput | undefined = p.rentalInfo
      ? {
          ...p.rentalInfo,
          // T-14: 의제 다가구면 세무서 사업자등록일을 §5 등록일 자리에 넣는다 — 엔진이 같은 값으로 정규화하고 지자체 날짜는 보지 않는다
          // (엔진 타입상 필수 Date · Zod refine이 둘 중 하나는 있음을 보장)
          rentalRegistrationDate: toDate(
            p.rentalInfo.deemedMultiFamily ? p.rentalInfo.businessRegistrationDate : p.rentalInfo.rentalRegistrationDate,
            "rentalRegistrationDate",
          ),
          // ⑭ T-14 의제 다가구 구별 면적·공시가격 (숫자 — Date 변환 불요)
          deemedMultiFamily: p.rentalInfo.deemedMultiFamily
            ? {
                units: p.rentalInfo.deemedMultiFamily.units.map((u) => ({
                  label: u.label,
                  area: u.area,
                  assessedValue: u.assessedValue,
                })),
                noConversionAfterCutoff: p.rentalInfo.deemedMultiFamily.noConversionAfterCutoff,
              }
            : undefined,
          // 4·9호(「소유」)는 없을 수 있다 — 그 밖 유형은 Zod refine이 필수로 막는다
          rentalStartDate: toOptionalDate(p.rentalInfo.rentalStartDate),
          businessRegistrationDate: toOptionalDate(p.rentalInfo.businessRegistrationDate),
          // §3⑦4호 공실 퇴거일 (⑭ · T-12)
          vacancyEvictionDate: toOptionalDate(p.rentalInfo.vacancyEvictionDate),
          // §3⑧ 5% 위반 계약일 (⑭ · T-07b)
          rentViolationDate: toOptionalDate(p.rentalInfo.rentViolationDate),
          usageApprovalDate: toOptionalDate(p.rentalInfo.usageApprovalDate),
          // §3①8호 나목·7호 단서 (⑭) — ownerType은 엔진(comprehensive-tax)이 taxpayerType에서 주입
          acquisitionDate: toOptionalDate(p.rentalInfo.acquisitionDate),
          depositPaidDate: toOptionalDate(p.rentalInfo.depositPaidDate),
          regulatedNoticeDate: toOptionalDate(p.rentalInfo.regulatedNoticeDate),
          rentalApplicationDate: toOptionalDate(p.rentalInfo.rentalApplicationDate),
          businessRegistrationApplicationDate: toOptionalDate(p.rentalInfo.businessRegistrationApplicationDate),
          shortTermConversionDate: toOptionalDate(p.rentalInfo.shortTermConversionDate),
          // §3①6호 미분양매입임대 (⑭)
          unsoldContractDate: toOptionalDate(p.rentalInfo.unsoldContractDate),
          // §3①5·9호 (⑭)
          reitAcquisitionDate: toOptionalDate(p.rentalInfo.reitAcquisitionDate),
          mandatoryPeriodEndDate: toOptionalDate(p.rentalInfo.mandatoryPeriodEndDate),
          registrationRevokedDate: p.rentalInfo.registrationRevokedDate
            ? parseDate(p.rentalInfo.registrationRevokedDate)
            : undefined,
          assessmentDate,
        }
      : undefined;

    const otherInfo: OtherExclusionInput | undefined = p.otherInfo
      ? {
          ...p.otherInfo,
          unsoldFirstPropertyTaxDate: p.otherInfo.unsoldFirstPropertyTaxDate
            ? parseDate(p.otherInfo.unsoldFirstPropertyTaxDate)
            : undefined,
          daycareNumberDate: p.otherInfo.daycareNumberDate ? parseDate(p.otherInfo.daycareNumberDate) : undefined,
          section4Dates: p.otherInfo.section4Dates
            ? Object.fromEntries(Object.entries(p.otherInfo.section4Dates).map(([k, v]) => [k, parseDate(v)]))
            : undefined,
        }
      : undefined;

    return {
      propertyId: p.propertyId,
      assessedValue: p.assessedValue,
      area: p.area,
      location: p.location,
      exclusionType: p.exclusionType ?? "none",
      // ⑭ §8④ 의제 유형 (요건 필드 newHouseAcquisitionDate·inheritanceOpenDate·inheritanceShareRatio는
      //    UI·Zod 검증 전용 — 엔진 input에 없으므로 매핑하지 않음)
      section8para4Type: p.section8para4Type ?? "none",
      // ⑭ 조특법 의제 주택 취득일 (YYYY-MM-DD 문자열 비교 — Date 변환 불요)
      specialActAcquisitionDate: p.specialActAcquisitionDate,
      // ⑭ 세율 주택 수 제외 유형 (령 §4의3③3호 다목·바목) — 요건 필드(rateCount*)는 Zod 검증 전용, 매핑하지 않음
      rateCountExclusionType: p.rateCountExclusionType ?? "none",
      // ⑭ T-09 pass-through: 지자체 조례 재산세 감면율 (Zod optional → 엔진 optional)
      reductionRate: p.reductionRate,
      // ⑭ pass-through: 공유지분율 (Zod optional → 엔진 optional, 미입력=단독100%)
      ownershipRatio: p.ownershipRatio,
      // ⑭ pass-through: 거주 여부 (2027 귀속부터 — enum)
      residenceStatus: p.residenceStatus,
      // ⑭ pass-through: 건물·부속토지 시가표준액 안분 (사례6 — enum·숫자, Date 변환 불요)
      appurtenantSplit: p.appurtenantSplit,
      // ⑭ pass-through: 재산세 부과세액 직접입력 (사례7·8·9 — 숫자, Date 변환 불요)
      propertyTaxAmount: p.propertyTaxAmount,
      // ⑭ pass-through: 다가구주택 층별 면적 (트랙 A — 숫자·문자열, Date 변환 불요)
      floorUnits: p.floorUnits,
      // ⑭ pass-through: 트랙 B 직전연도 공시가격 (숫자, Date 변환 불요)
      priorAssessedValue: p.priorAssessedValue,
      // ⑭ pass-through: 직전 연도 고지서 재산세 본세 (영 부칙 제35352호 제6조① 경과조치 — 숫자, Date 변환 불요)
      previousYearHousingBaseTax: p.previousYearHousingBaseTax,
      rentalInfo,
      otherInfo,
    };
  });

  return {
    properties,
    taxpayerType: schema.taxpayerType,
    corporateHousingType: schema.corporateHousingType,
    corpHoldsOnlyPublicPurposeHousing: schema.corpHoldsOnlyPublicPurposeHousing,
    corpHoldsQualifyingRentalHousingOnly: schema.corpHoldsQualifyingRentalHousingOnly,
    corpMeetsSocialEnterpriseRequirements: schema.corpMeetsSocialEnterpriseRequirements,
    isJointOwnershipSpecialCase: schema.isJointOwnershipSpecialCase,
    jointApplicantRatio: schema.jointApplicantRatio,
    isSpouseJointSeparate: schema.isSpouseJointSeparate,
    isOneHouseOwner: schema.isOneHouseOwner,
    oneHouseResidenceYears: schema.oneHouseResidenceYears,
    birthDate: schema.birthDate ? parseDate(schema.birthDate) : undefined,
    acquisitionDate: schema.acquisitionDate
      ? parseDate(schema.acquisitionDate)
      : undefined,
    assessmentYear: schema.assessmentYear,
    previousYearTotalTax: schema.previousYearTotalTax,
    previousYearAuto: schema.previousYearAuto
      ? {
          assessedValue: schema.previousYearAuto.assessedValue,
          isOneHouseOwner: schema.previousYearAuto.isOneHouseOwner,
          birthDate: schema.previousYearAuto.birthDate
            ? parseDate(schema.previousYearAuto.birthDate)
            : undefined,
          acquisitionDate: schema.previousYearAuto.acquisitionDate
            ? parseDate(schema.previousYearAuto.acquisitionDate)
            : undefined,
          // ⑭ T-09 pass-through: 해당연도 감면율 (법령 원칙3)
          reductionRate: schema.previousYearAuto.reductionRate,
          // ⑭ pass-through: 해당연도 지분율 (법령 원칙3)
          ownershipRatio: schema.previousYearAuto.ownershipRatio,
          // ⑭ pass-through: 직전연도 다주택 중과 (사례4) — 숫자·boolean·배열 (Date 변환 불요)
          priorHouseValues: schema.previousYearAuto.priorHouseValues,
          // ⑭ pass-through: 직전 주택별 감면율·지분율 (사례9 — 주택별 감면 상이)
          priorHouseReductionRates:
            schema.previousYearAuto.priorHouseReductionRates,
          priorHouseOwnershipRatios:
            schema.previousYearAuto.priorHouseOwnershipRatios,
          isMultiHouseInAdjustedArea:
            schema.previousYearAuto.isMultiHouseInAdjustedArea,
          taxableHouseCount: schema.previousYearAuto.taxableHouseCount,
          // ⑭ pass-through: 직전 §8④ 안분 (사례5)
          priorSection8Para4Value:
            schema.previousYearAuto.priorSection8Para4Value,
          // ⑭ pass-through: 직전 건물·부속토지 시가표준액 안분 (사례6 — 당해와 독립)
          appurtenantSplit: schema.previousYearAuto.appurtenantSplit,
          // ⑭ pass-through: 직전연도 거주 여부·거주기간 (2028 귀속부터)
          priorHouseResident: schema.previousYearAuto.priorHouseResident,
          residenceYears: schema.previousYearAuto.residenceYears,
        }
      : undefined,
    isMultiHouseInAdjustedArea: schema.isMultiHouseInAdjustedArea,
    landAggregate: schema.landAggregate,
    landSeparate: schema.landSeparate,
    // 토지 필지 모드 (숫자·문자열만 — Date 변환 불요)
    landAggregateParcels: schema.landAggregateParcels,
    landSeparateParcels: schema.landSeparateParcels,
    landAggregatePreviousYearTotalTax: schema.landAggregatePreviousYearTotalTax,
    landSeparatePreviousYearTotalTax: schema.landSeparatePreviousYearTotalTax,
    targetDate: schema.targetDate,
  };
}

// ─────────────────────────────────────────────────────────────
// POST Handler
// ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // ─────────────────────────────────────────────
  // 1. Rate Limiting (IP당 분당 30회)
  // ─────────────────────────────────────────────
  const ip = getClientIp(req);
  const rateLimitResult = await checkRateLimit(`comprehensive:${ip}`, {
    limit: 30,
    windowMs: 60_000,
    bypass: shouldBypassRateLimit(req),
  });
  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "요청이 너무 많습니다. 잠시 후 다시 시도하세요.",
        },
      },
      { status: 429 },
    );
  }

  // ─────────────────────────────────────────────
  // 2. JSON 파싱
  // ─────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_JSON",
          message: "요청 본문이 올바른 JSON이 아닙니다.",
        },
      },
      { status: 400 },
    );
  }

  // ─────────────────────────────────────────────
  // 3. Zod 입력 검증
  // ─────────────────────────────────────────────
  const parsed = comprehensiveTaxInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_INPUT",
          message: "입력값이 올바르지 않습니다.",
          details: parsed.error.flatten().fieldErrors,
          // 위치 보존: properties[] 배열의 주택 인덱스(몇 번째 주택)를 살려
          // 클라이언트가 "주택 N · 항목: 사유"로 표시. flatten은 인덱스를 소실하므로 issues 병행.
          issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
        },
      },
      { status: 400 },
    );
  }

  const schema = parsed.data;

  // 과세기준일 확정: targetDate 우선, 없으면 assessmentYear-06-01
  const taxBaseDateStr = schema.targetDate ?? `${schema.assessmentYear}-06-01`;
  const taxBaseDate = new Date(taxBaseDateStr);

  // ─────────────────────────────────────────────
  // 4. 세율 로드 (Supabase 미설정 시 graceful skip)
  //
  //    종부세·재산세 두 세율을 1회 쿼리로 로드.
  //    ('property' 포함 이유: 종부세 엔진이 내부에서
  //     property-tax.ts를 호출하여 재산세를 자동 계산하고
  //     재산세 비율 안분 공제에 사용)
  // ─────────────────────────────────────────────
  let rates: TaxRatesMap | undefined;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    try {
      rates = await preloadTaxRates(
        ["comprehensive_property", "property"],
        taxBaseDate,
      );
    } catch (err) {
      // DB 연결 실패 시 엔진 내부 상수로 계산 진행
      console.warn(
        "[POST /api/calc/comprehensive] preloadTaxRates 실패, 내부 상수 사용:",
        err,
      );
    }
  }

  // ─────────────────────────────────────────────
  // 5. Zod 검증 데이터 → 엔진 입력 타입 변환
  //    (string 날짜 → Date 객체)
  // ─────────────────────────────────────────────
  const engineInput = toEngineInput(schema, taxBaseDate);

  // ─────────────────────────────────────────────
  // 6. 순수 엔진 계산
  //    calculateComprehensiveTax 내부에서:
  //      - 합산배제 판정
  //      - 주택분 종부세 계산 (7단계 누진세율)
  //      - property-tax.ts 자동 호출 → 재산세 계산
  //      - 재산세 비율 안분 공제
  //      - 1세대1주택 공제 (isOneHouseOwner=true)
  //      - 세부담 상한
  //      - 농어촌특별세 20%
  //      - 토지분 종합합산 / 별도합산 (입력 시)
  // ─────────────────────────────────────────────
  try {
    const result = calculateComprehensiveTax(engineInput, rates);
    // 이력 저장은 클라이언트 로컬 IndexedDB(useAutoSaveCalculation)에서 처리 — 서버 저장 제거(로컬 일원화)
    return finiteJson({ data: result });
  } catch (err) {
    if (err instanceof TaxCalculationError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: 422 },
      );
    }
    console.error("[POST /api/calc/comprehensive]", err);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "종합부동산세 계산 중 오류가 발생했습니다.",
        },
      },
      { status: 500 },
    );
  }
}
