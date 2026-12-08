"use client";

/**
 * 부채 현가할인 산출근거 (상증령 §58② 입회금·보증금 등 채무가액 · 상증칙 §18의2②1호·§18의3)
 *   PayablePvBreakdown     — 행 하나의 상환분별 할인 내역(모달·카드 공용)
 *   PayablePvBreakdownCard — 현가 방식 부채 행 전부(평가차액 표 아래)
 * 값은 엔진 `evaluatePayablePV` 한 곳에서 나온다(표·별지·PDF와 같은 함수).
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { evaluatePayablePV, isPayablePvMethod } from "@/lib/tax-engine/property-valuation-payable";

const fmt = (n: number) => n.toLocaleString("ko-KR");

export function PayablePvBreakdown({ row, evaluationDate }: { row: EvaluationDeltaRow; evaluationDate?: Date | string }) {
  const out = evaluatePayablePV(row, evaluationDate);
  if (out.status !== "computed") return null;
  const ratePct = (out.rate.numer * 100) / out.rate.denom;
  const delta = out.value - row.bookAmount;
  return (
    <div className="space-y-1 text-xs" data-testid={`payable-breakdown-${row.rowId}`}>
      {out.deemed && (
        <p className="text-sky-800 dark:text-sky-200">
          회수기간이 정해지지 않은 시설물이용권 입회금·보증금이므로 상환기간을 5년으로 봅니다 (상증칙 §18의2②1호 후단).
        </p>
      )}
      <p className="text-muted-foreground">
        상환 연도별{" "}
        <Frac top="상환금액" bottom={<>(1 + 적정할인율 {ratePct}%)<sup>평가기준일부터 상환일이 속하는 연수</sup></>} />의 합계 = 상증법 평가액
      </p>
      <ul className="space-y-0.5">
        {out.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>
              {l.dateISO} 상환{" "}
              <Frac top={`${fmt(l.amount)}원`} bottom={<>(1 + {ratePct}%)<sup>{l.n}</sup></>} />
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap">{fmt(l.pv)}원</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 font-semibold border-t border-amber-200 pt-1 dark:border-amber-800">
        <span>상증법 평가액</span>
        <span className="font-mono tabular-nums whitespace-nowrap" data-testid={`payable-value-${row.rowId}`}>
          {fmt(out.value)}원
        </span>
      </p>
      <p className="flex justify-between gap-2">
        <span>평가차액 = 상증법 평가액 − 장부가액 {fmt(row.bookAmount)}원</span>
        <span className="font-mono tabular-nums whitespace-nowrap">
          {delta < 0 ? `△${fmt(Math.abs(delta))}` : fmt(delta)}원
        </span>
      </p>
    </div>
  );
}

export function PayablePvBreakdownCard({
  liabilityRows,
  evaluationDate,
}: {
  liabilityRows: EvaluationDeltaRow[];
  evaluationDate?: Date | string;
}) {
  const pvRows = liabilityRows.filter(
    (r) => isPayablePvMethod(r.valuationMethod) && evaluatePayablePV(r, evaluationDate).status === "computed",
  );
  if (pvRows.length === 0) return null;
  return (
    <ToneCard tone="amber" title="부채 현재가치 할인 산출근거 (상증령 §58②)">
      <div className="space-y-3" data-testid="payable-pv-breakdown-card">
        {pvRows.map((r) => (
          <div key={r.rowId} className="space-y-1">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">{r.accountName || "계정과목 미입력"}</p>
            <PayablePvBreakdown row={r} evaluationDate={evaluationDate} />
          </div>
        ))}
      </div>
    </ToneCard>
  );
}
