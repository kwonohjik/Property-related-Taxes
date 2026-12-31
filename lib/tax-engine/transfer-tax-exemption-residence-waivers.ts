/**
 * §155의2(장기저당담보주택)·§155의3(상생임대주택) 거주기간 제한 면제 + §159의4 표2 거주 2년 요건 술어.
 *
 * `transfer-tax-exemption-requirements.ts`에서 800줄 정책으로 분리했다(OH-22 작업 중 803줄 도달).
 * 이 파일은 그 파일을 import하지 않는다(의존은 한 방향). 원 파일이 재export해 기존 import 경로를 지킨다.
 */
import type { TransferTaxInput } from "./types/transfer.types";
import { resolveLthdTable2Era } from "./data/lthd-table2-era";
import { periodEndFrom, isOnOrBeforeDeadline } from "./civil-period";
import { differenceInMonths } from "./utc-date";

/**
 * §155의2 적용 개시일 — 2005-01-01.
 *
 * 대통령령 제18705호(2005-02-19) 부칙 제11조: 「제155조의2의 개정규정은 이 영 **시행일이 속하는
 * 과세기간에 양도하는 분**부터 적용한다」. 시행일 2005-02-19가 속하는 과세기간 = 2005년.
 * ⇒ 2005-01-01 이후 양도분부터. 그 전 양도에 이 특례를 적용하면 법 근거 없는 유리 적용이다.
 */
export const LONG_TERM_MORTGAGE_EFFECTIVE_DATE = new Date("2005-01-01");
/** §155의2①1호 — 계약체결일 현재 가입자 나이. 2025-12-30 개정은 부처명만 바꿨다(요건 불변, 실독). */
export const LONG_TERM_MORTGAGE_MIN_AGE = 60;
/** §155의2①2호 — 계약기간(년) */
export const LONG_TERM_MORTGAGE_MIN_CONTRACT_YEARS = 10;

/** §155의3①1호 — 상생임대차계약 체결 기간 (2024-11-12 개정으로 2026-12-31까지 연장) */
export const WIN_WIN_CONTRACT_START = new Date("2021-12-20");
export const WIN_WIN_CONTRACT_END = new Date("2026-12-31");
/** §155의3①1호 — 임대보증금·임대료 증가율 상한 「100분의 5」 */
export const WIN_WIN_MAX_INCREASE_PCT = 5;
/** §155의3①2호 — 직전임대차계약 임대기간 「1년 6개월」 */
export const WIN_WIN_PRIOR_LEASE_MIN_MONTHS = 18;
/** §155의3①3호 — 상생임대차계약 임대기간 「2년」 */
export const WIN_WIN_LEASE_MIN_MONTHS = 24;

/**
 * §155의3① 양도기한 — 2026-09-30 개정(대통령령 제36737호) 부칙 제1조 시행일. 이 날 **전** 양도에는
 * 양도기한 자체가 없었다(개정 전 문언 실독 — MST 286211 「… 양도하는 경우에는」, 기한 문구 없음).
 * 이 조문만의 별도 적용례(부칙 제2조)가 없어 **일반 원칙**(부칙 제1조)대로 시행일 이후 양도부터
 * 적용한다 — 체결·임대 시점이 그 전이어도 **양도가 시행일 이후**면 새 기한이 걸린다.
 */
export const WIN_WIN_TRANSFER_DEADLINE_EFFECTIVE_DATE = new Date("2026-10-01");
/** §155①(2026 개정) 본문 괄호 — 이 날 이전에 ①3호 임대기간이 종료되면 고정 기한(아래)을 쓴다. */
export const WIN_WIN_LEASE_END_EARLY_CUTOFF = new Date("2026-12-31");
/** 위 조건 충족 시 양도기한 — 「2027년 12월 31일까지로 한다」. */
export const WIN_WIN_TRANSFER_DEADLINE_EARLY_FIXED = new Date("2027-12-31");
/** 일반 규칙의 상한 — 「… 과 2029년 12월 31일 중 빠른 날」. */
export const WIN_WIN_TRANSFER_DEADLINE_CAP = new Date("2029-12-31");

/**
 * ⑤·⑧ 게이트 — 양도일이 2026 개정 양도기한 적용 구간(2026-10-01 이후)인가.
 * UI(①3호 임대기간 종료일 입력 요구)·validate가 엔진(`qualifiesWinWinRental`)과 같은 경계를 쓴다.
 */
export function isWinWinDeadlineEraApplicable(transferDate: Date | undefined): boolean {
  return !!transferDate && transferDate.getTime() >= WIN_WIN_TRANSFER_DEADLINE_EFFECTIVE_DATE.getTime();
}

