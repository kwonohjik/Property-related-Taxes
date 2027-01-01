"use client";

/**
 * DebtAllocationInput — 채무·공과금·장례비 배열 입력 (요약 테이블 + 편집 모달)
 *
 * debt-item-table-view.plan.md.
 * 항목 카드 나열 → 요약 테이블(DebtItemTableView) + 행 클릭 시 Dialog 모달(DebtItemEditor).
 * 추가 직후 자동 모달 오픈(E-1). public props 동일 → steps.tsx 무변경.
 *
 * 종합사례 PDF 책 1858 (3) 채무 협의분할 표 재현:
 *   - K은행 400M → 장남 전액
 *   - S저축 745M → 배우자 500M + 차남 245M
 *   - 종합소득세 55M → 차남
 *   - 장례비 18M (한도 10M) + 봉안 15M (한도 5M)
 *
 * 정책:
 *   - debtItems 입력 시 legacy debts·funeralExpense 무시 (orchestrator STEP 3 우선)
 *   - 장례비 한도 자동 표시 (식대 1천만 / 봉안 5백만)
 */

import { calcFuneralExpenseDeduction } from "@/lib/tax-engine/inheritance-gift-common";
import { useState } from "react";
import type {
  DebtItem,
  Heir,
  DebtCategory,
  DerivedCollateralDebt,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isFuneralBonganSeparateEra } from "@/lib/tax-engine/inheritance-gift-common";
import { CollateralDebtNoticeCard } from "./CollateralDebtNoticeCard";
import { DebtItemTableView } from "./DebtItemTableView";
import { DebtItemEditor } from "./DebtItemEditor";
import {
  CATEGORY_STYLES,
  CATEGORY_ORDER,
  newDebtId,
} from "./debt-category-meta";

interface DebtAllocationInputProps {
  items: DebtItem[];
  heirs: Heir[];
  onChange: (items: DebtItem[]) => void;
  /**
   * 재산평가에서 파생된 담보채무 목록 (B5 §3-2).
   * derive only — 이 prop은 표시만. onChange(debtItems)로 store에 쓰지 않음 (mirror-pattern).
   */
  derivedCollateralDebts?: DerivedCollateralDebt[];
  /** 상속개시일 — 2001.12.31. 이전이면 봉안시설 비용을 따로 더하지 않는다 */
  deathDate?: string;
  /** 피상속인이 비거주자 — §14② 안내와 국내사업장 장부채무 칸 */
  nonResident?: boolean;
  /** 법정상속인이 없을 때 부담할 사람을 비운 항목의 안내(`unassignedDebtHint`) — 비우면 법정상속분 문구 */
  unassignedHint?: string;
}

