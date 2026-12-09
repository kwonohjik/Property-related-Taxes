/**
 * 비주택 도시지역분(지방세법 §112①2호·②) 세부담상한 — 본세와 **각각** 150%.
 *
 * 지방세법 §122 본문 괄호 「제112조제1항 각 호 및 같은 조 제2항에 따른 각각의 세액을 말한다」,
 * 시행령 §118 각 호 외의 부분 「… 산출세액 각각에 대하여 다음 각 호의 방법에 따라 각각 산출한 세액 또는 산출세액 상당액」.
 * 2011년도분은 법률 제10221호 부칙 제6조의2①이 「각각 구분하여 계산」하고 도시지역분은 종전 2010년도 도시계획세액 상당액을 기준으로 한다.
 *
 * 대상: 건축물·토지(종합합산·별도합산·분리과세). 분리과세 저율 토지(전·답·과수원·목장용지·임야)는 시행령 §111 1호가
 * 도시지역분 대상에서 빼므로 상한 대상이 아니다. 선박·항공기는 §112① 「토지등」이 아니다. 주택은 §122 단서 — 2024~2028
 * 경과조치(부칙 제15조)는 `property-tax-housing-cap.ts`가 따로 처리한다.
 *
 * 직전 연도 도시지역분 상당액:
 *   - direct: 직전 연도에 실제 과세된 도시지역분(시행령 §118 1호 가목 단서·2호 가목 단서) — `previousYearUrbanTax`.
 *     0원 = 직전 연도에 도시지역분이 없었음(적용대상 지역 아님·비과세 등) — 상한 없이 확인 필요 안내만(0 × 150% 상한을 걸 근거 없음)
 *   - recompute: 직전 과세표준 × 1천분의 1.4(시행령 §118 1호 가목 괄호 「법 제110조에 따른 토지 등의 과세표준」·2호 가목 본문).
 *     2011년도분(직전 = 2010년도 도시계획세)도 같은 산식이다 — 구 「지방세법」 §236(과세표준 = 구 §187 재산세 과세표준)·§237①
 *     (법률 제10340호, 2010.6.4. 공포·2010.7.5. 시행, MST 105687 실독: 표준세율 1,000분의 1.5 → 1.4, 부칙 제8조 「이 법 시행 후
 *     최초로 부과ㆍ징수하는 분부터 적용」). 2010년도분 부과 시기(구 §238① 조례)·조례 세율(구 §237②)은 확인 필요로 안내한다.
 *   - 종합합산 이관분이 있는 direct: 과세대상 구분이 직전과 달라져(시행령 §118 1호 다목) 본세처럼 상한 없이 안내만
 */
import { applyRate } from "./tax-utils";
import { PROPERTY } from "./legal-codes";
import { PROPERTY_CONST } from "./legal-codes";
import type { PropertyTaxInput } from "./types/property.types";
import type { PropertyTaxResult } from "./types/property.types";

/**
 * 도시지역분 상한 대상 물건인가 — ⑧(화면)·⑫(Zod)·엔진이 같이 쓴다(분리과세는 와이어 판정 플래그로 저율 토지를 가른다).
 * 종합합산·별도합산 토지는 지목 질문(`urbanExcludedLandCategory` — 과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인가,
 * 시행령 §111 1호)에 「예」면 대상이 아니다. 그 답은 **도시지역(`isUrbanArea === true`)일 때만** 읽는다 — 화면이 도시지역에서만 묻고,
 * 도시지역이 아닌 본문에 남은 답(stale)이 ⑫ `previousYearUrbanTax` 거부를 새로 일으키지 않게 한다(400 회귀 금지).
 * 분리과세 비저율 토지(공장·염전·터미널·주차장·골프장·고급오락장)는 지목 질문을 두지 않는다 — 엔진이 모델링한 항목은 성격상 제외 지목이
 * 아니다. §111 1호 제외 기준은 과세 구분과 관계없는 지목이므로 영 §102⑤류 항목을 더하면 같은 질문이 필요하다.
 */
export function isNonHousingUrbanCapTarget(p: {
  objectType?: string;
  landTaxType?: string;
  separateTaxationItem?: { isFarmland?: boolean; isLivestockFarm?: boolean; isProtectedForest?: boolean };
  isUrbanArea?: boolean;
  urbanExcludedLandCategory?: string;
}): boolean {
  if (p.objectType === "building") return true;
  if (p.objectType !== "land") return false;
  if (p.landTaxType === "comprehensive_aggregate" || p.landTaxType === "separate_aggregate") {
    return !(p.isUrbanArea === true && p.urbanExcludedLandCategory === "yes");
  }
  if (p.landTaxType !== "separated") return false;
  const st = p.separateTaxationItem;
  return !(st?.isFarmland === true || st?.isLivestockFarm === true || st?.isProtectedForest === true);
}

