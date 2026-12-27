/**
 * 「소득세법 시행규칙」 §72② 후단 — 수용 뒤 **잔존토지 · 잔존주택** 양도 기한 연혁 (개정 없는 확정 역사 데이터. 정적 상수.) · SR1225-140
 *
 * 「… 그 양도일 또는 수용일부터 N년 이내에 양도하는 잔존토지 및 잔존주택(그 부수토지를 포함한다)은 그러하지 아니하다」의 N (KoreanLaw MCP 실독 2026-12-26):
 *
 * | 양도일 | N | 근거 |
 * |---|---|---|
 * | ~ 2013-02-22 | 3년 | 2012.8.18. 시행본(MST 127946) 「3년 이내」 |
 * | 2013-02-23 ~ | 5년 | 기획재정부령 제323호(2013.2.23. 시행 · MST 132807) — 부칙 제2조② 「양도소득에 관한 개정규정은 이 규칙 시행 후 양도하는 분부터」 |
 *
 * 영 §154①2호 후단(`expropriation-remnant-era.ts` — 2013-02-15부터 5년, 그 전 2년)과 연혁이 달라 합치지 않는다.
 * 2013-02-15 ~ 02-22 양도는 영(5년)과 규칙(3년)이 어긋나는 구간이다 — 이 파일은 규칙 문언대로 3년을 쓴다.
 * 「시행 후」는 시행일 당일 양도를 포함하는 것으로 읽었다(`expropriation-remnant-era.ts`와 같은 읽기 · 확인 필요).
 */
export const LAND_SPLIT_SALE_REMNANT_5Y_TRANSFER_START = new Date("2013-02-23");

/** 수용일부터 잔존토지를 양도해야 하는 기한(년) — 양도일 기준. */
export function resolveLandSplitSaleRemnantYears(transferDate: Date): 3 | 5 {
  return transferDate.getTime() >= LAND_SPLIT_SALE_REMNANT_5Y_TRANSFER_START.getTime() ? 5 : 3;
}
