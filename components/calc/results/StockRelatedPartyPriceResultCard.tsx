"use client";

/**
 * StockRelatedPartyPriceResultCard — 특수관계인 등 고가양도·저가양수 가격 조정 결과 (⑦, 소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.5 (PR-6)
 *
 * 엔진 echo(`result.relatedPartyPriceAdjustment`)를 그대로 읽는다 — 산식을 화면에서 다시 계산하지 않는다.
 * 첫 줄은 한국어 풀어쓰기(변수 약어·floor 금지, 숫자 끝 «원» 표기 금지):
 *   · 법 §96③2호          「양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000」
 *   · 법 §96③1호         「양도가액 300,000,000 = 법인세법 §52 시가 300,000,000 (거래대가 500,000,000)」
 *   · 영 §163⑩1호        「취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000」
 *   · 영 §163⑩2호        「취득가액 … = 거래대가 … + 소득처분 금액 …」
 * 취득측에 다른 가산·차감(영 §163⑩1호)이 겹치면 좌변은 최종 취득가액이 아니라 «가산 후 거래대가»다.
 * 접힘 상세는 `breakdown`(시가 / 차액 / 공제 / 증여재산가액)이고 인쇄 시 자동으로 펼친다(print-only-css-toggle).
 * 증권거래세는 조정 전 거래대가 기준이다 — 양도가액 줄 옆에 그 사실을 적는다. 결과는 중립적 사실만 쓴다.
 */

import { useState } from "react";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { RelatedPartyPriceAdjustment } from "@/lib/tax-engine/related-party-price-adjustment";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { fmtRpAmount } from "@/components/calc/stock-transfer/RelatedPartyPricePreview";
import { rpNotAppliedLine } from "@/components/calc/stock-transfer/RelatedPartyPricePreview";

const fmt = (n: number): string => n.toLocaleString("ko-KR");

/** 적용된 조정의 산식 한 줄 — basis별 풀어쓰기. `stacked` = 취득가액에 다른 가산·차감이 더 겹친다 */
export function relatedPartyFormula(r: RelatedPartyPriceAdjustment, stacked = false): string {
  const label =
    r.side === "sale"
      ? "양도가액"
      : !stacked
        ? "취득가액"
        : r.basis === "163_10_2"
          ? "소득처분 가산 후 거래대가"
          : "§35 가산 후 거래대가";
  switch (r.basis) {
    case "96_3_1":
      return `${label} ${fmt(r.adjustedPrice)} = 법인세법 §52 시가 ${fmt(r.marketValue)} (거래대가 ${fmt(r.contractPrice)})`;
    case "96_3_2_ga":
      return `${label} ${fmt(r.adjustedPrice)} = 거래대가 ${fmt(r.contractPrice)} − 증여재산가액 ${fmt(r.giftAmount)}`;
    case "163_10_1":
      return `${label} ${fmt(r.adjustedPrice)} = 거래대가 ${fmt(r.contractPrice)} + 증여재산가액 ${fmt(r.giftAmount)}`;
    case "163_10_2":
      return `${label} ${fmt(r.adjustedPrice)} = 거래대가 ${fmt(r.contractPrice)} + 소득처분 금액 ${fmt(r.disposalAdjustment)}`;
    default:
      return `${label} ${fmt(r.adjustedPrice)} (조정 없음)`;
  }
}

const BASIS_LABEL: Record<NonNullable<RelatedPartyPriceAdjustment["basis"]>, string> = {
  "96_3_1": "소득세법 §96③1호 (특수관계법인 고가양도 — 시가로 대체)",
  "96_3_2_ga": "소득세법 §96③2호 (증여재산가액을 양도가액에서 뺌 — 상증법 §35)",
  "163_10_1": "소득세법 시행령 §163⑩1호 (증여재산가액을 취득가액에 더함 — 상증법 §35)",
  "163_10_2": "소득세법 시행령 §163⑩2호 (법인세법 §67 소득처분 금액을 취득가액에 더함)",
};

