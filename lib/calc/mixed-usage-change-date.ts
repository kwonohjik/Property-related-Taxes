/**
 * SR1225-136 — 겸용주택 상가 → 주택 용도변경일의 필수 · 날짜 범위 규칙(⑧ `transfer-tax-validate-mixed-use-asset.ts` · ⑫ `transfer-tax-schema-mixed-use.ts` 공용).
 *
 * 「소득세법 시행령」 §154⑤ 단서는 주택이 아닌 건물을 주택으로 바꾼 경우 1세대1주택 비과세 보유기간을 주거용으로 사용한 날부터 센다 —
 * 엔진이 이 날로 비과세 · §155① 순서를 판정하므로 비우면 계산하지 않는다(자동 대체값 없음). 주택 → 상가 방향은 이 규칙을 걸지 않는다.
 * 날짜는 `YYYY-MM-DD` 문자열 그대로 비교한다(⑧ 폼 값 · ⑫ 본문 값 모두 같은 꼴).
 */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function commercialToHouseChangeDateIssue(p: {
  direction: string | undefined;
  usageChangeDate: string | undefined;
  /** 건물 취득일(토지 · 건물 취득일이 다르면 건물) */
  acquisitionDate: string | undefined;
  transferDate: string | undefined;
}): string | null {
  if (p.direction !== "commercial_to_house") return null;
  if (!p.usageChangeDate) {
    return "상가를 주택으로 바꾼 날(용도변경일)을 입력하세요 — 1세대1주택 비과세 보유기간은 이 날부터 셉니다(「소득세법 시행령」 제154조 제5항 단서).";
  }
  if (!ISO_DAY.test(p.usageChangeDate)) return "용도변경일 형식이 잘못되었습니다.";
  if (p.acquisitionDate && ISO_DAY.test(p.acquisitionDate) && p.usageChangeDate <= p.acquisitionDate) {
    return `용도변경일은 건물 취득일(${p.acquisitionDate}) 뒤여야 합니다 — 취득 때부터 주택이었으면 용도변경이 아닙니다.`;
  }
  if (p.transferDate && ISO_DAY.test(p.transferDate) && p.usageChangeDate > p.transferDate) {
    return `용도변경일은 양도일(${p.transferDate}) 이전이어야 합니다.`;
  }
  return null;
}
