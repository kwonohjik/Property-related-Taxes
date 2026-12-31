"use client";

/**
 * 종부세 주택 카드 — 조특법 1세대 1주택 의제 2종의 요건 칸 (§71의2② 인구감소지역 · §98의9② 준공후미분양)
 *
 * 요건은 ⑧·Zod가 `specialActHouseIssue`로 판정한다. 계산기가 확인할 수 없는 법정 요건은 확인 칸 하나로 받는다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { isSpecialActHouse, type SpecialActRegion } from "@/lib/tax-engine/comprehensive-special-act-house";
import type { SpecialActHouseType } from "@/lib/tax-engine/types/comprehensive-deemed-house.types";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

/** 의제 카드를 끄거나 유형을 바꿀 때 비우는 값 */
export const CLEARED_SPECIAL_ACT: Partial<PropertyEntry> = {
  specialActAcquisitionDate: "",
  specialActAcquisitionPrice: "",
  specialActAcquisitionStdPrice: "",
  specialActRegion: "",
  specialActDeclared: false,
};

const DECLARE_TEXT: Record<SpecialActHouseType, string> = {
  population_decline_71_2:
    "1주택을 보유한 상태에서 이 주택 1채를 취득했습니다. 취득 당시 위에서 고른 지역에 있었고(접경지역이 아닌 수도권, 광역시의 구 지역은 제외), 취득 전에 보유한 주택과 같은 시·군·구가 아닙니다 (조세특례제한법 시행령 §68의2①).",
  unsold_98_9:
    "1주택을 보유한 상태에서 취득했습니다. 사업주체·분양사업자(또는 공사대금으로 받은 시공자)와 최초로 매매계약을 맺었고, 사용검사·사용승인일까지 분양계약이 안 돼 선착순으로 공급된 주택으로 시장·군수·구청장의 준공후미분양주택 확인 날인을 받았습니다 (조세특례제한법 시행령 §98의8①②).",
};

export function SpecialActHouseFields({
  property,
  onUpdate,
}: {
  property: PropertyEntry;
  onUpdate: (patch: Partial<PropertyEntry>) => void;
}) {
  const type = property.section8para4Type;
  if (!isSpecialActHouse(type)) return null;
  const isDecline = type === "population_decline_71_2";

  return (
    <div className="space-y-3" data-testid={`special-act-fields-${property.id}`}>
      {isDecline && (
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">취득 당시 지역</label>
          <RadioCardGroup<SpecialActRegion>
            name={`special-act-region-${property.id}`}
            tone="violet"
            layout="stack"
            value={(property.specialActRegion ?? "") as SpecialActRegion | ""}
            onChange={(v) => onUpdate({ specialActRegion: v })}
            options={[
              {
                value: "decline",
                label: "인구감소지역",
                description: "기준시가·공시가격 9억원 이하(수도권 접경지역과 2025.8.13. 이전 취득분은 4억원)",
                testId: `special-act-region-decline-${property.id}`,
              },
              {
                value: "interest",
                label: "인구감소관심지역",
                description: "수도권 밖 · 2026.1.1. 이후 취득 · 기준시가·공시가격 4억원 이하",
                testId: `special-act-region-interest-${property.id}`,
              },
            ]}
          />
          <p className="text-xs text-muted-foreground">
            2027.1.1. 이후 취득한 그 밖의 비수도권 주택도 법률에 추가됐지만, 소재지·가액을 정할 시행령이 공포되지 않아 아직 계산하지 않습니다.
          </p>
        </div>
      )}

      <div className="space-y-1.5" data-testid={`special-act-acq-date-${property.id}`}>
        <label className="block text-sm font-medium">취득일</label>
        <DateInput
          value={property.specialActAcquisitionDate}
          onChange={(v) => onUpdate({ specialActAcquisitionDate: v })}
        />
      </div>

      {isDecline ? (
        <div className="space-y-1.5" data-testid={`special-act-std-price-${property.id}`}>
          <label className="block text-sm font-medium">취득일 현재 기준시가 합계</label>
          <CurrencyInput
            label="취득일 현재 기준시가 합계"
            hideLabel
            value={property.specialActAcquisitionStdPrice}
            onChange={(v) => onUpdate({ specialActAcquisitionStdPrice: v })}
          />
          <p className="text-xs text-muted-foreground">
            주택과 딸린 토지의 소득세법 §99① 기준시가를 합친 금액입니다. 과세기준일 공시가격도 같은 한도 이하여야 합니다.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5" data-testid={`special-act-price-${property.id}`}>
          <label className="block text-sm font-medium">취득가액</label>
          <CurrencyInput
            label="취득가액"
            hideLabel
            value={property.specialActAcquisitionPrice}
            onChange={(v) => onUpdate({ specialActAcquisitionPrice: v })}
          />
          <p className="text-xs text-muted-foreground">전용면적은 이 주택의 「전용면적」 칸 값으로 판정합니다 (85㎡ 이하).</p>
        </div>
      )}

      <ToggleCard
        tone="violet"
        size="sm"
        title="아래 요건을 모두 갖췄습니다"
        description={DECLARE_TEXT[type]}
        checked={property.specialActDeclared === true}
        onCheckedChange={(v) => onUpdate({ specialActDeclared: v })}
      />
      <p className="text-xs text-muted-foreground">
        해당 연도 9.16.~9.30.에 관할 세무서장에게 신청해야 합니다 ({isDecline ? "조세특례제한법 §71의2③" : "조세특례제한법 §98의9③"}).
      </p>
    </div>
  );
}
