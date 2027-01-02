/**
 * 분할·다건 lot — 의제취득일 전 «매수» lot 의 ① 비교 (영 §176의2④1호) — sub-lot 단위 `max(①, ②)` + 필요경비 정산
 *
 * 계획서: docs/00-pm/stock-lot-pre-deemed-clause1.plan.md
 *
 * ## 왜 sub-lot 단계인가
 * ② 「취득 당시 실가 + 생산자물가상승분」은 **취득 lot 하나**로 정해져 `applyPreDeemedToLots` 가 단가를 미리 바꾼다.
 * ① 「의제취득일 현재 ③1~3호 가액」은 환산이면 `매도 lot 의 양도가 × 의제취득일 기준시가 ÷ 매도 lot 양도 당시 기준시가`라
 * **매도 lot 에 의존**한다 → 매칭(취득 lot × 매도 lot)이 끝나는 sub-lot 에서야 정해진다.
 * 의제취득일은 모든 의제 lot 에 같아(주식 1986.1.1. · 기타자산 1985.1.1.) ①의 분자·매매사례가는 종목 단위 값 하나다.
 *
 *   sub-lot 1주당 취득가액 = max(① 1주당, ② 1주당) — 동액이면 ② (단건 Z1-7 동일)
 *
 * ## 필요경비 (법 §97②)
 * · ② 채택(또는 의제 대상 아님) → **실비**(§97②1호 · 자본적지출 + 양도비)
 * · ① 채택 → **개산공제** = 의제취득일 현재 기준시가 × 1%(영 §163⑥4 — §97②2호 본문, 실비 불산입)
 *   환산 ①이면 **단서** — (환산취득가액 + 개산공제) < 실비이면 실비를 필요경비로 한다(임의 규정을 단건 엔진과 같이 비교·채택).
 * · 한 종목에 두 방식이 섞이면 실비를 **양도 주식수 비례**로 ① 채택분 몫과 그 외 몫에 귀속한다(잔액은 그 외 몫이 흡수).
 *   ⚠️ 이 귀속 규칙은 법령 명문·해석례를 확보하지 못했다(확인 필요 — 사용자 결정 Q-4 A안 2026-10-06).
 *   ① 채택분 몫 실비는 단서 비교에만 쓰인다(본문이면 개산공제가 갈음).
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음.
 */

import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { calcAcquisitionStdPerShareSupplementary } from "./stock-valuation-unlisted-single-side";
import { evaluateMarketSample, isMarketSampleAllowedMarket } from "./stock-valuation-market-sample";
import { scaledSalePerShare } from "./lot-sale-amount";
import { resolveLotAcquisitionPrice } from "./stock-carryover";
import { netLotGain } from "./lot-deduction-units";
import { stockDeemedAcquisitionDate } from "./stock-deemed-acquisition-date";
import { isSection165_4_1ReversalCorp } from "./section165-4-reversal-corp";
import { getValuationWeights } from "./valuation-165-4-basis";
import { resolveNetAssetOnlyBasis } from "./net-asset-only-basis";
import {
  FRAC_ZERO,
  frac,
  fracAdd,
  fracAddLazy,
  fracDiv,
  fracFloor,
  fracIsZero,
  fracMul,
  fracReduce,
  fracToNumber,
  type Frac,
} from "./exact-fraction";
import type {
  AcquisitionLot,
  LotMatchingDetail,
  MatchedSubLot,
  SupplementaryStdBasis,
  StockTransferInput,
  TransferLot,
} from "./types/stock-transfer.types";

type Method = NonNullable<StockTransferInput["preDeemedLotClause1"]>;

/** ⑧·⑫ 공용 — 비상장·기타자산 ① 환산은 Phase 2 (양도 당시 보충평가가 매도 lot마다 달라 입력 단위가 별개) */
export const PRE_DEEMED_LOT_UNLISTED_ESTIMATED_MESSAGE =
  "비상장·기타자산의 ① 환산취득가액 비교는 아직 지원하지 않습니다 — 양도 당시 기준시가(§165④ 보충평가)가 매도 건마다 달라서입니다. " +
  `① 의제취득일 현재 매매사례가액을 고르거나 ② 취득 당시 실가 + 생산자물가상승분만 적용하세요 (${STOCK.ENFORCEMENT_DECREE_176_2_4_PRE_DEEMED}1호)`;

