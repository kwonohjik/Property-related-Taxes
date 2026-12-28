/**
 * 인구감소지역 주택(§75의5④~⑥)·지방 준공 후 미분양 아파트(§33의3④⑤)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 —
 * 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4·§7 · D-8·D-9·D-10·D-11)
 *
 * 카드 노출은 엔진 판정과 같은 축이다 — 취득자·물건·원인은 엔진 `assess*Reduction`의 대상 판정(D-10)과 같고, 시점 게이트는 엔진
 * `acquisition-regional-housing-era.ts` 단일 소스(구간을 여기서 재정의하지 않는다). 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴).
 * 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘). ④가 body 조립 도중 부를 때는 `acquisitionDate`를 넘겨 폼 body 재조립 순환을 피한다.
 * 카드가 켜졌으나 취득일이 판정 범위 밖(`outOfRange`)이면 body·⑧에서 빠지고 화면이 안내만 한다(천재지변 §92 선례).
 * 빈집 §75의6은 철거일·취득일 관계(3년·일몰)가 칸 값에 달려 있어 엔진이 사유로 판정한다 — 화면은 미리보기만 낸다.
 */
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { reductionWholeHouseValue } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import type { FormState } from "@/components/calc/acquisition/shared";
import { ACQUISITION_REGIONAL_CONST as C } from "@/lib/tax-engine/legal-codes";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { classifyPopulationDeclineArea } from "@/lib/tax-engine/data/population-decline-areas";
import { populationDeclineLocationExcluded } from "@/lib/tax-engine/data/population-decline-areas";
import { taxFilteredPopulationDeclineDesignation } from "@/lib/tax-engine/data/population-decline-areas";
import { toSigunguCode } from "@/lib/tax-engine/data/population-decline-areas";
import { resolvePopDeclineRegime } from "@/lib/tax-engine/acquisition-regional-housing-era";
import { resolveRuralHousingRegime } from "@/lib/tax-engine/acquisition-regional-housing-era";
import { resolveUnsoldAptRange } from "@/lib/tax-engine/acquisition-regional-housing-era";
import { resolveVacantHouseRange } from "@/lib/tax-engine/acquisition-regional-housing-era";
import type { PopDeclineRegime } from "@/lib/tax-engine/acquisition-regional-housing-era";
import type { RuralHousingRegime } from "@/lib/tax-engine/acquisition-regional-housing-era";
import type { RegionalOutOfRange } from "@/lib/tax-engine/acquisition-regional-housing-era";
import { differenceInCalendarDays } from "@/lib/tax-engine/utc-date";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { round2 } from "@/lib/tax-engine/area-utils";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { formWholeHouseShare } from "@/lib/calc/acquisition-tax-base-fields";

const POP_CAUSES = ["purchase", "auction", "exchange", "new_construction"];
const RURAL_CAUSES = ["new_construction", "extension", "reconstruction"];
const VACANT_ACQUIRERS: readonly string[] = ["individual", "corporation", "nonprofit"];

/** 조례 추가 경감율 입력(%) 상한 — 법정 범위 0~25% */
export const ORDINANCE_MAX_PERCENT = C.ORDINANCE_MAX * 100;

/** 주소검색 PNU(19자리) 앞 5자리 = 시군구 코드. 숫자 5자리 이상이 아니면 "" */
export function regionCodeFromPnu(pnu: string | undefined): string {
  return pnu && /^\d{5,}/.test(pnu) ? pnu.slice(0, 5) : "";
}

/** 주소 검색으로 정한 소재지 시군구 코드가 있는가 — Zod(`^\d{5,10}$`)와 같은 형식. 있으면 §75의5·§33의3 카드의 「소재지 시·군·구」 칸을 감춘다 */
export const hasSearchedRegionCode = (form: Pick<FormState, "regionCode">): boolean => /^\d{5,10}$/.test(form.regionCode.trim());

/** 시군구 목록(행정안전부 표준 5자리)에 있는 코드인가 — 직접 고른 칸의 저장본 이상값은 없는 것으로 본다 */
export const isListedSigunguCode = (code: string): boolean => /^\d{5}$/.test(code) && lookupSigungu(code) !== undefined;

/**
 * ④ body · ⑤ 판정 줄 · ⑧ 공통 소재지 코드 — 주소 검색 코드가 우선하고, 없으면(주소 직접 입력) 카드에서 고른 시군구 코드.
 * 둘 다 없으면 "" (⑧이 막는다).
 */
export function effectiveRegionCode(form: Pick<FormState, "regionCode" | "regionCodeManual">): string {
  if (hasSearchedRegionCode(form)) return form.regionCode.trim();
  const manual = form.regionCodeManual.trim();
  return isListedSigunguCode(manual) ? manual : "";
}

