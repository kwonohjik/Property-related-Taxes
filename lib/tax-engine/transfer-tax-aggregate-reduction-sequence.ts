/**
 * 연간 합산 — 조특법 §133 한도를 쓰는 자산 순서.
 *
 * §133①·② 후단: 「감면받는 양도소득세액의 합계액은 자산양도의 순서에 따라 합산한다」. 같은 날 2필지 이상을 양도해 각각 감면받으면
 * 「당해 거주자가 선택하는 순서에 따라 합산」한다(재산세과-355, 2009.10.1. — 자경농지와 수용 토지를 같은 날 양도한 질의).
 */
import type { ReductionSequence } from "./aggregate-reduction-limits";
import { sortIdOf } from "./transfer-tax-aggregate-helpers";
import type { AggregateAssetRecord } from "./transfer-tax-aggregate-reduction-per-clause";
import { resolveTaxCreditRuralSurtax } from "./transfer-tax-rural-surtax";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 자산별 감면세액을 §133 한도를 쓰는 순서로 늘어놓는다 — 양도일, 같은 날은 농어촌특별세가 없는 감면 먼저, 그다음 자산 순서 키. */
export function reductionSequenceOf(
  entries: readonly { type: string; idx: readonly number[]; raw: number; weights: readonly number[] }[],
  assetRecords: AggregateAssetRecord[],
): ReductionSequence {
  const pieces = entries.flatMap(({ type, idx, raw, weights }) => {
    const total = weights.reduce((s, w) => s + w, 0);
    let left = raw;
    return idx.map((i, k) => {
      const amount = k === idx.length - 1 || total <= 0 ? left : Math.min(left, safeMultiplyThenDivide(raw, weights[k], total));
      left -= amount;
      const { item } = assetRecords[i];
      const taxed = resolveTaxCreditRuralSurtax({
        reductionTypeApplied: type, reductionAmount: 1,
        isSelfCultivatedExpropriatedLand: (item as { isSelfCultivatedExpropriatedLand?: boolean }).isSelfCultivatedExpropriatedLand,
      }).verdict === "taxable";
      return { type, amount, at: item.transferDate?.getTime?.() ?? 0, taxed: Number(taxed), id: sortIdOf(assetRecords[i]) };
    });
  });
  return pieces.sort((a, b) => a.at - b.at || a.taxed - b.taxed || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
