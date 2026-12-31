/**
 * 상속세·증여세 연부연납 일정표 (상증법 §71·§72, 상증령 §68·§69)
 *
 * 신고기한 즉납 1회 + 매년 분할납부. 상속개시일(상속세)·신청일(증여세)로 기간 상한(§71②)을,
 * 가산금(§72·상증령 §69 가산율 시기 구분)은 `installment-surcharge.ts`.
 * 설계: docs/02-design/features/inheritance-installment-payment.design.md (§11 증여세)
 */

import { addYears } from "../utc-date";
import { nationalTaxDeadlineEnd } from "../civil-period";
import { safeMultiplyThenDivide } from "../tax-utils";
import {
  CURRENT_SURCHARGE_RATE,
  SURCHARGE_TABLE_START,
  lookupSurchargePeriod,
} from "../data/installment-surcharge-rates";
import {
  calcSurcharge,
  installmentApplicationDate,
  surchargeMethodFor,
  surchargeMethodNotes,
  type SurchargeElections,
} from "./installment-surcharge";

export type { SurchargeElections };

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

/** 가업상속재산 최대 연부연납 기간 (§71②1가, 모드 A 균등) — 기존 FAMILY_BUSINESS_MAX_YEARS와 동일값, 명칭 충돌 회피 */
const FB_INSTALLMENT_MAX_YEARS = 20;

/** 가업상속 거치 기간 (모드 B, §71②1가 후단) */
const FB_INSTALLMENT_GRACE_YEARS = 10;

/** 가업상속 거치 후 납부 기간 (모드 B 「허가 후 10년이 되는 날부터 10년」) */
const FB_INSTALLMENT_AFTER_GRACE_YEARS = 10;

/**
 * §71②1호가목 현행 기간(20년 · 10년 거치 10년) 적용 시작 — 법률 제19195호(2023.1.1. 시행) 부칙 제9조:
 * 시행 전에 상속이 개시된 경우의 연부연납 기간은 종전 규정. 일반분 10년(2022.1.1.)과 시작일이 다르다.
 */
const FB_CURRENT_PERIOD_START = Date.UTC(2023, 0, 1);

/** 종전 가업분 기간이 「2년 거치 5년」으로 바뀐 날 — 법률 제8828호 부칙 제8조(2008.1.1. 이후 상속개시분). 그 전 기간은 신청 시기로도 갈린다 */
const FB_2008_PERIOD_START = Date.UTC(2008, 0, 1);

/** 종전 가업분 기간이 「10년 또는 3년 거치 7년」으로 바뀐 날 — 법률 제15224호 부칙 제2조(2018.1.1. 이후 상속개시분) */
const FB_2018_PERIOD_START = Date.UTC(2018, 0, 1);

/**
 * 가업상속재산분 일정표를 만들지 않는 사유 — 2023.1.1. 전 상속개시(기간·거치 구조가 다르고 그 구조는 구현하지 않는다).
 * 현행 기간을 쓰는 상속개시분이면 undefined.
 */
export function familyBusinessInstallmentEraBlock(eventDate: Date): string | undefined {
  const t = eventDate.getTime();
  if (t >= FB_CURRENT_PERIOD_START) return undefined;
  if (t < FB_2008_PERIOD_START) {
    return "2008. 1. 1. 전에 상속이 개시된 가업상속재산분은 연부연납 기간이 현행(20년 또는 10년 거치 후 10년)과 다르고 신청 시기에 따라서도 갈립니다(당시 상증법 §71②). 이 일정표는 그 기간을 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.";
  }
  const then =
    t >= FB_2018_PERIOD_START
      ? "허가일부터 10년 또는 허가 후 3년이 되는 날부터 7년, 가업상속재산 비율 50% 이상이면 20년 또는 5년이 되는 날부터 15년"
      : "허가 후 2년이 되는 날부터 5년, 가업상속재산 비율 50% 이상이면 3년이 되는 날부터 12년";
  return `2023. 1. 1. 전에 상속이 개시된 가업상속재산분은 연부연납 기간이 현행(20년 또는 10년 거치 후 10년)과 다릅니다(당시 상증법 §71②1호: ${then} — 법률 제19195호 부칙 제9조). 이 일정표는 그 기간을 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.`;
}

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
 * 신고기한이라 그 날로 가른다(달력상 2023-12-31(일) → 2024-01-02 신청 가능 → 15년). 허가일이 더 이르면
 * 그 전에 신청한 것이므로 허가일로 가른다.
 */
export function giftMaxYears(filingDeadline: Date, specialTreatment: boolean, permitDate?: Date): number {
  const lastApplicationDate = installmentApplicationDate(nationalTaxDeadlineEnd(filingDeadline).end, permitDate);
  return specialTreatment && lastApplicationDate.getTime() >= GIFT_SPECIAL_TREATMENT_START
    ? GIFT_SPECIAL_TREATMENT_MAX_YEARS
    : GIFT_GENERAL_MAX_YEARS;
}

