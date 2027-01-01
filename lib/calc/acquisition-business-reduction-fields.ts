/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 —
 * 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4·§7 · D-6·D-8a·D-10·D-11)
 *
 * 카드 노출은 엔진 판정의 대상 축(취득자·물건·원인 · D-10)과 같고, 시점 게이트는 엔진 `acquisition-business-era.ts` 단일 소스다(구간 재정의 금지).
 * 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴). 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 * ④가 body 조립 도중 부를 때는 `acquisitionDate`를 넘겨 폼 body 재조립 순환을 피한다.
 * 소재지(§58의2)는 카드에서 따로 고른 `knowledgeCenterRegionCode`만 읽는다 — Step0 주소 코드는 읽지 않는다(Q-2).
 * 카드가 켜졌으나 취득일이 판정 범위 밖(`outOfRange`)이면 body·⑧에서 빠지고 화면이 안내만 한다. §58의3은 취득일이 아니라 창업일에 일몰이 걸려 엔진이 사유로 판정한다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { classifyPopulationDeclineArea } from "@/lib/tax-engine/data/population-decline-areas";
import { toSigunguCode } from "@/lib/tax-engine/data/population-decline-areas";
import { resolveKnowledgeCenterRegime } from "@/lib/tax-engine/acquisition-business-era";
import { resolveFactoryRelocRange } from "@/lib/tax-engine/acquisition-business-era";
import { periodEndIso } from "@/lib/tax-engine/acquisition-business-era";
import { startupPeriodEnd } from "@/lib/tax-engine/acquisition-business-era";
import type { BusinessOutOfRange } from "@/lib/tax-engine/acquisition-business-era";
import type { KnowledgeCenterRegime } from "@/lib/tax-engine/acquisition-business-era";
import { STARTUP_CAUSES } from "@/lib/tax-engine/acquisition-startup-reduction";
import { isStartupDeclineArea } from "@/lib/tax-engine/acquisition-startup-region";
import { startupNeedsCongestionAnswer } from "@/lib/tax-engine/acquisition-startup-region";
import { startupRegion2027Applies } from "@/lib/tax-engine/acquisition-startup-region";
import { FACTORY_CAUSES } from "@/lib/tax-engine/acquisition-factory-reloc-reduction";
import { ACQUISITION_BUSINESS_CONST as C } from "@/lib/tax-engine/legal-codes";
import { addDays } from "@/lib/tax-engine/utc-date";
import { format } from "@/lib/tax-engine/utc-date";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { parseISO } from "@/lib/tax-engine/utc-date";

const dateOf = (form: FormState, acquisitionDate?: string) =>
  acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
const bizTaxpayer = (form: FormState) => form.acquiredBy === "individual" || form.acquiredBy === "corporation";
const isBuildingOrLand = (form: FormState) => form.propertyType === "building" || form.propertyType === "land";

/** 저장본 이상값(RA-3 — 문자열 보존)은 미응답으로 읽는다 */
export const answered = (v: string): boolean => v === "yes" || v === "no";

// ─── §58의2 지식산업센터 ───

/** 경로는 원인·물건에서 파생한다(엔진 `assessKnowledgeCenterReduction`과 같은 규칙 · D-10·Q-8) */
export function knowledgeCenterPath(form: Pick<FormState, "propertyType" | "acquisitionCause">): "founder" | "first_buyer" | undefined {
  const cause = form.acquisitionCause;
  if (form.propertyType === "building") {
    if (cause === "new_construction" || cause === "extension") return "founder";
    if (cause === "purchase") return "first_buyer";
  }
  if (form.propertyType === "land" && cause === "purchase") return "founder";
  return undefined;
}

export interface KnowledgeCenterFlags {
  acquisitionDate: string;
  regime: KnowledgeCenterRegime;
  path: "founder" | "first_buyer" | undefined;
  /** 카드 노출 — 개인·법인 · 건축물(신축·증축·매매)·토지(매매) */
  visible: boolean;
  /** 카드 켬 + 취득일이 판정 범위(2017.1.1.~2028.12.31.) 안 */
  on: boolean;
  outOfRange: boolean;
  /** 설립자 중소기업 대상 분양·임대 — 「중소기업 대상」 확인 칸 */
  leaseToSme: boolean;
  /** 설립자 + 취득일 2026.1.1. 이후 — 소재지 시·군·구 칸 */
  region: boolean;
  /** 소재지가 수도권(인구감소지역 제외) — 설립승인일 칸 */
  approvalDate: boolean;
}

