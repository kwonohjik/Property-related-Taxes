/**
 * 상속세·증여세 연부연납 일정표 (상증법 §71·§72, 상증령 §68·§69)
 *
 * 신고기한 즉납 1회 + 매년 분할납부. 상속개시일(상속세)·신청일(증여세)로 기간 상한(§71②)을,
 * 신청일(=신고기한)로 가산금 가산율 적용 방법(상증령 §69·부칙)을 시기 구분한다.
 * 설계: docs/02-design/features/inheritance-installment-payment.design.md (§11 증여세)
 */

import { addDays, addYears, differenceInCalendarDays } from "../utc-date";
import { nationalTaxDeadlineEnd } from "../civil-period";
import { safeMultiplyThenDivide } from "../tax-utils";
import {
  CURRENT_SURCHARGE_RATE,
  SURCHARGE_TABLE_START,
  lookupSurchargePeriod,
  surchargeRateBoundariesWithin,
} from "../data/installment-surcharge-rates";

// ============================================================
// 연부연납 일정표 (상속세 — §71·§72·§68·§69) — 신규 엔진
// 설계: docs/02-design/features/inheritance-installment-payment.design.md
// ============================================================

/** 연부연납 신청 가능 최소 세액: 2천만원 **초과** (§71①) */
const INSTALLMENT_ELIGIBILITY_THRESHOLD = 20_000_000;

/** 각 회분 분할납부세액 최소: 1천만원 **초과** (§71② 단서, 시행령 §68①) */
const MIN_PER_INSTALLMENT = 10_000_000;

/** 일반 상속재산 최대 연부연납 기간 (§71②1나) — 2022.1.1. 이후 상속개시분 */
const INHERITANCE_GENERAL_MAX_YEARS = 10;

/** 2022.1.1. 전 상속개시분 일반 상속재산 최대 기간 (2021.1.1. 시행 §71②2호 「허가일부터 5년」) */
const INHERITANCE_GENERAL_MAX_YEARS_PRE_2022 = 5;

/** §71② 기간 연장 개정(법률 제18591호) 적용 시작 — 부칙 제2조: 시행(2022.1.1.) 이후 상속개시분부터 */
const PERIOD_EXTENSION_START = Date.UTC(2022, 0, 1);

/**
 * 상증령 §69 「연부연납 신청일 현재」 문언 신설(영 제26960호, 2016.2.5.) — 부칙 제2조·제8조: 시행 이후 상속개시분부터.
 * 그 전 상속개시분은 문언 없는 종전 §69(조심2017서2859 합동회의 「신청 당시」 vs 법원 「기간별」 — 사용자 결정: 합동회의).
 */
const OLD_SURCHARGE_TEXT_END = Date.UTC(2016, 1, 5);

/** 상증령 §69 개정(영 제30391호, 2020.2.11.) — 신청일 현재 → 각 회분 납부일 현재 (부칙 제12조: 이후 신청분부터) */
const SURCHARGE_PAYMENT_DATE_RULE_START = Date.UTC(2020, 1, 11);

/** 상증령 §69② 신설(영 제33278호, 2023.2.28.) — 율 변경 전 기간은 변경 전 율 (부칙 제9조①: 이후 납부분부터) */
const SURCHARGE_SPLIT_RULE_START = Date.UTC(2023, 1, 28);

/** 가업상속재산 최대 연부연납 기간 (§71②1가, 모드 A 균등) — 기존 FAMILY_BUSINESS_MAX_YEARS와 동일값, 명칭 충돌 회피 */
const FB_INSTALLMENT_MAX_YEARS = 20;

/** 가업상속 거치 기간 (모드 B, §71②1가 후단) */
const FB_INSTALLMENT_GRACE_YEARS = 10;

/**
 * 연부연납 적격 판정 (§71①). 무거운 일정 계산 없이 적격만 판정 — 인쇄 게이트·요약용.
 */
export function isInstallmentEligible(finalTax: number): boolean {
  return finalTax > INSTALLMENT_ELIGIBILITY_THRESHOLD;
}

/**
 * 상속개시일별 일반 상속재산 연부연납 기간 상한 (§71②).
 * 2022.1.1. 이후 상속개시 10년, 그 전 5년 (법률 제18591호 부칙 제2조).
 */
export function inheritanceGeneralMaxYears(eventDate: Date): number {
  return eventDate.getTime() >= PERIOD_EXTENSION_START
    ? INHERITANCE_GENERAL_MAX_YEARS
    : INHERITANCE_GENERAL_MAX_YEARS_PRE_2022;
}

/** 증여세 최대 연부연납 기간 (§71②2호나) */
const GIFT_GENERAL_MAX_YEARS = 5;

/** 조특법 §30의6 과세특례 증여재산 최대 기간 (§71②2호가, 법률 제19932호 신설) */
const GIFT_SPECIAL_TREATMENT_MAX_YEARS = 15;