/** 소재지 시군구 코드가 있는가 — 주소 검색 코드 또는 카드에서 고른 코드 */
export const hasRegionCode = (form: Pick<FormState, "regionCode" | "regionCodeManual">): boolean => effectiveRegionCode(form) !== "";

/** 조례율 입력(%) → 엔진 비율(0~0.25). 토글이 꺼졌거나 비었거나 범위 밖(0~25)이면 undefined */
export function ordinanceRateOf(on: boolean, percent: string): number | undefined {
  if (!on || !percent.trim()) return undefined;
  const n = parseFloat(percent);
  if (!Number.isFinite(n) || n < 0 || n > ORDINANCE_MAX_PERCENT) return undefined;
  return Number((n / 100).toFixed(6));
}

/** 조례 칸이 켜졌는데 율이 비었거나 0~25% 밖인가 — ⑧의 기준 */
export function ordinanceRateInvalid(on: boolean, percent: string): boolean {
  return on && ordinanceRateOf(on, percent) === undefined;
}

const dateOf = (form: FormState, acquisitionDate?: string) =>
  acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
const individualHousing = (form: FormState) => form.acquiredBy === "individual" && form.propertyType === "housing";

// ─── §75의5 ───

export interface PopDeclineFlags {
  acquisitionDate: string;
  regime: PopDeclineRegime;
  /** 카드 노출 — 개인 · 주택 · 유상(매매·공매·경매·교환) 또는 신축 */
  visible: boolean;
  /** 카드 켬 + 취득일이 판정 범위(2025.1.1.~2028.12.31.) 안 — 칸·body·⑧의 기준 */
  on: boolean;
  outOfRange: boolean;
  /** 1가구 1주택일 때만 — 기존 주택이 같은 시·군·구인가 */
  existingSame: boolean;
}

export function popDeclineFlags(form: FormState, acquisitionDate?: string): PopDeclineFlags {
  const date = dateOf(form, acquisitionDate);
  const regime = resolvePopDeclineRegime(date);
  const visible = individualHousing(form) && POP_CAUSES.includes(form.acquisitionCause);
  const outOfRange = visible && form.isPopDeclineReduction && !!regime.outOfRange;
  const on = visible && form.isPopDeclineReduction && !regime.outOfRange;
  return { acquisitionDate: date, regime, visible, on, outOfRange, existingSame: on && form.popDeclineHousehold === "one_house" };
}

/** 소재지 판정 한 줄 — 주소가 없으면 안내, 있으면 취득일 기준 지역·가액 한도. store에 쓰지 않는 표시용 */
export function popDeclineAreaLine(form: FormState, date: string, regime: PopDeclineRegime): string {
  const sgg = toSigunguCode(effectiveRegionCode(form));
  if (sgg === null) return "주소를 검색하거나 위 「소재지 시·군·구」를 고르면 판정합니다";
  const area = classifyPopulationDeclineArea(sgg, date);
  // 엔진과 같은 술어 — 지정 고시엔 있으나 수도권·광역시로 빠진 곳(AF-18)
  const filtered = area.kind === null ? taxFilteredPopulationDeclineDesignation(sgg, date) : null;
  const kind = area.kind ?? filtered?.kind ?? null;
  if (kind === null) return `해당 지역 아님 — 소재지(시군구 코드 ${sgg})는 취득일 기준 인구감소지역·인구감소관심지역이 아닙니다`;
  // 2025년에는 관심지역 지정 고시가 없다(첫 관심지역 고시 2026.1.1. 시행) — 엔진 사유와 같은 판정(AF-17 보완)
  if (kind === "interest" && !regime.clause4) return `해당 지역 아님 — 소재지(시군구 코드 ${sgg})는 취득일 기준 인구감소지역이 아닙니다 (2025년 취득분은 인구감소지역만 대상)`;
  const excluded = filtered?.excluded ?? populationDeclineLocationExcluded(sgg, kind, date);
  const name = kind === "decline" ? "인구감소지역" : "인구감소관심지역";
  if (excluded === "capital") return `${name}으로 지정됐지만 수도권${kind === "decline" ? "(접경지역 제외)" : ""} 소재라 대상이 아닙니다 (시군구 코드 ${sgg})`;
  if (excluded === "metro_district") return `${name}으로 지정됐지만 광역시${kind === "decline" ? "(군 지역 제외)" : ""} 소재라 대상이 아닙니다 (시군구 코드 ${sgg})`;
  const capital = isCapitalAreaByRegionCode(sgg) === true;
  const cap = regime.clause4 && kind === "decline" && !capital ? C.POP_PRICE_CAP_NON_CAPITAL_DECLINE : C.POP_PRICE_CAP;
  return `${name}${capital ? "(수도권 접경)" : "(수도권 밖)"} · 가액 한도 ${cap / 100_000_000}억원 (시군구 코드 ${sgg})`;
}

