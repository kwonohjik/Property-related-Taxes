/**
 * 진정 이동평균법 lot 매칭
 *
 * `lot-allocation.ts`에서 옮겼다(800줄 정책 — 순수 이동).
 */

import { differenceInDays } from "../utc-date";
import type { AcquisitionLot, TransferLot, MatchedSubLot } from "./types/stock-transfer.types";
import { createSaleLedger } from "./lot-sale-amount";
import { scaleLotUnitCosts, type LotCapitalCursor } from "./lot-capital-adjustments";
import { isHeldUnderOneYear } from "./stock-transfer-helpers";
import {
  addClause1Pooled,
  resolveSubLotBuyPrice,
  type Clause1Acc,
  type PreDeemedLotClause1Ctx,
} from "./stock-pre-deemed-lot-clause1";
import { FRAC_ZERO, fracAdd, fracMul, frac, type Frac } from "./exact-fraction";
import {
  addFb,
  assertFbEraForSale,
  fbLotUnitPrice,
  fbSubLotCost,
  isActiveFbLot,
  type FbAcc,
} from "./stock-family-business-lot";
import {
  accrue,
  applySubLotRate,
  carryoverLotEcho,
  futureLotWarning,
  resolveLotStartDate,
  shortfallWarning,
  type CarryoverExpenseAcc,
  type RemainingAcqLot,
} from "./lot-allocation-common";

// ============================================================
// [B-3] 진정 이동평균법 매칭 — 단가 트랙(이동평균) + 보유기간 트랙(FIFO)
// ============================================================

/**
 * 진정 이동평균법 (법인세령 §74①1마 표준 정의 참조 — 양도세 명문 부재).
 *
 * - 단가: 각 매도 시점까지 취득된(취득일 <= 매도일) lot의 잔고 가중평균(이동평균).
 *   매수 발생마다 갱신, 매도 시 그 시점 평균단가로 원가 차감(평균 보존).
 * - 보유기간(§104②): 단가와 독립 — FIFO lot 기산일로 단기/장기 판정(하이브리드).
 *   매도분이 여러 lot에 걸치면 sub-lot 분할(단가는 공통 이동평균, 기산일은 lot별).
 * - 자본조정: 매도 직전에 커서를 전진시키고, 잔고에 이미 들어간 매수 건의 **단가**도 같은 발생으로 환산한다.
 *
 * @returns matched + finalMovingAvgPrice (echo용 — 최종 잔고 평균, 전량 매도 시 마지막 매도 단가)
 */
