/**
 * 예정신고 산출세액 — 자산별 가산세 base (F03)
 *
 * ## 왜 집계 결정세액이 아닌가
 *
 * 「국세기본법」 §47의2①은 무신고가산세의 base를 「그 신고로 납부하여야 할 세액」이라 하고,
 * 괄호에서 **예정신고를 포함**한다고 명시한다. 같은 조 ⑤은 「예정신고와 관련하여 가산세가
 * 부과되는 부분에 대해서는 **확정신고와 관련한 가산세를 적용하지 아니한다**」고 하여 두 축을
 * 분리한다. ⇒ 예정신고 무신고의 base는 **그 건의 예정신고 세액**이지 신고 전체 결정세액이 아니다.
 *
 * ⛔ 그래서 집계 결정세액을 `taxBaseShare`로 **역안분하는 방식은 금지**다(F03·§104⑤에서 두 번
 *    확정). 실측상 ~1% 과대를 **49% 반대 방향 오차**로 바꾼다 — 예정신고 base에 차손통산·합산
 *    누진을 넣는 셈이기 때문이다.
 *
 * ## 무엇이 틀려 있었나
 *
 * `multi/route.ts`가 주입하던 값은 집계 1차 pass의 **자산별 standalone 결정세액**인데,
 * 그 값은 `skipBasicDeduction: true`로 계산된다(집계가 §103 기본공제를 신고 단위로 따로
 * 배분하기 때문이다). 그래서 **기본공제가 빠진 세액**이 가산세 base가 됐다.
 *
 * 실측(2026-08-23 · mock 세율 · 토지 2건 중 1건 무신고):
 * 기본공제 2,500,000 × 세율 40% = **1,000,000**만큼 base가 컸고, 가산세 20%로
 * **200,000(0.85%) 과대**였다.
 *
 * ## 조문이 정한 계산
 *
 * · **§107①** 예정신고 산출세액 = (양도차익 − 장기보유특별공제 − **양도소득 기본공제**) × §104① 세율
 * · **§103②** 기본공제는 「해당 과세기간에 **먼저 양도한 자산**의 양도소득금액에서부터
 *   **순서대로**」 공제한다 — 배분 순서가 **명문**이라 「자동 안분 fallback 금지」의 대상이 아니다.
 * · **§107②** 2회 이후 예정신고를 합산 신고하면 이미 신고한 산출세액을 차감한다 —
 *   기본공제가 **앞선 신고에서 소진**된다는 것을 조문이 전제한다.
 *
 * · **조특법 §133①·② 후단** 감면한도의 합계액은 「**자산양도의 순서에 따라** 합산한다」 —
 *   앞선 자산이 쓴 감면한도는 다음 자산의 예정신고 감면세액에서 다시 쓸 수 없다.
 *
 * · **같은 날 양도** — 조문이 선후를 정하지 않는다. 「세율이 서로 다르게 적용되는 부동산을 양도한 경우로서 어느 부동산을 먼저
 *   양도하였는지의 여부가 불분명한 경우에는 납세자에게 유리하다고 판단되는 양도자산의 양도소득금에서부터 순차로 공제」(재일46014-1685).
 *   집계 기본공제와 같은 해석례를 예정신고 세액에도 쓴다 — 기본공제 1원이 세액을 가장 많이 줄이는(세율이 높은) 건부터(사용자 결정 2027-01-02).
 *   줄어드는 세액이 같으면(같은 세율) 그 세액에 붙는 가산세가 더 많이 줄어드는(가산세율이 높은) 건부터다.
 *   종전에는 입력 순서라 같은 두 건의 가산세가 목록 순서에 따라 갈렸다.
 * · **같은 날 양도 × 감면 한도** — 「2필지 이상의 토지를 같은 날 양도하여 각각의 감면규정을 적용받는 경우 감면받는 양도소득세액의 합계액은 당해 거주자가
 *   선택하는 순서에 따라 합산」(재산세과-355, 2009.10.1.). 가산세가 가장 적은 순서를 쓴다(사용자 결정 2027-01-02). 기본공제 순서와는 따로 정한다 —
 *   종전에는 한 순서로 묶어, 세율이 높은 정상 신고 건이 한도까지 먼저 써 무신고 건의 가산세가 커졌다.
 *   세액도 가산세도 같은 순서끼리는 가산세가 붙는 건, 그다음 자산 내용 순이다(목록 순서와 무관).
 *
 * ⇒ 양도일 오름차순으로 단건 엔진을 돌리되, 앞선 자산이 쓴 기본공제를 `annualBasicDeductionUsed`로
 *   누적해 넘기고, 앞선 자산의 감면세액은 `priorReductionUsage`에 `earlierInSamePeriod` 행으로 더한다. 집계의 `MAX_BENEFIT` 배분(확정신고 축)과는 **다른 축**이라 서로 간섭하지 않는다.
 *
 * @see docs/00-pm/transfer-review-2026-08-open-items.plan.md §F03
 */
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { ratesForTransferDate, type RatesByTransferDate } from "./transfer-tax-item-rates";
import { GENERAL_BASIC_DEDUCTION } from "./long-residence-basic-deduction";
import type { PriorReductionRecord } from "./aggregate-reduction-limits";
import { calculateTransferTaxPenalty } from "./transfer-tax-penalty";
import { resolveUnpaidTax } from "./transfer-tax-unpaid-tax";
import { computeRuralSurtaxDelayedPenalty } from "./transfer-tax-rural-surtax-penalty";
import type { TransferTaxInput } from "./types/transfer.types";
import { compareKeys, contentKeyOf } from "./transfer-tax-aggregate-content-key";