/**
 * 도시지역분(지방세법 §112①2호) 과세 대상 물건인가 — 주택 + 상한 대상 비주택.
 * 두 술어는 같은 근거(§112① 「토지등」·시행령 §111 1호)로 같은 범위를 가른다: 선박·항공기와 분리과세 저율 토지
 * (전·답·과수원·목장용지·임야 — 시행령 §102①2호·3호·②)는 둘 다 제외. 한쪽만 바꾸면 상한과 과세가 어긋난다 —
 * 술어 표 anchor(`urban-area-tax-scope-111.anchor.test.ts`)가 고정한다. 시행령 §111 3호 단서(개발제한구역 주택은
 * 고급주택만)는 입력이 없어 반영하지 않는다.
 */
export function isUrbanAreaTaxTarget(p: Parameters<typeof isNonHousingUrbanCapTarget>[0]): boolean {
  return p.objectType === "housing" || isNonHousingUrbanCapTarget(p);
}

export const URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE =
  `도시지역분은 토지·건축물·주택에만 부과합니다(${PROPERTY.URBAN_AREA_TAX} 제1항) — 선박·항공기는 대상이 아니어서 도시지역분을 계산하지 않았습니다.`;
export const URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE =
  `전·답·과수원·목장용지·임야는 도시지역분 대상 토지에서 제외되어 도시지역분을 계산하지 않았습니다(${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호). ` +
  "다만 「도시개발법」에 따라 환지 방식으로 시행하는 도시개발구역의 토지로서 환지처분의 공고가 된 토지는 지목과 관계없이 도시지역분 대상이 될 수 있습니다" +
  `(${PROPERTY.URBAN_AREA_TAX} 제3항에 따라 과세대상에서 제외되는 토지는 제외) — 확인 필요.`;

/**
 * 시행령 §111·§112③은 2011년분부터다(지방세법 전부개정 — 2011.1.1. 시행). 2010년분까지는 도시계획세(별도 세목)이고
 * 대상 토지 범위는 구 시행령 §195 1호(같은 제외 지목·환지처분 공고 토지 포함 — MST 69236·105542 실독)다.
 */
const isUrbanPlanningTaxEra = (taxYear: number): boolean => taxYear < PROPERTY_CONST.NON_HOUSING_URBAN_TAX_CAP_FROM_YEAR;

/** 제외 지목 근거 조항 — 2011년분부터 시행령 §111 1호, 2010년분까지 구 시행령 §195 1호 */
function urbanLandScopeCitation(taxYear: number): string {
  return `${isUrbanPlanningTaxEra(taxYear) ? PROPERTY.URBAN_PLANNING_TAX_SCOPE_PRE_2011 : PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호`;
}

/** 제외 지목 토지(분리과세 저율 토지·지목 질문 「예」) 고지 — 2011년분부터 `URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE`, 2010년분까지 구 시행령 §195 1호 */
export function urbanLowRateLandNotice(taxYear: number): string {
  if (!isUrbanPlanningTaxEra(taxYear)) return URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE;
  return (
    `전·답·과수원·목장용지·임야는 2010년분까지의 도시계획세 대상 토지에서 제외되어 도시지역분을 계산하지 않았습니다(${urbanLandScopeCitation(taxYear)}). ` +
    "다만 「도시개발법」에 따라 환지 방식으로 시행하는 도시개발구역의 토지로서 환지처분의 공고가 된 토지는 지목과 관계없이 대상이 될 수 있습니다 — 확인 필요."
  );
}

/**
 * 「사실상 지목」 판정 기준 — 과세연도별(⑤ Step1 질문 안내·「모름」 고지 공용).
 * 2022년분부터 지방세법 §106③ 본문(사실상의 현황) + 단서·시행령 §105의2(무허가 이용으로 부담이 낮아지는 경우·일시적 사용은 공부상 지목),
 * 2011~2021년분 구 시행령 §119(사실상 현황, 단서 없음 — 2021.6.1. 시행본 MST 225573 실독),
 * 2010년분까지 구 시행령 §143(재산세의 현황부과 — 그 시기 §119는 「삭제 <1976.12.31>」). §143은 재산세 조문이라 도시계획세 대상 토지
 * (구 시행령 §195 1호 「재산세과세대상토지중」)의 지목 판정에 그대로 쓰이는지는 확인 필요로 안내한다.
 * 지목 구분은 「공간정보의 구축 및 관리 등에 관한 법률 시행령」 §58을 현황에 적용한 것이며(조심2019지2126), 실제 영농 여부와는 다르다
 * (조심2016지0499 — 도시개발구역 안 공부상 전·답, 영농 여부와 무관하게 제외). 성토·야적 등으로 현황이 잡종지가 된 토지는 과세(조심2015지0141).
 */
