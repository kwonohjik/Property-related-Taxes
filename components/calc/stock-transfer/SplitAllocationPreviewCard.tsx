"use client";

/**
 * SplitAllocationPreviewCard — 분할 양도 모드 Step2의 「1단계 건별 입력에서 자동 산출」 값 표시
 *
 * 종전 Step2는 분할 모드에서도 단건 입력칸(양도가액 합계 · 1주당 취득가액)을 **빈 칸 + 필수 표시**로
 * 렌더했다. 배너는 「자동 산출됩니다」라고 하면서 값을 어디에도 보여주지 않았다
 * (계획서 `stock-split-lots-ui-bugfix.plan.md` D-3). 값은 엔진 매칭과 같은 함수에서 온다
 * (`previewSplitAllocation` — 사이드바와 공용).
 */

import { useMemo } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { previewSplitAllocation } from "@/lib/calc/stock-split-preview";
import { FB_MOVING_AVG_NOTICE } from "@/lib/tax-engine/stock-transfer/stock-family-business-lot";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

const METHOD_LABEL = { specific: "개별법", fifo: "선입선출법", moving_avg: "이동평균법" } as const;
const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
const fmt = (n: number) => n.toLocaleString("ko-KR");
/** 이동평균법의 ① 채택 주식수는 풀 비율 안분이라 소수가 될 수 있다 */
const fmtShares = (n: number) => (Number.isInteger(n) ? n : Number(n.toFixed(2))).toLocaleString("ko-KR");

export function SplitAllocationPreviewCard({
  form,
  side,
}: {
  form: StockTransferFormData;
  side: "transfer" | "acquisition";
}) {
  const detail = useMemo(() => previewSplitAllocation(form), [form]);
  const isTransfer = side === "transfer";
  // 의제취득일 전 매수 ① 비교가 켜진 경우만 — 산정 열·요약. 필요경비(개산공제·§97②2호 단서)는 3단계 이후라 결과에서 확정된다.
  const summary = detail?.preDeemedClause1Summary;
  const showBasis = !!summary && !summary.pooled;

  if (!detail) {
    return (
      <ToneCard tone="slate" title={isTransfer ? "양도가액 (자동 산출)" : "취득가액 (자동 산출)"}>
        <p className="text-xs text-slate-600 dark:text-slate-400" data-testid={`split-preview-${side}-pending`}>
          1단계 매수·매도 건의 일자·주식수·1주당 단가를 모두 입력하면 여기에 산출됩니다
          {form.costAllocationMethod === "specific" ? " (개별법은 매도 주식수만큼 배정이 끝나야 합니다)" : ""}.
        </p>
      </ToneCard>
    );
  }

  return (
    <ToneCard
      tone={isTransfer ? "emerald" : "amber"}
      title={
        isTransfer
          ? "양도가액 (1단계 매도 건 합계)"
          : `취득가액 (1단계 매수 건 · ${METHOD_LABEL[detail.method]} 매칭)`
      }
    >
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">{isTransfer ? "양도가액 합계" : "취득가액 합계"}</span>
        <strong
          className="font-mono tabular-nums"
          data-testid={isTransfer ? "split-preview-transfer-total" : "split-preview-acquisition-total"}
        >
          {fmt(isTransfer ? detail.totalTransferPrice : detail.totalAcquisitionPrice)}
        </strong>
      </div>
      {!isTransfer && summary && (
        <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="split-preview-clause1-summary">
          의제취득일 전 매수 ① {summary.method === "estimated" ? "환산취득가액" : "매매사례가액"} 비교 — ① 채택{" "}
          {fmtShares(summary.clause1Shares)}주 / 매도 {fmt(summary.soldShares)}주 (의제취득일 현재 1주당 기준시가{" "}
          {fmt(summary.deemedStdPerShare)}).
          {summary.pooled && " 이동평균법은 풀 평균 단가라 ① 채택분을 풀 비율로 안분했습니다."}
          {summary.unresolvedShares ? ` 양도 당시 기준시가가 없는 매도 ${fmtShares(summary.unresolvedShares)}주는 ②로 계산했습니다.` : ""}
        </p>
      )}
      {!isTransfer && (
        <table className="w-full text-xs">
          <thead className="text-slate-600 dark:text-slate-400">
            <tr>
              <th className="text-left font-normal">양도일</th>
              <th className="text-left font-normal">취득 기산일</th>
              <th className="text-right font-normal">주식수</th>
              <th className="text-right font-normal">1주당 취득가액</th>
              {showBasis && <th className="text-left font-normal pl-2">산정</th>}
              <th className="text-right font-normal">취득가액</th>
            </tr>
          </thead>
          <tbody>
            {detail.matched.map((m, i) => (
              <tr key={i}>
                <td>{fmtDate(m.saleDate)}</td>
                <td>{fmtDate(m.acquisitionDate)}</td>
                <td className="text-right font-mono tabular-nums">{fmt(m.buyShares)}</td>
                <td className="text-right font-mono tabular-nums">
                  {fmt(m.perShareBuyPrice)}
                  {m.buyCost !== undefined && (
                    <span className="ml-1 text-micro text-emerald-700 dark:text-emerald-300" data-testid="split-preview-fb-tag">
                      의제
                    </span>
                  )}
                </td>
                {showBasis && (
                  <td className="pl-2" data-testid="split-preview-basis">
                    {m.preDeemedSelected === "clause1"
                      ? summary?.method === "estimated"
                        ? "① 환산"
                        : "① 매매사례"
                      : m.preDeemedSelected === "clause2"
                        ? "② 물가상승"
                        : "—"}
                  </td>
                )}
                {/* §97의2④ 가업 lot은 취득원가 **총액**(`buyCost`)이 정본이다 — 1주당 값은 표시용 절사라 곱하면 항별 절사가 사라져 어긋난다 */}
                <td className="text-right font-mono tabular-nums" data-testid="split-preview-row-cost">
                  {fmt(m.buyCost ?? m.buyShares * m.perShareBuyPrice)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!isTransfer && detail.familyBusinessSummary && (
        <p className="text-xs text-emerald-800 dark:text-emerald-200" data-testid="split-preview-fb-summary">
          §97의2④ 가업상속 의제 취득가액이 포함된 값입니다 — 가업 상속 매수 건 중 매도에 배정된 {fmt(detail.familyBusinessSummary.shares)}주 몫
          {detail.familyBusinessSummary.pooled ? " (이동평균법은 가업 주식의 단가가 풀 평균에 섞여 있어 가업 몫만 따로 나눌 수 없습니다)" : ""}.
          {detail.method === "moving_avg" && ` ${FB_MOVING_AVG_NOTICE}`}
        </p>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {isTransfer
          ? "매도 건별 주식수 × 1주당 단가의 합계입니다. 수정은 1단계에서 하세요."
          : "양도한 주식수만큼 매칭된 매수 건의 원가입니다(남은 보유분은 포함하지 않습니다). 수정은 1단계에서 하세요." +
            (summary ? " ① 환산 채택분의 필요경비·§97②2호 단서 적용 후 취득가액은 결과에서 확정됩니다." : "")}
      </p>
    </ToneCard>
  );
}
