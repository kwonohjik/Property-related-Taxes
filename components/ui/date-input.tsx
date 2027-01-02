"use client";

/**
 * DateInput — 연도(4자리) · 월(2자리) · 일(2자리) 분리 입력 컴포넌트
 *
 * - value / onChange: YYYY-MM-DD 문자열로 교환 (type="date"와 동일 인터페이스)
 * - 연도는 최대 4자리, 월·일은 자동 2자리 패딩
 * - 각 필드 입력 완료 시 다음 필드로 자동 포커스 이동
 * - 포커스 시 전체 선택 (select-on-focus)
 * - 내부 onChange로 촉발된 useEffect 동기화는 건너뜀
 *   (backspace로 일 필드가 비워질 때 연·월 필드가 초기화되는 버그 방지)
 * - 빈 값을 보낸 직후 부모가 대체값(`저장값 || 다른 날짜`)을 돌려줘도 입력 중인 숫자를 덮지 않는다 — 위젯을 벗어날 때 맞춘다
 */

import { useRef, useState, useEffect } from "react";
import { cn } from "@/lib/utils";

interface DateInputProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  /** 포커스가 위젯 전체를 벗어날 때 발생 (연·월·일 필드 간 이동 시엔 발생하지 않음) */
  onBlur?: () => void;
  className?: string;
  disabled?: boolean;
  /** 위젯 루트에 부여 — E2E가 연/월/일 input을 순서 의존 없이 스코프하는 데 사용 */
  "data-testid"?: string;
  /** 검증 오류 → 입력칸 이동 앵커 — FieldCard 밖에서 단독으로 쓰일 때 */
  "data-field"?: string;
  /**
   * 바깥 라벨 요소의 id — 주면 연·월·일 세 칸을 `role="group"`으로 묶고 그 라벨을 그룹 이름으로 쓴다.
   * 화면 낭독기가 «연도·월·일»만이 아니라 «철거일, 그룹 — 연도» 처럼 어느 날짜인지 함께 읽는다. 없으면 종전 그대로(그룹 없음).
   */
  "aria-labelledby"?: string;
}

function parseDateStr(value: string): { year: string; month: string; day: string } {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    // 선행 0 제거: "03" → "3"
    // 부모로부터 패딩된 값이 돌아와 로컬 입력 버퍼를 덮어쓰지 않도록 함
    return {
      year,
      month: String(parseInt(month, 10)),
      day: String(parseInt(day, 10)),
    };
  }
  return { year: "", month: "", day: "" };
}

/** 월·일이 0이면 아직 입력 중이다 — 「2026-00-05」 같은 없는 날짜 대신 빈 값을 보낸다 */
function buildDateStr(year: string, month: string, day: string): string {
  if (year.length === 4 && Number(month) >= 1 && Number(day) >= 1) {
    const m = month.padStart(2, "0");
    const d = day.padStart(2, "0");
    return `${year}-${m}-${d}`;
  }
  return "";
}

/**
 * 해당 연·월의 실제 말일. 연도 미완성(4자리 미만) 시에는 윤년 가능성을
 * 허용해 2월=29, 그 외는 달력 고정값 — 연도 완성 시점에 재클램핑된다.
 */
