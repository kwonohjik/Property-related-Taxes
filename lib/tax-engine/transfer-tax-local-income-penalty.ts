/**
 * 양도소득분 개인지방소득세의 가산세 (US-29) — 지방세기본법 §53 무신고 · §54 과소신고 · §55 납부지연 · §57② 감면.
 *
 * 지방세법 §103의2 3호는 지방소득세 총결정세액에 「지방세기본법 제53조부터 제55조까지에 따른 가산세」를
 * 더하게 한다. 국세 가산세(국세기본법 §47의2~§47의4)는 지방소득세 base가 아니고(그 열거에 없다), 지방소득세는
 * **자기 법정기한으로 따로** 가산세를 산정한다. 이 파일이 그 산정의 **단일 소스**다 — 단건 finalize · 재개발 ·
 * 임대주택 특례 · 다필지 · 양도차손 · 겸용 · 다건 집계 · 수정신고가 모두 이 leaf를 쓴다.
 *
 * ## 설계 가정 (결과 화면에 고지한다 — 모두 「확인 필요」)
 *  1. 지방소득세를 **국세와 같은 날** 신고·납부한 것으로 본다. 국세 신고를 지방소득세 신고로 보는 의제 규정은
 *     없다(지방세법 §103의5④⑤·§103의7⑨⑩은 지방자치단체가 보낸 납부서를 납부한 경우만 의제).
 *  2. 지방 법정신고·납부기한: 입력한 국세 기한이 **2020-03-01 이후면 국세 기한 + 2개월**(지방세법 §103의5①·§103의7①, 2019.12.31. 개정,
 *     민법 §160 월 단위 — 해당 일이 없으면 말일), **그 전이면 소득세 기한과 같은 날**(2014~2019 시행본 「해당 신고기한까지」)이다.
 *     어느 쪽이든 지방세기본법 §24①(토·일·공휴일·근로자의 날이면 다음 날)을 적용한다. 입력한 국세 기한을 그대로 쓰므로 국세기본법 §5 연장
 *     전·후 어느 쪽을 입력했는지에 따라 일수가 달라질 수 있다(리뷰 사례 304일 vs 301일).
 *     지방 법정기한이 **2014-01-01 전**이면 소득세 부가세 체계라 독립 가산세를 산정하지 않는다(`unsupportedReason`).
 *     시기별 규칙(이자율·75% 한도·§57② 계단)은 `transfer-tax-local-penalty-era.ts` 표.
 *  3. 지방 기납부·미납세액 = 국세 기준 금액의 10%(지방세법 §103의3 세율).
 *  4. 끝수는 원 미만 절사 — 지방세기본법 §59가 「국고금 관리법」 §47(10원 미만 끝수 불계산)을 준용하나, 본세
 *     (`localIncomeTax`)도 원 단위라 같은 축을 유지한다(10원 미만 절사 적용 여부 — 확인 필요).
 *  5. §103의8(소득세법 §115 기장불성실 × 10%)은 엔진에 소득세법 §115 산정이 없어 범위 밖이다.
 *
 * ## 날짜 축
 * 모든 날짜는 UTC 달력일로 다룬다(`date-coerce` 운영 경로 = UTC 자정). 결과의 날짜는 ISO `YYYY-MM-DD` 문자열이다(JSON 안전).
 */
import { LOCAL_PENALTY } from "./legal-codes";
import { localTaxDeadlineEnd } from "./civil-period";
import { reductionPeriodEnd } from "./civil-period";
import { applyRate, applyRateFraction, coerceOptionalDate, safeMultiply } from "./tax-utils";
import type { DelayedPaymentInput, FilingPenaltyInput, LocalPenaltyBasis, PenaltyReason, TransferTaxPenaltyResult } from "./transfer-tax-penalty";
import type { LateFilingReductionInput } from "./late-filing-reduction";
import type { CalculationStep } from "./types/transfer.types";
import {
  LOCAL_PENALTY_2013_BOUNDARY_NOTICE,
  LOCAL_PENALTY_BASE_NOTICE,
  LOCAL_PENALTY_ERA as ERA,
  LOCAL_PENALTY_NO_CAP_NOTICE,
  LOCAL_PENALTY_OLD_CITES as OLD_CITES,
  LOCAL_PENALTY_PRE_2014_NOTICE,
  LOCAL_PENALTY_SIMULTANEOUS_NOTICE,
  addsTwoMonths,
  amendmentLadder,
  hasPrelimToFinalReduction,
  lateFilingLadder,
  type LocalPenaltyUnsupportedReason,
} from "./transfer-tax-local-penalty-era";

export type { LocalPenaltyUnsupportedReason } from "./transfer-tax-local-penalty-era";

// ============================================================
// 타입
// ============================================================

/** 무신고(§53)·과소신고(§54) 가산세 상세 */
export interface LocalFilingPenaltyDetail {
  kind: "non_filing" | "under_filing";
  /** 지방 기준세액 — 무신고납부세액 / 과소신고납부세액등 (= 국세 기준 × 10%) */
  base: number;
  /** 가목 부정분 base — §54② 1호 분해가 있을 때만 */
  fraudBase?: number;
  /** 나목 그 밖의 분 base — §54② 2호 */
  normalBase?: number;
  /** 법정 가산세율(0.1·0.2·0.4). 부정분이 섞이면 실효세율이 아니라 일반율 0.1을 싣는다(분해는 fraudBase 참조) */
  rate: number;
  /** 감면 전 가산세 */
  grossPenalty: number;
  /** 지방세기본법 §57② 감면율(0 · 0.1 ~ 0.9) */
  reductionRate: number;
  reductionAmount: number;
  /** 적용 감면 조문. 감면이 없으면 빈 문자열 */
  reductionBasis: string;
  /** 감면 후 가산세 */
  penalty: number;
  basis: string;
}

