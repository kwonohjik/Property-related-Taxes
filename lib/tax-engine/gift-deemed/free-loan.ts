/** (6) 금전 무상대출 등에 따른 이익의 증여 (상증법 §41의4) + 다년 분할(§41의4②) */
import { addYears, differenceInCalendarDays, format, parseISO } from "../utc-date";
import { GIFT } from "../legal-codes";
import { applyRateFraction, safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, FreeLoanInput } from "./types";
import { FREE_LOAN_THRESHOLD, resolveFreeLoanRate } from "../data/gift-deemed-rates";

/** 연간 증여이익 = floor(대출금 × 적정이자율) − 실제이자(연간). max(0,) */
function calcAnnualBenefit(
  loanAmount: number,
  appropriateRate: { numer: number; denom: number },
  actualInterestPaid: number,
): number {
  const interestByRate = applyRateFraction(loanAmount, appropriateRate.numer, appropriateRate.denom);
  return Math.max(0, interestByRate - actualInterestPaid);
}

export function calcFreeLoanGift(input: FreeLoanInput): DeemedGiftResult {
  const { loanAmount, actualInterestPaid, appropriateRate, isRelatedParty, hasJustifiableReason, loanStartDate, loanEndDate } = input;

  if (!isRelatedParty && hasJustifiableReason) {
    return {
      type: "free_loan",
      applied: false,
      deemedGiftValue: 0,
      breakdown: [{ label: "상증법 §41의4③ — 거래관행상 정당한 사유 (비특수관계인)", amount: 0 }],
      exclusionReason: "거래관행상 정당한 사유 (비특수관계인)",
      legalBasis: GIFT.FREE_LOAN,
    };
  }

  // ── 다년 분할 (§41의4②) — 기간 양끝 모두 입력 시만. 한쪽이라도 없으면 단건(회귀 0) ──
  if (loanStartDate && loanEndDate) {
    return _calcFreeLoanMultiPeriod(input, loanStartDate, loanEndDate);
  }

  // ── 단건 1년분 (현행 — 회귀 보존) ──
  const interestByRate = applyRateFraction(loanAmount, appropriateRate.numer, appropriateRate.denom);
  const benefit = interestByRate - actualInterestPaid;
  const value = Math.max(0, benefit);
  const applied = benefit >= FREE_LOAN_THRESHOLD;
  const ratePct = (appropriateRate.numer * 100) / appropriateRate.denom;

  const steps: CalculationStep[] = [
    { label: "대출금액", amount: loanAmount, lawRef: GIFT.FREE_LOAN },
    { label: `적정이자율(${ratePct}%) 적용액`, amount: interestByRate },
    { label: "실제 지급이자", amount: -actualInterestPaid },
    { label: "증여이익 (적정이자 − 실제이자)", amount: benefit },
  ];
  if (!applied) {
    return {
      type: "free_loan",
      applied: false,
      deemedGiftValue: 0,
      breakdown: steps,
      exclusionReason: "증여이익 1천만 미만",
      legalBasis: GIFT.FREE_LOAN,
      thresholdEcho: { benefit, threshold: FREE_LOAN_THRESHOLD },
    };
  }
  steps.push({ label: "증여재산가액", amount: value, lawRef: GIFT.FREE_LOAN });
  return { type: "free_loan", applied: true, deemedGiftValue: value, breakdown: steps, legalBasis: GIFT.FREE_LOAN };
}

/**
 * §41의4② 다년 분할 — "1년 되는 날의 다음 날에 매년 새로 대출받은 것으로 본다".
 * 각 연도 별개 증여(합산 금지, deemedGiftValue=첫 window). 마지막 해 1년 미만 시 일수 안분.
 * 적정이자율 = window 개시일(= 그 해 새로 대출받은 날) 기준 시기별 율(`resolveFreeLoanRate`) — 영 §31의4③
 *   「대출받은 날을 기준으로 계산」. 입력 `appropriateRate`(증여일 기준)는 이 경로에서 쓰지 않는다
 *   (증여일 ≠ 대출 시작일이거나 기간이 율 변경일을 걸치면 첫 해 율이 뒤 해에 그대로 번졌다).
 * ⚠️ 일수/365 명문 조항 없음 — §41의4② 의제에서 도출, 집행기준 41의4-31의4-3 사례 기준 분모 365 고정(윤년 366 미지원).
 *    일수는 첫날·끝날 중 한쪽만 산입(같은 사례 244일) — 1.1.~12.31.도 364일로 안분된다.
 * 날짜는 parseISO(로컬 자정)·differenceInCalendarDays(시각·DST 불변)·format로 통일 — 타임존 혼용 off-by-one 방지.
 */
