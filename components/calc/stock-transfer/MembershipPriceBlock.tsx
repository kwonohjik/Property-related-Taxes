"use client";

/**
 * MembershipPriceBlock — 회원권(시설물이용권) 양도가액·취득가액 (Step 2)
 *
 * 산정 방식과 필요한 칸은 ④(`buildFacilityRightApiBody`)가 보내는 값과 같다 — 파생은 `stock-facility-right-form`.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { FACILITY_METHOD_OPTIONS } from "./membership-shared";
import { MissingStdPriceHint } from "./membership-shared";
import { facilityMethodFields } from "./membership-shared";
import { facilityMethodOf } from "./membership-shared";
import type { FacilityMethod } from "./membership-shared";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { isFacilityRightShare } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { facilityAcquisitionMode } from "@/lib/calc/stock-facility-right-form";
import { facilityCause } from "@/lib/calc/stock-facility-right-form";
import { facilityDonorMethod } from "@/lib/calc/stock-facility-right-form";
import { facilitySelectedCause } from "@/lib/calc/stock-facility-right-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

function Money({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <FieldCard label={label} required hint={hint} unit="원">
      <CurrencyInput label={label} hideLabel hideUnit value={value ?? ""} onChange={onChange} />
    </FieldCard>
  );
}

export function MembershipPriceBlock({ form, onChange }: Props) {
  const cause = facilitySelectedCause(form);
  const isCarryover = facilityCause(form) === "carryover_gift";
  const isShare = isFacilityRightShare(form);
  const mode = facilityAcquisitionMode(form);
  const method = facilityMethodOf(mode, form.facilityEstimateBasis);
  const donorMode = facilityDonorMethod(form);
  const donorMethod = facilityMethodOf(donorMode, form.facilityEstimateBasis);

  const transferStd = (
    <Money
      label="양도 당시 시가표준액"
      hint={`양도일 현재 고시된 회원권 시가표준액 (${STOCK_FACILITY_RIGHT.STANDARD_VALUE})`}
      value={form.facilityStdPriceAtTransfer}
      onChange={(v) => onChange({ facilityStdPriceAtTransfer: v })}
    />
  );
  const sampleLabel = (m: FacilityMethod) => (m === "appraisal" ? "감정가액" : "매매사례가액");
  const sampleDateLabel = (m: FacilityMethod) => (m === "appraisal" ? "감정가액 기준일" : "매매사례 거래일");

  return (
    <div className="space-y-3">
      <ToneCard tone="emerald" sectionNum={1} title="양도가액">
        <Money
          label="양도가액"
          hint="실제로 거래한 총액 (소득세법 §96①)"
          value={form.transferTotalPrice}
          onChange={(v) => onChange({ transferTotalPrice: v })}
        />
      </ToneCard>

      <ToneCard tone="amber" sectionNum={2} title="취득가액">
        {cause !== "purchase" ? (
          <Money
            label={cause === "inheritance" ? "상속개시일 현재 평가액" : "증여일 현재 평가액"}
            hint="「상속세 및 증여세법」 §60~§66에 따라 평가한 가액 (소득세법 시행령 §163⑨)"
            value={form.acquisitionTotalPrice}
            onChange={(v) => onChange({ acquisitionTotalPrice: v })}
          />
        ) : (
          <>
            {!isShare && (
              <FieldCard label="취득가액 산정 방식" required>
                <RadioCardGroup
                  name="facilityAcquisitionMethod"
                  value={method}
                  onChange={(v) => {
                    const next = facilityMethodFields(v as FacilityMethod);
                    onChange({
                      acquisitionMode: next.mode,
                      ...(next.basis ? { facilityEstimateBasis: next.basis } : {}),
                    });
                  }}
                  tone="amber"
                  options={FACILITY_METHOD_OPTIONS}
                />
              </FieldCard>
            )}
            {mode === "actual" && (
              <Money
                label="취득가액"
                hint="실제로 지급한 총액 (소득세법 §97①1호 가목)"
                value={form.acquisitionTotalPrice}
                onChange={(v) => onChange({ acquisitionTotalPrice: v })}
              />
            )}
            {mode === "sale_case" && (
              <>
                <Money
                  label={sampleLabel(method)}
                  hint="취득일 전후 3개월 이내의 가액 (소득세법 시행령 §176의2③)"
                  value={form.acquisitionMarketSamplePrice}
                  onChange={(v) => onChange({ acquisitionMarketSamplePrice: v })}
                />
                <FieldCard label={sampleDateLabel(method)} hint="입력하면 취득일 전후 3개월 이내인지 확인합니다">
                  <DateInput
                    value={form.acquisitionMarketSampleDate ?? ""}
                    onChange={(v) => onChange({ acquisitionMarketSampleDate: v })}
                  />
                </FieldCard>
              </>
            )}
            {mode !== "actual" && (
              <>
                <Money
                  label="취득 당시 시가표준액"
                  hint={
                    mode === "estimated"
                      ? `취득일 현재 고시된 회원권 시가표준액 (${STOCK_FACILITY_RIGHT.STANDARD_VALUE})`
                      : "개산공제(취득 당시 기준시가의 1%) 계산에 씁니다 (소득세법 시행령 §163⑥4호)"
                  }
                  value={form.facilityStdPriceAtAcquisition}
                  onChange={(v) => onChange({ facilityStdPriceAtAcquisition: v })}
                />
                <MissingStdPriceHint acquisitionDate={form.acquisitionDate} />
              </>
            )}
            {mode === "estimated" && transferStd}
          </>
        )}
      </ToneCard>

      {isCarryover && (
        <ToneCard tone="violet" sectionNum={3} title="증여자의 취득가액 — 이월과세 비교 (소득세법 §97의2①1호)">
          {!isShare && (
            <FieldCard label="산정 방식" required>
              <RadioCardGroup
                name="facilityDonorMethod"
                value={donorMethod}
                onChange={(v) => {
                  const next = facilityMethodFields(v as FacilityMethod);
                  onChange({
                    donorAcquisitionMethod: next.mode,
                    ...(next.basis ? { facilityEstimateBasis: next.basis } : {}),
                  });
                }}
                tone="violet"
                options={FACILITY_METHOD_OPTIONS}
              />
            </FieldCard>
          )}
          {donorMode === "actual" && (
            <Money
              label="증여자의 취득가액"
              hint="증여자가 실제로 지급한 총액"
              value={form.donorAcquisitionPrice}
              onChange={(v) => onChange({ donorAcquisitionPrice: v })}
            />
          )}
          {donorMode === "sale_case" && (
            <>
              <Money
                label={`증여자 취득 당시 ${sampleLabel(donorMethod)}`}
                hint="증여자 취득일 전후 3개월 이내의 가액 (소득세법 시행령 §176의2③)"
                value={form.donorAcquisitionMarketSamplePrice}
                onChange={(v) => onChange({ donorAcquisitionMarketSamplePrice: v })}
              />
              <FieldCard label={sampleDateLabel(donorMethod)} hint="입력하면 증여자 취득일 전후 3개월 이내인지 확인합니다">
                <DateInput
                  value={form.donorAcquisitionMarketSampleDate ?? ""}
                  onChange={(v) => onChange({ donorAcquisitionMarketSampleDate: v })}
                />
              </FieldCard>
            </>
          )}
          {donorMode !== "actual" && (
            <>
              <Money
                label="증여자 취득 당시 시가표준액"
                hint={`증여자 취득일 현재 고시된 회원권 시가표준액 (${STOCK_FACILITY_RIGHT.STANDARD_VALUE})`}
                value={form.donorAcquisitionStdPrice}
                onChange={(v) => onChange({ donorAcquisitionStdPrice: v })}
              />
              <MissingStdPriceHint acquisitionDate={form.donorAcquisitionDate ?? ""} />
            </>
          )}
          {donorMode === "estimated" && transferStd}
        </ToneCard>
      )}
    </div>
  );
}