/** ⑧·⑫ 공용 — 상장주식은 매매사례가액을 쓸 수 없다 */
export const PRE_DEEMED_LOT_LISTED_SALE_CASE_MESSAGE =
  "상장주식은 ① 매매사례가액을 쓸 수 없습니다 — 주권상장법인의 주식등은 제외됩니다(소득세법 시행령 §176의2③1호). " +
  "① 환산취득가액을 고르거나 ②만 적용하세요";

/** ⑧·⑫ 공용 — 자본조정과 ① 환산 동반 차단 (사용자 결정 Q-6) */
export const PRE_DEEMED_LOT_CAPITAL_ADJUSTMENT_MESSAGE =
  "무상증자·감자(자본조정)와 함께 ① 환산취득가액을 견줄 수 없습니다 — 의제취득일 시점 1주당 기준시가와 양도 시점 1주당 값의 " +
  "주식수 단위가 달라집니다. ① 비교를 끄면 ② 취득 당시 실가 + 생산자물가상승분만 적용합니다";

export interface PreDeemedLotClause1Ctx {
  method: Method;
  /** 의제취득일 현재 1주당 기준시가 — 환산 분자 · 개산공제 base. sale_case 는 0 일 수 있다(개산공제 미적용 경고) */
  deemedStdPerShare: number;
  /** sale_case — 위 기준시가(§165④ 보충평가)의 평가 방법 echo. 결과 카드 표시용 */
  stdBasis?: SupplementaryStdBasis;
  /** 이 매도 lot 기준 ① 1주당 — 산정 불가면 undefined */
  clause1PerShare: (trn: TransferLot) => number | undefined;
}

export interface SubLotPrice {
  perShare: number;
  selected?: "clause1" | "clause2";
  clause1PerShare?: number;
  clause2PerShare?: number;
}

/** ⑧⑫와 공유하는 술어 — 이 입력에서 ① 비교가 «켜질 수 있는» 시장·방식 조합인가 (자본조정 제외) */
export function isLotClause1MethodAllowed(
  marketType: string | undefined,
  method: Method | undefined,
): "ok" | "unlisted_estimated" | "listed_sale_case" | "off" {
  if (!method) return "off";
  const listed = marketType === "kospi" || marketType === "kosdaq" || marketType === "konex";
  if (method === "estimated") return listed ? "ok" : "unlisted_estimated";
  return isMarketSampleAllowedMarket(marketType as StockTransferInput["marketType"]) ? "ok" : "listed_sale_case";
}

/**
 * ① ctx 빌더 — 엔진·⑤⑥ 미리보기·비과세 echo 가 같은 함수를 부른다(single-source).
 * ctx 가 없으면 ② 만 적용된다(PR #2006 동작). 사유가 있으면 경고로 남긴다 — 침묵 무시 금지.
 */
