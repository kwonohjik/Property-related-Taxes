/**
 * 주택별 재산세 산출 루프 (종합부동산세 Step 1) — comprehensive-tax.ts에서 동작 불변으로 추출 (800줄 정책).
 *
 * 주택마다 재산세 부과세액(ⓐ 항)을 산출한다. 우선순위:
 *   propertyTaxAmount(고지서 직접입력) > 다가구(floorUnits)·직전공시(priorAssessedValue) 결합 > 다가구 > 직전공시 > 단일 자동.
 * Layer 2 순수 함수 — DB 호출 없음. 경고는 호출측 warnings 배열에 push한다(순서 보존).
 */

import { calculatePropertyTax, oneHouseSpecialLapsedWarning } from "./property-tax";
import { calcMultiFamilyHousingTax } from "./multi-family-housing-tax";
import { buildHousingPropertyTaxWithCap } from "./comprehensive-housing-tax-cap";
import { applyEffectiveFactor, toAppurtenantFraction } from "./comprehensive-tax-helpers";
import { resolveHousingCapRate } from "./property-tax-housing-cap";
import { applyRate } from "./tax-utils";
import { COMPREHENSIVE, PROPERTY_CONST } from "./legal-codes";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { ComprehensiveTaxInput, ComprehensiveTaxResult } from "./types/comprehensive.types";
import type { ExclusionResult } from "./types/comprehensive-exclusion.types";

export interface HousingPropertyTaxLinesContext {
  input: ComprehensiveTaxInput;
  /** propertyId → 합산배제 판정 결과 */
  exclusionMap: Map<string, ExclusionResult>;
  isCorporate: boolean;
  /** 과세기준일 (YYYY-MM-DD) */
  assessmentDateStr: string;
  rates?: TaxRatesMap;
  /** 호출측 경고 배열 (push) */
  warnings: string[];
}

export interface HousingPropertyTaxLinesResult {
  propertyResults: ComprehensiveTaxResult["properties"];
  /** ⓐ: 합산배제 제외 부과세액 합계 (감면후) */
  totalPropertyTaxAmount: number;
  totalAssessedValueFromLoop: number;
  /** 감면후 유효 공시가격 합산 (합산배제 전 전체) */
  effectiveTotalFromLoop: number;
}

