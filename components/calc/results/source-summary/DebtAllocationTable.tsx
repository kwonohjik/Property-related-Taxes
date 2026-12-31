/**
 * Table C — 채무 등의 협의분할 내역 (이미지 35 상단).
 *
 * 4분류 그룹화 (financial / tax / personal / funeral) + 소계 + 합계.
 * 기존 DebtAllocationResultCard와 역할 분리: 본 카드 = 원시 자료 echo / 기존 = 안분 결과 강조.
 */
"use client";

import type { DebtItem, Heir, DebtCategory } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isFuneralBonganSeparateEra } from "@/lib/tax-engine/inheritance-gift-common";
import {
  DEBT_CATEGORY_LABEL,
  DEBT_CATEGORY_ORDER,
} from "./source-summary-constants";
import {
  findAllocationAmount,
  formatCellOrDash,
  formatIncurredDate,
  sumAllocationByHeir,
} from "./source-summary-helpers";
import type { CollateralDebtDisplayRow } from "@/lib/calc/collateral-debt-display";

interface Props {
  debtItems: CollateralDebtDisplayRow[];
  heirs: Heir[];
  deathDate?: string;
}

function formatDeathDate(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(iso);
  if (!m) return iso;
  return `${m[1]}.${Number(m[2])}.${Number(m[3])}.`;
}

function buildNote(item: DebtItem, deathDate?: string): string {
  const parts: string[] = [];
  if (item.incurredDate) parts.push(formatIncurredDate(item.incurredDate));
  if (item.category === "funeral") {
    if (!isFuneralBonganSeparateEra(deathDate)) parts.push("(봉안 포함 합산 한도 1,000만)");
    else parts.push(item.isBongan ? "(봉안시설 한도 500만)" : "(장례비 한도 1,000만)");
  }
  return parts.join(" ");
}

export function DebtAllocationTable({ debtItems, heirs, deathDate }: Props) {
  if (!debtItems || debtItems.length === 0) return null;

  const groupItems = (cat: DebtCategory) =>
    debtItems.filter((d) => d.category === cat);
  const nonEmptyGroups = DEBT_CATEGORY_ORDER.filter(
    (cat) => groupItems(cat).length > 0,
  );

  const totalAmount = debtItems.reduce((acc, d) => acc + d.amount, 0);
  const totalByHeir = (heirId: string) =>
    debtItems.reduce(
      (acc, d) => acc + findAllocationAmount(d.heirAllocations, heirId),
      0,
    );

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-2">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          (3) 채무 등의 협의분할 내역
        </h4>
        {deathDate && (
          <span className="text-xs text-slate-600 dark:text-slate-400">
            (상속개시일 : {formatDeathDate(deathDate)})
          </span>
        )}
      </div>
      <table className="w-full text-xs" data-testid="debt-allocation-table">
        <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <tr>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center break-keep">구분</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center break-keep">채권자 주소</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center break-keep">채권자등</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">금액</th>
            {heirs.map((h) => (
              <th
                key={h.id}
                className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap"
              >
                {h.name ?? h.relation}
              </th>
            ))}
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">비고</th>
          </tr>
        </thead>
        <tbody>
          {nonEmptyGroups.map((cat) => {
            const items = groupItems(cat);
            const groupAmount = items.reduce((a, d) => a + d.amount, 0);
            return (
              <DebtGroupRows
                key={cat}
                category={cat}
                items={items}
                heirs={heirs}
                groupAmount={groupAmount}
                deathDate={deathDate}
              />
            );
          })}
          {/* 합계 */}
          <tr className="bg-amber-50 font-semibold dark:bg-amber-950/40">
            <td
              colSpan={3}
              className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center"
            >
              합계
            </td>
            <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {totalAmount.toLocaleString("ko-KR")}
            </td>
            {heirs.map((h) => (
              <td
                key={h.id}
                className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap"
              >
                {formatCellOrDash(totalByHeir(h.id))}
              </td>
            ))}
            <td className="border border-slate-200 dark:border-slate-700"></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function DebtGroupRows({
  category,
  items,
  heirs,
  groupAmount,
  deathDate,
}: {
  deathDate?: string;
  category: DebtCategory;
  items: CollateralDebtDisplayRow[];
  heirs: Heir[];
  groupAmount: number;
}) {
  return (
    <>
      {items.map((item) => (
        <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
          <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center break-keep text-slate-600 dark:text-slate-400">
            {DEBT_CATEGORY_LABEL[category]}
          </td>
          <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 break-keep">
            {formatCellOrDash(item.creditorAddress)}
          </td>
          <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 break-keep">{item.creditorName ?? item.name}</td>
          <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
            {item.amount.toLocaleString("ko-KR")}
          </td>
          {heirs.map((h) => (
            <td
              key={h.id}
              className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap"
            >
              {formatCellOrDash(findAllocationAmount(item.heirAllocations, h.id))}
            </td>
          ))}
          <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center text-slate-600 dark:text-slate-400">
            {buildNote(item, deathDate)}
          </td>
        </tr>
      ))}
      <tr className="bg-slate-100 dark:bg-slate-800 font-medium">
        <td
          colSpan={3}
          className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center"
        >
          {DEBT_CATEGORY_LABEL[category]} 소계
        </td>
        <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
          {groupAmount.toLocaleString("ko-KR")}
        </td>
        {heirs.map((h) => (
          <td
            key={h.id}
            className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap"
          >
            {formatCellOrDash(sumAllocationByHeir(items, h.id))}
          </td>
        ))}
        <td className="border border-slate-200 dark:border-slate-700"></td>
      </tr>
    </>
  );
}
