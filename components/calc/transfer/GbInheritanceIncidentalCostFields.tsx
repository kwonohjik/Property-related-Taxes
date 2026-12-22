"use client";

/**
 * 일반건물 — 토지분·건물분 상속·증여 취득세 등 부대비용 칸(소득세법 시행령 §163①1호 → §89①3호 · 3차 C-1 · Q-1 a).
 *
 * 노출 = ④ 전송 = `gbInheritanceIncidentalPartState`(단일 술어). 값은 ④ `gbSec1639Acquisition`이 그 파트의 §163⑨ 취득가액
 * (평가액 · 단서 구간이면 영 §164 가액과 큰 금액) **뒤**에 더한다. 자산 단위 칸(`InheritanceIncidentalCostField`)은 일반건물에서 그리지 않는다.
 * 계획서: docs/00-pm/inheritance-incidental-remaining-closed.plan.md
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { gbInheritanceIncidentalPartState } from "@/lib/calc/inheritance-incidental-cost";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

const PARTS = [
  { part: "land", label: "토지", field: "gbLandInheritanceIncidentalCost", sec164: "§164④" },
  { part: "building", label: "건물", field: "gbBuildingInheritanceIncidentalCost", sec164: "§164⑤" },
] as const;

export function GbInheritanceIncidentalCostFields({
  asset,
  onChange,
}: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
}) {
  const rows = PARTS.map((p) => ({ ...p, state: gbInheritanceIncidentalPartState(asset, p.part) }));
  const open = rows.filter((r) => r.state === "open");
  const bundledGift = rows.some((r) => r.state === "bundled_gift");
  if (open.length === 0 && !bundledGift) return null;
  return (
    <div data-testid="gb-inheritance-incidental-cost">
      <ToneCard tone="violet" title="상속·증여 취득세 등 부대비용 (소득세법 시행령 §89①3호)">
        <div className="space-y-3">
          {open.map((r) => {
            const cause = (r.part === "land" ? asset.acquisitionCause : asset.gbBuildingAcquisitionCause) === "gift" ? "증여" : "상속";
            return (
              <CurrencyInput
                key={r.part}
                data-field={r.field}
                label={`${r.label}분 ${cause} 취득세 등 부대비용 (원)`}
                value={asset[r.field] ?? ""}
                onChange={(v) => onChange({ [r.field]: v })}
                hint={`${r.label}을 ${cause}받을 때 낸 ${r.label}분 취득세·등록면허세·법무사 비용 등 — 지분이면 물건 전체(100%) 기준. ${r.label} 평가액(영 ${r.sec164} 가액과 비교하는 경우 그중 큰 금액)에 더해 ${r.label} 취득가액이 됩니다. 의제취득일 전 취득에서 환산취득가액이 채택되면 더하지 않습니다(개산공제). 없으면 비워 두세요.`}
              />
            );
          })}
          {bundledGift && (
            <p className="text-caption text-muted-foreground" data-testid="gb-inheritance-incidental-cost-bundled-gift">
              토지·건물을 한 번에 증여받아 증여 신고가액을 한 칸에 입력한 일반건물은 증여 취득세 등 부대비용({TRANSFER.INHERITED_INCIDENTAL_COST}) 칸을 아직 지원하지 않습니다.
            </p>
          )}
          <LawArticleModal legalBasis={TRANSFER.INHERITED_INCIDENTAL_COST} label="영 §89①3호" />
        </div>
      </ToneCard>
    </div>
  );
}
