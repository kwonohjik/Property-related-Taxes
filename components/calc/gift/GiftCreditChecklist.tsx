"use client";

/**
 * GiftCreditChecklist — 증여세 Step4(공제·세액공제) 칩 체크리스트
 *
 * 비과세 Step3(ExemptionChecklist) / 상속세 Step4 패턴과 동일하게,
 * 상단 칩 그리드(2그룹)에서 항목을 선택하면 해당 입력란만 펼쳐진다.
 * Step4의 긴 세로 스크롤을 컴팩트화 (gift-tax-form-shared.tsx Step3에서 분리).
 *
 * 정책:
 *  - useEffect → store 미러링 금지 (mirror-pattern): 펼침은 로컬 useState, active는 derive.
 *  - 값/선택 있는 항목은 항상 active(노출) — 입력값 숨김으로 인한 누락 0 (계획서 C1).
 *  - 신고세액공제(§69 기본 ON)는 칩 밖 ToggleCard 상시 노출 (결정 A — 기본공제 누락 방지).
 */

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { clearDifferentDonorFlags } from "@/lib/calc/gift-same-donor-answer";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { FilingPenaltyFraudFields } from "@/components/calc/shared/FilingPenaltyFraudFields";
import { LatePaymentPenaltyFields } from "@/components/calc/shared/LatePaymentPenaltyFields";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { AppraisalFeeSection } from "@/components/calc/deductions/AppraisalFeeSection";
import { SpecialTreatmentAssetSelector } from "@/components/calc/gift/SpecialTreatmentAssetSelector";
import { GiftFamilyBusinessAssetEquivalentSection } from "@/components/calc/gift/GiftFamilyBusinessAssetEquivalentSection";
import { GiftInstallmentSection } from "@/components/calc/gift/GiftInstallmentSection";
import { giftFormSpecialExclusionPriors } from "@/lib/calc/gift-special-treatment-facts";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { GiftSpecialTreatmentAgeFields } from "@/components/calc/gift/GiftSpecialTreatmentAgeFields";
import { resolveValuationMethod } from "@/lib/tax-engine/property-valuation";
import {
  isCreditItemActive,
  visibleCreditItems,
  hasMarriageBirthResidue,
  type GiftCreditKey,
  type GiftCreditGroup,
  type GiftCreditItemMeta,
} from "@/lib/calc/gift-credit-checklist";
import { SpouseBefore2003Field, MarriageBirthBlock } from "@/components/calc/gift/GiftDeductionEraFields";
import { priorUsedClauseHint } from "@/lib/calc/gift-deduction-era-notes";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentDonorNotice } from "@/lib/calc/gift-special-treatment-facts";
import { startupHasHiringBranch } from "@/lib/calc/special-treatment-era-rule";
import { startupLimitNotice } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessYearsHint } from "@/lib/calc/special-treatment-era-rule";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { filingCreditPercent } from "@/lib/tax-engine/credits/filing-credit";
import { jointLiabilityExemptMixed, jointLiabilityStatutorilyExempt } from "@/lib/calc/gift-joint-liability-exempt";

// ────────────────────────────────────────────────────
// 칩 스타일 (정적 매핑 — feedback_tailwind_static_tone_mapping)
// ────────────────────────────────────────────────────

type ChipTone = "sky" | "violet";
const GROUP_TONE: Record<GiftCreditGroup, ChipTone> = {
  deduction: "sky",
  credit_special: "violet",
};

const GROUP_HEADER: Record<ChipTone, string> = {
  sky: "text-sky-700 dark:text-sky-300 font-semibold text-caption uppercase tracking-wide",
  violet: "text-violet-700 dark:text-violet-300 font-semibold text-caption uppercase tracking-wide",
};
const CHIP_ON: Record<ChipTone, string> = {
  sky: "border-sky-300 bg-sky-100/80 text-sky-800 dark:border-sky-700 dark:bg-sky-900/40 dark:text-sky-200",
  violet: "border-violet-300 bg-violet-100/80 text-violet-800 dark:border-violet-700 dark:bg-violet-900/40 dark:text-violet-200",
};
const CHIP_OFF: Record<ChipTone, string> = {
  sky: "border-gray-200 bg-gray-50/80 text-gray-600 dark:border-gray-700 dark:bg-gray-800/30 dark:text-gray-400 hover:border-sky-300 hover:bg-sky-50/60",
  violet: "border-gray-200 bg-gray-50/80 text-gray-600 dark:border-gray-700 dark:bg-gray-800/30 dark:text-gray-400 hover:border-violet-300 hover:bg-violet-50/60",
};
const CHECK_ON: Record<ChipTone, string> = {
  sky: "border-sky-700 bg-sky-700 text-white",
  violet: "border-violet-700 bg-violet-700 text-white",
};

