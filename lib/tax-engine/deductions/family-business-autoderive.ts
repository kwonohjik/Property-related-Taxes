/**
 * 가업상속공제 요건 자동판정 (상증법 §67 + 상증령 §15③2호) — Phase 1
 *
 * KoreanLaw MCP 검증: 상증령 §15 mst=283637 (시행 2026-02-27) / 상증법 §67 신고기한.
 *
 * 설계: docs/02-design/features/inheritance-family-business-deduction/eligibility-autoderive.engine.design.md
 *
 * 정책:
 *   - 18세 ≠ 19세: §15③2호가는 만 18세. resolveMinorBeneficiary(민법§4 19세) 재사용 금지.
 *   - Date<string 혼합 비교 금지(CLAUDE.md date-coerce): date-fns는 parseISO 후 Date, 비교는 동일 타입.
 *   - 자동 안분 fallback 금지: 미입력 시 false(미충족), 자동 충족 채움 금지.
 *   - store=기초데이터, 엔진=resolve(미러링 없음).
 */

import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInDays,
  differenceInYears,
  format,
  parseISO,
  subDays,
  subMonths,
  subYears,
} from "../utc-date";
import { exclusiveEnd, mergeIntervals, type DateInterval } from "../date-intervals";
import { deadlineEndFrom, type DeadlineEnd } from "../civil-period";
import { statutoryHeirIds } from "../inheritance-legal-share";
import { extendedFilingDeadlineIsoFrom } from "../inheritance-gift-filing-era";

import type { FamilyBusinessInheritanceInput } from "../types/inheritance-gift.types";
import type { Heir } from "../types/inheritance-gift.types";

/** 자동판정 출처 (UI 표시·source 메타) */
export type FamilyBusinessRequirementSource = "auto" | "override" | "legacy";

/**
 * 상속세 신고기한 (상증법 §67①) — 상속개시일이 속하는 달의 말일부터 6개월 이내.
 * 국세기본법 §4 → 민법 §157·§160① — 상속개시월 말일 다음날부터 6개월 = 만료 월의 말일.
 * 2009.1.1. 전 상속개시는 구 §67① 「상속개시일부터 6월」(법률 제9269호 부칙 제2조) — 분납 카드·별지9호와
 * 같은 시기 구분(`extendedFilingDeadlineIsoFrom`). 가업상속 경로는 2009년 전 상속개시를 막지 않는다(family-business.ts의
 * 상속개시일 분기는 한도·매출 기준뿐) — 그래서 요건 판정도 이 시기 구분을 따라야 한다. YYYY-MM-DD 보장.
 * 외국에 주소를 둔 상속인이 있으면 9개월(§67④) — 호출처가 `inheritanceFilingMonths`를 넘긴다.
 * 국세기본법 §5① 연장 후 기한이다 — 사후관리·납부유예 추징의 이자상당액은 이 날의 다음 날부터 센다
 * (상증령 §15⑯2호·§16⑧2호 「신고기한의 다음날부터」. 연장 후로 보는 직접 해석례는 확인하지 못했다).
 */
export function calcInheritanceFilingDeadline(deathDate: string, filingMonths: 6 | 9 = 6): string {
  return extendedFilingDeadlineIsoFrom(deathDate, filingMonths);
}

/**
 * §15③2호가 — 상속개시일 현재 만 18세 이상.
 * differenceInYears: 생일이 기준일 이후면 −1 → 정확한 만 나이. 미입력 시 false(보수적).
 */
export function deriveFBHeirIsAdult(
  birthDate: string | undefined,
  deathDate: string,
): boolean {
  if (!birthDate) return false;
  return differenceInYears(parseISO(deathDate), parseISO(birthDate)) >= 18;
}

/**
 * §15③2호다 — 신고기한까지 임원 취임. 둘 다 YYYY-MM-DD → 사전순 비교(동일 타입).
 */
export function deriveFBHeirOfficerByDeadline(
  appointDate: string | undefined,
  filingDeadline: string,
): boolean {
  if (!appointDate) return false;
  return appointDate <= filingDeadline;
}

/**
 * §15③2호라 — 신고기한부터 2년 이내 대표이사 취임의 만료일. 기간 계산은 민법(국세기본법 §4) — 초일 불산입(§157·§160),
 * 말일이 토요일·공휴일이면 다음 날(§161).
 */
export function fbHeirCEODeadline(filingDeadline: string): DeadlineEnd {
  return deadlineEndFrom(parseISO(filingDeadline), 2);
}

