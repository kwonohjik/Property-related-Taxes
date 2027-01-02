"use client";

/**
 * ForeignStockResultCard — 해외주식 양도소득세 결과 카드 (PR-4A, ⑦ 동기화 지점)
 *
 * 결과 산식 한국어 풀어쓰기 (feedback_result_view_korean_formula):
 *   - 변수 약어·floor() 금지
 *   - 법정 용어 우선 (산출세액·과세표준·양도소득금액)
 *   - 숫자 끝 "원" 단위 표기 금지 (feedback_no_won_suffix)
 *
 * 법조문 참조: §94①3호다목 · §118②(준용 다리) · §103①2호(기본공제) · §104①12호나목(세율)
 *   + 준용 §118의2(5년 요건)·§118의3(양도가액)·§118의4(필요경비)·§118의6(외국납부세액) · 영 §178의5(환산)
 *
 * ⚠️ §118의5(§55① 누진)·§118의7(별도 기본공제)·§118의8은 §118②의 준용 목록에 **없다** —
 *    화면 인용에서 되살리지 말 것. 계획서 foreign-stock-94-1-3-da-statute-track.plan.md
 */

import type { ReactNode } from "react";
import type { ForeignStockResult } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { fmtRate, fxFormula } from "@/components/calc/foreign/fx-formula";
import { STOCK_FOREIGN } from "@/lib/tax-engine/legal-codes/stock";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";
import { StockCarryoverComparisonCard } from "@/components/calc/results/StockCarryoverComparisonCard";
import { StockLateFilingLines } from "@/components/calc/results/StockLateFilingLines";
import { StockManualPenaltyBadge } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualFilingAutoLines } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualLateAutoLines } from "@/components/calc/results/StockManualPenaltyLines";
import { STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE } from "@/lib/tax-engine/stock-transfer/stock-filing-unit";
import { CalculationWarningsCard } from "@/components/calc/results/shared/CalculationWarningsCard";

interface ForeignStockResultCardProps {
  result: ForeignStockResult;
  /** 종목명 (표시용) */
  stockName?: string;
}

function fmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

function pct(r: number): string {
  return (r * 100).toFixed(1) + "%";
}

