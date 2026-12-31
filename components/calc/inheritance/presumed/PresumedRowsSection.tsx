"use client";

/**
 * 추정상속재산 재산별 명세 — 받은 돈 1건 = 1행. 1년·2년 기간은 받은 날로 엔진(`presumedRowPeriod`)이 나눈다.
 * 계획: docs/00-pm/inheritance-presumed-item-rows.plan.md §3-1 · §3-5
 */
import { Fragment, useId, useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { passbookPeriod } from "@/lib/tax-engine/passbook-withdrawal";
import { presumedRowPeriod } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedCategory, PresumedDisposalRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import { PresumedLenderSelect } from "./PresumedLenderSelect";
import { PresumedUseEditor } from "./PresumedUseEditor";
import { PRESUMED_ROW_META, PRESUMED_ROW_PERIOD_LABEL } from "./presumed-row-meta";

let nextRowId = 0;
const newRow = (): PresumedDisposalRow => ({
  id: `row_${Date.now()}_${++nextRowId}`,
  name: "",
  receivedDate: "",
  amount: 0,
  verifiedUseAmount: 0,
});

export function PresumedRowsSection({
  category,
  rows,
  deathDate,
  onChange,
}: {
  category: PresumedCategory;
  rows: PresumedDisposalRow[];
  deathDate?: string;
  /** 행이 하나도 없으면 undefined — 저장된 이력과 같은 모양을 지킨다 */
  onChange: (rows: PresumedDisposalRow[] | undefined) => void;
}) {
  const uid = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  const meta = PRESUMED_ROW_META[category];
  const period = deathDate ? passbookPeriod(deathDate) : null;
  const patch = (id: string, p: Partial<PresumedDisposalRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const remove = (id: string) => {
    const rest = rows.filter((r) => r.id !== id);
    onChange(rest.length > 0 ? rest : undefined);
  };

  return (
    <ToneCard tone="violet" sectionNum={1} title={meta.title}>
      <p className="text-xs text-muted-foreground">{meta.guide}</p>
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-xs" data-testid="presumed-rows">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="pb-1 pr-2 font-medium">{meta.name}</th>
                <th id={`${uid}-date`} className="pb-1 pr-2 font-medium">{meta.date}</th>
                <th className="pb-1 pr-2 font-medium">{meta.amount}</th>
                <th className="pb-1 pr-2 font-medium">사용처 확인 금액</th>
                <th className="pb-1 pr-2 font-medium">기간</th>
                <th className="pb-1"><span className="sr-only">지우기</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const rowPeriod = presumedRowPeriod(row.receivedDate, deathDate);
                const open = openId === row.id;
                return (
                  <Fragment key={row.id}>
                  <tr className="align-top" data-testid={`presumed-row-${i}`}>
                    <td className="py-1 pr-2">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => patch(row.id, { name: e.target.value })}
                        aria-label={`${i + 1}번째 행 ${meta.name}`}
                        className="w-full min-w-28 rounded-md border border-input bg-background px-2 py-2 text-sm"
                      />
                      {category === "financial_debt" && (
                        <div className="mt-1">
                          <PresumedLenderSelect
                            value={row.lender}
                            label={`${i + 1}번째 행 채권자 구분`}
                            onChange={(lender) => patch(row.id, { lender })}
                            testId={`presumed-row-lender-${i}`}
                          />
                        </div>
                      )}
                    </td>
                    <td className="w-40 py-1 pr-2">
                      <DateInput
                        value={row.receivedDate}
                        onChange={(v) => patch(row.id, { receivedDate: v })}
                        aria-labelledby={`${uid}-date`}
                        data-testid={`presumed-row-date-${i}`}
                      />
                    </td>
                    <td className="w-36 py-1 pr-2">
                      <CurrencyInput
                        label={`${i + 1}번째 행 ${meta.amount}`}
                        hideLabel
                        hideUnit
                        value={row.amount > 0 ? String(row.amount) : ""}
                        onChange={(v) => patch(row.id, { amount: parseAmount(v) })}
                        data-testid={`presumed-row-amount-${i}`}
                      />
                    </td>
                    <td className="w-36 py-1 pr-2">
                      <CurrencyInput
                        label={`${i + 1}번째 행 사용처 확인 금액`}
                        hideLabel
                        hideUnit
                        placeholder="없으면 비움"
                        value={row.verifiedUseAmount > 0 ? String(row.verifiedUseAmount) : ""}
                        onChange={(v) => patch(row.id, { verifiedUseAmount: parseAmount(v) })}
                        disabled={(row.uses?.length ?? 0) > 0}
                        data-testid={`presumed-row-verified-${i}`}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="mt-1"
                        aria-expanded={open}
                        aria-label={`${i + 1}번째 행 사용처 소명`}
                        onClick={() => setOpenId(open ? null : row.id)}
                        data-testid={`presumed-row-uses-toggle-${i}`}
                      >
                        사용처 소명{row.uses?.length ? ` ${row.uses.length}건` : ""} {open ? "▲" : "▼"}
                      </Button>
                    </td>
                    <td className="py-3 pr-2 whitespace-nowrap" data-testid={`presumed-row-period-${i}`}>
                      {PRESUMED_ROW_PERIOD_LABEL[rowPeriod]}
                    </td>
                    <td className="py-2">
                      <Button type="button" variant="outline" size="xs" aria-label={`${i + 1}번째 행 지우기`} onClick={() => remove(row.id)}>
                        ✕
                      </Button>
                    </td>
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={6} className="pb-3">
                        <PresumedUseEditor
                          detail={row}
                          verified={row.verifiedUseAmount}
                          isDebt={category === "financial_debt"}
                          testId={`presumed-row-uses-${i}`}
                          onChange={(p, v) => patch(row.id, { ...p, ...(v === undefined ? {} : { verifiedUseAmount: v }) })}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={!deathDate} onClick={() => onChange([...rows, newRow()])} data-testid="presumed-row-add">
          {meta.add}
        </Button>
        <span className="text-xs text-muted-foreground">
          {period
            ? `1년 이내 ${period.from1Y} ~ ${period.to} · 2년 이내는 ${period.from2Y}부터`
            : "상속개시일을 먼저 입력하세요."}
        </span>
      </div>
    </ToneCard>
  );
}