/** §71②2호가 적용 시작 — 부칙 제19932호 제5조: 시행(2024.1.1.) 이후 증여세 신고기한 내 신청분부터 */
const GIFT_SPECIAL_TREATMENT_START = Date.UTC(2024, 0, 1);

/**
 * 증여세 연부연납 기간 상한 (§71②2호). 2024.1.1. 이후 신고기한 내 신청한 §30의6 과세특례분 15년,
 * 그 밖에는 5년 (법률 제19932호 부칙 제5조 — 「신고기한 내에 연부연납을 신청하는 경우부터」).
 * `filingDeadline`은 달력상 신고기한이다. 신청할 수 있는 마지막 날은 국세기본법 §5①로 늘어난
 * 신고기한이라 그 날로 가른다(달력상 2023-12-31(일) → 2024-01-02 신청 가능 → 15년).
 */
export function giftMaxYears(filingDeadline: Date, specialTreatment: boolean): number {
  const lastApplicationDate = nationalTaxDeadlineEnd(filingDeadline).end;
  return specialTreatment && lastApplicationDate.getTime() >= GIFT_SPECIAL_TREATMENT_START
    ? GIFT_SPECIAL_TREATMENT_MAX_YEARS
    : GIFT_GENERAL_MAX_YEARS;
}

/**
 * 가산율 적용 방법에 관한 부칙 선택권 (신청 시기에 따라 일부만 의미가 있다).
 * - elect2020Amendment: 2020.2.11. 전 신청자가 2020.2.11. 이후 납부분부터 개정 §69(납부일 현재)를 적용
 *   (영 제30391호 부칙 제12조 단서)
 * - optOut2023Split: 2023.2.28. 전 허가받은 자가 §69②(율 변경 전 기간은 변경 전 율)를 적용하지 않음
 *   (영 제33278호 부칙 제9조②·③)
 */
export interface SurchargeElections {
  elect2020Amendment?: boolean;
  optOut2023Split?: boolean;
}

export type FamilyBusinessInstallmentMode = "straight20" | "grace10";

export interface InstallmentScheduleInput {
  /**
   * 연부연납 대상금액 (상속세·증여세 납부세액). 증여 = 결정세액, 상속 = 결정세액 − §74 징수유예
   * (호출부 inheritancePayableBaseTax — §71① 「납부세액」 정의는 명문 없음, 재산상속46014-1877 축 · 확인 필요)
   */
  finalTax: number;
  /** 세목 — 기본 상속세. 증여세는 §71②2호 기간(5년·§30의6 15년)을 쓰고 가업상속 분기는 없다 */
  taxKind?: "inheritance" | "gift";
  /** 증여세: 조특법 §30의6 과세특례를 적용받은 증여재산 (§71②2호가) */
  giftSpecialTreatment?: boolean;
  /**
   * 증여세: §30의6 특례분과 함께 일반 과세분(일반 스트림 세액)도 있는가. 두 부분의 기간(15년·5년)이
   * 갈리는데 연부연납 대상금액을 나누는 산식(상증령 §68)이 없어 일정표를 만들지 않는다.
   */
  giftHasOrdinaryPortion?: boolean;
  /**
   * 상속개시일(상속세) 또는 증여일(증여세) — 상속세 §71② 기간 상한 시기 구분(부칙 제18591호 제2조),
   * 상증령 §69 「신청일 현재」 문언 신설(영 제26960호 부칙 제2조: 상속개시·증여받는 분부터) 시기 구분
   */
  eventDate: Date;
  /**
   * 연부연납 허가일 — 회차 1.. 납부기한 = 허가일부터 매년(§71②). 미입력이면 신고기한을 허가일로 본다
   * (신고기한에 신청하고 국세징수법 §18①1~4호 담보를 제공하면 신청일에 허가 의제, §71① 후단).
   */
  permitDate?: Date;
  /** 신고·납부기한 = 상속개시일이 속하는 달의 말일부터 6개월 (§67①, 해외 9개월) / 증여일 말일부터 3개월 (§68①) */
  filingDeadline: Date;
  /** 사용자 희망 연부연납 기간(년) — 일반분 상한(≤10) 적용 */
  requestedYears: number;
  /** 가업상속재산 분기 (옵션, §68②) */
  familyBusiness?: {
    /** 가업상속재산가액 (result.familyBusinessDeductionDetail.finalValue) */
    familyBusinessValue: number;
    /** 가업상속공제액 (result.familyBusinessDeduction) */
    familyBusinessDeduction: number;
    /** 총상속재산가액 (result.grossEstateValue) */
    grossEstateValue: number;
    /** 납부방식: 20년 균등 / 10년 거치+10년 (확인필요①, 기본 straight20) */
    mode: FamilyBusinessInstallmentMode;
  };
  /** 미래 회차 가산율 (decimal, 사용자 입력, 기본 현행 3.1%) */
  futureSurchargeRate?: number;
  /** 가산율 적용 방법 부칙 선택권 (상증령 §69 부칙) */
  surchargeElections?: SurchargeElections;
  /** 과거/미래 경계 (호출처 주입 — 엔진 내부 Date.now 금지) */
  today: Date;
}

