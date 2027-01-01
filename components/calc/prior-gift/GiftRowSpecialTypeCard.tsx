"use client";

/**
 * GiftRowSpecialTypeCard — 사전증여 행 「§30 조특법 과세특례 여부」 카드 (800줄 정책 분리 · GiftRowEditor)
 *
 * 증여세 모드(showGiftPhaseA): 기존 §47 합산 제외, 특례 스트림 분리 안내.
 * 상속세 모드(showSpecialType): §30의5⑨·§30의6⑤ — 기간 무관 가산 안내.
 * 값 반영(특례 구분 변경 시 기납부 증여세 재계산·특례 세액 칸 수동 수정)은 GiftRowEditor 핸들러가 맡는다.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { GiftRowSpecialNotices } from "@/components/calc/prior-gift/GiftRowSpecialNotices";
import type { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { startupTaxCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { specialCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { priorFamilyBusinessYearsApplies } from "@/lib/calc/special-treatment-era-rule";
import { priorFamilyBusinessYearsHint } from "@/lib/calc/special-treatment-era-rule";
import { priorStartupNewHiresApplies } from "@/lib/calc/special-treatment-era-rule";
import { priorStartupNewHiresHint } from "@/lib/calc/special-treatment-era-rule";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { priorGiftTaxFieldValue } from "@/components/calc/prior-gift/meta";

export type PriorGiftSpecialTypeOption = "none" | "startup" | "family_business";

export function GiftRowSpecialTypeCard({
  gift,
  index,
  heirs,
  showGiftPhaseA,
  showSpecialType,
  specialDirectTaxReason,
  pre2020OtherDoneeNotice,
  displayGiftTaxPaid,
  deathDate,
  onTypeChange,
  onSpecialTaxChange,
  onSpecialTaxBlur,
  onFamilyBusinessYearsChange,
  onStartupNewHiresChange,
}: {
  gift: PriorGift;
  index: number;
  heirs?: Heir[];
  showGiftPhaseA: boolean;
  showSpecialType: boolean;
  specialDirectTaxReason: ReturnType<typeof specialPriorGiftDirectTaxReason>;
  pre2020OtherDoneeNotice: string | null;
  /** 상속세 모드 특례 행 세액 칸 표시값 */
  displayGiftTaxPaid: number;
  /** 상속세 모드 — 상속개시일(특례 조항 항 번호 연혁, 비면 현행) */
  deathDate?: string;
  onTypeChange: (v: PriorGiftSpecialTypeOption) => void;
  onSpecialTaxChange: (v: string) => void;
  onSpecialTaxBlur?: () => void;
  /** 2023.1.1. 이후 가업승계 행 영위기간 칸 — 빈칸이면 undefined(한도 검사는 10년 기준) */
  onFamilyBusinessYearsChange: (years: number | undefined) => void;
  /** 2016.1.1. 이후 창업자금 행 신규 고용 토글 — 꺼지면 undefined(한도 검사는 낮은 한도) */
  onStartupNewHiresChange: (on: true | undefined) => void;
}) {
  return (
    <ToneCard tone="emerald" sectionNum="§30" title="이 사전증여의 조특법 과세특례 여부" bodyClassName="space-y-2">
      <RadioCardGroup<PriorGiftSpecialTypeOption>
        name={`priorGiftSpecialType-${index}`}
        tone="emerald"
        layout="inline"
        value={gift.specialTreatmentType ?? "none"}
        onChange={onTypeChange}
        options={[
          { value: "none", label: "일반 증여" },
          { value: "startup", label: "창업자금 §30의5" },
          { value: "family_business", label: "가업승계 §30의6" },
        ]}
      />
      <GiftRowSpecialNotices
        gift={gift}
        heirs={heirs}
        showGiftPhaseA={showGiftPhaseA}
        showSpecialType={showSpecialType}
        specialDirectTaxReason={specialDirectTaxReason}
        pre2020OtherDoneeNotice={pre2020OtherDoneeNotice}
        deathDate={deathDate}
      />
      {/* 부모 가업 영위기간 (§30의6① 각 호) — 2023.1.1. 이후 가업승계 행. 한도 검사(⑧·⑫ checkSpecialTreatmentLimitRule)만 읽는다 */}
      {priorFamilyBusinessYearsApplies(gift.specialTreatmentType, gift.giftDate) && (
        <FieldCard label="부모 가업 영위기간 (그 증여일 기준)" hint={priorFamilyBusinessYearsHint(gift.giftDate)}>
          <DecimalInput
            value={gift.familyBusinessYears !== undefined ? String(gift.familyBusinessYears) : ""}
            onChange={(v) => {
              // 완성된 햇수(정수) — 소수점 아래는 받지 않는다(한도 구간은 10·20·30년 경계)
              const whole = v.split(".")[0].slice(0, 3);
              onFamilyBusinessYearsChange(whole === "" ? undefined : Number(whole));
            }}
            placeholder="영위 기간 입력"
            unit="년"
            data-testid={`prior-gift-family-business-years-${index}`}
          />
        </FieldCard>
      )}
      {/* 10명 이상 신규 고용 (§30의5① 괄호) — 2016.1.1. 이후 창업자금 행. 한도 검사(⑧·⑫ checkSpecialTreatmentLimitRule)만 읽는다 */}
      {priorStartupNewHiresApplies(gift.specialTreatmentType, gift.giftDate) && (
        <ToggleCard
          tone="emerald"
          title="창업을 통하여 10명 이상 신규 고용 (그 증여 기준)"
          description={priorStartupNewHiresHint(gift.giftDate)}
          checked={gift.startupNewHiresAtLeast10 === true}
          onCheckedChange={(v) => onStartupNewHiresChange(v ? true : undefined)}
          data-testid={`prior-gift-startup-new-hires-${index}`}
        />
      )}
      {/* 기납부 특례세액 — 특례 타입 선택 시 노출 (증여세 모드: §30의5①후단 차감 / 상속세 모드: §30의5⑩ 공제 분자) */}
      {gift.specialTreatmentType && (
        <CurrencyInput
          label={
            showGiftPhaseA
              ? "그 회차에 납부한 특례세액 (기납부 특례세액 차감용)"
              : `기납부 증여세 (${startupTaxCreditCitation(deathDate)} — 자동·수정 가능)`
          }
          value={
            showGiftPhaseA
              ? (gift.priorSpecialTaxPaid && gift.priorSpecialTaxPaid > 0
                  ? String(gift.priorSpecialTaxPaid)
                  : "")
              : priorGiftTaxFieldValue(gift, displayGiftTaxPaid)
          }
          onChange={onSpecialTaxChange}
          onBlur={onSpecialTaxBlur}
          hint={
            showGiftPhaseA
              ? `과거 특례분을 합산할 때 그 회차에 낸 특례 증여세 — 합산한 특례 산출세액에서 뺍니다(${GIFT.PRIOR_TAX_CREDIT} 납부세액공제 — ${GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA} 한도 안, 음수면 0).`
              : `${specialCreditCitation(deathDate)} — 증여 당시의 창업자금·가업승계 증여세 산출세액 (안분 없이 남은 상속세 산출세액까지 공제, 초과환급 없음). 기납부 증여세 란에서 입력한 값과 동일합니다.`
          }
        />
      )}
    </ToneCard>
  );
}