export function urbanLandCategoryBasisText(taxYear: number): string {
  if (isUrbanPlanningTaxEra(taxYear)) {
    return (
      `공부상 지목과 실제 현황이 다르면 과세기준일 현재 실제 현황으로 판단합니다(${PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2011} — 재산세의 현황부과 조문이어서 ` +
      "도시계획세 대상 토지의 지목 판정에도 같은 기준인지는 확인 필요)."
    );
  }
  if (taxYear < PROPERTY_CONST.ACTUAL_STATUS_TAXATION_FROM_YEAR) {
    return `공부상 지목과 실제 현황이 다르면 과세기준일 현재 실제 현황으로 판단합니다(${PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022}).`;
  }
  return (
    `공부상 지목과 실제 현황이 다르면 과세기준일 현재 실제 현황으로 판단합니다(${PROPERTY.ACTUAL_STATUS_TAXATION} 본문). ` +
    "다만 허가 등을 받아야 하는데 받지 않고 공부와 달리 이용해 실제 현황대로 과세하면 오히려 세 부담이 낮아지는 경우와, " +
    `과세기준일 현재 일시적으로 공부와 달리 쓰는 경우는 공부상 지목으로 판단합니다(같은 항 단서·${PROPERTY.ACTUAL_STATUS_REGISTERED_EXCEPTION}).`
  );
}

/** 지목 질문 「모름」·미입력 — 도시지역분을 계산하고(혜택 불성립) 확인 필요로 고지한다 */
export function urbanLandCategoryUnknownNotice(taxYear: number): string {
  return (
    "과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인지 확인되지 않아 도시지역분을 계산했습니다 — " +
    `해당하면 도시지역분 대상이 아닙니다(${urbanLandScopeCitation(taxYear)}). ${urbanLandCategoryBasisText(taxYear)} 확인 필요.`
  );
}

/**
 * 지방세법 §112③(·④) 도시지역분 과세대상 제외 토지 — 입력 없이 과세연도별로 안내한다(계산 미반영).
 * 2026년분부터 ③1호 「…지형도면의 고시…가 된 후 과세기준일 현재 미집행된 토지」·④(미집행 정의 — 법률 제21308호 부칙 제15조),
 * 2025년분까지 구 ③ 「지형도면이 고시된 공공시설용지」(2012.4.1.·2025.1.1. 시행본 실독). 개발제한구역은 ③2호와 시행규칙 §57 3호
 * (이용시설이 있는 토지만 대상 — 2023.12.29. 개정 전에는 「별장 또는 고급주택」, 이후 「고급주택」을 열거)가 같은 축이다.
 */
export function urbanExclusion1123Notice(taxYear: number): string {
  const publicLand = taxYear >= PROPERTY_CONST.URBAN_EXCLUSION_UNEXECUTED_FROM_YEAR
    ? `도시·군관리계획 결정과 지형도면 고시가 된 후 과세기준일 현재 미집행된 공공시설용 토지(${PROPERTY.URBAN_AREA_TAX} 제3항 제1호·제4항)`
    : `지형도면이 고시된 공공시설용지(${PROPERTY.URBAN_AREA_TAX} 제3항)`;
  return (
    `${publicLand}와 개발제한구역 토지 중 지상건축물·골프장·유원지·그 밖의 이용시설이 없는 토지(같은 조 제3항·${PROPERTY.URBAN_AREA_TAX_LAND_RULE} 제3호)는 ` +
    "도시지역분 대상이 아닙니다 — 이 계산에는 반영하지 않았습니다, 확인 필요."
  );
}

/**
 * 도시지역 토글 + 대상 물건일 때만 도시지역분을 부과한다(calcSurtax 호출 4곳 공용). 토글이 켜졌는데 대상이 아니면 사유를 고지한다 —
 * 화면은 선박·항공기에서 토글을 숨기므로 그 고지는 API 직접 호출·옛 이력 재계산에서만 나온다.
 * 제외 지목(분리과세 저율 토지·종합합산·별도합산 지목 질문 「예」)의 환지처분 공고 단서는 입력이 없어 과세하지 않고 확인 필요로 안내한다(과세를 더하는 사실 미입력).
 * 종합합산·별도합산 지목 질문 「모름」·미입력은 계산 + 확인 필요, 「아니오」는 고지 없음. 대상 토지에는 §112③ 제외 토지 안내를 붙인다.
 */