/**
 * ⑤·⑧ 게이트 — 임대기간 종료일을 **입력해야 결론이 정해지는** 양도인가 (결정 #45).
 *
 * §155의3①의 양도기한은 종료일이 언제든 2027-12-31 이후다(종료일이 2026-12-31 이전이면 고정 2027-12-31,
 * 그 뒤면 「종료일부터 1년」이라 2027-12-31보다 늦다 — `resolveWinWinTransferDeadline`). 그래서 시행일(2026-10-01)
 * 이후 2027-12-31까지의 양도는 종료일이 없어도 기한을 충족한다 — 종료일이 결론을 바꾸지 못한다.
 * 그 뒤 양도부터만 종료일이 결론을 가른다. 엔진(`qualifiesWinWinRental`)·⑧·고지가 이 한 술어를 쓴다.
 */
export function isWinWinLeaseEndDateRequired(transferDate: Date | undefined): boolean {
  return (
    !!transferDate &&
    isWinWinDeadlineEraApplicable(transferDate) &&
    !isOnOrBeforeDeadline(transferDate, WIN_WIN_TRANSFER_DEADLINE_EARLY_FIXED)
  );
}

/**
 * §155의3① 본문(2026 개정) — 상생임대주택 **양도기한** 말일.
 *
 * 「제3호에 따른 임대기간이 종료된 날부터 1년이 되는 날과 2029년 12월 31일 중 빠른 날까지(2026년
 * 12월 31일 이전에 해당 임대기간이 종료되는 경우에는 2027년 12월 31일까지로 한다)」
 *
 * 「~이 되는 날」은 초일불산입 + 응당일 전날(민법 §160②) — `periodEndFrom`과 같은 산식(temporary-
 * two-house-deadline-era.ts의 「~이 되는 날」 선례와 동일 규약). 반환값은 역상 말일이고, 실제
 * 충족 여부 비교는 호출부가 `isOnOrBeforeDeadline`(민법 §161 토요일·공휴일 익일 반영)로 한다.
 */
export function resolveWinWinTransferDeadline(leaseEndDate: Date): Date {
  if (leaseEndDate.getTime() <= WIN_WIN_LEASE_END_EARLY_CUTOFF.getTime()) {
    return WIN_WIN_TRANSFER_DEADLINE_EARLY_FIXED;
  }
  const plusOneYear = periodEndFrom(leaseEndDate, 1);
  return plusOneYear.getTime() < WIN_WIN_TRANSFER_DEADLINE_CAP.getTime()
    ? plusOneYear
    : WIN_WIN_TRANSFER_DEADLINE_CAP;
}

/**
 * §155의2 장기저당담보 **계약 요건**(①1~3호) 충족 + ③ 미해당 여부.
 *
 * 🔑 주택 수 구조(①의 1주택 / ②의 동거봉양 합가 2주택)는 **여기서 보지 않는다** —
 *    그 게이트는 호출부(`checkExemptionCore`의 분기)가 이미 하고 있고, 여기에 또 두면
 *    같은 판정이 두 곳에 생긴다.
 */
export function qualifiesLongTermMortgageContract(
  input: Pick<TransferTaxInput, "transferDate" | "longTermMortgageHouse">,
): boolean {
  const m = input.longTermMortgageHouse;
  if (!m) return false;
  // 부칙 제11조 — 2005년 과세기간 이후 양도분부터.
  if (input.transferDate < LONG_TERM_MORTGAGE_EFFECTIVE_DATE) return false;
  // ③ 계약기간 만료 이전 양도 → ①② 부적용.
  if (m.transferredBeforeMaturity) return false;
  return (
    m.borrowerAgeAtContract >= LONG_TERM_MORTGAGE_MIN_AGE &&
    m.contractYears >= LONG_TERM_MORTGAGE_MIN_CONTRACT_YEARS &&
    m.maturityLumpSumRepayment === true
  );
}

/**
 * §155의2①② **거주기간 면제** 성립 여부.
 *
 * 법문이 면제 대상을 「**장기저당담보주택은**」으로 한정하므로, ②에서 먼저 양도하는 주택이
 * 담보주택이 아니면 1주택 의제만 서고 거주요건은 그대로 본다.
 *
 * 🔴 이 술어를 `meetsOneHouseResidenceRequirement`(공통)에 넣지 않는다 — 넣으면 일시적 2주택
 *    (§155①)·혼인 합가(§155⑤) 같은 **다른 의제 경로에도 면제가 샌다**. §155의2①은 「국내에
 *    1주택을 소유한 1세대」, ②는 「동거봉양 합가」로 각각 한정돼 있어 법 근거가 없다.
 *    ⇒ 호출부 두 곳(1주택 E-4 · §155의2② 분기)에서만 주입한다.
 */
