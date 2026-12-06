/**
 * 상증령 §50⑧1호 — 같은 필지의 토지·건물을 다른 카드로 입력했을 때의 임대료 환산 경고 (화면 안내 전용).
 *
 * 토지·건물 소유자가 같으면 임대료 환산가액(§61⑤·§50⑦)을 토지·건물 기준시가로 나눠 각각의 평가가액으로 한다.
 * 엔진은 카드마다 그 카드의 월 임대료·보증금으로 환산해 그 카드의 기준시가와 큰 값을 고르므로(applyCollateralFloor),
 * 두 카드에 나눠 넣으면서 기준시가 비율로 나누지 않으면 평가액이 커진다(실측: 토지 3억·건물 1억·환산 5억 →
 * 건물에만 입력 8억 · 토지에만 6억 · 양쪽 전액 10억, 정답 5억).
 *
 * 두 카드가 같은 부동산인지는 소재지(PNU, 없으면 지번)로만 추정한다 — 추정이라 차단·자동 안분은 하지 않고 안내만 한다
 * (자동 안분 fallback 금지). 소재지를 검색하지 않은 카드는 판정하지 않는다.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveValuationMethod } from "@/lib/tax-engine/property-valuation";

type LandOrBuilding = "real_estate_land" | "real_estate_building";

const COUNTERPART: Record<LandOrBuilding, LandOrBuilding> = {
  real_estate_land: "real_estate_building",
  real_estate_building: "real_estate_land",
};

function isLandOrBuilding(category: EstateItem["category"]): category is LandOrBuilding {
  return category === "real_estate_land" || category === "real_estate_building";
}

function normalizedJibun(item: EstateItem): string {
  return (item.estateAddress?.jibun ?? "").replace(/\s+/g, " ").trim();
}

/** 소재지가 같은가 — 둘 다 PNU가 있으면 PNU로, 아니면 둘 다 지번이 있을 때 지번으로 */
function sameParcel(a: EstateItem, b: EstateItem): boolean {
  const pa = a.estateAddress?.pnu;
  const pb = b.estateAddress?.pnu;
  if (pa && pb) return pa === pb;
  const ja = normalizedJibun(a);
  const jb = normalizedJibun(b);
  return ja !== "" && ja === jb;
}

/**
 * `items[index]`와 같은 필지에 있는 상대 카드(토지 ↔ 건물) — 그 묶음 어느 카드에라도 월 임대료가 있을 때만.
 * 해당 없으면 빈 배열.
 */
export function rentalSplitPeerCards(items: EstateItem[], index: number): EstateItem[] {
  const self = items[index];
  if (!self || !isLandOrBuilding(self.category)) return [];
  const counterpart = COUNTERPART[self.category];
  const peers = items.filter((it, i) => i !== index && it.category === counterpart && sameParcel(self, it));
  if (peers.length === 0) return [];
  // 엔진은 보충평가(standard_price) 카드에서만 임대료를 환산한다 — 시가·감정가 카드의 월세는 평가액에 닿지 않는다.
  const hasRent = [self, ...peers].some(
    (it) => (it.monthlyRent ?? 0) > 0 && resolveValuationMethod(it) === "standard_price",
  );
  return hasRent ? peers : [];
}
