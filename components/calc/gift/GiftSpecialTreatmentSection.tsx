"use client";

/**
 * GiftSpecialTreatmentSection — 증여세 조특법 과세특례(§30의5 창업자금·§30의6 가업승계) 선택 + 종속 입력
 * (800줄 정책 분리 · GiftCreditChecklist 「조특법 과세특례」 칩이 열면 그린다. 동시증여 추가 건은 중첩 체크리스트가 같은 컴포넌트를 쓴다)
 *
 * 특례 선택 아래 안내는 ⑧·⑫·엔진과 같은 lib/calc 헬퍼 문구 — 막지 않는 안내는 값을 그대로 둔다.
 */

import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SpecialTreatmentAssetSelector } from "@/components/calc/gift/SpecialTreatmentAssetSelector";
import { GiftFamilyBusinessAssetEquivalentSection } from "@/components/calc/gift/GiftFamilyBusinessAssetEquivalentSection";
import { GiftSpecialTreatmentAgeFields } from "@/components/calc/gift/GiftSpecialTreatmentAgeFields";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentDonorNotice } from "@/lib/calc/gift-special-treatment-facts";
import { specialTreatmentExclusionNotice } from "@/lib/calc/gift-special-treatment-facts";
import { startupHasHiringBranch } from "@/lib/calc/special-treatment-era-rule";
import { startupLimitNotice } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessYearsHint } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessMultiDoneeGiftNotice } from "@/lib/calc/special-treatment-era-rule";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

