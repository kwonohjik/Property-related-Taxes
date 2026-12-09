/**
 * 재산세 — ⑧(`components/calc/property/shared.ts` validateStep)과 ⑫(`lib/validators/property-input.ts`)가
 * 같이 쓰는 필수 입력 술어. 두 계층이 같은 조건으로 막도록 한 곳에 둔다(3중 패턴).
 */
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { isNonHousingUrbanCapTarget } from "@/lib/tax-engine/property-tax-urban-cap";
import { propertyLandSplitRequiredFor } from "@/lib/tax-engine/property-land-split-tax";
import { resolvePropertyTaxBaseDate } from "@/lib/tax-engine/property-separate-requirements";

/**
 * 도시지역 주택에 본세 세부담상한(법률 제19230호 부칙 제15조 — 종전 「지방세법」 §122 단서)이 적용되면
 * 도시지역분(§112①2호)도 **따로** 상한을 받는다 — 종전 §122 본문 괄호 「제112조제1항 각 호 및 같은 조
 * 제2항에 따른 각각의 세액」, 「지방세법 시행령」 §118 각 호 외의 부분 「… 산출세액 각각에 대하여 …
 * 각각 산출한 세액」. 그 상한의 기준인 직전 연도 도시지역분이 필요하다.
 *
 * @param baseCapApplied 본세 세부담상한 경과조치를 적용하는가(⑧: 토글 ON · ⑫: 직전 본세 > 0)
 */
export function needsPriorUrbanTax(p: {
  isHousing: boolean;
  isUrbanArea: boolean;
  baseCapApplied: boolean;
}): boolean {
  return p.isHousing && p.isUrbanArea && p.baseCapApplied;
}

/**
 * 비주택(건축물·토지 — 분리과세 저율 토지 제외) 도시지역분도 본세와 **각각** 세부담상한 150%를 받는다 — 「지방세법」 §122 괄호
 * 「제112조제1항 각 호 및 같은 조 제2항에 따른 각각의 세액」, 「지방세법 시행령」 §118 「각각 산출한 세액」(2011년도분은
 * 법률 제10221호 부칙 제6조의2①). 직전 본세를 직접 입력(direct)했으면 직전 도시지역분도 필요하다.
 * 요구하지 않는 경우: recompute(엔진이 직전 과세표준 × 1천분의 1.4로 재산정) · 종합합산 이관분이 있는 direct(본세처럼 상한 없음 —
 * 시행령 §118 1호 다목) · 2011년 전 과세분(도시계획세 별도 세목) · 대상 아님(`isNonHousingUrbanCapTarget`).
 * 「입력」은 0원 이상 — 0원은 「직전 연도 도시지역분 없음」으로 받아 엔진이 상한 없이 확인 필요 안내를 낸다(⑧·⑫·④ 같은 기준).
 */
export function needsPriorNonHousingUrbanTax(p: {
  /** `isNonHousingUrbanCapTarget` 결과 */
  isUrbanCapTarget: boolean;
  isUrbanArea: boolean;
  /** 엔진이 recompute로 계산하는가(이 분기에 recompute 경로가 있고 직전 과세표준을 보냄) */
  isRecompute: boolean;
  /** 직전 본세 > 0 (direct) */
  baseCapInput: boolean;
  /** 종합합산 이관분 있음(별도합산·분리과세 선택) */
  transferredFromSeparate: boolean;
  taxYear: number;
}): boolean {
  return (
    p.isUrbanCapTarget &&
    p.isUrbanArea &&
    !p.isRecompute &&
    p.baseCapInput &&
    !p.transferredFromSeparate &&
    p.taxYear >= PROPERTY_CONST.NON_HOUSING_URBAN_TAX_CAP_FROM_YEAR
  );
}

/**
 * 시행령 §111 1호 지목 질문(`urbanExcludedLandCategory`)을 묻는가 — 도시지역 종합합산·별도합산 토지.
 * ④ 전송 = ⑤ Step1 노출 = ⑧ 차단 = ⑫ 400이 이 술어 하나를 쓴다. 도시지역이 아니거나 분리과세면 묻지 않고, 남은 값(stale)은 보내지 않으며 ⑫는 무시한다.
 * 분리과세는 유형 선택으로 저율 토지(제외 지목)를 이미 가르므로 묻지 않는다.
 */
export function needsUrbanLandCategoryAnswer(w: { objectType?: string; landTaxType?: string; isUrbanArea?: boolean }): boolean {
  return (
    w.objectType === "land" &&
    w.isUrbanArea === true &&
    (w.landTaxType === "comprehensive_aggregate" || w.landTaxType === "separate_aggregate")
  );
}

export const URBAN_LAND_CATEGORY_MISSING_MESSAGE =
  "도시지역 종합합산·별도합산 토지는 과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인지 선택하세요(예·아니오·모름).";

