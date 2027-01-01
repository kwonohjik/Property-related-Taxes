"use client";

/**
 * 가산세 직접 입력(Q-12) — 3단계 가산세 절의 안내 카드와 토글 2종
 *
 * 토글은 자동 계산 입력 **뒤**에 둔다(입력 → 자동 계산 → 대체). 직접 입력을 켜도 자동 계산 입력 칸은
 * 숨기거나 잠그지 않는다 — 결과 화면의 「자동 계산한 금액」에 쓰인다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";

export function PenaltyUnitInfoCard() {
  return (
    <ToneCard tone="sky" title="신고 전체에 적용">
      <div className="space-y-1 text-xs leading-relaxed text-sky-700 dark:text-sky-300">
        <p>
          가산세는 종목별이 아니라 신고서 한 장에 한 번 계산합니다. 어느 종목에서 고쳐도 신고 전체에 같은 값이
          적용됩니다.
        </p>
        <p>직접 계산한 금액이 있으면 「직접 입력」을 켜고 적으세요. 그 금액이 자동 계산한 가산세 대신 쓰입니다.</p>
        <p>
          직접 입력한 금액은 양도가액·세액·납부일을 바꿔도 다시 계산되지 않습니다. 내용을 바꿨으면 금액을 다시
          확인하세요.
        </p>
      </div>
    </ToneCard>
  );
}

/** 기한 후 신고 감면율이 종목마다 갈릴 때 — 적용한 기준과 직접 입력 방법(Q-22) */
export function LateFilingRateSplitCard() {
  return (
    <ToneCard tone="amber" title="종목마다 신고기한이 다릅니다 (확인 필요)">
      <div data-testid="stock-late-filing-split-card" className="space-y-1 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
        <p>
          기한 후 신고의 감면율이 종목(매도 건)마다 다릅니다. 함께 신고할 때 어느 기한으로 감면하는지 정한 규정을
          확인하지 못해, 기한이 지난 것 가운데 가장 낮은 감면율로 계산합니다.
        </p>
        <p>
          다르게 계산한 금액이 있으면 아래 「신고불성실가산세 직접 입력」을 켜고 감면한 뒤의 금액을 적으세요. 그
          금액이 자동 계산한 가산세 대신 쓰입니다.
        </p>
      </div>
    </ToneCard>
  );
}

const DESCRIPTION = "직접 계산한 금액이 있으면 켜세요. 자동 계산한 금액 대신 쓰입니다";
const AMOUNT_HINT =
  "0원이면 0을 적으세요. 10원 미만은 버립니다. 양도소득세 가산세만 적습니다(지방소득세 가산세는 이 계산에 포함하지 않습니다).";

export function ManualPenaltyToggle({
  kind,
  form,
  onChange,
}: {
  /** filing = 신고불성실(위반 선언 때만 렌더) · late = 납부지연 */
  kind: "filing" | "late";
  form: StockTransferFormData;
  onChange: (d: Partial<StockTransferFormData>) => void;
}) {
  const filing = kind === "filing";
  const name = filing ? "신고불성실가산세" : "납부지연가산세";
  const amountKey = filing ? "filingPenaltyManualAmount" : "latePaymentPenaltyManualAmount";
  const hint = filing
    ? form.filingViolation === "non_report"
      ? `${AMOUNT_HINT} 기한 후 신고 감면 대상이면 감면한 뒤의 금액을 적으세요.`
      : AMOUNT_HINT
    : `${AMOUNT_HINT} 위 미납세액·납부기한·납부일은 비워 두어도 됩니다.`;

  return (
    <ToggleCard
      data-testid={`stock-penalty-manual-toggle-${kind}`}
      checked={filing ? form.filingPenaltyManual : form.latePaymentPenaltyManual}
      onCheckedChange={(v) => onChange(filing ? { filingPenaltyManual: v } : { latePaymentPenaltyManual: v })}
      title={`${name} 직접 입력`}
      description={DESCRIPTION}
      tone="rose"
    >
      <CurrencyInput
        data-field={amountKey}
        label={`${name} (직접 입력)`}
        value={form[amountKey]}
        onChange={(v) => onChange({ [amountKey]: v })}
        hint={hint}
      />
    </ToggleCard>
  );
}
