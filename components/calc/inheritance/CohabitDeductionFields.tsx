"use client";

/**
 * CohabitDeductionFields — 4단계 동거주택 상속공제(§23의2) 입력: 상속주택가액 · 담보채무 · 직접 입력 · 배율 초과 토지.
 * (Step4Deductions에서 분리 — 800줄 정책)
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { cohabitRateAndCap, deductsCohabitSecuredDebt } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { AutoSuggestBadge } from "./AutoSuggestBadge";
import { CohabitAncillaryLandBlock } from "./CohabitAncillaryLandBlock";
import type { FormSet, FormState } from "./shared";
import type { Step4Autos } from "./steps";

interface Props {
  form: FormState;
  set: FormSet;
  auto: Step4Autos["cohabit"];
}

const autoText = (raw: string, auto: number) => (raw === "" && auto > 0 ? auto.toLocaleString("ko-KR") : raw);

export function CohabitDeductionFields({ form, set, auto }: Props) {
  const { rate, cap } = cohabitRateAndCap(form.deathDate || undefined);
  const max = cap > 0 ? `공제 최대 ${cap / 100_000_000}억` : "2009.1.1. 전 상속은 공제 없음";
  const showDebt =
    deductsCohabitSecuredDebt(form.deathDate || undefined) && (auto.isApplicable || form.cohabitSecuredDebt !== "");
  return (
    <>
      <div className="space-y-2">
        <CurrencyInput
          label={`상속주택가액 (§23의2 · ${max})`}
          value={auto.isApplicable ? autoText(form.cohabitHouseStdPrice, auto.value) : form.cohabitHouseStdPrice}
          onChange={(v) => set({ cohabitHouseStdPrice: v })}
          hint={`자산 카드에서 주택을 '동거주택'으로 체크하면 그 주택의 상속재산 평가액(시가 → 기준시가 순)이 자동 도출됩니다. 공제율 ${Math.round(rate * 100)}%(상속개시일 기준).`}
          placeholder="자산 카드 동거주택 체크 또는 직접 입력"
        />
        <LawArticleModal legalBasis="상속세및증여세법 §23의2" label="§23의2 동거주택 상속공제" />
        <AutoSuggestBadge
          suggestion={auto}
          currentValue={form.cohabitHouseStdPrice}
          onApply={(v) => set({ cohabitHouseStdPrice: v })}
          label="상속주택가액"
        />
      </div>
      {showDebt && (
        <div data-testid="cohabit-secured-debt-field">
          <CurrencyInput
            label="담보된 피상속인의 채무액 (§23의2①)"
            value={autoText(form.cohabitSecuredDebt, auto.securedDebt)}
            onChange={(v) => set({ cohabitSecuredDebt: v })}
            hint="비우면 동거주택 카드의 담보채권액을 뺍니다. 다른 사람의 빚을 위한 담보이면 0을, 다른 재산과 공동담보이면 이 주택 몫만 넣으세요."
          />
        </div>
      )}
      <CurrencyInput
        label={`동거주택공제 직접 입력 (${max})`}
        value={form.cohabitDirectAmount}
        onChange={(v) => set({ cohabitDirectAmount: v })}
        hint="요건 판정 생략 모드 — 입력값 그대로 적용. 상속주택가액 입력보다 우선."
      />
      {/* G4 §23의2① 주택부수토지 면적한도 차감 */}
      <CohabitAncillaryLandBlock
        deathDate={form.deathDate || undefined}
        ancillaryLandArea={form.ancillaryLandArea}
        buildingFootprintArea={form.buildingFootprintArea}
        ancillaryLandRegion={form.ancillaryLandRegion}
        ancillaryLandStdPrice={form.ancillaryLandStdPrice}
        ancillaryBuildingStdPrice={form.ancillaryBuildingStdPrice}
        onChange={(patch) => set(patch)}
      />
    </>
  );
}
