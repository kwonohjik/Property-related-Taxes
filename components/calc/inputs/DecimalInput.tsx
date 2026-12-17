"use client";

/**
 * 소수점 숫자 입력 컴포넌트 — 면적(㎡)·연수 등 소수점이 필요한 필드 전용.
 *
 * ## CurrencyInput과의 차이
 * - CurrencyInput: 원(KRW) 정수 전용. 소수점을 제거해 면적 입력 불가.
 * - DecimalInput: 소수점 허용. 콤마 포맷 없음. 있는 그대로 표시.
 *
 * ## 사용 규칙 (CLAUDE.md 참조)
 * 소수점이 필요한 필드(면적㎡, 기간년수 등)에는 반드시 이 컴포넌트를 사용.
 * CurrencyInput에 소수점 값을 넣으면 소수점이 제거돼 버그 발생.
 */

import { useRef } from "react";
import { cn } from "@/lib/utils";

export interface DecimalInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  unit?: string;
  className?: string;
  /** 천단위 콤마 표시 (주식수·금액 등). 저장값은 콤마 없음. */
  thousandSeparator?: boolean;
  /** 내부 input의 id — 바깥 `<label htmlFor>`와 연결할 때 쓴다 */
  id?: string;
  /** E2E·단위 테스트 셀렉터용 data-testid (내부 input에 전달) */
  "data-testid"?: string;
  /** 검증 오류 → 입력칸 이동 앵커(`data-field`) — 래퍼에 단다. 검증의 `ValidationIssue.field`와 같은 값 */
  "data-field"?: string;
  /** 음수 입력 허용 (선행 `-` 1개). 기본 false — 기존 사용처 동작 보존. `CurrencyInput.allowNegative`와 같은 이름 */
  allowNegative?: boolean;
  /** 접근성 이름 — 외부 라벨이 없는 표·카드 셀용 (내부 input에 전달) */
  "aria-label"?: string;
}

/** 소수점 유지하며 정수부에 천단위 콤마 적용. */
function formatDecimalWithCommas(value: string): string {
  if (!value) return "";
  const [intPart, decPart] = value.split(".");
  const intWithCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart !== undefined ? `${intWithCommas}.${decPart}` : intWithCommas;
}

export function DecimalInput({
  value,
  onChange,
  placeholder = "숫자 입력",
  disabled = false,
  unit,
  className,
  thousandSeparator = false,
  id,
  "data-testid": dataTestId,
  "data-field": dataField,
  allowNegative = false,
  "aria-label": ariaLabel,
}: DecimalInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    // 콤마 제거 후 소수점 1개 + 숫자만 허용 (음수는 allowNegative일 때 선행 `-` 1개만)
    const negative = allowNegative && raw.trimStart().startsWith("-");
    const digits = raw
      .replace(/,/g, "")                // 콤마 제거 (천단위 구분자)
      .replace(/[^0-9.]/g, "")          // 숫자·소수점 외 제거
      .replace(/^\./, "")               // 선행 소수점 제거
      .replace(/(\..*)\./g, "$1");      // 소수점 중복 제거
    onChange(negative ? `-${digits}` : digits);
  }

  const displayValue = thousandSeparator
    ? formatDecimalWithCommas(value ?? "")
    : (value ?? "");

  return (
    <div className={cn("relative", className)} data-field={dataField}>
      <input
        ref={inputRef}
        id={id}
        aria-label={ariaLabel}
        type="text"
        inputMode="decimal"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        data-testid={dataTestId}
        className={cn(
          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
          unit ? "pr-10" : "pr-3",
        )}
      />
      {unit && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
          {unit}
        </span>
      )}
    </div>
  );
}

// 정본은 `lib/calc/number-parse.ts`(서버에서도 부를 수 있게) — 화면 쪽 기존 import를 위해 다시 내보낸다
export { parseDecimal } from "@/lib/calc/number-parse";