export interface InstallmentScheduleRow {
  /** 회차 (0 = 신고기한 즉납, 1.. = 연부연납) */
  installmentNo: number;
  /** 납부일자 */
  dueDate: Date;
  /** 납부원금 */
  principal: number;
  /** 연부연납 가산금 (§72) */
  surcharge: number;
  /** 합계 (원금 + 가산금) */
  total: number;
  /** 세그먼트 — 가업상속 분기 표시용 */
  segment: "general" | "family_business";
}

export interface InstallmentScheduleResult {
  eligible: boolean;
  requestedYears: number;
  /** 1천만원 단서로 자동 단축된 실제 일반분 기간 */
  appliedYears: number;
  autoShortened: boolean;
  /** 연부연납 허가 총세액 = finalTax − 신고기한 즉납분 합계 */
  deferredTotal: number;
  /** 회차별 행 (연도 기준 세그먼트 합산) */
  rows: InstallmentScheduleRow[];
  totalPrincipal: number;
  totalSurcharge: number;
  grandTotal: number;
  notes: string[];
  /** 일정표를 만들지 않는 사유 (예: 2022.1.1. 전 상속개시 가업상속재산분) — 있으면 rows는 빈 배열 */
  unsupportedReason?: string;
}

/** 내부: 한 세그먼트(일반분 또는 가업분)의 회차별 원금·base 산정 */
interface SegmentInstallment {
  installmentNo: number;
  dueDate: Date;
  principal: number;
  /** §72 가산금 base (당해 회차 가산금 산정 잔액) */
  base: number;
  /** 직전 납부기한(가산금 일수 기산점) */
  prevDue: Date;
}

/**
 * 회차별 가산율 적용 방법 (상증령 §69 시기 구분). 신청일·허가일은 신고기한으로 본다.
 * - application_date: 연부연납 신청일 현재 율 고정 — 2020.2.11. 전 신청
 *   (2016.2.5. 시행 §69 「신청일 현재」, 그 전 상속분은 조심2017서2859 합동회의 「신청 당시 이자율」)
 * - payment_date: 각 회분 납부일 현재 율 한 가지 — 2020.2.11. 시행 §69
 * - split: 기간 중 율이 바뀌면 바뀌기 전 기간은 이전 율 — 2023.2.28. 시행 §69②
 */
type SurchargeMethod = "application_date" | "payment_date" | "split";

function surchargeMethodFor(
  applicationDate: Date,
  permitDate: Date,
  dueDate: Date,
  elections: SurchargeElections,
): SurchargeMethod {
  const app = applicationDate.getTime();
  const due = dueDate.getTime();
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START) {
    // 부칙 제12조: 종전 신청분은 종전 규정. 단서 선택 시 2020.2.11. 이후 납부분부터 개정규정.
    if (!elections.elect2020Amendment || due < SURCHARGE_PAYMENT_DATE_RULE_START) {
      return "application_date";
    }
  }
  if (due < SURCHARGE_SPLIT_RULE_START) return "payment_date";
  // 부칙 제9조②: 2023.2.28. 전 허가받은 자는 §69② 적용 안 함을 선택할 수 있다.
  if (permitDate.getTime() < SURCHARGE_SPLIT_RULE_START && elections.optOut2023Split) {
    return "payment_date";
  }
  return "split";
}

/**
 * §72 가산금 — base × (prevDue 다음날 ~ curDue 일수) × 율 / 365.
 * - application_date: 신청일 현재 고시율 한 가지
 * - payment_date: 납부일(curDue) 현재 고시율 한 가지 (납부일이 today 이후면 미래 입력율)
 * - split: 가산율 변경일·today 경계로 나눠 안분. 변경일 당일부터 새 율(§69② 「변경 전의 기간」).
 *   과거 구간은 고시 연혁율, today 이후 구간은 미래 입력율.
 * - 직전 납부기한부터 만 1년 단위: 꽉 찬 1년은 그 해 실제 일수로, 남는 1년 미만 일수는 365로 나눈다
 *   (만 1년 = 연이율 그대로 — 윤년도 같다. 교재 9.(1) 사례 방식, 사용자 결정 2026-12-07)
 * - 10원 미만 끝수 버림 (국고금 관리법 §47①)
 */