export function buildPreDeemedLotClause1Context(
  input: StockTransferInput,
  is94_4: boolean,
): { ctx?: PreDeemedLotClause1Ctx; warnings: string[] } {
  const method = input.preDeemedLotClause1;
  if (!method) return { warnings: [] };
  const tag = `${STOCK.ENFORCEMENT_DECREE_176_2_4_PRE_DEEMED}1호`;
  const skip = (reason: string) => ({ warnings: [`${tag} ① 비교를 하지 않았습니다 — ${reason}. ②만 적용합니다.`] });

  if (input.capitalAdjustments && input.capitalAdjustments.length > 0) {
    return skip("무상증자·감자(자본조정)가 있어 의제취득일 시점과 양도 시점의 주식수 단위가 다릅니다");
  }
  const allowed = isLotClause1MethodAllowed(input.marketType, method);
  if (allowed === "unlisted_estimated") return skip("비상장·기타자산의 환산취득가액은 아직 지원하지 않습니다");
  if (allowed === "listed_sale_case") return skip("상장주식은 매매사례가액을 쓸 수 없습니다(영 §176의2③1호 괄호)");

  const warnings: string[] = [];

  if (method === "estimated") {
    const deemedStd = Math.floor(input.acquisitionDatePriceAvg1Month ?? 0);
    if (!(deemedStd > 0)) return skip("의제취득일 이전 1개월 종가평균(1주당)이 없습니다");
    return {
      ctx: {
        method,
        deemedStdPerShare: deemedStd,
        clause1PerShare: (trn) => {
          const std = Math.floor(trn.transferStdPricePerShare ?? 0);
          if (!(std > 0)) return undefined;
          // 환산 = 양도가 × (의제취득일 기준시가 ÷ 양도 당시 기준시가) — 1주당 floor (②와 같은 한계, 계획서 Q-3)
          return scaledSalePerShare(trn, deemedStd, std);
        },
      },
      warnings,
    };
  }

  // sale_case — 영 §176의2③1호 (상장 제외는 위에서 걸렀다)
  const sample = Math.floor(input.acquisitionMarketSamplePrice ?? 0);
  if (!(sample > 0)) return skip("의제취득일 현재 매매사례 1주당 가액이 없습니다");
  const sampleEval = evaluateMarketSample({
    shareCount: 1,
    acquisitionDate: new Date(stockDeemedAcquisitionDate(is94_4)),
    acquisitionDateLabel: "의제취득일",
    acquisitionMarketSamplePrice: sample,
    acquisitionMarketSampleDate: input.acquisitionMarketSampleDate,
  });
  warnings.push(...sampleEval.warnings);
  // 개산공제 base = 의제취득일 현재 §165④ 보충평가(취득측) — 단건 sale_case 경로와 같은 leaf
  const std = calcAcquisitionStdPerShareSupplementary(input);
  warnings.push(...std.warnings);
  if (!(std.perShare > 0)) {
    warnings.push(
      `${tag} 매매사례 ① — 의제취득일 현재 기준시가가 0 이하라 개산공제(${STOCK.ENFORCEMENT_DECREE_163_6_4_ESTIMATED_EXPENSE})를 적용하지 않았습니다.`,
    );
  }
  return {
    ctx: {
      method,
      deemedStdPerShare: Math.max(0, std.perShare),
      ...(std.perShare > 0
        ? {
            stdBasis: {
              isHeavyRE: isSection165_4_1ReversalCorp(input),
              section165_4Model: getValuationWeights(input.transferDate).model,
              netAssetOnlyReason: resolveNetAssetOnlyBasis(input, "acquisition"),
              floorApplied: std.floorApplied,
            },
          }
        : {}),
      clause1PerShare: () => sample,
    },
    warnings,
  };
}

/**
 * sub-lot(취득 lot × 매도 lot) 1주당 취득가액 — 이월과세 seam(`resolveLotAcquisitionPrice`) 위에 얹는다.
 * ② 표지가 없는 lot(의제 대상 아님·이월과세·상속·증여·1965 이전 미적용)은 종전 그대로다.
 */
export function resolveSubLotBuyPrice(acq: AcquisitionLot, trn: TransferLot, ctx: PreDeemedLotClause1Ctx | undefined): SubLotPrice {
  const base = resolveLotAcquisitionPrice(acq, trn.transferDate);
  if (!ctx || acq.preDeemedClause2PerShare === undefined) return { perShare: base };
  const p2 = base;
  const p1 = ctx.clause1PerShare(trn);
  if (p1 === undefined) return { perShare: p2, selected: "clause2", clause2PerShare: p2 };
  // 동액이면 ② — 실가 방식 필요경비
  return p1 > p2
    ? { perShare: p1, selected: "clause1", clause1PerShare: p1, clause2PerShare: p2 }
    : { perShare: p2, selected: "clause2", clause1PerShare: p1, clause2PerShare: p2 };
}

/** 의제 lot sub-lot 일 때만 싣는 echo — 기존 anchor 의 matched 객체 동등 비교를 깨지 않는다 */
export function subLotEcho(acq: AcquisitionLot, trn: TransferLot, sp: SubLotPrice): Partial<MatchedSubLot> {
  if (!sp.selected) return {};
  return {
    ...(acq.id !== undefined ? { acquisitionLotId: acq.id } : {}),
    ...(trn.id !== undefined ? { transferLotId: trn.id } : {}),
    preDeemedSelected: sp.selected,
    ...(sp.clause1PerShare !== undefined ? { preDeemedClause1PerShare: sp.clause1PerShare } : {}),
    ...(sp.clause2PerShare !== undefined ? { preDeemedClause2PerShare: sp.clause2PerShare } : {}),
  };
}