/** 소재지 코드로 본 지역 — 수도권·인구감소지역 판정(엔진과 같은 함수) */
export function knowledgeCenterAreaKind(form: Pick<FormState, "knowledgeCenterRegionCode">, date: string): "none" | "capital" | "capital_decline" | "non_capital" {
  const code = form.knowledgeCenterRegionCode.trim();
  const sgg = isListedSigunguCode(code) ? toSigunguCode(code) : null;
  if (sgg === null) return "none";
  if (isCapitalAreaByRegionCode(sgg) !== true) return "non_capital";
  return classifyPopulationDeclineArea(sgg, date).kind === "decline" ? "capital_decline" : "capital";
}

export function knowledgeCenterFlags(form: FormState, acquisitionDate?: string): KnowledgeCenterFlags {
  const date = dateOf(form, acquisitionDate);
  const regime = resolveKnowledgeCenterRegime(date);
  const path = knowledgeCenterPath(form);
  const visible = bizTaxpayer(form) && path !== undefined;
  const outOfRange = visible && form.isKnowledgeCenterReduction && !!regime.outOfRange;
  const on = visible && form.isKnowledgeCenterReduction && !regime.outOfRange;
  const region = on && path === "founder" && regime.capitalTierApplies;
  return {
    acquisitionDate: date, regime, path, visible, on, outOfRange,
    leaseToSme: on && path === "founder" && form.knowledgeCenterPurpose === "lease_sale_to_sme",
    region,
    approvalDate: region && knowledgeCenterAreaKind(form, date) === "capital",
  };
}

/** 소재지 판정 한 줄 — 표시 전용(store에 쓰지 않는다) */
export function knowledgeCenterAreaLine(form: FormState, date: string): string {
  const kind = knowledgeCenterAreaKind(form, date);
  if (kind === "none") return "소재지 시·군·구를 고르면 수도권 여부를 판정합니다";
  if (kind === "non_capital") return "수도권 밖 — 설립자 감면율 35%";
  if (kind === "capital_decline") return "수도권이지만 인구감소지역 — 설립자 감면율 35%";
  return "수도권(인구감소지역 제외) — 설립승인일이 2026.1.1. 이후이면 15%, 그 전이면 35%";
}

// ─── §58의3 창업중소기업 ───

export interface StartupFlags {
  acquisitionDate: string;
  /** 카드 노출 — 개인·법인 · 건축물·토지 · 유상·원시 취득 */
  visible: boolean;
  /** 카드 켬 — 창업일 게이트·기간은 엔진이 사유로 판정한다 */
  on: boolean;
  venture: boolean;
  /** 창업중소기업(§58의3①)만 — 「과밀억제권역 외의 지역에서 창업」 질문. 창업벤처(②)에는 지역 요건이 없다 */
  outsideCongestion: boolean;
  /** 취득일 2027.1.1. 이후 창업중소기업 — 창업지·취득 부동산 시·군·구 칸 */
  regionInputs: boolean;
  /** 취득 부동산이 인구감소지역(①1호 단서 면제) — §177의2 합산 세액 칸 */
  minTaxPrior: boolean;
}

export function startupFlags(form: FormState, acquisitionDate?: string): StartupFlags {
  const date = dateOf(form, acquisitionDate);
  const visible = bizTaxpayer(form) && isBuildingOrLand(form) && STARTUP_CAUSES.includes(form.acquisitionCause);
  const on = visible && form.isStartupReduction;
  const sme = on && form.startupKind === "startup_sme";
  const regionInputs = sme && startupRegion2027Applies(date);
  const property = form.startupPropertyRegionCode.trim();
  return {
    acquisitionDate: date, visible, on,
    venture: on && form.startupKind === "startup_venture",
    outsideCongestion: sme && (!regionInputs || startupNeedsCongestionAnswer(form.startupDate.trim() || undefined)),
    regionInputs,
    minTaxPrior: regionInputs && isListedSigunguCode(property) && isStartupDeclineArea(property, date),
  };
}

