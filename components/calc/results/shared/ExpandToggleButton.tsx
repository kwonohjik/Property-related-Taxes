"use client";

/**
 * ExpandToggleButton — 결과 화면 펼침/접힘 토글 버튼 (공용 · 모양 통일)
 *
 * 모든 결과 카드의 펼치기 버튼 크기·모양을 단일 출처로 통일.
 * 라벨은 "▼ 펼치기" / "▲ 접기" 고정 (장식 문구 없음).
 * print-only-css-toggle 패턴과 함께 사용 — 버튼은 print:hidden, 본문은 hidden print:block.
 *
 * 헤더 전체가 클릭 영역인 카드(SourceDataSummarySection)는 중첩 button 금지로
 * expandToggleClass()/expandToggleLabel()를 span에 적용 (시각만 통일).
 *
 * 정책: feedback_tailwind_static_tone_mapping — tone은 정적 Record 매핑 (JIT purge 회피).
 */

import { TONE } from "@/components/calc/shared/tones";
import type { Tone } from "@/components/calc/shared/tones";

// blue 제외 6톤은 tones.ts canonical에서 파생(회귀 0). blue만 여기 리터럴 유지
// (blue는 카드 축이 아니라 이 토글 전용 — 계획서 §6·C-F7).
export type ExpandTone = Tone | "blue";

const EXPAND_TONE_CLASS: Record<ExpandTone, string> = {
  sky: TONE.sky.toggle,
  violet: TONE.violet.toggle,
  slate: TONE.slate.toggle,
  rose: TONE.rose.toggle,
  emerald: TONE.emerald.toggle,
  amber: TONE.amber.toggle,
  blue: "border-blue-300 text-blue-700 hover:bg-blue-100 dark:border-blue-600 dark:text-blue-300 dark:hover:bg-blue-900/40",
};

const EXPAND_BASE =
  "shrink-0 inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors print:hidden";

/** 버튼/배지 공용 클래스 (헤더 전체 클릭 카드의 span 등에 직접 적용) */
export function expandToggleClass(tone: ExpandTone = "slate"): string {
  return `${EXPAND_BASE} ${EXPAND_TONE_CLASS[tone]}`;
}

/** 통일 라벨 — "▼ 펼치기" / "▲ 접기" */
export function expandToggleLabel(open: boolean): string {
  return open ? "▲ 접기" : "▼ 펼치기";
}

export function ExpandToggleButton({
  open,
  onClick,
  tone = "slate",
}: {
  open: boolean;
  onClick: () => void;
  tone?: ExpandTone;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={open}
      // 고정 라벨이라 줄바꿈 금지 — expandToggleClass는 긴 문구 버튼도 쓰므로 여기서만
      className={`${expandToggleClass(tone)} whitespace-nowrap`}
    >
      {expandToggleLabel(open)}
    </button>
  );
}
