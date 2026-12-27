/**
 * 종합부동산세 클라이언트 ↔ API 변환 (동기화 지점 ④⑬)
 *
 * page.tsx 인라인 callComprehensiveApi를 순수 이동 (800줄 정책 — Phase B 선행 분리).
 * 폼 문자열 → 엔진 입력 숫자 변환 + fetch body 구성. ⑧ validate*는 comprehensive-validate.ts로 이동(여기서 다시 내보냄).
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { rateCountApiFields } from "./comprehensive-rate-count";
import { specialActApiFields } from "./comprehensive-special-act";
import { creditApportionApplies } from "@/lib/tax-engine/comprehensive-special-act-house";
import { jointRatioApiValue, priorResidenceApiFields, residenceStatusApiValue, residenceYearsApiValue, spouseSeparateApplies } from "./comprehensive-residence";
import type { RegionalLowPriceMetroArea } from "@/lib/tax-engine/comprehensive-s84-requirements";
import { parseDecimal } from "@/lib/calc/number-parse";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { formatComprehensiveErrors } from "./comprehensive-error-format";
import { na8Context } from "./comprehensive-rental-8na";
import { rental8NaApiFields } from "./comprehensive-rental-8na";
import { validate8NaInputs } from "./comprehensive-rental-8na";
import { rental6hoApiFields } from "./comprehensive-rental-6ho";
import { validate6hoInputs } from "./comprehensive-rental-6ho";
import { qualifyingUnitHo } from "./comprehensive-rental-units";
import { validateQualifyingUnits } from "./comprehensive-rental-units";
import { isOwnedRentalType } from "./comprehensive-rental-459ho";
import { priceRegistrationType } from "./comprehensive-rental-459ho";
import { asksRegistrationRevokedDate } from "./comprehensive-rental-459ho";
import { rental459hoApiFields } from "./comprehensive-rental-459ho";
import { validate459hoInputs } from "./comprehensive-rental-459ho";
import { rentIncreaseLimitApplies } from "@/lib/tax-engine/comprehensive-exclusion";
import { asksThirtyPlusUnits } from "./comprehensive-rental-price-basis";
import { otherExclusionApiFields } from "./comprehensive-other-exclusion";
import { otherExclusionKind } from "./comprehensive-other-exclusion";
import { validateOtherExclusionInputs } from "./comprehensive-other-exclusion";
import { asksBusinessRegistrationField } from "./comprehensive-rental-business-reg";
import { businessRegistrationRequiredMessage } from "./comprehensive-rental-business-reg";
import { isVacantEntry, rentalVacancyApiFields, validateVacancyInputs } from "./comprehensive-rental-vacancy";
import { rentViolationApiFields, validateRentViolationInputs } from "./comprehensive-rental-rent-violation";
import { asksUsageApprovalDate } from "./comprehensive-rental-price-basis";
import { asksPriceBasisValue } from "./comprehensive-rental-price-basis";
import { deemedMultiFamilyApplies } from "./comprehensive-rental-multifamily";
import { deemedMultiFamilyApiFields } from "./comprehensive-rental-multifamily";
import { missingRentalRegistrationMessage } from "./comprehensive-rental-multifamily";
import { validateDeemedMultiFamilyInputs } from "./comprehensive-rental-multifamily";
import { previousYearHousingBaseTaxApiValue } from "./comprehensive-housing-transitional-cap";

export {
  deriveCorporateClass,
  validateLandParcels,
  validateAppurtenantSplit,
  validatePriorAssessedValue,
  validateMultiFamily,
  validateSection8para4Requirements,
  validateOneHouseConsistency,
  validateBlankHouseRows,
} from "./comprehensive-validate";
import { isBlankHouseRow } from "./comprehensive-validate";


/**
 * 합산배제 임대주택 필수 입력 · 토지 재산세 과세표준 검증 (⑧ — 2026-09-30).
 *
 * - 임대주택(시행령 §3①): 등록일·임대개시일·전용면적. 종전엔 ④가 빈 칸을 `과세연도-01-01`·60㎡로
 *   채워 보내 합산배제가 조용히 **적용**됐다(의무임대기간·면적 한도 판정이 가짜 값으로 통과).
 * - 토지 집계 입력: 재산세 부과세액이 있으면 과세표준 필수 — 비율 안분 공제(시행령 §5의3)의 분모다.
 *   0이면 공제가 0이 되어 세액이 조용히 늘었다. ⑫ `aggregateLandSchema`·`separateLandItemSchema` refine과 같은 조건.
 */