export type FamilyBusinessInstallmentMode = "straight20" | "grace10";

export interface InstallmentScheduleInput {
  /**
   * 연부연납 대상금액 (상속세·증여세 납부세액). 증여 = 결정세액, 상속 = 결정세액 − §74 징수유예
   * (호출부 inheritancePayableBaseTax — §71① 「납부세액」 정의는 명문 없음, 재산상속46014-1877 축 · 확인 필요)
   * − 물납 신청액(§70①6호 — 일부는 물납, 나머지는 연부연납: 재삼01254-2105)
   */
  finalTax: number;
  /** §71① 「납부세액 2천만원 초과」를 재는 금액 — 물납 신청액을 빼기 전 납부세액. 없으면 finalTax */
  payableTax?: number;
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
    /** 기업상속재산가액 (§68②·④) — 공제액이 아니라 공제 전 가액 */
    familyBusinessValue: number;
    /** 가업상속공제액 (result.familyBusinessDeduction) */
    familyBusinessDeduction: number;
    /** 총 상속재산가액 — §13 가산 증여재산 포함(별지 제11호서식 부표 작성방법 7: grossEstateValue + priorGiftAggregated) */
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
  /** 1천만원 단서로 자동 단축된 실제 일반분 기간. 0 = 일반분이 없거나 나눌 수 없어 신고기한에 전액 */
  appliedYears: number;
  autoShortened: boolean;
  /** 가업분 실제 기간(거치 포함). 0 = 나눌 수 없어 신고기한에 전액. 가업분이 없으면 undefined */
  familyBusinessAppliedYears?: number;
  /** 연부연납 허가 총세액 = finalTax − 신고기한 즉납분 합계 */
  deferredTotal: number;
  /** 회차별 행 (연도 기준 세그먼트 합산) */
  rows: InstallmentScheduleRow[];
  totalPrincipal: number;
  totalSurcharge: number;
  grandTotal: number;
  notes: string[];
  /** 일정표를 만들지 않는 사유 (예: 2023.1.1. 전 상속개시 가업상속재산분) — 있으면 rows는 빈 배열 */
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
 * 1천만원 단서(§71②)를 채우는 가장 긴 기간 — 일반분·가업분 공용.
 * 회분(segTax/(y+1)의 10원 미만 버림) > 1천만 인 최대 y ∈ [1, cap]. 1년도 안 되면 0(신청할 수 있는 기간이 없다).
 */
function resolveAppliedYears(segTax: number, requested: number, cap: number): number {
  const ceil = Math.min(Math.max(requested, 1), cap);
  for (let y = ceil; y >= 1; y--) {
    if (floorTo10(segTax / (y + 1)) > MIN_PER_INSTALLMENT) return y;
  }
  return 0;
}

/** 재산별 요건 판정 고지 — 상증법 §71②1호 「재산별 구분에 따른 기간」·별지 제11호서식 작성방법 3·4가 근거, 직접 해석례 없음 */
const PER_ASSET_THRESHOLD_NOTE =
  " 각 회분 1천만원 초과 요건은 가업상속재산분과 일반분을 따로 보았습니다(별지 제11호서식 작성방법 3·4). 두 부분을 합한 회차 금액으로 보는지는 해석례가 없어 확인이 필요합니다.";

const krw = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 2회로 나눈 금액이 끝수를 버리기 전에는 1천만원을 넘는 구간(20,000,001~20,000,019원)의 고지 */
function roundingNote(segTax: number): string {
  return segTax / 2 > MIN_PER_INSTALLMENT && floorTo10(segTax / 2) <= MIN_PER_INSTALLMENT
    ? " 회분의 10원 미만 끝수를 첫 회분에 합치기 전 금액으로는 1천만원을 넘어, 어느 금액으로 재는지는 확인이 필요합니다."
    : "";
}

/** 일정표 없음 + 사유 (신청 요건은 갖췄으나 계산하지 않거나 신청할 기간이 없는 경우) */
function unsupported(requestedYears: number, reason: string): InstallmentScheduleResult {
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
    unsupportedReason: reason,
  };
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
  const applicationDate = installmentApplicationDate(filingDeadline, input.permitDate);
  const isGift = input.taxKind === "gift";
  // 가업상속재산 분기(§71②1호가·§68②)는 상속세 전용
  const familyBusiness = isGift ? undefined : input.familyBusiness;

  const notes: string[] = [];
  const eligible = isInstallmentEligible(input.payableTax ?? finalTax);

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

  if (finalTax <= 0) {
    return unsupported(requestedYears, "물납 신청액이 납부세액 전액이라 연부연납할 세액이 없습니다(상증법 §70①6호).");
  }

