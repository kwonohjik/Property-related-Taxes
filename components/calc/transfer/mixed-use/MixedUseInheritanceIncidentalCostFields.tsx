"use client";

/**
 * 겸용주택 — 주택분·상가분 상속·증여 취득세 등 부대비용 칸(소득세법 시행령 §163①1호 → §89①3호 · 3차 C-2 · Q-2 b).
 *
 * 노출 = ④ 전송 = `mixedInheritanceIncidentalShown`(단일 술어). 평가액 칸과 같은 주택분·상가분 축이고 자동 안분하지 않는다.
 * 엔진이 그 몫의 §163⑨ 취득가액(평가액 · 미공시 주택은 영 §164⑦ 가액과 큰 금액) 뒤에 더한다.
 * 계획서: docs/00-pm/inheritance-incidental-remaining-closed.plan.md
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { mixedInheritanceIncidentalShown } from "@/lib/calc/inheritance-incidental-cost";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

const PARTS = [
  { label: "주택분", field: "mixedHousingInheritanceIncidentalCost" },
  { label: "상가분", field: "mixedCommercialInheritanceIncidentalCost" },
] as const;

export function MixedUseInheritanceIncidentalCostFields({
  asset,
  onChange,
}: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
}) {
  if (!mixedInheritanceIncidentalShown(asset)) return null;
  const cause = asset.acquisitionCause === "gift" ? "증여" : "상속";
  return (
    <div data-testid="mixed-inheritance-incidental-cost">
      <ToneCard tone="violet" title={`${cause} 취득세 등 부대비용 — 주택분·상가분 (소득세법 시행령 §89①3호)`}>
        <div className="space-y-3">
          {PARTS.map((p) => (
            <CurrencyInput
              key={p.field}
              data-field={p.field}
              label={`${p.label} ${cause} 취득세 등 부대비용 (원)`}
              value={asset[p.field] ?? ""}
              onChange={(v) => onChange({ [p.field]: v })}
              hint={`${cause}받을 때 낸 취득세·등록면허세·법무사 비용 등 중 ${p.label} 몫 — 지분이면 물건 전체(100%) 기준. ${p.label} 평가액에 더해 ${p.label} 취득가액이 됩니다. 주택분·상가분으로 나눠 입력하세요. 의제취득일 전 취득에서 환산취득가액이 채택되면 더하지 않습니다(개산공제). 없으면 비워 두세요.`}
            />
          ))}
          <LawArticleModal legalBasis={TRANSFER.INHERITED_INCIDENTAL_COST} label="영 §89①3호" />
        </div>
      </ToneCard>
    </div>
  );
}
