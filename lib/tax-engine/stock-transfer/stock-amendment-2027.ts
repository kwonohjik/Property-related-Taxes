/**
 * 「개정 미반영」 고지를 **주식 엔진 결과에 싣는** 어댑터 — 문구·시행일은 `data/amendment-2027-notice.ts`가 정한다(세액 불변).
 *
 * 붙이는 곳: 국내 단건 진입부(`calculateStockTransferTax`) · 국외 단건 진입부(`calculateForeignStockTaxResolved`) · 다종목 진입부(`calculateStockTransferTaxAggregate`).
 * 국외전출세는 단건 진입부에서 먼저 갈라져 나가 싣지 않는다.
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

/** §94①4호 다·라목 주식 — 회원권(`other_asset_facility_right`)은 주식 개정이 닿지 않는다 */
const OTHER_ASSET_STOCK_CATEGORIES: ReadonlySet<StockTransferResult["taxCategory"]> = new Set([
  "other_asset_block_shareholder",
  "other_asset_block_shareholder_nbl",
  "other_asset_heavy_re",
  "other_asset_heavy_re_nbl",
]);

/** 기업승계 감면(조특법 §30의8①)의 양도인은 최대주주라 대주주 주식과 기타자산 주식만 */
const SUCCESSION_CATEGORIES: ReadonlySet<StockTransferResult["taxCategory"]> = new Set(["listed_major", "unlisted_major", ...OTHER_ASSET_STOCK_CATEGORIES]);

/** 해당 항목이 없으면 결과를 그대로 돌려준다(키를 만들지 않는다). */
export function withStockAmendment2027Notices(transferDate: Date, r: StockTransferResult): StockTransferResult {
  const lawChangeNotices = stockAmendment2027Notices({
    transferDate,
    isDomesticStock: DOMESTIC_STOCK_CATEGORIES.has(r.taxCategory),
    stockKind: r.taxCategory === "foreign_stock" ? "foreign" : OTHER_ASSET_STOCK_CATEGORIES.has(r.taxCategory) ? "other_asset" : undefined,
    mayBeBusinessSuccession: SUCCESSION_CATEGORIES.has(r.taxCategory) && r.transferIncome > 0,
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
