"use client";

/** 입금 건별 재입금액 — 자동 판정을 보여 주고 건별로 고친다. 한 쪽만 그려 수천 건에서도 입력이 느려지지 않게 한다 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { PassbookDepositRow } from "@/lib/tax-engine/passbook-withdrawal";

const PAGE_SIZE = 50;
const NUM = "px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap";
type Filter = "all" | "separate" | "edited";

function reasonOf(d: PassbookDepositRow, edited: boolean): string {
  if (edited) return "직접 고침";
  if (d.separateReason) return `적요 「${d.separateReason}」 — 별도 조성`;
  if (d.sources.length === 0) return "앞서 출금한 돈 없음";
  const [first, ...rest] = d.sources;
  return `${first.date} ${first.account} 출금${rest.length > 0 ? ` 외 ${rest.length}건` : ""}`;
}

export function PassbookDepositTable({
  deposits,
  overrides,
  onChange,
}: {
  deposits: PassbookDepositRow[];
  overrides: Record<string, number>;
  onChange: (id: string, redeposit: number | undefined) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const isEdited = (d: PassbookDepositRow) => overrides[d.id] !== undefined;
  const shown = deposits.filter((d) => filter === "all" || (filter === "separate" ? d.separate > 0 : isEdited(d)));
  const current = Math.min(page, Math.max(1, Math.ceil(shown.length / PAGE_SIZE)));

  return (
    <div className="space-y-2" data-testid="passbook-deposits">
      <RadioCardGroup
        name="passbook-deposit-filter"
        layout="inline"
        tone="violet"
        aria-label="입금 내역 보기"
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setPage(1);
        }}
        options={[
          { value: "all", label: `전체 ${deposits.length}건` },
          { value: "separate", label: `별도 조성 있음 ${deposits.filter((d) => d.separate > 0).length}건` },
          { value: "edited", label: `고친 건 ${deposits.filter(isEdited).length}건` },
        ]}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className="px-2 py-1 text-left font-medium">입금일 · 통장</th>
              <th className="px-2 py-1 text-right font-medium">입금액</th>
              <th className="px-2 py-1 text-right font-medium">재입금액</th>
              <th className="px-2 py-1 text-right font-medium">별도 조성</th>
              <th className="px-2 py-1 text-left font-medium">판정 근거</th>
              <th className="px-2 py-1" />
            </tr>
          </thead>
          <tbody>
            {shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((d) => (
              <tr key={d.id} className="border-b border-border" data-testid={`passbook-deposit-row-${d.date}`}>
                <td className="px-2 py-1">
                  <span className="whitespace-nowrap">{d.date} · {d.account}</span>
                  {d.memo && <span className="block text-caption text-muted-foreground">{d.memo}</span>}
                </td>
                <td className={NUM}>{d.deposit.toLocaleString("ko-KR")}</td>
                <td className="min-w-36 px-2 py-1">
                  <CurrencyInput
                    label={`${d.date} ${d.account} 재입금액`}
                    hideLabel
                    hideUnit
                    placeholder="재입금액"
                    value={String(d.redeposit)}
                    onChange={(v) => onChange(d.id, Math.min(parseAmount(v), d.deposit))}
                  />
                </td>
                <td className={NUM}>{d.separate.toLocaleString("ko-KR")}</td>
                <td className="px-2 py-1 text-muted-foreground">{reasonOf(d, isEdited(d))}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right">
                  {isEdited(d) ? (
                    <Button type="button" variant="outline" size="xs" onClick={() => onChange(d.id, undefined)}>자동값으로</Button>
                  ) : (
                    d.redeposit > 0 && (
                      <Button type="button" variant="outline" size="xs" onClick={() => onChange(d.id, 0)}>전액 별도 조성</Button>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={current} pageSize={PAGE_SIZE} totalCount={shown.length} onChange={setPage} />
    </div>
  );
}
