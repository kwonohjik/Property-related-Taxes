/** (5) 부동산 무상사용에 따른 이익의 증여 (상증법 §37) + 다기간(시행령§27③⑤)·경정청구(§79②1호·§81⑨) */
import { addMonths, addYears, differenceInMonths } from "../utc-date";
import { GIFT } from "../legal-codes";
import { applyRateFraction, safeMultiplyThenDivide } from "../tax-utils";
import { round2 } from "../area-utils";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, FreeRealEstateInput, FreeUsePeriod, RectificationInput } from "./types";
import type { FreeUseJointShare } from "./gift-deemed-input-types";
import { sameClauseAggregate } from "./same-clause-43-2";
import {
  FREE_LOAN_RATE_HISTORY,
  resolveFreeLoanRate,
  type RateFraction,
  FREE_USE_ANNUAL_RATE,
  FREE_USE_DISCOUNT,
  FREE_USE_YEARS,
  FREE_USE_THRESHOLD,
  FREE_LOAN_THRESHOLD,
  RECT_MONTHS_FREE_USE,
  RECT_MONTHS_COLLATERAL,
} from "../data/gift-deemed-rates";

type SubType = FreeRealEstateInput["subType"];

/**
 * 「상증법」§43²·영 §32의4 2호(§37①)·2의2호(§37②) — 기준금액(영 §27④ 1억·⑥ 1천만원) 판정에만
 * 1년 이내 같은 유형 선행 이익을 더한다. 과세액은 당해 이익(`same-clause-43-2.ts` 정책).
 */
type Gate43 = (benefit: number, threshold: number) => { met: boolean; row?: CalculationStep };
function gate43(input: FreeRealEstateInput): Gate43 {
  const labels =
    input.subType === "free_use" ? { amount: "1억", unit: "부동산 무상사용" } : { amount: "1천만원", unit: "부동산 무상담보" };
  return (benefit, threshold) => {
    const agg = sameClauseAggregate(input.giftDate, input.priorSameClauseGains, benefit, labels);
    return { met: benefit > 0 && agg.total >= threshold, row: agg.row };
  };
}

/**
 * 법률 제13557호(2015.12.15.) 부칙 §1·§2 — 2016.1.1. 이후 증여분부터: §37② 무상담보 신설 ·
 * §37① 대상이 「특수관계인의 부동산」에서 「타인의 부동산」으로(§37③ 정당한 사유 한정).
 */
const SEC37_REFORM_FROM = "2016-01-01";
/** 영 제29533호(2019.2.12.) 부칙 §2 — 영 §27② 균등 면적·대표사용자. 그 전은 구 영 §27① 실지사용자 1명 */
const JOINT_USE_FROM = "2019-02-12";

/** UTC 자정 Date → YYYY-MM-DD (API `toDate` 경로) */
const isoDay = (date: Date | undefined) => date?.toISOString().slice(0, 10);

/** 율 표시 — 46/1000 → "4.6%" */
const ratePct = (r: RateFraction) => `${(r.numer * 100) / r.denom}%`;

/**
 * 영 §27⑤ → 영 §31의4① 본문 적정 이자율 — 담보 이용 개시일 기준 시기별 율.
 * 개시일이 없으면(엔진 직접 호출) 현행 율 — 화면·API 경로는 증여일을 항상 싣는다.
 */
function collateralRate(startDate: string | undefined): RateFraction {
  return startDate ? resolveFreeLoanRate(startDate) : FREE_LOAN_RATE_HISTORY[FREE_LOAN_RATE_HISTORY.length - 1].rate;
}

/** ㎡ → 0.01㎡ 정수(round2 후) — 몫 비율을 정수 분수로 */
const centiArea = (a: number) => Number(round2(a).toFixed(2).replace(".", ""));

/** 영 §27② 이 사람 몫 분수 */
function jointShare(j: FreeUseJointShare): { numer: number; denom: number; note: string } {
  if (j.basis === "area") {
    return { numer: centiArea(j.ownArea), denom: centiArea(j.totalArea), note: `사용면적 ${round2(j.ownArea)}㎡ / 전체 ${round2(j.totalArea)}㎡` };
  }
  return { numer: j.ownCount, denom: j.userCount, note: `${j.userCount}명이 같은 면적을 쓴 것으로 보고 ${j.ownCount}명 몫` };
}