/** 취득 기간 미리보기 한 줄 — 표시 전용. 기준일(창업일·벤처는 확인일)이 달력에 없거나 청년 여부가 비면 안내 */
export function startupPeriodPreview(form: FormState, acquisitionDate: string): string | undefined {
  if (!form.startupKind) return undefined;
  const venture = form.startupKind === "startup_venture";
  const base = (venture ? form.ventureConfirmDate : form.startupDate).trim();
  if (!isRealIsoDate(base)) return undefined;
  if (form.startupYouth !== "yes" && form.startupYouth !== "no") return "청년창업 여부를 선택하면 취득 기간 만료일을 계산합니다";
  const youth = form.startupYouth === "yes";
  const end = startupPeriodEnd(base, youth);
  const label = venture ? "벤처기업 확인일" : "창업일";
  const years = youth ? 5 : 4;
  if (acquisitionDate < base) return `취득일(${acquisitionDate})이 ${label}(${base}) 전입니다 — ${label} 전 취득은 감면 대상이 아닙니다`;
  if (acquisitionDate > end) return `기간 밖 — ${label}부터 ${years}년(${end}까지)을 넘었습니다 (취득일 ${acquisitionDate})`;
  return `${label}부터 ${years}년 이내(${end}까지) 취득 — 취득일 ${acquisitionDate}`;
}

// ─── §80 공장 지방 이전 ───

export interface FactoryRelocFlags {
  acquisitionDate: string;
  range: BusinessOutOfRange | undefined;
  /** 카드 노출 — 개인·법인 · 건축물·토지 · 유상·원시 취득 */
  visible: boolean;
  /** 카드 켬 + 취득일이 판정 범위(2022.1.1.~2027.12.31.) 안 */
  on: boolean;
  outOfRange: boolean;
  isLand: boolean;
  /** 토지 — 건축물과 동시에 취득했는지 묻는 칸(규칙 §8②4호) */
  landWithBuilding: boolean;
  /** 토지만 취득(동시 취득 「아니오」) — 착공일 칸 */
  constructionDate: boolean;
  /** 정당한 사유 칸 — 토지·건축물 모두(규칙 §8②4호 단서는 착공·사업 시작 둘 다에 걸린다 · AF-06) */
  justCause: boolean;
  /** 토지만 취득 + 정당한 사유 없음 — 착공일 필수 */
  constructionStart: boolean;
  /** 초과액 「예」 — 가액 기준·합계 네 칸 */
  exceeds: boolean;
}

export function factoryRelocFlags(form: FormState, acquisitionDate?: string): FactoryRelocFlags {
  const date = dateOf(form, acquisitionDate);
  const range = resolveFactoryRelocRange(date);
  const visible = bizTaxpayer(form) && isBuildingOrLand(form) && FACTORY_CAUSES.includes(form.acquisitionCause);
  const on = visible && form.isFactoryRelocReduction && !range;
  const isLand = form.propertyType === "land";
  const landOnly = on && isLand && form.factoryRelocLandWithBuilding === "no";
  return {
    acquisitionDate: date, range, visible, on,
    outOfRange: visible && form.isFactoryRelocReduction && !!range,
    isLand,
    landWithBuilding: on && isLand,
    constructionDate: landOnly,
    justCause: on,
    constructionStart: landOnly && !form.factoryRelocJustCause,
    exceeds: on && form.factoryRelocExceeds === "yes",
  };
}

/**
 * 규칙 §8① 공장 업종 — 취득일(납세의무 성립일)로 시행본이 갈린다(표시 전용 · 엔진은 확인 칸 답만 본다).
 * - 2026.1.1. 이후: 「한국표준산업분류에 따른 제조업과 전기, 가스, 증기 및 공기조절 공급업」(지특칙 부칙 제601호 제2조 — 시행 이후 납세의무 성립분부터)
 * - 그 전: 「「지방세법 시행규칙」 별표 2에서 규정하는 업종」 — 별표 2 1~28호에서 29호 가~아목을 뺀다
 *   (1~24호 제조업은 분류 코드 101~339 열거 — 산업용 기계 및 장비 수리업은 없고 2026.1.1. 개정으로 추가됐다(개정이유))
 *   (29호 단서의 제외 예외는 §78 감면에만 있어 §80에는 그대로 제외). 별표 2는 2022.1.1.~2025.10.31. 시행본 모두 「개정 2021. 9. 7.」 본문으로 같다.
 */
export const FACTORY_RELOC_INDUSTRY_KSIC_FROM = "2026-01-01";

