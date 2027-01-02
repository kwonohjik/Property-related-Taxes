/**
 * 가업상속공제 없이 연부연납 20년(상증법 §71②1호가목)이 되는 길 — 상증령 §68③ 요건 판정.
 *
 * §71②1호가목은 「제18조의2에 따라 가업상속공제를 받았거나 대통령령으로 정하는 요건에 따라 중소기업 또는
 * 중견기업을 상속받은 경우」다. 뒤의 요건이 §68③이고 가업상속공제 요건(§15③)과 숫자가 다르다:
 *   지분 보유 10년 → 5년 · 대표이사 재직 50%/10년/10년 중 5년 → 30%/5년/5년 중 3년 · 상속인 2년 종사 없음 · 별표 업종 없음.
 * 지분율 40%(상장 20%)는 2023.1.1. 이후 상속개시분부터다(영 제33278호 부칙 제7조). 그 전 개시분은 가업분 일정표를
 * 만들지 않으므로(`familyBusinessInstallmentEraBlock`) 여기서는 현행 비율만 본다.
 */
import { differenceInDays, format, parseISO, subDays, subYears } from "../utc-date";
import { completedMonthsInclusive } from "../civil-period";
import { clipDays } from "../deductions/family-business-autoderive";
import { dayAfter, exclusiveEnd } from "../date-intervals";

export type InstallmentFbBusinessType = "individual" | "unlisted" | "listed";

export interface InstallmentFbRequirementFacts {
  /** 상속개시일 (YYYY-MM-DD) */
  deathDate: string;
  /** 1호 — 조특령 §2① 중소기업 또는 §9④ 중견기업 */
  isSmeOrMedium: boolean;
  businessType: InstallmentFbBusinessType;
  /** 2호가목 — 최대주주등·특수관계인 합산 지분율 % (법인만) */
  sharePercent?: number;
  /** 2호가목 — 그 지분율 이상을 계속 보유하기 시작한 날 (법인만) */
  shareHeldSince?: string;
  /** 2호나목 — 피상속인이 계속 경영하기 시작한 날(영위기간 시작) */
  managedSince?: string;
  /** 2호나목 — 피상속인 대표이사등 재직 시작일 */
  ceoFrom?: string;
  /** 2호나목 — 재직 종료일. 없으면 상속개시일까지 재직 */
  ceoTo?: string;
  /** 2호나목 2) — 상속인이 대표이사등을 승계해 상속개시일까지 계속 재직 */
  heirSucceededCeo: boolean;
  /** 3호가목 — 상속개시일 현재 18세 이상 (상속인 또는 요건을 모두 갖춘 그 배우자) */
  heirIsAdult: boolean;
  /** 3호나목 — 신고기한까지 임원 취임 */
  heirOfficerByDeadline: boolean;
  /** 3호나목 — 신고기한부터 2년 이내 대표이사등 취임 */
  heirCeoWithinTwoYears: boolean;
}

/** 법인 지분율 요건 — 거래소 상장 20%, 그 밖 40% (§68③2호가목, 2023.1.1. 이후 상속개시) */
export function installmentFbShareThresholdPercent(type: InstallmentFbBusinessType): number {
  return type === "listed" ? 20 : 40;
}

const MIN_YEARS = 5;

/** `from`부터 배타 끝 `to` 전날까지 만 `years`년 (민법 §160②③) */
function atLeastYears(from: string | undefined, to: string, years: number): boolean {
  return !!from && completedMonthsInclusive(parseISO(from), subDays(parseISO(to), 1)) >= years * 12;
}

/** 2호나목 — 대표이사등 재직: 영위기간의 30% 이상 / 5년 이상 + 상속인 승계 / 소급 5년 중 3년 이상 */
function ceoTenureMet(f: InstallmentFbRequirementFacts): boolean {
  if (!f.managedSince || !f.ceoFrom) return false;
  // 상속개시일 당일까지 — `death`는 그 다음 날(배타 끝)
  const death = dayAfter(f.deathDate);
  const to = f.ceoTo ? exclusiveEnd(f.ceoTo, death) : death; // 퇴임일까지 센다
  const operating = differenceInDays(parseISO(death), parseISO(f.managedSince));
  if (operating <= 0) return false;
  const inOperating = clipDays(f.ceoFrom, to, f.managedSince, death);
  if (inOperating * 10 >= operating * 3) return true;
  const ceoFromInBusiness = f.ceoFrom > f.managedSince ? f.ceoFrom : f.managedSince;
  if (f.heirSucceededCeo && atLeastYears(ceoFromInBusiness, to, MIN_YEARS)) return true;
  // 3년은 역(曆)으로 센다(국세기본법 §4 · 민법 §160) — 일수로 비교하면 윤일 위치에 따라 만 3년이 하루 모자라게 나온다
  const fiveYearsAgo = format(subYears(parseISO(death), 5), "yyyy-MM-dd");
  const windowFrom = f.ceoFrom > fiveYearsAgo ? f.ceoFrom : fiveYearsAgo;
  return atLeastYears(windowFrom, to, 3);
}

/** 상증령 §68③ 각 호 요건 중 갖추지 못한 것 (빈 배열 = 모두 갖춤) */
export function unmetInstallmentFbRequirements(f: InstallmentFbRequirementFacts): string[] {
  const unmet: string[] = [];
  if (!f.isSmeOrMedium) unmet.push("중소기업 또는 중견기업(1호)");
  if (f.businessType !== "individual") {
    const min = installmentFbShareThresholdPercent(f.businessType);
    if ((f.sharePercent ?? 0) < min || !atLeastYears(f.shareHeldSince, dayAfter(f.deathDate), MIN_YEARS)) {
      unmet.push(`최대주주등 지분 ${min}% 이상 5년 이상 계속 보유(2호가목)`);
    }
  }
  if (!atLeastYears(f.managedSince, dayAfter(f.deathDate), MIN_YEARS)) unmet.push("피상속인 5년 이상 계속 경영(2호나목)");
  if (!ceoTenureMet(f)) unmet.push("피상속인 대표이사 재직 기간(2호나목)");
  if (!f.heirIsAdult) unmet.push("상속인 18세 이상(3호가목)");
  if (!f.heirOfficerByDeadline) unmet.push("신고기한까지 임원 취임(3호나목)");
  if (!f.heirCeoWithinTwoYears) unmet.push("신고기한부터 2년 이내 대표이사 취임(3호나목)");
  return unmet;
}
