import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { settlementSeparateInScope } from "@/lib/calc/redev-field-scope";
import { REDEV_SETTLEMENT_SEPARATE_FILING_NOTE } from "@/lib/tax-engine/transfer-tax-redevelopment-land-apt-notices";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";

/**
 * SR1225-33 — 완공 APT 양도 × 청산금 수령 동시신고에서 청산금분을 빼고 신축주택분만 계산하는 답.
 * 청산금 양도일이 신축주택 양도일과 다르고 같은 해일 때만 보인다(다른 해면 엔진이 스스로 뺀다). 토지만 출자했으면 같은 날에도 보인다.
 */
export function RedevSettlementSeparateCard({
  asset,
  onChange,
  transferDate,
}: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
}) {
  if (!settlementSeparateInScope(asset, transferDate)) return null;
  return (
    <div data-field="redevSettlementSeparate">
      <ToggleCard
        tone="rose"
        checked={asset.redevSettlementSeparate === "yes"}
        onCheckedChange={(v) => onChange({ redevSettlementSeparate: v ? "yes" : "" })}
        title="청산금분을 빼고 신축주택분만 계산"
        description="청산금과 신축주택의 다주택 중과 결론이 다르면 켜세요. 청산금분은 「청산금 수령분 단독 신고」로 따로 계산합니다."
      >
        <p className="text-caption text-rose-800 leading-relaxed dark:text-rose-200">
          {REDEV_SETTLEMENT_SEPARATE_FILING_NOTE}
        </p>
      </ToggleCard>
    </div>
  );
}