function _calcFreeLoanMultiPeriod(
  input: FreeLoanInput,
  loanStartDate: string,
  loanEndDate: string,
): DeemedGiftResult {
  const { loanAmount, actualInterestPaid } = input;
  const start = parseISO(loanStartDate);
  const end = parseISO(loanEndDate);

  const periodBreakdown: NonNullable<DeemedGiftResult["periodBreakdown"]> = [];
  const rates: { numer: number; denom: number }[] = [];
  const annualBenefits: number[] = [];
  for (let index = 0; index < 100; index++) {
    const windowStart = addYears(start, index);
    if (windowStart > end) break;
    // 1년 되는 날의 다음 날 = 다음 해 새 대출일 (집행기준 41의4-31의4-3: 2022.5.1. 대출 → 2023.5.1. 새 대출)
    const nextWindowStart = addYears(windowStart, 1);
    const isLast = end <= nextWindowStart;
    const windowDate = format(windowStart, "yyyy-MM-dd");
    const rate = resolveFreeLoanRate(windowDate);
    const annualBenefit = calcAnnualBenefit(loanAmount, rate, actualInterestPaid);
    rates.push(rate);
    annualBenefits.push(annualBenefit);
    let benefit: number;
    let dayCount: number;
    if (isLast) {
      // 마지막 window — 1년 미만이면 일수 안분 floor(연이익 × 일수/365).
      // 일수 = 종료일 − 그 해 대출일 (첫날·끝날 중 한쪽만 산입) — 집행기준 41의4-31의4-3
      //   「2023.5.1.~2023.12.31. → 244/365」. 양끝을 모두 넣으면 245일로 하루 많다.
      const actualDays = differenceInCalendarDays(end, windowStart);
      dayCount = actualDays;
      benefit = actualDays >= 365 ? annualBenefit : safeMultiplyThenDivide(annualBenefit, actualDays, 365);
    } else {
      benefit = annualBenefit;
      dayCount = 365;
    }
    periodBreakdown.push({
      index,
      giftDate: windowDate,
      baseValue: loanAmount,
      benefit,
      applied: benefit >= FREE_LOAN_THRESHOLD,
      dayCount,
    });
    if (isLast) break;
  }

  const first = periodBreakdown[0];
  const deemedGiftValue = first?.applied ? first.benefit : 0;
  const pctOf = (r: { numer: number; denom: number }) => (r.numer * 100) / r.denom;
  const uniform = rates.every((r) => r.numer * rates[0].denom === rates[0].numer * r.denom);
  const steps: CalculationStep[] = [{ label: "대출금액", amount: loanAmount, lawRef: GIFT.FREE_LOAN }];
  // 율이 해마다 같으면 종전 한 줄 그대로, 율이 바뀌는 기간이면 해마다 그 해 율을 표시
  if (uniform && rates.length > 0) {
    steps.push({ label: `적정이자율(${pctOf(rates[0])}%) 적용 연 증여이익`, amount: annualBenefits[0], lawRef: GIFT.FREE_LOAN });
  }
  periodBreakdown.forEach((p, i) => {
    const dayNote = p.dayCount !== undefined && p.dayCount < 365 ? `, ${p.dayCount}일 안분` : "";
    const rateNote = uniform ? "" : `, 적정이자율 ${pctOf(rates[i])}%`;
    steps.push({
      label: `${p.giftDate} (${p.index + 1}년차${rateNote}${dayNote})${p.applied ? "" : " — 1천만 미만"}`,
      amount: p.benefit,
    });
  });
  steps.push({ label: "증여재산가액 (첫 연도·현재 증여)", amount: deemedGiftValue, lawRef: GIFT.FREE_LOAN_PERIOD, note: "§41의4② 매년 새로" });

  return {
    type: "free_loan",
    applied: deemedGiftValue > 0,
    deemedGiftValue,
    breakdown: steps,
    legalBasis: GIFT.FREE_LOAN_PERIOD,
    periodBreakdown,
  };
}
