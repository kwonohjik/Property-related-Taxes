"use client";

/**
 * 재산평가에서 §14 자동 공제로 파생된 담보채무 안내 카드 (읽기 전용).
 *
 * 채무 입력의 두 모드(협의분할 항목 입력·합계 단일 금액)에 같은 카드를 보인다.
 * 합계 칸에 안내가 없어 같은 담보채무를 다시 입력하면 이중 공제되던 결함(저당 1.5억 → 차감 3.05억)을 막는다.
 * derive only — store에 쓰지 않는다(mirror-pattern).
 */

import type {
  Heir,
  DerivedCollateralDebt,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { heirShortLabel } from "./HeirAllocationInput";

/** 정적 slate tone 클래스 매핑 — Tailwind JIT purge 차단 (feedback_tailwind_static_tone_mapping) */
const SLATE_CARD = {
  border: "border-slate-300 dark:border-slate-700",
  bg: "bg-slate-50/60 dark:bg-slate-900/20",
  text: "text-slate-700 dark:text-slate-300",
  badge: "bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
} as const;

export function CollateralDebtNoticeCard({
  debts,
  heirs,
}: {
  debts: DerivedCollateralDebt[];
  heirs: Heir[];
}) {
  if (debts.length === 0) return null;
  return (
    <div
      data-testid="collateral-debt-notice"
      className={`rounded-md border p-3 space-y-2 ${SLATE_CARD.border} ${SLATE_CARD.bg}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-sm select-none">🔒</span>
        <p className={`text-xs font-semibold ${SLATE_CARD.text}`}>
          자산 평가에서 반영된 담보채무 (§14 자동 공제)
        </p>
      </div>
      <div className="space-y-1.5">
        {debts.map((d) => {
          // 상속인별 분배 표시 텍스트
          const allocationText =
            d.heirAllocations && d.heirAllocations.length > 0
              ? d.heirAllocations
                  .map((a) => {
                    const h = heirs.find((h) => h.id === a.heirId);
                    // feedback_no_internal_id_in_result: id 대신 관계 라벨 fallback
                    const label = h ? heirShortLabel(h) : "상속인";
                    return `${label} ${formatKRW(a.amount)}`;
                  })
                  .join(" · ")
              : "법정상속분";
          return (
            <div
              key={d.estateItemId}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-700 dark:text-gray-300"
            >
              <span className="font-medium">{d.creditorName}</span>
              <span className="font-mono tabular-nums">{formatKRW(d.amount)}</span>
              {d.financialDebtAmount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-micro font-semibold ${SLATE_CARD.badge}`}
                >
                  금융채무 {formatKRW(d.financialDebtAmount)}
                </span>
              )}
              <span className="text-gray-600 dark:text-gray-400">
                분배: {allocationText}
              </span>
            </div>
          );
        })}
      </div>
      <p className={`text-micro ${SLATE_CARD.text}`}>
        이 채무는 재산평가에서 자동 §14 공제됩니다. 수정은 재산평가 화면에서.
        아래에 중복 입력하지 마세요 (이중 공제 위험).
      </p>
    </div>
  );
}
