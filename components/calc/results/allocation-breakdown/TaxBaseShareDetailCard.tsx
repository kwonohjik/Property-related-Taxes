"use client";

/**
 * ③ 상속인별 과세표준 상당액 (⑥) — TaxBaseShareDetailCard (집행기준 19-17-1)
 * ㉠ 직접배부 + ㉡ 간접배부(분자×본인*1÷분모) = ㉢ 계. 영리법인 포함(㉠ 사전증여 과세표준).
 * *3 = 집계표 *3(summaryTable.distributableTaxBaseAfterGifts — 영리법인 유증분까지 제외).
 *   ⑪ 산식의 분모(computedTaxShareDenominator)는 영리법인 유증분을 포함하므로 다르면 따로 적는다.
 * 과세표준 0원: 엔진이 ㉠·㉡·㉢을 0으로 두고 증여 과세표준을 priorGiftTaxBase로 남긴다 — 그 사유를 ㉠ 아래에 적는다.
 * echo: perHeir.directTaxBaseShare/indirectTaxBaseShare/taxBaseShare/priorGiftTaxBase,
 *       heirAllocationResult.indirectNumerator/indirectDistributionBase/negativeNetShareTotal/computedTaxShareDenominator
 * 간접배부 분모 = 증여재산 제외 과세가액 + 0원으로 본 사람의 넘는 금액(있을 때만 — 옛 결과는 echo가 없어 종전 표시).
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { sortHeirs, labelOf } from "@/lib/calc/heir-allocation-summary";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton } from "../deduction-breakdown/shared";
import { Frac } from "../shared/FormulaParts";
import { NegativeNetShareRow } from "./NegativeNetShareRow";

export function TaxBaseShareDetailCard({
  result,
  heirs,
}: {
  result: InheritanceTaxResult;
  heirs: Heir[];
}) {
  const [open, setOpen] = useState(false);
  const a = result.heirAllocationResult;
  const perHeir = a?.perHeir ?? {};
  const numerator = a?.indirectNumerator ?? 0;
  const netEstateBase = a?.indirectDistributionBase ?? 0;
  const shortfall = a?.negativeNetShareTotal ?? 0;
  const denomBase = netEstateBase + shortfall;
  const allocDenom = a?.computedTaxShareDenominator ?? 0;
  // 집계표 *3과 같은 값 (RO2612 view-inheritance-06). 구 결과(필드 없음)는 ⑪ 분모로 대체 — 유증 기능 전엔 같은 값.
  const star3 = result.summaryTable?.distributableTaxBaseAfterGifts ?? allocDenom;
  const rows = sortHeirs(heirs); // ⑥은 영리법인 포함 (U6)

  return (
    <div data-testid="calc-basis-card-taxbase-share">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">상속인별 과세표준 상당액 <span className="text-muted-foreground">(⑥)</span></span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm tabular-nums">{formatKRW(result.taxBase)}</span>
          <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
        </span>
      </div>
      <div className={open ? "block" : "hidden print:block"}>
        <DetailTable>
          <DetailRow label="간접배부대상 과세표준" value={formatKRW(numerator)} muted />
          <DetailRow label="간접배부 분모 (증여재산 제외 과세가액)" value={formatKRW(netEstateBase)} muted />
          {shortfall > 0 && (
            <>
              <DetailRow label="+ 0원으로 본 사람의 넘는 금액" value={formatKRW(shortfall)} indent muted />
              <DetailRow label="= 간접배부에 쓴 분모" value={formatKRW(denomBase)} indent muted />
            </>
          )}
          {rows.map((h) => {
            const p = perHeir[h.id];
            if (!p) return null;
            const star1 = p.taxableValueShare - p.priorGiftAmount;
            const giftDeduction = p.priorGiftAmount - p.directTaxBaseShare;
            return (
              <div key={h.id}>
                <DetailRow
                  label={`${labelOf(h.id, heirs)} ㉠ 직접배부 (${p.priorGiftTaxBase !== undefined ? "배부할 과세표준 없음" : "사전증여 과세표준"})`}
                  value={formatKRW(p.directTaxBaseShare)}
                />
                {p.priorGiftTaxBase !== undefined && (
                  <DetailRow
                    label={`= 상속세 과세표준이 0원이라 배부할 과세표준이 없어 0 (증여재산 과세표준 ${formatKRW(p.priorGiftTaxBase)})`}
                    value=""
                    indent
                    muted
                  />
                )}
                {p.directTaxBaseShare > 0 && giftDeduction > 0 && (
                  <DetailRow
                    label={`= 사전증여 ${formatKRW(p.priorGiftAmount)} − ${(p.priorGiftSpecialTaxBase ?? 0) > 0 ? "증여재산공제·조특법 특례 공제" : "증여재산공제"} ${formatKRW(giftDeduction)}`}
                    value=""
                    indent
                    muted
                  />
                )}
                <DetailRow
                  label={`${labelOf(h.id, heirs)} ㉡ 간접배부`}
                  value={formatKRW(p.indirectTaxBaseShare)}
                />
                {p.indirectTaxBaseShare > 0 && (
                  <DetailRow
                    label={
                      <>
                        = {formatKRW(numerator)} × <Frac top={formatKRW(star1)} bottom={formatKRW(denomBase)} />
                      </>
                    }
                    value=""
                    indent
                    muted
                  />
                )}
                <NegativeNetShareRow result={result} heirId={h.id} />
                <DetailRow
                  label={`${labelOf(h.id, heirs)} ㉢ 과세표준 상당액 계`}
                  value={formatKRW(p.taxBaseShare)}
                />
              </div>
            );
          })}
          {/* 수증자를 고르지 않은 비상속인 증여 — 상속인 열 없이 직접배부 합계(간접배부 분자에서 이미 뺐다, 상증령 §3①2호 · 사용자 결정 2026-12-17) */}
          {a?.manualNonHeirGifts && (
            <>
              <DetailRow
                label={`수증자를 고르지 않은 비상속인 증여 ${a.manualNonHeirGifts.count}건 ㉠ 직접배부 (${result.taxBase > 0 ? "사전증여 과세표준" : "배부할 과세표준 없음"} — 상속인별로 나누지 않음)`}
                value={formatKRW(result.taxBase > 0 ? a.manualNonHeirGifts.giftTaxBase : 0)}
              />
              {result.taxBase <= 0 && a.manualNonHeirGifts.giftTaxBase > 0 && (
                <DetailRow
                  label={`= 상속세 과세표준이 0원이라 배부할 과세표준이 없어 0 (증여재산 과세표준 ${formatKRW(a.manualNonHeirGifts.giftTaxBase)})`}
                  value=""
                  indent
                  muted
                />
              )}
            </>
          )}
          <SubTotalRow label="*3 상속인등 과세표준상당액 (영리법인 제외)" value={formatKRW(star3)} />
          {allocDenom !== star3 && (
            <DetailRow label={`⑪ 배부 분모 (영리법인 유증분${Object.values(perHeir).some((p) => p.corporateLegateeGiftTaxShare !== undefined) ? "·유증받은 영리법인의 사전증여분" : ""} 포함)`} value={formatKRW(allocDenom)} muted />
          )}
        </DetailTable>
      </div>
    </div>
  );
}