/** 납부지연가산세(§55) 이자율 구간 1개 */
export interface LocalDelayedRateSegment {
  /** 1일 이자율 분자(분모 10만) — 22 = 10만분의 22 */
  ratePer100k: number;
  days: number;
  amount: number;
}

/** 납부지연가산세 상세 */
export interface LocalDelayedPenaltyDetail {
  /** 지방 미납세액 (= 국세 미납세액 × 10%) */
  unpaidLocalTax: number;
  /** 입력한 국세 납부기한 */
  nationalDeadline: string;
  /** 지방 법정납부기한 (국세 기한 + 2개월 → 지방세기본법 §24①) */
  localDeadline: string;
  /** 지방세기본법 §24①로 기한이 늦춰졌는가 */
  deadlineExtended: boolean;
  /** 자진납부일 (= 국세 납부일로 가정) */
  paymentDate: string;
  /** 법정납부기한의 다음 날부터 자진납부일까지(양끝 포함) 일수 */
  days: number;
  breakdown: LocalDelayedRateSegment[];
  /** 대표 이자율(마지막 구간) 분자 */
  ratePer100k: number;
  /** 75% 한도 적용 전 */
  rawPenalty: number;
  /** §55① 후단 한도 = 미납세액 × 75% */
  capAmount: number;
  /** 한도가 있는 시기인가 — 부과일이 2015-05-18 이후일 때만(2015.5.18. 개정 부칙 §3) */
  capInEffect: boolean;
  capApplied: boolean;
  penalty: number;
  /** 근거 조문 — 법정기한 2017-03-28 전이면 구 지방세기본법 §53의4 · 구 시행령 §33 */
  basis: string;
  /** 산정하지 않은 과거 기간(2014.1.1. 전 — 소득세 부가세 체계). 확인 필요 */
  unsupportedPeriod?: boolean;
  unsupportedReason?: LocalPenaltyUnsupportedReason;
}

/** 양도소득분 지방소득세 가산세 결과 */
export interface LocalIncomePenaltyDetail {
  filing?: LocalFilingPenaltyDetail;
  delayed?: LocalDelayedPenaltyDetail;
  /** 가산세 합계 — 총 납부세액에 더하는 값 */
  total: number;
  /** 지방 예정신고기한(§103의5①) — 무신고 기한 후 신고 감면 판정에 쓴 경우 */
  localPreliminaryDeadline?: string;
  /** 지방 확정신고기한(§103의7①) */
  localFinalDeadline?: string;
  /** 산정에 둔 가정·확인 필요 목록(결과 화면 고지) */
  assumptions: string[];
  /** 산정하지 않은 사유 — 지방 법정기한이 2014.1.1. 전(소득세 부가세 체계). 있으면 해당 가산세는 0으로 두었다 */
  unsupportedReason?: LocalPenaltyUnsupportedReason;
}

// ============================================================
// 날짜 유틸 (UTC 달력일)
// ============================================================

const DAY_MS = 86_400_000;
const dayKey = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** UTC 달력일 기준 월 가감 — 해당 일이 없으면 그 달 말일(민법 §160③) */
function addMonthsUtc(d: Date, months: number): Date {
  const index = d.getUTCMonth() + months;
  const year = d.getUTCFullYear() + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay)));
}

