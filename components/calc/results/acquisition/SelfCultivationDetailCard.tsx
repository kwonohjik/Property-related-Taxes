import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

// 자경농지 감면 상세 카드 — `AcquisitionTaxResultView.tsx`에서 옮김(800줄 정책, 2026-12-16)
export function SelfCultivationDetailCard({ detail }: { detail: NonNullable<AcquisitionTaxResult["selfCultivationReductionDetail"]> }) {
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/30 p-3 text-sm dark:bg-violet-950/40">
      <p className="font-semibold text-violet-800 mb-1 dark:text-violet-200">자경농지 감면 (지특법 §6①)</p>
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <p>감면액: {formatKRW(detail.reductionAmount)} (50% 감면)</p>
        ) : (
          <>
            <p className="text-amber-700 dark:text-amber-300">요건 미충족 — 감면 미적용</p>
            {detail.ineligibleReasons?.map((r, i) => (
              <p key={i}>• {r}</p>
            ))}
          </>
        )}
        {detail.warnings.map((w, i) => (
          <p key={i} className="text-amber-700 dark:text-amber-400">• {w}</p>
        ))}
        {detail.legalBasis && detail.legalBasis.length > 0 && <p>근거: {detail.legalBasis.join(" · ")}</p>}
      </div>
    </div>
  );
}
