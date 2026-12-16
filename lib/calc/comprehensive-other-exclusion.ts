/**
 * 종부령 §4① 사원용주택등(기타 합산배제) 화면 파이프라인의 단일 소스 — 어떤 유형이 어떤 칸을 묻는가.
 * ⑤ 칸 표시(ExclusionInfoInput) · ⑧ 차단(`validateOtherExclusionInputs`) · ④ 전송(`otherExclusionApiFields`)이 모두 `otherExclusionKind`를 쓴다.
 * 판정은 엔진 `lib/tax-engine/comprehensive-exclusion-other.ts`(사원용 1호·미분양 3호·등록문화유산 8호·노인복지 12호)와
 * `validateOtherExclusion`(어린이집 4호). 빈 칸은 ⑧이 막는다(엔진은 「모름」=불성립 + 확인 필요).
 */
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import { parseAmount } from "@/lib/calc/number-parse";
import { employeeHousingPriceCap } from "@/lib/tax-engine/comprehensive-exclusion-other";
import { unsoldPermitProvisoApplies } from "@/lib/tax-engine/comprehensive-exclusion-other";
import { daycareKindAsked, daycareOperatedFiveYears } from "@/lib/tax-engine/comprehensive-exclusion-daycare";
import { parseISO } from "@/lib/tax-engine/utc-date";
import {
  askedChecklistFacts,
  checklistInForce,
  checklistSpec,
  type ChecklistCtx,
  type ChecklistSpec,
} from "@/lib/tax-engine/comprehensive-exclusion-checklist";

export type OtherExclusionKind = "unsold" | "daycare" | "employee" | "heritage" | "senior" | "repealed" | "checklist";

const KIND_BY_TYPE: Record<string, OtherExclusionKind> = {
  unsold_housing: "unsold",
  developer_unsold: "unsold", // 같은 §4①3호 — 기존 저장값 호환(화면 선택지에서는 뺐다)
  daycare_housing: "daycare",
  employee_housing: "employee",
  cultural_heritage: "heritage",
  senior_welfare: "senior",
  religious: "repealed", // §4①6호 2012.2.2. 삭제 — 기존 저장값 호환(화면 선택지에서는 뺐다)
};

/** 이 합산배제 유형이 §4 기타 유형인가. 아니면 null. */
export function otherExclusionKind(exclusionType: string): OtherExclusionKind | null {
  return KIND_BY_TYPE[exclusionType] ?? (checklistSpec(exclusionType) ? "checklist" : null);
}

/** 요건 확인형 호의 스펙(15종) — 그 밖 유형이면 null */
export function checklistSpecOf(exclusionType: string): ChecklistSpec | null {
  return checklistSpec(exclusionType);
}

/** 사용자가 입력한 날짜(YYYY-MM-DD)를 엔진이 보는 UTC 날짜로 — 비었거나 잘못되면 undefined */
export function checklistContext(spec: ChecklistSpec, p: PropertyEntry, assessmentYear: string): ChecklistCtx {
  const dates: ChecklistCtx["dates"] = {};
  for (const d of spec.dates ?? []) {
    const raw = p.section4Dates?.[d.id];
    const v = raw ? parseISO(raw) : undefined;
    dates[d.id] = v && !Number.isNaN(v.getTime()) ? v : undefined;
  }
  return { asmt: assessmentDateOf(assessmentYear), dates };
}

const HEADER_BY_KIND: Record<OtherExclusionKind, string> = {
  unsold: "미분양주택 합산배제",
  daycare: "가정어린이집 합산배제",
  employee: "사원용 주택 합산배제",
  heritage: "등록문화유산 주택 합산배제",
  senior: "노인복지주택 합산배제",
  repealed: "합산배제",
  checklist: "합산배제",
};

/** 카드 머리글 — §4 기타 유형이 아니면 null */
export function otherExclusionLabel(exclusionType: string): string | null {
  const kind = otherExclusionKind(exclusionType);
  if (kind === "checklist") return `${checklistSpec(exclusionType)?.title.replace(/\s*\(.*\)\s*$/, "")} 합산배제`;
  return kind ? HEADER_BY_KIND[kind] : null;
}

/** 해당 과세연도 6월 1일(UTC 자정) — 엔진이 보는 과세기준일과 같다 */
export function assessmentDateOf(assessmentYear: string): Date {
  return new Date(Date.UTC(Number(assessmentYear), 5, 1));
}

/** 2021~2022 과세기준일 · 건축허가자에게만 묻는 단서 칸(영 §4①3호 · 규칙 §4 2호 — 2022.7.27. 전 시행본) */
export function asksUnsoldPermitProviso(p: PropertyEntry, assessmentYear: string): boolean {
  return p.unsoldApprovalKind === "building_act_11" && unsoldPermitProvisoApplies(assessmentDateOf(assessmentYear));
}

