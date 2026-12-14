/**
 * 합병 §38 — 주주 매트릭스 (Phase B).
 * 다수 대주주 동시 산출 + 동일인 자기증여 차감(GIFT.MERGER_SELF_GIFT) + 증여자별 안분.
 * 자기증여 산식 = 재삼46014-950·재재산46014-46의 「가액 × (B/A)」(B/A>1이면 1 — 아래 max(0, …)와 동치).
 * 교재 사례2 해답(갑 4억 = 을 2.4억·소액 1.6억 / 병 6억 = 갑 3억·을 1.8억·소액 1.2억)과 전수 일치(2026-12-02 재대조).
 */
import { GIFT } from "../legal-codes";
import { applyRate, safeMultiply, safeMultiplyThenDivide, safeMulDivRound } from "../tax-utils";
import { isSameMergerShareholder } from "./capital-helpers";
import { judgeMergerRecipientMajor, NOT_MAJOR_SHAREHOLDER_REASON, resolveMergedPrice } from "./merger-valuation";
import { MERGER_DIVIDEND_ALL_TAXED_REASON } from "./merger-valuation";
import { mergerDividendDeduction } from "./merger-valuation";
import { FOR_PROFIT_DONEE_REASON } from "./taxpayer-gate";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, MergerInput, MergerMatrix } from "./types";

const ABSOLUTE_THRESHOLD = 300_000_000;

/**
 * 자기증여 = 이익 × (d × O) ÷ (k × U), 원 미만 반올림(safeMulDivRound와 같은 round-half-up).
 * 주식수 곱 d × O·k × U를 double로 먼저 만들면 2^53을 넘을 때 곱이 반올림돼 ±1원 어긋났다(2026-12-14) →
 * 모두 정수면 세 인수 곱을 BigInt로 계산. 정수가 아니면(⑫가 소수 주식수를 막지 않음) 종전 경로.
 */
function selfGiftRoundHalfUp(gain: number, d: number, overTotal: number, k: number, underTotal: number): number {
  if (![gain, d, overTotal, k, underTotal].every(Number.isInteger)) {
    return safeMulDivRound(gain, d * overTotal, k * underTotal);
  }
  const numer = BigInt(gain) * BigInt(d) * BigInt(overTotal);
  const denom = BigInt(k) * BigInt(underTotal);
  const q = numer / denom;
  return Number((numer - q * denom) * 2n >= denom ? q + 1n : q);
}

