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
 * ⇒ 양도일 오름차순으로 단건 엔진을 돌리되, 앞선 자산이 쓴 기본공제를 `annualBasicDeductionUsed`로
 *   누적해 넘기고, 앞선 자산의 감면세액은 `priorReductionUsage`에 `earlierInSamePeriod` 행으로 더한다. 집계의 `MAX_BENEFIT` 배분(확정신고 축)과는 **다른 축**이라 서로 간섭하지 않는다.
 *
 * @see docs/00-pm/transfer-review-2026-08-open-items.plan.md §F03
 */
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { ratesForTransferDate, type RatesByTransferDate } from "./transfer-tax-item-rates";
import type { PriorReductionRecord } from "./aggregate-reduction-limits";
import type { TransferTaxInput } from "./types/transfer.types";
import { pickPreliminaryOrder, usageKey } from "./transfer-tax-preliminary-order";
import { contentKeyOf } from "./transfer-tax-aggregate-content-key";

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
 * @param penaltyOf 그 자산(카드 묶음은 첫 인덱스)의 예정신고 값으로 낼 가산세 합계 — 있으면 같은 날 양도분의 순서를
 *   가산세가 가장 적게 고른다(`transfer-tax-preliminary-order.ts`). 없으면 목록 순서.
 */
/** 단위 하나의 예정신고 계산 결과 */
export interface UnitRun {
  filing: PreliminaryFilingTax;
  basicDeduction: number;
  usage: PriorReductionRecord[];
}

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
  penaltyOf?: (index: number, filing: PreliminaryFilingTax) => number,
  /**
   * 단위별 계산의 재사용 — 같은 신고를 감면 조합만 바꿔 여러 번 계산할 때(§127⑦ 동률 조합 비교) 넘긴다.
   * 호출 사이에 자산에서 바뀌는 것은 `reductions`뿐이어야 한다.
   */
  cache: Map<string, UnitRun> = new Map(),
): PreliminaryFilingTaxes {
  const unitOf = new Map<number, PreliminaryCardUnit>();
  for (const u of cardUnits) for (const i of u.indices) unitOf.set(i, u);
  // §103② — 「먼저 양도한 자산」부터. 같은 날이면 가산세가 가장 적은 순서(`penaltyOf` 없으면 목록 순). 카드 묶음은 첫 카드 자리 1번만 센다.
  const order = properties
    .map((p, index) => ({ index, at: p.transferDate?.getTime?.() ?? 0 }))
    .filter(({ index }) => !unitOf.has(index) || unitOf.get(index)!.indices[0] === index)
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at));

  /** 단위 하나의 예정신고 — 앞선 신고가 기본공제 `used` · 감면 `usage`를 쓴 뒤의 값 */
  const computeUnit = (index: number, used: number, usage: readonly PriorReductionRecord[]): UnitRun => {
    const own: PriorReductionRecord[] = [];
    const addUsage = (at: Date, type: string, amount: number) => {
      if (amount > 0) own.push({ year: at.getUTCFullYear(), type, amount, earlierInSamePeriod: true });
    };
    const unit = unitOf.get(index);
    if (unit) {
      const cards = unit.indices.map((i) => ({
        ...properties[i],
        amendment: undefined,
        filingPenaltyDetails: undefined,
        delayedPaymentDetails: undefined,
      }));
      const r = unit.calculate(cards, used, [...usage]);
      for (const x of r.reductionByType) addUsage(properties[index].transferDate, x.type, x.amount);
      const filing: PreliminaryFilingTax = { determinedTax: r.determinedTax, reductionAmount: r.reductionAmount, ruralSurtax: r.ruralSurtax, localBasisDelta: r.localBasisDelta };
      return { filing, basicDeduction: r.basicDeduction, usage: own };
    }
    const asset = properties[index];
    /**
     * ⚠️ **집계 컨텍스트를 빼고 부른다.** 예정신고는 그 건만의 신고이므로
     * §102② 차손통산·§104⑤ 비교과세·집계 기본공제 배분이 들어가면 안 된다.
     * `skipBasicDeduction`을 **끄는 것**이 이 함수의 존재 이유다(§107① C 항).
     */
    const single: TransferTaxInput = {
      ...asset,
      annualBasicDeductionUsed: used,
      priorReductionUsage: [...usage],
      skipBasicDeduction: false,
      // 신고서 단위 정정은 예정신고 세액과 무관하다(집계 결정세액에 1회만 적용된다).
      amendment: undefined,
      // 가산세 재귀 방지 — 여기서 구하는 것이 그 가산세의 base다.
      filingPenaltyDetails: undefined,
      delayedPaymentDetails: undefined,
    };
    const r = calculateTransferTax(single, ratesForTransferDate(asset.transferDate, rates, ratesByTransferDate));
    if (r.reductionTypeApplied) addUsage(asset.transferDate, r.reductionTypeApplied, r.reductionAmount ?? 0);
    const filing: PreliminaryFilingTax = {
      determinedTax: r.determinedTax,
      reductionAmount: r.reductionAmount ?? 0,
      ruralSurtax: r.ruralSurtax ?? 0,
      localBasisDelta: r.localIncomeTaxDetail?.basisDelta ?? 0,
    };
    return { filing, basicDeduction: r.basicDeduction ?? 0, usage: own };
  };

  const runUnit = (index: number, used: number, usage: readonly PriorReductionRecord[]) => {
    const chosen = (unitOf.get(index)?.indices ?? [index]).map((i) => properties[i].reductions);
    const key = `${index}#${used}#${usageKey(usage)}#${JSON.stringify(chosen)}`;
    let hit = cache.get(key);
    if (!hit) cache.set(key, (hit = computeUnit(index, used, usage)));
    return hit;
  };

  const initialUsage: PriorReductionRecord[] = [...(priorReductionUsage ?? [])];
  const sequence = penaltyOf
    ? pickPreliminaryOrder(
        order.map(({ index, at }) => ({
          at,
          content: contentKeyOf((unitOf.get(index)?.indices ?? [index]).map((i) => properties[i])),
        })),
        annualBasicDeductionUsed,
        initialUsage,
        (unit, used, usage) => {
          const r = runUnit(order[unit].index, used, usage);
          return { basicDeduction: r.basicDeduction, usage: r.usage, penalty: penaltyOf(order[unit].index, r.filing) };
        },
      ).map((unit) => order[unit])
    : order;

  const result: PreliminaryFilingTaxes = new Map();
  let used = annualBasicDeductionUsed;
  const usage = [...initialUsage];
  for (const { index } of sequence) {
    const r = runUnit(index, used, usage);
    result.set(index, r.filing);
    used += r.basicDeduction;
    usage.push(...r.usage);
  }

  return result;
}
