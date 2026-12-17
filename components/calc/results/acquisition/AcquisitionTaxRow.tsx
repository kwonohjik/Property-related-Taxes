/** 취득세 결과 화면 세목 행·금액 포맷 — 결과 화면 본체와 감면 세액 행이 같이 쓴다 */

export function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

// ============================================================
// 세목 행
// ============================================================

export function TaxRow({
  label,
  amount,
  highlight = false,
  sub = false,
}: {
  label: string;
  amount: number;
  highlight?: boolean;
  sub?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between py-2 ${
      highlight
        ? "border-t-2 border-foreground font-bold text-base"
        : sub
        ? "pl-4 text-sm text-muted-foreground"
        : "text-sm"
    }`}>
      <span>{label}</span>
      <span className={highlight ? "text-primary" : ""}>{formatKRW(amount)}</span>
    </div>
  );
}