export function matchMovingAvg(
  acqLots: RemainingAcqLot[],
  trnLots: TransferLot[],
  isMajorAndNonSME: boolean,
  isSME: boolean,
  warnings: string[],
  carryover: CarryoverExpenseAcc,
  ctx: PreDeemedLotClause1Ctx | undefined,
  clause1Acc: Clause1Acc | undefined,
  fbAcc: FbAcc,
  capital: LotCapitalCursor | undefined,
): { matched: MatchedSubLot[]; finalMovingAvgPrice: number | undefined } {
  const sortedAcq = [...acqLots].sort(
    (a, b) => a.acquisitionDate.getTime() - b.acquisitionDate.getTime(),
  );
  const sortedTrn = [...trnLots].sort((a, b) => a.transferDate.getTime() - b.transferDate.getTime());

  const matched: MatchedSubLot[] = [];
  const takeSale = createSaleLedger();
  /**
   * 이동평균 단가 트랙 — 잔고를 **lot별 잔여 지분**으로 들고 간다.
   *
   * 단순 누적(`balanceCost += …`)으로는 lot을 잔고에 넣는 **그 한 번**의 단가가 확정돼
   * 이후 모든 매도에 끌려간다. `resolveLotAcquisitionPrice`는 §97의2①의 **1년 요건을
   * 매도 시점으로 판정**하므로(같은 함수의 `accrue`도 그렇다), 1년 경계를 사이에 둔 두
   * 매도에서 승계 여부가 갈려야 하는데 첫 매도의 답이 굳어버린다.
   *
   * 그래서 lot을 지우지 않고 잔여 지분(`qty`)만 들고, 매도마다 그 시점 단가로 재도출한다.
   * 매도 후 잔여는 **모든 lot을 같은 비율로** 줄인다 — 평균 보존(이동평균의 정의)이며,
   * FIFO로 지우면 오래된 lot부터 사라져 잔고 평균이 튄다.
   * 단가가 상수인 일반 lot에서는 종전 누적과 같은 값이 나온다.
   *
   * 잔여 지분은 **정수 가중치**(`w`, BigInt)로 든다 — 부동소수로 줄이면 425가 424.99999…가 되어
   * 나누어떨어지는 평균이 1원 내려가고 그 1원이 매도 주식수만큼 곱해진다(`moving-avg-exact-rational.anchor.test.ts`).
   *   lot 잔여 = w × (balanceQty ÷ Σw). 매도는 모든 lot을 같은 비율로 줄이므로 **w를 건드리지 않고**
   *   balanceQty만 줄인다. 평균 = Σ w·단가 ÷ Σw, ① 지분 = Σ_{①} w ÷ Σw — 공통 배율이 약분된다.
   *   매수 흡수 때만 기존 w에 balanceQty를 곱하고 새 lot은 주식수 × Σw로 넣는다(같은 배율로 맞춤).
   *   lot별 분수로 매번 약분하면 매수·매도 100건씩에 3초가 걸렸다(계획서 §9).
   */
  /**
   * `priceLot`은 단가 트랙 전용 사본이다 — 커서는 선입선출 물량 트랙(`lot`)을 남은 주식 기준으로 고치는데,
   * 물량 트랙에서 다 소진한 매수 건도 단가 풀에는 비례 지분으로 남아 있어 따로 환산해야 한다.
   * 환산은 `base`(직전 매도 뒤의 단가)에 **잔고의 실제 전후 수량 비율**을 한 번에 곱한다 — 매수 건 원래 주식수로 환산하면
   * 1주 미만 절사가 잔고 쪽 절사와 어긋나 총원가가 달라진다. 매도 없이 이어진 발생은 한 번만 절사한다(선입선출과 같다).
   */
  const priceTrack: { lot: RemainingAcqLot; priceLot: AcquisitionLot; base: AcquisitionLot; from: bigint; to: bigint; w: bigint }[] = [];
  let soldSinceScale = false;
  let balanceQty = 0;
  let nextAcqToAbsorb = 0; // 잔고에 아직 반영 안 된 매수 lot 포인터
  // 보유기간 FIFO 트랙 (lot 잔여 차감)
  let fifoIdx = 0;
  let lastMovingAvgPrice: number | undefined;

  for (const trn of sortedTrn) {
    // 자본조정 — 새 매수 건을 흡수하기 «전»에 잔고를 환산한다. 잔고에 든 건은 모두 같은 발생을 받으므로
    // 지분 가중치(w)는 그대로이고, 단가와 잔고 수량만 바뀐다(총원가 보존).
    const passed = capital?.advance(acqLots, trn.transferDate) ?? [];
    if (passed.length > 0 && priceTrack.length > 0) {
      const before = balanceQty;
      balanceQty = priceTrack.reduce((s, e) => s + e.lot.remaining, 0);
      if (balanceQty === 0) for (const e of priceTrack) e.w = 0n;
      else if (balanceQty !== before) {
        for (const e of priceTrack) {
          if (soldSinceScale) Object.assign(e, { base: e.priceLot, from: 1n, to: 1n });
          e.from *= BigInt(before);
          e.to *= BigInt(balanceQty);
          e.priceLot = scaleLotUnitCosts(e.base, e.from, e.to);
        }
        soldSinceScale = false;
      }
    }
    // 그 매도일 이전(<=)에 취득된 lot을 잔고에 누적 반영 (법인세령 "취득할 때마다")
    while (
      nextAcqToAbsorb < sortedAcq.length &&
      sortedAcq[nextAcqToAbsorb].acquisitionDate.getTime() <= trn.transferDate.getTime()
    ) {
      const lot = sortedAcq[nextAcqToAbsorb];
      // 기존 lot 배율에 맞춘다 — 잔고가 비어 있으면(전량 매도 뒤) 기존 w는 이미 0이다
      const sumW = priceTrack.reduce((s, e) => s + e.w, 0n);
      if (balanceQty > 0) for (const e of priceTrack) e.w *= BigInt(balanceQty);
      priceTrack.push({ lot, priceLot: { ...lot }, base: { ...lot }, from: 1n, to: 1n, w: BigInt(lot.shareCount) * (balanceQty > 0 ? sumW : 1n) });
      balanceQty += lot.shareCount;
      nextAcqToAbsorb += 1;
    }
    // 이 매도 시점 기준으로 잔고 원가를 재도출 (①1호 승계 판정이 매도일에 달려 있다)
    // 의제 lot 은 매도 lot 별 max(①, ②) — ① 환산이 매도마다 달라 풀 평균도 매도마다 달라질 수 있다(고지는 엔진 경고)
    const subPrices = priceTrack.map((e) => ({ e, sp: resolveSubLotBuyPrice(e.priceLot, trn, ctx) }));
    const sumW = subPrices.reduce((s, x) => s + x.e.w, 0n);
    // §97의2④ 가업 lot은 정확 유리수 단가를 넣는다(Q-12) — 정수로 먼저 절사하면 평균이 1원 낮아진다.
    // 가업 lot이 풀에 없으면(w = 0 포함) 종전 정수 합 그대로라 비트 동일하다.
    const fbEntries = subPrices.filter((x) => x.e.w > 0n && isActiveFbLot(x.e.priceLot));
    const fbPool = new Set(fbEntries.map((f) => f.e));
    for (const x of fbEntries) assertFbEraForSale(x.e.priceLot, trn.transferDate); // 그 매도의 양도일로 법정량 시대 확인(L-b)
    const balanceCostW = subPrices.reduce((s, x) => (fbPool.has(x.e) ? s : s + x.e.w * BigInt(x.sp.perShare)), 0n);
    const fbCostFrac = fbEntries.reduce((s, x) => fracAdd(s, fracMul(frac(x.e.w), fbLotUnitPrice(x.e.priceLot))), FRAC_ZERO);
    const clause1W = subPrices.reduce((s, x) => (x.sp.selected === "clause1" ? s + x.e.w : s), 0n);
    // 약분하지 않는다 — Σw 는 매수 때만 정수배로 커져 누적 쪽이 곱셈만으로 통분한다(`fracAddLazy`)
    const clause1Fraction: Frac = balanceQty > 0 && sumW > 0n ? { n: clause1W, d: sumW } : FRAC_ZERO;
    const clause1Missing = ctx !== undefined && subPrices.some((x) => x.sp.selected === "clause2" && x.sp.clause1PerShare === undefined);
    const poolCost = fracAdd(frac(balanceCostW), fbCostFrac); // Σ w·단가 — 가업 lot이 없으면 정수
    const movingAvgPrice = balanceQty > 0 && sumW > 0n ? Number(poolCost.n / (poolCost.d * sumW)) : 0;
    lastMovingAvgPrice = movingAvgPrice;

    let remainingSaleShares = trn.shareCount;
    // 보유기간: FIFO lot에서 차감하며 sub-lot 분할. 단가는 movingAvgPrice 공통.
    while (remainingSaleShares > 0 && fifoIdx < sortedAcq.length) {
      const acq = sortedAcq[fifoIdx];
      if (acq.remaining <= 0) {
        fifoIdx += 1;
        continue;
      }
      // 단가 트랙(`<= trn.transferDate`)과 같은 기준을 물량 트랙에도 건다.
      if (acq.acquisitionDate.getTime() > trn.transferDate.getTime()) {
        warnings.push(futureLotWarning(acq.id, trn.transferDate));
        break;
      }
      const matchedShares = Math.min(remainingSaleShares, acq.remaining);
      acq.remaining -= matchedShares;
      remainingSaleShares -= matchedShares;

      const startDate = resolveLotStartDate(acq, trn.transferDate);
      const holdingDays = differenceInDays(trn.transferDate, startDate);
      const isShortTerm = isHeldUnderOneYear(startDate, trn.transferDate);
      /**
       * ①2호·①3호는 **FIFO 물량 트랙**을 따른다 — 「어느 증여분 주식을 팔았나」의 문제이지
       * 단가 평균과는 무관하다. 보유기간(§104②)을 FIFO lot으로 잡는 것과 같은 기준이다.
       */
      const carryoverExpense = accrue(carryover, acq, matchedShares, trn.transferDate);
      // 가업 lot 배정 요약은 FIFO 물량 트랙 기준이다 — 「어느 lot 주식을 팔았나」의 문제(위 accrue와 같은 기준)
      const fbc = fbSubLotCost(acq, matchedShares, trn.transferDate);
      if (fbc) addFb(fbAcc, acq, matchedShares, fbc);
      const sale = takeSale(trn, matchedShares);
      const perLotGain = sale.amount - movingAvgPrice * matchedShares;
      const { appliedRate, subLotTax } = applySubLotRate(perLotGain, isShortTerm, isMajorAndNonSME, isSME, trn.transferDate);
      matched.push({
        saleDate: trn.transferDate,
        saleShares: matchedShares,
        ...sale.echo,
        acquisitionDate: startDate,
        buyShares: matchedShares,
        perShareBuyPrice: movingAvgPrice, // 이동평균 공통
        holdingDays,
        isShortTerm,
        perLotGain,
        appliedRate,
        subLotTax,
        ...carryoverLotEcho(acq),
        ...carryoverExpense,
      });
      if (acq.remaining === 0) fifoIdx += 1;
    }
    if (remainingSaleShares > 0) {
      warnings.push(shortfallWarning(remainingSaleShares));
    }
    // 잔고 차감 — 모든 lot의 잔여 지분을 같은 비율로 줄인다(평균 보존)
    const soldQty = trn.shareCount - remainingSaleShares;
    // ① 채택 지분 — 매도분이 풀을 같은 비율로 소진하므로 ① 몫도 그 비율이다(필요경비 정산 입력)
    addClause1Pooled(clause1Acc, soldQty, clause1Fraction, ctx?.clause1PerShare(trn));
    if (clause1Acc && clause1Missing) clause1Acc.unresolvedShares += soldQty;
    // 같은 비율 축소는 w 를 그대로 두고 balanceQty 만 줄이는 것과 같다. 전량 매도면 잔여가 0 이다
    balanceQty = Math.max(0, balanceQty - soldQty);
    if (soldQty > 0) soldSinceScale = true;
    if (balanceQty === 0) for (const e of priceTrack) e.w = 0n;
  }

  // echo: 마지막 매도에 적용된 이동평균단가 (매도에 실제 적용된 단가 대표 —
  //   단일/일괄 매도면 그 시점 잔고평균 = 총평균. 잔고 평균이 아니라 매도 적용 단가라 floor 잔차 무관)
  return { matched, finalMovingAvgPrice: lastMovingAvgPrice };
}
