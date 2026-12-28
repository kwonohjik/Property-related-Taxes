"use client";

/**
 * AutoSuggestBadge — Step4 자동 채움 제안 공용 위젯.
 *
 * 정책:
 *   - useEffect → store 미러링 금지 (mirror-pattern): "채우기" 클릭 시에만 set 호출
 *   - 자동 덮어쓰기 금지 (feedback_no_silent_apportion_fallback): 빈값일 때만 채움 권유
 *   - 인쇄 시 산식 자동 펼침 (print-only-css-toggle)
 *
 * 표시 분기:
 *   - currentValue === "" && isApplicable: 제안 + "채우기" 활성
 *   - currentValue === String(suggestion.value): "자동 채움 적용됨" + 되돌리기
 *   - currentValue !== "" && currentValue !== String(value): "현재 입력값과 다름" amber 경고
 *   - !isApplicable: 미렌더. 단 `warnWhenNoSource`이고 칸 값이 0보다 크면 amber 알림 + 「입력값 지우기」
 */

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import type { DeductionSuggestion } from "@/lib/calc/inheritance-deduction-suggest";

export interface AutoSuggestBadgeProps {
  suggestion: DeductionSuggestion;
  /**
   * 현재 폼 입력값 — **raw 폼 값이어야 한다** (`form.netFinancialAssets` 등, "1,000,000" 또는 "").
   *
   * 🔴 **display fallback을 적용한 값을 넘기면 안 된다.** `autoFillValue(raw, suggestion)`처럼
   * 빈값을 제안값으로 치환한 문자열을 넘기면 `isEmpty`가 영원히 false가 되어 아래 3상태 중
   * 「이 값으로 채우기」 분기가 도달 불가해지고, 사용자가 아무것도 하지 않았는데 항상
   * 「자동 채움 적용됨」이 뜬다. 표시용 fallback은 CurrencyInput의 `value`에만 둔다.
   */
  currentValue: string;
  /** 채우기 클릭 시 호출 — 숫자를 콤마 포맷 없이 문자열로 전달 (CurrencyInput이 표시 시 포맷) */
  onApply: (value: string) => void;
  /** 필드 라벨 (예: "순 금융재산") */
  label: string;
  /** "되돌리기" 클릭 시 초기값(보통 "") */
  emptyValue?: string;
  /**
   * 원천(재산·채무 카드)에서 구한 금액이 없는데 칸에 값이 남으면 알린다. 값은 그대로 계산에 전달된다.
   * 원천 없는 직접 입력이 정상인 칸(배우자)이나 따로 차단하는 칸(동거주택)에는 켜지 않는다.
   */
  warnWhenNoSource?: boolean;
}

function parseAmountSafe(s: string): number {
  return Number(s.replace(/[^0-9-]/g, "")) || 0;
}

function formatKrw(n: number): string {
  return n.toLocaleString("ko-KR");
}

export function AutoSuggestBadge({
  suggestion,
  currentValue,
  onApply,
  label,
  emptyValue = "",
  warnWhenNoSource = false,
}: AutoSuggestBadgeProps) {
  const [open, setOpen] = useState(false);

  if (!suggestion.isApplicable) {
    const typed = parseAmountSafe(currentValue);
    if (!warnWhenNoSource || typed <= 0) return null;
    return (
      <div data-testid="auto-suggest-no-source">
        <ToneCard tone="amber">
          <p className="text-xs text-amber-700 dark:text-amber-300">
            ⚠ {label} — 재산·채무 카드에서 구한 금액이 없습니다. 칸에 입력된 {formatKrw(typed)}원이 직접 입력한
            금액으로 계산에 전달됩니다. 넣지 않으려면 칸을 비우세요.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs print:hidden"
            onClick={() => onApply(emptyValue)}
          >
            입력값 지우기
          </Button>
        </ToneCard>
      </div>
    );
  }

  const currentNum = parseAmountSafe(currentValue);
  const suggestedNum = suggestion.value;
  const isEmpty = currentValue.trim() === "";
  const isMatch = !isEmpty && currentNum === suggestedNum;
  const isMismatch = !isEmpty && !isMatch;

  // 상태별 카드 tone
  const toneClasses = isMatch
    ? "border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/30 dark:border-emerald-800"
    : isMismatch
      ? "border-amber-300 bg-amber-50/60 dark:bg-amber-950/30 dark:border-amber-800"
      : "border-dashed border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-800";

  const labelTone = isMismatch
    ? "text-amber-800 dark:text-amber-200"
    : "text-emerald-800 dark:text-emerald-200";

  return (
    <div className={`rounded-md border p-3 space-y-2 ${toneClasses}`}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-0.5">
          <p className={`text-xs font-semibold ${labelTone}`}>
            💡 자동 제안 — {label}
          </p>
          <p className="text-sm font-bold text-gray-900 dark:text-gray-100">
            {formatKrw(suggestedNum)}원
            <span className="ml-2 text-micro font-normal text-gray-600 dark:text-gray-400">
              {suggestion.reason}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {suggestion.breakdown.length > 0 && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className={expandToggleClass("emerald")}
            >
              {expandToggleLabel(open)} · 산식
            </button>
          )}
          {isEmpty && (
            <Button
              type="button"
              size="sm"
              variant="default"
              className="h-7 text-xs"
              onClick={() => onApply(String(suggestedNum))}
            >
              이 값으로 채우기
            </Button>
          )}
          {isMatch && (
            <button
              type="button"
              onClick={() => onApply(emptyValue)}
              className="text-micro text-gray-600 dark:text-gray-400 underline print:hidden"
            >
              되돌리기
            </button>
          )}
          {isMismatch && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => onApply(String(suggestedNum))}
            >
              제안값으로 변경
            </Button>
          )}
        </div>
      </div>

      {/* 산식 펼침 — 인쇄 시 자동 펼침 */}
      <div className={open ? "block" : "hidden print:block"}>
        <ul className="space-y-0.5 rounded bg-white/60 dark:bg-gray-900/40 p-2 text-caption text-gray-700 dark:text-gray-300">
          {suggestion.breakdown.map((line, i) => (
            <li key={i}>· {line}</li>
          ))}
        </ul>
      </div>

      {/* 안내 메시지 */}
      {suggestion.notes && suggestion.notes.length > 0 && (
        <ul className="space-y-0.5 text-micro text-amber-700 dark:text-amber-300">
          {suggestion.notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      )}

      {isMatch && (
        <p className="text-micro text-emerald-700 dark:text-emerald-300">
          ✓ 자동 채움 적용됨
        </p>
      )}
      {isMismatch && (
        <p className="text-micro text-amber-700 dark:text-amber-300">
          ⚠️ 현재 입력값({formatKrw(currentNum)}원)이 자동 제안값과 다릅니다.
        </p>
      )}
    </div>
  );
}
