"use client";

import { parseDecimal } from "@/components/calc/inputs/DecimalInput";

/**
 * 발행주식 총수 읽기 전용 표시 (C-7).
 *
 * 입력은 「양도·취득 일자 및 주식수」 섹션 한 곳에서만 받는다. 여기서는 지분율 산출식의
 * **분모**가 무엇인지 보여주기만 한다 — 같은 값을 여러 화면에서 묻지 않기 위해서다.
 */
export function IssuedSharesReadout({ total }: { total: string }) {
  const parsed = total?.trim() ? parseDecimal(total) : 0;
  return (
    <p className="text-xs text-violet-700 dark:text-violet-300">
      발행주식 총수{" "}
      {parsed > 0 ? (
        <strong>{parsed.toLocaleString("ko-KR")}주</strong>
      ) : (
        <strong className="text-violet-700 dark:text-violet-400">미입력</strong>
      )}
      <span className="ml-1 text-violet-700 dark:text-violet-400">
        — 「양도·취득 일자 및 주식수」 단계에서 입력합니다.
      </span>
    </p>
  );
}