/** §37② 시행 전 담보 이용 · 영 §27② 시행 전 공동사용 → 범위 밖 차단 */
function assertEra(subType: SubType, startDate: string | undefined, jointUse: FreeUseJointShare | undefined): void {
  if (!startDate) return;
  if (subType === "collateral" && startDate < SEC37_REFORM_FROM) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "상증법 §37② 부동산 무상담보는 2016.1.1. 이후 담보 이용을 개시한 분부터 적용합니다(법률 제13557호 부칙 §2) — 그 전 개시분은 이 계산 범위 밖입니다",
    );
  }
  if (subType === "free_use" && jointUse && startDate < JOINT_USE_FROM) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "2019.2.12. 전 무상사용 개시분은 실지사용자 한 사람이 부동산 전체를 무상사용한 것으로 봅니다(구 상증령 §27①) — 「여러 명이 함께 사용」을 끄고 실지사용자 기준으로 입력하세요",
    );
  }
}

interface SinglePeriodCalc {
  base: number; // free_use 부동산가액(공동사용이면 이 사람 몫) / collateral 차입금
  benefit: number; // free_use 5년 현가합 / collateral 차입이익
  applied: boolean; // 기준금액 충족
  threshold: number;
  rate?: RateFraction; // collateral 적용 적정 이자율
}

/** 단일 기간 무상사용/담보이익 — 단일·다기간 공용(dual-truth 회피) */
function calcSinglePeriod(
  subType: SubType,
  p: { propertyValue?: number; loanAmount?: number; actualInterestPaid?: number },
  startDate: string | undefined,
  jointUse: FreeUseJointShare | undefined,
): SinglePeriodCalc {
  if (subType === "free_use") {
    const whole = p.propertyValue ?? 0;
    const share = jointUse ? jointShare(jointUse) : undefined;
    const pv = share ? safeMultiplyThenDivide(whole, share.numer, share.denom) : whole;
    // 연간 무상사용이익 = floor(부동산가액 × 2/100)
    const annualBenefit = applyRateFraction(pv, FREE_USE_ANNUAL_RATE.numer, FREE_USE_ANNUAL_RATE.denom);
    let pvSum = 0;
    for (let n = 1; n <= FREE_USE_YEARS; n++) {
      // floor(연이익 × 10^n / 11^n) — 1/1.1^n 정수경로
      pvSum += safeMultiplyThenDivide(annualBenefit, FREE_USE_DISCOUNT.unit ** n, FREE_USE_DISCOUNT.base ** n);
    }
    return { base: pv, benefit: pvSum, applied: pvSum >= FREE_USE_THRESHOLD, threshold: FREE_USE_THRESHOLD };
  }
  // collateral (무상담보) — 차입금 × 개시일 적정 이자율 − 실제이자
  const loan = p.loanAmount ?? 0;
  const interest = p.actualInterestPaid ?? 0;
  const rate = collateralRate(startDate);
  const benefit = applyRateFraction(loan, rate.numer, rate.denom) - interest;
  return { base: loan, benefit, applied: benefit >= FREE_LOAN_THRESHOLD, threshold: FREE_LOAN_THRESHOLD, rate };
}

