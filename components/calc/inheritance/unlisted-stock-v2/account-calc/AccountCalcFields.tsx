"use client";

/** 「평가액 계산」 모달의 계정별 입력 칸 — 숫자 칸은 `ACCOUNT_CALC_FIELDS`, 조회·일정이 필요한 계정만 전용 위젯을 더한다. */

import { useState } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { PvScheduleFields } from "@/components/calc/shared/PvScheduleFields";
import { AddressSearch } from "@/components/ui/address-search";
import { accountCalcSide, hasRentalComparison } from "@/lib/tax-engine/property-valuation/account-valuation";
import type { AccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";
import { ACCOUNT_CALC_FIELDS, type AccountCalcFieldSpec } from "./account-calc-options";

export interface AccountCalcFieldsProps {
  rowId: string;
  calc: AccountCalc;
  /** 평가기준일 YYYY-MM-DD */
  evaluationISO?: string;
  taxKind: "inheritance" | "gift";
  onPatch: (patch: Partial<AccountCalc>) => void;
}

const RENTAL: AccountCalcFieldSpec = {
  key: "rentalValue",
  label: "임대료 등 환산가액",
  hint: "임대 중이면 1년간 임대료를 환산율로 나눈 금액에 임대보증금을 더해 넣습니다(상증법 §61⑤). 큰 금액을 씁니다. 아니면 비워 둡니다.",
};
const SECURED: AccountCalcFieldSpec = {
  key: "securedAmount",
  label: "담보 채권액 등",
  hint: "저당권·질권·전세권 등이 설정된 재산이면 담보하는 채권액 등을 넣습니다(상증법 §66). 큰 금액을 씁니다. 없으면 비워 둡니다.",
};

/** 소수 칸 — 저장값은 숫자라 「57.」처럼 입력 중인 글자를 따로 들고 있어야 소수점이 지워지지 않는다 */
function DecimalField({ value, onChange, label, testId }: { value?: number; onChange: (v?: number) => void; label: string; testId: string }) {
  const [draft, setDraft] = useState("");
  const shown = (parseDecimal(draft) || undefined) === value ? draft : value === undefined ? "" : String(value);
  return (
    <DecimalInput
      value={shown}
      onChange={(v) => {
        setDraft(v);
        onChange(parseDecimal(v) || undefined);
      }}
      placeholder={label}
      thousandSeparator
      aria-label={label}
      data-testid={testId}
    />
  );
}

export function AccountCalcFields({ rowId, calc, evaluationISO, taxKind, onPatch }: AccountCalcFieldsProps) {
  const field = (spec: AccountCalcFieldSpec) => (
    <FieldCard key={spec.key} label={spec.label} unit={spec.unit ?? "원"} hint={spec.hint}>
      {spec.unit ? (
        <DecimalField
          value={calc[spec.key]}
          onChange={(v) => onPatch({ [spec.key]: v })}
          label={spec.label}
          testId={`delta-calc-${spec.key}`}
        />
      ) : (
        <CurrencyInput
          label={spec.label}
          value={calc[spec.key] ? String(calc[spec.key]) : ""}
          onChange={(v) => onPatch({ [spec.key]: parseAmount(v) || undefined })}
          hideLabel
          hideUnit
          data-testid={`delta-calc-${spec.key}`}
        />
      )}
    </FieldCard>
  );
  const specs = calc.kind === "structure" && calc.useLocalStandard ? [] : ACCOUNT_CALC_FIELDS[calc.kind];

  return (
    <div className="space-y-3">
      {calc.kind === "land" && (
        <FieldCard label="소재지" hint="주소를 고르면 개별공시지가를 조회할 수 있습니다.">
          <AddressSearch
            value={{ road: "", jibun: calc.jibun ?? "", building: "", detail: "", lng: "", lat: "" }}
            onChange={(v) => onPatch({ jibun: v.jibun || undefined })}
            disableUnits
          />
        </FieldCard>
      )}
      {calc.kind === "structure" && (
        <ToggleCard
          tone="emerald"
          title="재취득가액등을 산정하기 어려움"
          description="지방세 시가표준액으로 평가합니다 (상증령 §51④)"
          checked={calc.useLocalStandard === true}
          onCheckedChange={(on) => onPatch({ useLocalStandard: on || undefined })}
          data-testid="delta-calc-useLocalStandard"
        >
          {field({ key: "localStandardValue", label: "지방세 시가표준액" })}
        </ToggleCard>
      )}
      {calc.kind === "receivable_pv" && (
        <>
          <ToggleCard
            tone="violet"
            title="회수기간이 정해지지 않은 시설물이용권 입회금·보증금"
            description="회수기간을 5년으로 보고 할인합니다 (상증칙 §18의2②1호 후단)"
            checked={calc.termUndetermined === true}
            onCheckedChange={(on) => onPatch({ termUndetermined: on || undefined })}
            data-testid="delta-calc-termUndetermined"
          >
            {field({ key: "principal", label: "입회금·보증금 원본" })}
          </ToggleCard>
          {!calc.termUndetermined && (
            <>
              <ToggleCard
                tone="violet"
                title="회사정리절차 등으로 내용이 변경된 채권"
                description="회수기간이 짧아도 현재가치로 할인합니다"
                checked={calc.contentChanged === true}
                onCheckedChange={(on) => onPatch({ contentChanged: on || undefined })}
                data-testid="delta-calc-contentChanged"
              />
              <PvScheduleFields
                rows={(calc.schedule ?? []).map((s) => ({ date: s.recoverDate, amount: s.amount }))}
                onUpdate={(idx, p) =>
                  onPatch({
                    schedule: (calc.schedule ?? []).map((s, i) =>
                      i === idx ? { recoverDate: p.date ?? s.recoverDate, amount: p.amount ?? s.amount } : s,
                    ),
                  })
                }
                onAdd={() => onPatch({ schedule: [...(calc.schedule ?? []), { recoverDate: "", amount: 0 }] })}
                onRemove={(idx) => onPatch({ schedule: (calc.schedule ?? []).filter((_, i) => i !== idx) })}
                testIdPrefix="delta-calc-pv"
                title="연도별 회수 일정 (원본 + 이자상당액, 회수불가능한 금액 제외)"
                amountLabel="회수금액"
                addLabel="+ 회수 연도 추가"
              />
            </>
          )}
        </>
      )}

      {specs.map(field)}

      {calc.kind === "land" && (
        <LandPriceLookupField
          pricePerSqm={calc.unitPrice ? String(calc.unitPrice) : ""}
          onPricePerSqmChange={(v) => onPatch({ unitPrice: parseAmount(v) || undefined })}
          area={calc.area}
          referenceDate={evaluationISO}
          jibun={calc.jibun}
          pricePerSqmTestId="delta-calc-unitPrice"
        />
      )}
      {calc.kind === "building" && (
        <div className="flex justify-end">
          <BuildingStdPriceModalButton
            lockedTaxType="inheritance_gift"
            inheritanceGiftKind={taxKind}
            snapshotKey={`bsp-unlisted-delta-${rowId}`}
            prefill={{ transferDate: evaluationISO }}
            onApply={(standardValue) => onPatch({ standardValue })}
          />
        </div>
      )}
      {hasRentalComparison(calc.kind) && field(RENTAL)}
      {accountCalcSide(calc.kind) === "asset" && field(SECURED)}
    </div>
  );
}
