"use client";

/**
 * 연부연납 담보 — 납세담보제공서에 옮겨 적는 값. 세액 계산에는 쓰지 않는다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { COLLATERAL_KINDS, type CollateralKind, type InstallmentCollateralForm } from "@/lib/calc/collateral-form-data";

const FIELD = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";

export function InstallmentCollateralFields({
  value,
  onChange,
}: {
  value: InstallmentCollateralForm | undefined;
  onChange: (next: InstallmentCollateralForm) => void;
}) {
  const v = value ?? {};
  const patch = (p: Partial<InstallmentCollateralForm>) => onChange({ ...v, ...p });
  const text = (label: string, key: "quantity" | "method" | "location") => (
    <FieldCard label={label}>
      <input aria-label={label} className={FIELD} value={v[key] ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => patch({ [key]: e.target.value })} />
    </FieldCard>
  );
  return (
    <div className="space-y-2" data-testid="installment-collateral">
      <p className="text-xs font-semibold">담보 (선택 — 납세담보제공서에 옮겨 적습니다)</p>
      <FieldCard label="담보 종류" hint="국세징수법 §18① — 연부연납 담보(상증법 §71①)">
        <select aria-label="담보 종류" className={FIELD} value={v.kind ?? ""} onChange={(e) => patch({ kind: (e.target.value || undefined) as CollateralKind | undefined })}>
          <option value="">선택 안 함</option>
          {COLLATERAL_KINDS.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      </FieldCard>
      {text("수량 또는 면적", "quantity")}
      <CurrencyInput label="제공 금액" value={v.amount ?? ""} onChange={(amount) => patch({ amount })} />
      {text("제공 금액 산정 방법", "method")}
      {text("소재지", "location")}
    </div>
  );
}
