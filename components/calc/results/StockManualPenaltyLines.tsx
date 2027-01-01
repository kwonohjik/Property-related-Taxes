/**
 * 가산세 직접 입력(Q-12) 표시 — 결과 카드 셋(단건·국외·합산)이 공용.
 *
 * 적용 금액은 각 카드의 행이 그리고, 여기서는 「직접 입력」 표시와 **자동 계산 쪽** 내용만 그린다.
 * 자동 계산의 기준금액·조문·감면·시기 고지는 「자동 계산한 금액」 아래 들여 쓴 자리에만 둔다 —
 * 직접 입력 금액 옆에 산식이 붙으면 인쇄된 산식이 인쇄된 금액을 재현하지 못한다.
 * 카드의 <span>·<p> 안에도 들어가므로 span만 쓴다.
 */
import { StockLateFilingLines } from "@/components/calc/results/StockLateFilingLines";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import type { StockManualPenaltyEcho } from "@/lib/tax-engine/stock-transfer/stock-filing-unit";

type ManualPenalty = NonNullable<StockManualPenaltyEcho["manualPenalty"]>;

const fmt = (n: number) => n.toLocaleString("ko-KR");
const pct = (r: number) => Math.round(r * 100);

export function StockManualPenaltyBadge() {
  return (
    <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-caption font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-200">
      직접 입력
    </span>
  );
}

export function StockManualFilingAutoLines({
  filing,
  ratePercent,
  className = "text-xs",
}: {
  filing: NonNullable<ManualPenalty["filing"]>;
  /** 세율을 아는 화면(단건)만 준다 — 기준금액 옆에 붙인다 */
  ratePercent?: number;
  className?: string;
}) {
  const split = filing.fraudSplit;
  const basis = split
    ? `가목 ${fmt(split.fraudBase)} × ${pct(split.fraudRate)}% + 나목 ${fmt(split.normalBase)} × ${pct(split.normalRate)}%`
    : filing.penaltyBase !== undefined
      ? `기준금액 ${fmt(filing.penaltyBase)}${ratePercent !== undefined ? ` × ${ratePercent}%` : ""}`
      : "";
  const formula = [basis, filing.ruleRef].filter(Boolean).join(" · ");
  return (
    <span data-testid="stock-penalty-auto-filing" className={`block ${className}`}>
      <span className="block">자동 계산한 금액 {fmt(filing.autoAmount)} (적용하지 않음)</span>
      <span className="block pl-3">
        {formula && <span className="block"><FormulaText value={formula} /></span>}
        {filing.lateFiling && <StockLateFilingLines echo={filing.lateFiling} showGross className={className} />}
        {filing.eraNotice && (
          <span data-testid="stock-penalty-era-notice" className="block">
            {filing.eraNotice}
          </span>
        )}
      </span>
    </span>
  );
}

export function StockManualLateAutoLines({
  late,
  className = "text-xs",
}: {
  late: NonNullable<ManualPenalty["late"]>;
  className?: string;
}) {
  return (
    <span data-testid="stock-penalty-auto-late" className={`block ${className}`}>
      <span className="block">
        {late.autoAmount === undefined
          ? "자동 계산 입력이 없어 계산하지 않았습니다"
          : `자동 계산한 금액 ${fmt(late.autoAmount)} (적용하지 않음)`}
      </span>
      {late.periodNotice && (
        <span data-testid="stock-late-payment-period-notice" className="block pl-3">
          {late.periodNotice}
        </span>
      )}
    </span>
  );
}