export function validateRequiredExclusionAndLandInputs(formData: ComprehensiveFormData): string | null {
  for (const [i, p] of formData.properties.entries()) {
    if (RETIRED_EXCLUSION_TYPES.has(p.exclusionType)) {
      return `주택 ${i + 1}: 합산배제 유형을 다시 고르세요 — 공공지원민간임대는 건설(시행령 §3①7호)과 매입(§3①8호)으로 나뉩니다.`;
    }
    if (otherExclusionKind(p.exclusionType)) {
      const otherError = validateOtherExclusionInputs(p, `주택 ${i + 1}`, formData.assessmentYear);
      if (otherError) return otherError;
      continue;
    }
    if (!RENTAL_TYPES.has(p.exclusionType)) continue;
    const label = `주택 ${i + 1}`;
    const bizType = p.rentalRegistrationType || toRegistrationType(p.exclusionType);
    // T-14 — 2020.2.11. 전 세무서에만 등록한 다가구(의제)는 세무서 등록일로 판정 · 아니면 지자체 등록일 필수(⑤⑧④가 같은 술어)
    if (deemedMultiFamilyApplies(bizType, p)) {
      const deemedError = validateDeemedMultiFamilyInputs(p, bizType, label);
      if (deemedError) return deemedError;
    } else if (!p.rentalRegistrationDate) return missingRentalRegistrationMessage(p, bizType, label);
    if (asksBusinessRegistrationField(bizType, formData.assessmentYear) && !p.businessRegistrationDate) {
      return businessRegistrationRequiredMessage(bizType, label);
    }
    // 4·9호는 「소유」 — 임대개시일을 묻지 않는다(⑫ refine과 같은 조건)
    if (!p.rentalStartDate && !isOwnedRentalType(p.rentalRegistrationType || toRegistrationType(p.exclusionType))) {
      return `${label}: 합산배제 임대주택은 임대개시일을 입력하세요 (종합부동산세법 시행령 §3①).`;
    }
    if (!(parseDecimal(p.area) > 0)) return `${label}: 합산배제 임대주택은 전용면적(㎡)을 입력하세요 (종합부동산세법 시행령 §3① 면적 요건).`;
    // §3①8호 나목·7호 단서 — ⑤가 보이는 칸과 같은 술어(na8Asks)
    const na8Error = validate8NaInputs(
      p,
      na8Context(formData, p.rentalRegistrationType || toRegistrationType(p.exclusionType)),
      label,
    );
    if (na8Error) return na8Error;
    // §3①6호 미분양매입임대 — ⑤가 보이는 칸과 같은 술어(ho6Asks)
    const ho6Error = validate6hoInputs(
      p,
      na8Context(formData, p.rentalRegistrationType || toRegistrationType(p.exclusionType)),
      label,
    );
    if (ho6Error) return ho6Error;
    // §3①1·3·7·10호 「2호 이상」 — ⑤가 보이는 칸과 같은 술어(qualifyingUnitHo)
    const regType = p.rentalRegistrationType || toRegistrationType(p.exclusionType);
    const unitsError = validateQualifyingUnits(p, regType, asksThirtyPlusUnits(regType, formData.assessmentYear), label);
    if (unitsError) return unitsError;
    // §3①4·5·9호 — ⑤가 보이는 칸과 같은 술어(ho459)
    const ho459Error = validate459hoInputs(p, regType, label);
    if (ho459Error) return ho459Error;
    // 임대료 증가율 5% — 처음 쓴 표준임대차계약이 아니면 직전 임대료 필수(⑫ refine과 같은 술어 · ⑤는 토글 OFF면 칸을 보인다)
    // §3⑦4호 공실(T-12) — 퇴거일 · 공실이면 직전 임대료 필수를 면제한다(⑫ refine과 같은 조건)
    const vacancyError = validateVacancyInputs(p, regType, formData.assessmentYear, label);
    if (vacancyError) return vacancyError;
    const violationError = validateRentViolationInputs(p, regType, formData.assessmentYear, label);
    if (violationError) return violationError;
    if (rentIncreaseLimitApplies(regType) && !isVacantEntry(p, regType) && !p.isInitialContract && !(parseAmount(p.previousRent) > 0)) {
      return `${label}: 처음 쓴 표준임대차계약이 아니면 직전 임대료(월)를 입력하세요 — 바로 앞 계약보다 5% 넘게 올랐는지 봅니다 (종합부동산세법 시행령 §3①).`;
    }
  }
  const aggParcelsMode = formData.hasAggregateLand && formData.landAggregateMode === "parcels";
  const sepParcelsMode = formData.hasSeparateLand && formData.landSeparateMode === "parcels";
  const baseMissing = (base: string, amount: string) => parseAmount(amount) > 0 && !(parseAmount(base) > 0);
  if (
    !aggParcelsMode &&
    formData.hasAggregateLand &&
    parseAmount(formData.landAggregate.totalOfficialValue) > 0 &&
    baseMissing(formData.landAggregate.propertyTaxBase, formData.landAggregate.propertyTaxAmount)
  )
    return "종합합산 토지: 재산세 부과세액이 있으면 재산세 과세표준을 입력하세요 (종합부동산세법 시행령 §5의3 — 재산세 비율 안분 공제의 분모).";
  if (!sepParcelsMode && formData.hasSeparateLand) {
    for (const l of formData.landSeparate) {
      if (parseAmount(l.publicPrice) > 0 && baseMissing(l.propertyTaxBase, l.propertyTaxAmount))
        return "별도합산 토지: 재산세 부과세액이 있으면 재산세 과세표준을 입력하세요 (종합부동산세법 시행령 §5의3 — 재산세 비율 안분 공제의 분모).";
    }
  }
  return null;
}