/**
 * ① 채택 누적기 — fifo·specific 은 정수, moving_avg 는 풀 비율 안분이라 분수가 될 수 있다.
 * 정확 유리수로 든다 — 부동소수로 더하면 정확히 593주가 592.9999…가 되어 개산공제 기준액이 1원 내려간다.
 */
export interface Clause1Acc {
  clause1Shares: Frac;
  clause1Amount: Frac;
  /** ① 을 산정하지 못해 ②만 쓴 의제 lot 매도 주식수 — 엔진 직접 호출 방어 경고용(⑧·⑫가 막는 입력) */
  unresolvedShares: number;
  pooled: boolean;
}

export const newClause1Acc = (pooled: boolean): Clause1Acc => ({ clause1Shares: FRAC_ZERO, clause1Amount: FRAC_ZERO, unresolvedShares: 0, pooled });

/** fifo·specific — sub-lot 하나가 ① 채택이면 주식수·취득가액을 더한다 */
export function addClause1(acc: Clause1Acc | undefined, sp: SubLotPrice, shares: number): void {
  if (!acc) return;
  if (sp.selected === "clause2" && sp.clause1PerShare === undefined) acc.unresolvedShares += shares;
  if (sp.selected !== "clause1") return;
  acc.clause1Shares = fracAdd(acc.clause1Shares, frac(shares));
  acc.clause1Amount = fracAdd(acc.clause1Amount, frac(shares * sp.perShare));
}

/**
 * moving_avg — 풀의 ① 채택 지분(f)만큼의 매도분이 ① 몫이다(평균 보존과 같은 비례).
 * f 는 약분하지 않은 Σ_{①}w ÷ Σw 로 받아 약분 없이 누적한다(`fracAddLazy`) — 정리는 `buildClause1Summary`가 한 번.
 */
export function addClause1Pooled(acc: Clause1Acc | undefined, soldShares: number, clause1Fraction: Frac, clause1PerShare: number | undefined): void {
  if (!acc || fracIsZero(clause1Fraction) || clause1PerShare === undefined) return;
  const shares: Frac = { n: BigInt(soldShares) * clause1Fraction.n, d: clause1Fraction.d };
  acc.clause1Shares = fracAddLazy(acc.clause1Shares, shares);
  acc.clause1Amount = fracAddLazy(acc.clause1Amount, { n: shares.n * BigInt(clause1PerShare), d: shares.d });
}

export function buildClause1Summary(
  ctx: PreDeemedLotClause1Ctx,
  acc: Clause1Acc,
  matched: MatchedSubLot[],
): NonNullable<LotMatchingDetail["preDeemedClause1Summary"]> {
  const soldShares = matched.reduce((s, m) => s + m.saleShares, 0);
  const c = fracReduce(acc.clause1Shares);
  return {
    method: ctx.method,
    deemedStdPerShare: ctx.deemedStdPerShare,
    ...(ctx.stdBasis ? { stdBasis: ctx.stdBasis } : {}),
    soldShares,
    clause1Shares: fracToNumber(c),
    ...(c.d !== 1n ? { clause1SharesExact: { numerator: c.n.toString(), denominator: c.d.toString() } } : {}),
    otherShares: fracToNumber(frac(BigInt(soldShares) * c.d - c.n, c.d)),
    clause1Amount: fracFloor(acc.clause1Amount),
    ...(acc.unresolvedShares > 0 ? { unresolvedShares: acc.unresolvedShares } : {}),
    pooled: acc.pooled,
  };
}

/** 요약의 ① 채택 주식수 — 분수면 정확값, 아니면 정수 */
const clause1SharesOf = (s: NonNullable<LotMatchingDetail["preDeemedClause1Summary"]>): Frac =>
  s.clause1SharesExact ? frac(BigInt(s.clause1SharesExact.numerator), BigInt(s.clause1SharesExact.denominator)) : frac(s.clause1Shares);

export interface PreDeemedLotSettlement {
  totalActualExpenses: number;
  clause1SideActual: number;
  otherSideActual: number;
  estimatedBase: number;
  estimatedDeduction: number;
  swapApplied: boolean;
  swapComparison?: { estimatedSide: number; directSide: number; chosen: "direct" | "estimated" };
  swapRemovedAcquisition: number;
  expenses: number;
}