export function DebtAllocationInput({
  items,
  heirs,
  onChange,
  derivedCollateralDebts = [],
  deathDate,
  nonResident = false,
  unassignedHint,
}: DebtAllocationInputProps) {
  // 편집 모달 대상 (UI ephemeral — zustand store 금지)
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const selectedIndex = items.findIndex((it) => it.id === selectedItemId);
  const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null;

  /** 항목 추가 — 추가 직후 자동 선택(E-1) → Dialog 자동 오픈 */
  const add = (category: DebtCategory) => {
    const newItem: DebtItem = {
      id: newDebtId(),
      category,
      name: "",
      amount: 0,
      isBongan: category === "funeral" ? false : undefined,
    };
    onChange([...items, newItem]);
    setSelectedItemId(newItem.id);
  };

  const update = (idx: number, patch: Partial<DebtItem>) => {
    onChange(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  /** 삭제 — 삭제 행이 선택 중이면 모달 자동 닫힘(E-2) */
  const remove = (idx: number) => {
    const removedId = items[idx].id;
    onChange(items.filter((_, i) => i !== idx));
    if (selectedItemId === removedId) setSelectedItemId(null);
  };

  // 카테고리별 합계
  const totals: Record<DebtCategory, number> = {
    financial: 0,
    tax: 0,
    personal: 0,
    funeral: 0,
  };
  let funeralMeal = 0;
  let funeralBongan = 0;
  for (const it of items) {
    totals[it.category] += it.amount;
    if (it.category === "funeral") {
      if (it.isBongan) funeralBongan += it.amount;
      else funeralMeal += it.amount;
    }
  }
  // 상증령 §9②는 1호 식대를 clamp[500만, 1천만]으로 «하한까지» 두는데 종전 로컬 재구현은
  // 상한만 적용해 3백만 지출 시 엔진(500만)과 200만이 갈렸다. 엔진 단일 진실에 위임한다
  // — 사이드바(lib/stores/inheritance-summary.ts:167)가 이미 같은 헬퍼를 쓴다.
  const funeralCalc = calcFuneralExpenseDeduction(funeralMeal, funeralBongan, deathDate);
  const funeralAppliedMeal = funeralCalc.mealApplied;
  const funeralAppliedBongan = funeralCalc.bonganApplied;
  const funeralApplied = funeralCalc.deduction;

  return (
    <div className="space-y-3">
      {/* 담보채무 §14 자동공제 자동노출 카드 (설계 §3-2 B5) — derive only, store 쓰기 금지 */}
      <CollateralDebtNoticeCard debts={derivedCollateralDebts} heirs={heirs} />

      {/* 안내 카드 — 혼합 시나리오 옵션 1 강제 (디자인 §4.3, sky tone) */}
      <div className="rounded-md border border-sky-200 bg-sky-50/40 dark:bg-sky-950/20 p-3">
        <p className="text-xs text-sky-800 dark:text-sky-300">
          협의분할 모드에서는 <strong>모든 채무·공과·장례비</strong>를 항목으로 입력해야 합니다.
          {!nonResident && "단일 합계 금액만 있으면 위 토글을 끄세요."}
        </p>
        {nonResident && (
          <p className="mt-1 text-xs text-sky-800 dark:text-sky-300" data-testid="nonresident-debt-items-guide">
            비거주자는 해당 상속재산에 관한 <strong>공과금</strong>, 편집 창에서 <strong>국내사업장 장부의 사업상 채무</strong>로
            켠 채무, 자산 카드의 담보채무만 뺍니다(상증법 §14②). 사업상 공과금은 「공과금」 항목에 넣으세요. 장례비는 빼지 않습니다.
          </p>
        )}
      </div>

      {/* 요약 테이블 (행 클릭 → 편집 모달) */}
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground italic px-2">
          채무·공과금·장례비를 입력하세요. 아래 + 버튼으로 카테고리별 추가 가능합니다.
          협의분할 시 상속인별 변제 분담도 입력 가능합니다.
        </p>
      ) : (
        <DebtItemTableView
          items={items}
          selectedItemId={selectedItemId}
          onSelect={(id) => setSelectedItemId(id)}
          heirs={heirs}
          nonResident={nonResident}
        />
      )}

      {/* 편집 모달 — 행 클릭 또는 추가 직후 자동 오픈 */}
      <Dialog
        open={selectedItemId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedItemId(null);
        }}
      >
        <DialogContent className="sm:max-w-[min(50.4rem,calc(100%-2rem))] w-full p-0" showCloseButton={false}>
          <DialogHeader className="px-4 pt-4 pb-0">
            <DialogTitle>
              {selectedItem
                ? `${CATEGORY_STYLES[selectedItem.category].label} 편집`
                : "항목 편집"}
            </DialogTitle>
          </DialogHeader>
          <div
            className="max-h-[80vh] overflow-y-auto px-4 pb-4 pt-3"
            data-testid="debt-edit-dialog"
          >
            {selectedItem && (
              <DebtItemEditor
                item={selectedItem}
                heirs={heirs}
                onUpdate={(patch) => update(selectedIndex, patch)}
                nonResident={nonResident}
                unassignedHint={unassignedHint}
              />
            )}
          </div>
          <div className="border-t px-4 py-3 flex justify-between">
            <button
              type="button"
              onClick={() => remove(selectedIndex)}
              className="px-4 py-2 rounded-md text-sm text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors dark:text-rose-400"
            >
              삭제
            </button>
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              className="px-4 py-2 rounded-md text-sm border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              닫기
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 카테고리별 추가 버튼 — 테이블 하단 배치 (다건 추가 시 한 방향 down-scroll) */}
      <div className="flex flex-wrap gap-2" data-testid="debt-add-buttons">
        {CATEGORY_ORDER.map((cat) => {
          const style = CATEGORY_STYLES[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => add(cat)}
              className={`text-xs px-2.5 py-1.5 rounded border ${style.buttonClass}`}
            >
              + {style.label} 추가
            </button>
          );
        })}
      </div>

      {/* 합계 요약 */}
      {items.length > 0 && (
        <div className="text-xs text-muted-foreground space-y-0.5 px-2 border-t border-border pt-2">
          <div>
            금융채무 {formatKRW(totals.financial)} · 공과금 {formatKRW(totals.tax)}
            {totals.personal > 0 && ` · 사적채무 ${formatKRW(totals.personal)}`}
          </div>
          {(funeralMeal > 0 || funeralBongan > 0) && (
            <div>
              {isFuneralBonganSeparateEra(deathDate) ? (
                <>
                  장례비 식대 {formatKRW(funeralMeal)} → 한도 {formatKRW(funeralAppliedMeal)} ·
                  봉안 {formatKRW(funeralBongan)} → 한도 {formatKRW(funeralAppliedBongan)}
                </>
              ) : (
                <>장례비 식대 {formatKRW(funeralMeal)} + 봉안 {formatKRW(funeralBongan)} → 합산 한도 500만~1,000만</>
              )}
              {" "}
              <span className="font-semibold">합계 {formatKRW(funeralApplied)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
