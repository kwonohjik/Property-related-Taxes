"use client";

/**
 * 필지별 계산 내역 (펼치기/접기) — `TransferTaxResultView` 에서 분리했다(800줄 정책, Q-12 PR-3 · 동작 무변경).
 */
import { useState } from "react";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Row } from "@/components/calc/results/transfer/TransferTaxResultViewHelpers";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { ExpropriationValuationCard } from "@/components/calc/results/transfer/ExpropriationValuationCard";

/** 필지별 계산 내역 목록 — 단건 결과와 연간 합산 건별 상세가 같이 쓴다. 필지가 없으면 그리지 않는다. */
export function ParcelDisclosureList({ parcels, lthdName }: { parcels: TransferTaxResult["parcelDetails"]; lthdName?: string }) {
  if (!parcels?.length) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-muted-foreground">필지별 계산 내역</h3>
      {parcels.map((pr, idx) => (
        <ParcelDisclosure key={pr.id} pr={pr} idx={idx} lthdName={lthdName} />
      ))}
    </div>
  );
}

// ── 필지별 계산 내역 (펼치기/접기 — 자산 카드와 동일 표준 칩) ──────────
export function ParcelDisclosure({
  pr,
  idx,
  lthdName = "장기보유특별공제",
}: {
  /** 2028.1.1. 이후 양도의 공제 이름(`result.lthdName`) */
  lthdName?: string;
  pr: NonNullable<TransferTaxResult["parcelDetails"]>[number];
  idx: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-4 py-3 bg-muted/20 hover:bg-muted/40 text-sm font-medium text-left"
      >
        <span>필지 {idx + 1}</span>
        <span className="ml-auto font-mono tabular-nums text-xs text-muted-foreground">
          양도차익 {formatKRW(pr.transferGain)}
        </span>
        <span className={expandToggleClass("slate")} aria-hidden>
          {expandToggleLabel(open)}
        </span>
      </button>
      <div className={open ? "" : "hidden print:block"}>
        <table className="w-full text-sm border-collapse [&_tr]:border-b [&_tr]:border-border [&_tr:last-child]:border-0">
          <tbody>
            <Row label="안분 양도가액" value={formatKRW(pr.allocatedTransferPrice)} sub />
            <Row label="취득가액" value={formatKRW(pr.acquisitionPrice)} sub />
            {pr.sec163_9Proviso1 && <Sec163_9Rows d={pr.sec163_9Proviso1} />}
            {pr.estimatedDeduction > 0 && (
              <Row label="필요경비 (개산공제 §163⑥)" value={`- ${formatKRW(pr.estimatedDeduction)}`} sub />
            )}
            {pr.expenses > 0 && (
              <Row label={pr.swapApplied ? "필요경비 (자본·양도비 §97②단서)" : pr.estimatedDeduction > 0 ? "필요경비 (자본·양도비)" : "필요경비"} value={`- ${formatKRW(pr.expenses)}`} sub />
            )}
            {(pr.commonTransferExpenseShare ?? 0) > 0 && (
              // 함께 양도의 총 양도비 중 이 필지 몫 — 위 필요경비에 들어 있다(「소득세법」 §100② 후단 · 필지 안분 양도가액 비율).
              <Row
                label={
                  pr.estimatedDeduction > 0
                    ? "총 양도비 몫 (§100② 후단 안분) — 환산이라 개산공제만 공제(§97②2호)"
                    : "└ 그중 총 양도비 몫 (§100② 후단 안분)"
                }
                value={formatKRW(pr.commonTransferExpenseShare ?? 0)}
                sub
              />
            )}
            <Row label="양도차익" value={formatKRW(pr.transferGain)} />
            <Row
              label={pr.lthdBasis ? lthdName : `${lthdName} (${(pr.longTermHoldingRate * 100).toFixed(0)}%)`}
              value={pr.longTermHoldingDeduction > 0 ? `- ${formatKRW(pr.longTermHoldingDeduction)}` : "해당없음"}
              sub
            />
            {pr.lthdBasis && (
              <tr>
                <td colSpan={2} className="px-4 py-1.5 text-caption text-muted-foreground" data-testid="parcel-lthd-basis">
                  {pr.lthdBasis}
                </td>
              </tr>
            )}
            <Row label="양도소득금액" value={formatKRW(pr.transferIncome)} highlight />
            {pr.reductionBasis && (
              <tr>
                <td colSpan={2} className="px-4 py-1.5 text-caption text-muted-foreground" data-testid="parcel-reduction-basis">
                  {pr.reductionBasis}
                </td>
              </tr>
            )}
            {pr.rateBasis && (
              <tr>
                <td colSpan={2} className="px-4 py-1.5 text-caption text-muted-foreground" data-testid="parcel-rate-basis">
                  세율(필지 취득일 기준): {pr.rateBasis}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {/*
          공익수용 양도당시 기준시가 차감 특례 (소득령 §164⑨ 1호) 산출근거 — **필지별**.
          필지마다 개별공시지가가 달라 min[] 선택이 독립이므로 자산-수준으로 승격하지 않는다.
        */}
        {pr.expropriationValuationDetail && (
          <div className="mt-3">
            <ExpropriationValuationCard detail={pr.expropriationValuationDetail} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 1990.8.30. 전 상속·증여 필지 — 「소득세법 시행령」 §163⑨ 단서 1호 비교(의제취득일 전이면 ③ 환산까지).
 * 엔진 echo(`ParcelResult.sec163_9Proviso1`) 그대로 — 화면이 다시 고르지 않는다.
 */
function Sec163_9Rows({ d }: { d: NonNullable<NonNullable<TransferTaxResult["parcelDetails"]>[number]["sec163_9Proviso1"]> }) {
  const mark = (k: typeof d.selected) => (d.selected === k ? " ← 큰 금액" : "");
  return (
    <>
      <Row label={`① 평가액${mark("reported")}`} value={formatKRW(d.reported)} sub />
      {/* 입력이 없어 0인 후보는 숨긴다(채택된 행은 항상 보인다) */}
      {(d.sec164 > 0 || d.selected === "sec164") && <Row label={`② 영 §164④ 가액${mark("sec164")}`} value={formatKRW(d.sec164)} sub />}
      {d.converted !== undefined && (d.converted > 0 || d.selected === "converted") && (
        <Row label={`③ 환산취득가액${mark("converted")}`} value={formatKRW(d.converted)} sub />
      )}
      {d.incidental && (
        <Row
          label={d.incidental.added ? "+ 취득세 등 부대비용 (소득세법 시행령 §89①3호)" : "취득세 등 부대비용 — 환산취득가액 채택이라 더하지 않음"}
          value={formatKRW(d.incidental.amount)}
          sub
        />
      )}
      <tr>
        <td colSpan={2} className="px-4 py-1.5 text-caption text-muted-foreground" data-testid="parcel-sec163-9-basis">
          {d.legalBasis} — 필지마다 비교했습니다(여러 필지를 합쳐 비교해야 하는지는 확인 필요).
        </td>
      </tr>
    </>
  );
}
