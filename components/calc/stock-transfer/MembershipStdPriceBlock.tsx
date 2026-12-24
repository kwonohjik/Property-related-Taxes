"use client";

/**
 * MembershipStdPriceBlock — 회원권의 취득 당시 시가표준액 (Step 2)
 *
 * 직접 입력하거나, 고시된 값이 없으면 산식으로 구한다. 산식은 조문으로 고르게 하지 않고 취득일과 사실관계 답으로
 * 정한다(`facilityFormMethod`). 구한 값은 store에 쓰지 않고 엔진과 같은 함수로 미리 보여주기만 한다.
 * 본인(매매)과 이월과세의 증여자가 같은 블록을 쓴다 — 둘이 함께 쓰이는 경우는 없다.
 */
import { useMemo } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FacilityStdPriceFormula } from "@/components/calc/results/shared/FacilityStdPriceFormula";
import { TONE } from "@/components/calc/shared/tones";
import { DateInput } from "@/components/ui/date-input";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { CLEAR_FACILITY_INDEX } from "@/lib/calc/stock-facility-std-price-form";
import { FACILITY_BASE_KEYS } from "@/lib/calc/stock-facility-std-price-form";
import { facilityFormMethod } from "@/lib/calc/stock-facility-std-price-form";
import { facilityFormNeedsManualIndex } from "@/lib/calc/stock-facility-std-price-form";
import { previewFacilityStdPrice } from "@/lib/calc/stock-facility-std-price-form";
import { FACILITY_METHOD_TEXT } from "@/lib/calc/stock-facility-std-price-labels";
import { PPI_MONTHLY_LAST_MONTH } from "@/lib/tax-engine/data/producer-price-index";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { isPreFacilityRegime } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { Money } from "./membership-shared";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
  subject: "self" | "donor";
  /** 환산에 쓰는가 — 아니면(매매사례·감정) 개산공제에만 쓴다 */
  forConversion: boolean;
}

type YesNoKey = "facilityHasTransferStd" | "facilityIsGolf" | "facilityHasNtsAtAcquisition";

