/**
 * 「개정 미반영」 고지를 **주식 엔진 결과에 싣는** 어댑터 — 문구·시행일은 `data/amendment-2027-notice.ts`가 정한다(세액 불변).
 *
 * 붙이는 곳은 둘뿐이다: 국내 단건 진입부(`calculateStockTransferTax`)와 다종목 진입부(`calculateStockTransferTaxAggregate`).
 * 국외주식·국외전출세는 단건 진입부에서 먼저 갈라져 나가고, 다종목에 섞인 국외 종목은 분류(`foreign_stock`)로 걸러진다.
 */
import { mergeAmendment2027Notices } from "../data/amendment-2027-notice";
import { stockAmendment2027Notices } from "../data/amendment-2027-notice";
import type { AggregateStockItemInput } from "./foreign-stock-aggregate-adapter";
import { NBL_HEAVY_CORP_CATEGORIES } from "./stock-rate-tables";
import type { StockTransferAggregateResult } from "./stock-transfer-aggregate";
import type { StockTransferResult } from "./types/stock-transfer.types";

/**
 * §94①3호 가·나목 국내주식. 장내 소액주주 양도(`listed_non_major_in_market`)는 과세대상이 아니고 증권시장 거래라 두 개정이 닿지 않는다.
 * K-OTC 비과세는 증권시장 밖 거래라 남긴다 — 발행법인이 취득하면 양도소득 비과세가 아니라 의제배당 문제가 된다.
 */
const DOMESTIC_STOCK_CATEGORIES: ReadonlySet<StockTransferResult["taxCategory"]> = new Set([
  "listed_major",
  "listed_otc_non_major",
  "listed_off_market_non_major",
  "unlisted_major",
  "unlisted_non_major",
  "kotc_sme_mid_exempt",
  "kotc_venture_exempt",
]);

/** 해당 항목이 없으면 결과를 그대로 돌려준다(키를 만들지 않는다). */
export function withStockAmendment2027Notices(transferDate: Date, r: StockTransferResult): StockTransferResult {
  const lawChangeNotices = stockAmendment2027Notices({
    transferDate,
    isDomesticStock: DOMESTIC_STOCK_CATEGORIES.has(r.taxCategory),
    isNonBusinessLandStock: NBL_HEAVY_CORP_CATEGORIES.has(r.taxCategory),
    hasExitTaxReentryInput: r.exitTaxReentryDetail !== undefined,
  });
  return lawChangeNotices.length > 0 ? { ...r, lawChangeNotices } : r;
}

/** 다종목 — 종목마다 싣고 합산 결과에는 같은 항목을 한 번만 싣는다. `items`는 `inputs`와 같은 순서다. */
export function withStockAggregateAmendment2027Notices(
  inputs: readonly AggregateStockItemInput[],
  r: StockTransferAggregateResult,
): StockTransferAggregateResult {
  const items = r.items.map((item, i) => withStockAmendment2027Notices(inputs[i].transferDate, item));
  const lawChangeNotices = mergeAmendment2027Notices(items.map((item) => item.lawChangeNotices));
  return lawChangeNotices ? { ...r, items, lawChangeNotices } : r;
}
