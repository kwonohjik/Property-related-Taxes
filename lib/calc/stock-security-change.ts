/**
 * 종목이 바뀌면 그 종목에 딸린 값을 비운다 (ST-18 · 사용자 결정 Q-7)
 *
 * 목록 선택은 선택 직전 코드와, 코드 칸은 들어올 때의 코드와 나갈 때의 코드를 비교한다.
 * 타이핑 중에는 비교하지 않는다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

/**
 * 완성된 코드(6자리)였다가 달라졌는가. 지우거나 일부만 남긴 경우도 달라진 것으로 본다 —
 * 그대로 두면 다음에 새 코드를 넣을 때 비교할 기준이 없다.
 * 코드가 비어 있다가 처음 들어가면 false다(손으로 먼저 적은 같은 종목의 값일 수 있다).
 */
export function isDifferentStock(prevCode: string, nextCode: string): boolean {
  return /^[0-9A-Z]{6}$/.test(prevCode) && nextCode !== prevCode;
}

/** 비울 값이 실제로 들어 있는가 — 안내를 낼지 정한다 */
export function hasStockLinkedValues(form: StockTransferFormData): boolean {
  const { transferLots: _lots, ...rest } = stockChangeResetPatch(form);
  const isBlank = (v: unknown) => !v || v === "0" || (Array.isArray(v) && v.length === 0);
  return (
    (form.transferLots ?? []).some((lot) => !!lot.transferStdPricePerShare) ||
    Object.keys(rest).some((key) => !isBlank(form[key as keyof StockTransferFormData]))
  );
}

/** 종목에 딸린 값을 초깃값으로 되돌리는 patch — 단가·수량·날짜·취득원인 같은 거래 사실은 두고 간다 */
export function stockChangeResetPatch(
  form: Pick<StockTransferFormData, "transferLots">,
): Partial<StockTransferFormData> {
  return {
    // 기준시가 — 양도일·취득일 이전 1개월, 상장일 이후 1개월
    transferPriceDates: [],
    transferPriceClosing: [],
    transferDatePriceAvg1Month: "",
    acquisitionPriceDates: [],
    acquisitionPriceClosing: [],
    acquisitionDatePriceAvg1Month: "",
    listingDate: "",
    listingPriceDates: [],
    listingPriceClosing: [],
    listingDatePriceAvg1Month: "",
    listingPriceHasIncrease: false,
    listingPriceIncreaseDate: "",
    transferLots: (form.transferLots ?? []).map((lot) => ({ ...lot, transferStdPricePerShare: "" })),
    donorAcquisitionStdPrice: "",
    // 대주주 판정 재료와 그 결과
    totalIssuedShares: "",
    selfMarketCap: "",
    selfOwnedShares: "",
    selfShareRatio: "",
    combinedMarketCap: "",
    combinedOwnedShares: "",
    combinedShareRatio: "",
    lentSharesCount: "0",
    pefIndirectSharesCount: "0",
    isMajorShareholder: false,
    // 옛 종목의 거래정지 상태 — 남으면 새 종목의 조회가 잠긴다
    kiwoomTradingHalt: false,
    kiwoomLastFetchedAt: "",
  };
}
