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

/** 도시지역분 상한 대상 물건인가 — ⑧(화면)·⑫(Zod)·엔진이 같이 쓴다(분리과세는 와이어 판정 플래그로 저율 토지를 가른다) */
export function isNonHousingUrbanCapTarget(p: {
  objectType?: string;
  landTaxType?: string;
  separateTaxationItem?: { isFarmland?: boolean; isLivestockFarm?: boolean; isProtectedForest?: boolean };
}): boolean {
  if (p.objectType === "building") return true;
  if (p.objectType !== "land") return false;
  if (p.landTaxType === "comprehensive_aggregate" || p.landTaxType === "separate_aggregate") return true;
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
export const URBAN_AREA_TAX_AGGREGATE_LAND_NOTICE =
  `지목이 전·답·과수원·목장용지·임야이면 도시지역분 대상이 아닙니다(${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호) — 지목 판단 기준(공부상·사실상) 확인 필요.`;

/**
 * 도시지역 토글 + 대상 물건일 때만 도시지역분을 부과한다(calcSurtax 호출 4곳 공용). 토글이 켜졌는데 대상이 아니면 사유를 고지한다 —
 * 화면은 선박·항공기에서 토글을 숨기므로 그 고지는 API 직접 호출·옛 이력 재계산에서만 나온다.
 * 분리과세 저율 토지의 환지처분 공고 단서는 입력이 없어 과세하지 않고 확인 필요로 안내한다(과세를 더하는 사실 미입력).
 */
export function resolveUrbanAreaTaxScope(input: PropertyTaxInput): { applies: boolean; warnings: string[] } {
  if (!(input.isUrbanArea ?? false)) return { applies: false, warnings: [] };
  if (input.objectType === "vessel" || input.objectType === "aircraft") {
    return { applies: false, warnings: [URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE] };
  }
  const applies = isUrbanAreaTaxTarget(input);
  if (input.objectType !== "land") return { applies, warnings: [] };
  if (!applies) return { applies, warnings: [URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE] };
  const aggregate = input.landTaxType === "comprehensive_aggregate" || input.landTaxType === "separate_aggregate";
  return { applies, warnings: aggregate ? [URBAN_AREA_TAX_AGGREGATE_LAND_NOTICE] : [] };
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
