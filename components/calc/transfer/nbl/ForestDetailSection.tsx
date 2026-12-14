"use client";

import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { InheritanceWithin3YearsNotice } from "./shared/InheritanceWithin3YearsNotice";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export interface ForestDetailSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

export function ForestDetailSection({
  asset,
  onAssetChange,
}: ForestDetailSectionProps) {
  return (
    <div className="space-y-3">
      <SectionHeader
        title="임야 세부 정보"
        description="소득령 §168의9 임야 판정"
        action={<LawArticleModal legalBasis="소득세법 시행령 §168의9" label="§168의9 임야" />}
      />

      <ToggleCard
        tone="sky"
        title="산림경영계획 인가 (시장·군수)"
        checked={asset.nblForestHasPlan}
        onCheckedChange={(v) => onAssetChange({ nblForestHasPlan: v })}
      />

      <ToggleCard
        tone="sky"
        title="공익림 (산림보호구역·채종림·시험림·문화유산 보호구역 등)"
        description="「소득세법 시행령」 §168조의9①1호·3~14호. 이 계산기는 지역을 판정하지 않으니 해당하는 구역인지 아래 설명으로 확인하고 켜세요."
        checked={asset.nblForestIsPublicInterest}
        onCheckedChange={(v) => onAssetChange({ nblForestIsPublicInterest: v })}
      />
      {/* 150자 넘는 설명은 접힘 카드로 둔다(hint-length-policy) — 인쇄 시에는 본문이 자동 노출된다. */}
      <CollapsibleHintCard tone="sky" summary="공익림에 해당하는 임야와 해당하지 않는 임야 (집행기준 104의3-168의9-1·2)">
        <div className="space-y-2">
          <p>「소득세법 시행령」 §168조의9①의 다음 임야가 해당합니다(2호는 아래 별도 칸).</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>1호 — 산림보호구역(산림보호법)·채종림·시험림</li>
            <li>3호 — 사찰림·동유림</li>
            <li>4호 — 공원자연보존지구·공원자연환경지구(자연공원법) 안의 임야</li>
            <li>5호 — 도시공원 안의 임야</li>
            <li>6호 — 문화유산·자연유산 보호구역 안의 임야</li>
            <li>7호 — 전통사찰이 소유한 전통사찰보존지</li>
            <li>8호 — 개발제한구역 안의 임야</li>
            <li>9호 — 군사기지 및 군사시설 보호구역(통제·제한보호구역) 안의 임야</li>
            <li>10호 — 접도구역 안의 임야 · 11호 — 철도보호지구 안의 임야</li>
            <li>12호 — 홍수관리구역 안의 임야 · 13호 — 상수원보호구역 안의 임야</li>
            <li>
              14호 — 그 밖에 재정경제부령으로 정하는 임야(현행 시행규칙에 이를 정한 규정이 없어 해당하는 임야를 확인하지 못했습니다 — 확인
              필요)
            </li>
          </ul>
          <p>
            다음 지역 안의 임야는 해당하지 않습니다: <strong>대공방어협조구역</strong>(군사기지법 §2 9호 — 9호의
            보호구역이 아님) · <strong>하천구역</strong>(12호는 홍수관리구역만) · <strong>수질보전특별대책지역</strong>
            (13호는 상수원보호구역만). 이 지역의 임야는 이 칸을 켜지 마세요.
          </p>
          <p>해당하는 임야인데 이 칸을 켜지 않으면, 재촌 요건을 채우지 못한 임야는 비사업용 토지로 계산됩니다.</p>
        </div>
      </CollapsibleHintCard>

      {/*
        🔴 라벨 정정 (E3-02·U1-01, 2026-09-02 코드리뷰).
        이 토글은 엔진의 `isSpecialForestZone`(「소득세법 시행령」 §168조의9①2호 나목 특수산림사업지구)에
        매핑된다. 종전 라벨 「문화재 보호림」은 실제로는 같은 항 **6호**(문화유산·자연유산 보호구역)라
        위 공익림 토글이 담당하는 사유인데, 2호에 배선되어 있어 도시지역 편입 3년 지역기준을
        잘못 태웠다(사업용 → 비사업용 반전).
      */}
      <ToggleCard
        tone="sky"
        title="특수산림사업지구 안의 임야"
        description="「소득세법 시행령」 §168조의9①2호 나목. 이 사유(및 산림경영계획 인가 시업중)만 도시지역 편입 3년 지역기준의 적용을 받습니다."
        checked={asset.nblForestIsProtected}
        onCheckedChange={(v) => onAssetChange({ nblForestIsProtected: v })}
      />

      <ToggleCard
        tone="sky"
        title="임업후계자·독림가"
        checked={asset.nblForestIsSuccessor}
        onCheckedChange={(v) => onAssetChange({ nblForestIsSuccessor: v })}
      />

      <InheritanceWithin3YearsNotice asset={asset} landLabel="임야" legalBasis={NBL.FOREST_INHERIT_3Y} />

      <div className="rounded-md bg-muted/50 border px-3 py-2 text-xs text-muted-foreground">
        임야는 주민등록 있는 재촌이 필수입니다. 거주 이력 섹션에서 주민등록 체크를 확인하세요.
      </div>
    </div>
  );
}
