/**
 * 과점주주 주식(소득세법 §94①4호 다목)의 양도시기 법령 상수
 *
 * 법령 본문 실독(KoreanLaw, 2027-01-02): 소득세법 시행령 시행 2027.1.1.
 * 설계서: docs/02-design/features/stock-review-followup-M.design.md §C
 */
export const STOCK_BLOCK_SHAREHOLDER = {
  /** 영 §158②의 경우 양도시기 = 과점주주가 판 주식등이 합계액의 50% 이상이 되는 날 · 양도가액은 실제로 판 날의 가액 */
  TRANSFER_DATE: "소득세법 시행령 §162①10호",
} as const;