export function calcMergerMatrix(input: MergerInput): DeemedGiftResult {
  const sh = input.shareholders!;
  const { mergedSharePrice: merged, computedSimpleAvg } = resolveMergedPrice(input);

  const overTotal = sh.overvalued.reduce((s, x) => s + x.shares, 0); // = preMergerShares
  const underTotal = sh.undervalued.reduce((s, x) => s + x.shares, 0);
  // 교부총수 = 과대평가법인 합병전 주식수 × 환산비
  const exchangedTotal = safeMultiplyThenDivide(overTotal, sh.exchangeRatio.numer, sh.exchangeRatio.denom);
  // ㉯ = 과대평가법인 1주평가 × (합병전 주식수 ÷ 교부총수)
  const adjustedOvervalued =
    exchangedTotal > 0 ? safeMultiplyThenDivide(input.overvaluedSharePrice, overTotal, exchangedTotal) : 0;
  const perShareGain = Math.max(0, merged - adjustedOvervalued);

  const allocation: Record<string, Record<string, number>> = {};
  const recipients: MergerMatrix["recipients"] = [];
  let totalDeemedGift = 0;

  for (const k of sh.overvalued) {
    const grantedShares = safeMultiplyThenDivide(k.shares, sh.exchangeRatio.numer, sh.exchangeRatio.denom);
    const grossGain = safeMultiply(perShareGain, grantedShares);

    // 자기증여 차감: 동일인이 과소평가(증여자측)법인 주주이기도 하면
    //   self = grossGain × (동일인 과소평가지분 ÷ 과대평가지분)
    //        = grossGain × (donor.shares/underTotal) ÷ (k.shares/overTotal)
    const donorSelf = sh.undervalued.find((u) => isSameMergerShareholder(k.id, u.id));
    const selfGift =
      donorSelf && k.shares > 0 && underTotal > 0
        ? selfGiftRoundHalfUp(grossGain, donorSelf.shares, overTotal, k.shares, underTotal)
        : 0;
    const afterSelf = Math.max(0, grossGain - selfGift);

    // §28④1 기준금액 = Min(합병후평가 × 교부주식수 × 30%, 3억) — 수증자별 개별 판정.
    //   3억 leg에만 이 수증자의 §43² 1년 이내 선행 합병 이익을 더한다(`same-clause-43-2.ts` 정책).
    const ratioThreshold = applyRate(safeMultiply(merged, grantedShares), 0.3);
    const threshold = Math.min(ratioThreshold, ABSOLUTE_THRESHOLD);
    const meetsThreshold =
      afterSelf > 0 && (afterSelf >= ratioThreshold || afterSelf + (k.priorSameClauseGain ?? 0) >= ABSOLUTE_THRESHOLD);
    // 「상증법」§38① · 「상증령」§28② — 과세 대상은 대주주등뿐이다. 대주주등 아님이 확정된 행만 빠진다
    //   (판정 불가 undefined는 빼지 않는다 — ⑧·Zod가 액면가 입력을 요구한다). 이익·안분은 보존.
    const notMajorOut = afterSelf > 0 && judgeMergerRecipientMajor(sh, k, input.postMergerTotalShares) === false;
    // 「상증법」§2 9호·§4의2①·③ — 영리법인은 수증자가 아니다. 이 행만 빠지고, 같은 사람이
    // 증여자(undervalued)로서 갖는 몫과 아래 증여자별 안분은 그대로다.
    const forProfitOut = !notMajorOut && meetsThreshold && k.isForProfitCorp === true;
    // §4의2③ 의제배당 차감 — 과세되는 행에서만 뺀다(다른 사유로 빠진 행은 산출 이익을 남긴다)
    const eligible = meetsThreshold && !notMajorOut && !forProfitOut;
    const deemedDividend = eligible ? mergerDividendDeduction(afterSelf, k.deemedDividendAmount) : 0;
    const netGain = afterSelf - deemedDividend;
    const applied = eligible && netGain > 0;
    const dividendAllOut = eligible && !applied;
    if (applied) totalDeemedGift += netGain;

    recipients.push({
      id: k.id, name: k.name, grossGain, selfGift, netGain, applied, threshold,
      ...(deemedDividend > 0 && { deemedDividend }),
      ...(dividendAllOut && { excludedReason: MERGER_DIVIDEND_ALL_TAXED_REASON }),
      ...(notMajorOut && { excludedReason: NOT_MAJOR_SHAREHOLDER_REASON }),
      ...(forProfitOut && { excludedReason: FOR_PROFIT_DONEE_REASON }),
    });

    // 증여자별 안분: 순이익을 (자기 제외) 증여자 지분으로 안분. 마지막 증여자 잔액 흡수(floor 정합).
    const donors = sh.undervalued.filter((j) => !isSameMergerShareholder(k.id, j.id));
    const donorTotal = donors.reduce((s, j) => s + j.shares, 0);
    allocation[k.id] = {};
    let allocated = 0;
    donors.forEach((j, idx) => {
      const amt =
        idx === donors.length - 1
          ? netGain - allocated // 잔액 흡수 (feedback_floor_residual_absorption)
          : donorTotal > 0
            ? safeMulDivRound(netGain, j.shares, donorTotal)
            : 0;
      allocation[k.id][j.id] = amt;
      allocated += amt;
    });
  }

  const mergerMatrix: MergerMatrix = { recipients, allocation, totalDeemedGift };

  const breakdown: CalculationStep[] = [
    { label: "합병 후 1주당 평가가액", amount: merged, lawRef: GIFT.MERGER_VALUATION },
    { label: "과대평가법인 1주당 평가가액 (합병전÷교부 비율 조정)", amount: adjustedOvervalued },
    { label: "1주당 이익", amount: perShareGain },
    ...recipients.map((r) => ({
      // 제외된 행은 정의어(§31① 「증여재산가액」)를 달지 않고 금액을 「제외 전」으로 남긴다(7-12와 같은 규칙)
      label:
        r.excludedReason === MERGER_DIVIDEND_ALL_TAXED_REASON
          ? `${r.name} 증여재산가액 (전액 의제배당 — 과세 제외)`
          : r.excludedReason
            ? `${r.name} 제외 전 산출 이익 (${r.excludedReason === NOT_MAJOR_SHAREHOLDER_REASON ? "대주주등 아님" : "영리법인 수증자"} — 과세 제외)`
            : `${r.name} 증여재산가액${r.applied ? "" : " (기준금액 미만 제외)"}`,
      amount: r.applied || r.excludedReason ? r.netGain : 0,
      note:
        r.selfGift > 0 || r.deemedDividend
          ? `차감전 ${r.grossGain.toLocaleString("ko-KR")}${r.selfGift > 0 ? ` − 자기증여 ${r.selfGift.toLocaleString("ko-KR")}` : ""}${r.deemedDividend ? ` − 의제배당 ${r.deemedDividend.toLocaleString("ko-KR")}` : ""}`
          : undefined,
    })),
    { label: "증여재산가액 합계", amount: totalDeemedGift, lawRef: GIFT.MERGER, note: "§38 주주 매트릭스" },
  ];

  return {
    type: "merger",
    applied: totalDeemedGift > 0,
    deemedGiftValue: totalDeemedGift,
    breakdown,
    exclusionReason:
      totalDeemedGift > 0
        ? undefined
        : (recipients.find((r) => r.excludedReason)?.excludedReason ?? "전 수증자 이익이 기준금액(합병후평가 30%·3억 중 적은 금액) 미만"),
    legalBasis: GIFT.MERGER,
    mergerMatrix,
    thresholdEcho: computedSimpleAvg !== undefined ? { computedMergedPrice: computedSimpleAvg } : undefined,
  };
}