function CreditChip({
  meta,
  active,
  onToggle,
}: {
  meta: GiftCreditItemMeta;
  active: boolean;
  onToggle: () => void;
}) {
  const tone = GROUP_TONE[meta.group];
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      title={active ? `${meta.label} — 클릭하여 접기 (값 보존)` : `${meta.label} — 클릭하여 입력란 열기`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption font-medium cursor-pointer transition-colors",
        active ? CHIP_ON[tone] : CHIP_OFF[tone],
      )}
    >
      <span
        className={cn(
          "flex h-3.5 w-3.5 items-center justify-center rounded border text-micro font-bold shrink-0",
          active ? CHECK_ON[tone] : "border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800",
        )}
      >
        {active && "✓"}
      </span>
      <span>{meta.label}</span>
    </button>
  );
}

// ────────────────────────────────────────────────────
// 메인
// ────────────────────────────────────────────────────

export function GiftCreditChecklist({
  form,
  set,
  hideSimultaneous = false,
  eraFieldsOutside = false,
  specialExclusionPriors,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
  /**
   * 🔴 IG-024: 동시증여 서브카드 안에서 이 체크리스트를 재사용할 때 켠다.
   *
   * 서브폼 타입은 `GiftSubFormState = Omit<FormState, "simultaneousGiftForms">`라 중첩 자체가
   * 계약 위반인데, 호출부의 `as FormState` 캐스트가 그 불일치를 TypeScript에서 가렸다.
   * 중첩으로 입력한 증여 건은 ④ API 변환이 `simultaneousGiftForms: undefined`로 명시적으로
   * 덮어 엔진에 도달하지 못하고(`gift-api`의 `buildGiftTaxInput`), ⑧validate도 최상위 배열만
   * 순회해 경고 한 줄 없이 사라진다 ⇒ 입력 경로 자체를 닫는다.
   */
  hideSimultaneous?: boolean;
  /** 동시증여 추가 건 — 증여일 연혁 칸(부칙 §10 · 시행 전 §53의2 잔존값)은 호출부가 접힘 섹션 밖에 그린다 */
  eraFieldsOutside?: boolean;
  /** 동시증여 추가 건 — §30의5⑭·§30의6⑦ 판정용 모든 건의 특례 사전증여 행 합집합(주 건은 form에서 만든다) */
  specialExclusionPriors?: ReadonlyArray<SpecialExclusionPrior>;
}) {
  const exclusionPriors = specialExclusionPriors ?? giftFormSpecialExclusionPriors(form);
  // 「상증법」§4의2⑥ 단서 — UI와 ④ API 변환이 **같은 술어**를 쓴다(두 진실 회피).
  const jointLiabilityLocked = jointLiabilityStatutorilyExempt(form.giftItems, form.stockItems);
  const jointLiabilityMixed = jointLiabilityExemptMixed(form.giftItems, form.stockItems);
  const [openSet, setOpenSet] = useState<Set<GiftCreditKey>>(new Set());

  const marriageBirthOutside = eraFieldsOutside && hasMarriageBirthResidue(form);
  const items = visibleCreditItems(form).filter((i) => !(marriageBirthOutside && i.key === "marriageBirth"));
  // 관계는 ④처럼 증여자에서 도출한다 — 추가 건은 증여자를 바꿔도 저장된 `donorRelation`이 남는다
  const clauseHint = form.donor
    ? priorUsedClauseHint(form.giftDate, deriveDonorRelation(form.donor, resolveIsMinorDonee(form)))
    : undefined;
  const active = (key: GiftCreditKey) => isCreditItemActive(form, key, openSet);
  const toggle = (key: GiftCreditKey) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const deductionChips = items.filter((i) => i.group === "deduction");
  const creditChips = items.filter((i) => i.group === "credit_special");

  return (
    <div className="space-y-4">
      {/* 칩 패널 (2그룹) */}
      <div className="rounded-lg border border-violet-200/70 bg-violet-50/40 p-3 space-y-3 dark:bg-violet-950/40">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
            공제·세액공제 항목 선택
          </h3>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            해당되는 공제·세액공제 항목을 체크하면 아래에 입력란이 열립니다. (없으면 건너뛰기)
          </p>
        </div>

        {/* 공제 그룹 (sky) */}
        <div className="space-y-1.5">
          <p className={GROUP_HEADER.sky}>
            공제 <span className="font-normal normal-case tracking-normal text-sky-700 dark:text-sky-400">상증법 §53의2·§55</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {deductionChips.map((meta) => (
              <CreditChip key={meta.key} meta={meta} active={active(meta.key)} onToggle={() => toggle(meta.key)} />
            ))}
          </div>
        </div>

        {/* 세액공제·특례·납부 그룹 (violet) */}
        <div className="space-y-1.5 border-t border-violet-100 dark:border-violet-900 pt-2">
          <p className={GROUP_HEADER.violet}>
            세액공제·특례·납부 <span className="font-normal normal-case tracking-normal text-violet-700 dark:text-violet-400">§59·§30의5·6·§70</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {creditChips.map((meta) => (
              <CreditChip key={meta.key} meta={meta} active={active(meta.key)} onToggle={() => toggle(meta.key)} />
            ))}
          </div>
        </div>
      </div>

      {/* 법률 제6780호 부칙 §10 — 필수 입력이라 칩 밖 상시 노출 */}
      {!eraFieldsOutside && <SpouseBefore2003Field form={form} set={set} />}

      {/**
       * 신고 상태 — 칩 밖 상시 노출 (결정 A: 기본공제 누락 방지).
       *
       * 🔴 G-07 B1: 종전 2-state 토글(`isFiledOnTime`)을 **3-state**로 승격했다. 이 하나에서
       * ④가 §69 신고세액공제 축과 §47의2·§47의3 가산세 축을 **둘 다 파생**한다.
       * 상속세 `Step4Deductions.tsx`의 3-state와 같은 축이다.
       */}
      <div className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3 dark:bg-violet-950/40">
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          신고 상태 (상증법 §68① · §69 / 국세기본법 §47의2·§47의3)
        </p>
        <RadioCardGroup
          name="gift-filing-status"
          tone="violet"
          value={form.filingStatus}
          onChange={(v) => {
            const status = v as FormState["filingStatus"];
            set({
              filingStatus: status,
              // 🔑 대상 밖이 되는 칸을 함께 비운다 — 화면에서 사라진 값이 payload 로 새면
              //    가산세 base·감면율이 조용히 움직인다(부동산 G-10과 같은 stale 누출).
              ...(status !== "late"
                ? { lateFilingDate: "", priorAssessmentNotified: false }
                : {}),
              ...(status !== "on_time"
                ? {
                    isUnderReported: false,
                    originalFiledTax: "",
                    underReportExclusion: "" as const,
                    // 🔴 B2 — 과소신고 전용 두 칸도 함께 비운다(화면에서 사라진 값 = 대상 밖)
                    fraudulentPortion: "",
                    corporateAdjustmentByFraud: false,
                  }
                : {}),
            });
          }}
          options={[
            {
              value: "on_time",
              label: "법정기한 내 신고 (정기신고)",
              description: `증여받은 날이 속하는 달의 말일부터 3개월 이내 신고 — 산출세액의 ${filingCreditPercent(form.giftDate)}% 신고세액공제 (상증법 §68①·§69)`,
            },
            {
              value: "late",
              label: "기한후신고 (국세기본법 §45의3)",
              description:
                "법정기한 경과 후 신고 — 신고세액공제 미적용 · 무신고가산세 20% (국세기본법 §47의2①2호), 신고 시기에 따라 §48②2호 감면(2020.1.1. 이후 신고분 1개월 50% · 3개월 30% · 6개월 20% · 그 전 신고분은 종전 표)",
            },
            {
              value: "none",
              label: "무신고",
              description:
                "정기·기한후신고 모두 없음 — 신고세액공제 미적용 · 무신고가산세 20% (국세기본법 §47의2①2호). 기한후신고가 아니므로 §48②2호 감면 대상이 아닙니다.",
            },
          ]}
        />

        {/* ── 기한후신고 — §48②2호 감면 구간 판정 입력 ─────────────── */}
        {form.filingStatus === "late" && (
          <div className="space-y-2">
            <FieldCard
              label="기한후신고일"
              hint="법정신고기한(증여일이 속한 달의 말일 + 3개월)이 지난 후 언제 신고했는지 — 감면율이 갈립니다"
            >
              <DateInput
                value={form.lateFilingDate}
                onChange={(v) => set({ lateFilingDate: v })}
              />
            </FieldCard>
            <ToggleCard
              tone="rose"
              variant="chip"
              title="결정할 것을 미리 알고 신고"
              description="관할 세무서가 결정할 것을 미리 알고 기한후신고서를 제출한 경우 §48②2호 감면이 배제됩니다"
              checked={form.priorAssessmentNotified}
              onCheckedChange={(v) => set({ priorAssessmentNotified: v })}
            />
          </div>
        )}

        {/* ── 정기신고 — 과소신고(§47의3) 축 ──────────────────────── */}
        {form.filingStatus === "on_time" && (
          <ToggleCard
            tone="rose"
            title="과소신고 (국세기본법 §47의3)"
            description="신고는 했으나 납부할 세액을 적게 신고한 경우 — 과소신고납부세액의 10%"
            checked={form.isUnderReported}
            onCheckedChange={(v) =>
              set({
                isUnderReported: v,
                ...(!v
                  ? {
                      originalFiledTax: "",
                      underReportExclusion: "" as const,
                      fraudulentPortion: "",
                      corporateAdjustmentByFraud: false,
                    }
                  : {}),
              })
            }
          >
            <div className="space-y-2">
              <CurrencyInput
                label="당초 신고세액"
                value={form.originalFiledTax}
                onChange={(v) => set({ originalFiledTax: v })}
                hint="최초 신고한 납부세액 — 「과소신고한 납부세액」은 결정세액에서 이 금액을 뺀 값입니다 (국세기본법 §47의3①)"
              />
              <FieldCard
                label="적용제외 사유 (국세기본법 §47의3④1호)"
                hint="상속·증여에만 있는 제외 사유입니다. 해당하면 과소신고가산세를 적용하지 않습니다."
              >
                <select
                  value={form.underReportExclusion}
                  onChange={(e) =>
                    set({
                      underReportExclusion: e.target
                        .value as FormState["underReportExclusion"],
                    })
                  }
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">해당 없음</option>
                  <option value="ownership_dispute">
                    가. 소유권 소송 등으로 증여재산이 확정되지 않았던 경우
                  </option>
                  <option value="deduction_error">
                    나. 상증법 §18~§24·§53·§53의2·§54 공제 적용 착오
                  </option>
                  <option value="supplementary_valuation">
                    다. 상증법 §60②③·§66 보충적 평가액으로 과세표준 결정
                  </option>
                  <option value="corporate_adjustment">
                    라. 법인세 경정에 따른 §45의3~§45의5 증여의제이익 변경
                  </option>
                </select>
              </FieldCard>
            </div>
          </ToggleCard>
        )}

        {/*
          🔴 B2 — 부정행위 축(§47의2①1호 · §47의3①1호 가목·나목).
          정기신고는 **과소신고를 켰을 때만** 가산세가 산출되므로 그때만 묻는다.
          기한후신고·무신고는 축이 항상 열려 있다.
        */}
        {/*
          🔴 B3 — 납부지연가산세(§47의4). **신고 유형 게이트 밖 형제**다 — §47의4①1호는
          「법정납부기한까지 납부하지 아니한」 사실만 요건으로 해서, 정기·정확 신고에도 붙는다.
        */}
        <LatePaymentPenaltyFields
          filingStatus={form.filingStatus}
          applyLatePaymentPenalty={form.applyLatePaymentPenalty}
          unpaidTax={form.unpaidTax}
          paymentDeadline={form.paymentDeadline}
          actualPaymentDate={form.actualPaymentDate}
          paidOnTimeThenRevalued={form.paidOnTimeThenRevalued}
          onChange={set}
        />

        {(form.filingStatus !== "on_time" || form.isUnderReported) && (
          <FilingPenaltyFraudFields
            filingStatus={form.filingStatus}
            penaltyReason={form.penaltyReason}
            fraudulentPortion={form.fraudulentPortion}
            underReportExclusion={form.underReportExclusion}
            corporateAdjustmentByFraud={form.corporateAdjustmentByFraud}
            onChange={set}
          />
        )}
      </div>

      {/* 증여자 대납(代納) — §36 채무면제이익 gross-up 순환계산 */}
      <ToggleCard
        tone="violet"
        title="증여자가 수증자의 증여세를 대납(代納)합니까? (§36)"
        description="증여자가 수증자 대신 증여세를 납부하면 그 세액 자체도 채무면제이익 증여(§36)로 보아 과세표준에 합산합니다. 수렴할 때까지 반복 계산(gross-up)합니다."
        checked={form.donorPaysGiftTax === true}
        onCheckedChange={(v) => set({ donorPaysGiftTax: v, donorHasJointLiability: false })}
      >
        {/* 연대납세의무 — ON 시 재차증여 아님 → gross-up 미적용.
            「상증법」§4의2⑥ 단서 열거 유형(§35~§39·§39의2·§39의3·§40·§41의2~§41의5·§42·
            §42의2·§42의3·§45·§45의3~§45의5·§48)에서는 연대의무가 **불성립**하므로
            「예」가 법적으로 선택될 수 없다 ⇒ 계산 재산이 전부 그 유형이면 잠근다.
            ⚠️ 혼합 계산은 잠그지 않는다 — 일반 증여분에 대해서는 「예」가 성립할 수 있다. */}
        <ToggleCard
          tone="amber"
          title="증여자가 해당 증여의 연대납세의무자(§4의2⑥)이었습니까?"
          description="증여자가 이미 해당 증여세의 연대납세의무자인 경우, 대납은 새로운 채무면제이익 증여로 보지 않아 gross-up이 적용되지 않습니다."
          checked={jointLiabilityLocked ? false : form.donorHasJointLiability === true}
          disabled={jointLiabilityLocked}
          disabledReason={
            jointLiabilityLocked
              ? "「상증법」§4의2⑥ 단서 — 이 계산에 담긴 증여재산은 모두 연대납부의무 배제 열거 조문(§35~§39 등)에 해당해 증여자에게 연대납부의무가 성립하지 않습니다. 「예」를 선택할 수 없습니다."
              : undefined
          }
          onCheckedChange={(v) => set({ donorHasJointLiability: v })}
          data-testid="gift-donor-joint-liability"
        />
        {jointLiabilityMixed && (
          <div
            className="mt-2 rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
            data-testid="gift-joint-liability-mixed-warning"
          >
            이 계산에는 「상증법」§4의2⑥ 단서 배제 대상(의제증여)과 일반 증여가 섞여 있습니다.
            배제 대상 부분에는 증여자의 연대납부의무가 성립하지 않으므로, 「예」는 일반 증여분에
            한정해 판단하세요.
          </div>
        )}
        {form.donorHasJointLiability === true && (
          <div className="mt-2 rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            연대납세의무자가 납부한 세액은 채무면제이익에 해당하지 않아 gross-up 계산이 생략됩니다 (§4의2⑥).
          </div>
        )}

        {/* 수증자 본인 납부액 — 연대의무 OFF + 대납 ON 일 때만 노출 */}
        {form.donorHasJointLiability !== true && (
          <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-800 dark:bg-violet-950/20 p-3 space-y-2">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              수증자 본인 납부액 (§36)
            </p>
            <p className="text-xs text-violet-700 dark:text-violet-400">
              수증자가 직접 납부하는 증여세액을 입력하세요. 증여자는 총세액에서 이 금액을 차감한
              나머지(부족분)만 대납합니다. 미입력 또는 0원 시 증여자가 전액 대납합니다.
            </p>
            <FieldCard
              label="수증자 본인 납부액"
              hint="수증자가 직접 납부하는 증여세 금액(원). 0원 = 증여자 전액 대납(기존 동작)."
            >
              <CurrencyInput
                label="수증자 본인 납부액"
                hideLabel
                value={form.doneePaidGiftTax ?? ""}
                onChange={(v) => set({ doneePaidGiftTax: v })}
                hideUnit
              />
            </FieldCard>
          </div>
        )}
      </ToggleCard>

      {/* ── 활성 항목 입력 블록 ── */}

      {/* 혼인·출산 공제 (직계존속만 칩 노출 · 2024.1.1. 전 증여일은 남은 값이 있을 때만) */}
      {items.some((i) => i.key === "marriageBirth") && active("marriageBirth") && (
        <MarriageBirthBlock form={form} set={set} />
      )}

      {/* 10년 내 기사용 공제 */}
      {active("priorUsed") && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-4 dark:bg-sky-950/40">
          <CurrencyInput
            label="10년 내 기사용 증여재산공제 합계"
            value={form.priorUsedDeduction}
            onChange={(v) => set({ priorUsedDeduction: v })}
            hint="이 건에 합산되지 않는 증여(다른 증여자분, 같은 날 다른 건에 입력한 사전증여분, 1천만원 미만·증여자 사망으로 합산되지 않는 사전증여분)에서 10년 내 이미 공제받은 금액. 이 건에 합산하는 사전증여 때 받은 공제는 자동 계산합니다."
          />
          {clauseHint && (
            <p className="mt-1 text-xs text-sky-700 dark:text-sky-300" data-testid="gift-prior-used-clause-hint">
              {clauseHint}
            </p>
          )}
        </div>
      )}

      {/* 동시증여 — 완전 입력 방식 (D-6: 간이 폐기, 세액 전체 계산) */}
      {!hideSimultaneous && (
      <ToggleCard
        tone="sky"
        title="같은 날 다른 분으로부터도 받으셨나요? (동시증여 — 세액 전체 계산)"
        description="각 건의 산출세액을 전부 계산합니다. 합산 사전증여분을 먼저 공제하고 남은 한도를 과세가액 비율로 안분합니다(§46①1·2호). 사전증여가 있으면 각 건의 「10년 내 기사용 증여재산공제 합계」에 상대 건 사전증여 공제분을 입력하세요."
        checked={form.simultaneousGiftForms !== undefined}
        onCheckedChange={(v) => set({ simultaneousGiftForms: v ? [] : undefined })}
      >
        <div className="space-y-4">
          {/* 안내 카드 — 건 없을 때 */}
          {(form.simultaneousGiftForms ?? []).length === 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
              1단계(증여자 관계)부터 입력하세요. 아래 버튼을 눌러 추가 건을 입력합니다.
              부·모 등 동일인(상증법 §47② 동일 그룹)의 증여는 현재 신고 증여재산에 합산하세요.
            </div>
          )}

          {/* 추가 건 카드 반복 */}
          {(form.simultaneousGiftForms ?? []).map((sub, i) => (
            <SimultaneousGiftCard
              key={i}
              index={i}
              sub={sub as GiftSubFormState}
              mainDonor={form.donor}
              earlierSubs={(form.simultaneousGiftForms ?? []).slice(0, i)}
              mainGiftDate={form.giftDate}
              specialExclusionPriors={exclusionPriors}
              onChange={(partial) => {
                const next = [...(form.simultaneousGiftForms ?? [])];
                const donorChanged = partial.donor !== undefined && partial.donor !== next[i].donor;
                next[i] = { ...next[i], ...partial } as GiftSubFormState;
                // 이 건과 뒤 건의 «다른 사람» 답은 종전 증여자 기준이다
                set({ simultaneousGiftForms: donorChanged ? clearDifferentDonorFlags(next, i) : next });
              }}
              onDelete={() => {
                const rest = (form.simultaneousGiftForms ?? []).filter((_, j) => j !== i);
                set({ simultaneousGiftForms: clearDifferentDonorFlags(rest, i) });
              }}
            />
          ))}

          {/* 추가 버튼 */}
          <button
            type="button"
            onClick={() => {
              // 추가 건의 증여일은 화면·④·⑧ 모두 건0의 것을 쓴다(저장값은 읽지 않는다).
              // donor는 비운다 — INITIAL_FORM의 "father"를 물려받으면 주 건(기본값도 "father")과
              // 즉시 §47② 동일인 그룹이 되어 생성 직후부터 막힌다 (IG-103).
              const newSub: GiftSubFormState = {
                ...INITIAL_FORM,
                giftDate: form.giftDate,
                donor: undefined,
              };
              set({
                simultaneousGiftForms: [
                  ...(form.simultaneousGiftForms ?? []),
                  newSub,
                ],
              });
            }}
            className="rounded-md border border-sky-300 bg-sky-100/60 px-3 py-2 text-xs font-medium text-sky-800 hover:bg-sky-100 dark:text-sky-200 dark:bg-sky-900/40"
          >
            + 동시증여 추가
          </button>
        </div>
      </ToggleCard>
      )}

      {/* 감정평가수수료 공제 */}
      {active("appraisalFee") && (
        <AppraisalFeeSection
          taxType="gift"
          value={form}
          onChange={set}
          hasAppraisalAsset={[...form.giftItems, ...form.stockItems].some(
            (i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal",
          )}
        />
      )}

      {/* 외국납부세액 (§59) */}
      {active("foreignTax") && (
        <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 space-y-3 dark:bg-violet-950/40">
          <CurrencyInput
            label="외국납부세액 (§59)"
            value={form.foreignTaxPaid}
            onChange={(v) => set({ foreignTaxPaid: v })}
            hint="해외 소재 증여재산에 대해 납부한 외국 세액"
          />
          {parseAmount(form.foreignTaxPaid) > 0 && (
            <CurrencyInput
              label="국외 증여재산 과세표준"
              value={form.foreignGiftTaxBase}
              onChange={(v) => set({ foreignGiftTaxBase: v })}
              hint="§21① 점유비 한도 = 산출세액 × 「국외 증여재산 과세표준을 전체 과세표준으로 나눈 비율」"
            />
          )}
        </div>
      )}

      {/* 조특법 과세특례 (§30의5·6) + 종속 입력 */}
      {active("specialTreatment") && (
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
      )}

      {/* 분납 신청 (§70②) */}
      {active("splitPayment") && (
        <ToggleCard
          tone="sky"
          title="분납 신청 (상증법 §70②)"
          description="결정세액 1천만원 초과 시 신고기한 경과 후 2개월 이내 분할납부. 1천만~2천만은 1천만 초과분, 2천만 초과는 50% 이하를 분납할 수 있습니다."
          checked={form.splitPaymentEnabled}
          onCheckedChange={(v) => set({ splitPaymentEnabled: v })}
          disabled={form.installmentEnabled}
          disabledReason="연부연납(§71) 신청 중에는 분납을 신청할 수 없습니다 (§70② 단서)."
        >
          <div className="space-y-3 pt-1">
            <FieldCard
              label="분납 희망액"
              hint="§70② 한도(2천만 이하→1천만 초과분 / 2천만 초과→50%) 이내에서 입력하세요. 비워두면 결과 화면에서 최대 분납액으로 안내합니다."
            >
              <CurrencyInput
                label="분납 희망액"
                hideLabel
                value={form.splitPaymentAmount}
                onChange={(v) => set({ splitPaymentAmount: v })}
              />
            </FieldCard>
          </div>
        </ToggleCard>
      )}

      {/* 연부연납 신청 (§71·§72) — 분납과 배타 */}
      {active("installment") && <GiftInstallmentSection form={form} set={set} exclusionPriors={exclusionPriors} />}
    </div>
  );
}