/** 사원용 주택 공시가격 상한 안내(「6억원」) — 엔진과 같은 함수 */
export function employeePriceCapLabel(assessmentYear: string): string {
  return `${employeeHousingPriceCap(assessmentDateOf(assessmentYear)) / 100_000_000}억원`;
}

/** 단서 — 제외 대상 종업원. 법인 사용자 쪽은 2026 과세기준일 시행본부터 「주주 또는 출자자인 임원(소액주주등 제외)」(2025는 과점주주) */
export function employeeRelationLabel(assessmentYear: string): string {
  const corp = Number(assessmentYear) >= 2026 ? "해당 법인의 주주 또는 출자자인 임원(소액주주등은 제외)" : "「국세기본법」 §39 2호의 과점주주";
  return `개인 사용자와 「국세기본법 시행령」 §1의2 친족관계에 있는 사람, 또는 법인 사용자의 ${corp}`;
}

/** 어린이집 가목/나목 구분을 묻는가(2022.2.15. 이후 시행본 — 2021은 가정어린이집 인가뿐) */
export function asksDaycareKind(assessmentYear: string): boolean {
  return daycareKindAsked(assessmentDateOf(assessmentYear));
}

/** ③ 충족 간주 사유 칸 — 고유번호 부여일을 넣었는데 과세기준일 현재 5년이 안 찼을 때만 묻는다(엔진과 같은 함수) */
export function asksDaycareDeemedReason(p: PropertyEntry, assessmentYear: string): boolean {
  if (!p.daycareNumberDate) return false;
  const start = parseISO(p.daycareNumberDate);
  if (Number.isNaN(start.getTime())) return false;
  return !daycareOperatedFiveYears(start, assessmentDateOf(assessmentYear));
}

type Tri = "" | "yes" | "no";
const tri = (v: Tri | undefined): boolean | undefined => (v === "yes" ? true : v === "no" ? false : undefined);

function checklistApiFields(p: PropertyEntry, assessmentYear: string): Record<string, unknown> {
  const spec = checklistSpec(p.exclusionType);
  if (!spec) return {};
  const ctx = checklistContext(spec, p, assessmentYear);
  const facts: Record<string, boolean> = {};
  for (const f of askedChecklistFacts(spec, ctx)) {
    const v = tri(p.section4Facts?.[f.id]);
    if (v !== undefined) facts[f.id] = v;
  }
  const dates: Record<string, string> = {};
  for (const d of spec.dates ?? []) {
    if (p.section4Dates?.[d.id]) dates[d.id] = p.section4Dates[d.id];
  }
  return { section4Facts: facts, section4Dates: dates };
}

/** ④ otherInfo 본문 — 유형에 맞는 칸만 값을 싣는다(빈 칸은 undefined=엔진 「모름」) */
export function otherExclusionApiFields(p: PropertyEntry, assessmentYear: string): Record<string, unknown> {
  const kind = otherExclusionKind(p.exclusionType);
  return {
    ...(kind === "unsold"
      ? {
          unsoldApprovalKind: p.unsoldApprovalKind || undefined,
          unsoldBusinessRegistered: tri(p.unsoldBusinessRegistered),
          unsoldBuiltAndOwned: tri(p.unsoldBuiltAndOwned),
          unsoldFirstPropertyTaxDate: p.unsoldFirstPropertyTaxDate || undefined,
          unsoldOccupiedOver1yNotSupplied: asksUnsoldPermitProviso(p, assessmentYear)
            ? tri(p.unsoldOccupiedOver1yNotSupplied)
            : undefined,
        }
      : {}),
    ...(kind === "daycare"
      ? {
          daycareKind: asksDaycareKind(assessmentYear) ? p.daycareKind || undefined : undefined,
          daycareHouseholdOperated: tri(p.daycareHouseholdOperated),
          daycareOperatingNow: tri(p.daycareOperatingNow),
          daycareNumberDate: p.daycareNumberDate || undefined,
          daycareDeemedReason: asksDaycareDeemedReason(p, assessmentYear) ? tri(p.daycareDeemedReason) : undefined,
        }
      : {}),
    ...(kind === "employee"
      ? {
          isProvidedToEmployee: p.isProvidedToEmployee,
          employeeDepositWon: p.employeeDeposit.trim() === "" ? undefined : parseAmount(p.employeeDeposit),
          employeeExcludedRelation: tri(p.employeeExcludedRelation),
        }
      : {}),
    ...(kind === "checklist" ? checklistApiFields(p, assessmentYear) : {}),
    ...(kind === "heritage" ? { heritageRegistered: tri(p.heritageRegistered) } : {}),
    ...(kind === "senior" ? { seniorHousingInstaller: tri(p.seniorHousingInstaller) } : {}),
  };
}

