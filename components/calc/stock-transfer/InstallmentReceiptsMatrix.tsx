"use client";

/**
 * InstallmentReceiptsMatrix — 국외주식 분할 수령 입력 (FS-09 · 사용자 결정 Q-3 2026-11-28)
 *
 * 법령(KoreanLaw MCP 2026-11-29 실독):
 *   영 §178의5② «제162조제1항제3호의 규정에 의한 장기할부조건의 경우에는 동호의 규정에 의한 양도일 및 취득일을
 *               양도가액 또는 취득가액을 수령하거나 지출한 날로 본다» — 장기할부조건이면 **양도일 환율 1회**.
 *   영 §178의5① — 그 밖의 분할 수령은 **수령한 날** 환율(수령일별).
 *   소칙 §78③ — 장기할부조건 = 1호 계약금 제외 2회 이상 분할 · 2호 양도일 다음날부터 최종 할부금 지급기일까지 1년 이상.
 *
 * 판정은 토글로 묻지 않는다(강행규정) — 행별 날짜·계약금 회차·양도일로 엔진 leaf가 판정하고(`foreignInstallmentJudgment`),
 * 이 화면은 그 판정을 보여 주고 필요한 환율 칸만 연다: 장기할부면 양도일 기준환율 1칸(행별 환율 열 숨김), 아니면 행별 환율.
 * ⑧(`validateStep2Foreign`)·⑫(Zod)가 **같은 판정 함수**로 같은 칸을 요구한다.
 *
 * 행 입력 본체는 국외자산 공용 leaf `ForeignDatedAmountRows`다(부동산 지출 행과 공유).
 * `isDownPayment`는 그 leaf가 모르는 필드라 행 객체에 **얹어서** 넘긴다 — leaf의 행 수정(`{...r, ...patch}`)·삭제(filter)가
 * 객체를 그대로 보존하므로 행을 지워도 다른 행의 계약금 표시가 밀리지 않는다(anchor로 고정).
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  ForeignDatedAmountRows,
  type ForeignDatedAmountRow,
} from "@/components/calc/foreign/ForeignDatedAmountRows";
import { krwOfExact } from "@/components/calc/foreign/krw-of";
import { fmtRate } from "@/components/calc/foreign/fx-formula";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { foreignInstallmentJudgment } from "@/lib/calc/foreign-stock-installment-facts";
import { sumForeignExactOrNull, toKrwOrNull } from "@/lib/tax-engine/fx-krw";
import { STOCK_FOREIGN } from "@/lib/tax-engine/legal-codes/stock";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";

export type InstallmentReceiptRow = {
  receiptDate: string;
  amountForeign: string;
  exchangeRate: string;
  isDownPayment: boolean;
};

interface InstallmentReceiptsMatrixProps {
  /** 수령 배열 */
  rows: InstallmentReceiptRow[];
  /** 통화코드 (표시용) */
  currencyCode: string;
  /** 1단계 양도일 — 장기할부 판정 2호의 기산 */
  transferDate: string;
  /** 양도일 기준환율 — 장기할부조건이면 이 칸 하나로 환산한다 */
  transferExchangeRate: string;
  /** 변경 콜백 — onChange로 직접 store 갱신 (useEffect 금지) */
  onChange: (rows: InstallmentReceiptRow[]) => void;
  onTransferExchangeRateChange: (v: string) => void;
}

/** 빈 행 팩토리 */
export function createEmptyInstallmentRow(): InstallmentReceiptRow {
  return { receiptDate: "", amountForeign: "", exchangeRate: "", isDownPayment: false };
}

const RE = TRANSFER_FOREIGN_RE;
const SF = STOCK_FOREIGN;

const LABELS = {
  intro: (
    <>
      대금을 나누어 받으면 <LawArticleModal legalBasis={SF.RULE_78_3_LONG_TERM_INSTALLMENT} label="장기할부조건" />(계약금 제외
      2회 이상 분할 · 양도일 다음날부터 최종 할부금 지급기일까지 1년 이상)인지에 따라 환율이 달라집니다 — 장기할부조건이면
      수령액 합계에 양도일 기준환율 1회(<LawArticleModal legalBasis={RE.DECREE_178_5_2_INSTALLMENT} label="영 §178의5②" />),
      아니면 각 수령일의 기준환율(<LawArticleModal legalBasis={RE.DECREE_178_5_FX_BASE_RATE} label="영 §178의5①" />)입니다.
      각 행의 날짜는 그 회차의 지급기일로 봅니다. 장기할부조건이면 1단계 양도일에 명의개서 접수일·인도일·사용수익일 중
      빠른 날(<LawArticleModal legalBasis={SF.DECREE_162_1_3_LONG_TERM_INSTALLMENT} label="영 §162①3호" />)을 넣으세요.
    </>
  ),
  dateHeader: "수령일 (지급기일)",
  amountHeader: "수령액",
  rowNoun: "수령",
  emptyText: "수령 내역을 추가하세요 (2건 이상 필수)",
  addText: "+ 수령 내역 추가",
  totalLabel: "수령일별 원화 환산 합계",
  singleRowNotice: "1건만 입력된 경우 단일 수령을 사용하세요. 분할 수령은 2건 이상이어야 합니다.",
};

type RowWithFlag = ForeignDatedAmountRow & { isDownPayment?: boolean };

const NO_DOWN_PAYMENT = "none";

