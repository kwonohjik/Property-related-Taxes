"use client";

/** 상증령 §38⑨ 차감 입력 — 2호(매각대금)·3호(출연받은 재산의 가액). 1호는 연도별이라 운용소득 칸에 있다 */

import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { SALE_EXCLUSION_ORDER_ERROR, lossExclusionError } from "@/lib/tax-engine/deductions/public-interest-loss-exclusion";
import { AmountField } from "./AmountField";

export const LOSS_EXCLUSION_DESCRIPTION =
  "이사·사용인의 불법행위(출연자와 그 친족 등 상증령 §2의2①1호 관계인 자의 불법행위는 제외) 또는 분실·도난으로 직접 공익목적사업에 사용할 수 없게 된 금액이 있는 경우";

export interface SaleExclusionForm {
  use: boolean;
  within1y: string;
  within2y: string;
}
export interface MandatoryExclusionForm {
  use: boolean;
  amount: string;
}

export const INITIAL_SALE_EXCLUSION: SaleExclusionForm = { use: false, within1y: "", within2y: "" };
export const INITIAL_MANDATORY_EXCLUSION: MandatoryExclusionForm = { use: false, amount: "" };

export function getSaleExclusionMissing(form: SaleExclusionForm, proceeds: string): string[] {
  if (!form.use) return [];
  if (form.within1y.trim() === "" || form.within2y.trim() === "")
    return ["매각대금 §38⑨ 차감액: 1년·2년 칸을 모두 입력하세요 (없으면 0)"];
  const [one, two, base] = [form.within1y, form.within2y, proceeds].map(parseAmount);
  const error = lossExclusionError(Math.max(one, two), base, "매각대금") ?? (two < one ? SALE_EXCLUSION_ORDER_ERROR : null);
  return error ? [error] : [];
}

export function getMandatoryExclusionMissing(form: MandatoryExclusionForm, assetBase: string): string[] {
  if (!form.use) return [];
  if (form.amount.trim() === "") return ["출연받은 재산의 가액에서 뺄 §38⑨ 차감액을 입력하세요"];
  const error = lossExclusionError(parseAmount(form.amount), parseAmount(assetBase), "출연받은 재산의 가액");
  return error ? [error] : [];
}

export const toSaleExclusion = (form: SaleExclusionForm) =>
  form.use ? { within1y: parseAmount(form.within1y), within2y: parseAmount(form.within2y) } : undefined;

export const toMandatoryExclusion = (form: MandatoryExclusionForm) => (form.use ? parseAmount(form.amount) : undefined);

export function SaleExclusionFields({ form, onChange }: { form: SaleExclusionForm; onChange: (next: SaleExclusionForm) => void }) {
  return (
    <ToggleCard
      tone="violet"
      title="매각대금에서 §38⑨ 차감"
      description={LOSS_EXCLUSION_DESCRIPTION}
      checked={form.use}
      onCheckedChange={(use) => onChange({ ...form, use })}
      data-testid="pn-sale-exclusion"
    >
      <div className="space-y-3">
        <AmountField
          label="1년 판정에서 뺄 금액"
          hint="1년 이내 30% 기준에서 뺄 금액입니다 (없으면 0)."
          value={form.within1y}
          onChange={(within1y) => onChange({ ...form, within1y })}
          testId="pn-sale-excluded-1y"
        />
        <AmountField
          label="2년 판정에서 뺄 금액 (누계)"
          hint="2년 이내 60% 기준에서 뺄 금액입니다 — 1년 판정에서 뺀 금액을 포함합니다."
          value={form.within2y}
          onChange={(within2y) => onChange({ ...form, within2y })}
          testId="pn-sale-excluded-2y"
        />
      </div>
    </ToggleCard>
  );
}

export function MandatoryExclusionFields({
  form,
  onChange,
}: {
  form: MandatoryExclusionForm;
  onChange: (next: MandatoryExclusionForm) => void;
}) {
  return (
    <ToggleCard
      tone="rose"
      title="출연재산 가액에서 §38⑨ 차감"
      description={LOSS_EXCLUSION_DESCRIPTION}
      checked={form.use}
      onCheckedChange={(use) => onChange({ ...form, use })}
      data-testid="pn-md-exclusion"
    >
      <AmountField
        label="가액에서 뺄 금액"
        hint="위에 입력한 가액(직전 사업연도 종료일 재무상태표 기준)에서 이미 빠진 금액은 다시 넣지 않습니다."
        value={form.amount}
        onChange={(amount) => onChange({ ...form, amount })}
        testId="pn-md-excluded"
      />
    </ToggleCard>
  );
}