/**
 * ① 채택 sub-lot 이 있을 때의 필요경비 정산. 없으면 undefined — 호출부는 종전 경로(실비 단일 합계) 그대로다.
 *
 * @param actualExpenses 입력 실비(자본적지출 + 양도비) — 종목 단위 합계
 * @param lotDonorCapex  증여자 자본적지출(이월과세 lot — 매도 몫 안분 완료분). 이월과세 lot 은 ① 대상이 아니라 그 외 몫에 전액 귀속
 */
export function settlePreDeemedLotExpenses(args: {
  summary: NonNullable<LotMatchingDetail["preDeemedClause1Summary"]>;
  actualExpenses: number;
  lotDonorCapex: number;
}): PreDeemedLotSettlement | undefined {
  const { summary, actualExpenses, lotDonorCapex } = args;
  if (!(summary.clause1Shares > 0)) return undefined;

  const c = clause1SharesOf(summary);
  const clause1SideActual = fracFloor(fracDiv(fracMul(frac(actualExpenses), c), frac(summary.soldShares)));
  const otherSideActual = actualExpenses - clause1SideActual; // 잔액 흡수 — Σ = 입력 실비
  const estimatedBase = fracFloor(fracMul(frac(summary.deemedStdPerShare), c));
  // 영 §163⑥4 — 취득당시 기준시가 × 1/100 (정수 나눗셈 — 부동소수 0.01 곱셈 오차 배제)
  const estimatedDeduction = Math.floor(estimatedBase / 100);

  let swapApplied = false;
  let swapComparison: PreDeemedLotSettlement["swapComparison"];
  // 법 §97②2호 단서 — 「환산취득가액으로 하는 경우」 한정(매매사례는 비대상)
  if (summary.method === "estimated") {
    const estimatedSide = summary.clause1Amount + estimatedDeduction;
    swapApplied = clause1SideActual > estimatedSide; // 동률은 본문 (단건과 같다)
    swapComparison = { estimatedSide, directSide: clause1SideActual, chosen: swapApplied ? "direct" : "estimated" };
  }

  return {
    totalActualExpenses: actualExpenses,
    clause1SideActual,
    otherSideActual,
    estimatedBase,
    estimatedDeduction,
    swapApplied,
    ...(swapComparison ? { swapComparison } : {}),
    swapRemovedAcquisition: swapApplied ? summary.clause1Amount : 0,
    expenses: otherSideActual + lotDonorCapex + (swapApplied ? clause1SideActual : estimatedDeduction),
  };
}

/**
 * 단기(가목 1)·장기(가목 2) 세율 안분용 그룹 순이익 — ① 정산이 있을 때만(`calcSplitModeTax`가 읽는다).
 *
 * 종전 안분 비율은 sub-lot 총이익(양도가 − 취득가)이라 정산이 그룹마다 다르게 깎는 필요경비를 보지 않았다:
 *   · ① 채택 몫 = 개산공제(영 §163⑥4) — swap 이면 ① 몫 실비이고, 빠진 ① 환산 취득가액은 되더한다(법 §97②2호 단서)
 *   · 그 외 몫  = 양도 주식수 비례 실비(사용자 결정 A안)
 *   · 이월과세 증여자 자본적지출·증여세는 그 행의 순차익(`netLotGain`)에서 이미 뺐다(결정 Q-24).
 *     단기·장기 세율이 갈리는 혼합 종목은 그 외 몫 실비도 행에 양도가액 비율로 나눠 뺐다(`commonExpense` · 결정 Q-25)
 * 몫은 sub-lot 의 ① 채택 주식수(c)와 그 외 주식수(o)로 나눈다. moving_avg(풀)는 sub-lot 선택이 없어 매도 주식수 비례로 근사한다.
 *
 * 단기 그룹은 차손 sub-lot 까지 모은 순이익이다(음수 가능 — 영 §167의2① 통산은 `calcSplitModeTax`가 한다).
 * 분모는 전 sub-lot 순이익 합(= 양도소득금액).
 */