  // 2010.4.1. 전 신청분 — 가산율 연혁 표가 없다(그 전 고시율 미확보).
  if (applicationDate.getTime() < SURCHARGE_TABLE_START) {
    return unsupported(
      requestedYears,
      `${
        applicationDate.getTime() < filingDeadline.getTime()
          ? "허가일이 신고기한보다 빨라 허가일에 연부연납을 신청한 것으로 보는데, 그 날이 2010. 4. 1. 전입니다."
          : "연부연납 신청일(신고기한)이 2010. 4. 1. 전입니다."
      } 그 전 신청분의 연부연납 가산율 연혁은 이 계산기에 없어 일정표를 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.`,
    );
  }

  if (
    isGift &&
    input.giftSpecialTreatment &&
    input.giftHasOrdinaryPortion &&
    giftMaxYears(filingDeadline, true, input.permitDate) === GIFT_SPECIAL_TREATMENT_MAX_YEARS
  ) {
    return unsupported(
      requestedYears,
      "가업승계 과세특례(조특법 §30의6)분과 일반 증여분이 함께 있습니다. 연부연납 기간이 특례분은 15년, 일반분은 5년으로 다른데(상증법 §71②2호), 두 부분의 연부연납 대상금액을 나누는 산식이 법령에 없어 이 일정표는 계산하지 않습니다 — 관할 세무서·세무사 확인이 필요합니다.",
    );
  }

  const fbEraBlock = familyBusiness && familyBusinessInstallmentEraBlock(eventDate);
  if (fbEraBlock) return unsupported(requestedYears, fbEraBlock);

  // ── 가업상속재산분 / 일반재산분 세액 안분 (§68②) ─────────────────
  let fbTax = 0;
  let generalTax = finalTax;
  if (familyBusiness) {
    const denom = familyBusiness.grossEstateValue - familyBusiness.familyBusinessDeduction;
    const numer = familyBusiness.familyBusinessValue - familyBusiness.familyBusinessDeduction;
    if (numer === 0) {
      notes.push(
        "가업상속재산이 전액 공제되어 가업상속재산분 세액이 없습니다(상증령 §68② 기업상속재산가액 − 가업상속공제 금액 = 0) — 전액 일반 상속재산으로 계산했습니다.",
      );
    } else if (denom <= 0 || numer < 0 || numer > denom) {
      return unsupported(
        requestedYears,
        `${
          numer < 0
            ? `가업상속공제액 ${krw(familyBusiness.familyBusinessDeduction)}이 가업상속재산가액 ${krw(familyBusiness.familyBusinessValue)}보다 커서`
            : `가업상속재산가액 ${krw(familyBusiness.familyBusinessValue)}이 총 상속재산가액 ${krw(familyBusiness.grossEstateValue)}보다 커서`
        } 가업상속재산분 세액을 나눌 수 없습니다(상증령 §68②) — 가업상속재산가액을 확인하세요.`,
      );
    } else {
      // §68② 산식의 「상속세 납부세액」은 물납을 빼기 전 금액이다(별지 제11호서식 부표 ⑧ = 별지 제9호서식의
      // 「공제ㆍ면제 후 납부할 세액」). 물납 신청액은 일반분에서 먼저 빼고, 모자라면 가업분에서 뺀다(순서는 명문 없음).
      const payable = input.payableTax ?? finalTax;
      fbTax = Math.min(safeMultiplyThenDivide(payable, numer, denom), finalTax); // 곱 2^53 초과 시 BigInt(2026-12-14)
      generalTax = finalTax - fbTax;
      if (payable > finalTax) {
        notes.push(
          `가업상속재산분은 물납 신청액을 빼기 전 납부세액 ${krw(payable)}으로 나누고(별지 제11호서식 부표 ⑪), 물납 신청액은 일반분에서 먼저 뺐습니다. 물납 신청액을 어느 부분에서 빼는지 정한 규정이 없어 확인이 필요합니다.`,
        );
      }
    }
  }

  // ── 일반재산분: 1천만원 단서 자동 단축 ────────────────────────────
  const generalMaxYears = isGift
    ? giftMaxYears(filingDeadline, input.giftSpecialTreatment === true, input.permitDate)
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
  if (!isGift && generalMaxYears < INHERITANCE_GENERAL_MAX_YEARS && requestedYears > generalMaxYears) {
    notes.push(
      `2022. 1. 1. 전 상속개시 — 일반 상속재산 연부연납 기간은 허가일부터 ${generalMaxYears}년 이내(당시 상증법 §71②2호)라 ${generalMaxYears}년으로 계산했습니다(희망 ${requestedYears}년).`,
    );
  }
  const generalAppliedYears = resolveAppliedYears(generalTax, requestedYears, generalMaxYears);

