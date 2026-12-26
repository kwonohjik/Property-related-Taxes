"use client";

/**
 * 분납 결과 카드 (상속세·증여세 공용, 상증법 §70② · 시행령 §66②)
 *
 * 결정세액에 영향을 주지 않는 투영 — finalTax + 폼 입력(신청 여부·희망액)을 받아
 * 순수 엔진 calcInstallmentSplit 호출(단일 진실, dual-truth 회피).
 * 분납 기준은 가산세를 뺀 결정세액이다(§70①②). 가산세가 있으면 1차 납부에 더한다 —
 * 증여 일반 경로에서는 별지10호 (53) 신고납부(= ㊿ − (51) − (52))와 같은 값이다.
 * 일반분과 합산배제·특례분이 함께 있으면 분납은 결정세액 합계(가산세 제외) 기준이고 별지10호 (52)는 「—」다 —
 * 이 카드가 합계 기준 분납이다. 2019+ 명의신탁 몫(실제소유자 납부)은 `heading`을 달리해 이 카드를 한 번 더 그린다.
 * 상속은 결과 화면이 `finalTax`에 «§70①에 따라 납부할 금액»(결정세액 − §74 징수유예 − ㊸ 물납 신청액,
 * `inheritancePayableBaseTax`)을 넘기고 `baseLabel`로 그 뜻을 적는다(상증법 §70①1호·6호 → §70②).
 * 상속 ㊱ 면제분 납부세액(영리법인)은 이 카드의 분납 기준에 넣지 않고, 따로 신고기한에 낸다는 줄과 금액만 보인다
 * (사용자 결정 2026-12-26). 별지9호 ㊺ 신고납부는 그 금액을 포함한다(㊶ − ㊷ − ㊸ − ㊹).
 * 연부연납(§71)과 배타이며, 상속에서는 applyLongTermInstallment(연부연납 ON) 시 비표시.
 *
 * 설계: docs/02-design/features/inheritance-gift-installment-split.ui.design.md
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { lateFilingSplitBlockReason } from "@/lib/calc/inheritance-gift-filing-deadline";
import {
  calcInstallmentSplit,
  isInstallmentSplitEligible,
} from "@/lib/tax-engine/credits/installment-split";

export interface SplitPaymentCardProps {
  /** 납부할 세액 (payableTax) — 증여는 결정세액, 상속은 결정세액 − §74 징수유예 − 물납 신청액 */
  finalTax: number;
  /**
   * 납부할 세액이 결정세액과 다를 때 그 뜻(괄호 안 문구, 예: 「결정세액 − 문화유산 징수유예」).
   * 미전달이면 종전 문구(「납부할 세액 (결정세액)」·「결정세액 1천만원 초과」) — 증여 기본값.
   */
  baseLabel?: string;
  /** 기준 금액에서 무엇을 뺐는지 알리는 고지 1줄 (상속 징수유예·물납) */
  notice?: string;
  /** 결정세액 + 가산세(신고불성실·납부지연) — 가산세가 없으면 undefined */
  totalPayableWithPenalty?: number;
  /** 신고기한 YYYY-MM-DD (달력상 — 표시할 때 §5① 연장, `displayDueDate`) */
  filingDeadline?: string;
  /** 분납기한 YYYY-MM-DD (연장 전 신고기한 + 2개월 · 2009.1.1. 전 상속개시·증여분은 + 45일 — 표시할 때 §5① 연장) */
  installmentDueDate?: string;
  /** 분납 신청 여부 */
  splitPaymentEnabled: boolean;
  /** 분납 희망액 (원, 미입력 undefined → 최대 분납액, 0은 0) */
  splitPaymentAmount?: number;
  /** 연부연납(§71) 신청 여부 — true면 분납 비표시 (상속 전용, 증여는 생략) */
  applyLongTermInstallment?: boolean;
  /** 기한 후 신고일 — 분납기한보다 뒤면 일정 대신 분납할 수 없는 이유를 적는다 */
  lateFilingDate?: string;
  /** 상속 별지9호 ㊱ 면제분 납부세액(합계액) — 분납 기준 밖. 0·미전달이면 줄이 없다 */
  exemptedPayable?: number;
  /** 같은 카드를 몫별로 여러 번 그릴 때의 몫 이름 — 제목 뒤에 붙고 testid 접미사가 된다 */
  heading?: string;
  testIdSuffix?: string;
}