/** Date<string 혼합 금지 → 만료일을 format 후 문자열끼리 비교. */
export function deriveFBHeirCEOWithinTwoYears(
  ceoAppointDate: string | undefined,
  filingDeadline: string,
): boolean {
  if (!ceoAppointDate) return false;
  return ceoAppointDate <= format(fbHeirCEODeadline(filingDeadline).end, "yyyy-MM-dd");
}

/**
 * §15③2호나 — 상속개시 전 2년 이상 직접 가업 종사. 단서(피상속인 65세 이전·천재지변 사망) 면제.
 * Phase 1 단순화: 단일 연속구간(종사시작~상속개시). "영위기간 중 교차"·다구간은 Phase 2.
 */
export function deriveFBHeirEngagement(
  startDate: string | undefined,
  deathDate: string,
  earlyDeath: boolean,
): boolean {
  if (earlyDeath) return true;
  if (!startDate) return false;
  return differenceInYears(parseISO(deathDate), parseISO(startDate)) >= 2;
}

/**
 * 영위연수 제안값 (§18의2① 한도 구동) — 개업일~상속개시일 만 연수.
 * 자동 덮어쓰기 아님: UI가 operatingYears 빈칸일 때 채움 제안용. 캡은 familyBusinessCap 단일소스.
 */
export function suggestFBOperatingYears(openingDate: string, deathDate: string): number {
  return differenceInYears(parseISO(deathDate), parseISO(openingDate));
}

// ─ Phase 2 — 피상속인 요건 자동판정 (상증령 §15③1호, corporate) ─

/**
 * 구간[ps,pe]과 윈도우[lo,hi]의 교집합 일수 (구간 1건 — 겹치는 구간은 부르는 쪽에서 합친다).
 * YYYY-MM-DD 사전순 max/min, differenceInDays는 parseISO 후.
 */
export function clipDays(ps: string, pe: string, lo: string, hi: string): number {
  const s = ps > lo ? ps : lo;
  const e = pe < hi ? pe : hi;
  if (s >= e) return 0;
  return Math.max(0, differenceInDays(parseISO(e), parseISO(s)));
}

/**
 * §15③1호가 지분 임계 — 상속개시일 시기별 (개정연혁, 계획서 §5-6 / PDF 382p).
 *   2023.1.1.~ : 비상장 40% / 상장 20%
 *   2011.1.1.~2022.12.31 : 비상장 50% / 상장 30%
 *   2010.12.31 이전 : 비상장 50% / 상장 40%
 * deathDate YYYY-MM-DD 사전순 비교.
 */
export function getShareThresholdByDate(deathDate: string, isListed: boolean): number {
  if (deathDate >= "2023-01-01") return isListed ? 0.2 : 0.4;
  if (deathDate >= "2011-01-01") return isListed ? 0.3 : 0.5;
  return isListed ? 0.4 : 0.5; // 2010.12.31 이전
}

/**
 * §15③1호가 — 최대주주등 지분 40%(상장 20%) 이상 × 10년 이상 계속 보유 (corporate).
 * 임계는 상속개시일 시기별(getShareThresholdByDate, 계획 §5-6).
 * ⚠️ "계속 보유"(매도·재취득 없음)는 자동 불가 → UI 경고 + override. 미입력 시 false(보수적).
 */
export function deriveFBDecedentShareholding(
  shareRatioNum: number | undefined,
  acquiredDate: string | undefined,
  deathDate: string,
  isListed: boolean,
): boolean {
  if (shareRatioNum == null || !acquiredDate) return false;
  const threshold = getShareThresholdByDate(deathDate, isListed);
  return (
    shareRatioNum >= threshold &&
    differenceInYears(parseISO(deathDate), parseISO(acquiredDate)) >= 10
  );
}

/** deriveFBDecedentCEO 결과 */
export interface DecedentCEOResult {
  met: boolean;
  /** 충족한 목 (나목 1) 50% / 3) 10년 중 5년 / 미충족 null). 2)(상속인 승계)는 자동으로 보지 않는다 → override. */
  satisfiedAlternative: 1 | 3 | null;
  /** 영위기간 내 대표이사 재직 비율(%) — 표시용 */
  ratioPercent: number;
  /** 50%를 날수로 세면 요건 판정이 반대로 나온다 (확인 필요 고지용) */
  halfDependsOnUnit: boolean;
  /** 나누어 재직한 기간의 합이 5년 근처라 합치는 방법에 따라 결과가 갈릴 수 있다 */
  fiveYearsDependsOnMethod: boolean;
  /** 상속개시일 당일까지 재직으로 세면 5년이 되어 요건 판정이 달라진다(확인 필요) */
  fiveYearsDependsOnDeathDay: boolean;
}

