"use client";

/**
 * HeirRelationPicker.tsx — 상속인 관계 선택 버튼 (HeirEditor.tsx에서 분리 — 800줄 정책).
 * 편집 카드 「관계 변경」(RelationPickerGrid)과 추가 picker(HeirComposition)가 함께 쓴다.
 */

import type { HeirRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HEIR_RELATION_LABELS } from "@/components/calc/inheritance/heir-relation-meta";
import { HEIR_RELATIONS } from "@/components/calc/inheritance/heir-relation-meta";
import { SPECIAL_RELATIONS } from "@/components/calc/inheritance/heir-relation-meta";
import { SPOUSE_TAKEN_REASON } from "@/components/calc/inheritance/heir-relation-meta";

export const RELATION_ICONS: Record<HeirRelation, string> = {
  spouse: "💑",
  child: "👶",
  lineal_ascendant: "👴",
  sibling: "🤝",
  other: "👤",
  legatee: "📜",
  corporate: "🏢",
};

export function SpouseTakenReason() {
  return (
    <p data-testid="heir-spouse-taken-reason" className="text-xs text-amber-700 dark:text-amber-300">
      {SPOUSE_TAKEN_REASON}
    </p>
  );
}

// ============================================================
// 관계 추가 버튼
// ============================================================

interface RelationButtonProps {
  relation: HeirRelation;
  onAdd: (r: HeirRelation) => void;
  isCurrent?: boolean;
  disabled?: boolean;
}

export function RelationButton({ relation, onAdd, isCurrent, disabled }: RelationButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onAdd(relation)}
      disabled={disabled}
      aria-current={isCurrent ? "true" : undefined}
      className={
        "relative flex flex-col items-center gap-1 px-3 py-2 rounded-lg border transition-colors text-xs " +
        (isCurrent
          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 ring-1 ring-indigo-300 dark:ring-indigo-600"
          : disabled
            ? "border-gray-200 dark:border-gray-700 opacity-50 cursor-not-allowed"
            : "border-gray-200 dark:border-gray-700 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20")
      }
    >
      <span className="text-xl">{RELATION_ICONS[relation]}</span>
      <span className="text-gray-600 dark:text-gray-300 text-center leading-tight">
        {HEIR_RELATION_LABELS[relation]}
      </span>
      {isCurrent && (
        <span className="absolute -top-1.5 -right-1.5 rounded-full bg-indigo-500 px-1.5 py-0.5 text-micro font-bold leading-none text-white">
          현재
        </span>
      )}
    </button>
  );
}

/**
 * 관계 선택 그리드 — 편집 카드 "관계 변경" 전용.
 * 법정상속인 5종 + 상속인 외(수유자·법인) 2종을 동일 레이아웃으로 노출.
 * currentRelation 전달 시 해당 버튼에 "현재" 배지 강조.
 *
 * 추가 흐름에는 사용 금지(SPECIAL_RELATIONS 포함). 추가 상속인 관계 단계는 PersonRelationPicker(4종).
 */
export function RelationPickerGrid({
  onPick,
  currentRelation,
  spouseTaken,
}: {
  onPick: (r: HeirRelation) => void;
  currentRelation?: HeirRelation;
  /** 다른 배우자 카드가 있다 — 「배우자」를 고를 수 없다 */
  spouseTaken?: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {HEIR_RELATIONS.map((r) => (
          <RelationButton
            key={r}
            relation={r}
            onAdd={onPick}
            isCurrent={r === currentRelation}
            disabled={r === "spouse" && spouseTaken}
          />
        ))}
      </div>
      {spouseTaken && <SpouseTakenReason />}
      <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
        <p className="text-micro font-medium text-violet-700 dark:text-violet-300 mb-1">
          수유자(유증)·영리법인 — 상속인 외 (§19·§24 유증액 · §3의2 부표 5)
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {SPECIAL_RELATIONS.map((r) => (
            <RelationButton
              key={r}
              relation={r}
              onAdd={onPick}
              isCurrent={r === currentRelation}
            />
          ))}
        </div>
      </div>
    </>
  );
}
