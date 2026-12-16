"use client";

/**
 * 종부세 주택 카드 — 세율 적용 주택 수 제외 (시행령 §4의3③3호 다목·바목 · 집행기준 9-4의3-7 ④⑦⑧)
 *
 * 유형(`rateCountExclusionType`)은 엔진이 세율 주택 수에서 빼는 데 쓰고, 나머지 칸은 ⑧·Zod가
 * `rateCountExclusionIssue`로 요건을 판정하는 데만 쓴다. 계산기가 확인할 수 없는 법정 요건은 유형별 확인 칸 하나로 받는다.
 * 개인·법인 공통(령 §4의3③은 §9①·② 주택 수). 합산배제 신청 주택에는 보이지 않는다(부모가 게이트).
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import type { RateCountExclusionType } from "@/lib/tax-engine/types/comprehensive.types";

type Kind = Exclude<RateCountExclusionType, "none">;

const OPTIONS: { value: Kind; label: string; description: string }[] = [
  { value: "small_new_build", label: "소형 신축주택 (바목1)", description: "2024.1.10.~2027.12.31. 취득·준공 · 전용 60㎡ 이하 · 취득가액 6억(수도권 밖 3억) 이하 · 아파트 아님 — 2024 귀속부터" },
  { value: "unsold_after_completion", label: "준공 후 미분양주택 (바목2)", description: "2024.1.10.~2027.12.31. 취득 · 전용 85㎡ 이하 · 취득가액 6억(2026.2.27. 이후 취득 7억) 이하 · 수도권 밖 — 2024 귀속부터" },
  { value: "population_decline", label: "인구감소지역 주택 (바목3)", description: "2026.1.1. 이후 취득 · 기준시가·공시가격 4억(수도권 밖 9억) 이하 — 2026 귀속부터" },
  { value: "population_interest", label: "인구감소관심지역 주택 (바목4)", description: "2026.1.1. 이후 취득 · 수도권 밖 · 기준시가·공시가격 4억 이하 — 2026 귀속부터" },
  { value: "unlicensed_land", label: "무허가 주택의 부속토지 (다목)", description: "권원 없는 사람이 허가·신고 없이 지어 쓰는 주택의 부속토지 — 2022 귀속부터" },
];

/** 계산기가 확인할 수 없는 법정 요건 — 확인 칸 문구 */
const DECLARE_TEXT: Record<Kind, string> = {
  small_new_build:
    "아파트가 아닙니다(도시형 생활주택인 아파트는 해당). 주택법상 사업주체·분양사업자(또는 공사대금으로 받은 시공자)에게서 최초로 매매계약을 맺었고, 계약 전에 다른 사람이 입주한 적이 없습니다 (시행규칙 §4의8①).",
  unsold_after_completion:
    "사업주체·분양사업자 등에게서 최초로 계약했고, 사용검사·사용승인일까지 분양계약이 안 돼 선착순으로 공급된 주택으로 시장·군수·구청장의 준공 후 미분양 확인을 받았습니다 (시행규칙 §4의8②).",
  population_decline:
    "취득 당시 인구감소지역에 있었고(접경지역이 아닌 수도권, 광역시의 구 지역은 제외), 취득 전에 보유한 주택과 같은 시·군·구가 아닙니다.",
  population_interest:
    "취득 당시 인구감소관심지역(수도권 밖, 광역시의 구 지역 제외)에 있었고, 취득 전에 보유한 주택과 같은 시·군·구가 아닙니다.",
  unlicensed_land:
    "토지 소유권·지상권 등 사용 권원이 없는 사람이 건축법 등에 따른 허가·신고 없이 지어 쓰는 주택의 부속토지입니다.",
};

const CLEARED: Partial<PropertyEntry> = {
  rateCountExclusionType: "none",
  rateCountAcquisitionDate: "",
  rateCountAcquisitionPrice: "",
  rateCountCompletionDate: "",
  rateCountAcquisitionStdPrice: "",
  rateCountDeclared: false,
};