const cardWrap =
  "border border-sky-200 dark:border-sky-700 rounded-xl overflow-hidden";
const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";

export function SplitPaymentCard({
  finalTax,
  baseLabel,
  notice,
  totalPayableWithPenalty,
  filingDeadline,
  installmentDueDate,
  splitPaymentEnabled,
  splitPaymentAmount,
  applyLongTermInstallment,
  lateFilingDate,
  exemptedPayable,
  heading,
  testIdSuffix = "",
}: SplitPaymentCardProps) {
  // 부적격(1천만원 이하·분납 신설(2001.1.1.) 전 신고기한분) 또는 연부연납 신청 시 비표시
  if (!isInstallmentSplitEligible(finalTax, filingDeadline) || applyLongTermInstallment) {
    return null;
  }

  const blockedReason = lateFilingSplitBlockReason(installmentDueDate, lateFilingDate);
  if (blockedReason) {
    return (
      <div className={cardWrap} data-testid={`split-payment-card${testIdSuffix}`}>
        <div className="bg-sky-50 dark:bg-sky-900/20 px-4 py-3">
          <h4 className="text-sm font-medium text-sky-800 dark:text-sky-200">
            분납 안내 (상증법 §70②){heading ? ` — ${heading}` : ""}
          </h4>
        </div>
        <p className="p-3 text-xs text-gray-600 dark:text-gray-300" data-testid={`split-payment-late-blocked${testIdSuffix}`}>
          {blockedReason}
        </p>
      </div>
    );
  }
  const lateNotice = lateFilingDate && (
    <p className="text-caption text-amber-700 dark:text-amber-300" data-testid={`split-payment-late-notice${testIdSuffix}`}>
      ※ 기한 후 신고분도 분납할 수 있는지는 확인이 필요합니다.
    </p>
  );

  const split = calcInstallmentSplit({
    payableTax: finalTax,
    applyInstallmentSplit: splitPaymentEnabled,
    requestedSplitAmount: splitPaymentAmount,
    applyLongTermInstallment,
    filingDeadline,
  });

  const penalty = (totalPayableWithPenalty ?? finalTax) - finalTax;
  const firstPayment = split.firstPayment + penalty;

  const exemptedLine = !!exemptedPayable && (
    <div
      className="flex items-start justify-between gap-2 text-caption text-gray-600 dark:text-gray-400"
      data-testid={`split-payment-exempted-payable${testIdSuffix}`}
    >
      <span>㊱ 면제분 납부세액은 분납 기준에 넣지 않았습니다 — 따로 신고기한까지 납부</span>
      <span className={amountCell}>{formatKRW(exemptedPayable)}</span>
    </div>
  );

  // ── 미신청: 적격 안내 요약 ──────────────────────────────────────
  if (!split.applied) {
    return (
      <div className={cardWrap} data-testid={`split-payment-card${testIdSuffix}`}>
        <div className="bg-sky-50 dark:bg-sky-900/20 px-4 py-3">
          <h4 className="text-sm font-medium text-sky-800 dark:text-sky-200">
            분납 안내 (상증법 §70②){heading ? ` — ${heading}` : ""}
          </h4>
          <p className="mt-0.5 text-xs text-sky-700 dark:text-sky-400">
            {baseLabel ? `납부할 세액(${baseLabel})` : "결정세액"} 1천만원 초과 — 분납 신청 가능
          </p>
        </div>
        <div className="p-3 space-y-2 text-xs text-gray-600 dark:text-gray-300">
          <div className="flex items-center justify-between">
            <span>최대 분납 가능액</span>
            <span className={amountCell} data-testid={`split-payment-max${testIdSuffix}`}>
              {formatKRW(split.maxSplitAmount)}
            </span>
          </div>
          {installmentDueDate && (
            <div className="flex items-center justify-between">
              <span>분납기한</span>
              <span data-testid={`split-payment-due-date${testIdSuffix}`}>{displayDueDate(installmentDueDate)}</span>
            </div>
          )}
          {exemptedLine}
          {lateNotice}
          {notice && (
            <p className="text-caption text-gray-600 dark:text-gray-400" data-testid={`split-payment-base-notice${testIdSuffix}`}>
              ※ {notice}
            </p>
          )}
          <p className="pt-1">
            입력 단계에서 <b>분납 신청</b>을 켜면 1차·2차 납부 일정이 여기에
            표시됩니다.
          </p>
        </div>
      </div>
    );
  }

  // ── 신청: 분납 일정 ───────────────────────────────────────────
  return (
    <div className={cardWrap} data-testid={`split-payment-card${testIdSuffix}`}>
      <div className="bg-sky-50 dark:bg-sky-900/20 px-4 py-3">
        <h4 className="text-sm font-medium text-sky-800 dark:text-sky-200">
          분납 일정 (상증법 §70②){heading ? ` — ${heading}` : ""}
        </h4>
        <p className="mt-0.5 text-xs text-sky-700 dark:text-sky-400">
          {penalty > 0 ? "1차 납부(가산세 포함) + 분납기한 이내 분납" : "신고기한 내 납부 + 분납기한 이내 분납"}
        </p>
      </div>
      <div className="p-3 space-y-2 text-sm">
        <div className="flex items-center justify-between text-gray-700 dark:text-gray-200">
          <span>납부할 세액 ({baseLabel ?? "결정세액"})</span>
          <span className={amountCell}>{formatKRW(finalTax)}</span>
        </div>
        {penalty > 0 && (
          <div className="flex items-center justify-between text-gray-700 dark:text-gray-200">
            <span>가산세</span>
            <span className={amountCell} data-testid={`split-payment-penalty${testIdSuffix}`}>
              {formatKRW(penalty)}
            </span>
          </div>
        )}

        <div className="border-t border-sky-100 dark:border-sky-800 pt-2">
          <div className="flex items-center justify-between font-medium">
            <span>{penalty > 0 ? "1차 납부 (가산세 포함)" : "1차 납부 (신고기한 이내)"}</span>
            <span className={amountCell} data-testid={`split-payment-first${testIdSuffix}`}>
              {formatKRW(firstPayment)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-caption text-gray-600 dark:text-gray-400">
            <span>{penalty > 0 ? `= ${baseLabel ? "납부할 세액" : "결정세액"} + 가산세 − 분납액` : "= 납부할 세액 − 분납액"}</span>
            {filingDeadline && (
              <span>
                {penalty > 0 ? "법정신고기한" : "기한"} {displayDueDate(filingDeadline)}
              </span>
            )}
          </div>
        </div>

        <div className="border-t border-sky-100 dark:border-sky-800 pt-2">
          <div className="flex items-center justify-between font-medium">
            <span>2차 분납 (분납기한 이내)</span>
            <span className={amountCell} data-testid={`split-payment-second${testIdSuffix}`}>
              {formatKRW(split.secondPayment)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-caption text-gray-600 dark:text-gray-400">
            <span>= 분납 신청액 (최대 50%)</span>
            {installmentDueDate && (
              <span data-testid={`split-payment-due-date${testIdSuffix}`}>
                기한 {displayDueDate(installmentDueDate)}
              </span>
            )}
          </div>
        </div>

        {exemptedLine && (
          <div className="border-t border-sky-100 dark:border-sky-800 pt-2">{exemptedLine}</div>
        )}

        {lateNotice && (
          <div className="border-t border-sky-100 dark:border-sky-800 pt-2">{lateNotice}</div>
        )}

        {split.warnings.length > 0 && (
          <div className="border-t border-sky-100 dark:border-sky-800 pt-2 space-y-1">
            {split.warnings.map((w, i) => (
              <p key={i} className="text-caption text-amber-700 dark:text-amber-300">
                {w}
              </p>
            ))}
          </div>
        )}

        {notice && (
          <p className="border-t border-sky-100 dark:border-sky-800 pt-2 text-caption text-gray-600 dark:text-gray-400" data-testid={`split-payment-base-notice${testIdSuffix}`}>
            ※ {notice}
          </p>
        )}
        <p className="border-t border-sky-100 dark:border-sky-800 pt-2 text-caption text-gray-600 dark:text-gray-400">
          ※ 분납 시 납세담보 제공이 필요하지 않습니다. 분납 금액은 §70② 한도
          이내에서 납세자가 선택합니다.
        </p>
      </div>
    </div>
  );
}