// 임대주택 합산배제 유형 (rentalInfo 필드 구성에 사용)
const RENTAL_TYPES = new Set([
  "private_construction_rental",
  "private_purchase_rental_long",
  "private_purchase_rental_short",
  "public_support_construction_rental",
  "public_support_purchase_rental",
  "public_construction_rental",
  "public_purchase_rental",
  "existing_rental",
  "private_short_term_rental_6y_construction",
  "private_short_term_rental_6y_purchase",
  "unsold_purchase_rental",
  "vacant_construction_rental",
  "reit_purchase_rental",
  "public_conversion_pending_rental",
]);

/** 임대주택 합산배제 유형인가(시행령 §3) — ⑤ 첫 드롭다운 선택 시 임대등록 유형 동기화에 쓴다 */
export function isRentalExclusionType(exclusionType: string): boolean {
  return RENTAL_TYPES.has(exclusionType);
}

/**
 * 폐기된 합산배제 유형 키 — #464(2026-07-02)가 공공지원을 건설·매입으로 나눴는데 화면 선택지에 옛 키가 남아
 * 고르면 계산이 400이었다. 세션·이력에 남은 값은 건설/매입을 알 수 없어 자동으로 바꾸지 않고 ⑧에서 다시 고르게 한다.
 */
const RETIRED_EXCLUSION_TYPES = new Set(["public_support_rental"]);

// 기타 합산배제 유형 (otherInfo 필드 구성에 사용)
// 유형 → 묻는 칸의 단일 소스는 comprehensive-other-exclusion.ts(`otherExclusionKind`). 종전엔 3종만 보내 나머지 4종은 otherInfo가 없어
// 요건을 갖췄다고 답해도 늘 「합산배제 미신청」으로 나왔다.

// store의 exclusionType → validator의 registrationType 매핑
// (임대주택 합산배제 신청 시 UI 선택값을 API 검증 스키마 값으로 변환)
// export: PropertyListInput onChange 자동매칭에서 재사용 (단일 출처 — UI 설계 §3)
// 세무서 사업자등록일 칸 술어는 comprehensive-rental-business-reg.ts(1·2호 단서 + 9.30. 기한 · T-13) — 하위호환 re-export
export { asksBusinessRegistrationDate } from "./comprehensive-rental-business-reg";
// 30호·사용승인일 칸 술어는 가격 상한 술어 파일로 옮겼다(기준 공시가격 칸과 같은 상한 · 순환 import 회피) — 하위호환 re-export
export { asksThirtyPlusUnits, asksUsageApprovalDate } from "./comprehensive-rental-price-basis";

export function toRegistrationType(exclusionType: string): string {
  const map: Record<string, string> = {
    private_construction_rental:        "private_construction",
    private_purchase_rental_long:       "private_purchase_long",
    private_purchase_rental_short:      "private_purchase_short",
    public_support_construction_rental: "public_support_construction",
    public_support_purchase_rental:     "public_support_purchase",
    public_construction_rental:         "public_construction",
    public_purchase_rental:             "public_purchase",
    existing_rental:                    "existing_rental",
    private_short_term_rental_6y_construction: "private_short_term_6y_construction",
    private_short_term_rental_6y_purchase:     "private_short_term_6y_purchase",
    unsold_purchase_rental:                    "unsold_purchase",
    vacant_construction_rental:                "vacant_construction",
    reit_purchase_rental:                      "reit_purchase",
    public_conversion_pending_rental:          "public_conversion_pending",
  };
  return map[exclusionType] ?? "private_purchase_long";
}

