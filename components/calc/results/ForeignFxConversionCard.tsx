/**
 * 국외주식 「환율 환산 (§178의5)」 카드 — 단건 결과(`ForeignStockResultCard`)와 다종목 결과(`StockTransferTaxResultView`)가 함께 쓴다.
 * 행 조각(`Row`·`Divider`·`fmt`)은 단건 카드의 나머지 섹션도 쓴다.
 */

import type { ReactNode } from "react";
import type { ForeignStockResult } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { fmtRate, fxFormula } from "@/components/calc/foreign/fx-formula";
import { STOCK_FOREIGN } from "@/lib/tax-engine/legal-codes/stock";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";

export function fmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

// ── 항목 행 ──
export function Row({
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

export function Divider() {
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

interface ForeignFxConversionCardProps
  extends Pick<
    ForeignStockResult,
    | "transferPriceForeign"
    | "transferCurrencyCode"
    | "transferExchangeRate"
    | "transferPriceKrw"
    | "transferReceiptDetail"
    | "acquisitionPriceForeign"
    | "acquisitionCurrencyCode"
    | "acquisitionExchangeRate"
    | "acquisitionPriceKrw"
  > {
  /** 이월과세 적용(A) — 취득 쪽 외화·환율이 증여자 값이다 */
  carryoverApplied: boolean;
  donorAcquisitionCurrencyCode?: string;
  /** 취득가액 아래에 덧붙일 행 */
  children?: ReactNode;
}

export function ForeignFxConversionCard(p: ForeignFxConversionCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white dark:bg-gray-900 p-4 space-y-1">
      <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">환율 환산 (§178의5)</p>

      {p.transferReceiptDetail ? (
        <InstallmentReceiptRows detail={p.transferReceiptDetail} />
      ) : (
        /* single 모드 — 기존 단일 환율 표시 */
        <Row
          label="양도가액 (외화)"
          value={fxFormula(p.transferPriceForeign, p.transferCurrencyCode, p.transferExchangeRate, p.transferPriceKrw)}
          sub="양도가액(외화) × 양도일 기준환율"
        />
      )}

      <Row
        label={p.carryoverApplied ? "취득가액 (외화) — 증여자 취득 당시 승계 (이월과세)" : "취득가액 (외화)"}
        value={fxFormula(
          p.acquisitionPriceForeign,
          // 이월과세 적용(A)이면 외화 금액은 증여자 취득단가라 통화도 증여자 취득 통화다.
          p.carryoverApplied ? (p.donorAcquisitionCurrencyCode ?? p.acquisitionCurrencyCode) : p.acquisitionCurrencyCode,
          p.acquisitionExchangeRate,
          p.acquisitionPriceKrw,
        )}
        sub={
          p.carryoverApplied
            ? "증여자 취득가액(외화) × 증여자 취득일 기준환율 (§97의2①1호 · 영 §178의5①)"
            : "취득가액(외화) × 취득일 기준환율"
        }
        indent
      />
      {p.children}
    </div>
  );
}
