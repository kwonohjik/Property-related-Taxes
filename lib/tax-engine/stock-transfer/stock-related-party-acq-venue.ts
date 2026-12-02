import { isBefore } from "@/lib/tax-engine/utc-date";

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
/**
 * 나목(다자간매매체결회사 거래 제외)은 상증령 제36131호(2026.2.27. 공포·시행, MST 277615→290845 비교 실독 2026-12-02)로 신설됐고
 * 부칙 제6조는 «이 영 시행 이후 양수 또는 양도하는 경우부터» 적용한다고 정한다. 그 전 취득은 나목이 없어
 * 다자간매매체결회사 거래는 «증권시장에서 거래된 것»이 아니므로 가목 제외 대상이 아니다(장외와 같다).
 * 시간외시장은 영 §33②1호가 재정경제부령에 위임하고, 상증칙 §10의6이 «시간외대량매매 방법(당일 종가 매매 제외)»으로 정한다.
 */
export const STOCK_ATS_CLAUSE_NA_EFFECTIVE_FROM = new Date("2026-02-27");

/** 취득일에 나목(다자간매매체결회사 거래 제외)이 적용되는가 — 취득일을 모르면 적용되는 쪽(확인 필요 차단)으로 본다 */
export function isAtsClauseNaApplicable(acquisitionDate: Date | null): boolean {
  return acquisitionDate === null || !isBefore(acquisitionDate, STOCK_ATS_CLAUSE_NA_EFFECTIVE_FROM);
}

export const STOCK_ACQ_VENUES = ["regular", "after_hours", "ats", "otc"] as const;

export type StockAcqVenue = (typeof STOCK_ACQ_VENUES)[number];

/** 상장 3시장(코스피·코스닥·코넥스)인가 — 상증령 §26①2호의 «거래소에 상장되어 있는 법인의 주식등» 판정에 쓴다 */
export function isListedStockMarketType(marketType: unknown): boolean {
  return marketType === "kospi" || marketType === "kosdaq" || marketType === "konex";
}
