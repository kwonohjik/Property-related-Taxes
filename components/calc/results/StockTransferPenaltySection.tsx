"use client";

/**
 * StockTransferPenaltySection — 가산세·공제 상세 카드 (분리 파일)
 *
 * StockTransferTaxResultView 800줄 정책 준수를 위해 분리 (2026-05-18).
 * 가산세 분기 매트릭스 + 신고기한 안내 + 비발동 조건.
 *
 * v3 정정 (PR-3-c, 2026-05-19) — KoreanLaw MCP 검증:
 *   - 무신고  = 국세기본법 §47조의2 (이전에는 소득세법 조문으로 오인용했다)
 *   - 과소신고 = 국세기본법 §47조의3 (이전에는 소득세법 조문으로 오인용했다)
 *   - "국제거래" → "역외거래" (법령 본문 표기)
 *   - 부정행위 분기: under_report → §47조의3 ①1호 가목 / non_report → §47조의2 ①1호
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { isOtherAssetStock } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { StockLateFilingLines } from "@/components/calc/results/StockLateFilingLines";
import { StockManualPenaltyBadge } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualFilingAutoLines } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualLateAutoLines } from "@/components/calc/results/StockManualPenaltyLines";

function fmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

interface PenaltyDetailCardProps {
  result: StockTransferResult;
  filingViolation?: "none" | "under_report" | "non_report";
  isFraudulent?: boolean;
  isInternationalTransaction?: boolean;
}

export function StockTransferPenaltySection({
  result,
  filingViolation,
  isFraudulent,
  isInternationalTransaction,
}: PenaltyDetailCardProps) {
  // 직접 입력(Q-12)은 0을 적용해도 표시가 남아야 한다
  const manualFiling = result.manualPenalty?.filing;
  const manualLate = result.manualPenalty?.late;
  if (
    result.underReportPenalty <= 0 &&
    result.latePaymentPenalty <= 0 &&
    result.electronicFilingCredit <= 0 &&
    !result.manualPenalty
  ) {
    return null;
  }

  const otherAsset = isOtherAssetStock(result);
  const violation = filingViolation || "none";
  const isNonReport = violation === "non_report";
  const isUnderReport = violation === "under_report";
  const isIntl = Boolean(isInternationalTransaction);
  const isFraud = Boolean(isFraudulent);

  const underRate = isFraud && isIntl ? 60 : isFraud ? 40 : isNonReport ? 20 : 10;
  /** 🔴 G-12: §47조의3①1호 가목·나목 분해 — 있으면 세율 파생보다 **우선**한다. */
  const split = result.fraudSplit;
  /** 기한 후 신고 감면이 있으면 기준금액 산식의 결과는 «감면 전» 금액이다 */
  const grossText =
    (result.lateFilingReductionRate ?? 0) > 0 ? ` = ${fmt(result.grossFilingPenalty ?? 0)}` : "";
  // v3: 무신고/과소 별 분기 + 역외 괄호 분리
  //
  // ⚠️ `violation === "none"`을 **먼저** 가른다. 이 카드는 신고불성실가산세 행과 달리
  //    무조건 렌더되므로, 삼항 사슬이 none 을 「일반 과소신고 10%」로 떨어뜨리면
  //    「정상 신고 + 납부지연만」인 결과에 **없는 위반이 인쇄된다**(§47조의4 사안이 흔하다).
  const underBasis = !isNonReport && !isUnderReport
    ? "정상 신고 — 신고불성실가산세 해당 없음 (납부지연은 국세기본법 §47조의4)"
    : split
      // 🔴 G-12: 혼합이면 가목만 적으면 나목 적용 사실이 사라진다.
      ? "국세기본법 §47조의3 ①1호 가목 + 나목 — 부정행위분과 그 밖의 과소신고분을 나눠 적용"
    : isFraud && isIntl
      ? isNonReport
        ? "국세기본법 §47조의2 ①1호 (괄호) — 무신고 + 역외거래 부정 60%"
        : "국세기본법 §47조의3 ①1호 가목 (괄호) — 과소신고 + 역외거래 부정 60%"
      : isFraud
        ? isNonReport
          ? "국세기본법 §47조의2 ①1호 — 무신고 부정 40%"
          : "국세기본법 §47조의3 ①1호 가목 — 과소신고 부정 40%"
        : isNonReport
          ? "국세기본법 §47조의2 ①2호 — 일반 무신고 20%"
          : "국세기본법 §47조의3 ①2호 — 일반 과소신고 10%";
  /** 매트릭스의 「적용한 분기」 강조 — 직접 입력이면 적용한 금액이 어느 분기의 것도 아니다 */
  const applied = (on: boolean) =>
    on && !manualFiling ? "bg-rose-100/40 font-semibold dark:bg-rose-900/40" : "";

  return (
    <div className="space-y-3">
      {/* 가산세·공제 상세 표 */}
      <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-5 py-4 space-y-2 dark:bg-rose-950/40">
        <p className="font-semibold text-rose-800 text-sm dark:text-rose-200">가산세·공제 상세</p>
        <div className="divide-y divide-rose-100 text-sm">
          {manualFiling && (
            <div data-testid="stock-penalty-manual-filing" className="flex justify-between py-2">
              <span className="text-rose-700 dark:text-rose-400">
                신고불성실 가산세
                <StockManualPenaltyBadge />
                <StockManualFilingAutoLines
                  filing={manualFiling}
                  ratePercent={underRate}
                  className="mt-0.5 text-xs text-rose-700 dark:text-rose-400"
                />
              </span>
              <span className="font-medium text-rose-900 dark:text-rose-200">{fmt(result.underReportPenalty)}</span>
            </div>
          )}
          {!manualFiling && result.underReportPenalty > 0 && (
            <div className="flex justify-between py-2">
              <span className="text-rose-700 dark:text-rose-400">
                {isNonReport ? "무신고" : "과소신고"} 가산세{split ? " (가목·나목 혼합)" : ` (${underRate}%)`}
                {/*
                  base 를 함께 보인다 — 「산출세액 × 세율」로 오해하지 않도록.
                  국세기본법 §47조의3① 의 base 는 「과소신고납부세액등」이라 당초 신고세액·
                  기납부세액·이자상당가산액을 뺀 금액이다.

                  🔴 G-12: 「부정행위로 인한 과소신고분」을 입력하면 §47조의3①1호는 가목(부정분
                  × 40%·역외 60%)과 나목(나머지 × 10%)으로 **나뉜다**. 종전에는 토글에서만
                  세율을 파생해 「기준금액 100,000,000 × 40%」(= 40,000,000)를 적고 그 옆에
                  17,500,000을 찍었다 — 인쇄된 산식이 인쇄된 금액을 재현하지 못했다.
                  분해값(`fraudSplit`)이 있으면 그것을 단일 소스로 삼는다.
                */}
                {split ? (
                  <span className="block text-xs text-rose-700 mt-0.5 dark:text-rose-400">
                    가목 {fmt(split.fraudBase)} × {Math.round(split.fraudRate * 100)}% + 나목{" "}
                    {fmt(split.normalBase)} × {Math.round(split.normalRate * 100)}%{grossText}
                  </span>
                ) : (
                  result.penaltyBase !== undefined && (
                    <span className="block text-xs text-rose-700 mt-0.5 dark:text-rose-400">
                      기준금액 {fmt(result.penaltyBase)} × {underRate}%{grossText}
                    </span>
                  )
                )}
                <StockLateFilingLines echo={result} className="text-xs text-rose-700 dark:text-rose-400" />
              </span>
              <span className="font-medium text-rose-900 dark:text-rose-200">{fmt(result.underReportPenalty)}</span>
            </div>
          )}
          {manualLate && (
            <div data-testid="stock-penalty-manual-late" className="flex justify-between py-2">
              <span className="text-rose-700 dark:text-rose-400">
                납부지연 가산세
                <StockManualPenaltyBadge />
                <StockManualLateAutoLines
                  late={manualLate}
                  className="mt-0.5 text-xs text-rose-700 dark:text-rose-400"
                />
              </span>
              <span className="font-medium text-rose-900 dark:text-rose-200">{fmt(result.latePaymentPenalty)}</span>
            </div>
          )}
          {!manualLate && result.latePaymentPenalty > 0 && (
            <div className="flex justify-between py-2">
              <span className="text-rose-700 dark:text-rose-400">납부지연 가산세 (국세기본법 §47조의4)</span>
              <span className="font-medium text-rose-900 dark:text-rose-200">{fmt(result.latePaymentPenalty)}</span>
            </div>
          )}
          {result.electronicFilingCredit > 0 && (
            <div className="flex justify-between py-2">
              {/* 🔴 G-26: 전자신고 세액공제는 조특법 §104의8①이다. 「§52의2」는 이 저장소 안에서
                  상증법 §52의2(장애인신탁 불산입)·상증령 §52의2(증자·합병 기간조정)로 이미
                  쓰이고 있어 법령명 없이는 판별이 불가능하다. 상수를 단일 소스로 참조한다. */}
              <span className="text-emerald-700 dark:text-emerald-400">
                전자신고 세액공제 ({STOCK.ELECTRONIC_FILING_CREDIT})
              </span>
              <span className="font-medium text-emerald-700 dark:text-emerald-300">−{fmt(result.electronicFilingCredit)}</span>
            </div>
          )}
        </div>
      </div>

      {/* 가산세 분기 안내 카드 */}
      <div className="rounded-xl border border-rose-200 bg-rose-50/40 px-5 py-4 space-y-3 dark:bg-rose-950/40">
        <div className="flex items-start gap-2">
          <span className="text-rose-700 text-base dark:text-rose-300">ⓘ</span>
          <div className="flex-1">
            <p className="font-semibold text-rose-800 text-sm dark:text-rose-200">가산세 분기 안내</p>
            <p className="text-xs text-rose-700 mt-1 dark:text-rose-300">
              {manualFiling
                ? "신고불성실가산세는 직접 입력한 금액을 적용했습니다. 자동 계산의 분기: "
                : "현재 적용된 분기: "}
              <strong className="text-rose-900 dark:text-rose-200">{underBasis}</strong>
            </p>
          </div>
        </div>

        {/* 가산세 분기 매트릭스 표 */}
        <div className="rounded-lg border border-rose-100 bg-white dark:bg-gray-900 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-rose-50 text-rose-700">
              <tr>
                <th className="text-left px-3 py-2 font-semibold border-b border-rose-100">구분</th>
                <th className="text-center px-3 py-2 font-semibold border-b border-rose-100 w-20">세율</th>
                <th className="text-left px-3 py-2 font-semibold border-b border-rose-100">법령</th>
                <th className="text-left px-3 py-2 font-semibold border-b border-rose-100">적용 요건</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-50">
              <tr className={applied(isUnderReport && !isFraud)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">일반 과소신고</td>
                <td className="px-3 py-2 text-center font-mono">10%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의3 ①2호</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">신고한 세액이 신고하여야 할 세액보다 적은 경우</td>
              </tr>
              <tr className={applied(isNonReport && !isFraud)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">일반 무신고</td>
                <td className="px-3 py-2 text-center font-mono">20%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의2 ①2호</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">법정 신고기한까지 신고서 미제출</td>
              </tr>
              <tr className={applied(isFraud && !isIntl && isUnderReport)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">부정행위 과소</td>
                <td className="px-3 py-2 text-center font-mono">40%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의3 ①1호 가목</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">부정행위(허위 증빙 등) 동반 과소신고</td>
              </tr>
              <tr className={applied(isFraud && !isIntl && isNonReport)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">부정행위 무신고</td>
                <td className="px-3 py-2 text-center font-mono">40%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의2 ①1호</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">부정행위 동반 무신고</td>
              </tr>
              <tr className={applied(isFraud && isIntl && isUnderReport)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">역외 + 부정 과소</td>
                <td className="px-3 py-2 text-center font-mono">60%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의3 ①1호 가목 (괄호)</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">역외거래에서 발생한 부정행위로 인한 과소신고</td>
              </tr>
              <tr className={applied(isFraud && isIntl && isNonReport)}>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">역외 + 부정 무신고</td>
                <td className="px-3 py-2 text-center font-mono">60%</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의2 ①1호 (괄호)</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">역외거래에서 발생한 부정행위로 인한 무신고</td>
              </tr>
              <tr>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">납부지연</td>
                <td className="px-3 py-2 text-center font-mono">기간별 1일 이자율</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">국세기본법 §47조의4</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">납부기한 다음날부터 — 현행 1일 10만분의 22, 이자율 개정 전 기간은 당시 이자율로 나눠 계산 (국기령 §27조의4)</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 신고기한 안내 */}
        <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 px-3 py-2.5 text-xs text-sky-800 dark:text-sky-200 space-y-1">
          {/* 기타자산 주식(§94①4호)은 §105①1호 — 반기가 아니라 양도일이 속하는 달의 말일 + 2개월 */}
          <p className="font-semibold">주식 양도세 신고기한 ({otherAsset ? "§105①1호" : "§105①2호"})</p>
          <p className="text-sky-700 leading-relaxed dark:text-sky-300">
            {otherAsset ? (
              <>예정신고: <strong>양도일이 속하는 달의 말일 + 2개월</strong> (기타자산 주식 — 소득세법 §94①4호)</>
            ) : result.preliminaryBasis === "quarter" ? (
              <>예정신고: <strong>양도일이 속하는 분기 말일 + 2개월</strong> (2017.12.31. 이전 양도)</>
            ) : (
              <>예정신고: <strong>양도일이 속한 반기 말일 + 2개월</strong> (상반기 양도→8.31 / 하반기 양도→다음해 2월 말)</>
            )}
            <br />
            확정신고: <strong>양도일 다음해 5.1 ~ 5.31</strong> (§110)
            <br />
            법정기한 도과 시 무신고(국세기본법 §47조의2 ①2호 20%) 또는 과소신고(국세기본법 §47조의3 ①2호 10%) 자동 발동
          </p>
        </div>

        {/* 비발동 조건 안내 — 중립 표현 (memory feedback_tax_calculation_principle 준수) */}
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          <p>
            <strong>가산세 비발동 조건</strong>: 법정 신고기한 내 신고서 제출 + 산출세액 정확 + 납부기한 내 완납.
            전자신고 시 {STOCK.ELECTRONIC_FILING_CREDIT}에 따라 △20,000원 세액공제.
          </p>
        </div>
      </div>
    </div>
  );
}