export async function callComprehensiveApi(
  inputFormData: ComprehensiveFormData,
): Promise<ComprehensiveTaxResult> {
  // 주택 칸이 모두 비면(공시가격 미입력) 주택 0채로 보낸다 — 토지만 계산하는 흐름에서 처음부터 있던 빈 칸이
  // 0원 주택 1채로 엔진에 가지 않게. 일부만 빈 경우는 ⑧ validateBlankHouseRows가 막는다(Zod는 0원 거부).
  const formData =
    inputFormData.properties.length > 0 && inputFormData.properties.every(isBlankHouseRow)
      ? { ...inputFormData, properties: [] }
      : inputFormData;

  // ④ 법인 여부 파생 — 법인은 §8④ 의제 미적용 (3중 패턴: 엔진 1차·API strip 2차)
  const taxpayerType = formData.taxpayerType ?? "individual";
  const isCorporate = taxpayerType !== "individual";

  // 세부담상한 모드 — "none"(기본, 미적용) | "auto"(직전 공시가격 자동계산).
  //   직전공시(priorAssessedValue)는 auto 모드일 때만 §122 layer-1·§10 layer-2에 전송(단일 입력원).
  const capMode = formData.previousYearCapMode ?? "none";
  // 주택 세부담상한 경과조치(2024~2028) 직전 연도 재산세 — 위젯·validate와 같은 술어(comprehensive-housing-transitional-cap.ts)
  const transitionalCtx = {
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
  };

  const properties = formData.properties.map((p) => {
    // §8④ 유형: 법인 시 strip. "none"은 undefined로 (엔진 기본값과 일치)
    const s84Type =
      !isCorporate && p.section8para4Type && p.section8para4Type !== "none"
        ? p.section8para4Type
        : undefined;
    const base = {
      propertyId: p.id,
      assessedValue: parseAmount(p.assessedValue),
      area: p.area ? parseFloat(p.area) : undefined,
      location: p.location,
      exclusionType: p.exclusionType !== "none" ? p.exclusionType : undefined,
      section8para4Type: s84Type,
      // §8④ 요건 필드 — Zod superRefine이 령 §4의2 요건을 판정한다 (엔진 미사용)
      newHouseAcquisitionDate:
        s84Type === "temporary_two_house" && p.newHouseAcquisitionDate
          ? p.newHouseAcquisitionDate
          : undefined,
      inheritanceOpenDate:
        s84Type === "inherited_house" && p.inheritanceOpenDate
          ? p.inheritanceOpenDate
          : undefined,
      inheritanceShareRatio:
        s84Type === "inherited_house" && p.inheritanceShareRatio
          ? parseFloat(p.inheritanceShareRatio)
          : undefined,
      // ⑬ §8④4호 수도권 지방 저가주택 지역 (령 §4의2③2호 라목) — 수도권일 때만. Zod 검증 전용
      regionalLowPriceMetroArea:
        s84Type === "regional_low_price" && p.location === "metro" && p.regionalLowPriceMetroArea
          ? (p.regionalLowPriceMetroArea as RegionalLowPriceMetroArea)
          : undefined,
      // ⑬ 조특법 의제 2종 — 취득일은 엔진, 나머지는 Zod 검증 (법인은 유형을 보내지 않으므로 함께 뺀다)
      ...(s84Type ? specialActApiFields(p) : {}),
      // ⑬ 세율 주택 수 제외 (령 §4의3③3호 다목·바목) — 유형은 엔진, 요건 칸은 Zod 검증
      ...rateCountApiFields(p),
      // ⑬ T-08: 지자체 조례 재산세 감면율 (0~1). UI 입력 %(0~100) → /100 변환. 미입력·빈 문자열은 undefined
      reductionRate: p.reductionRate ? parseFloat(p.reductionRate) / 100 : undefined,
      // ⑬ 거주 여부 (2027 귀속부터 · 개인 · 합산배제 미신청 주택만)
      residenceStatus: residenceStatusApiValue(p, { ...transitionalCtx, isCorporate }),
      // ⑬ 공유지분율 (0~1). UI 입력 %(0~100) → /100. 미입력·빈 문자열·"100"은 undefined/1 (엔진 ??1=단독)
      ownershipRatio:
        p.ownershipRatio && parseFloat(p.ownershipRatio) !== 100
          ? parseFloat(p.ownershipRatio) / 100
          : undefined,
      // ⑬ 사례6: 건물·부속토지 시가표준액 안분 (당해). 분리 ON + 양 시가표준액 >0 시만 전송(빈값 = strip).
      appurtenantSplit:
        p.appurtenantSplitEnabled &&
        parseAmount(p.landStdValue) > 0 &&
        parseAmount(p.buildingStdValue) > 0
          ? {
              ownedPart:
                p.appurtenantOwnedPart === "building" ? "building" : "land",
              landStandardValue: parseAmount(p.landStdValue),
              buildingStandardValue: parseAmount(p.buildingStdValue),
            }
          : undefined,
      // ⑬ 사례7·8·9: 재산세 부과세액 직접입력 (비율 안분 공제 ⓐ). 빈 문자열 = strip(자동계산).
      propertyTaxAmount: p.propertyTaxAmount
        ? parseAmount(p.propertyTaxAmount)
        : undefined,
      // ⑬ 트랙 A: 다가구주택 층별 면적안분. ON + 유효 행(area>0) 1개 이상 시만 전송. 빈값 = strip.
      floorUnits:
        p.multiFamilyEnabled && p.floorUnits.some((u) => parseDecimal(u.area) > 0)
          ? p.floorUnits
              .filter((u) => parseDecimal(u.area) > 0)
              .map((u, i) => ({
                label: u.label.trim() || `구분${i + 1}`,
                area: parseDecimal(u.area),
              }))
          : undefined,
      // ⑬ 주택 세부담상한 직전 공시가격 (단일 입력원). auto 모드 + >0 시만 전송 → §122 layer-1.
      //   빈값/none 모드 = strip(상한 미적용). 모드가 표시·전송을 일괄 제어(2단계 통합).
      priorAssessedValue:
        capMode === "auto" && parseAmount(p.priorAssessedValue) > 0
          ? parseAmount(p.priorAssessedValue)
          : undefined,
      // ⑬ 주택 세부담상한 경과조치 직전 연도 고지서 재산세(본세). capMode와 무관(엔진 게이트도 무관). 빈칸·술어 불성립 = strip, 0 = 직전 과세 없음
      previousYearHousingBaseTax: previousYearHousingBaseTaxApiValue(p, transitionalCtx),
    };

    // 임대주택 합산배제 상세
    if (RENTAL_TYPES.has(p.exclusionType)) {
      const registrationType = p.rentalRegistrationType || toRegistrationType(p.exclusionType);
      // 9호는 가격·30호 칸을 바탕 유형(공공건설/공공매입)으로 묻는다 — 구분을 모르면 묻지 않는다(⑤와 같은 술어)
      const priceType = priceRegistrationType(p, registrationType) ?? "";
      return {
        ...base,
        rentalInfo: {
          registrationType,
          // 빈 칸을 채우지 않는다 — ⑧ `validateRequiredExclusionAndLandInputs`가 막는다(종전엔
          // `과세연도-01-01`·60㎡로 채워 합산배제가 조용히 적용됐다).
          rentalRegistrationDate: p.rentalRegistrationDate,
          // §3①1호·2호 단서 · 각 호 외의 부분 9.30. 기한(T-13) — ⑤가 묻는 때만(`asksBusinessRegistrationField`)
          businessRegistrationDate: asksBusinessRegistrationField(registrationType, formData.assessmentYear)
            ? p.businessRegistrationDate || undefined
            : undefined,
          // 4·9호(「소유」)는 비어 있을 수 있다 — 그 밖은 ⑧이 막는다
          rentalStartDate: p.rentalStartDate || undefined,
          usageApprovalDate: asksUsageApprovalDate(priceType, formData.assessmentYear, base.assessedValue)
            ? p.usageApprovalDate || undefined
            : undefined,
          assessedValue: base.assessedValue,
          // 가격 판정 기준 공시가격 — ⑤가 묻는 때만(상한 초과 · 대상 유형). 0·빈칸은 보내지 않는다(엔진은 그해 공시가격 + 안내)
          priceBasisValue:
            asksPriceBasisValue(p, registrationType, formData.assessmentYear) && parseAmount(p.priceBasisValue) > 0
              ? parseAmount(p.priceBasisValue)
              : undefined,
          area: parseDecimal(p.area),
          location: p.location,
          // 공실이면 그해 계약이 없다 — 남은 임대료·토글 값을 보내지 않는다(T-12 · ⑤가 칸을 숨긴다)
          previousRent: !isVacantEntry(p, registrationType) && p.previousRent ? parseAmount(p.previousRent) : undefined,
          currentRent: isVacantEntry(p, registrationType) ? 0 : parseAmount(p.currentRent),
          isInitialContract: isVacantEntry(p, registrationType) ? true : p.isInitialContract,
          actualRentalYears: p.actualRentalYears ? parseDecimal(p.actualRentalYears) : undefined,
          // 9호는 말소일을 묻지 않는다(⑤와 같은 술어) — 다른 유형에서 넣어 둔 값이 남아 있어도 보내지 않는다
          registrationRevokedDate: asksRegistrationRevokedDate(registrationType) ? p.registrationRevokedDate || undefined : undefined,
          isEupMyeonArea: p.isEupMyeonArea || undefined,
          isThirtyPlusUnits: asksThirtyPlusUnits(priceType, formData.assessmentYear)
            ? p.isThirtyPlusUnits || undefined
            : undefined,
          // §3①1·3·7·10호 「2호 이상」 — 그 네 호에서만(⑤⑧과 같은 술어)
          qualifyingUnitCount: qualifyingUnitHo(registrationType) ? p.qualifyingUnitCount : undefined,
          // §3①8호 나목·7호 단서 — 묻는 칸만(na8Asks). 조정대상지역은 PNU 자동 판정 또는 직접 입력
          ...rental8NaApiFields(p, na8Context(formData, registrationType)),
          // §3①6호 — 6호일 때만 값이 있다(그 밖 유형은 빈 객체라 위 8호 칸 값을 덮지 않는다)
          ...rental6hoApiFields(p, na8Context(formData, registrationType)),
          // §3①4·5·9호 — 그 호일 때만 값이 있다(4호 사용승인일은 위 칸을 덮어 필수로 보낸다)
          ...rental459hoApiFields(p, registrationType),
          ...rentalVacancyApiFields(p, registrationType),
          ...rentViolationApiFields(p, registrationType, formData.assessmentYear),
          // T-14 의제 다가구 — 적용이면 지자체 날짜를 빼고 구별 값을 보낸다(아니면 빈 객체 · 위 spread를 마지막에 덮는다)
          ...deemedMultiFamilyApiFields(p, registrationType),
        },
      };
    }

    // 기타 합산배제 상세 (시행령 §4)
    if (otherExclusionKind(p.exclusionType)) {
      return { ...base, otherInfo: otherExclusionApiFields(p, formData.assessmentYear) };
    }

    return base;
  });

  // 토지 필지 → 엔진 LandParcelInput 변환 (지분율 % → 0~1, priorMode=auto만 직전 공시지가 전송)
  const aggParcelsMode = formData.hasAggregateLand && formData.landAggregateMode === "parcels";
  const sepParcelsMode = formData.hasSeparateLand && formData.landSeparateMode === "parcels";
  const toParcels = (form: typeof formData.landAggregateParcels, priorAuto: boolean) =>
    form
      .filter((p) => parseDecimal(p.area) > 0 && parseAmount(p.officialPricePerSqm) > 0)
      .map((p) => ({
        parcelId: p.id,
        jurisdiction: p.jurisdiction.trim(),
        name: p.name || undefined,
        area: parseDecimal(p.area),
        shareRatio: (parseDecimal(p.shareRatio) || 100) / 100, // % → 0~1
        officialPricePerSqm: parseAmount(p.officialPricePerSqm),
        priorOfficialPricePerSqm: priorAuto
          ? parseAmount(p.priorOfficialPricePerSqm) || undefined
          : undefined,
      }));

  // 종합합산 토지 — 필지 모드 우선 (집계와 상호배타)
  const landAggregateParcels = aggParcelsMode
    ? toParcels(formData.landAggregateParcels, formData.landAggregatePriorMode === "auto")
    : undefined;
  const landAggregate =
    !aggParcelsMode && formData.hasAggregateLand && parseAmount(formData.landAggregate.totalOfficialValue) > 0
      ? {
          totalOfficialValue: parseAmount(formData.landAggregate.totalOfficialValue),
          propertyTaxBase: parseAmount(formData.landAggregate.propertyTaxBase),
          propertyTaxAmount: parseAmount(formData.landAggregate.propertyTaxAmount),
          previousYearTotalTax: formData.landAggregate.previousYearTotalTax
            ? parseAmount(formData.landAggregate.previousYearTotalTax) || undefined
            : undefined,
        }
      : undefined;
  // 종합합산 필지 모드 + direct 서브모드: 직전 총세액 직접입력
  const landAggregatePreviousYearTotalTax =
    aggParcelsMode && formData.landAggregatePriorMode === "direct" && formData.landAggregate.previousYearTotalTax
      ? parseAmount(formData.landAggregate.previousYearTotalTax) || undefined
      : undefined;

  // 별도합산 토지 — 필지 모드 우선
  const landSeparateParcels = sepParcelsMode
    ? toParcels(formData.landSeparateParcels, formData.landSeparatePriorMode === "auto")
    : undefined;
  const landSeparate =
    !sepParcelsMode && formData.hasSeparateLand && formData.landSeparate.length > 0
      ? formData.landSeparate
          .filter((l) => parseAmount(l.publicPrice) > 0)
          .map((l) => ({
            landId: l.id,
            publicPrice: parseAmount(l.publicPrice),
            propertyTaxBase: parseAmount(l.propertyTaxBase),
            propertyTaxAmount: parseAmount(l.propertyTaxAmount),
          }))
      : undefined;
  // 직전 총세액 직접입력: 필지 모드는 direct 서브모드일 때만, 합계 입력 모드는 「전년도 세액」 칸(종합합산 landAggregate와 같은 방식)
  const landSeparatePreviousYearTotalTax =
    (sepParcelsMode ? formData.landSeparatePriorMode === "direct" : landSeparate !== undefined) &&
    formData.landSeparatePreviousYearTotalTax
      ? parseAmount(formData.landSeparatePreviousYearTotalTax) || undefined
      : undefined;

  // ⑬ 직전연도 주택별 공시 (재산세 주택별 합산용) — 직전 공시 단일 입력원(priorAssessedValue).
  //   auto 모드 + 전 주택 입력 시 priorHouseValues 파생, 합산을 assessedValue로(단일 원천).
  //   미입력/none은 undefined → 엔진 [assessedValue] fallback. 혼재 차단은 ⑧ validation(전 주택 필수).
  const priorAssessedVals = formData.properties.map(
    (p) => parseAmount(p.priorAssessedValue) || 0,
  );
  const allPriorAssessed =
    priorAssessedVals.length > 0 && priorAssessedVals.every((v) => v > 0);
  const priorHouseValues =
    capMode === "auto" && allPriorAssessed ? priorAssessedVals : undefined;
  const priorSum =
    priorHouseValues && priorHouseValues.length > 0
      ? priorHouseValues.reduce((a, b) => a + b, 0)
      : undefined;
  // ⑬ 직전연도 주택별 감면율·지분율 — priorHouseValues와 동일 순서(properties). 주택별 감면 상이
  //   다주택(사례9 서초 30%·강남 0%) 정확 반영. 미입력 주택 = 감면 0 / 지분 단독(1). %→소수 변환.
  const priorHouseReductionRates =
    capMode === "auto" && allPriorAssessed
      ? formData.properties.map((p) =>
          p.reductionRate ? parseFloat(p.reductionRate) / 100 : 0,
        )
      : undefined;
  const priorHouseOwnershipRatios =
    capMode === "auto" && allPriorAssessed
      ? formData.properties.map((p) =>
          p.ownershipRatio && parseFloat(p.ownershipRatio) !== 100
            ? parseFloat(p.ownershipRatio) / 100
            : 1,
        )
      : undefined;

  // ⑬ 직전 §8④ 안분 분자(사례5) — 당해 §8④ 주택 인덱스 ↔ 직전 주택별 공시 매핑 (UI 추가 입력 없음).
  //   filter 전 원본(properties[i].priorAssessedValue) 인덱싱으로 properties[i] 대응 유지.
  const priorRawValues =
    capMode === "auto" && allPriorAssessed
      ? formData.properties.map((p) => p.priorAssessedValue)
      : [];
  const priorS84Sum = formData.properties.reduce((sum, p, i) => {
    // 조특법 의제는 2026까지 세액공제 안분이 없다 — 직전연도 법 기준으로 가른다
    const isS84 = creditApportionApplies(p.section8para4Type, parseInt(formData.assessmentYear) - 1);
    const v = priorRawValues[i] ? parseAmount(priorRawValues[i]) : 0;
    return isS84 ? sum + v : sum;
  }, 0);

  // previousYearAuto: 자동 모드일 때만 구성 (직접 모드는 undefined — 상호배타)
  // 날짜는 문자열 그대로 전송 — route.ts Zod coerceDates가 Date 변환 담당
  const previousYearAuto =
    !isCorporate && capMode === "auto" && priorSum
      ? {
          // 직전 공시 단일 입력원: 주택별 priorAssessedValue 합산(priorSum)을 assessedValue로
          assessedValue: priorSum,
          isOneHouseOwner: formData.previousYearAutoIsOneHouse,
          // ⑬ 직전연도 거주 여부·거주기간 (2028 귀속부터)
          ...priorResidenceApiFields(formData),
          // 생년월일·취득일은 기본정보에서 재사용 (중복 입력 금지)
          birthDate: formData.birthDate || undefined,
          acquisitionDate: formData.acquisitionDate || undefined,
          // ⑬ T-08: 해당연도 감면율·지분율 — 법령 원칙3 (직전연도 자동 계산 시에도 해당연도 적용).
          //   주택별 배열로 전달(아래 priorHouse{ReductionRates,OwnershipRatios}). 단일 collapse 폐지
          //   (사례9처럼 주택별 감면 상이 시 첫 주택값 전체적용 버그 — 주택별 정확 계산).
          // ⑬ 직전연도 다주택 중과 (사례4) — 주택별 공시·감면율·지분율·조정2주택·주택수
          priorHouseValues,
          priorHouseReductionRates,
          priorHouseOwnershipRatios,
          isMultiHouseInAdjustedArea:
            formData.previousYearAutoIsMultiAdjusted || undefined,
          taxableHouseCount: priorHouseValues?.length,
          // ⑬ 직전 §8④ 안분 (사례5) — §9⑦⑨ 고령자 공제 안분 분자 도출용 (자동 도출)
          priorSection8Para4Value: priorS84Sum > 0 ? priorS84Sum : undefined,
          // ⑬ 사례6: 직전 건물·부속토지 시가표준액 안분 — properties[0] 기준(ownershipRatio collapse 패턴),
          //   ★ 직전 시가표준액에서 독립 도출(당해 0.8 ≠ 직전 0.75). 분리 ON + 직전 양 시가표준액 >0 시만.
          appurtenantSplit:
            formData.properties[0]?.appurtenantSplitEnabled &&
            parseAmount(formData.properties[0].priorLandStdValue) > 0 &&
            parseAmount(formData.properties[0].priorBuildingStdValue) > 0
              ? {
                  ownedPart:
                    formData.properties[0].appurtenantOwnedPart === "building"
                      ? "building"
                      : "land",
                  landStandardValue: parseAmount(
                    formData.properties[0].priorLandStdValue,
                  ),
                  buildingStandardValue: parseAmount(
                    formData.properties[0].priorBuildingStdValue,
                  ),
                }
              : undefined,
        }
      : undefined;

  // taxpayerType·isCorporate는 함수 상단에서 파생 (§8④ strip과 공유 — 3중 일치)
  const body = {
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
    taxpayerType,                                         // ⑬ body spread
    // 법인 세부 유형·조건 플래그 (§4의4) — 개인 시 strip (3중 패턴, 엔진 무시가 1차)
    corporateHousingType: isCorporate ? formData.corporateHousingType : undefined,
    corpHoldsOnlyPublicPurposeHousing: isCorporate ? formData.corpHoldsOnlyPublicPurposeHousing : undefined,
    corpHoldsQualifyingRentalHousingOnly: isCorporate ? formData.corpHoldsQualifyingRentalHousingOnly : undefined,
    corpMeetsSocialEnterpriseRequirements: isCorporate ? formData.corpMeetsSocialEnterpriseRequirements : undefined,
    // 법인 시 명시 strip (엔진 무시가 1차 방어, API strip이 2차 — 3중 패턴)
    isOneHouseOwner: isCorporate ? false : formData.isOneHouseOwner,
    // isJointOwnershipSpecialCase: 법인 시 strip — Zod refine이 3차 차단 (상호배타: isOneHouseOwner && isJointOwnershipSpecialCase)
    isJointOwnershipSpecialCase: isCorporate
      ? false
      : (formData.isJointOwnershipSpecialCase ?? false),  // ③ normalize fallback (3중 일치)
    jointApplicantRatio: jointRatioApiValue(formData),
    isSpouseJointSeparate:
      spouseSeparateApplies({ ...transitionalCtx, isCorporate }) && (formData.isSpouseJointSeparate ?? false) ? true : undefined,
    birthDate: isCorporate ? undefined : formData.birthDate || undefined,
    acquisitionDate: isCorporate ? undefined : formData.acquisitionDate || undefined,
    oneHouseResidenceYears: residenceYearsApiValue(formData),
    // 직전 세액 직접입력 제거(§10 분모는 종부세+재산세 합계라 재산세만으론 역산 불가).
    //   엔진은 previousYearAuto(직전 공시→상당액 자동 산출)만 사용. Zod·엔진 호환 위해 키 유지.
    previousYearTotalTax: undefined,
    // 자동 모드 시만 previousYearAuto 전송 (⑬ body spread)
    previousYearAuto,
    properties,
    landAggregate,
    landSeparate,
    // 토지 필지 모드 (⑬ body spread — 집계와 상호배타)
    landAggregateParcels,
    landSeparateParcels,
    landAggregatePreviousYearTotalTax,
    landSeparatePreviousYearTotalTax,
    isMultiHouseInAdjustedArea: formData.isMultiHouseInAdjustedArea,
  };

  const res = await fetch("/api/calc/comprehensive", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const json = await res.json();
  if (!res.ok) {
    const err = json?.error;
    // 위치 보존 issues가 있으면 "주택 N · 항목: 사유"로 펼쳐 표시 (어디서 막혔는지 명시)
    if (Array.isArray(err?.issues) && err.issues.length > 0) {
      throw new Error(
        formatComprehensiveErrors(err.issues, err.message ?? "입력값이 올바르지 않습니다."),
      );
    }
    throw new Error(err?.message ?? "계산 요청 실패");
  }
  return json.data as ComprehensiveTaxResult;
}