function calcSurcharge(
  base: number,
  prevDue: Date,
  curDue: Date,
  today: Date,
  futureRate: number,
  method: SurchargeMethod,
  applicationDate: Date,
): number {
  if (base <= 0 || differenceInCalendarDays(curDue, prevDue) <= 0) return 0;

  // 율 구간 (a, b] = a 다음날 ~ b, 각 구간의 율. perDay = 일 단위 고시 율(2011.4.11. 전).
  const rateSegments: { a: Date; b: Date; rate: number; perDay?: boolean }[] = [];
  const historical = (d: Date) => {
    const p = lookupSurchargePeriod(d);
    return { rate: p.rate, perDay: p.perDay === true };
  };
  if (method === "application_date") {
    rateSegments.push({ a: prevDue, b: curDue, ...historical(applicationDate) });
  } else if (method === "payment_date") {
    rateSegments.push({
      a: prevDue,
      b: curDue,
      ...(curDue.getTime() > today.getTime() ? { rate: futureRate } : historical(curDue)),
    });
  } else {
    // 변경일 f의 전날까지가 변경 전 기간 → 경계점 = f − 1일
    const points: Date[] = [
      prevDue,
      ...surchargeRateBoundariesWithin(prevDue, curDue).map((f) => addDays(f, -1)),
      curDue,
    ];
    if (today.getTime() > prevDue.getTime() && today.getTime() < curDue.getTime()) {
      points.push(today);
    }
    points.sort((x, y) => x.getTime() - y.getTime());
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      if (differenceInCalendarDays(points[i + 1], a) <= 0) continue;
      // 구간 첫날(a 다음날) 기준 율: today 이후면 미래 입력율, 아니면 고시 연혁율
      rateSegments.push({
        a,
        b: points[i + 1],
        ...(a.getTime() >= today.getTime() ? { rate: futureRate } : historical(addDays(a, 1))),
      });
    }
  }

  // 만 1년 단위(역(曆), 민법 §160) 구간: 직전 납부기한부터 1년씩. 꽉 찬 1년은 그 해 실제 일수(365·366)로,
  // 남는 1년 미만은 365로 나눈다 → 만 1년 = 연이율 그대로(윤년 포함). 교재 9.(1) 사례 4회 3,600,000 일치.
  const yearChunks: { from: Date; to: Date; denom: number }[] = [];
  for (let start = prevDue; start.getTime() < curDue.getTime(); ) {
    const next = addYears(start, 1);
    if (next.getTime() <= curDue.getTime()) {
      yearChunks.push({ from: start, to: next, denom: differenceInCalendarDays(next, start) });
      start = next;
    } else {
      yearChunks.push({ from: start, to: curDue, denom: 365 });
      break;
    }
  }

  // 정수 연산(BigInt): Σ base × 일수 × (율×1e6) × (LCM/분모) → 마지막에 LCM×1e6로 1회 절사.
  // 분모 365·366의 최소공배수로 모아 부동소수 오차 회피([[feedback_safemul_decimal_apportion_precision]]).
  const SCALE = 1_000_000n; // 율 정밀도 (0.018 → 18000)
  const LCM = 365n * 366n; // 365 = 5·73, 366 = 2·3·61 → 서로소
  const maxTime = (x: Date, y: Date) => (x.getTime() >= y.getTime() ? x : y);
  const minTime = (x: Date, y: Date) => (x.getTime() <= y.getTime() ? x : y);
  let accNumerator = 0n;
  for (const seg of rateSegments) {
    const ratePerScale = BigInt(Math.round(seg.rate * Number(SCALE)));
    for (const chunk of yearChunks) {
      const days = differenceInCalendarDays(minTime(seg.b, chunk.to), maxTime(seg.a, chunk.from));
      if (days <= 0) continue;
      // 일 단위 고시 율(rate = 일 율 × 365)은 윤년 꽉 찬 1년도 366일치 — 분모를 365로 고정
      const denom = seg.perDay ? 365n : BigInt(chunk.denom);
      accNumerator += BigInt(base) * BigInt(days) * ratePerScale * (LCM / denom);
    }
  }
  // 국고금 관리법 §47①: 국고금 수입에서 10원 미만 끝수는 계산하지 않는다(회분별 가산금).
  return Number((accNumerator / (LCM * SCALE) / 10n) * 10n);
}

/**
 * 분할 원금의 10원 미만 버림 — 버린 끝수는 호출부가 첫 회분에 합산한다
 * (국고금 관리법 §47① · 시행령 §109조의2①2호: 분할금액의 끝수는 최초의 수입금에 합산).
 */
function floorTo10(amount: number): number {
  return Math.floor(amount / 10) * 10;
}

/**
 * 한 세그먼트의 회차별 원금·base 생성.
 * @param segTax     세그먼트 대상금액
 * @param years      연부연납 기간(N) — 회차 0..N (총 N+1회)
 * @param permitDate 연부연납 허가일 — 회차 k(≥1) 납부기한 = 허가일부터 k년(§71② 「허가일부터 N년」).
 *   회차0은 신고기한 즉납, 회차1 가산금 기산은 신고기한 다음 날(§72 1호).
 * @param graceYears 거치 기간(가업 모드 B). 0이면 균등.
 *   >0이면 §71②1가·§68①1호: 거치 회차 0..graceYears-1 원금 0(가산금만),
 *   "허가 후 graceYears년이 되는 날"(회차 graceYears)부터 원금 분할.
 *   매년 원금 = 대상 / (연부연납기간+1) = 대상 / (years-graceYears+1).
 *   ⚠️ 거치기간 가산금은 실무(매년 이자 납부) 기준으로 계상. §72 본문(처음 분할납부세액에
 *      신고기한~첫 납부 일수 합산) 문리해석과 다를 수 있어 세무사 확인 필요(확인필요①).
 */
