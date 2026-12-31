"use client";

/**
 * CorporateExemptionSection — 영리법인 관련 산출세액 차감 요약
 * (사전증여 §28 증여세액공제 + 유증 §3의2① 면제 산출 요약)
 *
 * 사전증여 영리법인은 §3의2① 면제가 아니라 §28 증여세액공제다(상속증여세과-544 — 계획서
 * inheritance-corporate-prior-gift-section28.plan.md). 면제분 납부세액은 유증 영리법인만(엔진 perCorporateBreakdown).
 * 별지 제9호서식 부표 5 서식은 `inheritance/besshi-buppyo-5`가 그린다.
 *
 * 인쇄 패턴: print-only-css-toggle ([[print-only-css-toggle]]).
 */

import { useState } from "react";
import type { CorporateExemptionResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  corporateExemptionArticleLabel,
  corporateShareholderEra,
  corporateShareholderPayersPhrase,
} from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";

interface Props {
  /** 영리법인 차감 결과 — 산출 요약(breakdown·amount = 사전증여 §28 + 유증 §3의2①) + 면제분 납부세액(perCorporateBreakdown) */
  corporateExemption: CorporateExemptionResult;
  /** 상속개시일 — 근거 조문 표기의 시기 구분(없으면 현행) */
  deathDate?: string;
}

export function CorporateExemptionSection({
  corporateExemption,
  deathDate,
}: Props) {
  // 인쇄 토글 — early return 이전에 hook 호출 (react-hooks/rules-of-hooks).
  const [summaryOpen, setSummaryOpen] = useState(false); // 면제 산출 요약 — 기본 접힘

  // 면제세액 0이면 섹션 미표시.
  if (!corporateExemption || corporateExemption.amount <= 0) {
    return null;
  }

  // 사전증여분 §28 공제 / 유증분 §3의2① 면제 구분 (amount = 둘의 합 + 유증받은 영리법인 사전증여분의 공제 초과액)
  const priorGiftCredit = corporateExemption.priorGiftCreditAmount ?? 0;
  const legateeGiftExcess = corporateExemption.legateeGiftExcess ?? 0;
  const hasBequest = corporateExemption.amount - priorGiftCredit - legateeGiftExcess > 0;
  const era = corporateShareholderEra(deathDate);
  const art = corporateExemptionArticleLabel(deathDate);
  const lawBadge = hasBequest ? (priorGiftCredit > 0 ? `§28·${art}` : art) : "§28";
  const title = hasBequest
    ? priorGiftCredit > 0
      ? `영리법인 사전증여 공제(§28) · 유증 면제(${art})`
      : `영리법인 상속세 면제 (${art})`
    : legateeGiftExcess > 0
      ? "유증받은 영리법인의 사전증여분 산출세액 (§28 공제와 이를 넘는 금액)"
      : "영리법인 사전증여 증여세액공제 (§28)";
  const subtitle = hasBequest
    ? [
        era.ratioDecree,
        era.formulaDecree,
        "상속세 및 증여세법 시행규칙 별지 제9호서식 부표 5",
        priorGiftCredit > 0 && "사전증여분 상속증여세과-544",
      ]
        .filter(Boolean)
        .join(" · ")
    : legateeGiftExcess > 0
      ? "유증받은 영리법인은 수유자 — 납부의무가 없어 증여세액공제를 넘는 금액도 뺌(확인 필요)"
      : `상속증여세과-544 · 재산세과-7 — 사전증여 영리법인은 ${art} 면제 대상이 아님(특별연고자·수유자만)`;

  // Q-1: 면제분 납부세액(⑪) 합 — 결정세액에 넣지 않고 납부의무자인 주주가 따로 납부
  const totalShareholderPayment = (corporateExemption.perCorporateBreakdown ?? []).reduce(
    (s, d) => s + d.shareholderPayments.reduce((t, p) => t + p.paymentAmount, 0),
    0,
  );

  return (
    <div className="rounded-lg border border-violet-200 dark:border-violet-800 bg-white dark:bg-gray-900 overflow-hidden">
      {/* 단일 헤더 */}
      <div className="px-4 py-3 bg-violet-50 dark:bg-violet-900/20 border-b border-violet-200 dark:border-violet-800 flex items-center gap-2 justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-micro bg-violet-200 text-violet-800 rounded px-2 py-0.5">
            {lawBadge}
          </span>
          <div>
            <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">
              {title}
            </p>
            <p className="text-caption text-violet-700 dark:text-violet-300 mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>
        <ExpandToggleButton open={summaryOpen} onClick={() => setSummaryOpen((v) => !v)} tone="violet" />
      </div>

      {/* 면제 산출 요약 (기본 접힘 — 인쇄 시 자동 펼침) */}
      <div
        className={`px-4 py-3 space-y-2 bg-violet-50/40 dark:bg-violet-900/10 ${summaryOpen ? "block" : "hidden print:block"}`}
      >
        {corporateExemption.breakdown.map((step, i) => (
          <div
            key={i}
            className="flex justify-between text-xs text-gray-700 dark:text-gray-300"
          >
            <span>{step.label}</span>
            <span className="font-mono tabular-nums">{formatKRW(step.amount)}</span>
          </div>
        ))}
        <div className="flex justify-between text-sm font-bold text-violet-800 dark:text-violet-200 border-t border-violet-200 dark:border-violet-700 pt-2">
          <span>상속세 산출세액에서 차감</span>
          <span>− {formatKRW(corporateExemption.amount)}</span>
        </div>
        {totalShareholderPayment > 0 && (
          <div
            data-testid="corp-exemption-shareholder-payment-total"
            className="flex justify-between text-sm font-semibold text-violet-800 dark:text-violet-200"
          >
            <span>면제분 납부세액 합계 (주주인 {corporateShareholderPayersPhrase(deathDate)} 부담 — 결정세액과 별도 납부)</span>
            <span className="font-mono tabular-nums">{formatKRW(totalShareholderPayment)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