export function factoryRelocIndustryText(acquisitionDate: string): string {
  return acquisitionDate >= FACTORY_RELOC_INDUSTRY_KSIC_FROM
    ? "한국표준산업분류의 제조업 또는 전기·가스·증기 및 공기조절 공급업 공장"
    : "「지방세법 시행규칙」 별표 2의 업종 공장(같은 표 1~24호에 열거된 제조업(산업용 기계 및 장비 수리업은 없음), 전기·가스·증기 및 공기조절 공급업, 수도사업, 비금속광물 광업, 자동차 및 모터사이클 수리업 — 같은 표 29호의 도관 가스업·상수도업·차량 정비·수리업·연탄 제조업·얼음 제조업·등록 신문·뉴스통신 인쇄업·지역난방사업·전기업은 제외 · 2025.12.31. 이전 취득)";
}

/** 시운전 일수 입력 — 비면 undefined(미입력) · 0 이상 정수만 유효 */
export function trialRunDaysOf(v: string): number | undefined {
  const t = v.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  // ⑫ Zod `int()`는 안전 정수만 받는다 — 그 밖의 큰 수는 정수가 아닌 것으로 읽어 ⑧이 막고 ④가 싣지 않는다
  return Number.isSafeInteger(n) ? n : undefined;
}

/** 규칙 §8② 기한 미리보기 한 줄 — 표시 전용. 필요한 날짜가 비어 있으면 undefined */
export function factoryRelocDatePreview(form: FormState, acquisitionDate: string): string | undefined {
  const opStart = form.factoryRelocOldOperationStartDate;
  const opStop = form.factoryRelocOldOperationStopDate;
  const newStart = form.factoryRelocNewBusinessStartDate;
  const parts: string[] = [];
  if (isRealIsoDate(opStart) && (form.factoryRelocOldLeased === "yes" || form.factoryRelocOldLeased === "no")) {
    const leased = form.factoryRelocOldLeased === "yes";
    const end = periodEndIso(opStart, leased ? C.FR_OPERATION_MONTHS_LEASED : C.FR_OPERATION_MONTHS);
    const closed = form.factoryRelocOldClosedDate;
    // AF-07 — 철거·폐쇄일 뒤의 조업일은 모순이라 「충족」으로 보이지 않는다(⑧·엔진이 막는다)
    const stopText = !isRealIsoDate(opStop) ? "조업 중단일을 입력하면 대조합니다"
      : isRealIsoDate(closed) && (opStop > closed || opStart > closed) ? `조업일이 철거·폐쇄일 ${closed} 뒤라 날짜를 확인하세요`
      : opStop >= end ? `중단일 ${opStop}은 이후라 충족` : `중단일 ${opStop}은 이전이라 미충족`;
    parts.push(`계속 조업 ${leased ? "2년(임차)" : "6개월"} 만료일 ${end} — ${stopText}`);
  }
  if (isRealIsoDate(newStart)) {
    const days = trialRunDaysOf(form.factoryRelocTrialRunDays) ?? 0;
    const closeFrom = format(addDays(parseISO(newStart), days), "yyyy-MM-dd");
    parts.push(`철거·폐쇄 기한 ${periodEndIso(closeFrom, C.FR_CLOSE_MONTHS)}까지`);
    const buildEnd = periodEndIso(acquisitionDate, C.FR_CONSTRUCTION_MONTHS);
    // 규칙 §8②4호 — 토지만 취득하면 착공, 건축물·토지와 건축물 동시 취득이면 사업 시작
    const isLand = form.propertyType === "land";
    const what = !isLand || form.factoryRelocLandWithBuilding === "yes" ? "사업 시작" : form.factoryRelocLandWithBuilding === "no" ? "착공" : "착공(토지만 취득)·사업 시작(건축물과 동시 취득)";
    parts.push(`${what} 기한 ${buildEnd}까지`);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** 이번 취득 과세표준 — 이전 후 합계에 포함돼야 하는 값(1단계 입력으로 알 수 있을 때만) */
export const factoryRelocKnownTaxBase = (form: FormState): number | undefined => formKnownEngineTaxBase(form);

/** 켜져 있는(카드가 보이는) 이 세 감면의 이름 — §180 안내 배너용. 표시만 하고 계산에는 쓰지 않는다 */
export function businessReductionNames(form: FormState): string[] {
  const names: string[] = [];
  if (knowledgeCenterFlags(form).visible && form.isKnowledgeCenterReduction) names.push("지식산업센터");
  if (startupFlags(form).visible && form.isStartupReduction) names.push("창업중소기업");
  if (factoryRelocFlags(form).visible && form.isFactoryRelocReduction) names.push("공장 지방 이전");
  return names;
}