function buildSegment(
  segTax: number,
  years: number,
  filingDeadline: Date,
  permitDate: Date,
  graceYears: number,
): SegmentInstallment[] {
  const rows: SegmentInstallment[] = [];
  const dueOf = (k: number) => (k === 0 ? filingDeadline : addYears(permitDate, k));
  const prevDueOf = (k: number) => (k <= 1 ? filingDeadline : addYears(permitDate, k - 1));
  const deferredTotal = segTax; // 가산금 base 기준은 허가 총세액(= segTax). 회차0 원금은 별도 차감.

  if (graceYears <= 0) {
    // 균등: 회차 0..N, 회분 = segTax/(N+1)의 10원 미만 버림, 끝수는 회차0(첫 회)에 합산
    const per = floorTo10(segTax / (years + 1));
    let paidAfterDeadline = 0; // 신고기한 이후 납부 누계(가산금 base 차감용)
    const per0 = segTax - per * years; // 회차0(신고기한 즉납) — 끝수 합산
    const deferred = segTax - per0; // §72 허가 총세액
    for (let k = 0; k <= years; k++) {
      const dueDate = dueOf(k);
      const principal = k === 0 ? per0 : per;
      const prevDue = prevDueOf(k);
      // base: 회차0 가산금 없음. 회차1 = deferred 전액. 이후 = deferred − 직전회까지 납부 분할세액
      const base = k === 0 ? 0 : deferred - paidAfterDeadline;
      rows.push({ installmentNo: k, dueDate, principal, base, prevDue });
      if (k >= 1) paidAfterDeadline += principal;
    }
    void deferredTotal;
    return rows;
  }

  // 거치(모드 B, §68①1호): 거치 회차 0..graceYears-1 원금 0(가산금만, base=segTax 전액),
  // "허가 후 graceYears년이 되는 날"(회차 graceYears)부터 원금 분할.
  // 원금 분할 회수 = years−graceYears+1 (anchor 포함 = §68① "+1"). 매년 = 대상/(분할회수).
  const principalCount = years - graceYears + 1; // 예: 20-10+1 = 11
  const per = principalCount > 0 ? floorTo10(segTax / principalCount) : segTax;
  let paid = 0;
  for (let k = 0; k <= years; k++) {
    const dueDate = dueOf(k);
    const prevDue = prevDueOf(k);
    let principal = 0;
    if (k >= graceYears) {
      // 거치 후 첫 원금 회차(k=graceYears)부터. 끝수는 첫 원금 회차에 합산.
      principal = k === graceYears ? segTax - per * (principalCount - 1) : per;
    }
    // 가산금 base: 거치기간(원금 0)에도 매년 잔액(=segTax) × 율 이자 계상(실무 기준).
    const base = k === 0 ? 0 : segTax - paid;
    rows.push({ installmentNo: k, dueDate, principal, base, prevDue });
    if (k >= 1) paid += principal;
  }
  return rows;
}

/**
 * 1천만원 단서(§71②) 충족 최대 일반분 기간 탐색.
 * 회분(segTax/(y+1)의 10원 미만 버림) > 1천만 인 최대 y ∈ [1, cap].
 */
function resolveAppliedYears(segTax: number, requested: number, cap: number): number {
  const ceil = Math.min(Math.max(requested, 1), cap);
  for (let y = ceil; y >= 1; y--) {
    if (floorTo10(segTax / (y + 1)) > MIN_PER_INSTALLMENT) return y;
  }
  return 1; // y=1에서도 미충족이면 1 반환(부적격 note는 호출부에서)
}