export function qualifiesLongTermMortgageResidenceExemption(
  input: Pick<TransferTaxInput, "transferDate" | "longTermMortgageHouse">,
): boolean {
  return (
    qualifiesLongTermMortgageContract(input) &&
    input.longTermMortgageHouse?.isTransferredHouseMortgaged === true
  );
}

/**
 * §155의3①1호 「1세대가 주택을 **취득한 후** 해당 주택에 대하여 임차인과 체결한 직전 임대차계약」(승계 계약 제외)의
 * 날짜 하한 — **새 입력 없이 결정되는 부분**만 다룬다.
 *
 * 상생임대차계약은 직전임대차계약 **뒤**에 체결되므로, 상생 체결일이 취득일 이전이거나 같은 날이면
 * 직전임대차는 취득 전에 체결된 계약이라 1호가 성립할 수 없다. 반대로 「취득 후 N개월 안에 체결」 같은 하한은
 * 만료 전 재계약(갱신) 때문에 날짜만으로 정할 수 없어 여기서 단정하지 않는다. 직전 계약이 승계 계약인지는
 * 입력이 있어야 하는 별도 사실이다(확인 필요).
 *
 * 🔑 동일세대 상속(`sameHouseholdInheritance`)은 판정하지 않는다 — 1세대가 피상속인 취득 때부터 소유해 온 주택이라
 *    「취득」 기준일이 상속개시일이 아닐 수 있고, 이를 정한 해석례를 확인하지 못했다. 법 근거 없이 불리하게
 *    적용하지 않는다(종전 동작 유지).
 *
 * ⑧(판정 메뉴·부담부증여)과 엔진 `qualifiesWinWinRental`이 **이 한 함수**를 쓴다.
 */
export function winWinContractNotAfterAcquisition(
  winWinContractDate: Date,
  acquisitionDate: Date | undefined,
  opts: { sameHouseholdInheritance?: boolean } = {},
): boolean {
  if (opts.sameHouseholdInheritance || !acquisitionDate) return false;
  return winWinContractDate.getTime() <= acquisitionDate.getTime();
}

/**
 * ①3호 — 상생임대차 임대기간이 계약 체결일부터 양도일까지보다 길 수는 없다(③ 월력 계산 · 1개월 미만은 1개월).
 * 엔진과 ⑧(`winWinRentalFieldErrors`)이 같이 쓴다.
 */
export function winWinLeaseExceedsElapsed(winWinContractDate: Date, transferDate: Date, leaseMonths: number): boolean {
  return leaseMonths > differenceInMonths(transferDate, winWinContractDate) + 1;
}

/**
 * ①1호 「주택을 취득한 후 … 체결한 직전 임대차」 — 직전·상생 임대기간은 겹치지 않고 모두 취득 뒤라, 합이 취득일부터 양도일까지보다
 * 길 수 없다(③ 1개월 미만은 1개월 — 계약별 올림 2건). 동일세대 상속·취득일 미상은 보지 않는다(①1호 날짜 하한과 같은 범위).
 * 엔진과 ⑧(`winWinRentalFieldErrors`)이 같이 쓴다.
 */
export function winWinLeasesExceedHolding(
  acquisitionDate: Date | undefined,
  transferDate: Date,
  months: { prior: number; winWin: number },
  opts: { sameHouseholdInheritance?: boolean } = {},
): boolean {
  if (opts.sameHouseholdInheritance || !acquisitionDate) return false;
  return months.prior + months.winWin > differenceInMonths(transferDate, acquisitionDate) + 2;
}

/**
 * §155의3① 상생임대주택 요건(1~3호) 충족 여부.
 *
 * 🔑 이것은 **의제가 아니라 거주기간 제한 면제**다. 성립해도 주택 수는 그대로이고
 *    중과 배제(§167의10①15호)와도 무관하다 — 15호는 「제155조 또는 조세특례제한법」만 열거한다.
 * 🔑 ①의 괄호가 「제155조, 제155조의2, 제156조의2, 제156조의3 및 그 밖의 법령에 따라 1세대1주택으로
 *    **보는 경우를 포함**」이므로 **의제 1주택 세대에도 적용**된다 ⇒ 공통 술어에 둔다.
 */