// ─── §33의3④ ───

export interface UnsoldAptFlags {
  acquisitionDate: string;
  range: RegionalOutOfRange | undefined;
  /** 카드 노출 — 개인 · 주택 · 매매(분양) */
  visible: boolean;
  /** 카드 켬 + 취득일이 2025.12.31.~2026.12.31. 안 */
  on: boolean;
  outOfRange: boolean;
}

export function unsoldAptFlags(form: FormState, acquisitionDate?: string): UnsoldAptFlags {
  const date = dateOf(form, acquisitionDate);
  const range = resolveUnsoldAptRange(date);
  const visible = individualHousing(form) && form.acquisitionCause === "purchase";
  return {
    acquisitionDate: date, range, visible,
    on: visible && form.isUnsoldAptReduction && !range,
    outOfRange: visible && form.isUnsoldAptReduction && !!range,
  };
}

/** 미분양 소재지·면적·가액 대조 줄 — 「수도권 외」·85㎡ 이하·6억원 이하 */
export function unsoldAptCheckLines(form: FormState): string[] {
  const lines: string[] = [];
  const sgg = toSigunguCode(effectiveRegionCode(form));
  const capital = sgg === null ? null : isCapitalAreaByRegionCode(sgg);
  lines.push(capital === null ? "소재지: 주소를 검색하거나 위 「소재지 시·군·구」를 고르면 수도권 여부를 판정합니다" : capital ? `소재지: 수도권 — 수도권 외의 지역만 대상이라 해당하지 않습니다 (시군구 코드 ${sgg})` : `소재지: 수도권 외 (시군구 코드 ${sgg})`);
  const area = parseFloat(form.areaSqm);
  lines.push(Number.isFinite(area) && area > 0 ? `전용면적: ${area}㎡ — 85㎡ 이하 ${round2(area) <= C.UNSOLD_MAX_AREA_SQM ? "충족" : "초과"}` : "전용면적: 1단계 입력 전 — 85㎡ 이하 요건을 대조합니다");
  const base = formKnownEngineTaxBase(form);
  if (base === undefined) {
    lines.push("취득 당시의 가액: 계산할 때 정해지는 과세표준 — 6억원 이하 요건을 대조합니다");
  } else {
    // 공동명의는 엔진처럼 주택 전체 가액(지분 가액 ÷ 지분율 — 조세심판원 2025지2487 유추)으로 대조한다(AF-23)
    const share = formWholeHouseShare(form);
    const whole = reductionWholeHouseValue(base, share);
    const won = (n: number) => n.toLocaleString("ko-KR");
    const shown = whole === base
      ? `${won(base)}원`
      : typeof share === "object"
        ? `전체 주택 가액 ${won(whole)}원(부속토지 취득가액 ${won(base)}원을 시가표준액 비율로 환산)`
        : `주택 전체 가액 ${won(whole)}원(지분 가액 ${won(base)}원 ÷ 지분율 ${share})`;
    lines.push(`취득 당시의 가액: ${shown} — 6억원 이하 ${whole <= C.UNSOLD_PRICE_CAP ? "충족" : "초과"}`);
  }
  return lines;
}

// ─── §16 ───

export interface RuralHousingFlags {
  acquisitionDate: string;
  regime: RuralHousingRegime;
  /** 카드 노출 — 개인 · 주택 · 신축·증축·개축 */
  visible: boolean;
  /** 카드 켬 + 취득일이 2019.1.1.~2027.12.31. 안 */
  on: boolean;
  outOfRange: boolean;
  /** 증축 — 기존 연면적 칸 */
  existingArea: boolean;
  /** 과밀억제권역 「예」 — 1년 거주 칸 */
  resided1Year: boolean;
  /** 2019.1.1.~2021.12.31. 취득 — 취득일 현재 해당 시·군·구 거주 칸 */
  residentAtAcq: boolean;
}

export function ruralHousingFlags(form: FormState, acquisitionDate?: string): RuralHousingFlags {
  const date = dateOf(form, acquisitionDate);
  const regime = resolveRuralHousingRegime(date);
  const visible = individualHousing(form) && RURAL_CAUSES.includes(form.acquisitionCause);
  const on = visible && form.isRuralHousingReduction && !regime.outOfRange;
  return {
    acquisitionDate: date, regime, visible, on,
    outOfRange: visible && form.isRuralHousingReduction && !!regime.outOfRange,
    existingArea: on && form.acquisitionCause === "extension",
    resided1Year: on && form.ruralHousingOvercrowded === "yes",
    residentAtAcq: on && regime.residentRequired,
  };
}