export function RateCountExclusionCard({
  property,
  onUpdate,
}: {
  property: PropertyEntry;
  onUpdate: (patch: Partial<PropertyEntry>) => void;
}) {
  const kind = (property.rateCountExclusionType ?? "none") as RateCountExclusionType;
  const active = kind !== "none";
  const isNew = kind === "small_new_build" || kind === "unsold_after_completion";
  const isDecline = kind === "population_decline" || kind === "population_interest";

  return (
    <ToggleCard
      tone="amber"
      title="세율 적용 주택 수 제외"
      description="소형 신축 · 준공 후 미분양 · 인구감소지역 주택 · 무허가 주택의 부속토지 — 세율(중과) 주택 수에서만 뺍니다"
      trailing={<LawArticleModal legalBasis="종합부동산세법 시행령 §4의3 ③" label="령 §4의3③" />}
      checked={active}
      onCheckedChange={(v) => onUpdate(v ? { ...CLEARED, rateCountExclusionType: "small_new_build" } : CLEARED)}
    >
      <RadioCardGroup<Kind>
        name={`rate-count-${property.id}`}
        tone="amber"
        layout="stack"
        value={active ? (kind as Kind) : ""}
        onChange={(v) => onUpdate({ ...CLEARED, rateCountExclusionType: v })}
        options={OPTIONS.map((o) => ({ ...o, testId: `rate-count-${o.value}-${property.id}` }))}
      />

      {(isNew || isDecline) && (
        <div className="space-y-1.5" data-testid={`rate-count-acq-date-${property.id}`}>
          <label className="block text-sm font-medium">취득일</label>
          <DateInput
            value={property.rateCountAcquisitionDate}
            onChange={(v) => onUpdate({ rateCountAcquisitionDate: v })}
          />
        </div>
      )}

      {isNew && (
        <div className="space-y-1.5" data-testid={`rate-count-acq-price-${property.id}`}>
          <label className="block text-sm font-medium">취득가액</label>
          <CurrencyInput
            label="취득가액"
            hideLabel
            value={property.rateCountAcquisitionPrice}
            onChange={(v) => onUpdate({ rateCountAcquisitionPrice: v })}
          />
          <p className="text-xs text-muted-foreground">
            전용면적은 이 주택의 「전용면적」 칸 값으로 판정합니다 ({kind === "small_new_build" ? "60" : "85"}㎡ 이하).
          </p>
        </div>
      )}

      {kind === "small_new_build" && (
        <div className="space-y-1.5" data-testid={`rate-count-completion-date-${property.id}`}>
          <label className="block text-sm font-medium">준공일</label>
          <DateInput
            value={property.rateCountCompletionDate}
            onChange={(v) => onUpdate({ rateCountCompletionDate: v })}
          />
        </div>
      )}

      {isDecline && (
        <div className="space-y-1.5" data-testid={`rate-count-acq-std-price-${property.id}`}>
          <label className="block text-sm font-medium">취득일 현재 기준시가 합계</label>
          <CurrencyInput
            label="취득일 현재 기준시가 합계"
            hideLabel
            value={property.rateCountAcquisitionStdPrice}
            onChange={(v) => onUpdate({ rateCountAcquisitionStdPrice: v })}
          />
          <p className="text-xs text-muted-foreground">
            주택과 딸린 토지의 소득세법 §99① 기준시가를 합친 금액입니다. 과세기준일 공시가격도 같은 한도 이하여야 합니다.
          </p>
        </div>
      )}

      {active && (
        <ToggleCard
          tone="amber"
          size="sm"
          title="아래 요건을 모두 갖췄습니다"
          description={DECLARE_TEXT[kind as Kind]}
          checked={property.rateCountDeclared === true}
          onCheckedChange={(v) => onUpdate({ rateCountDeclared: v })}
        />
      )}

      <p className="text-xs text-muted-foreground">
        보유현황 신고기간(9.16.~9.30.)에 「세율 적용 시 주택 수 산정 제외 신청서」를 내야 합니다 (령 §4의3④).
      </p>
    </ToggleCard>
  );
}
