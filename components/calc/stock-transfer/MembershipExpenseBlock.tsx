"use client";

/** MembershipExpenseBlock — 회원권(시설물이용권) 필요경비 (Step 3 ①) */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CarryoverGiftTaxFields } from "./CarryoverGiftTaxFields";
import { facilityAcquisitionMode } from "@/lib/calc/stock-facility-right-form";
import { facilityCause } from "@/lib/calc/stock-facility-right-form";
import { FACILITY_DONOR_CAPEX_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isFacilityRightShare } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

export function MembershipExpenseBlock({ form, onChange }: Props) {
  const mode = facilityAcquisitionMode(form);
  const isCarryover = facilityCause(form) === "carryover_gift";
  // 2024.1.1. 전 양도분은 증여자 자본적지출을 받지 않는다(⑧ 차단) — 값이 남아 있으면 지울 수 있게 칸을 보인다
  const showDonorCapex =
    form.transferDate >= FACILITY_DONOR_CAPEX_TRANSFER_MIN_DATE || (form.donorCapitalExpenditure ?? "") !== "";

  return (
    <div className="space-y-3">
      <ToneCard tone="emerald" title="필요경비">
        {mode === "sale_case" ? (
          <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
            매매사례가액·감정가액으로 취득가액을 정하면 필요경비는 개산공제(취득 당시 시가표준액의 1%)입니다
            (소득세법 §97②2호 · 시행령 §163⑥4호).
          </p>
        ) : (
          <>
            {mode === "estimated" && (
              <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
                개산공제(취득 당시 시가표준액의 1%)를 적용합니다. 아래 금액이 환산취득가액과 개산공제의 합계보다 크면 그
                금액을 필요경비로 합니다 (소득세법 §97②2호 단서).
              </p>
            )}
            <FieldCard
              label={mode === "estimated" ? "자본적지출액·양도비 (선택)" : "자본적지출액·양도비"}
              hint={
                isFacilityRightShare(form)
                  ? "납부한 증권거래세·중개수수료·계약서 작성비 등 증빙이 있는 금액. 없으면 비워두세요"
                  : "중개수수료·명의개서료·계약서 작성비 등 증빙이 있는 금액. 없으면 비워두세요"
              }
              unit="원"
            >
              <CurrencyInput
                label="자본적지출액·양도비"
                hideLabel
                hideUnit
                value={form.actualExpenses}
                onChange={(v) => onChange({ actualExpenses: v })}
              />
            </FieldCard>
          </>
        )}
      </ToneCard>

      {isCarryover && (
        <ToneCard tone="amber" title="이월과세 필요경비 (소득세법 §97의2①)">
          {showDonorCapex && (
            <FieldCard label="증여자의 자본적지출액 (①2호)" hint="2024.1.1. 이후 양도분부터. 없으면 비워두세요" unit="원">
              <CurrencyInput
                label="증여자의 자본적지출액"
                hideLabel
                hideUnit
                value={form.donorCapitalExpenditure ?? ""}
                onChange={(v) => onChange({ donorCapitalExpenditure: v })}
              />
            </FieldCard>
          )}
          <CarryoverGiftTaxFields form={form} onChange={onChange} showHoldingPeriodNote={false} />
        </ToneCard>
      )}
    </div>
  );
}