/** §16 연면적 150㎡ 대조 줄 — 카드의 연면적 칸 기준(1단계 면적은 농특세용 주거전용면적). 증축은 새로 증축한 연면적 + 기존 연면적 합산 */
export function ruralAreaLine(form: FormState): string {
  const area = parseFloat(form.ruralHousingGrossArea);
  if (!(area > 0)) return "연면적: 위 연면적 칸 입력 전 — 150㎡ 이하 요건을 대조합니다";
  if (form.acquisitionCause === "extension") {
    const existing = parseFloat(form.ruralHousingExistingArea);
    if (!(existing >= 0)) return `연면적: 새로 증축한 ${area}㎡ — 기존 연면적을 입력하면 합계를 150㎡와 대조합니다`;
    const total = round2(existing + area);
    return `연면적: 기존 ${existing}㎡ + 새로 증축한 ${area}㎡ = ${total}㎡ — 150㎡ 이하 ${total <= C.RURAL_MAX_AREA_SQM ? "충족" : "초과"}`;
  }
  return `연면적: ${area}㎡ — 150㎡ 이하 ${round2(area) <= C.RURAL_MAX_AREA_SQM ? "충족" : "초과"}`;
}

// ─── §75의6 ───

export interface VacantHouseFlags {
  acquisitionDate: string;
  /** 카드 노출 — 개인·법인·비영리법인(§75의6①은 취득자 제한 문언 없음 · 국가 등은 §9① 비과세) · 주택·건물 · 신축 */
  visible: boolean;
  /** 카드 켬 — 철거일·취득일 관계는 엔진이 사유로 판정한다 */
  on: boolean;
  /** 공동주택·오피스텔 「예」 — 모든 세대 빈집 칸 */
  allUnits: boolean;
}

export function vacantHouseFlags(form: FormState, acquisitionDate?: string): VacantHouseFlags {
  const date = dateOf(form, acquisitionDate);
  // §75의6①은 취득자를 가리지 않는다(엔진도 취득자를 보지 않는다 · AF-24) — 국가·지자체 등은 지방세법 §9① 비과세라 카드가 필요 없다
  const visible = VACANT_ACQUIRERS.includes(form.acquiredBy)
    && (form.propertyType === "housing" || form.propertyType === "building")
    && form.acquisitionCause === "new_construction";
  const on = visible && form.isVacantHouseReduction;
  return { acquisitionDate: date, visible, on, allUnits: on && form.vacantHouseMultiUnit === "yes" };
}

/** 철거일 미리보기 한 줄 — 철거일이 달력에 없거나 취득일(위 단계)이 비면 undefined */
export function vacantPeriodPreview(form: FormState): string | undefined {
  const demolish = form.vacantHouseDemolishDate.trim();
  const acq = formAcquisitionDateAnyProperty(form);
  if (!acq || !isRealIsoDate(demolish)) return undefined;
  const { failure, periodEnd } = resolveVacantHouseRange(demolish, acq);
  const n = differenceInCalendarDays(parseISO(acq), parseISO(demolish));
  if (failure === "demolished_before_start") return `철거일(${demolish})이 2026.1.1. 전입니다 — 시행 이후 철거된 빈집부터 대상입니다`;
  if (failure === "acquired_before_demolition") return `취득일(${acq})이 철거일(${demolish}) 전입니다 — 철거 뒤 신축하여 취득해야 합니다`;
  if (failure === "after_three_years") return `기간 밖 — 철거일부터 ${n}일, 3년(${periodEnd}까지)을 넘었습니다`;
  if (failure === "sunset") return `감면 기한(2028.12.31.) 뒤 취득입니다 — 철거일부터 ${n}일`;
  return `철거일부터 ${n}일 — 3년 이내(${periodEnd}까지)`;
}

/** 켜져 있는(카드가 보이는) 이 네 감면의 이름 — §180 안내 배너용. 표시만 하고 계산에는 쓰지 않는다 */
export function localReductionNames(form: FormState): string[] {
  const names: string[] = [];
  if (popDeclineFlags(form).visible && form.isPopDeclineReduction) names.push("인구감소지역 주택");
  if (unsoldAptFlags(form).visible && form.isUnsoldAptReduction) names.push("지방 미분양 아파트");
  if (ruralHousingFlags(form).visible && form.isRuralHousingReduction) names.push("농어촌 주택개량");
  if (vacantHouseFlags(form).visible && form.isVacantHouseReduction) names.push("빈집 정비");
  return names;
}