/** 재직구간(취임일~퇴임일, 두 날 모두 셈)을 [lo, hi)로 자르고 겹치거나 이어지는 것을 합친다 */
function clippedPeriods(periods: Array<{ startDate: string; endDate: string }>, lo: string, hi: string): DateInterval[] {
  return mergeIntervals(
    periods
      .filter((p) => p.startDate && p.endDate)
      .map((p) => ({ start: p.startDate > lo ? p.startDate : lo, end: exclusiveEnd(p.endDate, hi) }))
      .filter((iv) => iv.start < iv.end),
  );
}

/** 여러 구간을 이어 붙인 한 구간 — 앞 구간들의 만 개월과 남은 날수를 따로 모아 마지막 구간 앞에 한 번만 붙인다 */
function splicePeriods(intervals: DateInterval[]): { from: Date; to: Date } | null {
  const last = intervals.at(-1);
  if (!last) return null;
  let months = 0;
  let days = 0;
  for (const { start, end } of intervals.slice(0, -1)) {
    const full = fullMonths(parseISO(start), parseISO(end));
    months += full;
    days += differenceInCalendarDays(parseISO(end), monthsEnd(parseISO(start), full));
  }
  return { from: subMonths(subDays(parseISO(last.start), days), months), to: parseISO(last.end) };
}

/**
 * 합쳐서 5년인가. 한 번에 재직했으면 달력으로 만 5년(민법 §160).
 * 나누어 재직한 기간을 합치는 방법은 정한 규정을 찾지 못했다 — 만 개월의 합 + 남은 날수의 합(31일 = 1개월)이 60개월이거나
 * 날수 합이 5년의 최소 일수(1,826일)면 충족으로 본다. 두 방법은 1,816~1,825일에서 갈릴 수 있고(2월이 든 달 수), 구간이 맞닿아
 * 합쳐지면 그 안에서 결과가 바뀌기도 한다 → `dependsOnMethod`로 알린다(확인 필요).
 */
function servedFiveYears(intervals: DateInterval[]): { met: boolean; dependsOnMethod: boolean } {
  let months = 0;
  let restDays = 0;
  let totalDays = 0;
  for (const { start, end } of intervals) {
    const from = parseISO(start);
    const to = parseISO(end);
    const full = fullMonths(from, to);
    months += full;
    restDays += differenceInCalendarDays(to, monthsEnd(from, full));
    totalDays += differenceInCalendarDays(to, from);
  }
  const split = intervals.length > 1;
  return {
    met: months * 31 + restDays >= 60 * 31 || (split && totalDays >= 1826),
    dependsOnMethod: split && totalDays >= 1816 && totalDays < 1826,
  };
}

/** `from`부터 `m`개월이 차는 배타 끝 — 해당일이 없는 달은 그 말일이 끝나야 찬다(민법 §160②③) */
function monthsEnd(from: Date, m: number): Date {
  const day = addMonths(from, m); // 해당일이 없으면 말일로 당겨진다
  return day.getUTCDate() === from.getUTCDate() ? day : addDays(day, 1);
}

/** 만 개월 (`to`는 배타 끝) */
function fullMonths(from: Date, to: Date): number {
  let m = Math.max(0, differenceInCalendarMonths(to, from));
  while (m > 0 && monthsEnd(from, m) > to) m -= 1;
  return m;
}

/**
 * §15③1호나 — 가업 영위기간 중 대표이사 재직 요건 자동판정 (1)·3)만, 2) 승계는 override).
 *   1): 영위기간(개업~상속개시)의 50% 이상. 영위기간의 만 개월을 반으로 나누고 남는 날수는 두 배로 견준다.
 *   3): 상속개시일 소급 10년 중 5년 이상.
 * 달력(연·월)으로 센다 — 국세기본법 §4 → 민법 §160. 날수로 비교하면 정확히 5년·절반인 사람이 윤일 때문에 미충족이 됐다.
 * 50%의 단위는 직접 다룬 해석례가 없어 사용자 결정(2026-12-25)으로 달력을 쓰고, 날수로 센 결과와 갈리면 알린다.
 */