function maxDayFor(year: string, month: string): number {
  const m = parseInt(month, 10);
  if (!Number.isFinite(m) || m < 1) return 31;
  if (year.length === 4) {
    return new Date(parseInt(year, 10), m, 0).getDate();
  }
  if (m === 2) return 29;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

/**
 * 일(day) 입력값을 1 ~ 해당 월 말일 범위로 클램핑.
 * 2자리 완성 입력만 보정 — 1자리는 입력 진행 중("3" → "30")이므로 보류.
 * "00" 같은 0 이하 완성 입력은 "01"로 보정 (Invalid Date 차단).
 */
function clampDay(day: string, year: string, month: string): string {
  if (day.length !== 2) return day;
  const n = parseInt(day, 10);
  if (n < 1) return "01";
  const max = maxDayFor(year, month);
  return n > max ? String(max).padStart(2, "0") : day;
}

export function DateInput({ value, onChange, onBlur, className, disabled, "data-testid": dataTestid, "data-field": dataField, "aria-labelledby": labelledBy }: DateInputProps) {
  const parsed = parseDateStr(value);
  const [year, setYear] = useState(parsed.year);
  const [month, setMonth] = useState(parsed.month);
  const [day, setDay] = useState(parsed.day);

  const rootRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);

  /**
   * 내부에서 보낸 onChange 횟수 + 마지막 emit 값 추적.
   * - 카운터가 남아있고 외부 value === 마지막 emit 값 → 자기 자신의 콜백 → 동기화 건너뜀
   * - 외부 value !== 마지막 emit 값 → 부모가 클램핑/변환한 결과 → 강제 동기화
   * → backspace 케이스(빈 문자열) 보호 + 외부 클램핑 반영을 동시에 만족
   */
  const pendingInternal = useRef(0);
  const lastEmittedRef = useRef<string>(value);
  /**
   * effect가 마지막으로 본 value. 마운트 실행(개발 모드 StrictMode 재실행 포함)은 초기 상태가 이미
   * 같은 value에서 만들어졌으므로 건너뛴다 — 지연 실행되면 그 사이 입력한 연도만 빈 값으로 덮어쓴다
   * (연도만 비고 월·일은 남는 E2E 간헐 실패 실측).
   */
  const syncedValueRef = useRef<string>(value);

  function showValue(v: string) {
    const p = parseDateStr(v);
    setYear(p.year);
    setMonth(p.month);
    setDay(p.day);
  }

  useEffect(() => {
    if (value === syncedValueRef.current) return;
    syncedValueRef.current = value;
    if (pendingInternal.current > 0) {
      pendingInternal.current -= 1;
      // 외부에서 emit한 값과 다르면 클램핑/변환된 것 → 강제 동기화
      if (value === lastEmittedRef.current) return;
      // 입력 중(월·일 0, 연도 미완성)에 빈 값을 보냈고 부모가 대체값을 돌려줬다 — 벗어날 때 맞춘다
      if (lastEmittedRef.current === "" && rootRef.current?.contains(document.activeElement)) return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    showValue(value);
  }, [value]);

  /** onChange 를 호출하기 전에 내부 변경임을 표시 */
  function emitChange(built: string) {
    pendingInternal.current += 1;
    lastEmittedRef.current = built;
    onChange(built);
  }

  function handleYearChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, 4);
    // 연도 완성 시 기존 일(day) 재클램핑 — 예: 2월 29 입력 후 평년으로 연도 변경.
    // 1자리 day는 입력 진행 중이므로 보존 (parseDateStr 선행 0 제거 정책과 일관).
    const newDay = v.length === 4 && day.length === 2 ? clampDay(day, v, month) : day;
    setYear(v);
    if (newDay !== day) setDay(newDay);
    emitChange(buildDateStr(v, month, newDay));
    if (v.length === 4) monthRef.current?.focus();
  }

  function handleMonthChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, 2);
    const num = parseInt(v, 10);
    const corrected =
      v.length === 2 ? (num > 12 ? "12" : num < 1 ? "01" : v) : v;
    // 완성 판정: 2자리이거나, 1자리라도 2~9면 두 자리 월(10·11·12)의 첫 자리가
    // 될 수 없으므로 즉시 완성으로 간주 (0·1은 둘째 자리 대기).
    // 값은 패딩하지 않고 그대로 표시("5" 유지) — buildDateStr가 emit 시 "05"로 패딩.
    const isComplete = corrected.length === 2 || num >= 2;
    // 월 완성 시 기존 일(day) 재클램핑 — 예: 1월 31 입력 후 월을 2로 변경.
    // 1자리 day는 입력 진행 중이므로 보존.
    const newDay =
      isComplete && day.length === 2 ? clampDay(day, year, corrected) : day;
    setMonth(corrected);
    if (newDay !== day) setDay(newDay);
    emitChange(buildDateStr(year, corrected, newDay));
    if (isComplete) dayRef.current?.focus();
  }

  function handleDayChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, 2);
    const corrected = clampDay(v, year, month);
    setDay(corrected);
    emitChange(buildDateStr(year, month, corrected));
  }

  const baseInput =
    "w-full border-0 bg-transparent text-sm text-center focus:outline-none focus:ring-0 tabular-nums";

  return (
    <div
      ref={rootRef}
      data-testid={dataTestid}
      data-field={dataField}
      {...(labelledBy ? { role: "group", "aria-labelledby": labelledBy } : {})}
      className={cn(
        "flex items-center rounded-md border border-input bg-background px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring",
        disabled && "opacity-50 cursor-not-allowed",
        className,
      )}
      onBlur={(e) => {
        // 연·월·일 필드 간 포커스 이동은 무시하고 위젯 전체를 벗어날 때만 발생
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        // 입력을 끝내지 않고 벗어났는데 대체값이 쓰이고 있으면 그 날짜를 보인다
        if (value !== "" && lastEmittedRef.current === "" && buildDateStr(year, month, day) === "") showValue(value);
        onBlur?.();
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        placeholder="YYYY"
        maxLength={4}
        value={year}
        onChange={handleYearChange}
        onFocus={(e) => e.target.select()}
        disabled={disabled}
        className={cn(baseInput, "w-12")}
        aria-label="연도"
      />
      <span className="text-muted-foreground select-none">-</span>
      <input
        ref={monthRef}
        type="text"
        inputMode="numeric"
        placeholder="MM"
        maxLength={2}
        value={month}
        onChange={handleMonthChange}
        onFocus={(e) => e.target.select()}
        disabled={disabled}
        className={cn(baseInput, "w-8")}
        aria-label="월"
      />
      <span className="text-muted-foreground select-none">-</span>
      <input
        ref={dayRef}
        type="text"
        inputMode="numeric"
        placeholder="DD"
        maxLength={2}
        value={day}
        onChange={handleDayChange}
        onFocus={(e) => e.target.select()}
        disabled={disabled}
        className={cn(baseInput, "w-8")}
        aria-label="일"
      />
    </div>
  );
}