/** 가산율 적용 방법 안내 문구 (신청 시기·부칙 선택에 따라) */
function surchargeMethodNotes(
  applicationDate: Date,
  eventDate: Date,
  elections: SurchargeElections,
  isGift: boolean,
): string[] {
  const app = applicationDate.getTime();
  const notes: string[] = [];
  if (app >= SURCHARGE_SPLIT_RULE_START) {
    notes.push(
      "가산금은 각 회분 납부일 현재 가산율을 적용하되, 기간 중 가산율이 바뀌면 바뀌기 전 기간은 바뀌기 전 율로 계산했습니다(상증령 §69②).",
    );
    return notes;
  }
  notes.push("연부연납 신청일을 신고기한으로 보고 가산율 적용 방법을 정했습니다.");
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START && !elections.elect2020Amendment) {
    notes.push(
      eventDate.getTime() < OLD_SURCHARGE_TEXT_END
        ? `2016. 2. 5. 전 ${isGift ? "증여" : "상속개시"} — 당시 상증령 §69에는 「신청일 현재」 문언이 없어, 조세심판원 합동회의(조심2017서2859)에 따라 모든 회차에 연부연납 신청일 현재 가산율을 적용했습니다. 법원은 같은 쟁점에서 기간 중 개정된 가산율을 기간별로 적용해야 한다고 판결했습니다(서울중앙지법 2018가단5121908 등, 국가 상고 대법원 2020다288184·2020다297805 심리불속행 기각) — 관할 세무서·세무사 확인이 필요합니다.`
        : "2020. 2. 11. 전 신청 — 모든 회차에 연부연납 신청일 현재 가산율을 적용했습니다(2016. 2. 5. 시행 상증령 §69).",
    );
    // §69②는 「제1항에도 불구하고」 ①의 납부일 현재 가산율이 기간 중 바뀔 때 나누는 규정이다. 개정을 선택하지 않은
    // 2020.2.11. 전 신청분은 ①이 아니라 종전 §69(신청일 현재 한 가지 율)를 따르므로 ②가 나눌 율이 없다.
    // 2023 부칙 제9조①(「이 영 시행 이후 가산금을 납부하는 경우부터」)은 시기만 정한다.
    notes.push(
      "2023. 2. 28. 이후 납부분도 신청일 현재 가산율 하나로 계산했습니다 — 상증령 §69②는 제1항의 「각 회분 납부일 현재」 가산율이 기간 중 바뀔 때 나누는 규정인데, 2020. 2. 11. 개정을 선택하지 않은 신청분에는 그 제1항이 적용되지 않습니다(영 제30391호 부칙 제12조).",
    );
    return notes;
  }
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START) {
    notes.push(
      "2020. 2. 11. 개정규정 적용을 선택 — 그날 이후 납부분부터 각 회분 납부일 현재 가산율을 적용했습니다(상증령 부칙 제30391호 제12조 단서).",
    );
  } else {
    notes.push("2023. 2. 28. 전 납부분은 각 회분 납부일 현재 가산율을 적용했습니다(2020. 2. 11. 시행 상증령 §69).");
  }
  notes.push(
    elections.optOut2023Split
      ? "상증령 §69② 적용 안 함을 선택 — 2023. 2. 28. 이후 납부분도 납부일 현재 가산율 한 가지로 계산했습니다(상증령 부칙 제33278호 제9조②)."
      : "2023. 2. 28. 이후 납부분은 기간 중 가산율이 바뀌면 바뀌기 전 기간에 바뀌기 전 율을 적용했습니다(상증령 §69②, 부칙 제33278호 제9조①).",
  );
  return notes;
}

/**
 * 연부연납 일정표 계산 (§71·§72·§68·§69).
 */