export function deriveFBDecedentCEO(
  periods: Array<{ startDate: string; endDate: string }> | undefined,
  openingDate: string | undefined,
  deathDate: string,
): DecedentCEOResult {
  const none: DecedentCEOResult = { met: false, satisfiedAlternative: null, ratioPercent: 0, halfDependsOnUnit: false, fiveYearsDependsOnMethod: false, fiveYearsDependsOnDeathDay: false };
  if (!periods?.length || !openingDate) return none;
  const death = parseISO(deathDate);
  const opening = parseISO(openingDate);
  const operatingDays = differenceInDays(death, opening);
  if (operatingDays <= 0) return none;

  const served = clippedPeriods(periods, openingDate, deathDate);
  const ceoDays = served.reduce((sum, iv) => sum + differenceInDays(parseISO(iv.end), parseISO(iv.start)), 0);
  const halfMonths = Math.floor(fullMonths(opening, death) / 2);
  const restDays = differenceInCalendarDays(death, monthsEnd(opening, halfMonths * 2));
  const span = splicePeriods(served);
  const overDays = span ? differenceInCalendarDays(span.to, monthsEnd(span.from, halfMonths)) : -1;
  const half = overDays >= 0 && overDays * 2 >= restDays;

  const tenYearsAgo = format(subYears(death, 10), "yyyy-MM-dd");
  const { met: fiveYears, dependsOnMethod } = servedFiveYears(clippedPeriods(periods, tenYearsAgo, deathDate));
  // 퇴임일이 상속개시일까지 닿은 구간은 당일을 세지 않는다 — 넣어 세면 5년이 되는 경우만 알린다
  const dayAfterDeath = format(addDays(death, 1), "yyyy-MM-dd");
  const fiveYearsWithDeathDay = servedFiveYears(clippedPeriods(periods, tenYearsAgo, dayAfterDeath)).met;

  return {
    met: half || fiveYears,
    satisfiedAlternative: half ? 1 : fiveYears ? 3 : null,
    ratioPercent: (ceoDays / operatingDays) * 100,
    halfDependsOnUnit: !fiveYears && half !== ceoDays * 2 >= operatingDays,
    fiveYearsDependsOnMethod: !half && dependsOnMethod,
    fiveYearsDependsOnDeathDay: !half && !fiveYears && fiveYearsWithDeathDay,
  };
}

/** 법인가업의 재직 요건을 저장된 토글 값으로 정하는가 — 재직구간과 개업연월일이 모두 있어야 자동으로 판정한다(엔진·화면 공용) */
export function usesStoredCeoFlag(
  fb: Pick<FamilyBusinessInheritanceInput, "decedentCEOPeriods" | "openingDate" | "decedentCEORequirementMetOverride">,
): boolean {
  if (fb.decedentCEORequirementMetOverride != null) return false;
  return !fb.openingDate || !fb.decedentCEOPeriods?.some((p) => p.startDate || p.endDate);
}

/**
 * 가업상속인 heirId 결정 헬퍼 — UI display fallback과 동일 규칙을 API 변환·엔진 조립·validate에서 공유.
 *
 * 규칙:
 *   1. explicitHeirId 있으면 그대로 반환
 *   2. 상속세법상 상속인(`statutoryHeirIds` — 수유자·법인·뒤 순위 친족 제외)이 정확히 1명이면 자동선택
 *   3. 그 외 undefined (미선택)
 *
 * 정책: feedback_useeffect_store_mirror_forbidden — store 미러링 금지. 조립 시점에 fallback 적용.
 *
 * @param heirs          InheritanceTaxInput.heirs 전체 (corporate 포함)
 * @param explicitHeirId FamilyBusinessInheritanceInput.heirId (store 값, undefined 가능)
 */
export function resolveFamilyBusinessHeirId(
  heirs: Heir[],
  explicitHeirId: string | undefined,
): string | undefined {
  if (explicitHeirId) return explicitHeirId;
  const ids = statutoryHeirIds(heirs);
  const candidates = heirs.filter((h) => ids.has(h.id) && !h.isFetus).map((h) => h.id); // 태아는 18세 요건 불가
  if (candidates.length === 1) return candidates[0];
  return undefined;
}

