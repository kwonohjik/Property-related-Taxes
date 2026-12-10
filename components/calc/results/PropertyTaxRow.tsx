"use client";

/**
 * 재산세 결과 뷰의 금액 행 — `PropertyTaxResultView.tsx` 800줄 정책으로 분리(전세사기피해주택 경감 행 컴포넌트와 공유).
 */
export function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

export function TaxRow({
  label,
  amount,
  highlight = false,
  sub = false,
  note,
}: {
  label: string;
  amount: number;
  highlight?: boolean;
  sub?: boolean;
  note?: string;
}) {
  return (
    <div
      className={`flex items-start justify-between py-2 ${
        highlight
          ? "border-t-2 border-foreground font-bold text-base"
          : sub
          ? "pl-4 text-sm text-muted-foreground"
          : "text-sm"
      }`}
    >
      <span>
        {label}
        {note && (
          <span className="ml-1 text-xs text-muted-foreground">({note})</span>
        )}
      </span>
      <span className={highlight ? "text-primary" : ""}>{formatKRW(amount)}</span>
    </div>
  );
}