const fmtDay = (d: Date | undefined) => (d ? d.toISOString().slice(0, 10) : "—");

export function InstallmentReceiptsMatrix({
  rows,
  currencyCode,
  transferDate,
  transferExchangeRate,
  onChange,
  onTransferExchangeRateChange,
}: InstallmentReceiptsMatrixProps) {
  const currency = currencyCode || "USD";
  // ⑧⑫와 같은 판정 — 날짜를 읽을 수 없으면 null(«장기할부조건 아님»과 같게 행별 환율을 요구)
  const judgment = foreignInstallmentJudgment(transferDate, rows);
  const isLongTerm = judgment?.isLongTerm === true;

  const downPaymentIndex = rows.findIndex((r) => r.isDownPayment);
  const setDownPayment = (v: string) =>
    onChange(rows.map((r, i) => ({ ...r, isDownPayment: v !== NO_DOWN_PAYMENT && String(i) === v })));

  // 장기할부 미리보기 — 외화 합계(정확 십진 합) × 양도일 환율
  const totalForeign = sumForeignExactOrNull(rows.map((r) => parseDecimal(r.amountForeign)));
  const rate = parseDecimal(transferExchangeRate);
  const longTermKrw =
    isLongTerm && totalForeign !== null && totalForeign > 0 && rate > 0 ? toKrwOrNull(totalForeign, rate) : null;

  return (
    <div className="space-y-3">
      <ForeignDatedAmountRows
        rows={rows.map(
          (r): RowWithFlag => ({
            date: r.receiptDate,
            amountForeign: r.amountForeign,
            exchangeRate: r.exchangeRate,
            isDownPayment: r.isDownPayment,
          }),
        )}
        currencyCode={currency}
        onChange={(next) =>
          onChange(
            (next as RowWithFlag[]).map((r) => ({
              receiptDate: r.date,
              amountForeign: r.amountForeign,
              exchangeRate: r.exchangeRate,
              isDownPayment: r.isDownPayment === true,
            })),
          )
        }
        labels={LABELS}
        krwOf={krwOfExact}
        hideRate={isLongTerm}
      />

      {rows.length > 0 && (
        <FieldCard
          label="계약금으로 받은 회차"
          hint={`장기할부조건의 분할 횟수는 계약금을 빼고 셉니다 (${SF.RULE_78_3_LONG_TERM_INSTALLMENT}1호). 계약금이 없으면 «계약금 없음».`}
        >
          <RadioCardGroup
            name="fsInstallmentDownPayment"
            value={downPaymentIndex >= 0 ? String(downPaymentIndex) : NO_DOWN_PAYMENT}
            onChange={setDownPayment}
            tone="fuchsia"
            layout="inline"
            aria-label="계약금으로 받은 회차"
            options={[
              { value: NO_DOWN_PAYMENT, label: "계약금 없음" },
              ...rows.map((r, i) => ({
                value: String(i),
                label: `${i + 1}번째${r.receiptDate ? ` (${r.receiptDate})` : ""}`,
              })),
            ]}
          />
        </FieldCard>
      )}

      {judgment && (
        <ToneCard
          tone={isLongTerm ? "emerald" : "slate"}
          title={isLongTerm ? "장기할부조건 해당 — 양도일 기준환율 1회 적용" : "장기할부조건 아님 — 수령일별 기준환율 적용"}
        >
          <ul className="text-xs leading-relaxed space-y-0.5" data-testid="fs-installment-judgment">
            <li>
              계약금 제외 분할 {judgment.installmentCount}회 — {judgment.countMet ? "2회 이상 충족" : "2회 미만"} (
              {SF.RULE_78_3_LONG_TERM_INSTALLMENT} 1호)
            </li>
            <li>
              최종 할부금 지급기일 {fmtDay(judgment.finalDueDate)} — 양도일 다음날부터 1년이 되는 날{" "}
              {fmtDay(judgment.oneYearPeriodEnd)} {judgment.periodMet ? "이후 (1년 이상 충족)" : "전 (1년 미만)"} (2호)
            </li>
            <li>
              {isLongTerm
                ? `수령액 합계 × 양도일 기준환율로 환산합니다 (${RE.DECREE_178_5_2_INSTALLMENT}).`
                : `각 수령액을 그 수령일의 기준환율로 환산해 합산합니다 (${RE.DECREE_178_5_FX_BASE_RATE}).`}
            </li>
          </ul>
        </ToneCard>
      )}

      {isLongTerm && (
        <FieldCard
          label="양도일 기준환율"
          hint={`1단계 양도일(명의개서 접수일·인도일·사용수익일 중 빠른 날 — ${SF.DECREE_162_1_3_LONG_TERM_INSTALLMENT})의 기준환율 (원/외화). 소수 4자리까지.`}
          required
          unit={`KRW/${currency}`}
        >
          <DecimalInput
            value={transferExchangeRate}
            onChange={onTransferExchangeRateChange}
            placeholder="양도일 기준환율"
          />
          {longTermKrw !== null && totalForeign !== null && (
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
              양도가액(원화 환산 참고): {currency}{" "}
              {totalForeign.toLocaleString("ko-KR", { maximumFractionDigits: 4 })} × {fmtRate(rate)} ={" "}
              {longTermKrw.toLocaleString("ko-KR")}
            </p>
          )}
        </FieldCard>
      )}
    </div>
  );
}
