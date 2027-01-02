/**
 * 별지 제84호서식 — 단기분·장기분 과세표준(22-1·22-2행) 빌더.
 *
 * 서식은 1년 미만 보유분(30%)과 1년 이상 보유분(20~25%)을 다른 세율구분 칸에 적는다.
 * 이 표는 종목 하나가 한 열이라, 두 세율을 함께 쓴 종목의 과세표준을 행으로 나눠 보인다.
 *
 * 24-4행(기타자산 §104⑤ 조정)도 여기서 만든다.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import type { RowDef } from "./StockFilingFormTableHelpers";
import type { FilingRowCtx } from "./StockFilingFormAssetCostRows";

type RateRowCtx = Pick<FilingRowCtx, "result" | "val"> & {
  /** 행 게이트가 보는 종목 — 다종목이면 전부 */
  filingItems: StockTransferResult[];
};

const detailOf = (r: StockTransferResult) => (r.isExempt ? undefined : r.mixedRateDetail);

/** @returns 넣은 행 수(행 수 가드가 쓴다) */
export function pushMixedRateBaseRows(rows: RowDef[], { result, val, filingItems }: RateRowCtx): number {
  const mixed = filingItems.filter(detailOf);
  if (mixed.length === 0) return 0;

  const short = (r: StockTransferResult) => detailOf(r)?.short.taxBase ?? null;
  const long = (r: StockTransferResult) => detailOf(r)?.long.taxBase ?? null;
  rows[rows.length - 1].separatorAfter = false; // 구분선은 22-2행 아래로 옮긴다
  rows.push({
    label: "22-1.   단기분 과세표준",
    labelNote: "1년 미만 보유분 — 별지 제84호서식 세율구분 코드 1-70",
    values: val(short(result), () => null, short),
    indent: true,
  });
  rows.push({
    label: "22-2.   장기분 과세표준",
    // 코드 1-63은 20~25% 칸이다 — 단일세율이던 해의 코드는 확인하지 못해 적지 않는다
    labelNote: mixed.some((r) => r.majorFlatRate)
      ? "1년 이상 보유분"
      : "1년 이상 보유분 — 별지 제84호서식 세율구분 코드 1-63",
    values: val(long(result), () => null, long),
    indent: true,
    separatorAfter: true,
  });
  return 2;
}

/** 24행 누진공제 — 단기·장기 세율이 섞인 종목은 장기분의 누진공제 */
export const progressiveDeductionOf = (r: StockTransferResult): number | null =>
  r.mixedRateDetail?.long.progressiveDeduction ?? r.progressiveDeduction ?? null;

/** 영 §168② 차감 전 산출세액 — 24-1행 종목 열 */
export const grossCalculatedTaxOf = (r: StockTransferResult): number =>
  r.clause168_2Credit?.grossCalculatedTax ?? r.calculatedTax;

/**
 * 기타자산 2건 이상 — 종목 단독 산출세액의 합과 소득세법 §104⑤ 산출세액의 차이. 모두 영 §168② 차감 전 금액이다.
 * 차이가 없으면 `undefined`(신고서 24-4행과 합산 카드가 함께 쓴다).
 */
export function otherAssetTaxAdjustment(
  agg: StockTransferAggregateResult,
): { itemSumTax: number; adjustment: number } | undefined {
  const cmp = agg.otherAssetComparativeTax;
  if (!cmp) return undefined;
  const itemSumTax = agg.items
    .filter((r) => r.basicDeductionGroup === "real_estate_and_other_asset" && !r.isExempt)
    .reduce((s, r) => s + grossCalculatedTaxOf(r), 0);
  const adjustment = cmp.aggregatedTax - itemSumTax;
  return adjustment === 0 ? undefined : { itemSumTax, adjustment };
}

/**
 * 24-4. 기타자산 §104⑤ 조정 — 합계 열에만 싣는다. 24-1행(영 §168②)이 있으면 그 합계가 이미 §104⑤ 금액이라 넣지 않는다.
 * @returns 넣은 행 수(행 수 가드가 쓴다)
 */
export function pushOtherAssetAdjustmentRow(
  rows: RowDef[],
  { val, aggregate, has168_2 }: Pick<FilingRowCtx, "val"> & { aggregate?: StockTransferAggregateResult; has168_2: boolean },
): number {
  const adjustment = aggregate && !has168_2 ? otherAssetTaxAdjustment(aggregate)?.adjustment : undefined;
  if (adjustment === undefined) return 0;
  rows.push({
    label: "24-4. ＋ 기타자산 §104⑤ 산출세액 조정",
    labelNote: "소득세법 §104⑤ — 기타자산 과세표준을 합산해 다시 계산. 종목 열은 종목 단독 산출",
    values: val(null, () => adjustment, () => null),
    indent: true,
  });
  return 1;
}
