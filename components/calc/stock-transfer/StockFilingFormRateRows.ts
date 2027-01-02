/**
 * 별지 제84호서식 — 단기분·장기분 과세표준(22-1·22-2행) 빌더.
 *
 * 서식은 1년 미만 보유분(30%)과 1년 이상 보유분(20~25%)을 다른 세율구분 칸에 적는다.
 * 이 표는 종목 하나가 한 열이라, 두 세율을 함께 쓴 종목의 과세표준을 행으로 나눠 보인다.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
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
