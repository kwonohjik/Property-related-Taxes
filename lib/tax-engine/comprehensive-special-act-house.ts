/**
 * 조세특례제한법의 종합부동산세 1세대 1주택 의제 2종 — 요건·효과·고지 단일 소스
 *
 *   §71의2② 인구감소지역(등)주택 · 시행령 §68의2①
 *   §98의9② 수도권 밖 준공후미분양주택 · 시행령 §98의8①
 *
 * 적용 시기 (부칙 원문 2026-12-25 확인)
 *   - 신설: 법률 제20617호 부칙 §8·§15 — 2025.1.1. 이후 **결정하거나 경정**하는 경우부터. 취득기간이 2024.1.부터라 2024 귀속도 대상이다.
 *   - §71의2 가액: 비수도권 인구감소지역 9억은 2025.8.14. 이후 취득분(제35877호 부칙 §3), 그 전 취득분은 4억.
 *     종부세는 **취득일과 과세기준일** 두 시점 모두 기준 이하여야 한다(시행령 §68의2①).
 *   - §71의2 관심지역: 법률은 2025.11.28. 이후 취득분(제21223호 부칙 §14), 첫 지정 고시는 2026.1.1. 시행 — 그 사이 취득분은 해석이 없어 막는다.
 *   - §98의9 가액: 7억은 2026.2.27. 이후 취득분(제36127호 부칙 §21), 그 전 취득분은 6억.
 *   - 법률 제22152호: §71의2 개정규정은 2027.1.1. 이후 취득분부터(부칙 §16), §98의9는 전용 적용례가 없어 2027 귀속부터.
 *
 * 효과
 *   - 기본공제·세액공제에서 1세대 1주택자로 본다. 세액공제 안분(종부세법 §9⑦5·6호)은 2027 귀속부터 생겼다 —
 *     2026까지의 §9⑦⑨는 §8④ 각 호만 적어 조특법 의제에는 안분이 없다.
 *   - 납세의무 기준(§7①): 개정 문언은 「§7①1호에 따른 1세대 1주택자」로 보므로 14억. 2026년까지 취득한 인구감소지역주택은 종전 문언
 *     (「§8①1호」)이 남아 §8⑤ 의제자와 같은 문제(계획서 Q-4)라 9억을 주값으로 하고 14억을 병기한다.
 *
 * 여러 채·다른 의제와의 중첩: §71의2②는 「1채」로 못 박았고, 나머지는 법령·해석이 확인되지 않아 계산하지 않는다(양도세 결정 #42와 같은 처리).
 */
import { section8Ref } from "./comprehensive-section8-number";
import { unsoldPriceLimit } from "./comprehensive-rate-count-requirements";
import {
  POP_DECLINE_AMENDED_ACQ_FROM,
  POP_DECLINE_CAP_SPLIT_FROM,
  POP_DECLINE_INTEREST_ACQ_FROM,
  POP_DECLINE_INTEREST_GOSI_FROM,
  POP_DECLINE_WINDOW_END,
  POP_DECLINE_WINDOW_START,
} from "./transfer-reductions/population-decline-71-2";
import { UNSOLD_98_9_AREA_LIMIT_SQM, UNSOLD_98_9_FROM, UNSOLD_98_9_TO } from "./transfer-reductions/unsold-98-9";
import type { SpecialActHouseType } from "./types/comprehensive-deemed-house.types";

/** 의제가 적용되는 첫 귀속연도 */
export const SPECIAL_ACT_HOUSE_FIRST_YEAR = 2024;
/** 세액공제 안분(§9⑦5·6호)·§7①1호 인용 문언의 첫 귀속연도 */
const AMENDED_FIRST_YEAR = 2027;

export const SPECIAL_ACT_REGIONS = ["decline", "interest"] as const;
export type SpecialActRegion = (typeof SPECIAL_ACT_REGIONS)[number];

export interface SpecialActHouseInput {
  section8para4Type?: string;
  /** 과세기준일 현재 주택 전체 공시가격(원) */
  assessedValue: number;
  location?: "metro" | "non_metro";
  /** 전용면적(㎡) — §98의9 */
  area?: number;
  specialActAcquisitionDate?: string;
  /** 취득가액(원) — §98의9 */
  specialActAcquisitionPrice?: number;
  /** 취득일 현재 주택·딸린 토지 기준시가 합계(원) — §71의2 */
  specialActAcquisitionStdPrice?: number;
  /** §71의2 — 취득 당시 인구감소지역(decline)·인구감소관심지역(interest) */
  specialActRegion?: string;
  /** 계산기가 확인할 수 없는 법정 요건을 모두 갖췄다는 확인 */
  specialActDeclared?: boolean;
}

export const SPECIAL_ACT_LABEL: Record<SpecialActHouseType, string> = {
  population_decline_71_2: "인구감소지역 주택(조세특례제한법 §71의2②)",
  unsold_98_9: "준공후미분양주택(조세특례제한법 §98의9②)",
};

