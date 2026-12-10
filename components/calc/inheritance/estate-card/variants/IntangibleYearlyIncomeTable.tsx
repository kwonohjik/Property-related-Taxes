"use client";

/**
 * IntangibleYearlyIncomeTable — 무체재산권 연도별 확정 수입금액 입력표 (fixed_yearly, 규 §19②)
 *
 * 행 수 = 잔존연수 N(부모가 엔진 헬퍼로 도출한 displayYears). n년차 = 평가기준일부터 n번째 1년간.
 * 저장 배열은 이 컴포넌트가 자르거나 늘리지 않는다(useEffect 미러링 금지) — 표시만 N행이고,
 * 길이 불일치·빈 칸은 ⑧(lib/calc/estate-item-intangible-validate)이 같은 판정으로 차단한다.
 * 빈 칸=null(미입력), 0=확정 0원. 일괄 채우기·초과 입력 지우기는 사용자의 명시적 클릭 1회로만 쓴다.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";

interface Props {
  itemId: string;
  /** 잔존연수 N — 기산일·평가기준일 미입력 등으로 알 수 없으면 undefined */
  years: number | undefined;
  value: (number | null)[] | undefined;
  onChange: (next: (number | null)[]) => void;
}

export function IntangibleYearlyIncomeTable({ itemId, years, value, onChange }: Props) {
  const [fillRaw, setFillRaw] = useState("");
  const arr = value ?? [];

  if (years == null) {
    return (
      <ToneCard tone="sky">
        <p className="text-xs">출원일(또는 사망일)과 평가기준일을 입력하면 연도별 수입금액 입력 칸이 나타납니다.</p>
      </ToneCard>
    );
  }
  if (years === 0) {
    return (
      <ToneCard tone="amber">
        <p className="text-xs">잔존연수가 0년(존속기간 만료)이라 입력할 연도가 없습니다.</p>
      </ToneCard>
    );
  }

  const excess = Math.max(0, arr.length - years);
  const writeRow = (index: number, v: string) => {
    const next = [...arr];
    while (next.length <= index) next.push(null); // 앞 칸은 미입력(null) — 0으로 채우지 않는다
    next[index] = v === "" ? null : parseAmount(v);
    onChange(next);
  };

  return (
    <FieldCard
      label="연도별 수입금액 (원)"
      hint="1년차 = 평가기준일부터 1년간, 2년차 = 그다음 1년간 … 확정된 금액을 연차마다 입력합니다. 수입이 없는 해는 0을 입력합니다."
    >
      <div data-testid={`intangible-ip-yearly-table-${itemId}`} className="space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1">
            <CurrencyInput
              label="모든 연도에 같은 금액 채우기"
              hideLabel
              hideUnit
              value={fillRaw}
              onChange={setFillRaw}
              placeholder="한 번에 채울 금액"
              data-testid={`intangible-ip-yearly-fill-value-${itemId}`}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={fillRaw === ""}
            onClick={() => onChange(Array.from({ length: years }, () => parseAmount(fillRaw)))}
            data-testid={`intangible-ip-yearly-fill-apply-${itemId}`}
          >
            {years}개 연도에 적용
          </Button>
        </div>

        <div className="grid grid-cols-[4.5rem_1fr] items-center gap-x-2 gap-y-1.5">
          {Array.from({ length: years }, (_, i) => (
            <div key={i + 1} className="contents">
              <span className="text-sm font-medium tabular-nums">{i + 1}년차</span>
              <CurrencyInput
                label={`${i + 1}년차 수입금액`}
                hideLabel
                hideUnit
                value={arr[i] != null ? String(arr[i]) : ""}
                onChange={(v) => writeRow(i, v)}
                data-testid={`intangible-ip-yearly-income-${itemId}-${i + 1}`}
              />
            </div>
          ))}
        </div>

        {excess > 0 && (
          <ToneCard tone="rose">
            <p className="text-xs">
              잔존연수 {years}년을 넘는 입력 {excess}개가 남아 있어 계산할 수 없습니다.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(arr.slice(0, years))}
              data-testid={`intangible-ip-yearly-excess-clear-${itemId}`}
            >
              초과 입력 {excess}개 지우기
            </Button>
          </ToneCard>
        )}
      </div>
    </FieldCard>
  );
}