export function calcHousingPropertyTaxLines(
  ctx: HousingPropertyTaxLinesContext,
): HousingPropertyTaxLinesResult {
  const { input, exclusionMap, isCorporate, assessmentDateStr, rates, warnings } = ctx;
  // 주택 세부담상한 경과조치(영 부칙 제35352호 제6조①) 적용 귀속연도 — 2024~2028 (법률 제19230호 부칙 제15조)
  const transitionalYear =
    input.assessmentYear >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR &&
    input.assessmentYear <= PROPERTY_CONST.HOUSING_TAX_CAP_EXPIRY_YEAR;
  let transitionalBaseMissingCount = 0; // 직전 본세 빈칸으로 상한을 적용하지 못한 과세 주택 수

  const propertyResults: ComprehensiveTaxResult["properties"] = [];
  let totalPropertyTaxAmount = 0;  // ⓐ: 부과세액 합계 (determinedTax, 감면후)
  let totalAssessedValueFromLoop = 0;
  // A 지점: 감면후 유효 공시가격 합산 (과세표준·②ⓒ 분모용)
  // 합산배제 전 전체 합산 (합산배제 판정 후 Step 2에서 exclusion 차감)
  let effectiveTotalFromLoop = 0;

  for (const prop of input.properties) {
    totalAssessedValueFromLoop += prop.assessedValue;
    const rate = (prop.reductionRate ?? 0);
    const ratio = prop.ownershipRatio;
    // 사례6: 건물·부속토지 시가표준액 비율 안분 분수 (미입력 시 undefined → 비율 1)
    const appurtenant = toAppurtenantFraction(prop.appurtenantSplit);
    // D-1 (A-1 지점): 감면후·지분후·안분후 유효 공시가격 = floor(assessedValue × effectiveFactor(rate, ratio) × 안분)
    // effectiveFactor = ownershipRatio × (1 − reductionRate) × (시가표준액 안분). 기본값: ratio=1(단독), rate=0(감면없음), 안분=1
    // 합산배제 요건 판정은 원공시(assessedValue) 기준 — R-5 분리 유지
    const effectiveAssessedValue = applyEffectiveFactor(prop.assessedValue, rate, ratio, appurtenant);
    effectiveTotalFromLoop += effectiveAssessedValue;

    const exclusionResult = exclusionMap.get(prop.propertyId);
    const isExcluded = exclusionResult?.isExcluded ?? false;

    // §111의2 특례 유효기간(2026 성립분까지) 이후 연도 — 자동 산출 경로(고지서 직접입력 제외)의 1세대 1주택 고지.
    //   calculatePropertyTax가 연도 게이트로 표준세율을 쓰므로 그 사실만 알린다. 1세대 1주택 = 아래 isOneHouseholdForProp와 같은 조건.
    if (prop.propertyTaxAmount === undefined && !isCorporate && input.isOneHouseOwner && input.properties.length === 1) {
      const lapsed = oneHouseSpecialLapsedWarning(input.assessmentYear, prop.assessedValue);
      if (lapsed) warnings.push(lapsed);
    }

    let propTax = 0;
    // D-2 (B 지점): 지분후·감면후·안분후 실부과 재산세 = 비율 안분 공제 ⓐ
    let imposedTax: number;
    // 트랙 A: 다가구 구별 면적안분 echo (floorUnits 입력 시만 — 결과 카드 ⑦)
    let multiFamilyBreakdown: ComprehensiveTaxResult["properties"][number]["multiFamilyBreakdown"];
    // 트랙 B: 주택 세부담상한 echo (priorAssessedValue 입력 시만 — 결과 카드 ⑦)
    let housingTaxCapDetail: ComprehensiveTaxResult["properties"][number]["housingTaxCapDetail"];
    if (prop.propertyTaxAmount !== undefined) {
      // 사례7·8·9: 재산세 부과세액 직접입력. 이미 감면·지분·세부담상한(105/110/130%)·
      // 다가구 면적안분이 반영된 고지서 실부과액 → applyEffectiveFactor 후곱 금지(이중적용 방지).
      // 자동계산 propTax는 산출 생략 (override 경로는 effectiveFactor와 직교).
      imposedTax = prop.propertyTaxAmount;
    } else if (
      prop.floorUnits &&
      prop.floorUnits.length > 0 &&
      prop.priorAssessedValue != null
    ) {
      // R-6 결합 (사례789엔 미발생, 가드): 다가구 Σ를 당해 표준세율로 삼아 §122 세부담상한 적용.
      const isOneHouseholdForProp =
        !isCorporate && input.isOneHouseOwner && input.properties.length === 1;
      const mf = calcMultiFamilyHousingTax(
        prop.assessedValue,
        prop.floorUnits,
        isOneHouseholdForProp,
        assessmentDateStr,
        rates,
      );
      multiFamilyBreakdown = mf.perUnit;
      const cap = buildHousingPropertyTaxWithCap(
        mf.total,
        prop.priorAssessedValue,
        input.assessmentYear,
        prop.assessedValue,
        isOneHouseholdForProp,
        `${input.assessmentYear - 1}-06-01`,
        rates,
        isCorporate,
      );
      propTax = cap.cappedTax;
      imposedTax = applyEffectiveFactor(propTax, rate, ratio, appurtenant);
      housingTaxCapDetail = { ...cap, imposedTax };
    } else if (prop.priorAssessedValue != null) {
      // 트랙 B (사례8·9): 주택 세부담상한 §122 단서. 당해 표준세율(감면전) → min(직전표준 × 105/110/130%)
      //   → 감면·지분 후곱. 시행령 §118 제3호(당해 감면을 직전에도 적용)와 대수적 동일.
      const isOneHouseholdForProp =
        !isCorporate && input.isOneHouseOwner && input.properties.length === 1;
      let curStd = 0;
      try {
        curStd = calculatePropertyTax(
          {
            objectType: "housing",
            publishedPrice: prop.assessedValue,
            isOneHousehold: isOneHouseholdForProp,
            targetDate: assessmentDateStr,
          },
          rates,
        ).determinedTax;
      } catch {
        warnings.push(
          `주택(${prop.propertyId}) 재산세 계산 오류 — 비율 안분 공제에서 제외됩니다.`,
        );
      }
      const cap = buildHousingPropertyTaxWithCap(
        curStd,
        prop.priorAssessedValue,
        input.assessmentYear,
        prop.assessedValue,
        isOneHouseholdForProp,
        `${input.assessmentYear - 1}-06-01`,
        rates,
        isCorporate,
      );
      propTax = cap.cappedTax;
      imposedTax = applyEffectiveFactor(propTax, rate, ratio, appurtenant);
      housingTaxCapDetail = { ...cap, imposedTax };
    } else if (prop.floorUnits && prop.floorUnits.length > 0) {
      // 트랙 A (사례7): 다가구 1동 통합공시를 구별 면적안분 후 누진세율 개별 적용·합산.
      // calculatePropertyTax 단일 경로 재사용 → FMR·누진·주택 세부담상한 패스스루 일치(drift 0).
      const isOneHouseholdForProp =
        !isCorporate && input.isOneHouseOwner && input.properties.length === 1;
      const mf = calcMultiFamilyHousingTax(
        prop.assessedValue,
        prop.floorUnits,
        isOneHouseholdForProp,
        assessmentDateStr,
        rates,
      );
      propTax = mf.total;
      multiFamilyBreakdown = mf.perUnit;
      // 통합공시(100% 지분) 기준 → 지분·감면·시가표준액 안분 후 곱 (단일 경로와 동일)
      imposedTax = applyEffectiveFactor(propTax, rate, ratio, appurtenant);
    } else {
      try {
        const ptResult = calculatePropertyTax(
          {
            objectType: "housing",
            publishedPrice: prop.assessedValue,
            // 재산세 1세대1주택 특례세율은 개인 전용 — 법인은 일반세율
            isOneHousehold: !isCorporate && input.isOneHouseOwner && input.properties.length === 1,
            targetDate: assessmentDateStr,
          },
          rates,
        );
        propTax = ptResult.determinedTax;
      } catch {
        warnings.push(
          `주택(${prop.propertyId}) 재산세 계산 오류 — 비율 안분 공제에서 제외됩니다.`,
        );
      }

      // propTax는 100% 지분 기준 determinedTax — 지분·감면·시가표준액 안분을 후 곱으로 결합
      // (사례6: 100% 재산세 2,970,000 × (토지 8억/전체 10억) = 부과 2,376,000)
      imposedTax = applyEffectiveFactor(propTax, rate, ratio, appurtenant);
    }
    // 주택 세부담상한 경과조치 — 자동 산출(고지서 직접입력 아님) 경로 공통 후처리 (단일·다가구·직전공시 결합 분기 모두).
    //   ⓐ = min(당해 표준세율 재산세에 감면·지분을 먼저 곱한 값, floor(직전 본세 × 상한율)). 직전 본세는 감면·지분 후 고지 금액이라
    //   당해 값도 감면·지분 후로 맞춰 비교한다(기존 트랙 B의 「min 후 후곱」과 곱셈 순서가 다르다).
    let housingTransitionalCap: ComprehensiveTaxResult["properties"][number]["housingTransitionalCap"];
    if (transitionalYear && prop.propertyTaxAmount === undefined) {
      const prevBase = prop.previousYearHousingBaseTax;
      if (prevBase !== undefined && prevBase > 0) {
        // 상한율: 개인 = 종전 §122 단서(당해 공시 3억↓105/6억↓110/6억↑130), 법인 소유 주택 = 본문 150%
        //   (단서가 「법인 소유의 주택은 제외」). 법인은 §9② 전 유형(국세기본법 §13 단체 포함)이 같다.
        const capRate = isCorporate
          ? PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE / 100
          : resolveHousingCapRate(prop.assessedValue);
        const capLimit = applyRate(prevBase, capRate); // floor
        const determinedTax = Math.min(imposedTax, capLimit);
        housingTransitionalCap = {
          applied: true,
          previousYearBaseTax: prevBase,
          capRate,
          capLimit,
          calculatedTax: imposedTax,
          determinedTax,
          legalBasis: COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL,
        };
        imposedTax = determinedTax;
        if (housingTaxCapDetail) housingTaxCapDetail = { ...housingTaxCapDetail, imposedTax };
      } else if (prevBase === undefined && !isExcluded) {
        transitionalBaseMissingCount += 1; // 0 = 직전 과세 없음(신축 등) — 미적용·경고 없음
      }
    }
    // 합산배제 주택은 비율안분 합계에 포함하지 않음
    if (!isExcluded) {
      totalPropertyTaxAmount += imposedTax;
    }

    propertyResults.push({
      propertyId: prop.propertyId,
      assessedValue: prop.assessedValue,
      isExcluded,
      // 감면후 실부과 재산세 — 최상위 totalPropertyTax("재산세 참고", 토지분 ⓐ와 합산)·grandTotal 집계용
      propertyTax: imposedTax,
      ...(prop.propertyTaxAmount !== undefined ? { propertyTaxDirectInput: true } : {}),
      // ② ⓐ 재산세 주택별 산출근거 표시용 echo (감면·지분·감면후 공시 — 계산 무변경)
      reductionRate: rate,
      ownershipRatio: ratio ?? 1,
      effectiveAssessedValue,
      multiFamilyBreakdown,
      housingTaxCapDetail,
      housingTransitionalCap,
    });
  }

  if (transitionalBaseMissingCount > 0) {
    warnings.push(
      `2024년 1월 1일 전에 재산세가 과세된 주택은 2028년 12월 31일까지 종전 지방세법 제122조의 세부담상한` +
        (isCorporate
          ? `(법인 소유 주택은 직전 연도 재산세액 상당액의 ${PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE}%)이 `
          : `(공시가격 3억원 이하 ${PROPERTY_CONST.HOUSING_TAX_CAP_PCT_1}%·6억원 이하 ${PROPERTY_CONST.HOUSING_TAX_CAP_PCT_2}%·6억원 초과 ${PROPERTY_CONST.HOUSING_TAX_CAP_PCT_3}%)이 `) +
        `재산세 부과세액에 적용됩니다(${COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL}①). ` +
        `직전 연도 고지서의 재산세(본세)를 입력하지 않은 주택 ${transitionalBaseMissingCount}채는 이 상한을 적용하지 않았습니다 — 확인 필요. ` +
        `2024년 6월 1일 이후 처음 과세된 신축주택이면 해당하지 않습니다(직전 연도 재산세 0원 입력).`,
    );
  }

  return { propertyResults, totalPropertyTaxAmount, totalAssessedValueFromLoop, effectiveTotalFromLoop };
}
