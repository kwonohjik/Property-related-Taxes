/**
 * 종합부동산세 세율 적용 주택 수 제외 — 시행령 §4의3③3호 다목·바목 요건 판정 (단일 소스)
 *
 * 화면 ⑧(`validateRateCountExclusions`)과 Zod(`comprehensiveTaxInputSchema` superRefine)가 같이 쓴다.
 * 엔진은 지정(`rateCountExclusionType`)만 보고 세율 주택 수에서 뺀다(`rateCountExcludedCount`).
 * 집행기준 9-4의3-7 ④·⑦·⑧.
 *
 * 연혁 (KoreanLaw 실독, 2026-12-16):
 *   - 다목(무허가·무권원 부속토지): 2022.9.23. 개정, 부칙 §2 — 2022 귀속부터.
 *   - 바목1)2)(소형 신축·준공 후 미분양): 2024.2.29. 개정, 부칙 §3 — 2024 귀속부터.
 *     2) 취득 기간 끝은 2025.12.31.(2024.2.29. 본) → 2026.12.31.(2025.11.28.) → 2027.12.31.(현행).
 *     과세기준일 전 취득만 의미가 있어, 귀속연도마다 그때 본의 기간 안에 든다 — 현행 끝(2027.12.31.)으로 판정한다.
 *     2) 취득가액 6억 → 7억: 2026.2.27. 개정, 부칙 §4 — 2026.2.27. 이후 취득분부터.
 *   - 바목3)4)(인구감소·인구감소관심지역): 2026.2.27. 개정, 부칙 §5 — 2026 귀속부터, 2026.1.1. 이후 취득.
 *   - 칙 §4의8: 바목1)마)·2)라) 요건(사업주체·분양사업자에게서 최초 계약, 입주 사실 없음, 미분양 확인 등).
 *
 * 법령이 정하지만 계산기가 확인할 수 없는 사실(아파트 여부·칙 §4의8 요건·인구감소지역 소재·같은 시·군·구 여부·
 * 무허가·무권원)은 유형별 확인 칸 하나(`declared`)로 받는다 — 체크하지 않으면 불성립(혜택을 주지 않음).
 */
import { section8Ref } from "./comprehensive-section8-number";
import type { RateCountExclusionType } from "./types/comprehensive.types";

