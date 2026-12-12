"use client";

/**
 * §45의4 손익 명세 입력 — 별지 제10호의4서식 부표4(부문별 영업이익 명세서) · 부표3 ⑥⑦(나) · ⑬⑭(나-1).
 * 개시사업연도 섹션과 정산 사업연도 행이 같이 쓴다. 총매출·부문 매출은 기존 매출액 칸과 같은 값이다(같은 사실을 두 번 받지 않는다).
 * 계산된 이익 표시는 엔진과 같은 식(`boEffectiveProfitFields`)으로 그린다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { TONE } from "@/components/calc/shared/tones";
import { buildBoStatement } from "@/lib/calc/gift-deemed-bo-statement";
import { boEffectiveProfitFields } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import { resolveBoProfit } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import { boStatementPreAdjust } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import type { BoStatementForm } from "./deemed-form-phase3";

const EMPTY: BoStatementForm = { totalCost: "", totalSga: "", divisionCost: "", divisionSga: "", adjPlus: "", adjMinus: "" };

type Props = {
  mode: "division" | "sales_ratio";
  totalSales: string;
  divisionSales: string;
  statement: BoStatementForm | undefined;
  onSales: (patch: { totalSales?: string; divisionSales?: string }) => void;
  onStatement: (next: BoStatementForm) => void;
  /** testid 접두어 — 개시 `bo-st`, 정산 행 `bo-year-{i}-st` */
  testPrefix: string;
};

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function BoStatementFields({ mode, totalSales, divisionSales, statement, onSales, onStatement, testPrefix: p }: Props) {
  const st = statement ?? EMPTY;
  const put = (k: keyof BoStatementForm) => (v: string) => onStatement({ ...st, [k]: v });
  const division = mode === "division";
  const built = buildBoStatement(mode, totalSales, divisionSales, st);
  const eff = boEffectiveProfitFields(mode, { statement: built });
  const before = boStatementPreAdjust(mode, built);
  const after = (division ? eff.divisionProfit : eff.totalOperatingProfit) ?? 0;
  return (
    <div className="space-y-3">
      <CurrencyInput label="총매출액" value={totalSales} onChange={(v) => onSales({ totalSales: v })} hint="기업회계기준 손익계산서의 매출액 (부표4 1.)" data-testid={`${p}-total-sales`} />
      <CurrencyInput label="총매출원가" value={st.totalCost} onChange={put("totalCost")} data-testid={`${p}-total-cost`} />
      <CurrencyInput label="판매비와 관리비" value={st.totalSga} onChange={put("totalSga")} data-testid={`${p}-total-sga`} />
      <CurrencyInput
        label="사업기회를 제공받은 부문의 매출액"
        value={divisionSales}
        onChange={(v) => onSales({ divisionSales: v })}
        data-testid={`${p}-division-sales`}
      />
      {division && (
        <>
          <CurrencyInput label="부문 매출원가" value={st.divisionCost} onChange={put("divisionCost")} data-testid={`${p}-division-cost`} />
          <CurrencyInput label="부문 판매비와 관리비" value={st.divisionSga} onChange={put("divisionSga")} data-testid={`${p}-division-sga`} />
        </>
      )}
      <CurrencyInput
        label={division ? "세무조정 가산(+) — 부문 영업이익" : "세무조정 가산(+) — 전체 영업이익"}
        value={st.adjPlus}
        onChange={put("adjPlus")}
        hint="법인세법 §23·§33·§34·§40·§41, 같은 법 시행령 §44의2·§74 세무조정만 (상증령 §34의4③)"
        data-testid={`${p}-adj-plus`}
      />
      <CurrencyInput label={division ? "세무조정 차감(−) — 부문 영업이익" : "세무조정 차감(−) — 전체 영업이익"} value={st.adjMinus} onChange={put("adjMinus")} data-testid={`${p}-adj-minus`} />
      <p className={`rounded-md px-3 py-2 text-xs ${TONE.sky.chip}`} data-testid={`${p}-computed`}>
        {division
          ? `⑬ 부문 영업이익 ${won(before)} → ⑮ 세무조정 후 ${won(after)}`
          : `⑥ 전체 영업이익 ${won(before)} → ⑧ 세무조정 후 ${won(after)} → ⑪ 부문 이익 ${won(resolveBoProfit(mode, eff))}`}
      </p>
    </div>
  );
}