export function calcInstallmentSchedule(
  input: InstallmentScheduleInput,
): InstallmentScheduleResult {
  const {
    finalTax,
    eventDate,
    filingDeadline,
    requestedYears,
    futureSurchargeRate = CURRENT_SURCHARGE_RATE,
    surchargeElections = {},
    today,
  } = input;
  const permitDate = input.permitDate ?? filingDeadline;
  const isGift = input.taxKind === "gift";
  // 가업상속재산 분기(§71②1호가·§68②)는 상속세 전용
  const familyBusiness = isGift ? undefined : input.familyBusiness;

  const notes: string[] = [];
  const eligible = isInstallmentEligible(finalTax);

  if (!eligible) {
    return {
      eligible: false,
      requestedYears,
      appliedYears: 0,
      autoShortened: false,
      deferredTotal: 0,
      rows: [],
      totalPrincipal: 0,
      totalSurcharge: 0,
      grandTotal: 0,
      notes: ["결정세액이 2천만원 이하 — 연부연납 신청 불가 (상증법 §71①)"],
    };
  }

  // 2010.4.1. 전 신청분 — 가산율 연혁 표가 없다(그 전 고시율 미확보). 신청일 = 신고기한으로 본다.
  if (filingDeadline.getTime() < SURCHARGE_TABLE_START) {
    return {
      eligible: true,
      requestedYears,
      appliedYears: 0,
      autoShortened: false,
      deferredTotal: 0,
      rows: [],
      totalPrincipal: 0,
      totalSurcharge: 0,
      grandTotal: 0,
      notes: [],
      unsupportedReason:
        "연부연납 신청일(신고기한)이 2010. 4. 1. 전입니다. 그 전 신청분의 연부연납 가산율 연혁은 이 계산기에 없어 일정표를 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.",
    };
  }

  const isPre2022 = !isGift && eventDate.getTime() < PERIOD_EXTENSION_START;

  if (
    isGift &&
    input.giftSpecialTreatment &&
    input.giftHasOrdinaryPortion &&
    giftMaxYears(filingDeadline, true) === GIFT_SPECIAL_TREATMENT_MAX_YEARS
  ) {
    return {
      eligible: true,
      requestedYears,
      appliedYears: 0,
      autoShortened: false,
      deferredTotal: 0,
      rows: [],
      totalPrincipal: 0,
      totalSurcharge: 0,
      grandTotal: 0,
      notes: [],
      unsupportedReason:
        "가업승계 과세특례(조특법 §30의6)분과 일반 증여분이 함께 있습니다. 연부연납 기간이 특례분은 15년, 일반분은 5년으로 다른데(상증법 §71②2호), 두 부분의 연부연납 대상금액을 나누는 산식이 법령에 없어 이 일정표는 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.",
    };
  }

  // 2022.1.1. 전 상속개시 가업상속재산분은 기간·거치 구조가 다르다(2021.1.1. 시행 §71②1호:
  // 10년 또는 3년 거치 후 7년, 가업상속재산 비율 50% 이상이면 20년 또는 5년 거치 후 15년).
  // 그 구조를 모델링하지 않으므로 현행 20년 일정을 내지 않고 사유만 돌려준다.
  if (familyBusiness && isPre2022) {
    return {
      eligible: true,
      requestedYears,
      appliedYears: 0,
      autoShortened: false,
      deferredTotal: 0,
      rows: [],
      totalPrincipal: 0,
      totalSurcharge: 0,
      grandTotal: 0,
      notes: [],
      unsupportedReason:
        "2022. 1. 1. 전에 상속이 개시된 가업상속재산분은 연부연납 기간이 현행과 다릅니다(당시 상증법 §71②1호: 허가일부터 10년 또는 허가 후 3년이 되는 날부터 7년, 가업상속재산 비율 50% 이상이면 20년 또는 5년이 되는 날부터 15년). 이 일정표는 그 기간을 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.",
    };
  }

  // ── 가업상속재산분 / 일반재산분 세액 안분 (§68②) ─────────────────
  let fbTax = 0;
  let generalTax = finalTax;
  if (familyBusiness) {
    const denom = familyBusiness.grossEstateValue - familyBusiness.familyBusinessDeduction;
    const numer = familyBusiness.familyBusinessValue - familyBusiness.familyBusinessDeduction;
    if (denom > 0 && numer > 0) {
      fbTax = safeMultiplyThenDivide(finalTax, numer, denom); // 곱 2^53 초과 시 BigInt(2026-12-14)
      if (fbTax > finalTax) fbTax = finalTax;
      generalTax = finalTax - fbTax;
    } else {
      notes.push(
        "가업상속 안분 분모(총상속재산가액−가업상속공제액)가 0 이하 — 일반 상속으로 계산",
      );
    }
  }

  // ── 일반재산분: 1천만원 단서 자동 단축 ────────────────────────────
  const generalMaxYears = isGift
    ? giftMaxYears(filingDeadline, input.giftSpecialTreatment === true)
    : inheritanceGeneralMaxYears(eventDate);
  if (isGift && input.giftSpecialTreatment && generalMaxYears < GIFT_SPECIAL_TREATMENT_MAX_YEARS) {
    notes.push(
      `2024. 1. 1. 전 신청 — 조특법 §30의6 과세특례 증여재산도 당시 상증법 §71②2호에 따라 허가일부터 ${generalMaxYears}년 이내입니다(15년은 2024. 1. 1. 이후 신고기한 내 신청분부터, 법률 제19932호 부칙 제5조).`,
    );
  }
  if (isGift && requestedYears > generalMaxYears) {
    notes.push(
      `증여세 연부연납 기간은 허가일부터 ${generalMaxYears}년 이내(상증법 §71②2호)라 ${generalMaxYears}년으로 계산했습니다(희망 ${requestedYears}년).`,
    );
  }
  if (isPre2022 && requestedYears > generalMaxYears) {
    notes.push(
      `2022. 1. 1. 전 상속개시 — 일반 상속재산 연부연납 기간은 허가일부터 ${generalMaxYears}년 이내(당시 상증법 §71②2호)라 ${generalMaxYears}년으로 계산했습니다(희망 ${requestedYears}년).`,
    );
  }
  const generalAppliedYears = resolveAppliedYears(generalTax, requestedYears, generalMaxYears);
  const autoShortened = generalAppliedYears < Math.min(requestedYears, generalMaxYears);
  if (autoShortened) {
    notes.push(
      `§71② 단서(각 회분 분납세액 1천만원 초과)로 ${isGift ? "" : "일반분 "}연부연납 기간을 ${generalAppliedYears}년으로 단축(희망 ${requestedYears}년)`,
    );
  }
  if (floorTo10(generalTax / 2) <= MIN_PER_INSTALLMENT) {
    notes.push(
      `${isGift ? "" : "일반분이 "}1회 분할(1년)에서도 회분 1천만원 초과 요건을 충족하지 못함 — 연부연납 실익 제한`,
    );
  }

  // ── 세그먼트별 일정 생성 ──────────────────────────────────────────
  const generalSeg = buildSegment(generalTax, generalAppliedYears, filingDeadline, permitDate, 0);

  let fbSeg: SegmentInstallment[] = [];
  if (fbTax > 0) {
    const grace =
      familyBusiness?.mode === "grace10" ? FB_INSTALLMENT_GRACE_YEARS : 0;
    fbSeg = buildSegment(fbTax, FB_INSTALLMENT_MAX_YEARS, filingDeadline, permitDate, grace);
    if (grace > 0) {
      notes.push(
        "가업상속 10년 거치 방식 — 거치기간(1~10년차) 가산금은 매년 이자 납부 기준으로 계상했습니다. §72 본문(처음 분할납부세액에 신고기한~첫 납부 일수 합산) 문리해석과 다를 수 있어 세무사 확인을 권장합니다.",
      );
    }
    // §68① 단서: 매년 납부금액 1천만원 초과 요건은 각 호(일반분·가업분)별 적용.
    // 가업분 1회 분할세액이 1천만원 이하이면 경고(가업분 기간은 법정 고정 — 자동 단축 안 함).
    const fbPerInstallment = fbSeg
      .map((s) => s.principal)
      .filter((p) => p > 0)
      .reduce((min, p) => Math.min(min, p), Number.POSITIVE_INFINITY);
    if (Number.isFinite(fbPerInstallment) && fbPerInstallment <= MIN_PER_INSTALLMENT) {
      notes.push(
        "가업상속분 1회 분할세액이 1천만원 이하 — §68① 단서(각 회분 1천만원 초과) 요건을 충족하지 못할 수 있습니다(세무사 확인 권장).",
      );
    }
  }

  // ── 연도(회차) 기준 병합 + 가산금 계산 ────────────────────────────
  const maxNo = Math.max(
    generalSeg.length ? generalSeg[generalSeg.length - 1].installmentNo : 0,
    fbSeg.length ? fbSeg[fbSeg.length - 1].installmentNo : 0,
  );

  const rows: InstallmentScheduleRow[] = [];
  let totalSurcharge = 0;
  const segOf = (segments: SegmentInstallment[], k: number) =>
    segments.find((s) => s.installmentNo === k);

  for (let k = 0; k <= maxNo; k++) {
    const g = segOf(generalSeg, k);
    const f = segOf(fbSeg, k);

    const surchargeOf = (seg: SegmentInstallment) =>
      calcSurcharge(
        seg.base,
        seg.prevDue,
        seg.dueDate,
        today,
        futureSurchargeRate,
        surchargeMethodFor(filingDeadline, permitDate, seg.dueDate, surchargeElections),
        filingDeadline,
      );
    const gSur = g ? surchargeOf(g) : 0;
    const fSur = f ? surchargeOf(f) : 0;

    const dueDate = (g ?? f)!.dueDate;

    // 가업분 존재 시 세그먼트별 행 분리(표 그룹), 아니면 단일 행
    if (fbTax > 0) {
      if (g) {
        rows.push({
          installmentNo: k,
          dueDate,
          principal: g.principal,
          surcharge: gSur,
          total: g.principal + gSur,
          segment: "general",
        });
      }
      if (f) {
        rows.push({
          installmentNo: k,
          dueDate,
          principal: f.principal,
          surcharge: fSur,
          total: f.principal + fSur,
          segment: "family_business",
        });
      }
    } else if (g) {
      rows.push({
        installmentNo: k,
        dueDate,
        principal: g.principal,
        surcharge: gSur,
        total: g.principal + gSur,
        segment: "general",
      });
    }
    totalSurcharge += gSur + fSur;
  }

  const totalPrincipal = generalTax + fbTax; // = finalTax
  const deferredTotal =
    totalPrincipal -
    ((generalSeg.find((s) => s.installmentNo === 0)?.principal ?? 0) +
      (fbSeg.find((s) => s.installmentNo === 0)?.principal ?? 0));

  notes.push(
    input.permitDate
      ? "2회차부터 납부기한은 허가일부터 매년, 1회차 가산금은 신고기한 다음 날부터 계산했습니다(상증법 §71②·§72 1호)."
      : "허가일 미입력 — 신고기한에 허가(담보 제공 시 신청일 허가 의제, 상증법 §71① 후단)된 것으로 보고 납부기한을 정했습니다. 허가일이 늦으면 1회차 가산금이 늘어납니다.",
  );
  notes.push(...surchargeMethodNotes(filingDeadline, eventDate, surchargeElections, isGift));
  if (lookupSurchargePeriod(filingDeadline).unverified) {
    notes.push(
      "확인 필요: 2010. 4. 1.~2011. 4. 10. 신청분 가산율 일 10만분의 11.8(연 약 4.3%)은 상속세 및 증여세법 집행기준 72-69-1 표의 값입니다. 당시 국세기본법 시행규칙 §13의2는 「기획재정부장관이 고시하는 이자율」로만 정하고 있고, 그 고시 원문은 확인하지 못했습니다.",
    );
  }

  if (futureSurchargeRate !== CURRENT_SURCHARGE_RATE) {
    notes.push(
      `미래 회차 가산율 연 ${(futureSurchargeRate * 100).toFixed(2)}% 가정(사용자 입력)`,
    );
  }

  return {
    eligible: true,
    requestedYears,
    appliedYears: generalAppliedYears,
    autoShortened,
    deferredTotal,
    rows,
    totalPrincipal,
    totalSurcharge,
    grandTotal: totalPrincipal + totalSurcharge,
    notes,
  };
}