export function calcFreeRealEstateGift(input: FreeRealEstateInput): DeemedGiftResult {
  const { subType, isRelatedParty, hasJustifiableReason, periods, rectification } = input;
  const jointUse = subType === "free_use" ? input.jointUse : undefined;
  // 이번 증여(첫 기간) 개시일 — 다기간이면 첫 기간 개시일, 단일이면 증여일
  const startDate = periods?.length ? periods[0].startDate : isoDay(input.giftDate);
  (periods?.length ? periods.map((p) => p.startDate) : [startDate]).forEach((d) => assertEra(subType, d, jointUse));

  if (input.cohabitsWithOwner) {
    return _fail("상증법 §37① 괄호 — 부동산 소유자와 함께 거주하는 주택과 그에 딸린 토지는 제외");
  }
  if (!isRelatedParty && startDate && startDate < SEC37_REFORM_FROM) {
    return _fail("2016.1.1. 전 개시분 — 구 상증법 §37①은 특수관계인의 부동산만 대상");
  }
  if (!isRelatedParty && hasJustifiableReason) {
    return _fail("상증법 §37③ — 거래관행상 정당한 사유 (비특수관계인)");
  }

  // ── 다기간 (G2/G3) ──
  const gate = gate43(input);
  if (periods?.length) {
    return _attachRect(_calcMultiPeriod(subType, periods, gate, jointUse), subType, rectification);
  }

  // ── 단일기간 ──
  const single = calcSinglePeriod(subType, input, startDate, jointUse);
  const g = gate(single.benefit, single.threshold);
  const c = { ...single, applied: g.met };

  if (subType === "free_use") {
    const annualBenefit = applyRateFraction(c.base, FREE_USE_ANNUAL_RATE.numer, FREE_USE_ANNUAL_RATE.denom);
    const share = jointUse ? jointShare(jointUse) : undefined;
    const steps: CalculationStep[] = share
      ? [
          { label: "부동산 가액 (전체)", amount: input.propertyValue ?? 0, lawRef: GIFT.FREE_REALESTATE },
          { label: "이 사람 몫 부동산 가액 (여러 명이 함께 사용)", amount: c.base, lawRef: GIFT.FREE_REALESTATE, note: `상증령 §27② — ${share.note}` },
        ]
      : [{ label: "부동산 가액", amount: c.base, lawRef: GIFT.FREE_REALESTATE }];
    steps.push(
      { label: "연간 무상사용이익 (부동산가액 × 2%)", amount: annualBenefit },
      { label: `${FREE_USE_YEARS}년 현가합 (할인율 10%)`, amount: c.benefit, lawRef: GIFT.FREE_REALESTATE },
    );
    if (!c.applied) {
      return _attachRect(
        {
          type: "free_realestate",
          applied: false,
          deemedGiftValue: 0,
          breakdown: steps,
          exclusionReason: "무상사용이익 1억 미만",
          legalBasis: GIFT.FREE_REALESTATE,
          thresholdEcho: { pvSum: c.benefit, threshold: c.threshold },
        },
        subType,
        rectification
      );
    }
    steps.push({ label: "증여재산가액", amount: c.benefit, lawRef: GIFT.FREE_REALESTATE, note: "§37① 무상사용" });
    if (g.row) steps.push(g.row);
    return _attachRect(
      { type: "free_realestate", applied: true, deemedGiftValue: c.benefit, breakdown: steps, legalBasis: GIFT.FREE_REALESTATE },
      subType,
      rectification
    );
  }

  // collateral 단일
  const value = Math.max(0, c.benefit);
  const rate = c.rate ?? collateralRate(startDate);
  const steps: CalculationStep[] = [
    { label: "차입금", amount: c.base, lawRef: GIFT.FREE_REALESTATE },
    {
      label: `적정이자율 ${ratePct(rate)} 적용액`,
      amount: applyRateFraction(c.base, rate.numer, rate.denom),
      note: "담보 이용 개시일의 적정 이자율 (상증령 §27⑤ → 상증령 §31의4①)",
    },
    { label: "실제 지급이자", amount: -(input.actualInterestPaid ?? 0) },
    { label: "차입이익", amount: c.benefit },
  ];
  if (!c.applied) {
    return _attachRect(
      {
        type: "free_realestate",
        applied: false,
        deemedGiftValue: 0,
        breakdown: steps,
        exclusionReason: "차입이익 1천만 미만",
        legalBasis: GIFT.FREE_REALESTATE,
        thresholdEcho: { benefit: c.benefit, threshold: c.threshold },
      },
      subType,
      rectification
    );
  }
  steps.push({ label: "증여재산가액", amount: value, lawRef: GIFT.FREE_REALESTATE, note: "§37② 무상담보" });
  if (g.row) steps.push(g.row);
  return _attachRect(
    { type: "free_realestate", applied: true, deemedGiftValue: value, breakdown: steps, legalBasis: GIFT.FREE_REALESTATE },
    subType,
    rectification
  );
}

