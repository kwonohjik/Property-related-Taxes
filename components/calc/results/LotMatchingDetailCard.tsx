"use client";

/**
 * LotMatchingDetailCard — 분할 매수·분할 양도 매칭 상세 카드 (Plan v2.2)
 *
 * split 모드 활성 시 결과 화면에 노출 (보유기간 카드 직후).
 * 산정방법 배지 + sub-lot별 매칭 표 + 합계 행.
 *
 * footnote: "산정방법은 납세자 입증책임 — 세법 명문 부재"
 */

import { useState } from "react";
import type { LotMatchingDetail } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { FormulaText } from "./shared/FormulaParts";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";

const METHOD_LABEL: Record<LotMatchingDetail["method"], string> = {
  specific: "개별법",
  fifo: "선입선출법 (FIFO)",
  moving_avg: "이동평균법",
};

function formatDate(d: Date): string {
  const iso = new Date(d).toISOString();
  return iso.slice(0, 10);
}

/** 매도단가 × 주식수가 양도가액과 다르다 = 단가는 버림한 참고값 */
const isSalePriceRounded = (m: LotMatchingDetail["matched"][number]) =>
  m.saleAmount !== undefined && m.saleAmount !== m.saleShares * m.perShareSalePrice;

interface Props {
  detail: LotMatchingDetail;
  /**
   * §97②2호 단서(의제취득일 전 매수 ① 환산 채택분)로 취득가액 차감에서 빠진 금액 — 엔진 echo.
   * 이 표의 매수단가·합계는 총액이라 결과의 취득가액과 이만큼 다르다(`transferPrice − 취득가액 − 필요경비 = 양도소득금액`이 결과 기준).
   */
  swapRemovedAcquisition?: number;
  /** 자본조정으로 수량이 환산된 매수 건이 있다 — 매수단가 열의 뜻을 각주로 알린다 */
  capitalAdjusted?: boolean;
  /** 단기·장기 행이 속한 세율 묶음(`lotRateGroupLabels`) — 없으면 「세율 구분」 열을 그리지 않는다 */
  rateGroups?: { short: string; long: string };
  /** 단기분·장기분에 다른 세율을 쓴 종목의 묶음별 계산 — 엔진 echo */
  mixedRateDetail?: StockTransferResult["mixedRateDetail"];
}

/** 세율 묶음 한 줄 산식 */
function rateFormula(
  label: string,
  g: { taxBase: number; rate: number; tax: number; progressiveDeduction?: number },
): string {
  const n = (v: number) => v.toLocaleString("ko-KR");
  const deduction = g.progressiveDeduction ? ` − 누진공제 ${n(g.progressiveDeduction)}` : "";
  return `${label} 과세표준 ${n(g.taxBase)} × ${(g.rate * 100).toFixed(0)}%${deduction} = ${n(g.tax)}`;
}