export function settledGroupGains(
  lotDetail: LotMatchingDetail,
  settlement: Pick<PreDeemedLotSettlement, "clause1SideActual" | "estimatedDeduction" | "swapApplied" | "swapRemovedAcquisition" | "expenses">,
): { shortGain: number; totalGain: number } | undefined {
  const summary = lotDetail.preDeemedClause1Summary;
  if (!summary || !(summary.clause1Shares > 0)) return undefined;
  const clause1Expense = settlement.swapApplied ? settlement.clause1SideActual : settlement.estimatedDeduction;
  const inRows = lotDetail.matched.reduce((s, m) => s + (m.commonExpense ?? 0), 0);
  const commonExpenses = settlement.expenses - (lotDetail.carryoverDonorCapex ?? 0) - inRows;
  const otherExpense = commonExpenses - clause1Expense;
  // ① 몫·그 외 몫 주식수는 정확 유리수 — moving_avg 풀 몫은 분수일 수 있다
  const clause1Shares = clause1SharesOf(summary);
  const otherShares = frac(BigInt(summary.soldShares) * clause1Shares.d - clause1Shares.n, clause1Shares.d);
  const clause1Ratio = summary.soldShares > 0 ? fracDiv(clause1Shares, frac(summary.soldShares)) : FRAC_ZERO;
  let shortGross = 0;
  let shortSale = 0;
  let shortC = FRAC_ZERO;
  for (const m of lotDetail.matched) {
    if (!m.isShortTerm) continue;
    const c = summary.pooled ? fracMul(frac(m.saleShares), clause1Ratio) : frac(m.preDeemedSelected === "clause1" ? m.saleShares : 0);
    shortGross += netLotGain(m);
    shortSale += m.saleShares;
    shortC = fracAdd(shortC, c);
  }
  const shortO = frac(BigInt(shortSale) * shortC.d - shortC.n, shortC.d);
  /** floor(금액 × 단기 몫 ÷ 그룹 주식수) */
  const part = (amount: number, short: Frac, group: Frac) => fracFloor(fracDiv(fracMul(frac(amount), short), group));
  const shortGain =
    shortGross -
    part(clause1Expense, shortC, clause1Shares) -
    (fracIsZero(otherShares) ? 0 : part(otherExpense, shortO, otherShares)) +
    part(settlement.swapRemovedAcquisition, shortC, clause1Shares);
  return {
    shortGain,
    totalGain: lotDetail.matched.reduce((s, m) => s + netLotGain(m), 0) - commonExpenses + settlement.swapRemovedAcquisition,
  };
}

/**
 * 행마다 ① 정산액 — 매도일별 기본공제 몫이 읽는다 (결정 Q-27). ① 몫이 없는 행은 0
 *
 *   정산액 = 개산공제 몫. 단서(법 §97②2호)면 ① 몫 실비의 몫 − 그 행이 뺀 환산취득가액
 *
 * 금액은 ① 행의 주식수 비율로 나눈다(사용자 결정 A안). 단기 행부터 누적 내림하므로 단기 행의 합이 `settledGroupGains`와 같다.
 * 환산취득가액은 매도일마다 1주당 금액이 달라 행이 실제로 뺀 금액을 쓴다. 이동평균은 행마다 ①을 고르지 않아 주식수 비율이다.
 */
export function clause1RowExpenses(
  matched: readonly MatchedSubLot[],
  summary: NonNullable<LotMatchingDetail["preDeemedClause1Summary"]>,
  settlement: Pick<PreDeemedLotSettlement, "clause1SideActual" | "estimatedDeduction" | "swapApplied" | "swapRemovedAcquisition">,
): number[] {
  const out = matched.map(() => 0);
  const targets = matched.flatMap((m, i) => (summary.pooled || m.preDeemedSelected === "clause1" ? [i] : []));
  const ordered = [...targets.filter((i) => matched[i].isShortTerm), ...targets.filter((i) => !matched[i].isShortTerm)];
  const total = BigInt(ordered.reduce((s, i) => s + matched[i].saleShares, 0));
  /** 부호를 붙여 주식수 비율로 더한다 */
  const spread = (amount: number, sign: 1 | -1) => {
    let shares = 0n;
    let given = 0n;
    for (const i of ordered) {
      shares += BigInt(matched[i].saleShares);
      const upTo = (BigInt(amount) * shares) / total;
      out[i] += sign * Number(upTo - given);
      given = upTo;
    }
  };
  spread(settlement.swapApplied ? settlement.clause1SideActual : settlement.estimatedDeduction, 1);
  if (settlement.swapApplied) {
    if (summary.pooled) spread(settlement.swapRemovedAcquisition, -1);
    else for (const i of ordered) out[i] -= matched[i].saleShares * matched[i].perShareBuyPrice;
  }
  return out;
}
