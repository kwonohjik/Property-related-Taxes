import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

// 자경농지 감면 상세 카드 — `AcquisitionTaxResultView.tsx`에서 옮김(800줄 정책, 2026-12-16)
export function SelfCultivationDetailCard({ detail }: { detail: NonNullable<AcquisitionTaxResult["selfCultivationReductionDetail"]> }) {
  return (
    <ToneCard tone="violet" title="자경농지 감면 (지특법 §6①)" bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <p>감면액: {formatKRW(detail.reductionAmount)} (50% 감면)</p>
        ) : (
          <>
            <p className="text-amber-700 dark:text-amber-300">{notAppliedHeading(detail.ineligibleReasons)}</p>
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
    </ToneCard>
  );
}