function isoOf(d: Date): string {
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${m}-${day}`;
}

/**
 * 「국세 기한에 2개월을 더한 날」 — 국세 기한이 말일이면 2개월 뒤 달의 **말일**(2.28. → 4.30. · 6.30. → 8.31.
 * · 11.30. → 1.31.), 아니면 응당일. 양도소득세 신고기한은 「말일부터 N개월」·「5월 31일」이라 말일이다
 * (2026-12-07 사용자 결정 — 응당일 방식 4.28.은 쓰지 않는다).
 */
function plusTwoMonths(nationalDeadline: Date): Date {
  const y = nationalDeadline.getUTCFullYear();
  const m = nationalDeadline.getUTCMonth();
  const isMonthEnd = nationalDeadline.getUTCDate() === new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return isMonthEnd ? new Date(Date.UTC(y, m + 3, 0)) : addMonthsUtc(nationalDeadline, 2);
}

/**
 * 지방 법정기한 → 지방세기본법 §24① (토·일·공휴일·근로자의 날이면 다음 날 — `localTaxDeadlineEnd`).
 *  · 국세 기한이 2020-03-01 이후: 국세 기한 + 2개월 (지방세법 2019.12.31. 개정 §103의5①·§103의7①) — `plusTwoMonths`
 *  · 그 전: 소득세법 신고기한 그대로 (2014~2019 시행본 「해당 신고기한까지」)
 * 종전에는 민법 §161(토요일·공휴일)만 반영해 4.30.(일) → 5.1.(근로자의 날)에서 멈췄다(2017·2023 — 리뷰 A-1, 2026-12-08).
 */
export function localDeadlineOf(nationalDeadline: Date): { end: Date; extended: boolean } {
  const calendar = addsTwoMonths(dayKey(nationalDeadline)) ? plusTwoMonths(nationalDeadline) : nationalDeadline;
  const r = localTaxDeadlineEnd(calendar);
  return { end: r.end, extended: r.extended };
}

/** 지방 법정기한이 독립세 체계(2014.1.1. 이후) 이전인가 */
const isBeforeIndependentTax = (localEnd: Date): boolean => dayKey(localEnd) < ERA.INDEPENDENT_FROM;

/**
 * `date`가 「`base`(법정신고기한)가 지난 후 `months`개월」의 만료일보다 늦은가 — 「N개월 이내」 판정의 부정.
 * 기간은 민법을 따른다(지방세기본법 §23): 기한 다음 날부터 세어(§157) 만료 월의 응당일 전날(§160②)이다.
 * 기한이 말일이면 만료 월의 말일이다(4.30. 기한 → 5.31., 응당일 5.30.이 아니다). 그날이 토요일·공휴일이면 익일(민법 §161).
 */
const isAfterMonths = (date: Date, base: Date, months: number): boolean =>
  dayKey(date) > dayKey(reductionPeriodEnd(base, months));

// ============================================================
// 지방세기본법 §57② 감면 계단
// ============================================================

// 1호 수정신고(§54 과소신고가산세만)·2호 기한 후 신고(§53 무신고가산세만) 계단은 신고일 기준 연혁이 있다
// (`transfer-tax-local-penalty-era.ts` — 2017-03-28 전 / ~2019-12-31 / 2020-01-01 이후).

/** §57②4호 — 예정신고기한 이후 확정신고기한까지 신고·수정신고 시 50% */
const PRELIM_TO_FINAL_RATE = 0.5;
const PRELIM_TO_FINAL_NON_FILING = "지방세기본법 §57②4호가목";

interface Reduction {
  rate: number;
  ref: string;
}
const NO_REDUCTION: Reduction = { rate: 0, ref: "" };

/** 감면을 받았고 신고일이 2016-01-01 전이면 구 §54③ 동시 납부 요건 고지가 필요하다 */
const needsSimultaneousNotice = (r: Reduction, filingDate?: Date): boolean =>
  r.rate > 0 && !!filingDate && dayKey(filingDate) < ERA.SIMULTANEOUS_PAYMENT_UNTIL;

/**
 * 무신고(§53) 감면 — 2호 기한 후 신고 계단과 4호가목(예정신고를 못 했으나 지방 확정신고기한까지 신고) 중 큰 쪽.
 * 두 호가 겹치는 구간의 우열을 정한 문언이 없어 큰 감면율을 택한다(확인 필요).
 */
export function resolveLocalNonFilingReduction(args: {
  prelimDeadline?: Date;
  finalDeadline?: Date;
  filingDate?: Date;
  notified?: boolean;
}): Reduction {
  const { prelimDeadline, finalDeadline, filingDate } = args;
  if (args.notified || !prelimDeadline || !filingDate) return NO_REDUCTION;
  if (dayKey(filingDate) <= dayKey(prelimDeadline)) return NO_REDUCTION; // 기한 내 신고 — 무신고 아님
  let best: Reduction = NO_REDUCTION;
  // 4호는 2017.12.26. 개정 신설 — 시행(2018-01-01) 후 도래하는 확정신고기한까지 신고하는 경우부터(부칙 §3)
  if (finalDeadline && hasPrelimToFinalReduction(dayKey(finalDeadline)) && dayKey(filingDate) <= dayKey(finalDeadline)) {
    best = { rate: PRELIM_TO_FINAL_RATE, ref: PRELIM_TO_FINAL_NON_FILING };
  }
  for (const s of lateFilingLadder(dayKey(filingDate))) {
    if (!isAfterMonths(filingDate, prelimDeadline, s.maxMonths)) {
      if (s.rate > best.rate) best = { rate: s.rate, ref: s.ref };
      break;
    }
  }
  return best;
}

/** 수정신고(§54) 감면 — 1호 계단. 경정 예고 후면 0, 2년 초과면 0. */
export function resolveLocalAmendmentReduction(args: {
  deadline?: Date;
  amendedDate?: Date;
  notified?: boolean;
}): Reduction {
  const { deadline, amendedDate } = args;
  if (args.notified || !deadline || !amendedDate) return NO_REDUCTION;
  if (dayKey(amendedDate) <= dayKey(deadline)) return NO_REDUCTION;
  for (const s of amendmentLadder(dayKey(amendedDate))) {
    if (!isAfterMonths(amendedDate, deadline, s.maxMonths)) return { rate: s.rate, ref: s.ref };
  }
  return NO_REDUCTION;
}

// ============================================================
// 납부지연가산세 (§55)
// ============================================================

const RATE_DENOM = 100_000;

/**
 * 납부지연가산세 — `unpaidLocalTax × 일수 × 이자율`, 미납세액의 75% 한도(부과일 2015-05-18 이후).
 *
 * 일수 = 법정납부기한의 **다음 날부터 자진납부일까지**(§55①1호, 납부일 포함). 국세기본법 §47의4는 시기별로 끝일이 바뀌지만(`late-payment-period.ts`) 지방세는 그대로다.
 * 이자율은 시행령 §34① 연혁(`transfer-tax-local-penalty-era.ts` 표): 사유 발생일(기한 다음 날)이 2019-01-01 전이면
 * 1일 1만분의 3(10만분의 30), 이후면 10만분의 25 — 어느 쪽이든 2022-06-07 이후 기간분은 10만분의 22.
 * 지방 법정기한이 2014-01-01 전이면 소득세 부가세 체계라 산정하지 않는다(`unsupportedReason`).
 */
export function computeLocalDelayedPenalty(args: {
  unpaidLocalTax: number;
  nationalDeadline: Date;
  paymentDate: Date;
}): LocalDelayedPenaltyDetail {
  const { unpaidLocalTax, nationalDeadline, paymentDate } = args;
  const local = localDeadlineOf(nationalDeadline);
  const startKey = dayKey(local.end) + DAY_MS; // 기한 다음 날
  const endKey = dayKey(paymentDate); // 자진납부일(포함)
  const days = Math.max(0, Math.round((endKey - startKey) / DAY_MS) + 1);
  const capAmount = applyRate(unpaidLocalTax, 0.75);
  const oldStatute = dayKey(local.end) < ERA.OLD_STATUTE_UNTIL;
  const base: LocalDelayedPenaltyDetail = {
    unpaidLocalTax,
    nationalDeadline: isoOf(nationalDeadline),
    localDeadline: isoOf(local.end),
    deadlineExtended: local.extended,
    paymentDate: isoOf(paymentDate),
    days,
    breakdown: [],
    ratePer100k: 22,
    rawPenalty: 0,
    capAmount,
    capInEffect: endKey >= ERA.CAP_FROM,
    capApplied: false,
    penalty: 0,
    basis: oldStatute
      ? `${OLD_CITES.DELAYED_PAYMENT} · ${OLD_CITES.DAILY_RATE}`
      : `${LOCAL_PENALTY.DELAYED_PAYMENT} · ${LOCAL_PENALTY.DAILY_RATE}`,
  };
  if (unpaidLocalTax <= 0 || days <= 0) return base;
  if (isBeforeIndependentTax(local.end)) {
    return { ...base, basis: "", unsupportedPeriod: true, unsupportedReason: "pre_2014_surtax" };
  }

  const oldRate = startKey >= ERA.RATE_25_FROM ? 25 : 30;
  const segments: LocalDelayedRateSegment[] = [];
  const pushSeg = (fromKey: number, toKey: number, ratePer100k: number) => {
    const segDays = Math.round((toKey - fromKey) / DAY_MS) + 1;
    if (segDays <= 0) return;
    segments.push({
      ratePer100k,
      days: segDays,
      amount: applyRateFraction(safeMultiply(unpaidLocalTax, segDays), ratePer100k, RATE_DENOM),
    });
  };
  const lastOldKey = ERA.RATE_22_FROM - DAY_MS;
  pushSeg(startKey, Math.min(endKey, lastOldKey), oldRate);
  pushSeg(Math.max(startKey, ERA.RATE_22_FROM), endKey, 22);

  const rawPenalty = segments.reduce((s, g) => s + g.amount, 0);
  const capApplied = base.capInEffect && rawPenalty > capAmount;
  return {
    ...base,
    breakdown: segments,
    ratePer100k: segments[segments.length - 1]?.ratePer100k ?? 22,
    rawPenalty,
    capApplied,
    penalty: capApplied ? capAmount : rawPenalty,
  };
}

// ============================================================
// 무신고·과소신고 가산세 (§53·§54)
// ============================================================

const FRAUD_RATE = 0.4;

function buildFilingPenalty(args: {
  kind: "non_filing" | "under_filing";
  base: number;
  reason: PenaltyReason;
  fraudBase?: number;
  normalBase?: number;
  reduction: Reduction;
  /** 법정기한 2017-03-28 전 — 구 지방세기본법 §53의2·§53의3 인용 */
  oldStatute?: boolean;
}): LocalFilingPenaltyDetail {
  const { kind, base, reason, reduction } = args;
  const isFraud = reason === "fraudulent" || reason === "offshore_fraud";
  const normalRate = kind === "non_filing" ? 0.2 : 0.1;
  const basis = args.oldStatute
    ? kind === "non_filing" ? OLD_CITES.NON_FILING : OLD_CITES.UNDER_FILING
    : kind === "non_filing" ? LOCAL_PENALTY.NON_FILING : LOCAL_PENALTY.UNDER_FILING;
  let gross: number;
  let rate = normalRate;
  let fraudBase: number | undefined;
  let normalBase: number | undefined;
  if (kind === "under_filing" && args.fraudBase !== undefined && args.normalBase !== undefined) {
    // §54② 1호 부정분 40% + 2호 그 밖의 분 10%
    fraudBase = args.fraudBase;
    normalBase = args.normalBase;
    gross = applyRate(fraudBase, FRAUD_RATE) + applyRate(normalBase, normalRate);
  } else if (isFraud) {
    // §53② 무신고납부세액 40% · §54② 구분이 없으면 전액을 부정분으로 본다(국세 `calculateFilingPenalty`와 같은 규약)
    rate = FRAUD_RATE;
    gross = applyRate(base, FRAUD_RATE);
  } else {
    gross = applyRate(base, normalRate);
  }
  const reductionAmount = applyRateFraction(gross, Math.round(reduction.rate * 100), 100);
  return {
    kind,
    base,
    ...(fraudBase !== undefined ? { fraudBase, normalBase } : {}),
    rate,
    grossPenalty: gross,
    reductionRate: reduction.rate,
    reductionAmount,
    reductionBasis: reduction.ref,
    penalty: gross - reductionAmount,
    basis: reduction.ref ? `${basis} · ${reduction.ref}` : basis,
  };
}

// ============================================================
// 공개 진입점
// ============================================================

/** 결과 화면 고지 — 가정·확인 필요 (UI 단일 소스: `lib/calc/local-income-penalty-notice.ts`가 이 상수를 쓴다) */
export const LOCAL_INCOME_PENALTY_ASSUMPTIONS: readonly string[] = [
  "지방소득세를 국세와 같은 날 신고·납부한 것으로 보고 계산했습니다. 국세 신고를 지방소득세 신고로 보는 규정은 없습니다(지방자치단체가 보낸 납부서를 납부한 경우만 의제 — 지방세법 §103의5⑤·§103의7⑩). 확인 필요.",
  "지방 법정신고·납부기한은 입력한 국세 기한이 2020년 3월 1일 이후면 그 기한에 2개월을 더한 날, 그 전이면 소득세 기한과 같은 날이며(지방세법 §103의5①·§103의7① — 2019.12.31. 개정, 2020.1.1. 시행), 어느 쪽이든 토·일·공휴일이면 다음 날로 미룹니다(지방세기본법 §24①). 국세 기한 연장(국세기본법 §5)을 입력에 반영했는지에 따라 일수가 달라질 수 있습니다. 확인 필요.",
  "끝수는 원 미만 절사입니다. 지방세기본법 §59가 「국고금 관리법」 §47(10원 미만 끝수 불계산)을 준용하므로 지방자치단체 고지액과 10원 미만 차이가 날 수 있습니다. 확인 필요.",
  "소득세법 §115 기장불성실가산세에 연동되는 지방세법 §103의8 가산세는 산정하지 않았습니다.",
  "지방 법정기한이 2014년 1월 1일 전이면 구 지방세법상 소득세 부가세 체계(지방소득세 소득분)라 독립 가산세(지방세기본법 §53~§55)를 산정하지 않습니다. 확인 필요.",
];

/** 국세와 지방의 세율이 갈리는 양도에서 국세 금액만 입력받은 항목이 있을 때 */
export const LOCAL_PENALTY_NATIONAL_INPUT_NOTICE =
  "이 양도는 지방소득세가 소득세의 10%와 다릅니다. 입력한 당초 신고세액·기납부세액·미납세액의 지방소득세분은 그 금액의 10%로 보았습니다. 확인 필요.";

function toDate(v: Date | string | undefined): Date | undefined {
  return coerceOptionalDate(v);
}

/** 납부지연가산세 산정에서 나온 시기별 고지(2014 전 미산정 · 2015-05-18 전 한도 없음)를 가정 목록에 싣는다 */
function pushDelayedAssumptions(d: LocalDelayedPenaltyDetail, assumptions: string[]): void {
  if (d.unsupportedPeriod) return; // 미산정 고지는 호출부가 한 번만 싣는다(LOCAL_PENALTY_PRE_2014_NOTICE)
  if (d.days > 0 && d.unpaidLocalTax > 0 && !d.capInEffect) assumptions.push(LOCAL_PENALTY_NO_CAP_NOTICE);
}

/**
 * 원 신고(예정·확정 신고) 경로의 지방소득세 가산세.
 *
 * @param filing  입력 `filingPenaltyDetails` — 신고 유형·사유·`lateFiling` 날짜
 * @param penalty 국세 가산세 결과(`calculateTransferTaxPenalty`) — 국세 기준 금액·미납세액·납부일을 여기서 읽는다
 * @returns 국세 가산세 입력이 없으면 undefined (가산세 OFF — 기존 결과 불변)
 */
export function computeLocalIncomePenalty(
  filing: FilingPenaltyInput | undefined,
  penalty: TransferTaxPenaltyResult | undefined,
  /** 지방소득세가 국세의 10%와 갈리는 양도의 기준. 없으면 갈리지 않는 것으로 본다(차손 · 비과세). */
  ctx?: { delayed: DelayedPaymentInput | undefined; own: LocalPenaltyBasis },
): LocalIncomePenaltyDetail | undefined {
  if (!penalty) return undefined;
  const assumptions = [...LOCAL_INCOME_PENALTY_ASSUMPTIONS];
  // 다건 자산별 가산세는 예정신고 세액이 기준이다 — route가 주입한 값이 있으면 그것을 먼저 쓴다.
  const localBasis = filing?.localPenaltyBasis ?? ctx?.delayed?.localPenaltyBasis ?? ctx?.own;
  const basisDelta = localBasis?.basisDelta ?? 0;
  let filingDetail: LocalFilingPenaltyDetail | undefined;
  let delayedDetail: LocalDelayedPenaltyDetail | undefined;
  let prelimIso: string | undefined;
  let finalIso: string | undefined;

  let unsupportedReason: LocalPenaltyUnsupportedReason | undefined;
  const d = penalty.delayedPaymentPenalty;
  const f = penalty.filingPenalty;
  // 갈리는 양도에서 당초 신고세액 · 기납부세액이 있으면 그 지방소득세분을 알 수 없다(당초 신고도 같은 세율로 갈렸을 수 있다) —
  // 차이를 더하면 전부 신고한 사람에게도 가산세가 생기므로, 수정신고와 같이 국세 기준금액의 10%를 쓰고 확인 필요로 알린다.
  const localFiledUnknown = basisDelta !== 0 && !!filing && (filing.priorPaidTax > 0 || filing.originalFiledTax > 0);
  const filingBasis = f ? Math.max(0, f.penaltyBase + (localFiledUnknown ? 0 : basisDelta)) : 0;
  if (filing && f && filing.filingType !== "correct" && filingBasis > 0) {
    const base = applyRate(filingBasis, 0.1);
    // 부정행위분은 입력한 국세 금액의 10%로 두고, 세율이 갈린 차이는 그 밖의 분에서 먼저 더하거나 뺀다(근거 조문을 찾지 못한 선택 — 설계 D-1).
    const fraudBasis = f.fraudSplit ? Math.min(f.fraudSplit.fraudBase, filingBasis) : 0;
    const kind = filing.filingType === "none" ? "non_filing" : "under_filing";
    // 무신고·과소신고 가산세의 시기 판정 기준일 — 법정신고기한(기한 후 신고 입력) 우선, 없으면 납부기한(양도소득세는 신고·납부기한이 같다)
    const refNational = (kind === "non_filing" ? toDate(filing.lateFiling?.statutoryDeadline) : undefined) ?? d?.paymentDeadline;
    const refLocal = refNational ? localDeadlineOf(refNational).end : undefined;
    let reduction = NO_REDUCTION;
    let filedWithinLocalDeadline = false;
    let lateFilingDate: Date | undefined;
    if (refLocal && isBeforeIndependentTax(refLocal)) {
      unsupportedReason = "pre_2014_surtax";
    } else {
      if (kind === "non_filing" && filing.lateFiling) {
        const lf: LateFilingReductionInput = filing.lateFiling;
        const prelim = toDate(lf.statutoryDeadline);
        const final = toDate(lf.finalReturnDeadline);
        const prelimLocal = prelim ? localDeadlineOf(prelim).end : undefined;
        const finalLocal = final ? localDeadlineOf(final).end : undefined;
        if (prelimLocal) prelimIso = isoOf(prelimLocal);
        if (finalLocal) finalIso = isoOf(finalLocal);
        // 국세 예정신고기한은 넘겼어도 지방 예정신고기한 이내에 신고했으면 지방소득세는 무신고가 아니다(§53①).
        lateFilingDate = toDate(lf.actualFilingDate);
        filedWithinLocalDeadline = !!(prelimLocal && lateFilingDate && dayKey(lateFilingDate) <= dayKey(prelimLocal));
        reduction = resolveLocalNonFilingReduction({
          prelimDeadline: prelimLocal,
          finalDeadline: finalLocal,
          filingDate: lateFilingDate,
          notified: lf.priorAssessmentNotified,
        });
      } else if (kind === "non_filing") {
        assumptions.push("기한 후 신고 날짜 입력이 없어 지방세기본법 §57② 감면은 적용하지 않았습니다.");
      }
      if (!filedWithinLocalDeadline) {
        // 지방 예정신고기한 이내에 신고했으면 무신고가산세가 없어 10%로 본 당초 세액이 금액에 닿지 않는다.
        if (localFiledUnknown) assumptions.push(LOCAL_PENALTY_NATIONAL_INPUT_NOTICE);
        filingDetail = buildFilingPenalty({
          kind,
          base,
          reason: filing.penaltyReason,
          fraudBase: f.fraudSplit ? applyRate(fraudBasis, 0.1) : undefined,
          normalBase: f.fraudSplit ? applyRate(filingBasis - fraudBasis, 0.1) : undefined,
          reduction,
          oldStatute: !!refLocal && dayKey(refLocal) < ERA.OLD_STATUTE_UNTIL,
        });
        if (refLocal && dayKey(refLocal) < ERA.BASE_UNCERTAIN_UNTIL) assumptions.push(LOCAL_PENALTY_BASE_NOTICE);
        if (needsSimultaneousNotice(reduction, lateFilingDate)) assumptions.push(LOCAL_PENALTY_SIMULTANEOUS_NOTICE);
      }
    }
    if (refLocal && dayKey(refLocal) >= ERA.INDEPENDENT_FROM && dayKey(refLocal) < ERA.AMBIGUOUS_2013_UNTIL) {
      assumptions.push(LOCAL_PENALTY_2013_BOUNDARY_NOTICE);
    }
  }

  // 결정세액 전액 미납이면 지방도 지방 결정세액 전액이 미납이다. 미납세액을 직접 입력했으면 그 국세 금액의 10%로 본다.
  // 가정 계산에서 낸 세액이 없으면(`auto` + `paidTax`) 결정세액보다 많이 적은 초과분이 있어도 전액 미납이다 — 초과분은 그 위에 더한다.
  const nothingPaid = ctx?.delayed?.unpaidTaxMode === "auto" && ctx.delayed.paidTax !== undefined;
  const fullyUnpaid = nothingPaid || (ctx?.delayed?.unpaidTaxMode !== "manual" && d?.unpaidTax === localBasis?.determinedTax);
  const unpaidBasis = d ? (fullyUnpaid ? Math.max(0, d.unpaidTax + basisDelta) : d.unpaidTax) : 0;
  if (d && unpaidBasis > 0) {
    delayedDetail = computeLocalDelayedPenalty({
      unpaidLocalTax: applyRate(unpaidBasis, 0.1),
      nationalDeadline: d.paymentDeadline,
      paymentDate: d.calculationDate,
    });
    // 지방 납부기한 전에 내 0원이면 10%로 본 미납세액이 금액에 닿지 않는다.
    if (basisDelta !== 0 && !fullyUnpaid && delayedDetail.penalty > 0 && !assumptions.includes(LOCAL_PENALTY_NATIONAL_INPUT_NOTICE)) assumptions.push(LOCAL_PENALTY_NATIONAL_INPUT_NOTICE);
    pushDelayedAssumptions(delayedDetail, assumptions);
    if (delayedDetail.unsupportedReason) unsupportedReason = delayedDetail.unsupportedReason;
  }
  if (unsupportedReason) assumptions.push(LOCAL_PENALTY_PRE_2014_NOTICE);

  if (!filingDetail && !delayedDetail && !unsupportedReason) return undefined;
  return {
    ...(filingDetail ? { filing: filingDetail } : {}),
    ...(delayedDetail ? { delayed: delayedDetail } : {}),
    total: (filingDetail?.penalty ?? 0) + (delayedDetail?.penalty ?? 0),
    ...(unsupportedReason ? { unsupportedReason } : {}),
    ...(prelimIso ? { localPreliminaryDeadline: prelimIso } : {}),
    ...(finalIso ? { localFinalDeadline: finalIso } : {}),
    assumptions,
  };
}

/** 수정신고 입력 중 지방 가산세 산정에 쓰는 부분 */
export interface LocalAmendmentPenaltyArgs {
  /** 추가 납부 지방소득세 — 국세 추가분의 10%와 다를 때만 준다 */
  localAdditionalTax?: number;
  /** 당초 지방소득세를 몰라 국세 추가분의 10%로 본 사유(문장의 앞부분) — 있으면 가정 목록에 싣는다 */
  unknownOriginalCause?: string;
  /** 추가 납부 본세(국세) */
  additionalTax: number;
  applyUnderReportingPenalty: boolean;
  underReportingReason: PenaltyReason;
  /** 국세 신고불성실 「정당한 사유 면제」 선택 시 지방도 부과하지 않는다(§57① — 확인 필요) */
  underExempt: boolean;
  autoReduction: boolean;
  /** 국세 법정신고기한(소득세법 §110① 확정신고기한) */
  nationalDeadline?: Date;
  amendedFilingDate?: Date;
  notified?: boolean;
  applyLatePaymentPenalty: boolean;
  /** 수정신고 납부일. 없으면 수정신고일을 쓴다 */
  paymentDate?: Date;
}

/**
 * 수정신고 경로의 지방소득세 추가 가산세 — §54 과소신고(+§57②1호 감면) · §55 납부지연.
 *
 * 수정신고일이 **지방** 법정신고기한(국세 기한이 2020-03-01 이후면 +2개월, 그 전이면 소득세 기한과 같은 날) 이내면
 * 지방소득세는 아직 기한 내라 과소신고가 아니다. 지방 법정기한이 2014-01-01 전이면 산정하지 않는다(`unsupportedReason`).
 */
export function computeAmendmentLocalPenalty(a: LocalAmendmentPenaltyArgs): LocalIncomePenaltyDetail | undefined {
  const localAdditional = a.localAdditionalTax ?? applyRate(a.additionalTax, 0.1);
  if ((a.localAdditionalTax ?? a.additionalTax) <= 0 || !a.nationalDeadline) return undefined;
  const assumptions = [...LOCAL_INCOME_PENALTY_ASSUMPTIONS];
  if (a.unknownOriginalCause)
    assumptions.push(`추가 지방소득세를 국세 추가분의 10%로 보고 가산세를 계산했습니다. ${a.unknownOriginalCause} 당초 지방소득세를 입력하지 않아 확정할 수 없습니다 — 확인 필요.`);
  const local = localDeadlineOf(a.nationalDeadline);
  const localIso = isoOf(local.end);
  let filingDetail: LocalFilingPenaltyDetail | undefined;
  let delayedDetail: LocalDelayedPenaltyDetail | undefined;
  const pre2014 = isBeforeIndependentTax(local.end);

  if (a.applyUnderReportingPenalty && !pre2014) {
    if (a.underExempt) {
      assumptions.push("국세 신고불성실가산세를 정당한 사유로 면제한 선택에 맞춰 지방소득세 과소신고가산세도 부과하지 않았습니다(지방세기본법 §57① — 확인 필요).");
    } else if (a.amendedFilingDate && dayKey(a.amendedFilingDate) > dayKey(local.end)) {
      const reduction = a.autoReduction
        ? resolveLocalAmendmentReduction({ deadline: local.end, amendedDate: a.amendedFilingDate, notified: a.notified })
        : NO_REDUCTION;
      filingDetail = buildFilingPenalty({
        kind: "under_filing",
        base: localAdditional,
        reason: a.underReportingReason,
        reduction,
        oldStatute: dayKey(local.end) < ERA.OLD_STATUTE_UNTIL,
      });
      if (dayKey(local.end) < ERA.BASE_UNCERTAIN_UNTIL) assumptions.push(LOCAL_PENALTY_BASE_NOTICE);
      if (needsSimultaneousNotice(reduction, a.amendedFilingDate)) assumptions.push(LOCAL_PENALTY_SIMULTANEOUS_NOTICE);
    }
  }

  if (a.applyLatePaymentPenalty) {
    const pay = a.paymentDate ?? a.amendedFilingDate;
    if (pay) {
      delayedDetail = computeLocalDelayedPenalty({
        unpaidLocalTax: localAdditional,
        nationalDeadline: a.nationalDeadline,
        paymentDate: pay,
      });
      pushDelayedAssumptions(delayedDetail, assumptions);
    }
  }
  if (dayKey(local.end) >= ERA.INDEPENDENT_FROM && dayKey(local.end) < ERA.AMBIGUOUS_2013_UNTIL) {
    assumptions.push(LOCAL_PENALTY_2013_BOUNDARY_NOTICE);
  }

  if (!a.applyUnderReportingPenalty && !a.applyLatePaymentPenalty) return undefined;
  if (pre2014) assumptions.push(LOCAL_PENALTY_PRE_2014_NOTICE);
  return {
    ...(filingDetail ? { filing: filingDetail } : {}),
    ...(delayedDetail ? { delayed: delayedDetail } : {}),
    total: (filingDetail?.penalty ?? 0) + (delayedDetail?.penalty ?? 0),
    localFinalDeadline: localIso,
    assumptions,
    ...(pre2014 ? { unsupportedReason: "pre_2014_surtax" as const } : {}),
  };
}

// ============================================================
// 산출근거 단계 (한국어 풀어쓰기)
// ============================================================

const won = (n: number): string => n.toLocaleString("ko-KR");

function filingStep(f: LocalFilingPenaltyDetail): CalculationStep {
  const label = f.kind === "non_filing" ? "지방소득세 무신고가산세" : "지방소득세 과소신고가산세";
  const baseWord = f.kind === "non_filing" ? "무신고납부세액" : "과소신고납부세액";
  const core =
    f.fraudBase !== undefined
      ? `부정행위분 ${won(f.fraudBase)} × 40% + 그 밖의 분 ${won(f.normalBase ?? 0)} × 10%`
      : `지방소득세 ${baseWord} ${won(f.base)} × ${Math.round(f.rate * 100)}%`;
  const formula =
    f.reductionRate > 0
      ? `${core} = ${won(f.grossPenalty)} − 감면 ${Math.round(f.reductionRate * 100)}% ${won(f.reductionAmount)}`
      : `${core} = ${won(f.grossPenalty)}`;
  return { label, formula, amount: f.penalty, legalBasis: f.basis, sub: true };
}

function delayedStep(d: LocalDelayedPenaltyDetail): CalculationStep {
  const rateText = (r: number) => `${(r / 1000).toFixed(3)}%`;
  const body = d.breakdown.length > 1
    ? d.breakdown.map((s) => `${s.days}일 × ${rateText(s.ratePer100k)} = ${won(s.amount)}`).join(" + ")
    : `미납 지방소득세 ${won(d.unpaidLocalTax)} × ${d.days}일 × ${rateText(d.ratePer100k)}`;
  const cap = d.capApplied
    ? ` → 미납세액의 75% 한도 ${won(d.capAmount)} 적용`
    : d.capInEffect ? "" : " (부과일이 2015.5.18. 전이라 75% 한도 없음)";
  return {
    label: `지방소득세 납부지연가산세 (${d.days}일)`,
    formula: `${body}${cap} (지방 법정납부기한 ${d.localDeadline} 다음 날부터 자진납부일 ${d.paymentDate}까지)`,
    amount: d.penalty,
    legalBasis: d.basis,
    sub: true,
  };
}

/** 지방소득세 가산세 산출근거 — 합계 단계 하나와 세부 단계(sub). 가산세가 0이면 빈 배열 */
export function localIncomePenaltySteps(d: LocalIncomePenaltyDetail): CalculationStep[] {
  if (d.total <= 0) {
    // 지방 법정기한이 2014.1.1. 전이라 산정하지 않은 경우 — 0원 단계로 사유를 밝힌다
    return d.unsupportedReason
      ? [{ label: "지방소득세 가산세 (미산정)", formula: LOCAL_PENALTY_PRE_2014_NOTICE, amount: 0, legalBasis: `${LOCAL_PENALTY.NON_FILING}~§55` }]
      : [];
  }
  const parts: CalculationStep[] = [];
  if (d.filing && d.filing.penalty > 0) parts.push(filingStep(d.filing));
  if (d.delayed && d.delayed.penalty > 0) parts.push(delayedStep(d.delayed));
  return [
    {
      label: "지방소득세 가산세",
      formula: "지방소득세를 국세와 같은 날 신고·납부한 것으로 보고 지방세기본법 가산세를 별도로 산정 (확인 필요)",
      amount: d.total,
      legalBasis: `${LOCAL_PENALTY.NON_FILING}~§55 · ${LOCAL_PENALTY.REDUCTION}`,
    },
    ...parts,
  ];
}

/** 총 납부세액 산식에 붙일 문구 */
export function localIncomePenaltyTotalSuffix(d: LocalIncomePenaltyDetail | undefined): string {
  return d && d.total > 0 ? ` + 지방소득세 가산세 ${won(d.total)}` : "";
}
