"use client";

/**
 * MembershipAcquisitionBlock — 회원권(시설물이용권) 종류·취득·양도 일자 (Step 1)
 *
 * 증여는 하나로 묻고, 이월과세(법 §97의2①) 여부는 증여자 관계와 날짜로 정한다(`facilityCause`) —
 * ④·⑧·⑫가 같은 함수를 쓴다.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { facilityCause } from "@/lib/calc/stock-facility-right-form";
import { facilitySelectedCause } from "@/lib/calc/stock-facility-right-form";
import { withFacilityDateReset } from "@/lib/calc/stock-facility-std-price-form";
import { facilityCarryoverYears } from "@/lib/tax-engine/stock-transfer/stock-facility-right-carryover";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

const DATE_LABEL = { purchase: "취득일", inheritance: "상속개시일", gift: "증여받은 날" } as const;

export function MembershipAcquisitionBlock({ form, onChange: emit }: Props) {
  // 날짜·취득 원인이 바뀌면 그 날짜에 딸린 산식 입력(취득 당시 국세청장 고시가액·직접 넣은 지수)을 함께 비운다
  const onChange = (patch: Partial<StockTransferFormData>) => emit(withFacilityDateReset(form, patch));
  const selected = facilitySelectedCause(form);
  const isCarryover = facilityCause(form) === "carryover_gift";
  const nearRelation = form.donorRelation === "spouse" || form.donorRelation === "lineal";
  const datesReady = form.acquisitionDate !== "" && form.transferDate !== "";

  return (
    <div className="space-y-3">
      <ToneCard tone="sky" sectionNum={1} title="회원권 종류">
        <RadioCardGroup
          name="otherAssetKind"
          value={form.otherAssetKind}
          onChange={(v) => onChange({ otherAssetKind: v as StockTransferFormData["otherAssetKind"] })}
          tone="sky"
          options={[
            {
              value: "facility_right",
              label: "일반 회원권",
              description: "골프장·콘도·헬스클럽 등 시설물 이용권",
            },
            {
              value: "facility_right_share",
              label: "주주회원권",
              description: "법인의 주식을 소유해 이용권을 받는 회원권 — 실지거래가액으로만 계산합니다",
            },
          ]}
        />
      </ToneCard>

      <ToneCard tone="amber" sectionNum={2} title="취득">
        <FieldCard label="취득 원인" required>
          <RadioCardGroup
            name="facilityAcquisitionCause"
            value={selected}
            onChange={(v) => onChange({ acquisitionCause: v as StockTransferFormData["acquisitionCause"] })}
            tone="amber"
            layout="inline"
            options={[
              { value: "purchase", label: "매매" },
              { value: "inheritance", label: "상속" },
              { value: "gift", label: "증여" },
            ]}
          />
        </FieldCard>
        <FieldCard label={DATE_LABEL[selected]} required>
          <DateInput value={form.acquisitionDate} onChange={(v) => onChange({ acquisitionDate: v })} />
        </FieldCard>
        {selected === "gift" && (
          <>
            <FieldCard label="증여자와의 관계" required hint="배우자·직계존비속이면 이월과세 대상인지 날짜로 판정합니다 (소득세법 §97의2①)">
              <RadioCardGroup
                name="donorRelation"
                value={form.donorRelation || ""}
                onChange={(v) => onChange({ donorRelation: v as StockTransferFormData["donorRelation"] })}
                tone="amber"
                layout="inline"
                options={[
                  { value: "spouse", label: "배우자" },
                  { value: "lineal", label: "직계존비속" },
                  { value: "other", label: "그 밖의 관계" },
                ]}
              />
            </FieldCard>
            {nearRelation && (
              <ToggleCard
                title={form.donorRelation === "lineal" ? "증여자가 양도 당시 사망" : "사망으로 혼인관계가 소멸"}
                checked={form.donorDeceased}
                onCheckedChange={(v: boolean) => onChange({ donorDeceased: v })}
                tone="amber"
                description={
                  form.donorRelation === "lineal"
                    ? "직계존비속이 양도 당시 사망했다면 이월과세를 적용하지 않습니다 (2026.1.1. 이후 양도분)"
                    : "사별이면 이월과세를 적용하지 않습니다. 이혼으로 혼인관계가 소멸한 경우는 그대로 적용됩니다"
                }
              />
            )}
          </>
        )}
      </ToneCard>

      <ToneCard tone="emerald" sectionNum={3} title="양도">
        <FieldCard label="양도일" required>
          <DateInput value={form.transferDate} onChange={(v) => onChange({ transferDate: v })} />
        </FieldCard>
      </ToneCard>

      {selected === "gift" && nearRelation && datesReady && (
        <ToneCard tone="violet" sectionNum={4} title="이월과세 (소득세법 §97의2①)">
          {isCarryover ? (
            <>
              <p className="text-xs leading-relaxed text-violet-800 dark:text-violet-200">
                증여받은 날부터 {facilityCarryoverYears(new Date(form.acquisitionDate))}년 이내에 양도하여 이월과세
                대상입니다. 증여자가 취득할 때의 가액으로 계산한 결정세액과 증여일 평가액으로 계산한 결정세액을 비교합니다.
              </p>
              <FieldCard label="증여자의 취득일" required>
                <DateInput
                  value={form.donorAcquisitionDate ?? ""}
                  onChange={(v) => onChange({ donorAcquisitionDate: v })}
                />
              </FieldCard>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-violet-800 dark:text-violet-200" data-testid="membership-no-carryover">
              이월과세 대상이 아닙니다. 증여일 평가액을 취득가액으로 계산합니다.
            </p>
          )}
        </ToneCard>
      )}
    </div>
  );
}
