"use client";

/**
 * §41의3④(§41의5② 준용) 정산 방식 고지 — V-13 0단계(세액 변화 없음).
 *
 * 법 §41의3④·기획재정부 조세정책과-1826(2024.9.25.)·조심2025중2185(2026.1.14.)는 상장이익을
 * 「당초 증여세 과세가액에 가산하여」 정산하고 기납부세액을 뺀다. 앱은 상장이익만 떼어
 * §55①3호(3천만원 공제)로 따로 과세한다 — 가산 후 공제·기납부·§69 산식이 원문으로 확인되지 않아
 * 정산 계산(1단계)은 보류 중이다(`docs/02-design/features/gift-listing-gain-settlement-aggregation.plan.md` §3·§5).
 *
 * 계산기는 당초 증여 여부를 모르므로 문구 자체를 조건부로 쓴다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 증여세 마법사 항목 중 증여이익 계산기의 상장·합병상장이익에서 이관된 것이 있는가 — 옛 이력(출처 없음)은 false. */
export function hasListingGainTransferredItem(items: readonly EstateItem[]): boolean {
  return items.some((it) => it.deemedSource?.type === "listing_gain");
}

export function ListingSettlementAggregationNotice() {
  return (
    <div data-testid="listing-settlement-notice">
      <ToneCard
        tone="amber"
        title="상장이익 정산 — 확인 필요"
        titleExtra={<LawArticleModal legalBasis={GIFT.LISTING_GAIN_SETTLEMENT} />}
      >
        <p className="text-xs">
          당초 증여받은 주식(또는 주식 취득 자금)이 있으면, 상장이익은 그 당초 증여세 과세가액에 더해 다시 계산하고
          이미 낸 증여세를 빼서 정산합니다({GIFT.LISTING_GAIN_SETTLEMENT} — 합병상장이익은 {GIFT.MERGER_LISTING_GAIN_SETTLEMENT}가
          준용, 기획재정부 조세정책과-1826, 조심2025중2185). 이 계산은 상장이익만 따로 3천만원을 빼고 과세하므로 그
          경우 실제 세액보다 적게 나올 수 있습니다.
        </p>
      </ToneCard>
    </div>
  );
}
