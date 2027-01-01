"use client";

/**
 * StockMaxShareholderPremiumToggle — §63③ 최대주주 등 할증평가 입력 (item 수준 키).
 *
 * 상장주식(ListedStockBesshiAttributesSection)과 비상장 간편평가(UnlistedStockSimpleFields)가 같은 키
 * (isMaxShareholder·companySize·isMaxShareholderOver50·premiumExclusionReason·section53_8_2)와 같은 화면을 쓴다(U-26 — 상장에서 분리).
 * 엔진: 상장 resolveListedPremiumRate · 간편평가 evaluateUnlistedSimpleStock(V2와 같은 calcMaxShareholderPremium).
 *
 * 평가기준일(`valuationDate` — 상속개시일·증여일)별 노출은 엔진 era 모듈 술어를 그대로 쓴다(⑧·⑫와 같은 술어 — 3중 일치):
 *   기업 규모 칸 = isCompanySizeRelevant(2003.1.1.~) · 배제 사유 선택지 = premiumReasonScope · 50% 초과 칸 = isOver50InputRequired.
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ListedCompanySize } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ListedPremiumExclusionReason } from "@/lib/tax-engine/types/inheritance-gift.types";
import { STOCK_PREMIUM_EXCLUSION_LABELS } from "@/lib/tax-engine/data/stock-premium-exclusion-labels";
import { Section53_8_2Fields } from "@/components/calc/inheritance/shared/Section53_8_2Fields";
import { MaxShareholderOver50Field } from "@/components/calc/inheritance/shared/MaxShareholderOver50Field";
import { MaxShareholderEraNotice } from "@/components/calc/inheritance/shared/MaxShareholderEraNotice";
import { isOver50InputRequired } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { isCompanySizeRelevant } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { premiumReasonScope } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { isPremiumReasonSelectable } from "@/lib/calc/max-shareholder-premium-display";
import { smallCompanyPremiumDescription } from "@/lib/calc/max-shareholder-premium-display";
import { MEDIUM_COMPANY_PREMIUM_DESCRIPTION } from "@/lib/calc/max-shareholder-premium-display";
import { LARGE_COMPANY_PREMIUM_DESCRIPTION } from "@/lib/calc/max-shareholder-premium-display";
import { toOptionalDate } from "@/lib/api/date-coerce";

/** 평가기준일별 기업 규모 옵션 설명 — 문구는 정식(V2) 규모 라디오와 같은 출처(max-shareholder-premium-display) */
function companySizeOptions(date: Date | undefined): Array<{
  value: ListedCompanySize;
  label: string;
  description: string;
  lawRefs?: [];
}> {
  const small = smallCompanyPremiumDescription(date);
  return [
    // 「구 …」 근거는 현행 조문 팝업으로 열 수 없으므로 배지를 내지 않는다
    { value: "small", label: "중소기업", description: small, ...(small.startsWith("구 ") ? { lawRefs: [] as [] } : {}) },
    { value: "medium", label: "중견기업", description: MEDIUM_COMPANY_PREMIUM_DESCRIPTION },
    { value: "large", label: "대기업", description: LARGE_COMPANY_PREMIUM_DESCRIPTION },
  ];
}

interface Props {
  item: EstateItem;
  set: (patch: Partial<EstateItem>) => void;
  /** 계산 세목 — §53⑧2호 transferType 초기값 seed */
  taxKind?: "inheritance" | "gift";
  /** 평가기준일(상속개시일·증여일, YYYY-MM-DD) — 연혁별 칸 노출. 비면 현행 화면(규모·배제 사유 전체, 50% 칸 없음) */
  valuationDate?: string;
}