/** 상장주식 취득 거래 장소 — 취득측 조정이 상증령 §26①2호의 제외 대상이 아닌 거래라는 근거 한 줄 */
const ACQ_VENUE_NOTE: Record<NonNullable<NonNullable<StockTransferResult["relatedPartyPriceAdjustment"]>["acqVenue"]>, string> = {
  after_hours: "취득 거래 장소: 시간외대량매매(당일 종가 제외) — 상증령 §26①2호 가목이 시간외시장 거래를 제외 대상에서 빼므로 상증법 §35 대상입니다",
  ats: "취득 거래 장소: 다자간매매체결회사(2026.2.27. 전 취득) — 나목이 생기기 전이라 증권시장에서 거래된 것이 아니므로 상증령 §26①2호의 제외 대상이 아니고 상증법 §35 대상입니다",
  otc: "취득 거래 장소: 장외(증권시장 밖) — 증권시장에서 거래된 것이 아니므로 상증령 §26①2호의 제외 대상이 아니고 상증법 §35 대상입니다",
};

function SideRow({ r, stacked = false }: { r: RelatedPartyPriceAdjustment; stacked?: boolean }) {
  const [open, setOpen] = useState(false);
  const sideLabel = r.side === "sale" ? "양도가액" : "취득가액";
  const tid = `rp-result-${r.side}`;
  return (
    <div className="space-y-1" data-testid={tid}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200" data-testid={`${tid}-formula`}>
          {r.applied ? relatedPartyFormula(r, stacked) : rpNotAppliedLine(sideLabel, r.message)}
        </p>
        {r.breakdown.length > 0 && <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone={r.side === "sale" ? "emerald" : "amber"} />}
      </div>
      {r.applied && r.basis && <p className="text-xs text-slate-600 dark:text-slate-400">적용 근거: {BASIS_LABEL[r.basis]}</p>}
      {r.side === "sale" && r.applied && (
        <p className="text-xs text-slate-600 dark:text-slate-400">증권거래세는 조정 전 거래대가 {fmt(r.contractPrice)} 기준입니다.</p>
      )}
      {r.breakdown.length > 0 && (
        <dl className={`${open ? "block" : "hidden print:block"} font-mono tabular-nums text-xs space-y-0.5 pt-1`}>
          {r.breakdown.map((step, i) => (
            <div key={i} className="flex justify-between gap-3">
              <dt className="font-sans">
                {step.label}
                {step.note ? ` — ${step.note}` : ""}
              </dt>
              <dd className="text-right">{fmtRpAmount(step.amount)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function StockRelatedPartyPriceResultCard({
  result,
}: {
  result: Pick<StockTransferResult, "relatedPartyPriceAdjustment" | "deemedProfit453Addition" | "taxedGiftAdjustmentDetail">;
}) {
  const echo = result.relatedPartyPriceAdjustment;
  if (!echo || (!echo.sale && !echo.purchase)) return null;
  const purchaseStacked = result.deemedProfit453Addition !== undefined || result.taxedGiftAdjustmentDetail !== undefined;
  return (
    <div
      className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-5 py-4 space-y-3 dark:border-emerald-800 dark:bg-emerald-950/30"
      data-testid="rp-result-card"
    >
      <p className="font-semibold text-sm text-emerald-800 dark:text-emerald-200">특수관계인 등과의 거래가액 조정 (소득세법 §96③ · 시행령 §163⑩)</p>
      {echo.sale && <SideRow r={echo.sale} />}
      {echo.purchase && <SideRow r={echo.purchase} stacked={purchaseStacked} />}
      {/* 증여재산가액을 더한 경우(영 §163⑩1호 — 상증법 §35)만 — 법인세법 §67 소득처분 가산(2호)은 §35 근거가 아니다 */}
      {echo.purchase && echo.acqVenue && echo.purchase.basis === "163_10_1" && (
        <p className="text-xs text-slate-600 dark:text-slate-400" data-testid="rp-result-acq-venue">
          {ACQ_VENUE_NOTE[echo.acqVenue]}
        </p>
      )}
    </div>
  );
}
