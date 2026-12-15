"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { MetropolitanAreaField } from "./shared/MetropolitanAreaField";
import { OtherLandStateHistorySection } from "./OtherLandStateHistorySection";
import { nblStateHistoryApplies } from "@/lib/calc/nbl-other-state-history-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { FOOTPRINT_DEFINITION } from "@/lib/calc/footprint-definition-copy";
import { HOUSING_MULTIPLIER_SPLIT_EFFECTIVE_DATE } from "@/lib/tax-engine/non-business-land/urban-area";
import { toOptionalDate } from "@/lib/api/date-coerce";

export interface HousingLandDetailSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
  /** 양도일 `YYYY-MM-DD` — 배율 배지의 시행일 분기(NBL2611-V9-J) */
  transferDate?: string;
}

export function HousingLandDetailSection({
  asset,
  onAssetChange,
  transferDate,
}: HousingLandDetailSectionProps) {
  const metro = asset.nblIsMetropolitanArea;
  // NBL2611-V9-J — 배율은 양도일(2022.1.1.)로 갈린다. 안내 문구도 같은 상수·같은 변환을 쓴다.
  const trnDate = toOptionalDate(transferDate);
  const isPreSplit = trnDate !== undefined && trnDate < HOUSING_MULTIPLIER_SPLIT_EFFECTIVE_DATE;

  return (
    <div className="space-y-3">
      <SectionHeader
        title="주택 부속토지 세부 정보"
        description="소득령 §168의12 주택 부속토지 배율 판정"
        action={<LawArticleModal legalBasis="소득세법 시행령 §168의12" label="§168의12 배율" />}
      />

      {/* 계산 순서 = 표시 순서 — 어떤 건물이 「주택」인지(범위)가 먼저고, 그 정착면적 × 배율(아래)이 뒤다.
          집행기준 104의3-168의12-2~4. 근거: 소득세법 §104의3①5호가 「지방세법」 §106②의 주택부속토지를 가리킨다(KoreanLaw MCP 2026-12-15).
          이 카드는 구분을 판정하지 않는다 — 입력 칸 없음·안내만. */}
      <CollapsibleHintCard tone="sky" summary="주택으로 보는 건물과 보지 않는 건물 (집행기준 104의3-168의12-2~4)">
        <div className="space-y-2">
          <p>이 칸의 「주택」은 「소득세법」 §104의3①5호가 가리키는 「지방세법」 §106②로 정해집니다.</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>무허가 주택은 주택에 포함하고 컨테이너는 주택이 아닙니다(집행기준 104의3-168의12-2).</li>
            <li>1동의 건물이 주거와 주거 외의 용도로 쓰이면 주거용으로 쓰는 부분만 주택으로 보고, 부속토지는 두 용도의 면적비율로 나눕니다(「지방세법」 §106②1호).</li>
            <li>1구의 건물이 주거와 주거 외의 용도로 쓰이면 주거용 면적이 전체의 50% 이상일 때 건물 전체를 주택으로 봅니다(「지방세법」 §106②2호, 집행기준 104의3-168의12-3).</li>
            <li>1구는 소유가 아니라 점유의 독립성으로 나눕니다. 합숙소·기숙사는 방 1개가 1구이고, 다가구주택은 침실·부엌·출입문이 독립되어야 1구입니다(집행기준 104의3-168의12-4).</li>
          </ul>
          <p>
            다만 「지방세법」 §106②2호의2(2022.1.1. 시행)는 허가·사용승인 없이 주거용으로 쓰는 면적이 건축물 전체의 50% 이상이면 건축물 전체를 주택으로 보지 않고 그 부속토지를 종합합산 토지로 봅니다.
            양도소득세의 비사업용 토지 판정에도 이 기준이 그대로 적용되는지는 확인 필요입니다.
          </p>
          <p>토지 자산으로 입력하는 이 카드는 위 구분을 판정하지 않습니다. 겸용주택이면 「겸용주택」 자산의 「건물의 구분」 칸에서 1동·1구를 고르고, 무허가 건물이면 주택으로 보는 부분을 직접 가려 아래 칸에 입력하세요 — 확인 필요.</p>
        </div>
      </CollapsibleHintCard>

      <MetropolitanAreaField asset={asset} onAssetChange={onAssetChange} transferDate={transferDate} />

      <FieldCard
        field="nblHousingFootprint"
        label="주택 정착면적"
        unit="㎡"
        hint={`법 §104조의3①5호 「주택이 정착된 면적」 — ${FOOTPRINT_DEFINITION} 이 면적 × 배율을 초과하는 부속토지가 비사업용으로 판정됩니다.`}
      >
        <DecimalInput
          value={asset.nblHousingFootprint}
          onChange={(v) => onAssetChange({ nblHousingFootprint: v })}
        />
      </FieldCard>

      {metro && metro !== "unknown" && (
        <div className="rounded-md bg-blue-50 border border-blue-200 dark:bg-blue-950/30 dark:border-blue-800 px-3 py-2 text-sm text-blue-700 dark:text-blue-300">
          {isPreSplit
            ? "2022.1.1. 전 양도분(종전 규정): 수도권 여부와 무관하게 도시지역 일률 5배, 도시지역 외 10배."
            : metro === "yes"
              ? "수도권: 주거·상업·공업지역 3배, 녹지·기타 도시지역 5배, 도시지역 외 10배."
              : "비수도권: 도시지역 5배, 도시지역 외 10배."}
        </div>
      )}

      {/* E3-③ A — 소유기간 중 주택 신축·멸실 이력(질문 → 사건 행 → 미리보기). 계산 순서(정착면적·배율 → 기간 → 유예)대로 정착면적·배율 안내 뒤, 유예 섹션 앞에 둔다.
          마운트 조건 = ④⑧과 같은 지목 축 단일 술어(`nblStateHistoryApplies`) — 배율 이내 여부는 조건이 아니다(런타임 분기 — 엔진이 가른다). */}
      {nblStateHistoryApplies(asset) && <OtherLandStateHistorySection variant="housing" asset={asset} onAssetChange={onAssetChange} transferDate={transferDate} />}
    </div>
  );
}
