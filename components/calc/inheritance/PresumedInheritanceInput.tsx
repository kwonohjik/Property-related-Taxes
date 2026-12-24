"use client";

/**
 * PresumedInheritanceInput — 추정상속재산 §15 4종 카테고리 (요약 테이블 + 편집 모달)
 *
 * estate-asset-table-view.plan.md §4.2·§7 · ui.design.md §7.
 * 카드 나열 → 요약 테이블(종류·임계·가산액·분할) + 행 클릭 시 Dialog 모달.
 * 카테고리당 1건(추가 버튼, 이미 있으면 disabled). 추가 직후 모달 자동 오픈.
 *
 * 종합사례 PDF 책 1857 재현:
 *   - 부동산처분: 1년 385M + 2년 500M, 확인 600M → 108M 가산
 *   - 예금인출: 2년 1,500M, 확인 1,200M → 100M 가산
 *   - 기타재산: 1년 180M (200M 미만 → 임계 미발동, 0)
 *   - 채무 부담: 2년 1,000M, 확인 658M → 142M 가산
 *
 * 임계 자동 판정: 1년 ≥ 2억 OR 2년 ≥ 5억 → 발동. Min(처분금액 × 20%, 2억) 차감.
 *   1년 2억만 발동하면 소명대상이 1년 이내분이라 확인 금액도 1년 이내분만 뺀다 → 그때만 「1년 이내분」 칸을 묻는다.
 *   추정상속재산 가산 = max(0, 미소명 − 기준차감)
 *
 * 편집 창 내용은 `presumed/PresumedItemEditor.tsx`(재산별 명세 + 합계 칸 + 계산).
 */