export function GiftSpecialTreatmentSection({
  form,
  set,
  exclusionPriors,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
  /** §30의5⑭·§30의6⑦ 판정용 모든 건의 특례 사전증여 행 합집합(⑧·⑫·엔진과 같은 값) */
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>;
}) {
  const exclusionNotice = specialTreatmentExclusionNotice(form, exclusionPriors);
  // 배제로 본 증여 특례가 서지 않으면 1인 의제 안내(사전증여 가업승계 행 입력)는 해당 없다 — 따르면 ⑧·⑫ 기록 행 공존 차단에 걸린다
  const multiDoneeNotice = exclusionNotice ? null : familyBusinessMultiDoneeGiftNotice(form.specialTreatment, form.giftDate);
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:bg-emerald-950/40">
      <div className="space-y-2">
        <label className="block text-sm font-medium text-emerald-700 dark:text-emerald-300">
          조특법 과세특례 (창업·가업)
        </label>
        <RadioCardGroup<"none" | "startup" | "family_business">
          name="giftSpecialTreatment"
          tone="emerald"
          value={form.specialTreatment === "" ? "none" : form.specialTreatment}
          onChange={(v) => {
            const val = v === "none" ? "" : v;
            // 특례 타입이 바뀔 때 모든 자산의 isSpecialTreatmentAsset을 초기화
            const resetGiftItems = val !== ""
              ? form.giftItems.map((it) => ({ ...it, isSpecialTreatmentAsset: false as boolean | undefined }))
              : form.giftItems.map((it) => ({ ...it, isSpecialTreatmentAsset: undefined as boolean | undefined }));
            const resetStockItems = val !== ""
              ? form.stockItems.map((it) => ({ ...it, isSpecialTreatmentAsset: false as boolean | undefined }))
              : form.stockItems.map((it) => ({ ...it, isSpecialTreatmentAsset: undefined as boolean | undefined }));
            set({
              specialTreatment: val,
              giftItems: resetGiftItems,
              stockItems: resetStockItems,
              ...(val !== "startup" ? { startupInvestmentCompleted: false, startupNewHiresAtLeast10: false } : {}),
              ...(val !== "family_business" ? { familyBusinessYears: "" } : {}),
            });
          }}
          options={[
            { value: "none", label: "해당 없음" },
            { value: "startup", label: "창업자금 증여세 과세특례 (§30의5)" },
            { value: "family_business", label: "가업승계 증여세 과세특례 (§30의6)" },
          ]}
        />
        {/* 신설 전 증여일 + 특례 — ⑧·⑫가 막는 조합을 미리 알린다(값은 그대로 둔다).
            동시증여 추가 건은 호출부가 첫 건 증여일을 넣은 form을 넘긴다(⑧과 같은 날짜) */}
        {specialTreatmentEraMessage(form.specialTreatment, form.giftDate) && (
          <p data-testid="gift-special-before-enactment" className="text-caption text-amber-700 dark:text-amber-400">
            ⚠️ {specialTreatmentEraMessage(form.specialTreatment, form.giftDate)}
          </p>
        )}
        {/* 증여자 요건(조특법 §30의5①·§30의6①) — 막지 않고 엔진이 특례 불성립으로 계산한다(같은 헬퍼 문구) */}
        {specialTreatmentDonorNotice(form) && (
          <p data-testid="gift-special-donor-requirement" className="text-caption text-amber-700 dark:text-amber-400">
            ⚠️ {specialTreatmentDonorNotice(form)}
          </p>
        )}
        {/* 중복 적용 배제(조특법 §30의5⑭·§30의6⑦) — 다른 유형 특례 기록이 있으면 엔진이 일반 증여세로 계산한다(같은 판정) */}
        {exclusionNotice && (
          <p data-testid="gift-special-exclusion" className="text-caption text-amber-700 dark:text-amber-400">
            ⚠️ {exclusionNotice}
          </p>
        )}
        {/* 조특법 §30의6② 2인 이상 1인 의제(2020.1.1. 이후 증여) — 안내만(조특령 §27의6②2호 사전증여 행 경로) */}
        {multiDoneeNotice && (
          <p data-testid="gift-special-fb-multi-donee" className="text-caption text-amber-700 dark:text-amber-400">
            ⚠️ {multiDoneeNotice}
          </p>
        )}
      </div>

      {/* 연령 요건(§30의5①·§30의6①) — 엔진 특례 판정 맨 앞이라 귀속 선택보다 먼저 */}
      <GiftSpecialTreatmentAgeFields form={form} set={set} />

      {/* 특례 귀속 자산 선택 — 자산 1개:자동귀속, N개:멀티선택 */}
      {form.specialTreatment !== "" && (
        <SpecialTreatmentAssetSelector
          specialTreatment={form.specialTreatment as "startup" | "family_business"}
          allItems={[...form.giftItems, ...form.stockItems]}
          valuationDate={form.giftDate}
          onItemChange={(index, isSpecial) => {
            const giftLen = form.giftItems.length;
            if (index < giftLen) {
              const updated = form.giftItems.map((it, i) =>
                i === index ? { ...it, isSpecialTreatmentAsset: isSpecial } : it,
              );
              set({ giftItems: updated });
            } else {
              const stockIdx = index - giftLen;
              const updated = form.stockItems.map((it, i) =>
                i === stockIdx ? { ...it, isSpecialTreatmentAsset: isSpecial } : it,
              );
              set({ stockItems: updated });
            }
          }}
        />
      )}

      {/* U-17 가업자산상당액(조특령 §27의6⑩) — 특례 주식별 법인 총자산·사업무관자산 */}
      {form.specialTreatment === "family_business" && <GiftFamilyBusinessAssetEquivalentSection form={form} set={set} />}

      {/* 창업자금 투자 완료 (§30의5④) — startup 선택 시 */}
      {form.specialTreatment === "startup" && (
        <ToggleCard
          tone="emerald"
          title="창업자금 투자 완료 (§30의5④)"
          description="증여일로부터 2년 이내 창업법인 설립 및 투자 완료 여부. 미완료 시 과세특례 미적용."
          checked={form.startupInvestmentCompleted}
          onCheckedChange={(v) => set({ startupInvestmentCompleted: v })}
        />
      )}

      {/* 10명 이상 신규 고용 (§30의5①) — startup 선택 시. 고용 분기는 2016.1.1. 이후 증여분부터(엔진과 같은 연혁표) —
          그 전 증여일이면 칸 대신 한도 안내만(값은 그대로 두고 엔진도 읽지 않는다) */}
      {form.specialTreatment === "startup" && startupHasHiringBranch(form.giftDate) && (
        <ToggleCard
          tone="emerald"
          title="창업을 통하여 10명 이상 신규 고용 (§30의5①)"
          description={startupLimitNotice(form.giftDate)}
          checked={form.startupNewHiresAtLeast10}
          onCheckedChange={(v) => set({ startupNewHiresAtLeast10: v })}
        />
      )}
      {form.specialTreatment === "startup" && !startupHasHiringBranch(form.giftDate) && (
        <p data-testid="gift-startup-limit-era" className="text-caption text-muted-foreground">
          {startupLimitNotice(form.giftDate)}
        </p>
      )}

      {/* 가업 영위기간 (§30의6①) — family_business 선택 시 */}
      {form.specialTreatment === "family_business" && (
        <FieldCard
          label="부모 가업 영위기간 (§30의6①)"
          hint={familyBusinessYearsHint(form.giftDate)}
        >
          <DecimalInput
            value={form.familyBusinessYears}
            onChange={(v) => set({ familyBusinessYears: v })}
            placeholder="영위 기간 입력"
            unit="년"
          />
        </FieldCard>
      )}
    </div>
  );
}
