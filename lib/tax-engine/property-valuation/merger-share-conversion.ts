/**
 * 합병 합산 경로 — 피합병 사업연도 없는 연도 분모의 §17의3⑤ 환산 (순수 함수)
 *
 * 근거: 상증칙 §17의3⑤(환산식) · 서면4팀-945(2007.3.21.)(피합병 사업연도 없는 연도 = 합병법인의 당해
 *   사업연도말 발행주식총수 — 합병신주는 환산하지 않음) · 상증통 63-56…12(겹치는 연도 = 합병후 발행주식총수).
 *
 * 산식 (연도 i에 겹치는 피합병 사업연도가 없을 때):
 *   분모[i] = 합병법인 실제 사업연도말 발행주식총수[i]
 *           × Π_{c : 종료일[i] < 변동일(c) ≤ 평가기준일, 윈도우 내, 합병등기일과 같은 날 제외}
 *               (c 직후 발행주식총수 ÷ c 직전 발행주식총수)          ← 변동일 오름차순 누적 곱, 매 곱셈 floor
 *   c 직전 발행주식총수(pre)는 합병법인 **실제 사업연도말 주식수 체인**에서 구한다(totalShares 역산 아님):
 *     · 직전 연도말 k(종료일 < 변동일 중 가장 늦은 연도) ~ 변동일 사이에 합병등기일이 없으면 전진:
 *         pre = 주식수[k] + Σ(종료일[k] 뒤 ~ c 전 변동의 ±주식수)
 *     · 그 사이에 합병등기일이 있으면(합병신주 수는 입력에 없다) 다음 기준점에서 후진:
 *         pre = 다음 기준점 주식수 − Σ(c 포함 ~ 기준점까지 변동의 ±주식수)
 *         다음 기준점 = 변동일 이후 가장 이른 합병법인 사업연도말, 없으면 평가기준일 현재 발행주식총수
 *     · post = pre ± c 주식수 (증자 +, 감자 −)
 *   비율 누적은 converted-shares.ts의 applyConversionSteps(STEP 4 단일 소스)를 쓴다.
 *   변동이 없으면 분모 = 실제 사업연도말 주식수 그대로(교재 사례㉰ 2019 10,000주 유지).
 *
 * 겹치는 연도(피합병 사업연도 있음)는 분모 = 입력한 합병후 발행주식총수 그대로 — 합병등기일 뒤 자본변동이 있으면
 *   그 수를 §17의3⑤로 환산할지는 해석례로 확인되지 않아 「확인 필요」 경고만 남긴다.
 * 합병등기일과 같은 날 자본변동은 합병신주 발행으로 보고 환산에서 빼고 경고한다.
 */

import { differenceInCalendarDays } from "@/lib/tax-engine/utc-date";
import { format } from "@/lib/tax-engine/utc-date";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { signedDelta } from "./converted-shares";
import { applyConversionSteps } from "./converted-shares";
import { isConvertedCapitalChange } from "./section-56-paid-in-era";
import type { ConversionStep } from "./converted-shares";
import type { DatedCapitalChange } from "./converted-shares";
import type { MergerNetIncomeContext } from "@/lib/tax-engine/types/merger-net-income.types";

export interface MergerShareConversionArgs {
  ctx: MergerNetIncomeContext;
  /** 연도별 피합병 사업연도 겹침 여부 (acquirerYearHasTargetOverlap) */
  hasOverlap: readonly [boolean, boolean, boolean];
  /** 윈도우 내 자본변동 — filterWindowCapitalChanges 결과(변동일 오름차순) */
  windowChanges: readonly DatedCapitalChange[];
  /** 평가기준일 현재 발행주식총수 — 전1년 종료일 뒤 합병이 있을 때만 후진 기준점으로 쓴다 */
  totalShares: number;
  evaluationDate: Date;
  /** 유상증자·유상감자도 환산하는지 (기본 true) — false면 직전 잔고 계산에만 쓴다(calcConvertedShares와 같은 규칙) */
  convertPaidChanges?: boolean;
  /** 무상감자도 환산하는지 (기본 true) — false면 직전 잔고 계산에만 쓴다(calcConvertedShares와 같은 규칙) */
  convertFreeReductions?: boolean;
}