export function resolveUrbanAreaTaxScope(input: PropertyTaxInput, taxYear: number): { applies: boolean; warnings: string[] } {
  if (!(input.isUrbanArea ?? false)) return { applies: false, warnings: [] };
  if (input.objectType === "vessel" || input.objectType === "aircraft") {
    return { applies: false, warnings: [URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE] };
  }
  const applies = isUrbanAreaTaxTarget(input);
  if (input.objectType !== "land") return { applies, warnings: [] };
  if (!applies) return { applies, warnings: [urbanLowRateLandNotice(taxYear)] };
  const aggregate = input.landTaxType === "comprehensive_aggregate" || input.landTaxType === "separate_aggregate";
  const warnings: string[] = [];
  if (aggregate && input.urbanExcludedLandCategory !== "no") warnings.push(urbanLandCategoryUnknownNotice(taxYear));
  // 2010년 이전 과세분은 도시계획세(별도 세목) 시기라 §112③ 문언을 안내하지 않는다
  if (taxYear >= PROPERTY_CONST.NON_HOUSING_URBAN_TAX_CAP_FROM_YEAR) warnings.push(urbanExclusion1123Notice(taxYear));
  return { applies, warnings };
}

export const NON_HOUSING_URBAN_CAP_MISSING_NOTICE =
  `직전연도 도시지역분이 입력되지 않아 도시지역분에는 세부담상한(${PROPERTY.TAX_CAP} — 본세와 각각 150%)을 적용하지 않았습니다 — 확인 필요.`;
export const NON_HOUSING_URBAN_CAP_RECOMPUTE_NOTICE =
  "도시지역분 세부담상한의 직전 연도 상당액은 직전 과세표준에 1천분의 1.4를 적용해 재산정했습니다(「지방세법 시행령」 제118조). " +
  "조례로 도시지역분 세율을 달리 정한 지역(「지방세법」 제112조 제2항), 직전 연도에 도시지역분 적용대상 지역이 아니었던 경우, " +
  "직전 연도에 실제 과세된 세액이 있어 그 세액이 기준이 되는 경우(같은 조 제1호 가목 단서·제2호 가목 단서)에는 결과가 달라집니다 — 확인 필요.";
export const NON_HOUSING_URBAN_CAP_TRANSFERRED_NOTICE =
  "종합합산으로 넘어간 부분이 있어 직접 입력한 직전연도 도시지역분도 본세와 같이 세부담상한에 쓰지 않았습니다(「지방세법 시행령」 제118조 제1호 다목) — 확인 필요.";
export const NON_HOUSING_URBAN_CAP_2011_NOTICE =
  `2011년 과세분의 도시지역분 세부담상한 기준은 종전 「지방세법」에 따른 2010년도 도시계획세액 상당액입니다(${PROPERTY.TAX_CAP_URBAN_2011} 제1항) — 직전연도 도시지역분 칸의 금액이 그 금액인지 확인 필요.`;
export const NON_HOUSING_URBAN_CAP_2011_RECOMPUTE_NOTICE =
  `2011년 과세분의 도시지역분 세부담상한 기준은 종전 「지방세법」에 따른 2010년도 도시계획세액 상당액입니다(${PROPERTY.TAX_CAP_URBAN_2011} 제1항). ` +
  "2010년도 도시계획세는 재산세 과세표준을 과세표준으로 하고 2010.7.5. 이후 부과분의 표준세율이 1천분의 1.4여서, 직전 과세표준에 1천분의 1.4를 적용해 재산정했습니다. " +
  "2010년도 도시계획세가 그 전에 부과됐거나(당시 표준세율 1천분의 1.5) 조례로 세율을 달리 정한 지역, 실제 부과된 2010년도 도시계획세액이 기준이 되는 경우에는 결과가 달라집니다 — 확인 필요.";
export const NON_HOUSING_URBAN_CAP_ZERO_NOTICE =
  "직전연도 도시지역분을 0원(직전 연도 도시지역분 없음)으로 입력해 도시지역분에는 세부담상한을 적용하지 않았습니다. " +
  `직전 연도에 도시지역분 적용대상 지역이 아니었거나 비과세였던 경우의 직전 연도 상당액 산정 방법(${PROPERTY.TAX_CAP_URBAN_METHOD})은 확인 필요.`;
