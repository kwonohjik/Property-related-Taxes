"use client";

/**
 * StockMaxShareholderPremiumToggle — §63③ 최대주주 등 할증평가 입력 (item 수준 키).
 *
 * 상장주식(ListedStockBesshiAttributesSection)과 비상장 간편평가(UnlistedStockSimpleFields)가 같은 키
 * (isMaxShareholder·companySize·premiumExclusionReason·section53_8_2)와 같은 화면을 쓴다(U-26 — 상장에서 분리).
 * 엔진: 상장 resolveListedPremiumRate · 간편평가 evaluateUnlistedSimpleStock(V2와 같은 calcMaxShareholderPremium).
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ListedCompanySize } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ListedPremiumExclusionReason } from "@/lib/tax-engine/types/inheritance-gift.types";
import { STOCK_PREMIUM_EXCLUSION_LABELS } from "@/lib/tax-engine/data/stock-premium-exclusion-labels";
import { Section53_8_2Fields } from "@/components/calc/inheritance/shared/Section53_8_2Fields";

const COMPANY_SIZE_OPTIONS: Array<{
  value: ListedCompanySize;
  label: string;
  description: string;
}> = [
  { value: "small", label: "중소기업", description: "§53⑧9호 할증 배제" },
  { value: "medium", label: "중견기업", description: "§53⑧9호 할증 배제 — 2023.1.1. 이후 상속·증여분부터(그 전은 20% 가산)" },
  { value: "large", label: "대기업", description: "할증 20% 적용 가능" },
];

const PREMIUM_EXCLUSION_OPTIONS: Array<{
  value: ListedPremiumExclusionReason;
  label: string;
}> = (
  Object.keys(STOCK_PREMIUM_EXCLUSION_LABELS) as ListedPremiumExclusionReason[]
).map((k) => ({ value: k, label: STOCK_PREMIUM_EXCLUSION_LABELS[k] }));

interface Props {
  item: EstateItem;
  set: (patch: Partial<EstateItem>) => void;
  /** 계산 세목 — §53⑧2호 transferType 초기값 seed */
  taxKind?: "inheritance" | "gift";
}

export function StockMaxShareholderPremiumToggle({ item, set, taxKind }: Props) {
  // §63③ 할증 — isMaxShareholder true 일 때 ON
  const isMaxShareholder = item.isMaxShareholder ?? false;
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
              { companySize: item.companySize ?? ("small" as ListedCompanySize) }
            : {
                companySize: undefined,
                premiumExclusionReason: undefined,
                section53_8_2: undefined,
              }),
        });
      }}
      title="§63③ 최대주주 등 할증평가 (×120%)"
      description="최대주주 보유 주식 — 대기업은 20% 가산, 중소·중견(중견은 2023.1.1. 이후 상속·증여분)·9사유 배제 시 0%"
    >
      <div className="space-y-3">
        <FieldCard label="기업 규모 (§53④)">
          <RadioCardGroup
            lawLinks="상증법"
            layout="inline"
            name={`company-size-${item.id}`}
            value={item.companySize ?? "small"}
            onChange={(v) => set({ companySize: v as ListedCompanySize })}
            options={COMPANY_SIZE_OPTIONS}
            tone="emerald"
          />
        </FieldCard>
        <FieldCard label="배제 사유 (§53⑧ — 해당 시)">
          <select
            value={item.premiumExclusionReason ?? "none"}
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
            {PREMIUM_EXCLUSION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FieldCard>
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
