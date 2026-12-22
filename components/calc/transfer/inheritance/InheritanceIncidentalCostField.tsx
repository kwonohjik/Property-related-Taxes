"use client";

/**
 * 상속·증여 취득의 「취득세 등 부대비용」 칸 — 소득세법 시행령 §163①1호 → §89①3호(취득 당시 시가 + 취득세ㆍ등록면허세 기타 부대비용).
 *
 * 노출 = ④ 전송 = `inheritanceIncidentalCostShown`(단일 술어). 닫힌 경로는 칸 대신 안내 한 줄을 띄운다.
 * 파트 카드가 취득가액을 받는 자산(일반건물·겸용)은 이 칸이 놓일 자리가 없어 아무것도 그리지 않는다.
 * 놓이는 곳: 상속 의제 섹션 · 증여 신고가액 아래 · D2 건물 파트 카드(`part="building"`) · 부담부증여 실지취득가액 아래(`burdenedGift`).
 * 계획서: docs/00-pm/mokdong-share-followups.plan.md §7 · docs/00-pm/inheritance-incidental-closed-paths.plan.md §3.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import {
  inheritanceIncidentalCostClosedNote,
  inheritanceIncidentalCostClosedReason,
} from "@/lib/calc/inheritance-incidental-cost";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { effectiveSelfOwns } from "@/lib/calc/self-owns-scope";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** D2 건물 파트 카드 — 건물분 부대비용(건물 파트 취득가액에 더한다) */
  part?: "building";
  /** 부담부증여 실지취득가액 아래 — 증여자가 상속·증여받을 때 낸 부대비용(실지 A에 더한 뒤 × 채무비율) */
  burdenedGift?: boolean;
}

function incidentalHint(asset: AssetForm, cause: string, part?: "building", burdenedGift?: boolean): string {
  if (burdenedGift)
    return `증여자가 이 자산을 ${cause}받을 때 낸 취득세·등록면허세·법무사 비용 등 — 지분이면 물건 전체(100%) 기준. 위 실지취득가액에 더한 뒤 채무비율만큼 취득가액이 됩니다. 취득가액을 기준시가로 산정하면 더하지 않습니다(소득세법 시행령 §159①1호). 없으면 비워 두세요.`;
  if (part === "building")
    return `건물을 ${cause}받을 때 낸 건물분 취득세·등록면허세 등 — 지분이면 물건 전체(100%) 기준. 건물 평가액(영 §164 가액과 비교하는 경우 그중 큰 금액)에 더해 건물 취득가액이 됩니다. 없으면 비워 두세요.`;
  const owns = effectiveSelfOwns(asset);
  if (owns && owns !== "both")
    return `본인 소유 ${owns === "land_only" ? "토지" : "건물"}분으로 낸 취득세·등록면허세 등 — 기준시가 비율로 나누지 않고 그 ${owns === "land_only" ? "토지" : "건물"} 취득가액에 전액 더합니다. 없으면 비워 두세요.`;
  return `${cause}받을 때 낸 취득세·등록면허세·법무사 비용 등 — 지분이면 물건 전체(100%) 기준. 위 ${cause === "증여" ? "증여" : "상속세"} 신고가액에 더해 취득가액이 됩니다. 의제취득일 전 취득에서 환산취득가액이 채택되면 더하지 않습니다(개산공제). 없으면 비워 두세요.`;
}

export function InheritanceIncidentalCostField({ asset, onChange, part, burdenedGift }: Props) {
  const reason = inheritanceIncidentalCostClosedReason(asset);
  if (reason === undefined || reason === "part_cards") return null;
  if (reason !== null) {
    return (
      <p className="text-caption text-muted-foreground" data-testid="inheritance-incidental-cost-closed">
        {inheritanceIncidentalCostClosedNote(reason)}
      </p>
    );
  }
  const cause = asset.acquisitionCause === "gift" ? "증여" : "상속";
  return (
    <div className="space-y-1.5" data-testid="inheritance-incidental-cost">
      <CurrencyInput
        label={`${part === "building" ? "건물 " : burdenedGift ? "증여자 " : ""}${cause} 취득세 등 부대비용 (원)`}
        data-field="inheritanceIncidentalCost"
        value={asset.inheritanceIncidentalCost ?? ""}
        onChange={(v) => onChange({ inheritanceIncidentalCost: v })}
        hint={incidentalHint(asset, cause, part, burdenedGift)}
      />
      <LawArticleModal legalBasis={TRANSFER.INHERITED_INCIDENTAL_COST} label="영 §89①3호" />
    </div>
  );
}
