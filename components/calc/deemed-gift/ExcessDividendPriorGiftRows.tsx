"use client";

/**
 * §41의2 — 증여세(구법 ③ 비교 · 현행 ② 정산)에 §47②로 가산할 동일인 10년 이내 사전증여.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { isExcessDividendAnnualPrior } from "@/lib/tax-engine/gift-deemed/excess-dividend-annual";
import type { EdPriorGiftRow } from "./deemed-form-rows";
import type { R6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";

type Props = {
  rows: EdPriorGiftRow[];
  onChange: (rows: EdPriorGiftRow[]) => void;
  /** 조부모 증여(세대생략) — 당시 §57 할증세액 칸을 보인다 */
  needsSurcharge: boolean;
  /** 당해 배당 지급일 — §43② 1년 합산 칸의 노출 조건 */
  dividendDate: string;
  /** §58 R-6 — 「그 회차 납부세액공제」·「그 회차 증여세 과세가액」 칸을 여는 증여일(⑧·⑫와 같은 판정) */
  r6Dates: R6PriorInputDates;
};

const BUTTON =
  "rounded-md border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 px-3 py-1 text-xs font-medium text-violet-800 dark:text-violet-200 hover:bg-violet-100/60";

export function ExcessDividendPriorGiftRows({ rows, onChange, needsSurcharge, dividendDate, r6Dates }: Props) {
  const update = (i: number, patch: Partial<EdPriorGiftRow>) =>
    onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const add = () =>
    onChange([
      ...rows,
      { id: crypto.randomUUID(), giftDate: "", giftAmount: "", giftTaxBase: "", computedTax: "", surcharge: "" },
    ]);

  return (
    <div
      className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-800 dark:bg-violet-950/40"
      data-testid="ed-prior-gifts"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
          같은 증여자에게서 받은 사전증여 (§47②)
        </p>
        <button type="button" onClick={add} data-testid="ed-prior-add" className={BUTTON}>
          + 사전증여 추가
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        증여자가 직계존속이면 그 배우자에게서 받은 증여도 넣습니다. 이전에 과세된 초과배당은 초과배당금액 전액을
        증여재산가액으로 넣고, 증여세액이 소득세 상당액보다 적어 과세되지 않은 초과배당은 넣지 않습니다. 10년이 지났어도 그 뒤
        회차가 합산한 증여(그 회차 과세표준에 들어 있는 증여)는 넣습니다 — 납부세액공제 계산에 씁니다.
      </p>

      {rows.map((row, i) => (
        <div
          key={row.id}
          data-testid={`ed-prior-row-${i}`}
          className="space-y-2 rounded-md border border-violet-200 bg-white/70 p-2 dark:border-violet-800 dark:bg-white/5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-violet-800 dark:text-violet-200">사전증여 {i + 1}</span>
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
              data-testid={`ed-prior-delete-${i}`}
              className="text-xs font-medium text-rose-700 hover:text-rose-800 dark:text-rose-400"
            >
              × 삭제
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="whitespace-nowrap text-xs text-muted-foreground">증여일</label>
            <DateInput value={row.giftDate} onChange={(v) => update(i, { giftDate: v })} data-testid={`ed-prior-date-${i}`} />
          </div>
          <CurrencyInput
            label="증여재산가액"
            value={row.giftAmount}
            onChange={(v) => update(i, { giftAmount: v })}
            data-testid={`ed-prior-amount-${i}`}
          />
          <CurrencyInput
            label="당시 증여세 과세표준"
            value={row.giftTaxBase}
            onChange={(v) => update(i, { giftTaxBase: v })}
            hint="그 회차 신고서의 과세표준(그 회차에서 합산한 이전 증여분 포함). 없으면 0"
            data-testid={`ed-prior-base-${i}`}
          />
          <CurrencyInput
            label="당시 증여세 산출세액"
            value={row.computedTax}
            onChange={(v) => update(i, { computedTax: v })}
            hint="세대생략 할증을 더하기 전 금액. 없으면 0"
            data-testid={`ed-prior-tax-${i}`}
          />
          {needsSurcharge && (
            <CurrencyInput
              label="당시 세대생략 할증세액 (§57)"
              value={row.surcharge}
              onChange={(v) => update(i, { surcharge: v })}
              hint="없으면 0"
              data-testid={`ed-prior-surcharge-${i}`}
            />
          )}
          {r6Dates.roundCreditDates.includes(row.giftDate) && (
            <CurrencyInput
              label="그 회차 납부세액공제 (§58)"
              value={row.roundPriorTaxCredit ?? ""}
              onChange={(v) => update(i, { roundPriorTaxCredit: v })}
              hint="그 회차 신고서·결정 내역에서 앞 회차 증여세로 공제받은 금액. 앞 회차를 합산하지 않았으면 0"
              data-testid={`ed-prior-round-tax-credit-${i}`}
            />
          )}
          {r6Dates.taxableValueDate === row.giftDate && (
            <CurrencyInput
              label="그 회차 증여세 과세가액"
              value={row.roundGiftTaxableValue ?? ""}
              onChange={(v) => update(i, { roundGiftTaxableValue: v })}
              hint="그 회차 신고서·결정 내역의 과세가액(앞 회차 가산액 포함). 증여자가 대납한 증여세를 더했다면 그 금액은 뺀 값"
              data-testid={`ed-prior-round-taxable-value-${i}`}
            />
          )}
          {isExcessDividendAnnualPrior(dividendDate, row.giftDate) && (
            <ToggleCard
              tone="violet"
              checked={!!row.isExcessDividend}
              onCheckedChange={(v) => update(i, { isExcessDividend: v })}
              title="과세된 초과배당 (§43② 1년 합산)"
              description="합산한 초과배당금액에 율표를 곱해 소득세 상당액을 구합니다. 증여재산가액에는 그 회차의 초과배당금액을 넣습니다"
              data-testid={`ed-prior-excess-${i}`}
            >
              <CurrencyInput
                label="당시 산출세액에서 공제한 소득세 상당액"
                value={row.creditedIncomeTax ?? ""}
                onChange={(v) => update(i, { creditedIncomeTax: v })}
                data-testid={`ed-prior-credited-${i}`}
              />
            </ToggleCard>
          )}
        </div>
      ))}
    </div>
  );
}