const REF: Record<SpecialActHouseType, string> = {
  population_decline_71_2: "조세특례제한법 §71의2②",
  unsold_98_9: "조세특례제한법 §98의9②",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const dot = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;
const won = (n: number) => `${n / 100_000_000}억원`;

export function isSpecialActHouse(type: string | undefined): type is SpecialActHouseType {
  return type === "population_decline_71_2" || type === "unsold_98_9";
}

/** 의제 근거 표기 — 조특법 주택이 있으면 그 조문, 아니면 §8④(2027 귀속부터 §8⑤) */
export function deemedOneHouseRef(types: readonly (string | undefined)[], assessmentYear: number): string {
  const special = types.find(isSpecialActHouse);
  return special ? REF[special] : section8Ref(assessmentYear, "④");
}

/** 조문 팝업용 근거 (항 번호 없이 조까지) */
export function deemedLegalBasis(types: readonly (string | undefined)[]): string {
  const special = types.find(isSpecialActHouse);
  return special ? REF[special].replace("②", "") : "종합부동산세법 §8";
}

/** 이 유형의 주택 몫을 1세대 1주택 세액공제에서 빼는가 (§9⑦⑨) */
export function creditApportionApplies(type: string | undefined, assessmentYear: number): boolean {
  if ((type ?? "none") === "none") return false;
  return !isSpecialActHouse(type) || assessmentYear >= AMENDED_FIRST_YEAR;
}

/** 의제 문언이 「§7①1호에 따른 1세대 1주택자」여서 납세의무 기준 14억이 바로 적용되는가 (2027 귀속부터) */
export function deemedUnderSection7(type: string | undefined, acquisitionDate: string | undefined): boolean {
  if (type === "unsold_98_9") return true;
  return type === "population_decline_71_2" && !!acquisitionDate && acquisitionDate >= iso(POP_DECLINE_AMENDED_ACQ_FROM);
}

/** §71의2 가액 기준 (취득일·과세기준일 공통) */
function populationDeclineLimit(region: string, location: string | undefined, acquisitionDate: string): number {
  return region === "decline" && location === "non_metro" && acquisitionDate >= iso(POP_DECLINE_CAP_SPLIT_FROM)
    ? 900_000_000
    : 400_000_000;
}

/**
 * 요건 미충족 사유 (충족·해당 없음이면 null). 화면 ⑧과 Zod가 같이 부른다.
 * @param baseDate 과세기준일 YYYY-MM-DD
 */
export function specialActHouseIssue(p: SpecialActHouseInput, assessmentYear: number, baseDate: string): string | null {
  const type = p.section8para4Type;
  if (!isSpecialActHouse(type)) return null;
  const label = SPECIAL_ACT_LABEL[type];
  if (assessmentYear < SPECIAL_ACT_HOUSE_FIRST_YEAR) {
    return `${label} 의제는 ${SPECIAL_ACT_HOUSE_FIRST_YEAR} 귀속부터 적용됩니다. 이 연도에는 지정을 해제하세요.`;
  }
  const acq = p.specialActAcquisitionDate;
  if (!acq || !DATE_RE.test(acq)) return `${label}: 취득일을 입력해야 합니다.`;
  if (acq > baseDate) return `${label}: 취득일(${acq})이 과세기준일(${baseDate}) 뒤입니다.`;
  const [from, to] =
    type === "population_decline_71_2" ? [POP_DECLINE_WINDOW_START, POP_DECLINE_WINDOW_END] : [UNSOLD_98_9_FROM, UNSOLD_98_9_TO];
  if (acq < iso(from) || acq > iso(to)) return `${label}: ${dot(from)}~${dot(to)}에 취득한 주택만 해당합니다.`;

  if (type === "population_decline_71_2") {
    const region = p.specialActRegion;
    if (region !== "decline" && region !== "interest") {
      return `${label}: 취득 당시 소재지가 인구감소지역인지 인구감소관심지역인지 선택해야 합니다.`;
    }
    if (region === "interest") {
      if (p.location !== "non_metro") return `${label}: 인구감소관심지역 주택은 수도권 밖에 있어야 합니다.`;
      if (acq < iso(POP_DECLINE_INTEREST_ACQ_FROM)) {
        return `${label}: 인구감소관심지역은 ${dot(POP_DECLINE_INTEREST_ACQ_FROM)} 이후 취득한 주택만 해당합니다 (법률 제21223호 부칙 제14조).`;
      }
      if (acq < iso(POP_DECLINE_INTEREST_GOSI_FROM)) {
        return `${label}: 인구감소관심지역은 ${dot(POP_DECLINE_INTEREST_GOSI_FROM)}에 처음 지정·고시되어, 그 전에 취득한 주택이 「취득 당시」 요건을 갖추는지 확인된 해석이 없습니다 — 확인 필요. 지정을 해제하면 의제 없이 계산합니다.`;
      }
    }
    const std = p.specialActAcquisitionStdPrice;
    if (std === undefined || !Number.isFinite(std) || std <= 0) {
      return `${label}: 취득일 현재 주택·딸린 토지 기준시가 합계를 입력해야 합니다.`;
    }
    const limit = populationDeclineLimit(region, p.location, acq);
    if (std > limit) return `${label}: 취득일 현재 기준시가 합계가 ${won(limit)} 이하여야 합니다 (조세특례제한법 시행령 §68의2①).`;
    if (p.assessedValue > limit) return `${label}: 과세기준일 현재 공시가격도 ${won(limit)} 이하여야 합니다 (조세특례제한법 시행령 §68의2①).`;
  } else {
    if (p.location !== "non_metro") return `${label}: 수도권 밖에 있어야 합니다.`;
    if (p.area === undefined || !Number.isFinite(p.area) || p.area <= 0) return `${label}: 전용면적을 입력해야 합니다.`;
    if (p.area > UNSOLD_98_9_AREA_LIMIT_SQM) return `${label}: 전용면적 ${UNSOLD_98_9_AREA_LIMIT_SQM}㎡ 이하여야 합니다.`;
    const price = p.specialActAcquisitionPrice;
    if (price === undefined || !Number.isFinite(price) || price <= 0) return `${label}: 취득가액을 입력해야 합니다.`;
    const limit = unsoldPriceLimit(acq);
    if (price > limit) return `${label}: 취득가액이 ${won(limit)} 이하여야 합니다 (2026.2.27. 이후 취득분 7억원, 그 전 6억원).`;
  }
  if (p.specialActDeclared !== true) return `${label}: 요건 확인 칸을 체크해야 합니다 — 확인하지 못하면 1세대 1주택자로 볼 수 없습니다.`;
  return null;
}

/** 특례주택끼리 겹치는 문제 (없으면 null). types는 합산배제 신청 주택을 `undefined`로 둔 주택 순서 그대로 */
export function specialActCombinationIssue(
  types: readonly (string | undefined)[],
): { index: number; message: string } | null {
  const deemed = types.flatMap((type, index) => ((type ?? "none") === "none" ? [] : [{ type, index }]));
  if (deemed.length < 2 || !deemed.some((d) => isSpecialActHouse(d.type))) return null;
  const index = deemed[1].index;
  if (deemed.every((d) => d.type === "population_decline_71_2")) {
    return { index, message: `${SPECIAL_ACT_LABEL.population_decline_71_2}은 1채를 취득한 경우만 해당합니다. 한 채만 지정하세요.` };
  }
  return {
    index,
    message:
      "조세특례제한법의 인구감소지역 주택·준공후미분양주택은 다른 특례주택과 함께 지정할 수 없습니다 — 특례주택이 2채 이상일 때 1세대 1주택자로 보는지는 확인된 해석이 없습니다(확인 필요). 지정을 하나만 남기거나 해제하세요.",
  };
}

/** 의제를 적용한 결과에 붙이는 고지 */
export function specialActHouseNotices(
  houses: readonly { section8para4Type?: string; specialActAcquisitionDate?: string }[],
  assessmentYear: number,
): string[] {
  const notices: string[] = [];
  for (const h of houses) {
    const type = h.section8para4Type;
    if (!isSpecialActHouse(type)) continue;
    const label = SPECIAL_ACT_LABEL[type];
    const isDecline = type === "population_decline_71_2";
    notices.push(
      `${label}을 빼고 1세대 1주택자로 보아 계산했습니다. 해당 연도 9월 16일~30일에 관할 세무서장에게 신청해야 하고(${isDecline ? "조세특례제한법 §71의2③" : "조세특례제한법 §98의9③"}), 처음 신청한 다음 연도부터는 변동이 없으면 신청하지 않을 수 있습니다(${isDecline ? "같은 법 시행령 §68의2④" : "같은 법 시행령 §98의8④"}).`,
    );
    if (assessmentYear === SPECIAL_ACT_HOUSE_FIRST_YEAR) {
      notices.push(
        `${label} 의제는 2025년 1월 1일 이후 결정하거나 경정하는 경우부터 적용됩니다(법률 제20617호 부칙 ${isDecline ? "제8조" : "제15조"}). 2024년 귀속은 그 뒤에 결정·경정을 받는 경우의 세액입니다.`,
      );
    }
    if (isDecline && deemedUnderSection7(type, h.specialActAcquisitionDate)) {
      notices.push(
        `${label}: 2027년 1월 1일 이후 취득한 주택의 소재지·가액 요건은 현행 시행령(§68의2①)으로 판정했습니다. 개정 법률에 맞춘 시행령이 공포되면 달라질 수 있습니다 — 확인 필요.`,
      );
    }
  }
  return notices;
}