export interface RateCountRequirementInput {
  rateCountExclusionType?: string;
  section8para4Type?: string;
  /** 과세기준일 현재 주택 전체 공시가격(원) */
  assessedValue: number;
  location?: "metro" | "non_metro";
  /** 전용면적(㎡) */
  area?: number;
  acquisitionDate?: string;
  /** 취득가액(원) — 바목1)2) */
  acquisitionPrice?: number;
  /** 준공일 — 바목1) */
  completionDate?: string;
  /** 취득일 현재 주택·딸린 토지 기준시가 합계(원) — 바목3)4) */
  acquisitionStdPrice?: number;
  /** 확인할 수 없는 법정 요건을 모두 갖췄다는 확인 */
  declared?: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_START = "2024-01-10";
const PERIOD_END = "2027-12-31";
const won = (n: number) => `${n / 100_000_000}억원`;

/** 유형별 첫 적용 귀속연도 */
export const RATE_COUNT_FIRST_YEAR: Record<Exclude<RateCountExclusionType, "none">, number> = {
  unlicensed_land: 2022,
  small_new_build: 2024,
  unsold_after_completion: 2024,
  population_decline: 2026,
  population_interest: 2026,
};

const LABEL: Record<Exclude<RateCountExclusionType, "none">, string> = {
  unlicensed_land: "무허가 주택의 부속토지(령 §4의3③3호 다목)",
  small_new_build: "소형 신축주택(령 §4의3③3호 바목1))",
  unsold_after_completion: "준공 후 미분양주택(령 §4의3③3호 바목2))",
  population_decline: "인구감소지역 주택(령 §4의3③3호 바목3))",
  population_interest: "인구감소관심지역 주택(령 §4의3③3호 바목4))",
};

/** 준공 후 미분양 취득가액 기준 — 2026.2.27. 이후 취득분 7억, 그 전 6억 */
export function unsoldPriceLimit(acquisitionDate: string): number {
  return acquisitionDate >= "2026-02-27" ? 700_000_000 : 600_000_000;
}

/**
 * 요건 미충족 사유 (충족·해당 없음이면 null).
 * @param baseDate 과세기준일 YYYY-MM-DD
 */
export function rateCountExclusionIssue(
  p: RateCountRequirementInput,
  assessmentYear: number,
  baseDate: string,
): string | null {
  const kind = (p.rateCountExclusionType ?? "none") as RateCountExclusionType;
  if (kind === "none") return null;
  const label = LABEL[kind];

  const s84 = p.section8para4Type ?? "none";
  if (s84 === "temporary_two_house" || s84 === "inherited_house" || s84 === "regional_low_price") {
    return `${label}은 1세대 1주택 의제(${section8Ref(assessmentYear, "④")}2~4호)로 지정한 주택과 함께 고를 수 없습니다 — 의제 주택은 그 규정으로 주택 수를 따집니다.`;
  }
  const firstYear = RATE_COUNT_FIRST_YEAR[kind];
  if (assessmentYear < firstYear) return `${label}은 ${firstYear} 귀속부터 적용됩니다.`;
  if (p.declared !== true) return `${label}의 요건 확인 칸을 체크해야 합니다 — 확인하지 못하면 주택 수에서 뺄 수 없습니다.`;
  if (kind === "unlicensed_land") return null;

  const acq = p.acquisitionDate;
  if (!acq || !DATE_RE.test(acq)) return `${label}은 취득일을 입력해야 합니다.`;
  if (acq > baseDate) return `취득일(${acq})이 과세기준일(${baseDate}) 뒤입니다.`;

  if (kind === "small_new_build" || kind === "unsold_after_completion") {
    if (acq < PERIOD_START || acq > PERIOD_END) return `${label}은 2024.1.10.~2027.12.31.에 취득한 주택만 해당합니다.`;
    const areaLimit = kind === "small_new_build" ? 60 : 85;
    if (p.area === undefined || !Number.isFinite(p.area) || p.area <= 0) return `${label}은 전용면적을 입력해야 합니다.`;
    if (p.area > areaLimit) return `${label}은 전용면적 ${areaLimit}㎡ 이하여야 합니다.`;
    if (p.acquisitionPrice === undefined || !Number.isFinite(p.acquisitionPrice)) return `${label}은 취득가액을 입력해야 합니다.`;
    if (kind === "small_new_build") {
      const priceLimit = p.location === "metro" ? 600_000_000 : 300_000_000;
      if (p.acquisitionPrice > priceLimit) return `${label}은 취득가액이 ${won(priceLimit)}(수도권 6억·수도권 밖 3억) 이하여야 합니다.`;
      const c = p.completionDate;
      if (!c || !DATE_RE.test(c)) return `${label}은 준공일을 입력해야 합니다.`;
      if (c < PERIOD_START || c > PERIOD_END) return `${label}은 2024.1.10.~2027.12.31.에 준공된 주택만 해당합니다.`;
      return null;
    }
    if (p.location !== "non_metro") return `${label}은 수도권 밖에 있어야 합니다.`;
    const priceLimit = unsoldPriceLimit(acq);
    if (p.acquisitionPrice > priceLimit) return `${label}은 취득가액이 ${won(priceLimit)} 이하여야 합니다(2026.2.27. 이후 취득분 7억, 그 전 6억).`;
    return null;
  }

  // 바목3)4)
  if (acq < "2026-01-01") return `${label}은 2026.1.1. 이후 취득한 주택만 해당합니다.`;
  if (kind === "population_interest" && p.location !== "non_metro") return `${label}은 수도권 밖에 있어야 합니다.`;
  const limit = kind === "population_decline" && p.location === "non_metro" ? 900_000_000 : 400_000_000;
  if (p.acquisitionStdPrice === undefined || !Number.isFinite(p.acquisitionStdPrice)) {
    return `${label}은 취득일 현재 주택·딸린 토지 기준시가 합계를 입력해야 합니다.`;
  }
  if (p.acquisitionStdPrice > limit) return `${label}은 취득일 현재 기준시가 합계가 ${won(limit)} 이하여야 합니다.`;
  if (p.assessedValue > limit) return `${label}은 과세기준일 현재 공시가격이 ${won(limit)} 이하여야 합니다.`;
  return null;
}

/**
 * 엔진 — 세율 주택 수에서 뺄 다목·바목 지정 주택 수.
 * 합산배제 성립 주택(이미 includedCount 밖)과 §8④2~4호 지정 주택(그 규정으로 따로 뺀다 — 이중 차감 방지)은 세지 않는다.
 */
export function rateCountExcludedCount(
  properties: readonly { propertyId: string; rateCountExclusionType?: string; section8para4Type?: string }[],
  aggregationExcludedIds: ReadonlySet<string>,
): number {
  return properties.filter((p) => {
    if ((p.rateCountExclusionType ?? "none") === "none") return false;
    if (aggregationExcludedIds.has(p.propertyId)) return false;
    const s84 = p.section8para4Type ?? "none";
    return s84 !== "temporary_two_house" && s84 !== "inherited_house" && s84 !== "regional_low_price";
  }).length;
}

/** API 본문(Zod 통과 형태)의 주택 → 요건 판정 입력. 화면 ⑧도 ④가 만든 같은 값으로 부른다. */
export function rateCountRequirementInputOf(p: {
  rateCountExclusionType?: string;
  section8para4Type?: string;
  assessedValue: number;
  location?: "metro" | "non_metro";
  area?: number;
  rateCountAcquisitionDate?: string;
  rateCountAcquisitionPrice?: number;
  rateCountCompletionDate?: string;
  rateCountAcquisitionStdPrice?: number;
  rateCountDeclared?: boolean;
}): RateCountRequirementInput {
  return {
    rateCountExclusionType: p.rateCountExclusionType,
    section8para4Type: p.section8para4Type,
    assessedValue: p.assessedValue,
    location: p.location,
    area: p.area,
    acquisitionDate: p.rateCountAcquisitionDate,
    acquisitionPrice: p.rateCountAcquisitionPrice,
    completionDate: p.rateCountCompletionDate,
    acquisitionStdPrice: p.rateCountAcquisitionStdPrice,
    declared: p.rateCountDeclared,
  };
}