// ── 항목 행 ──
function Row({
  label,
  value,
  sub,
  highlight,
  indent,
  testId,
}: {
  label: ReactNode;
  value: string | number;
  sub?: ReactNode;
  highlight?: boolean;
  indent?: boolean;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={`flex items-start justify-between py-1.5 ${
        indent ? "pl-4" : ""
      } ${highlight ? "font-semibold text-sky-800 dark:text-sky-200" : "text-slate-700 dark:text-slate-300"}`}
    >
      <span className="text-sm leading-relaxed">{label}</span>
      <div className="text-right ml-4 min-w-0">
        <span className="text-sm tabular-nums">{typeof value === "number" ? fmt(value) : value}</span>
        {sub && <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="border-t border-slate-200 my-1" />;
}

/** 결과가 API JSON·이력 경유면 Date가 ISO 문자열로 온다 — 달력일만 보인다 */
function dayText(v: Date | string | undefined): string {
  if (v === undefined) return "—";
  return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
}

/**
 * 분할 수령 환산 표 — 장기할부조건 판정(소칙 §78③) echo에 따라 영 §178의5②(합계 × 양도일 환율 1회) / ①(수령일별).
 * 판정 echo가 없는 결과는 그 필드 전(2026-11-29) 이력이다 — 그때는 항상 수령일별로 계산했다.
 */
function InstallmentReceiptRows({ detail }: { detail: NonNullable<ForeignStockResult["transferReceiptDetail"]> }) {
  const lt = detail.longTermInstallment;
  const RE = TRANSFER_FOREIGN_RE;
  const heading =
    lt === undefined
      ? "분할 수령 — 수령일별 기준환율 적용 (장기할부 판정 전 저장된 계산)"
      : lt.isLongTerm
        ? `장기할부조건 해당 (${STOCK_FOREIGN.RULE_78_3_LONG_TERM_INSTALLMENT}) — 수령액 합계 × 양도일 기준환율 1회 (${RE.DECREE_178_5_2_INSTALLMENT})`
        : `장기할부조건 아님 (${STOCK_FOREIGN.RULE_78_3_LONG_TERM_INSTALLMENT}) — 수령일별 기준환율 (${RE.DECREE_178_5_FX_BASE_RATE})`;
  return (
    <div className="space-y-1">
      <p className="text-xs text-fuchsia-700 font-medium mb-1 dark:text-fuchsia-300">{heading}</p>
      {lt && (
        <Row
          label="장기할부 판정 근거"
          value={`계약금 제외 ${lt.installmentCount}회 · 최종 지급기일 ${dayText(lt.finalDueDate)}`}
          sub={`양도일 다음날부터 1년이 되는 날 ${dayText(lt.oneYearPeriodEnd)} — ${lt.countMet ? "2회 이상" : "2회 미만"} · ${
            lt.periodMet ? "1년 이상" : "1년 미만"
          }`}
        />
      )}
      {detail.receipts.map((r, i) => {
        const label = `${i + 1}차 수령 (${dayText(r.receiptDate)})${r.isDownPayment ? " · 계약금" : ""}`;
        return r.amountKrw === undefined ? (
          <Row key={i} label={label} value={fmt(r.amountForeign)} sub="수령액(외화)" indent={i > 0} />
        ) : (
          <Row
            key={i}
            label={label}
            value={`${fmt(r.amountForeign)} × ${fmtRate(r.exchangeRate)} = ${fmt(r.amountKrw)}`}
            sub="수령액(외화) × 수령일 기준환율"
            indent={i > 0}
          />
        );
      })}
      {lt?.isLongTerm && detail.totalForeign !== undefined && (
        <Row
          label="수령액 합계 × 양도일 기준환율"
          value={`${fmt(detail.totalForeign)} × ${fmtRate(detail.appliedExchangeRate)} = ${fmt(detail.totalKrw)}`}
          sub={`양도일을 수령한 날로 본다 (${RE.DECREE_178_5_2_INSTALLMENT})`}
        />
      )}
      <Divider />
      <Row
        label="양도가액 합계 (원화)"
        value={detail.totalKrw}
        sub={`${detail.receipts.length}회 분할 수령 합산`}
        highlight
      />
    </div>
  );
}

/**
 * 필요경비 적용 환율 문구 — 환산한 항목(금액 > 0)의 환율만 있다(엔진 echo). 둘 다 없으면 문구도 없다.
 * 두 항목 환율이 같으면 한 줄, 다르면 병기. 종전(Q-2 전) 이력은 금액 0이어도 양도일 환율이 실려 있을 수 있다 — 그대로 보인다.
 */
function expenseRateText(capex: number | undefined, cost: number | undefined): string | null {
  if (capex === undefined && cost === undefined) return null;
  if (capex === cost) return `지출일 기준환율 ${fmtRate(capex)} (영 §178의5①)`;
  const parts = [
    capex !== undefined ? `자본적지출 ${fmtRate(capex)}` : null,
    cost !== undefined ? `양도비 ${fmtRate(cost)}` : null,
  ].filter(Boolean);
  return `${parts.join(" · ")} (지출일 기준환율, 영 §178의5①)`;
}

export function ForeignStockResultCard({ result, stockName }: ForeignStockResultCardProps) {
  // 납세의무 없음 (§118의2 5년 미만)
  if (!result.isLiable) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 dark:bg-amber-950/40">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-sm font-semibold text-amber-800 dark:text-amber-200">납세의무 없음 (§118의2)</span>
        </div>
        <p className="text-sm text-amber-700 leading-relaxed dark:text-amber-300">
          {result.ineligibleReason ?? "국내 거주 기간이 5년 미만이어서 §118의2에 따라 납세의무가 없습니다."}
        </p>
        <p className="text-xs text-amber-700 mt-2 dark:text-amber-400">세액: 0</p>
        {result.warnings?.includes(STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE) && (
          <p className="text-xs text-amber-700 mt-1 leading-relaxed dark:text-amber-300">
            {STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE}
          </p>
        )}
      </div>
    );
  }

  const hasForeignTaxCredit =
    result.foreignTaxCreditApplied !== undefined && result.foreignTaxCreditApplied > 0;
  const hasForeignTaxExpense =
    result.foreignTaxExpenseApplied !== undefined && result.foreignTaxExpenseApplied > 0;

  // §97의2① 이월과세 — 선언한 종목만 `carryoverOutcome`이 실린다. 적용(A)이면 echo된 취득 슬롯은 증여자 값이다.
  const carryoverApplied = result.carryoverOutcome === "applied";
  const carryoverDonorCapex = result.carryoverDonorCapexKrw ?? 0;
  const carryoverGiftTax = result.carryoverGiftTaxIncluded ?? 0;

  return (
    <div className="space-y-4">
      {/* 헤더 */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:bg-sky-950/40">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-semibold text-sky-800 dark:text-sky-200">
            해외주식 양도소득세 결과 (§94①3 다목)
          </span>
          {stockName && (
            <span className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded font-medium">
              {stockName}
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-sky-700 dark:text-sky-300">{fmt(result.totalTax)}</span>
          <span className="text-sm text-sky-700 dark:text-sky-400">총 납부세액 (소득세 + 지방소득세)</span>
        </div>
      </div>

      {/* 환율 환산 표 (§178의5) */}
      <div className="rounded-xl border border-slate-200 bg-white dark:bg-gray-900 p-4 space-y-1">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">환율 환산 (§178의5)</p>

        {result.transferReceiptDetail ? (
          <InstallmentReceiptRows detail={result.transferReceiptDetail} />
        ) : (
          /* single 모드 — 기존 단일 환율 표시 */
          <Row
            label="양도가액 (외화)"
            value={fxFormula(
              result.transferPriceForeign,
              result.transferCurrencyCode,
              result.transferExchangeRate,
              result.transferPriceKrw,
            )}
            sub="양도가액(외화) × 양도일 기준환율"
          />
        )}

        <Row
          label={carryoverApplied ? "취득가액 (외화) — 증여자 취득 당시 승계 (이월과세)" : `취득가액 (외화)`}
          value={fxFormula(
            result.acquisitionPriceForeign,
            // 이월과세 적용(A)이면 외화 금액은 증여자 취득단가라 통화도 증여자 취득 통화다.
            carryoverApplied
              ? (result.carryoverDonorAcquisitionCurrencyCode ?? result.acquisitionCurrencyCode)
              : result.acquisitionCurrencyCode,
            result.acquisitionExchangeRate,
            result.acquisitionPriceKrw,
          )}
          sub={
            carryoverApplied
              ? "증여자 취득가액(외화) × 증여자 취득일 기준환율 (§97의2①1호 · 영 §178의5①)"
              : "취득가액(외화) × 취득일 기준환율"
          }
          indent
        />
        {result.foreignTaxPaidKrw !== undefined && result.foreignTaxPaidKrw > 0 && (
          <Row
            label="외국납부세액 (원화)"
            value={fmt(result.foreignTaxPaidKrw)}
            sub={`외국납부세액(외화) × 납세일 기준환율 ${result.foreignTaxExchangeRate !== undefined ? fmtRate(result.foreignTaxExchangeRate) : ""} (외국세액을 납부한 때 — ${TRANSFER_FOREIGN_RE.RULE_60_2_FTC_FX_RATE})`}
            indent
          />
        )}
      </div>

      {/* 양도차익 계산 */}
      <div className="rounded-xl border border-slate-200 bg-white dark:bg-gray-900 p-4 space-y-1">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">양도차익 계산 (§118② → §118의3·§118의4 준용)</p>

        <Row label="양도가액 (원화 환산)" value={result.transferPriceKrw} />
        <Row label="취득가액 (원화 환산)" value={result.acquisitionPriceKrw} indent />
        <Row
          label={
            carryoverDonorCapex > 0 || carryoverGiftTax > 0
              ? "필요경비 (자본적지출 + 양도비 + 증여자 자본적지출 + 증여세 상당액)"
              : "필요경비 (자본적지출 + 양도비)"
          }
          value={result.necessaryExpensesKrw}
          /**
           * 🔑 **어떤 환율로 환산됐는지 밝힌다.** 양도가액·취득가액·외국납부세액은 이미
           *   환율을 보여주는데 필요경비만 빠져 있어, 사용자가 외화로 넣은 금액이 어떻게
           *   원화가 됐는지 알 수 없었다(제보).
           *
           * 두 항목의 지출일이 다르면 환율도 다르다 — 그때만 나눠 적는다.
           */
          sub={[
            expenseRateText(result.capitalExpenditureExchangeRateApplied, result.transferCostExchangeRateApplied),
            hasForeignTaxExpense ? "외국납부세액 필요경비 산입 포함" : null,
            carryoverDonorCapex > 0
              ? `증여자 자본적지출 ${fmt(carryoverDonorCapex)} (증여자 지출일 기준환율, §97의2①2호)`
              : null,
            carryoverGiftTax > 0 ? `증여세 상당액 ${fmt(carryoverGiftTax)} (§97의2①3호 · 영 §163의2②)` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          indent
        />
        <Divider />
        <Row
          label="양도차익"
          value={result.transferGain}
          sub="양도가액 − 취득가액 − 필요경비"
          highlight
        />
        <Row
          label="기본공제 (§103①2호)"
          value={result.basicDeduction}
          sub="연 250만원 — 국내 상장·비상장 주식(§94①3호 가·나목)과 같은 그룹"
          indent
        />
        <Divider />
        <Row
          label="과세표준"
          value={result.taxBase}
          sub="양도차익 − 기본공제 (장기보유특별공제 미적용 — §95②는 토지·건물 전용)"
          highlight
        />
      </div>

      {/* 세율 적용 (§104①12호나목) */}
      <div className="rounded-xl border border-slate-200 bg-white dark:bg-gray-900 p-4 space-y-1">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">세율 적용 (§104①12호나목)</p>

        <Row
          label={`적용 세율: ${pct(result.appliedRate)}`}
          value="단일세율"
          sub="§94①3호다목 자산 — 보유기간에 따른 구분 없음"
        />
        <Row
          label="산출세액"
          value={result.incomeTax}
          sub={`과세표준 ${fmt(result.taxBase)} × ${pct(result.appliedRate)}`}
          highlight
        />

        {/* 외국납부세액공제 (credit 선택 시) */}
        {hasForeignTaxCredit && (
          <>
            <Divider />
            <Row
              label="외국납부세액공제 (§118의6)"
              value={result.foreignTaxCreditApplied!}
              sub={`공제한도 ${fmt(result.foreignTaxCreditLimit ?? 0)} (단일 자산 — 산출세액 전액)`}
              indent
            />
            <Row
              label="외국납부세액 원화 환산"
              value={result.foreignTaxPaidKrw ?? 0}
              sub={`외국납부세액(외화) × 납세일 기준환율 (${TRANSFER_FOREIGN_RE.RULE_60_2_FTC_FX_RATE})`}
              indent
            />
          </>
        )}

        {/*
          가산세 — 국외주식 양도도 **같은 양도소득세 신고**다. 근거는 §118의8이 아니라
          **§110①(확정신고) 직접 적용**이다 — §118의2의 「국외자산」에서 3호·4호가 삭제돼
          국외주식은 §118의8의 적용대상이 아니다.
          종전에는 국외 경로에 신고축이 아예 없어 가산세가 통째로 빠졌다.
        */}
        {result.manualPenalty?.filing && (
          <>
            <Divider />
            <Row
              testId="stock-penalty-manual-filing"
              label={
                <>
                  신고불성실 가산세
                  <StockManualPenaltyBadge />
                </>
              }
              value={result.underReportPenalty ?? 0}
              sub={<StockManualFilingAutoLines filing={result.manualPenalty.filing} />}
              indent
            />
          </>
        )}
        {!result.manualPenalty?.filing && (result.underReportPenalty ?? 0) > 0 && (
          <>
            <Divider />
            <Row
              label="신고불성실 가산세 (국세기본법 §47조의2·§47조의3)"
              value={result.underReportPenalty!}
              sub={
                <>
                  {result.penaltyBase !== undefined &&
                    ((result.lateFilingReductionRate ?? 0) > 0
                      ? `기준금액 ${fmt(result.penaltyBase)} (무신고납부세액) × 가산세율 = ${fmt(result.grossFilingPenalty ?? 0)}`
                      : `기준금액 ${fmt(result.penaltyBase)} (과소신고납부세액등) × 가산세율`)}
                  <StockLateFilingLines echo={result} />
                </>
              }
              indent
            />
          </>
        )}
        {result.manualPenalty?.late && (
          <Row
            testId="stock-penalty-manual-late"
            label={
              <>
                납부지연 가산세
                <StockManualPenaltyBadge />
              </>
            }
            value={result.latePaymentPenalty ?? 0}
            sub={<StockManualLateAutoLines late={result.manualPenalty.late} />}
            indent
          />
        )}
        {!result.manualPenalty?.late && (result.latePaymentPenalty ?? 0) > 0 && (
          <Row
            label="납부지연 가산세 (국세기본법 §47조의4)"
            value={result.latePaymentPenalty!}
            sub="미납세액 × 산정일수(법정납부기한 다음 날 ~ 납부일. 2026.7.1. 이후 납부했고 기한이 2026년까지면 그 전날) × 1일 이자율 (현행 1일 10만분의 22 · 이자율 개정 전 기간은 당시 이자율로 나눠 계산 — 국기령 §27조의4①)"
            indent
          />
        )}

        <Divider />
        <Row
          label="최종 소득세"
          value={result.finalTax}
          sub={
            (result.underReportPenalty ?? 0) + (result.latePaymentPenalty ?? 0) > 0
              ? `${hasForeignTaxCredit ? "산출세액 − 외국납부세액공제" : "산출세액"} + 가산세`
              : hasForeignTaxCredit
                ? "산출세액 − 외국납부세액공제"
                : "산출세액"
          }
          highlight
        />
        <Row
          label="지방소득세"
          value={result.localIncomeTax}
          sub={`${hasForeignTaxCredit ? "산출세액 × 10% − 외국납부세액공제 × 10%" : "산출세액 × 10%"} (가산세 제외, 10원 미만 절사, §103의3)`}
          indent
        />
        <Divider />
        <Row
          label="총 납부세액"
          value={result.totalTax}
          sub="소득세 + 지방소득세"
          highlight
        />
      </div>

      {/*
        §97의2① 이월과세 적용/미적용 비교 — 선언한 종목만.
        엔진은 게이트에서 탈락한 선언 종목도 `outcome:"excluded"` + 두 세액 0으로 보낸다 —
        비교 수행 여부는 `carryoverComparison` 유무로 가른다(0원 비교표 금지).
      */}
      {result.carryoverOutcome && (
        <StockCarryoverComparisonCard
          variant="foreign"
          comparisonPerformed={result.carryoverComparison !== undefined}
          detail={{
            outcome: result.carryoverOutcome,
            appliedTotalTax: result.carryoverComparison?.appliedTotalTax ?? 0,
            excludedTotalTax: result.carryoverComparison?.excludedTotalTax ?? 0,
            donorCapexIncluded: carryoverDonorCapex,
            giftTaxIncluded: carryoverGiftTax,
            figures: result.carryoverComparisonFigures,
            filingUnitCount: result.carryoverFilingUnitCount,
          }}
          foreignCarryover={{
            donorAcquisitionPriceKrw: result.carryoverDonorAcquisitionPriceKrw,
            giftDateAcquisitionPriceKrw: result.carryoverGiftDateAcquisitionPriceKrw,
            donorExchangeRate: result.carryoverDonorExchangeRate,
            donorAcquisitionCurrencyCode: result.carryoverDonorAcquisitionCurrencyCode,
            donorAcquisitionDate: result.carryoverDonorAcquisitionDate,
          }}
        />
      )}

      {/* 경고 메시지 */}
      {result.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1 dark:bg-amber-950/40">
          <p className="text-xs font-semibold text-amber-700 mb-2 dark:text-amber-300">참고 사항</p>
          {result.warnings.map((w, i) => (
            <p key={i} className="text-xs text-amber-700 leading-relaxed dark:text-amber-300">{w}</p>
          ))}
        </div>
      )}

      <CalculationWarningsCard lawChangeNotices={result.lawChangeNotices} />

      {/* 적용 법령 배지 */}
      {result.appliedRules.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {result.appliedRules.map((rule, i) => (
            <span
              key={i}
              className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full font-medium"
            >
              {rule}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
