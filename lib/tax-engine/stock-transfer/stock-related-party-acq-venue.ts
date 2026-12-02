/**
 * 주식 양도세 — 특수관계인 가격 조정(영 §163⑩) **취득 거래 장소** 값 목록 (단일 소스)
 *
 * 법령: 상속세 및 증여세법 시행령 §26①2호(시행 2026.10.1., MST 290845) — 거래소 상장주식 중
 *  - 가목: 증권시장에서 거래된 것(영 §33②1호에 따른 시간외시장에서 거래된 것은 제외) → §35 대상이 아니다
 *  - 나목: 다자간매매체결회사를 통해 거래된 것으로서 같은 항 1호·2호의 매매가격 결정방법 또는 당일 종가로 거래된 것 → §35 대상이 아니다
 * 그래서 취득한 상장주식은 «정규장 / 시간외시장 / 다자간매매체결회사 / 증권시장 밖(장외)»로 나누어 묻는다.
 *
 * 양도 거래 장소(`isOnMarketTransaction`)와 별개의 입력이다 — 취득과 양도는 서로 다른 거래이고 장소가 다를 수 있다.
 * 상장 3시장(코스피·코스닥·코넥스)의 취득측 상대방을 고른 경우에만 묻는다. 비상장·기타자산은 묻지 않는다.
 */
export const STOCK_ACQ_VENUES = ["regular", "after_hours", "ats", "otc"] as const;

export type StockAcqVenue = (typeof STOCK_ACQ_VENUES)[number];

/** 상장 3시장(코스피·코스닥·코넥스)인가 — 상증령 §26①2호의 «거래소에 상장되어 있는 법인의 주식등» 판정에 쓴다 */
export function isListedStockMarketType(marketType: unknown): boolean {
  return marketType === "kospi" || marketType === "kosdaq" || marketType === "konex";
}