export function MembershipStdPriceBlock({ form, onChange, subject, forConversion }: Props) {
  const tone = subject === "donor" ? "violet" : "amber";
  const who = subject === "donor" ? "증여자 취득" : "취득";
  const directKey = subject === "donor" ? "donorAcquisitionStdPrice" : "facilityStdPriceAtAcquisition";
  const acquisitionDate = toOptionalDate(subject === "donor" ? form.donorAcquisitionDate : form.acquisitionDate);
  const pre = acquisitionDate !== undefined && isPreFacilityRegime(acquisitionDate);
  const name = `${who} 당시 ${pre ? "기준시가" : "시가표준액"}`;
  const isFormula = form.facilityStdPriceMode === "formula";
  const method = facilityFormMethod(form);
  const preview = useMemo(() => previewFacilityStdPrice(form), [form]);

  const question = (key: YesNoKey, label: string, yes: string, no: string, hint?: string) => (
    <FieldCard label={label} required hint={hint}>
      <RadioCardGroup
        name={key}
        value={form[key]}
        onChange={(v) => onChange({ [key]: v, ...CLEAR_FACILITY_INDEX })}
        tone={tone}
        layout="inline"
        aria-label={label}
        options={[
          { value: "yes", label: yes },
          { value: "no", label: no },
        ]}
      />
    </FieldCard>
  );

  return (
    <>
      <FieldCard label={`${name} 산정`} required>
        <RadioCardGroup
          name="facilityStdPriceMode"
          value={form.facilityStdPriceMode}
          onChange={(v) => onChange({ facilityStdPriceMode: v })}
          tone={tone}
          options={[
            { value: "direct", label: "금액 직접 입력", description: `${name} 금액을 알고 있는 경우` },
            {
              value: "formula",
              label: "산식으로 구하기",
              description: pre
                ? `2009.2.4. 전 취득 — ${STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009}의 산식`
                : `${who} 당시 고시된 시가표준액이 없는 경우 — ${STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE}의 산식`,
            },
          ]}
        />
      </FieldCard>

      {!isFormula && (
        <Money
          label={name}
          hint={
            !forConversion
              ? "개산공제(취득 당시 기준시가의 1%) 계산에 씁니다 (소득세법 시행령 §163⑥4호)"
              : pre
                ? `${STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009}에 따라 구한 금액`
                : `${who}일 현재 고시된 회원권 시가표준액 (${STOCK_FACILITY_RIGHT.STANDARD_VALUE})`
          }
          value={form[directKey]}
          onChange={(v) => onChange({ [directKey]: v })}
        />
      )}

      {isFormula && !acquisitionDate && (
        <p className="text-xs text-muted-foreground">1단계에서 {who}일을 입력하면 산식을 정할 수 있습니다.</p>
      )}
      {isFormula && acquisitionDate && (
        <>
          {!pre &&
            question(
              "facilityHasTransferStd",
              "양도 당시 시가표준액이 있습니까",
              "있음",
              "없음",
              "없으면 분양가로 취득 당시와 양도 당시 시가표준액을 구합니다",
            )}
          {pre && question("facilityIsGolf", "골프회원권입니까", "골프회원권", "그 밖의 회원권")}
          {pre &&
            form.facilityIsGolf === "yes" &&
            question(
              "facilityHasNtsAtAcquisition",
              `${who} 당시 국세청장이 고시한 가액이 있습니까`,
              "있음",
              "없음",
              "국세청장이 한 번도 고시하지 않은 회원권은 산식이 없어 금액을 직접 입력해야 합니다",
            )}
          {method && <FormulaFields form={form} onChange={onChange} who={who} forConversion={forConversion} />}
          {preview && (
            <div
              data-testid="facility-std-price-preview"
              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed tabular-nums ${TONE[tone].chip}`}
            >
              <FacilityStdPriceFormula detail={preview} />
            </div>
          )}
        </>
      )}
    </>
  );
}

/** 정해진 산식에 필요한 금액·날짜·지수 칸 */
function FormulaFields({
  form,
  onChange,
  who,
  forConversion,
}: Pick<Props, "form" | "onChange" | "forConversion"> & { who: string }) {
  const method = facilityFormMethod(form);
  if (!method) return null;
  const text = FACILITY_METHOD_TEXT[method];
  const keys = FACILITY_BASE_KEYS[method];
  const dateKey = keys.date;
  const months: Array<["facilityIndexBase" | "facilityIndexAcquisition" | "facilityIndexTransfer", string]> = [
    ["facilityIndexBase", text.month],
    ["facilityIndexAcquisition", `${who}월`],
  ];
  if (method === "sale_price" && forConversion) months.push(["facilityIndexTransfer", "양도월"]);

  return (
    <>
      <Money
        label={text.amount}
        hint={
          method === "nts_ratio" || method === "non_golf_2009"
            ? `2009.2.4. 당시 시가표준액이 없으면 금액을 직접 입력하세요 (${text.law})`
            : text.law
        }
        value={form[keys.amount]}
        onChange={(v) => onChange({ [keys.amount]: v })}
      />
      {dateKey && (
        <FieldCard label={text.date} required>
          <DateInput value={form[dateKey]} onChange={(v) => onChange({ [dateKey]: v, ...CLEAR_FACILITY_INDEX })} />
        </FieldCard>
      )}
      {method === "nts_ratio" && (
        <>
          <Money
            label={`${who} 당시 국세청장 고시가액`}
            value={form.facilityNtsAtAcquisition}
            onChange={(v) => onChange({ facilityNtsAtAcquisition: v })}
          />
          <Money
            label="2009.2.4. 당시 국세청장 고시가액"
            value={form.facilityNtsAt2009}
            onChange={(v) => onChange({ facilityNtsAt2009: v })}
          />
        </>
      )}
      {facilityFormNeedsManualIndex(form) && (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            생산자물가지수 표는 {PPI_MONTHLY_LAST_MONTH.replace("-", ".")}.까지 있습니다. 표에 없는 달이 있어, 한국은행이
            공표한 같은 기준년의 지수를 필요한 달 모두 입력하세요.
          </p>
          {months.map(([key, month]) => (
            <FieldCard key={key} label={`${month} 생산자물가지수`} required hint="소수 둘째 자리까지">
              <DecimalInput
                value={form[key]}
                onChange={(v) => onChange({ [key]: v })}
                placeholder="지수 입력"
                aria-label={`${month} 생산자물가지수`}
              />
            </FieldCard>
          ))}
        </>
      )}
    </>
  );
}