/** 자산 index → 그 자산의 예정신고 결정세액(§107① 산출세액 − 감면세액). */
export type PreliminaryFilingTaxes = Map<number, PreliminaryFilingTax>;

export interface PreliminaryFilingTax {
  determinedTax: number;
  reductionAmount: number;
  /** NH-38 — 예정신고 농어촌특별세(농특세분 납부지연가산세 base · 소득세분과 같은 축) */
  ruralSurtax: number;
  /** 지방 기준 결정세액 − 소득세 결정세액(국세 눈금) — 지방소득세 가산세 기준. 갈리지 않으면 0 */
  localBasisDelta: number;
}

/** 단위 하나의 예정신고 계산 결과 — 앞선 건이 쓴 기본공제 · 감면 한도별 */
export type PreliminaryRuns = Map<string, ReturnType<PreliminaryCardUnit["calculate"]>>;

interface CalcFn {
  (input: TransferTaxInput, rates: TaxRatesMap): {
    determinedTax: number;
    reductionAmount?: number;
    reductionTypeApplied?: string;
    basicDeduction?: number;
    ruralSurtax?: number;
    localIncomeTaxDetail?: { basisDelta: number };
  };
}

/**
 * 자산별 **예정신고 결정세액**을 §103② 순서로 계산한다.
 *
 * @param properties 신고에 담긴 전 자산(가산세 대상이 아닌 자산도 **기본공제를 소진**하므로 전부 넣는다)
 * @param annualBasicDeductionUsed 이 신고 이전에 이미 사용한 기본공제(폼 입력)
 * @param priorReductionUsage 직전 4개 과세기간 감면 이력 — 예정신고 감면세액에도 5년 한도(조특법 §133)가 걸린다
 * @param calculateTransferTax 단건 엔진(주입 — 순환 import 회피)
 */
/**
 * 신고 1건이 엔진 항목 **여러 장**인 단위 — 일반건물 토지·건물 카드(`buildGbCompanionItems`).
 *
 * 카드마다 단건 엔진을 부르면 같은 예정신고 1건이 카드 수만큼의 신고로 계산되고 기본공제도 카드마다 들어간다.
 * 그래서 그 카드 묶음을 **한 번에** 계산하는 함수를 호출부가 넘긴다(단건 route의 일반건물 경로와 같은 계산).
 * 결과는 묶음의 **첫 인덱스**에만 싣는다 — 가산세 입력도 그 카드 한 장에만 있다(`multi/route.ts`).
 */
