/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 결과 고지 문구 단일 소스 (부동산 route·주식 엔진 공용)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §4.5
 * 세액에 영향이 없는 «확인 필요» 고지다. 두 도메인이 같은 문구를 쓰도록 한 곳에 둔다.
 */
import { RELATED_PARTY_PRICE } from "./legal-codes/related-party-price";
import { GIFT } from "./legal-codes/inheritance-gift";
import type { RelatedPartyPriceAdjustment } from "./related-party-price-adjustment";

export const RELATED_PARTY_SALE_GIFT_TAX_NOTICE = `양도자가 증여재산가액으로 과세받는지는 별도로 확인이 필요합니다 — 이 계산은 ${RELATED_PARTY_PRICE.SEC96_3_CLAUSE2}에 따라 증여재산가액을 양도가액에서 뺀 것입니다`;

export const UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE = `법인세법상 배당·기타소득 처분 여부를 모름 — ${RELATED_PARTY_PRICE.SEC96_3_CLAUSE2_NA}(영 §161의3) 처분금액 차감은 반영하지 않음, 확인 필요`;

export const RELATED_PARTY_REVERSE_DIRECTION_NOTICE =
  "특수관계인과의 저가양도·고가양수는 소득세법 §101①(부당행위계산) 영역이라 이 계산에 자동 반영하지 않았습니다 — 확인이 필요합니다";

/**
 * 상증법 §43② · 상증령 §32의4 1의2호 — §35 저가양수·고가양도 이익은 증여일부터 소급 1년 이내 동일한 거래를 이익별로 합산해
 * 금액기준을 계산한다. 합산한 차액에서 기준금액을 빼는 산식은 해석례·판례가 없다(`docs/review/gift-39/README.md` §35 A안 —
 * 2026-09-29 «대상 없음(대수적 무효)» · 합산 차액 공제안 B 기각, 재개 조건=유권해석). 그래서 계산은 거래 1건 기준이고 확인 필요로만
 * 알린다(사용자 결정 2026-12-07 «문구 고쳐 고지» — 결과가 바뀐다고 단정하지 않는다). 세액에 영향 없음.
 * 사용처: 가격 조정(`buildRelatedPartyWarnings`) · 증여의제 §35(`gift-deemed/bargain-transfer.ts`).
 */
export function relatedPartyAnnualAggregationNotice(side: "sale" | "purchase"): string {
  const kind = side === "sale" ? "고가양도" : "저가양수";
  return `1년 안에 같은 유형(${kind}) 거래가 더 있으면 ${GIFT.DUP_EXCLUSION_ANNUAL} 합산 대상입니다. 합산한 차액에서 기준금액을 빼는 계산 방법을 정한 해석례가 없어 이 계산은 거래 1건 기준입니다 — 확인이 필요합니다`;
}

/** §35 증여재산가액을 실제로 계산한 쪽인가 — 적용(§96③2호 가목·영 §163⑩1호)했거나 §35 금액기준 미달로 조정하지 않은 경우 */
function usedSection35(r: RelatedPartyPriceAdjustment): boolean {
  return r.basis === "96_3_2_ga" || r.basis === "163_10_1" || r.notAppliedCode === "below_threshold";
}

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
    if (usedSection35(r)) warnings.push(`[${label}] ${relatedPartyAnnualAggregationNotice(label === "양도측" ? "sale" : "purchase")}`);
  }
  if (echo.sale?.basis === "96_3_2_ga") warnings.push(RELATED_PARTY_SALE_GIFT_TAX_NOTICE);
  return warnings;
}
