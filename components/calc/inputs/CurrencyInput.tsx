"use client";

import { useState, useEffect, useRef, useId } from "react";
import { cn } from "@/lib/utils";

/**
 * 숫자를 천 단위 콤마 포맷으로 변환 (소수점 앞 정수 부분만 사용).
 * allowNegative=true이면 선행 `-`를 보존 (음수 금액 표시용).
 */
export function formatWithCommas(value: string, allowNegative = false): string {
  const intPart = value.split(".")[0];
  const neg = allowNegative && intPart.trim().startsWith("-");
  const num = intPart.replace(/[^0-9]/g, "");
  const commas = num.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return neg ? (num ? `-${commas}` : "-") : commas;
}

// 정본은 `lib/calc/number-parse.ts`(서버에서도 부를 수 있게) — 화면 쪽 기존 import를 위해 다시 내보낸다
export { parseAmount } from "@/lib/calc/number-parse";

/** 원화 표시 (아라비아 숫자 + 천단위 콤마, "원" 단위 생략 — 사용자 정책 2026-05-03) */
export function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

/**
 * 금액 칸 자릿수 상한 — 15자리(999조 원대)에서 더 받지 않는다.
 * API(⑫ Zod 4 `.int()` = 안전 정수 ±9,007,199,254,740,991 · 16자리)를 넘는 금액은 ⑧을 지나 400이 됐고, 309자리 이상은 `Infinity` → JSON `null`이었다
 * (계획서 docs/00-pm/remaining-4-measurements.plan.md §D · Q-50 a). 상한 아래 금액은 엔진이 BigInt 손계산과 원 단위까지 같다(실측 1조 ~ 9,007조).
 */
export const MAX_AMOUNT_DIGITS = 15;

/**
 * 외부 value(문자열, 소수점·콤마 포함 가능) → 순수 숫자 문자열.
 * allowNegative=true이면 선행 `-`를 보존.
 */
function toRawDigits(value: string | undefined, allowNegative = false): string {
  if (!value) return "";
  const intPart = value.split(".")[0];
  const neg = allowNegative && intPart.trim().startsWith("-");
  const digits = intPart.replace(/[^0-9]/g, "");
  return neg ? (digits ? `-${digits}` : "-") : digits;
}

export interface CurrencyInputProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** 입력칸을 벗어날 때 */
  onBlur?: () => void;
  placeholder?: string;
  required?: boolean;
  hint?: string;
  disabled?: boolean;
  /** FieldCard 카드 모드 래핑 시 내부 "원" 단위 표시 숨김 (단위 중복 방지) */
  hideUnit?: boolean;
  /** 외부(FieldCard·테이블 좌측 셀)에 이미 라벨이 있을 때 입력 위 시각 라벨 숨김 (중복 방지). aria-label로 접근성은 보존 */
  hideLabel?: boolean;
  /** 음수 입력 허용 (선행 `-` 1개). 기본 false — 기존 사용처 동작 보존. (예: 비상장주식 결손 순손익·음수 순자산) */
  allowNegative?: boolean;
  /** E2E·단위 테스트 셀렉터용 data-testid (내부 input에 전달) */
  "data-testid"?: string;
  /** 검증 오류 → 입력칸 이동 앵커 — 루트에 부여(FieldCard 밖 단독 사용 시) */
  "data-field"?: string;
}

export function CurrencyInput({
  label,
  value,
  onChange,
  onBlur,
  placeholder = "금액 입력",
  required = false,
  hint,
  disabled = false,
  hideUnit = false,
  hideLabel = false,
  allowNegative = false,
  "data-testid": dataTestId,
  "data-field": dataField,
}: CurrencyInputProps) {
  const [focused, setFocused] = useState(false);
  const [localRaw, setLocalRaw] = useState(toRawDigits(value, allowNegative));
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  // 외부 value가 변경되면 로컬 raw 동기화 (단, 포커스 중에는 사용자 입력 보호)
  /* eslint-disable react-hooks/set-state-in-effect -- 의도된 외부→로컬 sync. 포커스 가드로 cascading render 방지 */
  useEffect(() => {
    if (!focused) {
      setLocalRaw(toRawDigits(value, allowNegative));
    }
  }, [value, focused, allowNegative]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // 포커스 중에는 콤마 없이 raw 숫자만, 블러 시에는 천단위 콤마
  const displayValue = focused
    ? localRaw
    : formatWithCommas(localRaw, allowNegative);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const cleaned = allowNegative
      ? e.target.value.replace(/[^0-9-]/g, "").replace(/(?!^)-/g, "") // 선행 `-` 1개만 보존
      : e.target.value.replace(/[^0-9]/g, "");
    // 자릿수 상한(부호 제외) — 넘는 자리는 받지 않는다
    const sign = cleaned.startsWith("-") ? "-" : "";
    const raw = sign + cleaned.slice(sign.length, sign.length + MAX_AMOUNT_DIGITS);
    setLocalRaw(raw);
    onChange(raw);
  }

  function handleFocus() {
    setFocused(true);
    // 포커스 전환 시점에 localRaw를 최신 외부 value와 맞춤
    setLocalRaw(toRawDigits(value, allowNegative));
    // select()는 SelectOnFocusProvider가 RAF로 처리
  }

  function handleBlur() {
    setFocused(false);
    onBlur?.();
  }

  return (
    <div className="space-y-1.5" data-field={dataField}>
      {label && !hideLabel && (
        <label htmlFor={inputId} className="block text-sm font-medium">
          {label} {required && <span className="text-destructive">*</span>}
        </label>
      )}
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="numeric"
          // 접근성 이름은 **항상 라벨**에서 온다. 종전에는 hideLabel일 때만 aria-label을 붙였고,
          // 그 밖에는 `<label>`이 input과 연결돼 있지 않아 **placeholder가 이름 노릇**을 했다
          // ⇒ placeholder를 지우면 이름 자체가 사라져 getByRole이 못 찾는다(2026-09-07 CI 실측).
          // htmlFor는 클릭 포커스용이고, 이름은 aria-label로 고정한다(라벨의 required `*` 제외).
          aria-label={label || undefined}
          value={displayValue}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          data-testid={dataTestId}
          className={cn(
            "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-right ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            hideUnit ? "pr-3" : "pr-8"
          )}
        />
        {!hideUnit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            원
          </span>
        )}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