/** resolveFamilyBusinessRequirements 반환 */
export interface ResolvedFamilyBusinessRequirements {
  /** 6개 요건(heir 4 + decedent 2)을 resolved boolean으로 덮어쓴 사본 (spouse·OFZ는 미변경) */
  resolvedInput: FamilyBusinessInheritanceInput;
  /** §67 신고기한 — 국세기본법 §5① 연장 후 (다목·라목 근거 — 결과 표시) */
  filingDeadline: string;
  /** 재직 50%가 날수로 세면 반대로 나온다 — 확인 필요 고지용 */
  ceoHalfDependsOnUnit?: boolean;
  /** 나누어 재직한 5년이 합치는 방법에 따라 갈릴 수 있다 — 확인 필요 고지용 */
  ceoFiveYearsDependsOnMethod?: boolean;
  ceoFiveYearsDependsOnDeathDay?: boolean;
  /** 요건별 판정 출처 (heir 4종 + decedent 2종) */
  source: Record<
    | "heirIsAdult"
    | "heirTwoYearEngagement"
    | "heirOfficerByFilingDeadline"
    | "heirCEOWithinTwoYears"
    | "decedentMajorShareholdingMet"
    | "decedentCEORequirementMet",
    FamilyBusinessRequirementSource
  >;
}

/**
 * 요건 4종 resolve — override > 자동도출(기초데이터) > legacy boolean > false.
 *
 * Phase 1 덮어쓰기 범위 = 상속인 요건 4종만. 피상속인 요건(가·나목)·spouseFulfillsRequirements·OFZ는
 * 미변경(legacy 통과) → evaluateFamilyBusinessEligibility의 spouse-skip·ofzExempted 정상 동작.
 *
 * @param input         FamilyBusinessInheritanceInput (신·구 필드)
 * @param heirBirthDate 가업상속인 생년월일 (orchestrator가 heirs[heirId].birthDate에서 도출). 없으면 input.heirBirthDate fallback.
 * @param deathDate     상속개시일 (orchestrator baseDate)
 * @param filingMonths  신고기한 개월 수(`inheritanceFilingMonths`) — 다목·라목
 */