import { useState } from "react";
import type {
  PresumedInheritanceItem,
  Heir,
  PresumedCategory,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { evaluatePresumedItem, hasPresumedAmount, presumedReasonLines } from "@/lib/tax-engine/presumed-inheritance";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { PRESUMED_CATEGORY_META } from "./presumed/presumed-category-meta";
import { PresumedItemEditor } from "./presumed/PresumedItemEditor";
import { PassbookImportDialog } from "./passbook/PassbookImportDialog";
import { usePassbookImport } from "./passbook/usePassbookImport";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PresumedInheritanceInputProps {
  items: PresumedInheritanceItem[];
  heirs: Heir[];
  /** 상속개시일 — 2003.1.1. 전이면 기준금액을 차감하지 않는다(엔진 evaluatePresumedItem) */
  deathDate?: string;
  onChange: (items: PresumedInheritanceItem[]) => void;
}

let nextId = 0;
const newId = () => `presumed_${Date.now()}_${++nextId}`;

// ============================================================
// 요약 테이블
// ============================================================

interface PresumedTableProps {
  items: PresumedInheritanceItem[];
  deathDate?: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function PresumedTable({ items, deathDate, selectedId, onSelect }: PresumedTableProps) {
  if (items.length === 0) return null;
  return (
    <div className="overflow-x-auto" role="group" aria-label="추정상속재산 목록">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700">
            <th className="py-2 text-left pl-3 text-gray-600 dark:text-gray-400 font-medium">종류</th>
            <th className="py-2 text-left pl-2 text-gray-600 dark:text-gray-400 font-medium">임계</th>
            <th className="py-2 text-right pr-2 text-gray-600 dark:text-gray-400 font-medium">가산액</th>
            <th className="py-2 text-left pl-2 text-gray-600 dark:text-gray-400 font-medium">분할</th>
            <th className="w-8 py-2 text-right pr-3 text-gray-600 dark:text-gray-400 font-medium text-micro">편집</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const meta = PRESUMED_CATEGORY_META[it.category];
            const result = evaluatePresumedItem(it, deathDate);
            const hasAllocation = (it.heirAllocations?.length ?? 0) > 0;
            const handleKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(it.id);
              }
            };
            return (
              <tr
                key={it.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(it.id)}
                onKeyDown={handleKeyDown}
                aria-label={`${meta.label} 편집`}
                className={
                  "cursor-pointer border-b border-gray-100 dark:border-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 " +
                  (it.id === selectedId
                    ? "bg-violet-50/70 dark:bg-violet-900/20"
                    : "hover:bg-gray-50 dark:hover:bg-gray-800/30")
                }
                data-testid={`presumed-table-row-${it.id}`}
              >
                <td className="pl-3 py-1.5 text-xs">
                  <span className={`inline-flex items-center text-micro px-1.5 py-0.5 rounded-full ${meta.chipClass}`}>
                    {meta.label}
                  </span>
                  {hasPresumedAmount(result) && result.outcome !== "added" && (
                    <p className="mt-0.5 text-caption text-muted-foreground" data-testid={`presumed-reason-${it.category}`}>
                      {presumedReasonLines(result)[0]}
                    </p>
                  )}
                </td>
                <td className="pl-2 py-1.5 text-xs">
                  <span
                    className={`text-micro px-1.5 py-0.5 rounded ${
                      result.thresholdTriggered
                        ? "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {result.thresholdTriggered ? "임계 발동" : "미발동"}
                  </span>
                </td>
                <td className="pr-2 py-1.5 text-xs text-right font-mono tabular-nums whitespace-nowrap">
                  {result.outcome === "needs_split" ? (
                    <span className="font-sans text-amber-800 dark:text-amber-300">입력 필요</span>
                  ) : result.addedAmount > 0 ? (
                    result.addedAmount.toLocaleString("ko-KR")
                  ) : (
                    <span className="text-gray-600 dark:text-gray-400">0</span>
                  )}
                </td>
                <td className="pl-2 py-1.5 text-xs">
                  {hasAllocation ? (
                    <span className="inline-flex items-center text-micro px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                      협의
                    </span>
                  ) : (
                    <span className="text-gray-600 dark:text-gray-400">—</span>
                  )}
                </td>
                <td className="pr-3 py-1.5 text-right text-gray-600 dark:text-gray-400 text-xs select-none">
                  ✎
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ============================================================
// 메인
// ============================================================

export function PresumedInheritanceInput({
  items,
  heirs,
  deathDate,
  onChange,
}: PresumedInheritanceInputProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [passbookOpen, setPassbookOpen] = useState(false);
  const passbook = usePassbookImport(deathDate); // 편집 창을 닫았다 열어도 올린 거래내역이 남게 여기서 들고 있는다

  const selectedIndex = items.findIndex((it) => it.id === selectedId);
  const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null;

  const add = (category: PresumedCategory) => {
    // 카테고리당 1건
    if (items.find((it) => it.category === category)) return;
    const item: PresumedInheritanceItem = {
      id: newId(),
      category,
      amountWithin1Y: 0,
      amountWithin2Y: 0,
      verifiedUseAmount: 0,
    };
    onChange([...items, item]);
    setSelectedId(item.id); // 추가 직후 모달 자동 오픈
  };

  const update = (idx: number, patch: Partial<PresumedInheritanceItem>) => {
    onChange(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const remove = (idx: number) => {
    const removedId = items[idx].id;
    onChange(items.filter((_, i) => i !== idx));
    if (selectedId === removedId) setSelectedId(null);
  };

  const results = items.map((it) => evaluatePresumedItem(it, deathDate));
  const total = results.reduce((s, r) => s + r.addedAmount, 0);

  return (
    <div className="space-y-3">
      {/* 카테고리별 추가 버튼 (카테고리당 1건 — 이미 있으면 disabled) */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PRESUMED_CATEGORY_META) as PresumedCategory[]).map((cat) => {
          const exists = !!items.find((it) => it.category === cat);
          const meta = PRESUMED_CATEGORY_META[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => add(cat)}
              disabled={exists}
              className={`text-xs px-2.5 py-1.5 rounded border ${
                exists
                  ? "opacity-40 cursor-not-allowed border-border text-muted-foreground"
                  : meta.buttonClass
              }`}
            >
              {exists ? "✓ " : "+ "}
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* 요약 테이블 또는 빈 안내 */}
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground italic px-2">
          해당하는 항목이 있으면 위 버튼으로 추가하세요.
        </p>
      ) : (
        <PresumedTable items={items} deathDate={deathDate} selectedId={selectedId} onSelect={setSelectedId} />
      )}

      {/* 편집 모달 */}
      <Dialog
        open={selectedId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <DialogContent className="sm:max-w-[min(50.4rem,calc(100%-2rem))] w-full p-0" showCloseButton={false}>
          <DialogHeader className="px-4 pt-4 pb-0">
            <DialogTitle>
              {selectedItem ? `${PRESUMED_CATEGORY_META[selectedItem.category].label} 편집` : "추정상속재산 편집"}
            </DialogTitle>
          </DialogHeader>
          <div
            className="max-h-[80vh] overflow-y-auto px-4 pb-4 pt-3"
            data-testid="presumed-edit-dialog"
          >
            {selectedItem && (
              <PresumedItemEditor
                item={selectedItem}
                deathDate={deathDate}
                heirs={heirs}
                onUpdate={(patch) => update(selectedIndex, patch)}
                onOpenPassbook={() => setPassbookOpen(true)}
              />
            )}
            {selectedItem?.category === "deposit" && deathDate && (
              <PassbookImportDialog
                open={passbookOpen}
                onOpenChange={setPassbookOpen}
                state={passbook}
                item={selectedItem}
                deathDate={deathDate}
                onApply={(patch) => update(selectedIndex, patch)}
              />
            )}
          </div>
          <div className="border-t px-4 py-3 flex justify-between">
            <button
              type="button"
              onClick={() => remove(selectedIndex)}
              className="px-3 py-2 rounded-md text-sm text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors dark:text-rose-400"
            >
              삭제
            </button>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="px-4 py-2 rounded-md text-sm border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              닫기
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 합계 */}
      {items.length > 0 && (
        <div className="text-xs text-muted-foreground px-2 border-t border-border pt-2">
          추정상속재산 합계 가산액 = <span className="font-semibold">{formatKRW(total)}</span>
          {results.some((r) => r.outcome === "needs_split") && " (입력 필요 항목은 빠져 있습니다)"}
        </div>
      )}
    </div>
  );
}
