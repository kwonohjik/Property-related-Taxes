"use client";

/**
 * 상속·증여 취득의 「취득세 등 부대비용」 칸 — 소득세법 시행령 §163①1호 → §89①3호(취득 당시 시가 + 취득세ㆍ등록면허세 기타 부대비용).
 *
 * 노출 = ④ 전송 = `inheritanceIncidentalCostShown`(단일 술어). 닫힌 경로(V-1에서 더한 값이 그대로 반영되지 않는 계산 방식)는
 * 칸 대신 안내 한 줄을 띄운다. 파트 카드가 취득가액을 받는 자산(일반건물·겸용·D2)은 이 칸이 놓일 자리(평가액 칸)가 없어 아무것도 그리지 않는다.
 * 계획서: docs/00-pm/mokdong-share-followups.plan.md §1·§7.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import {
  inheritanceIncidentalCostClosedNote,
  inheritanceIncidentalCostClosedReason,
} from "@/lib/calc/inheritance-incidental-cost";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
}

export function InheritanceIncidentalCostField({ asset, onChange }: Props) {
  const reason = inheritanceIncidentalCostClosedReason(asset);
  if (reason === undefined || reason === "part_cards") return null;
  if (reason !== null) {
    return (
      <p className="text-caption text-muted-foreground" data-testid="inheritance-incidental-cost-closed">
        {inheritanceIncidentalCostClosedNote(reason)}
      </p>
    );
  }
  const isGift = asset.acquisitionCause === "gift";
  return (
    <div className="space-y-1.5" data-testid="inheritance-incidental-cost">
      <CurrencyInput
        label={`${isGift ? "증여" : "상속"} 취득세 등 부대비용 (원)`}
        data-field="inheritanceIncidentalCost"
        value={asset.inheritanceIncidentalCost ?? ""}
        onChange={(v) => onChange({ inheritanceIncidentalCost: v })}
        hint={`${isGift ? "증여" : "상속"}받을 때 낸 취득세·등록면허세·법무사 비용 등 — 지분이면 물건 전체(100%) 기준. 위 ${isGift ? "증여" : "상속세"} 신고가액에 더해 취득가액이 됩니다. 의제취득일 전 취득에서 환산취득가액이 채택되면 더하지 않습니다(개산공제). 없으면 비워 두세요.`}
      />
      <LawArticleModal legalBasis={TRANSFER.INHERITED_INCIDENTAL_COST} label="영 §89①3호" />
    </div>
  );
}
