/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 결과 고지 문구 단일 소스 (부동산 route·주식 엔진 공용)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §4.5
 * 세액에 영향이 없는 «확인 필요» 고지다. 두 도메인이 같은 문구를 쓰도록 한 곳에 둔다.
 */
import { RELATED_PARTY_PRICE } from "./legal-codes/related-party-price";
import type { RelatedPartyPriceAdjustment } from "./related-party-price-adjustment";

export const RELATED_PARTY_SALE_GIFT_TAX_NOTICE = `양도자가 증여재산가액으로 과세받는지는 별도로 확인이 필요합니다 — 이 계산은 ${RELATED_PARTY_PRICE.SEC96_3_CLAUSE2}에 따라 증여재산가액을 양도가액에서 뺀 것입니다`;

export const UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE = `법인세법상 배당·기타소득 처분 여부를 모름 — ${RELATED_PARTY_PRICE.SEC96_3_CLAUSE2_NA}(영 §161의3) 처분금액 차감은 반영하지 않음, 확인 필요`;

export const RELATED_PARTY_REVERSE_DIRECTION_NOTICE =
  "특수관계인과의 저가양도·고가양수는 소득세법 §101①(부당행위계산) 영역이라 이 계산에 자동 반영하지 않았습니다 — 확인이 필요합니다";

/**
 * 결과 `warnings`에 덧붙일 확인 필요 고지 — 양도측 → 취득측 순서, 접두 `[양도측]`·`[취득측]`.
 * 양도측 §96③2호 적용 시 증여세 확인 고지, 반대 방향이면 §101① 고지(접두 없음).
 */
export function buildRelatedPartyWarnings(echo: {
  sale?: RelatedPartyPriceAdjustment;
  purchase?: RelatedPartyPriceAdjustment;
}): string[] {
  const warnings: string[] = [];
  for (const [label, r] of [["양도측", echo.sale], ["취득측", echo.purchase]] as const) {
    if (!r) continue;
    if (r.needsConfirmation && r.message) warnings.push(`[${label}] ${r.message}`);
    if (r.reverseDirectionNotice) warnings.push(RELATED_PARTY_REVERSE_DIRECTION_NOTICE);
  }
  if (echo.sale?.basis === "96_3_2_ga") warnings.push(RELATED_PARTY_SALE_GIFT_TAX_NOTICE);
  return warnings;
}