export function StockMaxShareholderPremiumToggle({ item, set, taxKind, valuationDate }: Props) {
  // §63③ 할증 — isMaxShareholder true 일 때 ON
  const isMaxShareholder = item.isMaxShareholder ?? false;
  const date = valuationDate || undefined;
  const parsedDate = toOptionalDate(date);
  const sizeRelevant = isCompanySizeRelevant(date);
  const scope = premiumReasonScope(date);
  const showOver50 = isOver50InputRequired(item, date);
  return (
    <ToggleCard
      lawLinks="상증법"
      tone="emerald"
      checked={isMaxShareholder}
      onCheckedChange={(v) => {
        set({
          isMaxShareholder: v || undefined,
          ...(v
            ? // 🔴 IG-050: 아래 라디오가 `item.companySize ?? "small"`로 display fallback을
              // 걸어 **미입력에도 「중소기업」이 선택된 것처럼** 보이는데, ⑧validate는
              // `isMaxShareholder && !companySize`를 하드 차단한다. 라디오를 손대지 않은
              // 사용자는 화면상 입력이 끝났는데 계산이 「기업 규모 입력 필요」로 영구 차단되고,
              // 선택된 것처럼 보이는 옵션을 다시 눌러야만 해소됐다.
              // ⇒ ListedStockBesshiAttributesSection 갑지 토글(「기본값 명시 — store/UI/API 3중 일치」)과
              //    동일 관례로 기본값을 **명시 저장**해 3중을 일치시킨다.
              //    (2003.1.1. 전 평가기준일은 규모 칸을 숨기지만, 날짜를 나중에 바꿔도 같은 함정이 없도록 똑같이 저장한다.)
              { companySize: item.companySize ?? ("small" as ListedCompanySize) }
            : {
                companySize: undefined,
                isMaxShareholderOver50: undefined,
                premiumExclusionReason: undefined,
                section53_8_2: undefined,
              }),
        });
      }}
      title="§63③ 최대주주 등 할증평가"
      description="최대주주 보유 주식 — 평가기준일별 가산율(100분의 10·15·20·30) · 중소·중견기업(연혁별)·배제 사유 해당 시 가산 없음"
    >
      <div className="space-y-3">
        <MaxShareholderEraNotice subject={item} date={date} listed={item.category === "listed_stock"} />
        {sizeRelevant && (
          <FieldCard label="기업 규모 (§53④)">
            <RadioCardGroup
              lawLinks="상증령"
              layout="inline"
              name={`company-size-${item.id}`}
              value={item.companySize ?? "small"}
              onChange={(v) => set({ companySize: v as ListedCompanySize })}
              options={companySizeOptions(parsedDate)}
              tone="emerald"
            />
          </FieldCard>
        )}
        <FieldCard label="배제 사유 (§53⑧ — 해당 시)">
          <select
            value={item.premiumExclusionReason ?? "none"}
            data-testid="stock-premium-exclusion-select"
            onChange={(e) => {
              const next = e.target.value as ListedPremiumExclusionReason;
              // 2호 외로 바뀌면 보조입력 clear (3-state)
              set({
                premiumExclusionReason: next,
                ...(next === "all_sold_within_6m" ? {} : { section53_8_2: undefined }),
              });
            }}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            {(Object.keys(STOCK_PREMIUM_EXCLUSION_LABELS) as ListedPremiumExclusionReason[]).map((k) => (
              <option key={k} value={k} disabled={!isPremiumReasonSelectable(k, scope)}>
                {STOCK_PREMIUM_EXCLUSION_LABELS[k]}
              </option>
            ))}
          </select>
        </FieldCard>
        {showOver50 && (
          <MaxShareholderOver50Field
            value={item.isMaxShareholderOver50}
            onChange={(v) => set({ isMaxShareholderOver50: v })}
            name={`max-shareholder-over50-${item.id}`}
            tone="emerald"
            field="isMaxShareholderOver50"
          />
        )}
        {item.premiumExclusionReason === "all_sold_within_6m" && (
          <Section53_8_2Fields
            value={item.section53_8_2}
            onChange={(v) => set({ section53_8_2: v })}
            idPrefix="premium-53-8-2"
            transferTypeDefault={taxKind}
          />
        )}
      </div>
    </ToggleCard>
  );
}