/**
 * ⑧ 필수 칸 — 비우면 엔진이 「모름」=불성립으로 보므로 화면에서 먼저 입력하게 한다(⑤가 보이는 칸과 같은 술어).
 * 어린이집(4호)은 이번 범위 밖이라 종전 검증(없음)을 유지한다.
 */
export function validateOtherExclusionInputs(p: PropertyEntry, label: string, assessmentYear: string): string | null {
  switch (otherExclusionKind(p.exclusionType)) {
    case "unsold":
      if (!p.unsoldApprovalKind) return `${label}: 미분양주택은 사업계획승인(주택법 §15)과 건축허가(건축법 §11) 중 어느 쪽인지 고르세요 (종합부동산세법 시행령 §4①3호).`;
      if (!p.unsoldBusinessRegistered) return `${label}: 미분양주택은 과세기준일 현재 사업자등록 여부를 고르세요 (종합부동산세법 시행령 §4①3호).`;
      if (!p.unsoldBuiltAndOwned) return `${label}: 미분양주택은 그 자가 건축하여 소유하는 미분양 주택인지 고르세요 (종합부동산세법 시행규칙 §4).`;
      if (!p.unsoldFirstPropertyTaxDate) return `${label}: 미분양주택은 주택분 재산세 납세의무가 최초로 성립한 날을 입력하세요 (종합부동산세법 시행규칙 §4).`;
      if (asksUnsoldPermitProviso(p, assessmentYear) && !p.unsoldOccupiedOver1yNotSupplied) {
        return `${label}: 2021~2022년분 건축허가자 주택은 주택법 §54 비공급·타인 거주 1년 이상 여부를 고르세요 (종합부동산세법 시행규칙 §4).`;
      }
      return null;
    case "daycare":
      if (asksDaycareKind(assessmentYear) && !p.daycareKind) return `${label}: 어린이집은 인가받은 국공립 외 어린이집과 운영을 위탁받은 국공립어린이집 중 어느 쪽인지 고르세요 (종합부동산세법 시행령 §4①4호 가·나목).`;
      if (!p.daycareHouseholdOperated) return `${label}: 어린이집은 세대원이 인가를 받았거나 운영을 위탁받았는지 고르세요 (종합부동산세법 시행령 §4①4호).`;
      if (!p.daycareOperatingNow) return `${label}: 어린이집은 과세기준일 현재 운영 중인지 고르세요 (종합부동산세법 시행령 §4①4호).`;
      if (!p.daycareNumberDate) return `${label}: 어린이집은 사업자 고유번호 부여일을 입력하세요 — 상호 전환했다면 전환 전 부여일 (종합부동산세법 시행령 §4①4호).`;
      if (asksDaycareDeemedReason(p, assessmentYear) && !p.daycareDeemedReason) {
        return `${label}: 운영 5년이 안 찼습니다 — 사망·공익사업 수용·천재지변 등 충족 간주 사유가 있는지 고르세요 (종합부동산세법 시행령 §4③).`;
      }
      return null;
    case "employee":
      if (p.employeeDeposit.trim() === "") return `${label}: 사원용 주택은 전세금·임대보증금(월세는 1년 환산액 포함)을 입력하세요 — 없으면 0원 (종합부동산세법 시행규칙 §2의3).`;
      if (!p.employeeExcludedRelation) return `${label}: 사원용 주택은 제공받는 종업원이 제외 대상(친족·과점주주 등)인지 고르세요 (종합부동산세법 시행령 §4①1호 단서).`;
      return null;
    case "checklist": {
      const spec = checklistSpec(p.exclusionType);
      if (!spec || !checklistInForce(spec, assessmentDateOf(assessmentYear))) return null; // 시행 전 호는 엔진이 사유를 낸다
      for (const d of spec.dates ?? []) {
        if (!p.section4Dates?.[d.id]) return `${label}: ${spec.title.replace(/\s*\(.*\)\s*$/, "")} — ${d.label}을(를) 입력하세요 (종합부동산세법 시행령 §4①${spec.ho}호).`;
      }
      for (const f of askedChecklistFacts(spec, checklistContext(spec, p, assessmentYear))) {
        if (!p.section4Facts?.[f.id]) return `${label}: ${spec.title.replace(/\s*\(.*\)\s*$/, "")} — 「${f.label}」 여부를 고르세요 (종합부동산세법 시행령 §4①${spec.ho}호).`;
      }
      return null;
    }
    case "heritage":
      return p.heritageRegistered ? null : `${label}: 등록문화유산 등록 여부를 고르세요 (종합부동산세법 시행령 §4①8호).`;
    case "senior":
      return p.seniorHousingInstaller ? null : `${label}: 노인복지주택 설치자 소유 여부를 고르세요 (종합부동산세법 시행령 §4①12호).`;
    default:
      return null;
  }
}