export function resolveFamilyBusinessRequirements(
  input: FamilyBusinessInheritanceInput,
  heirBirthDate: string | undefined,
  deathDate: string,
  filingMonths: 6 | 9 = 6,
): ResolvedFamilyBusinessRequirements {
  const filingDeadline = extendedFilingDeadlineIsoFrom(deathDate, filingMonths);
  const effectiveBirthDate = heirBirthDate ?? input.heirBirthDate;
  const earlyDeath = input.decedentEarlyDeath === true;

  // 가목 — 18세
  let heirIsAdult: boolean;
  let srcAdult: FamilyBusinessRequirementSource;
  if (input.heirIsAdultOverride != null) {
    heirIsAdult = input.heirIsAdultOverride;
    srcAdult = "override";
  } else if (effectiveBirthDate) {
    heirIsAdult = deriveFBHeirIsAdult(effectiveBirthDate, deathDate);
    srcAdult = "auto";
  } else {
    heirIsAdult = input.heirIsAdult;
    srcAdult = "legacy";
  }

  // 나목 — 2년 종사 (decedentEarlyDeath 면제 포함)
  let heirTwoYearEngagement: boolean;
  let srcEngagement: FamilyBusinessRequirementSource;
  if (input.heirTwoYearEngagementOverride != null) {
    heirTwoYearEngagement = input.heirTwoYearEngagementOverride;
    srcEngagement = "override";
  } else if (input.heirEngagementStartDate || earlyDeath) {
    heirTwoYearEngagement = deriveFBHeirEngagement(
      input.heirEngagementStartDate,
      deathDate,
      earlyDeath,
    );
    srcEngagement = "auto";
  } else {
    heirTwoYearEngagement = input.heirTwoYearEngagement;
    srcEngagement = "legacy";
  }

  // 다목 — 신고기한 임원취임
  let heirOfficerByFilingDeadline: boolean;
  let srcOfficer: FamilyBusinessRequirementSource;
  if (input.heirOfficerByFilingDeadlineOverride != null) {
    heirOfficerByFilingDeadline = input.heirOfficerByFilingDeadlineOverride;
    srcOfficer = "override";
  } else if (input.heirOfficerAppointDate) {
    heirOfficerByFilingDeadline = deriveFBHeirOfficerByDeadline(
      input.heirOfficerAppointDate,
      filingDeadline,
    );
    srcOfficer = "auto";
  } else {
    heirOfficerByFilingDeadline = input.heirOfficerByFilingDeadline;
    srcOfficer = "legacy";
  }

  // 라목 — 2년내 대표이사
  let heirCEOWithinTwoYears: boolean;
  let srcCEO: FamilyBusinessRequirementSource;
  if (input.heirCEOWithinTwoYearsOverride != null) {
    heirCEOWithinTwoYears = input.heirCEOWithinTwoYearsOverride;
    srcCEO = "override";
  } else if (input.heirCEOAppointDate) {
    heirCEOWithinTwoYears = deriveFBHeirCEOWithinTwoYears(
      input.heirCEOAppointDate,
      filingDeadline,
    );
    srcCEO = "auto";
  } else {
    heirCEOWithinTwoYears = input.heirCEOWithinTwoYears;
    srcCEO = "legacy";
  }

  // ─ Phase 2 피상속인 요건 (corporate) ─
  // 가목 — 최대주주 지분 40%(상장20%)×10년 보유
  let decedentMajorShareholdingMet: boolean;
  let srcShare: FamilyBusinessRequirementSource;
  if (input.decedentMajorShareholdingMetOverride != null) {
    decedentMajorShareholdingMet = input.decedentMajorShareholdingMetOverride;
    srcShare = "override";
  } else if (input.decedentShareRatioNum != null && input.decedentShareAcquiredDate) {
    decedentMajorShareholdingMet = deriveFBDecedentShareholding(
      input.decedentShareRatioNum,
      input.decedentShareAcquiredDate,
      deathDate,
      input.isListedOnExchange === true,
    );
    srcShare = "auto";
  } else {
    decedentMajorShareholdingMet = input.decedentMajorShareholdingMet ?? false;
    srcShare = "legacy";
  }

  // 나목 — 대표이사 종사 (1)·3) 자동, 2) 승계 override). 재직구간·보정 칸은 법인 화면에만 있다 — 개인사업은 토글만 읽는다
  //   (유형을 바꾼 뒤 숨은 값이 판정을 정하던 결함 N-68)
  let decedentCEORequirementMet: boolean;
  let srcDecedentCEO: FamilyBusinessRequirementSource;
  let ceoHalfDependsOnUnit = false;
  let ceoFiveYearsDependsOnMethod = false;
  let ceoFiveYearsDependsOnDeathDay = false;
  const isCorporate = input.businessType === "corporate";
  if (isCorporate && input.decedentCEORequirementMetOverride != null) {
    decedentCEORequirementMet = input.decedentCEORequirementMetOverride;
    srcDecedentCEO = "override";
  } else if (isCorporate && !usesStoredCeoFlag(input)) {
    const ceo = deriveFBDecedentCEO(input.decedentCEOPeriods, input.openingDate, deathDate);
    decedentCEORequirementMet = ceo.met;
    ceoHalfDependsOnUnit = ceo.halfDependsOnUnit;
    ceoFiveYearsDependsOnMethod = ceo.fiveYearsDependsOnMethod;
    ceoFiveYearsDependsOnDeathDay = ceo.fiveYearsDependsOnDeathDay;
    srcDecedentCEO = "auto";
  } else {
    decedentCEORequirementMet = input.decedentCEORequirementMet;
    srcDecedentCEO = "legacy";
  }

  return {
    resolvedInput: {
      ...input,
      // 상속개시일 단일 소스 — 한도 개정연혁(familyBusinessCap)·신고기한 일관성 (계획서 §5-6)
      deathDate: input.deathDate ?? deathDate,
      heirIsAdult,
      heirTwoYearEngagement,
      heirOfficerByFilingDeadline,
      heirCEOWithinTwoYears,
      decedentMajorShareholdingMet,
      decedentCEORequirementMet,
    },
    filingDeadline,
    ...(ceoHalfDependsOnUnit ? { ceoHalfDependsOnUnit } : {}),
    ...(ceoFiveYearsDependsOnMethod ? { ceoFiveYearsDependsOnMethod } : {}),
    ...(ceoFiveYearsDependsOnDeathDay ? { ceoFiveYearsDependsOnDeathDay } : {}),
    source: {
      heirIsAdult: srcAdult,
      heirTwoYearEngagement: srcEngagement,
      heirOfficerByFilingDeadline: srcOfficer,
      heirCEOWithinTwoYears: srcCEO,
      decedentMajorShareholdingMet: srcShare,
      decedentCEORequirementMet: srcDecedentCEO,
    },
  };
}
