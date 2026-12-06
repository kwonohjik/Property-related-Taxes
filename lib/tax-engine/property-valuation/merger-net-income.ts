/**
 * 합병 후 3년 미경과 합병법인 순손익액 계산 (순수 함수)
 *
 * 근거: 상증통 63-56…12 제2호(합병법인·피합병법인 순손익액 합계 ÷ 합병후 발행주식총수)
 *   · 서면4팀-1071(2004.7.13.: 사업연도가 다르면 피합병 순손익액을 겹치는 기간으로 안분) · 재재산-181(2020.2.18.)
 *   · 서면4팀-945(2007.3.21.: 피합병 사업연도 없는 연도 = 합병법인 당해 사업연도말 발행주식총수).
 *   상증령 §56③은 각 사업연도 주식수(종료일 현재 발행주식총수·증자·감자 환산)만 정하고 합병 합산 규정은 없다.
 *
 * 단일 통합 알고리즘 (사례㉮·㉯·㉰ 분기 없음 — 동일 사업연도는 overlap=12개월으로 자연 흡수):
 *   각 합병법인 역년마다:
 *     targetSum  = Σ 피합병 사업연도: netIncome × (역년과 겹치는 개월수) / (그 피합병 사업연도 개월수)   // 월수 안분
 *     combined   = 합병법인 순손익액 + targetSum                                // 음수 통산(절단 X)
 *     shares     = 겹침 有 → 합병후 발행주식총수 / 無 → 합병법인 당시 주식수(합병전 단독연도)
 *                  (無 연도는 그 사업연도 종료일 뒤 자본변동을 상증칙 §17의3⑤로 환산한 값 — merger-share-conversion.ts)
 *     perShare   = floor(combined / shares)
 *     합병법인 사업연도가 1년 미만이면 perShare·combined를 상증칙 §17의3②로 1년 환산(× 12 / 개월수).
 *     피합병법인의 1년 미만 사업연도는 환산하지 않고 실제 금액을 겹치는 개월수로 합산한다
 *     (상증통 63-56…12 — 합병일이 속한 피합병 사업연도가 1년 미만으로 합병후부터 합산되는 경우 연환산 안 함).
 *   음수→0 절단은 본 모듈이 아니라 최종 calcWeightedAvg3y(§56①)에서만 적용한다.
 *
 * 설계: docs/02-design/features/unlisted-net-income-fiscal-year-change.engine.design.md §3
 * Anchor: __tests__/tax-engine/property-valuation/merger-net-income.test.ts (A-1·A-2·A-3)
 */

import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { truncateTowardZero } from "@/lib/tax-engine/tax-utils";
import { monthsBetween } from "@/lib/tax-engine/property-valuation/fiscal-year-annualize";
import { fiscalYearMonths } from "@/lib/tax-engine/property-valuation/fiscal-year-annualize";
import { annualizePerShareNetIncome } from "@/lib/tax-engine/property-valuation/fiscal-year-annualize";
import type {
  MergerNetIncomeContext,
  MergerNetIncomeResult,
  MergerYearEcho,
} from "@/lib/tax-engine/types/merger-net-income.types";

/**
 * 피합병 사업연도(targetStart~targetEnd)와 합병법인 역년(acqStart~acqEnd)의 겹치는 캘린더 개월수.
 * 겹침 없으면 0. (절상 없음 — 사업연도가 다르면 겹치는 기간으로 안분 · 서면4팀-1071)
 */
function overlapMonths(
  targetStart: Date,
  targetEnd: Date,
  acqStart: Date,
  acqEnd: Date,
): number {
  const s = targetStart > acqStart ? targetStart : acqStart;
  const e = targetEnd < acqEnd ? targetEnd : acqEnd;
  if (e < s) return 0;
  return monthsBetween(s, e, { floorToOne: false });
}

/** 합병법인 연도별 피합병 사업연도 겹침 여부 [전1년, 전2년, 전3년] — 분모 분기(합병후 총수 / 그 연도말 주식수)의 단일 술어 */
export function acquirerYearHasTargetOverlap(ctx: MergerNetIncomeContext): [boolean, boolean, boolean] {
  const has = (i: 0 | 1 | 2) =>
    ctx.targetFiscalYears.some(
      (tg) => overlapMonths(tg.startDate, tg.endDate, ctx.acquirer[i].startDate, ctx.acquirer[i].endDate) > 0,
    );
  return [has(0), has(1), has(2)];
}

/** 연도별 합산 순손익액(1년 미만 사업연도는 1년 환산) — 영업권 가.(§59③)·별지 5쪽 ①②③ 공용 */
export function annualizedCombined(row: MergerYearEcho): number {
  return row.annualization?.annualizedCombinedNetIncome ?? row.combinedNetIncome;
}

/**
 * @param convertedAcquirerShares 겹치지 않는 연도의 §17의3⑤ 환산 분모(convertMergerAcquirerShares). 생략 시 acq.shares.
 */
export function computeMergerPerShareNetIncome(
  ctx: MergerNetIncomeContext,
  convertedAcquirerShares?: readonly [number, number, number],
): MergerNetIncomeResult {
  const breakdown = ctx.acquirer.map((acq, i): MergerYearEcho => {
    let targetApportioned = 0;
    let hasOverlap = false;
    for (const tg of ctx.targetFiscalYears) {
      const months = overlapMonths(tg.startDate, tg.endDate, acq.startDate, acq.endDate);
      if (months <= 0) continue;
      hasOverlap = true;
      // netIncome(그 사업연도 실제 금액) × 겹치는 개월수 / 사업연도 개월수 (음수 허용 — BigInt fallback로 정밀)
      targetApportioned += safeMultiplyThenDivide(tg.netIncome, months, fiscalYearMonths(tg.startDate, tg.endDate));
    }
    const combinedNetIncome = acq.netIncome + targetApportioned;
    const ownShares = convertedAcquirerShares?.[i] ?? acq.shares;
    const sharesUsed = hasOverlap ? ctx.postMergerShares : ownShares;
    const rawPerShare = sharesUsed > 0 ? truncateTowardZero(combinedNetIncome / sharesUsed) : 0; // 결손도 0 쪽 끝수 버림
    const acquirerMonths = fiscalYearMonths(acq.startDate, acq.endDate);
    const annualization =
      acquirerMonths > 0 && acquirerMonths < 12
        ? {
            months: acquirerMonths,
            perShareBefore: rawPerShare,
            annualizedCombinedNetIncome: annualizePerShareNetIncome(combinedNetIncome, acq.startDate, acq.endDate),
          }
        : undefined;
    const perShare = annualizePerShareNetIncome(rawPerShare, acq.startDate, acq.endDate);
    return {
      acquirerNetIncome: acq.netIncome,
      targetApportioned,
      combinedNetIncome,
      sharesUsed,
      perShare,
      ...(annualization ? { annualization } : {}),
      ...(!hasOverlap && ownShares !== acq.shares ? { acquirerSharesBeforeConversion: acq.shares } : {}),
    };
  }) as [MergerYearEcho, MergerYearEcho, MergerYearEcho];

  return {
    perShare: [breakdown[0].perShare, breakdown[1].perShare, breakdown[2].perShare],
    combined: [
      annualizedCombined(breakdown[0]),
      annualizedCombined(breakdown[1]),
      annualizedCombined(breakdown[2]),
    ],
    breakdown,
  };
}