export function qualifiesWinWinRental(
  input: Pick<TransferTaxInput, "winWinRentalHouse"> &
    // 키는 **필수**다(값만 `undefined` 허용) — 호출부가 취득일을 빠뜨리면 컴파일이 막는다. 조용히 날짜 하한을 건너뛰지 않게.
    { acquisitionDate: Date | undefined } &
    Partial<Pick<TransferTaxInput, "transferDate" | "decedentSameHouseholdBeforeInheritance">>,
): boolean {
  const w = input.winWinRentalHouse;
  if (!w) return false;
  // ①1호 「취득한 후 … 체결한 직전 임대차」 — 상생 체결일이 취득일 이전·당일이면 성립할 수 없다.
  if (
    winWinContractNotAfterAcquisition(w.winWinContractDate, input.acquisitionDate, {
      sameHouseholdInheritance: input.decedentSameHouseholdBeforeInheritance === true,
    })
  ) {
    return false;
  }
  const requirements1to3 =
    w.winWinContractDate >= WIN_WIN_CONTRACT_START &&
    w.winWinContractDate <= WIN_WIN_CONTRACT_END &&
    w.increaseRatePct <= WIN_WIN_MAX_INCREASE_PCT &&
    w.priorLeaseMonths >= WIN_WIN_PRIOR_LEASE_MIN_MONTHS &&
    w.winWinLeaseMonths >= WIN_WIN_LEASE_MIN_MONTHS;
  if (!requirements1to3) return false;
  if (input.transferDate && winWinLeaseExceedsElapsed(w.winWinContractDate, input.transferDate, w.winWinLeaseMonths)) return false;
  if (
    input.transferDate &&
    winWinLeasesExceedHolding(input.acquisitionDate, input.transferDate, { prior: w.priorLeaseMonths, winWin: w.winWinLeaseMonths }, {
      sameHouseholdInheritance: input.decedentSameHouseholdBeforeInheritance === true,
    })
  ) {
    return false;
  }
  // 2026 개정(제36737호) 양도기한 — 시행일(2026-10-01) 전 양도는 기한이 없다(종전 동작 유지).
  // `transferDate` 미주입 호출(과거 호출부·일부 테스트)도 같다 — 새 기한을 판정할 수 없는 호출을
  // 과거 동작으로 소급 적용하지 않는다(법 근거 없이 불리하게 적용하지도 않는다).
  if (!input.transferDate || input.transferDate.getTime() < WIN_WIN_TRANSFER_DEADLINE_EFFECTIVE_DATE.getTime()) {
    return true;
  }
  // 시행일 이후 양도 — 종료일이 없어도 양도기한은 2027-12-31 이전이 될 수 없다(`isWinWinLeaseEndDateRequired`).
  // 그 날까지의 양도는 종료일 없이 성립하고(결정 #45), 그 뒤 양도는 종료일이 있어야 기한을 정할 수 있다 —
  // 미입력이면 법 근거 없이 유리하게(기한 없음으로) 보지 않는다 — 불성립.
  if (!w.winWinLeaseEndDate) return !isWinWinLeaseEndDateRequired(input.transferDate);
  return isOnOrBeforeDeadline(input.transferDate, resolveWinWinTransferDeadline(w.winWinLeaseEndDate));
}

/** 「소득세법 시행령」 §159의4 — 표2 대상 「보유기간 중 **거주기간이 2년 이상**」. */
export const TABLE2_MIN_RESIDENCE_YEARS = 2;

/**
 * §159의4 표2의 **거주 2년 요건** 충족 여부 — 표2 게이트의 단일 소스.
 *
 * §155의3①이 「제154조제1항, 제155조제20항제1호 및 **제159조의4**를 적용할 때 해당 규정에 따른
 * 거주기간의 제한을 받지 않는다」고 **명시**하므로 상생임대주택은 이 요건이 면제된다.
 *
 * 🔴 이 술어를 만든 이유는 게이트가 **여러 곳에 흩어져 있기** 때문이다(단건 경로만 5곳: 본체·
 *    컴패니언 부수토지·§95⑤ 용도변경·§98의2 특칙·표시 문구). 한 곳만 고치면 「공제율은 표2인데
 *    문구는 표1」 같은 축 어긋남이 난다(`feedback_enumerate_all_write_sites_before_fixing`).
 *
 * @param table2ResidenceYears §154⑧3호 통산을 반영한 거주 연수(호출부가 이미 계산해 둔 값을 받는다 —
 *   여기서 다시 계산하면 통산 규칙이 두 벌이 된다).
 *
 * OH-31 — 거주 2년 요건은 **2020-01-01 이후 양도분**부터다(시행령 §159의3 <개정 2018.10.23>,
 * 대통령령 제29242호 부칙 제1조 단서·제3조). 2009-01-01~2019-12-31 양도분은 요건이 없다
 * (`data/lthd-table2-era.ts`). `transferDate`가 없는 호출(겸용주택 — 2022년 이후 양도만)은 현행대로 본다.
 */
export function meetsTable2ResidenceRequirement(
  input: Parameters<typeof qualifiesWinWinRental>[0],
  table2ResidenceYears: number,
): boolean {
  if (input.transferDate && resolveLthdTable2Era(input.transferDate) === "holding_8pct") return true;
  return table2ResidenceYears >= TABLE2_MIN_RESIDENCE_YEARS || qualifiesWinWinRental(input);
}
