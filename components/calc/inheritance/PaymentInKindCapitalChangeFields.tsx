"use client";

/**
 * 물납 수납가액 — 상속개시 후 수납 전 증자·감자 입력 (상증령 §75①1호 · 상증칙 §20의2)
 * PaymentInKindInputSection의 「유가증권 수납가액 계산」 토글 안에서 렌더.
 * 결과 블록(PaymentInKindAcceptanceBlock)이 엔진 calcSecuritiesAcceptance로 1주당 수납가액·물납할 주식 수를 계산한다.
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { Button } from "@/components/ui/button";
import { isIssueKind, isPaidKind } from "@/lib/calc/payment-in-kind-capital-change";
import type { CapitalChangeKind } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";
import type { FormState, FormSet, PaymentInKindCapitalChangeForm } from "./shared";

let nextId = 0;
const newId = () => `pik-cc-${Date.now()}-${++nextId}`;

const KIND_OPTIONS: { value: CapitalChangeKind; label: string }[] = [
  { value: "free_issue", label: "무상증자" },
  { value: "paid_issue", label: "유상증자" },
  { value: "free_reduction", label: "무상감자" },
  { value: "paid_reduction", label: "유상감자" },
];

function CapitalChangeRow({
  row,
  index,
  onChange,
  onRemove,
}: {
  row: PaymentInKindCapitalChangeForm;
  index: number;
  onChange: (patch: Partial<PaymentInKindCapitalChangeForm>) => void;
  onRemove: () => void;
}) {
  const issue = isIssueKind(row.kind);
  return (
    <div
      className="rounded-md border border-sky-200 dark:border-sky-800 bg-white dark:bg-sky-950/30 p-2.5 space-y-2"
      data-testid={`pik-cc-row-${index}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-sky-800 dark:text-sky-200">{index + 1}번째 (일어난 순서)</span>
        <button
          type="button"
          onClick={onRemove}
          className="ml-auto text-micro text-rose-700 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 font-medium"
          data-testid={`pik-cc-remove-${index}`}
          aria-label={`${index + 1}번째 증자·감자 삭제`}
        >
          삭제
        </button>
      </div>
      <RadioCardGroup
        name={`pik-cc-kind-${row.id}`}
        tone="sky"
        layout="inline"
        options={KIND_OPTIONS}
        value={row.kind}
        onChange={(v) => onChange({ kind: v })}
      />
      <FieldCard
        label={issue ? "구주식 1주당 신주배정수" : "구주식 1주당 감자주식수"}
        hint={
          issue
            ? "구주식 1주에 배정된 신주 수(소수). 10주당 4주 배정이면 0.4."
            : "구주식 1주당 줄어든 주식 수(소수, 1 미만). 10주당 2주 감자면 0.2."
        }
      >
        <DecimalInput
          value={row.ratio}
          onChange={(v) => onChange({ ratio: v })}
          data-testid={`pik-cc-ratio-${index}`}
        />
      </FieldCard>
      {isPaidKind(row.kind) && (
        <FieldCard
          label={row.kind === "paid_issue" ? "신주 1주당 주금납입액" : "1주당 지급금액"}
          hint={row.kind === "paid_issue" ? "유상증자 신주 1주를 받으며 낸 금액(원)." : "감자로 소각한 주식 1주당 받은 금액(원)."}
        >
          <CurrencyInput
            label={row.kind === "paid_issue" ? "신주 1주당 주금납입액" : "1주당 지급금액"}
            hideLabel
            value={row.amount}
            onChange={(v) => onChange({ amount: v })}
          />
        </FieldCard>
      )}
      {issue && (
        <ToggleCard
          tone="sky"
          size="sm"
          title="공모증자·특별법 증자의 신주 발행"
          description="「자본시장과 금융투자업에 관한 법률」 제119조에 따른 공모증자나 특별법에 따른 증자로 발행한 신주면 수납가액 산식을 적용하지 않습니다(상증칙 §20의2②)."
          checked={row.excluded}
          onCheckedChange={(v) => onChange({ excluded: v })}
          data-testid={`pik-cc-excluded-${index}`}
        />
      )}
    </div>
  );
}

export function PaymentInKindCapitalChangeFields({ form, set }: { form: FormState; set: FormSet }) {
  const rows = form.paymentInKindSecCapitalChanges;
  const update = (i: number, patch: Partial<PaymentInKindCapitalChangeForm>) =>
    set({ paymentInKindSecCapitalChanges: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <ToggleCard
      tone="sky"
      size="sm"
      title="상속개시 후 증자·감자 있음 (상증령 §75①1호)"
      description="상속개시일부터 수납 전까지 발행 법인이 신주를 발행하거나 주식을 감소시켰으면 1주당 수납가액을 상증칙 §20의2 산식으로 환산합니다. 여러 번이면 일어난 순서대로 넣습니다(건마다 원 미만 버림)."
      checked={form.paymentInKindSecCapitalChangeEnabled}
      onCheckedChange={(v) =>
        set(
          v && rows.length === 0
            ? {
                paymentInKindSecCapitalChangeEnabled: true,
                paymentInKindSecCapitalChanges: [{ id: newId(), kind: "free_issue", ratio: "", amount: "", excluded: false }],
              }
            : { paymentInKindSecCapitalChangeEnabled: v },
        )
      }
      data-testid="pik-cc-toggle"
    >
      <div className="space-y-2 pt-1">
        {rows.map((row, i) => (
          <CapitalChangeRow
            key={row.id}
            row={row}
            index={i}
            onChange={(patch) => update(i, patch)}
            onRemove={() => set({ paymentInKindSecCapitalChanges: rows.filter((_, j) => j !== i) })}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            set({
              paymentInKindSecCapitalChanges: [
                ...rows,
                { id: newId(), kind: "free_issue", ratio: "", amount: "", excluded: false },
              ],
            })
          }
          className="w-full text-xs border-sky-300 text-sky-700 dark:border-sky-600 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-900/30"
          data-testid="pik-cc-add"
        >
          + 증자·감자 추가
        </Button>
        <FieldCard
          label="물납 신청 시점 보유 주식 수"
          hint="증자·감자 후 지금 가진 그 종목 주식 수(신주 포함). 물납할 주식 수의 상한과 하락 판정에 씁니다 — 신·구주 구분 없이 물납할 수 있습니다."
        >
          <DecimalInput
            value={form.paymentInKindSecCurrentShares}
            onChange={(v) => set({ paymentInKindSecCurrentShares: v })}
            thousandSeparator
            unit="주"
            data-testid="pik-cc-current-shares"
          />
        </FieldCard>
      </div>
    </ToggleCard>
  );
}
