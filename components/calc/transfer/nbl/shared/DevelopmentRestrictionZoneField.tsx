"use client";

/**
 * 「개발제한구역 안의 토지」 — 도시지역 판정의 두 번째 축.
 *
 * 영 §168의8④(농지)·§168의10④(목장)는 법 §104의3①1호나목·3호가목의 「도시지역」에서 **녹지지역 및 개발제한구역**을 제외한다.
 * 녹지지역은 용도지역 선택으로 가려지지만 개발제한구역은 용도구역이라 용도지역에 없다 — 이 칸이 없으면 주거·상업·공업지역과 겹친 토지가
 * 도시지역으로 판정된다. 임야는 영 §168의14③1의2호 단서(직계존속 8년 자경 후 상속·증여 의제)에서만 같은 제외를 쓴다.
 *
 * 보이는 조합은 엔진 술어(`consumesDevelopmentRestrictionZone`) 한 곳이 정한다 — ⑤ 렌더 · ④ 전송 · ⑧ 검증 · ⑭ 매퍼가 같은 술어를 읽는다.
 * 값은 지목·용도지역을 바꿔도 지우지 않는다(`useEffect`로 store를 고치지 않는다). 안 보이는 조합의 저장값은 ④가 false로 덮는다.
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DevelopmentRestrictionZoneLookup } from "./DevelopmentRestrictionZoneLookup";
import { getLandCategoryGroup } from "@/lib/tax-engine/non-business-land/land-category";
import type { LandType } from "@/lib/tax-engine/non-business-land/types";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export interface DevelopmentRestrictionZoneFieldProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

/** 지목에 맞는 근거 조문 — 농지 §168의8④ · 목장 §168의10④ · 임야(③1의2호 선언 시) §168의14③1의2호 단서. */
function lawBadgeOf(landType: AssetForm["nblLandType"]): { legalBasis: string; label: string } {
  const group = getLandCategoryGroup((landType ?? "") as LandType);
  if (group === "pasture") return { legalBasis: "소득세법 시행령 §168의10", label: "§168의10④" };
  if (group === "forest") return { legalBasis: "소득세법 시행령 §168의14", label: "§168의14③1의2호" };
  return { legalBasis: "소득세법 시행령 §168의8", label: "§168의8④" };
}

export function DevelopmentRestrictionZoneField({ asset, onAssetChange }: DevelopmentRestrictionZoneFieldProps) {
  const law = lawBadgeOf(asset.nblLandType);
  return (
    <div>
      <ToggleCard
        tone="rose"
        title="개발제한구역 안의 토지"
        description="토지이용계획확인원에 「개발제한구역」이 있으면 켜세요. 켜면 용도지역이 주거·상업·공업지역이어도 도시지역으로 보지 않습니다. 켜지 않으면 개발제한구역이 아닌 것으로 판정합니다."
        trailing={<LawArticleModal legalBasis={law.legalBasis} label={law.label} />}
        checked={asset.nblIsDevelopmentRestrictionZone === true}
        onCheckedChange={(v) => onAssetChange({ nblIsDevelopmentRestrictionZone: v })}
      />
      <DevelopmentRestrictionZoneLookup pnu={asset.addressPnu} jibun={asset.addressJibun} />
    </div>
  );
}