/** 다기간 window 루프 — 각 window는 별개 증여. deemedGiftValue=첫 window(현재 증여)만(합산 금지) */
function _calcMultiPeriod(
  subType: SubType,
  periods: FreeUsePeriod[],
  gate: Gate43,
  jointUse: FreeUseJointShare | undefined,
): DeemedGiftResult {
  let aggRow: CalculationStep | undefined;
  const breakdown = periods.map((p, index) => {
    const c = calcSinglePeriod(subType, p, p.startDate, jointUse);
    // §43² — 선행 이익은 첫 기간(당해 증여) 판정에만 닿는다. 후속 기간 개시일은 영 §27③⑤상
    //   「5년·1년이 되는 날의 다음 날」이라 그 선행 이익의 소급 1년 윈도 밖이다.
    if (index > 0) return { index, giftDate: p.startDate, baseValue: c.base, benefit: c.benefit, applied: c.applied };
    const g = gate(c.benefit, c.threshold);
    aggRow = g.row;
    return { index, giftDate: p.startDate, baseValue: c.base, benefit: c.benefit, applied: g.met };
  });
  // ⚠️ 합산 금지(누진세율 과대): 세액연결용 deemedGiftValue = 첫 window 고정.
  //    첫 window 미달이면 0(현재 증여 과세제외). 후속 window는 미래 별건.
  const first = breakdown[0];
  const deemedGiftValue = first?.applied ? Math.max(0, first.benefit) : 0;
  const unit = subType === "free_use" ? "§37① 무상사용" : "§37② 무상담보";
  const steps: CalculationStep[] = breakdown.map((b) => ({
    label: `${b.giftDate} ${subType === "free_use" ? "현가합" : "차입이익"}${b.applied ? "" : " (기준금액 미달)"}`,
    amount: b.benefit,
    lawRef: GIFT.FREE_REALESTATE,
  }));
  steps.push({ label: "증여재산가액 (첫 기간·현재 증여)", amount: deemedGiftValue, lawRef: GIFT.FREE_REALESTATE, note: `${unit} 다기간` });
  if (aggRow) steps.push(aggRow);
  return {
    type: "free_realestate",
    applied: deemedGiftValue > 0,
    deemedGiftValue,
    breakdown: steps,
    legalBasis: GIFT.FREE_REALESTATE,
    periodBreakdown: breakdown,
  };
}

/** 경정청구(§79②1호·§81⑨) 부착 — 입력 시 base 결과에 rectification 추가 */
function _attachRect(base: DeemedGiftResult, subType: SubType, rect?: RectificationInput): DeemedGiftResult {
  if (!rect) return base;
  // 분모·만료기간 = 부동산무상사용기간(§81⑤): 무상사용 §27③후단 5년(60월) / 담보 §27⑤후단 1년(12월)
  const totalMonths = subType === "free_use" ? RECT_MONTHS_FREE_USE : RECT_MONTHS_COLLATERAL;
  const giftDate = new Date(rect.giftDate);
  const expiry = subType === "free_use" ? addYears(giftDate, 5) : addYears(giftDate, 1);
  const term = new Date(rect.terminationDate);
  // 월수 역산 — 1개월 미만의 일수는 1개월(시행령§81⑨ 후단), 음수→0
  const diff = differenceInMonths(expiry, term);
  const remainingMonths = Math.max(0, addMonths(term, diff) < expiry ? diff + 1 : diff);
  const refundableTax = safeMultiplyThenDivide(rect.giftTaxCalculated, remainingMonths, totalMonths);
  const steps: CalculationStep[] = [
    { label: "증여세 산출세액 (세대생략 할증 §57 포함)", amount: rect.giftTaxCalculated, lawRef: GIFT.RECTIFICATION_FORMULA_81_9 },
    { label: `× (잔여 ${remainingMonths}개월) / (${totalMonths}개월)`, amount: refundableTax, lawRef: GIFT.RECTIFICATION_79_2, note: "경정청구 가능 세액" },
  ];
  return {
    ...base,
    rectification: {
      giftTaxCalculated: rect.giftTaxCalculated,
      expiryDate: expiry.toISOString().slice(0, 10),
      remainingMonths,
      totalMonths,
      refundableTax,
      steps,
    },
  };
}

function _fail(reason: string): DeemedGiftResult {
  return {
    type: "free_realestate",
    applied: false,
    deemedGiftValue: 0,
    breakdown: [{ label: reason, amount: 0 }],
    exclusionReason: reason,
    legalBasis: GIFT.FREE_REALESTATE,
  };
}