type NonHousingUrbanWire = Parameters<typeof propertyLandSplitRequiredFor>[0] & {
  objectType?: string;
  isUrbanArea?: boolean;
  urbanExcludedLandCategory?: string;
  taxCapMode?: "direct" | "recompute";
  previousYearTax?: number;
  previousYearTaxBase?: number;
};

/** 와이어 형태에서 도시지역분 상한 판정 사실을 뽑는다 — 이관분은 엔진과 같은 `propertyLandSplitRequiredFor`, 과세연도는 `targetDate` 앞 4자리(없으면 올해 6.1.) */
function nonHousingUrbanWireFacts(w: NonHousingUrbanWire) {
  const isSplitChoice = w.objectType === "land" && (w.landTaxType === "separate_aggregate" || w.landTaxType === "separated");
  const transferred = isSplitChoice && propertyLandSplitRequiredFor(w).otherComprehensive;
  // 분리과세 단독(한도 안)에는 recompute 경로가 없다(엔진 `property-tax-separated.ts`)
  const recomputeAvailable = !(w.objectType === "land" && w.landTaxType === "separated" && !transferred);
  return {
    isUrbanCapTarget: isNonHousingUrbanCapTarget(w),
    isUrbanArea: w.isUrbanArea === true,
    isRecompute: recomputeAvailable && w.taxCapMode === "recompute" && w.previousYearTaxBase != null,
    baseCapInput: (w.previousYearTax ?? 0) > 0,
    transferredFromSeparate: transferred,
    taxYear: w.targetDate ? parseInt(w.targetDate.slice(0, 4), 10) : resolvePropertyTaxBaseDate().getUTCFullYear(),
  };
}

/**
 * 와이어(요청 본문·Zod 입력) 형태에서 `needsPriorNonHousingUrbanTax`(필수 여부)를 판정한다 — ⑧(요청 본문 미리보기)·⑫(Zod)가 같이 쓴다.
 */
export function needsPriorNonHousingUrbanTaxFor(w: NonHousingUrbanWire): boolean {
  return needsPriorNonHousingUrbanTax(nonHousingUrbanWireFacts(w));
}

/**
 * ④ 전송 술어 — 엔진이 직전 도시지역분을 읽는 경우(상한 대상·도시지역·direct·이관분 없음)면 직전 본세 유무·과세연도와 관계없이 보낸다.
 * 엔진은 직전 본세 없이도 도시지역분만 따로 상한을 걸고(각각), 2011년 전 과세분이면 안내를 낸다 — 화면 칸(Step3)이 보이는 조건과 같다.
 * 필수 여부(직전 본세 > 0·2011년 이후)는 `needsPriorNonHousingUrbanTaxFor`가 따로 판정한다.
 */
export function sendsPriorNonHousingUrbanTaxFor(w: NonHousingUrbanWire): boolean {
  const f = nonHousingUrbanWireFacts(w);
  return f.isUrbanCapTarget && f.isUrbanArea && !f.isRecompute && !f.transferredFromSeparate;
}

export const PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE =
  "도시지역 토지·건축물은 도시지역분에도 본세와 따로 세부담상한(150%)이 적용됩니다 — 전년도 고지서의 '도시지역분' 금액을 직전연도 도시지역분에 입력하세요(직전 연도에 도시지역분이 없었으면 0).";

export type HouseSplitInputKey = "buildingOwner" | "landOwner" | "buildingStdValue" | "landStdValue";

/**
 * 주택 건물·부속토지 소유자 분리(「지방세법」 §107①2호) — 대표 납세의무자 판정과 산출세액 안분에
 * 두 소유자와 두 시가표준액이 모두 필요하다. 하나라도 없으면 엔진은 경고만 남기고 공부상 소유자로
 * 처리한다(안분 없음). 빠진 키를 ⑧ 메시지 순서대로 돌려준다.
 */
export function missingHouseSplitInputs(p: {
  buildingOwner: string | undefined;
  landOwner: string | undefined;
  buildingStdValue: number | null | undefined;
  landStdValue: number | null | undefined;
}): HouseSplitInputKey[] {
  const missing: HouseSplitInputKey[] = [];
  if (!p.buildingOwner?.trim()) missing.push("buildingOwner");
  if (!p.landOwner?.trim()) missing.push("landOwner");
  if (!((p.buildingStdValue ?? 0) > 0)) missing.push("buildingStdValue");
  if (!((p.landStdValue ?? 0) > 0)) missing.push("landStdValue");
  return missing;
}

export const HOUSE_SPLIT_MISSING_MESSAGE: Record<HouseSplitInputKey, string> = {
  buildingOwner: "건물 소유자 성명을 입력하세요.",
  landOwner: "부속토지 소유자 성명을 입력하세요.",
  buildingStdValue: "건축물 시가표준액을 입력하세요 (§107①2호 안분 필수).",
  landStdValue: "부속토지 시가표준액을 입력하세요 (§107①2호 안분 필수).",
};

export const PRIOR_URBAN_TAX_MISSING_MESSAGE =
  "도시지역 주택은 도시지역분 세부담상한 적용을 위해 직전연도 도시지역분을 입력하세요.";