export const NON_HOUSING_URBAN_CAP_PRE_2011_NOTICE =
  "2010년 이전 과세분은 도시계획세가 재산세와 별도 세목이어서 도시지역분 세부담상한을 계산하지 않았습니다 — 확인 필요.";

export interface NonHousingUrbanCapContext {
  input: PropertyTaxInput;
  taxYear: number;
  /** 이 분기가 calcSurtax에 넘기는 도시지역분 과세표준 */
  urbanTaxBase: number;
  /** 이 분기에 recompute(직전 과세표준) 경로가 있는가 — 분리과세 단독(한도 안)은 없다 */
  recomputeAvailable: boolean;
  /** 종합합산 이관분이 있는가(별도합산 면적 초과·철거 접힘, 분리과세 면적 한도 초과) */
  transferredFromSeparate: boolean;
}

export interface NonHousingUrbanCapOutcome {
  /** calcSurtax 주입용 상한 적용 후 도시지역분 — 상한을 계산하지 않았으면 undefined(산출 그대로) */
  overrideUrbanTax?: number;
  echo?: PropertyTaxResult["nonHousingUrbanCap"];
  warnings: string[];
  legalBasis: string[];
}

export function resolveNonHousingUrbanCap(ctx: NonHousingUrbanCapContext): NonHousingUrbanCapOutcome {
  const { input, taxYear } = ctx;
  const out: NonHousingUrbanCapOutcome = { warnings: [], legalBasis: [] };
  if (!(input.isUrbanArea ?? false) || !isNonHousingUrbanCapTarget(input)) return out;

  const recompute = ctx.recomputeAvailable && input.taxCapMode === "recompute" && input.previousYearTaxBase != null;
  const priorBase = input.previousYearTaxBase ?? 0;
  const priorUrbanInput = input.previousYearUrbanTax ?? 0;
  const priorMainInput = input.previousYearTax ?? 0;

  if (taxYear < PROPERTY_CONST.NON_HOUSING_URBAN_TAX_CAP_FROM_YEAR) {
    if ((recompute ? priorBase : Math.max(priorMainInput, priorUrbanInput)) > 0) {
      out.warnings.push(NON_HOUSING_URBAN_CAP_PRE_2011_NOTICE);
    }
    return out;
  }

  const is2011 = taxYear === PROPERTY_CONST.NON_HOUSING_URBAN_TAX_CAP_FROM_YEAR;
  let priorUrbanTax: number;
  if (recompute) {
    if (!(priorBase > 0)) return out;
    priorUrbanTax = applyRate(priorBase, PROPERTY_CONST.URBAN_AREA_TAX_RATE);
  } else {
    if (ctx.transferredFromSeparate) {
      if (priorUrbanInput > 0) out.warnings.push(NON_HOUSING_URBAN_CAP_TRANSFERRED_NOTICE);
      return out;
    }
    if (input.previousYearUrbanTax === 0) {
      out.warnings.push(NON_HOUSING_URBAN_CAP_ZERO_NOTICE);
      return out;
    }
    if (!(priorUrbanInput > 0)) {
      if (priorMainInput > 0) out.warnings.push(NON_HOUSING_URBAN_CAP_MISSING_NOTICE);
      return out;
    }
    priorUrbanTax = priorUrbanInput;
  }
  if (!(priorUrbanTax > 0)) return out;

  const urbanCalculatedTax = applyRate(ctx.urbanTaxBase, PROPERTY_CONST.URBAN_AREA_TAX_RATE);
  const urbanCapLimit = applyRate(priorUrbanTax, PROPERTY_CONST.TAX_CAP_RATE_LAND);
  const urbanDeterminedTax = Math.min(urbanCalculatedTax, urbanCapLimit);

  out.legalBasis.push(PROPERTY.TAX_CAP, PROPERTY.TAX_CAP_URBAN_METHOD);
  if (is2011) {
    out.warnings.push(recompute ? NON_HOUSING_URBAN_CAP_2011_RECOMPUTE_NOTICE : NON_HOUSING_URBAN_CAP_2011_NOTICE);
    out.legalBasis.push(PROPERTY.TAX_CAP_URBAN_2011);
  } else if (recompute) {
    out.warnings.push(NON_HOUSING_URBAN_CAP_RECOMPUTE_NOTICE);
  }
  out.overrideUrbanTax = urbanDeterminedTax;
  out.echo = {
    mode: recompute ? "recompute" : "direct",
    priorUrbanTax,
    ...(recompute && { priorTaxBase: priorBase }),
    urbanCalculatedTax,
    urbanCapLimit,
    urbanDeterminedTax,
    capped: urbanDeterminedTax < urbanCalculatedTax,
  };
  return out;
}
