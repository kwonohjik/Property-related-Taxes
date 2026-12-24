/** 통장 거래내역 소명대상 산식 (상증령 §11①2호) — 업로드 화면·예금 편집 화면·결과 화면 공용 */
import type { PassbookBreakdown, PassbookPeriodTotals } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

const ROWS: { label: string; key: keyof PassbookPeriodTotals }[] = [
  { label: "① 출금액 합계", key: "withdrawal" },
  { label: "② 입금액 합계", key: "deposit" },
  { label: "③ 별도 조성된 금전의 입금액", key: "separateDeposit" },
  { label: "소명대상 = ① − (② − ③)", key: "netWithdrawal" },
];
const NUM = "px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap";

export function PassbookFormula({ breakdown }: { breakdown: PassbookBreakdown }) {
  return (
    <div className="overflow-x-auto" data-testid="passbook-formula">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border">
            <th className="px-2 py-1 text-left font-medium">통장 인출액 (상속개시일 {breakdown.deathDate} 기준)</th>
            <th className="px-2 py-1 text-right font-medium">1년 이내</th>
            <th className="px-2 py-1 text-right font-medium">2년 이내</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ label, key }) => (
            <tr key={key} className={key === "netWithdrawal" ? "border-t border-border font-semibold" : ""}>
              <td className="px-2 py-1">{label}</td>
              <td className={NUM}>{breakdown.within1Y[key].toLocaleString("ko-KR")}</td>
              <td className={NUM}>{breakdown.within2Y[key].toLocaleString("ko-KR")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