export function LotMatchingDetailCard({ detail, swapRemovedAcquisition, capitalAdjusted, rateGroups, mixedRateDetail }: Props) {
  const [expanded, setExpanded] = useState(true);
  // §97의2④ 가업 lot이 섞이면 sub-lot 취득원가 **총액**(`buyCost`)이 정본이다 — 1주당(표시용 절사) × 주식수와 다를 수 있어 열을 따로 보인다.
  const showCostColumn = detail.matched.some((m) => m.buyCost !== undefined);
  // 합계 총액·교환으로 판 경우 양도가액은 매칭별 `saleAmount`가 정본이다 — 매도단가(버림) × 주식수와 다를 수 있다.
  const showSaleColumn = detail.matched.some((m) => m.saleAmount !== undefined);
  const inexactSalePrice = detail.matched.some(isSalePriceRounded);

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 my-4 dark:bg-violet-950/40">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-semibold text-violet-900 flex items-center gap-2 dark:text-violet-200">
          🔀 로트별 매칭 상세
          <span className="rounded-full bg-violet-200 px-2 py-0.5 text-xs font-bold text-violet-800">
            {METHOD_LABEL[detail.method]}
          </span>
        </h3>
        <ExpandToggleButton
          open={expanded}
          onClick={() => setExpanded((e) => !e)}
          tone="violet"
        />
      </div>

      <p className="text-xs text-violet-700 mb-3 dark:text-violet-300">
        ⓘ 산정방법은 납세자 입증책임 — 세법 명문 부재 (KoreanLaw 검증 2026-05-18 / §104②·§163)
        {detail.method === "moving_avg" && detail.weightedAvgPerShare !== undefined && (
          <span className="ml-1">
            · 이동평균 단가 (마지막 매도 적용) <strong>{detail.weightedAvgPerShare.toLocaleString("ko-KR")}</strong>
            <span className="ml-1 text-violet-700 dark:text-violet-400">— 매도별 단가는 아래 표 매수단가 열 참조</span>
          </span>
        )}
      </p>

      {/* 접어도 DOM에 남긴다 — 인쇄 시 자동 펼침(print-only-css-toggle). 조건부 렌더면 접은 채 인쇄할 때 매칭 표가 빠진다. */}
      <div className={expanded ? "overflow-x-auto" : "hidden print:block overflow-x-auto"}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-violet-100 text-violet-900">
                <th className="border border-violet-300 p-1.5 text-left">#</th>
                <th className="border border-violet-300 p-1.5 text-left">§104② 기산일</th>
                <th className="border border-violet-300 p-1.5 text-left">매도일</th>
                <th className="border border-violet-300 p-1.5 text-right">매칭주식수</th>
                <th className="border border-violet-300 p-1.5 text-right">매수단가</th>
                {showCostColumn && <th className="border border-violet-300 p-1.5 text-right">취득원가</th>}
                <th className="border border-violet-300 p-1.5 text-right">매도단가</th>
                {showSaleColumn && <th className="border border-violet-300 p-1.5 text-right">양도가액</th>}
                <th className="border border-violet-300 p-1.5 text-right">보유일수</th>
                <th className="border border-violet-300 p-1.5 text-center">구분</th>
                <th className="border border-violet-300 p-1.5 text-right">sub양도차익</th>
                {rateGroups && <th className="border border-violet-300 p-1.5 text-center">세율 구분</th>}
              </tr>
            </thead>
            <tbody>
              {detail.matched.map((sub, idx) => (
                <tr key={idx} className={sub.perLotGain < 0 ? "bg-red-50/40 dark:bg-red-950/40" : "bg-white dark:bg-gray-900"}>
                  <td className="border border-violet-200 p-1.5">{idx + 1}</td>
                  <td className="border border-violet-200 p-1.5">{formatDate(sub.acquisitionDate)}</td>
                  <td className="border border-violet-200 p-1.5">{formatDate(sub.saleDate)}</td>
                  <td className="border border-violet-200 p-1.5 text-right">{sub.buyShares.toLocaleString("ko-KR")}</td>
                  <td className="border border-violet-200 p-1.5 text-right">
                    {sub.perShareBuyPrice.toLocaleString("ko-KR")}
                    {sub.buyCost !== undefined && (
                      <span className="ml-1 text-emerald-700 dark:text-emerald-300" data-testid="lot-detail-fb-tag">의제</span>
                    )}
                  </td>
                  {showCostColumn && (
                    <td className="border border-violet-200 p-1.5 text-right" data-testid="lot-detail-row-cost">
                      {(sub.buyCost ?? sub.buyShares * sub.perShareBuyPrice).toLocaleString("ko-KR")}
                    </td>
                  )}
                  <td className="border border-violet-200 p-1.5 text-right">
                    {inexactSalePrice && "약 "}
                    {sub.perShareSalePrice.toLocaleString("ko-KR")}
                  </td>
                  {showSaleColumn && (
                    <td
                      className="border border-violet-200 p-1.5 text-right font-mono tabular-nums whitespace-nowrap"
                      data-testid="lot-detail-row-sale"
                    >
                      {(sub.saleAmount ?? sub.saleShares * sub.perShareSalePrice).toLocaleString("ko-KR")}
                    </td>
                  )}
                  <td className="border border-violet-200 p-1.5 text-right">{sub.holdingDays}</td>
                  <td className="border border-violet-200 p-1.5 text-center">
                    {sub.isShortTerm ? (
                      <span className="text-red-700 font-medium dark:text-red-400">단기</span>
                    ) : (
                      <span className="text-emerald-700 font-medium dark:text-emerald-300">장기</span>
                    )}
                  </td>
                  <td className={`border border-violet-200 p-1.5 text-right ${sub.perLotGain < 0 ? "text-red-700 dark:text-red-300" : ""}`}>
                    {sub.perLotGain < 0
                      ? `(${Math.abs(sub.perLotGain).toLocaleString("ko-KR")})`
                      : sub.perLotGain.toLocaleString("ko-KR")}
                  </td>
                  {rateGroups && (
                    <td className="border border-violet-200 p-1.5 text-center" data-testid="lot-detail-row-rate-group">
                      {sub.isShortTerm ? rateGroups.short : rateGroups.long}
                    </td>
                  )}
                </tr>
              ))}
              {/* 합계 행 */}
              <tr className="bg-violet-200 font-bold dark:bg-violet-800/50">
                <td colSpan={3} className="border border-violet-400 p-1.5 text-right">
                  합계
                </td>
                <td className="border border-violet-400 p-1.5 text-right">
                  {detail.matched.reduce((s, m) => s + m.buyShares, 0).toLocaleString("ko-KR")}
                </td>
                <td colSpan={2 + (showCostColumn ? 1 : 0) + (showSaleColumn ? 1 : 0)} className="border border-violet-400 p-1.5 text-right">
                  {detail.totalTransferPrice.toLocaleString("ko-KR")} − {detail.totalAcquisitionPrice.toLocaleString("ko-KR")}
                </td>
                <td colSpan={2} className="border border-violet-400 p-1.5 text-center">단기 {detail.shortTermGain.toLocaleString("ko-KR")} · 장기 {detail.longTermGain.toLocaleString("ko-KR")}</td>
                <td className={`border border-violet-400 p-1.5 text-right ${detail.totalGain < 0 ? "text-red-700 dark:text-red-300" : ""}`}>
                  {detail.totalGain < 0
                    ? `(${Math.abs(detail.totalGain).toLocaleString("ko-KR")})`
                    : detail.totalGain.toLocaleString("ko-KR")}
                </td>
                {rateGroups && <td className="border border-violet-400 p-1.5 text-center">—</td>}
              </tr>
            </tbody>
          </table>
      </div>

      {inexactSalePrice && (
        <p className="mt-2 text-xs text-violet-700 dark:text-violet-300" data-testid="lot-detail-sale-price-note">
          ※ 매도단가는 양도가액 합계를 주식수로 나눈 참고값입니다(원 미만 버림). 계산에는 합계를 썼습니다.
        </p>
      )}

      {capitalAdjusted && (
        <p className="mt-2 text-xs text-violet-700 dark:text-violet-300">
          ※ 발생일 뒤 매도분의 매수단가는 자본조정을 반영한 환산 단가입니다.
        </p>
      )}

      {swapRemovedAcquisition !== undefined && swapRemovedAcquisition > 0 && (
        <p className="mt-3 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2 text-xs text-amber-900 dark:text-amber-200" data-testid="lot-swap-removed-note">
          §97②2호 단서 적용 — 위 표의 매수단가·취득가액 합계는 ① 환산 채택분 {swapRemovedAcquisition.toLocaleString("ko-KR")}을 포함한 총액입니다.
          결과의 취득가액은 이 금액을 차감하지 않은 값이며, 실제 필요경비가 대신 반영됩니다.
        </p>
      )}

      {detail.warnings.length > 0 && (
        <div className="mt-3 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2 text-xs text-amber-900 dark:text-amber-200">
          {detail.warnings.map((w, i) => (
            <div key={i}>⚠️ {w}</div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
        ※ 결과 화면의 보유기간·산출세액 합계는 위 매수분(로트) 기준으로 산정됨.
        세율은 매수분마다가 아니라 세율 구분별 과세표준 합계에 한 번 적용합니다.
      </p>
      {mixedRateDetail && (
        <div className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-400" data-testid="lot-detail-mixed-rate">
          <p>
            <FormulaText value={rateFormula("단기분", mixedRateDetail.short)} />
          </p>
          <p>
            <FormulaText value={rateFormula("장기분", mixedRateDetail.long)} />
          </p>
        </div>
      )}
    </div>
  );
}
