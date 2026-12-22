"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isLuxuryReductionExcluded } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import { otherReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranReceiptPreview } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_VETERAN_CALAMITY } from "@/lib/tax-engine/legal-codes";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

/**
 * Step 5 보조: 국가유공자 등 대부금 취득세 면제 — 지방세특례제한법 §29①
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-veteran-calamity-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-veteran-calamity-era.ts`. 카드는 `veteranLoanFlags().visible`일 때만 렌더한다(Step5 호출부).
 * 입력 순서 = 엔진 판정 순서(대상 → 전용면적(1호·2호) → 수령일 → 대부금).
 */
export function Step5VeteranLoan({ form, set }: Props) {
  const f = useMemo(() => veteranLoanFlags(form), [form]);
  // 지특법 §177 제외 — 엔진과 같은 술어(2023.3.14. 이후 취득 별장은 제외 아님 · §20 취득일 기준, 물건 유형 무관)
  const luxuryExcluded = useMemo(
    () => isLuxuryReductionExcluded({ isLuxuryProperty: form.isLuxuryProperty, luxuryType: form.luxuryType }, formAcquisitionDateAnyProperty(form) ?? undefined),
    [form],
  );
  const preview = useMemo(() => veteranReceiptPreview(form), [form]);
  const others = useMemo(() => otherReductionNames(form, { withUrbanRedev: false }), [form]);
  const area = parseFloat(form.areaSqm);
  const isHousing = form.propertyType === "housing";

  return (
    <ToggleCard
      tone="violet"
      data-testid="veteran-loan-card"
      title="국가유공자 등 대부금 감면 (지방세특례제한법 §29①)"
      description="국가유공자법·보훈보상대상자법·5·18민주유공자법·특수임무유공자법에 따른 대부금으로 취득 · 전용 85㎡ 이하 주택은 전액 면제, 그 밖은 대부금 범위만 면제 · 2026.12.31.까지"
      checked={form.isVeteranLoanReduction}
      onCheckedChange={(v) => set("isVeteranLoanReduction", v)}
      trailing={
        <TaxHelp
          title="국가유공자 등 대부금 취득세 면제 (지특법 §29①)"
          summary="4개 법률의 대부금을 받은 사람이 그 대부금으로 부동산을 취득하면 취득세를 면제합니다. 전용 85㎡ 이하 주택은 대부금을 넘는 부분까지 전액, 그 밖은 대부금을 넘는 부분은 과세."
          details={`## 요건 (§29①)
- 「국가유공자 등 예우 및 지원에 관한 법률」·「보훈보상대상자 지원에 관한 법률」·「5ㆍ18민주유공자예우 및 단체설립에 관한 법률」·「특수임무유공자 예우 및 단체설립에 관한 법률」에 따른 **대부금을 받은 사람**이 **이 부동산의 취득을 위해** 받은 대부금이어야 합니다(다른 부동산용 대부 불인정)
- 대부 목적이 구입·신축·개량이므로 매매·공매·경매·교환·신축·증축·개축만 대상입니다(증여·상속·간주취득 제외)
- 개인이 취득해야 하고, 고급주택·골프장 등 사치성 재산은 감면 대상이 아닙니다

## 대부금 수령 시점
- **2019.1.1. 이후 취득**: 대부금을 취득일부터 **60일 이내**에 받은 경우까지 포함
- **2011.1.1.~2018.12.31. 취득**: 취득일까지 받은 대부금만(취득 뒤 수령은 불인정 — 조심 2012지0047)
- 대부가 취소되면 감면 대상이 아닙니다

## 면제 범위
- **1호** 전용면적 85㎡ 이하 주택: 대부금을 초과하는 부분을 포함해 전액 면제
- **2호** 그 밖의 부동산(주택 85㎡ 초과·토지·건물): 대부금을 초과하는 부분은 과세 — 초과분 = 과세표준 − 대부금

## 최소납부 · 부가세
- §177의2 최소납부 100분의 85는 적용하지 않고 면제 · 감면분 농어촌특별세는 비과세 · 지방교육세·농특세 6호는 초과분으로 다시 계산

## 일몰
- 2026.12.31.까지 취득분(그 뒤 취득은 감면 기한 연장 여부를 확인)`}
          legalBasis={[ACQUISITION_VETERAN_CALAMITY.SECTION_29_1, ACQUISITION_VETERAN_CALAMITY.MIN_TAX_EXCLUDED_177_2]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && f.regime.outOfRange && (
          <div data-testid="veteran-loan-out-of-range" className={warnBannerCls}>
            {f.regime.outOfRange === "before_2011"
              ? "취득일이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(확인 필요)."
              : "취득일이 감면 기한(2026.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}

        {f.on && (
          <>
            <p data-testid="veteran-loan-area-line" className="text-xs text-muted-foreground">
              {isHousing
                ? f.clause === undefined
                  ? "전용면적 미입력 — 1단계 물건 상세에서 입력해야 전용 85㎡ 이하 주택(1호)인지 판정합니다"
                  : f.clause === "ho1"
                    ? `전용 ${area}㎡ — 85㎡ 이하 주택이면 대부금 초과분도 면제 (1호)`
                    : `전용 ${area}㎡ — 85㎡ 초과 주택은 대부금 범위만 면제 (2호)`
                : "주택이 아닌 부동산은 대부금 범위만 면제 (2호)"}
            </p>

            <div data-testid="veteran-loan-receipt-date">
              <label className={labelCls}>대부금 수령일</label>
              <DateInput value={form.veteranLoanReceiptDate} onChange={(v) => set("veteranLoanReceiptDate", v)} />
              <p className={hintCls}>
                {f.regime.within60Days
                  ? "취득일부터 60일 이내에 받은 대부금까지 포함합니다"
                  : "2018.12.31. 이전 취득은 취득일까지 받은 대부금만 인정합니다"}
              </p>
              {preview && <p data-testid="veteran-loan-receipt-preview" className="text-xs mt-1">{preview}</p>}
            </div>

            {f.loanAmount && (
              <CurrencyInput
                label="대부금 (원)"
                value={form.veteranLoanAmount}
                onChange={(v) => set("veteranLoanAmount", v)}
                hint="이 부동산의 취득을 위해 받은 대부금 — 과세표준에서 대부금을 뺀 초과분에는 취득세를 부과합니다"
                data-testid="veteran-loan-amount"
              />
            )}
          </>
        )}

        {f.visible && luxuryExcluded && (
          <p className="text-xs text-muted-foreground">고급주택·골프장 등 사치성 재산은 감면 대상이 아닙니다 — 1단계에서 「해당 없음」으로 바꿀 수 있습니다</p>
        )}

        {others.length > 0 && (
          <div data-testid="veteran-loan-stack-banner" className={warnBannerCls}>
            {others.join("·")} 감면도 함께 켜져 있습니다 — 감면세액이 큰 1건만 적용됩니다(지방세특례제한법 §180). §29①은 §180 단서에 들어 있지 않습니다.
          </div>
        )}

        <div className={warnBannerCls}>
          대부금을 받은 사람이 취득하는 경우에 한해 적용하며, 공동명의 취득은 대부금을 받은 사람의 지분에 대해서만 적용합니다(지분별 계산은 하지 않습니다 — 확인 필요).
        </div>
      </div>
    </ToggleCard>
  );
}