export interface PreliminaryCardUnit {
  /** 묶음 카드의 인덱스(`properties` 기준, 오름차순 연속이 아니어도 된다) */
  indices: number[];
  calculate: (cards: TransferTaxInput[], annualBasicDeductionUsed: number, priorReductionUsage: readonly PriorReductionRecord[]) => {
    determinedTax: number;
    reductionAmount: number;
    ruralSurtax: number;
    basicDeduction: number;
    localBasisDelta: number;
    /** 유형별 감면세액(한도 적용 후) — 다음 자산의 한도에서 뺀다. */
    reductionByType: readonly { type: string; amount: number }[];
  };
}

export function computePreliminaryFilingTaxes(
  properties: readonly TransferTaxInput[],
  rates: TaxRatesMap,
  annualBasicDeductionUsed: number,
  priorReductionUsage: TransferTaxInput["priorReductionUsage"],
  calculateTransferTax: CalcFn,
  /** E-14n — 자산별 양도일 세율. 예정신고는 그 건만의 신고라 양도일 세율이 곧 단건 세율이다. */
  ratesByTransferDate?: RatesByTransferDate,
  /** 카드 여러 장 = 신고 1건인 단위(일반건물). 없으면 항목 1건 = 신고 1건(종전). */
  cardUnits: readonly PreliminaryCardUnit[] = [],
  /**
   * 단위별 계산의 재사용 — 같은 신고를 감면 조합만 바꿔 여러 번 계산할 때(§127⑦ 동률 조합 비교) 넘긴다.
   * 호출 사이에 자산에서 바뀌는 것은 `reductions`뿐이어야 한다.
   */
  cache: PreliminaryRuns = new Map(),
): PreliminaryFilingTaxes {
  const unitOf = new Map<number, PreliminaryCardUnit>();
  for (const u of cardUnits) for (const i of u.indices) unitOf.set(i, u);
  type Filed = ReturnType<PreliminaryCardUnit["calculate"]>;
  const reduced = (index: number) => (unitOf.get(index)?.indices ?? [index]).some((i) => (properties[i].reductions ?? []).length > 0);
  const penalized = (index: number) =>
    (unitOf.get(index)?.indices ?? [index]).some((i) => !!properties[i].filingPenaltyDetails || !!properties[i].delayedPaymentDetails);

  /** 그 예정신고에 붙는 국세 가산세(신고불성실 + 납부지연 · 농어촌특별세분 포함) — 순서 비교용. 묶음 자산은 가산세 입력이 카드 한 장에만 있다. */
  const penaltyOf = (index: number, { determinedTax, ruralSurtax }: Filed) =>
    (unitOf.get(index)?.indices ?? [index]).reduce((sum, i) => {
      const { filingPenaltyDetails: filing, delayedPaymentDetails: delayed } = properties[i];
      if (!filing && !delayed) return sum;
      const { totalPenalty } = calculateTransferTaxPenalty({
        ...(filing ? { filing: { ...filing, determinedTax } } : {}),
        ...(delayed ? { delayedPayment: { ...delayed, unpaidTax: resolveUnpaidTax(delayed, determinedTax) } } : {}),
      });
      return sum + totalPenalty + (computeRuralSurtaxDelayedPenalty(delayed, ruralSurtax)?.penalty ?? 0);
    }, 0);

  /** 그 건만의 예정신고 — 앞선 건이 쓴 기본공제·감면한도를 받는다. */
  const computeAlone = (index: number, used: number, usage: readonly PriorReductionRecord[]): ReturnType<PreliminaryCardUnit["calculate"]> => {
    // 신고서 단위 정정은 예정신고 세액과 무관하고(집계 결정세액에 1회만 적용된다), 가산세 입력은 재귀 방지로 뺀다 — 여기서 구하는 것이 그 base다.
    const bare = (p: TransferTaxInput): TransferTaxInput => ({ ...p, amendment: undefined, filingPenaltyDetails: undefined, delayedPaymentDetails: undefined });
    const unit = unitOf.get(index);
    if (unit) return unit.calculate(unit.indices.map((i) => bare(properties[i])), used, [...usage]);
    const asset = properties[index];
    /**
     * ⚠️ **집계 컨텍스트를 빼고 부른다.** 예정신고는 그 건만의 신고이므로
     * §102② 차손통산·§104⑤ 비교과세·집계 기본공제 배분이 들어가면 안 된다.
     * `skipBasicDeduction`을 **끄는 것**이 이 함수의 존재 이유다(§107① C 항).
     */
    const r = calculateTransferTax(
      { ...bare(asset), annualBasicDeductionUsed: used, priorReductionUsage: [...usage], skipBasicDeduction: false },
      ratesForTransferDate(asset.transferDate, rates, ratesByTransferDate),
    );
    return {
      determinedTax: r.determinedTax,
      reductionAmount: r.reductionAmount ?? 0,
      ruralSurtax: r.ruralSurtax ?? 0,
      basicDeduction: r.basicDeduction ?? 0,
      localBasisDelta: r.localIncomeTaxDetail?.basisDelta ?? 0,
      reductionByType: r.reductionTypeApplied ? [{ type: r.reductionTypeApplied, amount: r.reductionAmount ?? 0 }] : [],
    };
  };

  const fileAlone = (index: number, used: number, usage: readonly PriorReductionRecord[]) => {
    const chosen = (unitOf.get(index)?.indices ?? [index]).map((i) => properties[i].reductions);
    // 한도는 앞선 사용분의 합으로 정해진다 — 같은 사용분이면 쌓인 순서가 달라도 같은 계산이다.
    const key = JSON.stringify([index, used, usage.map((u) => JSON.stringify(u)).sort(), chosen]);
    let hit = cache.get(key);
    if (!hit) cache.set(key, (hit = computeAlone(index, used, usage)));
    return hit;
  };
  const contentOf = (index: number) => contentKeyOf((unitOf.get(index)?.indices ?? [index]).map((i) => properties[i]));

  // §103② — 「먼저 양도한 자산」부터. 카드 묶음은 첫 카드 자리 1번만 센다.
  const order = properties
    .map((p, index) => ({ index, at: p.transferDate?.getTime?.() ?? 0 }))
    .filter(({ index }) => !unitOf.has(index) || unitOf.get(index)!.indices[0] === index)
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at));

  const anyPenalty = order.some(({ index }) => penalized(index));
  const result: PreliminaryFilingTaxes = new Map();
  let used = annualBasicDeductionUsed;
  let usage: PriorReductionRecord[] = [...(priorReductionUsage ?? [])];

  /** 기본공제는 `basicOrder`, 감면 한도는 `limitOrder` 순으로 써서 그날의 예정신고를 계산한다 — 두 순서는 근거가 다르다(§103② · 조특법 §133). */
  const fileSameDay = (basicOrder: readonly number[], limitOrder: readonly number[], compute: typeof fileAlone) => {
    const usedBefore = new Map<number, number>();
    let u = used;
    for (const index of basicOrder) {
      usedBefore.set(index, u);
      u += compute(index, u, usage).basicDeduction;
    }
    const records = [...usage];
    const filed = new Map<number, Filed>();
    for (const index of limitOrder) {
      const r = compute(index, usedBefore.get(index)!, records);
      filed.set(index, r);
      for (const { type, amount } of r.reductionByType)
        if (amount > 0) records.push({ year: properties[index].transferDate.getUTCFullYear(), type, amount, earlierInSamePeriod: true });
    }
    return { filed, used: u, usage: records };
  };

  /**
   * 같은 날 양도한 건들 — 조문이 선후를 정하지 않는다(재일46014-1685 · 재산세과-355).
   * 한도는 가산세가 가장 적은 순서로 쓰고, 기본공제는 그 한도 순서에서 세액이 가장 많이 줄어드는 건부터(같으면 가산세가 적은 쪽) 뺀다.
   */
  const fileBest = (sameDay: number[]) => {
    // 가산세가 없는 신고는 예정신고 세액을 쓰는 곳이 없다.
    if (sameDay.length < 2 || !anyPenalty) return fileSameDay(sameDay, sameDay, fileAlone);
    const memo = new Map<string, Filed>();
    const compute: typeof fileAlone = (index, u, records) => {
      const key = `${index}|${u}|${records.slice(usage.length).map((r) => `${r.type}:${r.amount}`).sort().join()}`;
      const hit = memo.get(key) ?? fileAlone(index, u, records);
      memo.set(key, hit);
      return hit;
    };
    /** 감면세액이 1원 줄 때 늘어나는 가산세 — 한도를 먼저 쓸 건을 고르는 순위 값(금액 아님) */
    const penaltyPerWon = (index: number) => {
      const r = compute(index, used, usage);
      if (r.reductionAmount <= 0) return 0;
      const unreduced = { ...r, determinedTax: r.determinedTax + r.reductionAmount, ruralSurtax: 0 };
      return (penaltyOf(index, unreduced) - penaltyOf(index, r)) / r.reductionAmount;
    };
    // 후보를 자산 내용 순으로 만든다 — 끝까지 같은 후보끼리는 먼저 만든 쪽이 남으므로 목록 순서가 결과에 닿지 않는다.
    const keys = new Map(sameDay.map((index) => [index, { rate: reduced(index) ? penaltyPerWon(index) : 0, content: contentOf(index) }]));
    const indices = [...sameDay].sort(
      (a, b) =>
        keys.get(b)!.rate - keys.get(a)!.rate ||
        Number(penalized(b)) - Number(penalized(a)) ||
        compareKeys(keys.get(a)!.content, keys.get(b)!.content) ||
        a - b,
    );
    // 공제는 대개 첫 건이 다 쓰므로 「누가 먼저인가」만 바꿔 본다. 한도는 감면 건이 4건 이하면 모든 순서를, 넘으면 1원당 가산세가 큰 건부터 쓴다.
    const firstOnes = (list: readonly number[]) => list.map((x) => [x, ...list.filter((y) => y !== x)]);
    const permutations = (list: readonly number[]): number[][] =>
      list.length < 2 ? [[...list]] : list.flatMap((x) => permutations(list.filter((y) => y !== x)).map((rest) => [x, ...rest]));
    const withReduction = indices.filter(reduced);
    const others = indices.filter((i) => !reduced(i));
    const basicOrders = used < GENERAL_BASIC_DEDUCTION ? firstOnes(indices) : [indices];
    const limitOrders = (withReduction.length <= 4 ? permutations(withReduction) : [withReduction]).map((o) => [...o, ...others]);
    type Candidate = { day: ReturnType<typeof fileSameDay>; tax: number; penalty: number; rows: number[] };
    // 세액도 가산세도 같으면 큰 세액부터 늘어놓은 값으로 가른다 — 행별 절사가 달라져 총세액이 1원 갈리지 않게 한다.
    const byPenalty = (a: Candidate, b: Candidate) =>
      a.penalty - b.penalty || a.tax - b.tax || (a.rows.map((v, k) => v - b.rows[k]).find((d) => d !== 0) ?? 0);
    const perLimitOrder = limitOrders.map((limitOrder) => {
      const candidates = basicOrders.map((basicOrder): Candidate => {
        const day = fileSameDay(basicOrder, limitOrder, compute);
        const sum = (of: (index: number, r: Filed) => number) => [...day.filed].reduce((s, [index, r]) => s + of(index, r), 0);
        return { day, tax: sum((_, r) => r.determinedTax), penalty: sum(penaltyOf), rows: [...day.filed.values()].map((r) => r.determinedTax).sort((a, b) => b - a) };
      });
      // 건마다 원 미만을 절사하므로 건수만큼의 원 차이는 같은 세액으로 본다.
      const least = Math.min(...candidates.map((c) => c.tax)) + indices.length;
      return candidates.filter((c) => c.tax <= least).sort(byPenalty)[0];
    });
    return perLimitOrder.sort(byPenalty)[0].day;
  };

  for (let i = 0; i < order.length; ) {
    const sameDay = order.slice(i).filter((o) => o.at === order[i].at).map((o) => o.index);
    i += sameDay.length;
    const day = fileBest(sameDay);
    for (const [index, { determinedTax, reductionAmount, ruralSurtax, localBasisDelta }] of day.filed)
      result.set(index, { determinedTax, reductionAmount, ruralSurtax, localBasisDelta });
    used = day.used;
    usage = day.usage;
  }

  return result;
}