export interface MergerShareConversionResult {
  /** 연도별 분모 후보 — 겹치지 않는 연도만 환산, 겹치는 연도는 acq.shares 그대로(분모는 postMergerShares) */
  shares: [number, number, number];
  /** 겹치지 않는 연도에 반영된 변동 건수 */
  appliedChangeCount: number;
  warnings: string[];
}

export function convertMergerAcquirerShares(args: MergerShareConversionArgs): MergerShareConversionResult {
  const { ctx, hasOverlap, windowChanges, totalShares, evaluationDate } = args;
  const reg = ctx.mergerRegistrationDate;
  const acq = ctx.acquirer;
  const warnings: string[] = [];
  const base: [number, number, number] = [acq[0].shares, acq[1].shares, acq[2].shares];

  const sameDay = windowChanges.filter((c) => differenceInCalendarDays(c.changeDate, reg) === 0);
  if (sameDay.length > 0) {
    warnings.push(
      `확인 필요: 합병등기일(${format(reg, "yyyy.MM.dd")})과 같은 날 자본변동 ${sameDay.length}건은 합병신주 발행으로 보고 ` +
        `합병 합산 분모 환산에서 뺐습니다. 합병신주는 환산하지 않으므로(${VALUATION.UNLISTED_MERGER_NO_TARGET_YEAR_RULING}) 자본금 변동에 넣지 마세요.`,
    );
  }
  const changes = windowChanges.filter((c) => differenceInCalendarDays(c.changeDate, reg) !== 0);

  const afterReg = changes.filter((c) => differenceInCalendarDays(c.changeDate, reg) > 0).length;
  if (afterReg > 0 && hasOverlap.some((o) => o)) {
    warnings.push(
      `확인 필요: 피합병법인 사업연도와 겹치는 연도의 분모는 입력한 합병후 발행주식총수를 그대로 썼습니다. ` +
        `합병등기일 뒤 자본변동 ${afterReg}건을 합병후 발행주식총수에 ${VALUATION.UNLISTED_SHARE_CONVERSION_FORMULA}로 ` +
        `환산할지는 해석례로 확인되지 않았습니다.`,
    );
  }

  const idx = [0, 1, 2].filter((i) => !hasOverlap[i]);
  const steps: ConversionStep[] = [];
  let appliedChangeCount = 0;
  changes.forEach((c, p) => {
    if (!idx.some((i) => acq[i].endDate < c.changeDate)) return; // 겹치지 않는 연도에 영향 없음
    if (!isConvertedCapitalChange(c, args)) return; // 2011.7.25. 전 유상·2000.1.1. 전 무상감자는 환산하지 않음
    appliedChangeCount++;
    // 직전 연도말 k (종료일 < 변동일 중 가장 늦은 연도)
    const k = [0, 1, 2]
      .filter((i) => acq[i].endDate < c.changeDate)
      .reduce((a, b) => (acq[a].endDate > acq[b].endDate ? a : b));
    const mergerBetween =
      differenceInCalendarDays(reg, acq[k].endDate) > 0 && differenceInCalendarDays(c.changeDate, reg) > 0;
    let pre: number;
    if (!mergerBetween) {
      pre = acq[k].shares;
      for (let q = 0; q < p; q++) if (changes[q].changeDate > acq[k].endDate) pre += signedDelta(changes[q]);
    } else {
      const later = [0, 1, 2].filter((i) => acq[i].endDate >= c.changeDate);
      const point = later.length > 0
        ? (() => {
            const n = later.reduce((a, b) => (acq[a].endDate < acq[b].endDate ? a : b));
            return { date: acq[n].endDate, shares: acq[n].shares };
          })()
        : { date: evaluationDate, shares: totalShares };
      pre = point.shares;
      for (let q = p; q < changes.length; q++) if (changes[q].changeDate <= point.date) pre -= signedDelta(changes[q]);
    }
    steps.push({ changeDate: c.changeDate, countBefore: pre, countAfter: pre + signedDelta(c) });
  });

  const converted = applyConversionSteps(
    idx.map((i) => base[i]),
    idx.map((i) => acq[i].endDate),
    steps,
    warnings,
  );
  const shares: [number, number, number] = [...base];
  idx.forEach((i, j) => (shares[i] = converted[j]));
  return { shares, appliedChangeCount, warnings };
}
