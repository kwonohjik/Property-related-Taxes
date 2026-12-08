"use client";

/**
 * 과세받은 증여재산가액 가산·차감(소득세법 시행령 §163⑩1호) 산식 두 줄 — ⑤ 미리보기와 ⑦ 결과 카드 공용.
 * 금액은 오른쪽 정렬, 산식은 한국어 풀어쓰기(나눗셈은 분수). 원 미만 절사는 이미 반영된 값을 받는다.
 */
import type { ReactNode } from "react";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

const fmt = (n: number): string => n.toLocaleString("ko-KR");

function AmountLine({ label, amount, children, testId }: { label: string; amount: number; children: ReactNode; testId: string }) {
  return (
    <div className="space-y-0.5" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{label}</span>{" "}
        <span className="text-right font-mono tabular-nums">{fmt(amount)}</span>
      </div>
      <p className="font-mono tabular-nums">{children}</p>
    </div>
  );
}

interface Props {
  amount: number;
  soldShares: number;
  targetShares: number;
  signedDelta: number;
  /** 가감 전 취득가액 — 아직 정할 수 없으면 합계 줄을 그리지 않는다 */
  acquisitionBefore?: number;
  deltaLabel: string;
  beforeLabel: string;
  totalLabel: string;
  testIdPrefix: string;
}

export function TaxedGiftFormulaLines(p: Props) {
  const subtract = p.signedDelta < 0;
  const share = Math.abs(p.signedDelta);
  return (
    <>
      <AmountLine label={p.deltaLabel} amount={share} testId={`${p.testIdPrefix}-delta`}>
        = 과세받은 증여재산가액 {fmt(p.amount)} ×{" "}
        <Frac top={`양도 주식수 ${fmt(p.soldShares)}`} bottom={`과세 대상 주식수 ${fmt(p.targetShares)}`} />
      </AmountLine>
      {p.acquisitionBefore !== undefined && (
        <AmountLine label={p.totalLabel} amount={p.acquisitionBefore + p.signedDelta} testId={`${p.testIdPrefix}-total`}>
          = {p.beforeLabel} {fmt(p.acquisitionBefore)} {subtract ? "−" : "+"} {fmt(share)}
        </AmountLine>
      )}
    </>
  );
}