  // ── 가업상속재산분: 같은 단서를 채우는 가장 긴 기간 (「기간의 범위에서 … 신청한 기간」, §71②) ──
  const fbGrace = familyBusiness?.mode === "grace10" ? FB_INSTALLMENT_GRACE_YEARS : 0;
  const fbPayYearsCap = fbGrace > 0 ? FB_INSTALLMENT_AFTER_GRACE_YEARS : FB_INSTALLMENT_MAX_YEARS;
  const fbPayYears = resolveAppliedYears(fbTax, fbPayYearsCap, fbPayYearsCap);

  if (generalAppliedYears === 0 && fbPayYears === 0) {
    const subject =
      fbTax === 0
        ? `연부연납 대상 ${krw(finalTax)}은`
        : generalTax === 0
          ? `가업상속재산분 ${krw(fbTax)}은`
          : `가업상속재산분 ${krw(fbTax)}과 일반분 ${krw(generalTax)}은 각각`;
    return unsupported(
      requestedYears,
      `${subject} 가장 적게(2회) 나눠도 각 회분이 1천만원을 넘지 않아 신청할 수 있는 연부연납 기간이 없습니다(상증법 §71② 단서).${
        roundingNote(generalTax) || roundingNote(fbTax)
      }${fbTax > 0 ? PER_ASSET_THRESHOLD_NOTE : ""}`,
    );
  }

  const autoShortened = generalAppliedYears >= 1 && generalAppliedYears < Math.min(requestedYears, generalMaxYears);
  if (autoShortened) {
    notes.push(
      `§71② 단서(각 회분 분납세액 1천만원 초과)로 ${isGift ? "" : "일반분 "}연부연납 기간을 ${generalAppliedYears}년으로 단축(희망 ${requestedYears}년)`,
    );
  }
  if (generalTax > 0 && generalAppliedYears === 0) {
    notes.push(
      `일반분 ${krw(generalTax)}은 가장 적게(2회) 나눠도 각 회분이 1천만원을 넘지 않아 신고기한에 전액 내는 것으로 계산했습니다(상증법 §71② 단서).${roundingNote(generalTax)}`,
    );
  }

  // ── 세그먼트별 일정 생성 (기간 0 = 신고기한에 전액) ─────────────────
  const generalSeg =
    generalTax > 0 ? buildSegment(generalTax, generalAppliedYears, filingDeadline, permitDate, 0) : [];

  let fbSeg: SegmentInstallment[] = [];
  if (fbTax > 0) {
    const grace = fbPayYears > 0 ? fbGrace : 0;
    fbSeg = buildSegment(fbTax, grace + fbPayYears, filingDeadline, permitDate, grace);
    if (grace > 0) {
      notes.push(
        "가업상속 10년 거치 방식 — 거치기간(1~10년차) 가산금은 매년 이자 납부 기준으로 계상했습니다. §72 본문(처음 분할납부세액에 신고기한~첫 납부 일수 합산) 문리해석과 다를 수 있어 세무사 확인을 권장합니다.",
      );
    }
    if (fbPayYears === 0) {
      notes.push(
        `가업상속재산분 ${krw(fbTax)}은 가장 적게(2회) 나눠도 각 회분이 1천만원을 넘지 않아 신고기한에 전액 내는 것으로 계산했습니다(상증법 §71② 단서).${roundingNote(fbTax)}`,
      );
    } else if (fbPayYears < fbPayYearsCap) {
      notes.push(
        `§71② 단서(각 회분 분납세액 1천만원 초과)로 가업상속재산분 기간을 ${
          grace > 0 ? `10년 거치 후 ${fbPayYearsCap}년에서 ${fbPayYears}년` : `${fbPayYearsCap}년에서 ${fbPayYears}년`
        }으로 단축했습니다.`,
      );
    }
    if (fbPayYears < fbPayYearsCap || autoShortened || (generalTax > 0 && generalAppliedYears === 0)) {
      notes.push(PER_ASSET_THRESHOLD_NOTE.trim());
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
        surchargeMethodFor(applicationDate, permitDate, seg.dueDate, surchargeElections),
        applicationDate,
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
  notes.push(
    ...surchargeMethodNotes(
      applicationDate,
      permitDate,
      eventDate,
      surchargeElections,
      isGift,
      applicationDate.getTime() < filingDeadline.getTime(),
    ),
  );
  if (lookupSurchargePeriod(applicationDate).unverified) {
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
    ...(fbTax > 0 ? { familyBusinessAppliedYears: fbSeg[fbSeg.length - 1].installmentNo } : {}),
    deferredTotal,
    rows,
    totalPrincipal,
    totalSurcharge,
    grandTotal: totalPrincipal + totalSurcharge,
    notes,
  };
}
