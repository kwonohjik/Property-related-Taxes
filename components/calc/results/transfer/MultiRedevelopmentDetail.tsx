"use client";

/** 연간 합산 건별 상세 — 재개발·재건축·입주권(시행령 §166) 상세. 단건 결과(`SingleDetailCards`)와 같은 카드를 그 건의 값으로 그린다. */
import { RedevelopmentDetailCard } from "@/components/calc/results/transfer/RedevelopmentDetailCard";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

export function MultiRedevelopmentDetail({ breakdown, property }: { breakdown: PerPropertyBreakdown; property?: PropertyItem }) {
  if (!breakdown.redevelopmentDetail) return null;
  const asset = property?.form?.assets?.[0];
  return (
    <div className="mt-3">
      <RedevelopmentDetailCard
        detail={breakdown.redevelopmentDetail}
        successorRate={breakdown}
        subject={asset?.assetKind === "right_to_move_in" ? "right" : asset?.redevSubject || "apt"}
        settlementDirection={asset?.redevSettlementDirection || "pay"}
        {...(breakdown.lthdExclusionReason ? { lthdExclusionReason: breakdown.lthdExclusionReason } : {})}
        transferDate={property?.form?.transferDate}
      />
    </div>
  );
}
