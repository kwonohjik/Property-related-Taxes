/**
 * 이혼 재산분할(§15①6호) — 취득원인을 유상(매매·교환·경매·현물출자)으로 입력해도 무상취득으로 세율을 정한다. 사용자 결정 2026-12-25.
 *
 * 「유상거래」는 「매매 또는 교환 등 취득에 대한 대가를 지급하는 거래」(지방세법 §10의3① — 「이하 이 장에서 같다」)인데, 재산분할은 부부공동재산의
 * 청산이다(대법원 2016두36864 · 유상양도가 아님 96누14401). 영 §28의6②2호도 무상취득 중과의 예외로 §15①6호를 든다. 따라서 표준세율은 §11①2호 3.5%이고
 * 유상거래 주택 세율(§11①8호)·중과(§13의2①)는 적용하지 않는다. 과세표준·취득시기·신고기한은 입력한 취득원인대로 두고 고지한다.
 */
import { isOnerousHousingCause } from "./acquisition-surcharge/transitional-17473";
import { ACQUISITION } from "./legal-codes";

/** §11 부동산만 — 차량·선박 등은 §12 세율이라 원인을 바꾸지 않는다 */
const REAL_ESTATE: ReadonlySet<string> = new Set(["housing", "land", "land_farmland", "building"]);

/** 유상 원인으로 입력된 부동산 재산분할인지 */
export function isOnerousDivorceDivision(propertyType: string, cause: string, specialRateType: string | undefined): boolean {
  return specialRateType === "divorce_division" && REAL_ESTATE.has(propertyType) && isOnerousHousingCause(cause);
}

export const DIVORCE_DIVISION_GRATUITOUS_NOTICE =
  `이혼 재산분할은 대가를 지급하는 유상거래가 아니라 부부공동재산의 청산이라 무상취득(지방세법 §11①2호)으로 보아 세율을 정했습니다 — ` +
  `유상거래 주택 세율과 주택 중과(${ACQUISITION.MULTI_HOUSE_SURCHARGE})는 적용하지 않습니다. ` +
  `무상취득 중과에서도 재산분할은 제외됩니다(${ACQUISITION.GIFT_SURCHARGE_EXCLUSION}②2호). ` +
  `과세표준과 신고기한은 입력한 취득원인을 기준으로 계산했으므로 확인 필요입니다. 취득원인을 「증여」로 바꾸면 무상취득 기준(${ACQUISITION.GRATUITOUS_TAX_BASE})으로 계산합니다.`;
