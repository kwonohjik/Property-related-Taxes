"use client";

/**
 * 법인의 사업용 고정자산 목록 — 별지 제1호서식 부표 2(가업용 자산 명세)에 옮겨 적는 값. 세액 계산에는 쓰지 않는다.
 */

import { Button } from "@/components/ui/button";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Row = NonNullable<EstateItem["corporateBusinessAssets"]>[number];

const KINDS: { value: Row["kind"]; label: string }[] = [
  { value: "land", label: "① 토지" },
  { value: "building", label: "② 건축물" },
  { value: "equipment", label: "③ 기계장치 등" },
];

const FIELD = "rounded-md border border-input bg-background px-2 py-1.5 text-sm";

export function CorporateBusinessAssetsList({ item, onUpdate }: { item: EstateItem; onUpdate: (next: EstateItem) => void }) {
  const rows = item.corporateBusinessAssets ?? [];
  const set = (next: Row[]) => onUpdate({ ...item, corporateBusinessAssets: next.length > 0 ? next : undefined });
  const patch = (i: number, p: Partial<Row>) => set(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));

  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-800 dark:bg-amber-950/20" data-testid="corp-biz-assets">
      <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">법인의 사업용 자산 목록 (선택)</p>
      <p className="text-micro text-amber-700 dark:text-amber-300">
        별지 제1호서식 부표 2(가업용 자산 명세)에 옮겨 적습니다. 사업에 직접 사용하는 고정자산만 적고 사업무관자산은 뺍니다. 세액 계산에는 쓰지 않습니다.
      </p>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-1 items-end gap-2 md:grid-cols-[9rem_1fr_12rem_auto]">
          <select aria-label={`자산 ${i + 1} 구분`} className={FIELD} value={r.kind} onChange={(e) => patch(i, { kind: e.target.value as Row["kind"] })}>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>{k.label}</option>
            ))}
          </select>
          <input
            aria-label={`자산 ${i + 1} 소재지·지목·명칭`}
            className={FIELD}
            value={r.name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => patch(i, { name: e.target.value })}
          />
          <CurrencyInput
            label={`자산 ${i + 1} 평가액`}
            value={r.value === undefined ? "" : String(r.value)}
            onChange={(v) => patch(i, { value: v === "" ? undefined : parseAmount(v) })}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => set(rows.filter((_, j) => j !== i))}>삭제</Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => set([...rows, { kind: "land", name: "" }])}>+ 자산 추가</Button>
    </div>
  );
}
