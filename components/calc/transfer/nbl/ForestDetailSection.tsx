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
        description="「소득세법 시행령」 §168조의9①1호·3~14호. 어떤 임야가 해당하는지는 아래 목록을 보세요."
        checked={asset.nblForestIsPublicInterest}
        onCheckedChange={(v) => onAssetChange({ nblForestIsPublicInterest: v })}
      />

      {/* 구분이 13개라 토글 설명(150자)에 담을 수 없어 접힘 카드로 둔다(hint-length-policy) — 인쇄 시에는 본문이 자동 노출된다. */}
      <CollapsibleHintCard tone="sky" summary="공익림에 해당하는 임야 — 「소득세법 시행령」 §168조의9① 구분">
        <ul className="list-disc space-y-1 pl-4">
          <li>1호: 「산림보호법」에 따른 산림보호구역, 「산림자원의 조성 및 관리에 관한 법률」에 따른 채종림 또는 시험림</li>
          <li>3호: 사찰림 또는 동유림(洞有林)</li>
          <li>4호: 「자연공원법」에 따른 공원자연보존지구 및 공원자연환경지구 안의 임야</li>
          <li>5호: 「도시공원 및 녹지 등에 관한 법률」에 따른 도시공원 안의 임야</li>
          <li>
            6호: 「문화유산의 보존 및 활용에 관한 법률」 또는 「자연유산의 보존 및 활용에 관한 법률」에 따른 보호구역 안의 임야
          </li>
          <li>7호: 「전통사찰의 보존 및 지원에 관한 법률」에 따라 전통사찰이 소유하고 있는 전통사찰보존지</li>
          <li>8호: 「개발제한구역의 지정 및 관리에 관한 특별조치법」에 따른 개발제한구역 안의 임야</li>
          <li>9호: 「군사기지 및 군사시설 보호법」에 따른 군사기지 및 군사시설 보호구역 안의 임야</li>
          <li>10호: 「도로법」에 따른 접도구역 안의 임야</li>
          <li>11호: 「철도안전법」에 따른 철도보호지구 안의 임야</li>
          <li>12호: 「하천법」에 따른 홍수관리구역 안의 임야</li>
          <li>13호: 「수도법」에 따른 상수원보호구역 안의 임야</li>
          <li>14호: 그 밖에 공익상 필요 또는 산림의 보호육성을 위하여 필요한 임야로서 재정경제부령이 정하는 임야</li>
          <li>
            2호(산림경영계획인가를 받아 시업 중인 임야·특수산림사업지구 안의 임야)는 위 토글이 아니라 「산림경영계획 인가」·「특수산림사업지구」
            칸에 입력합니다. 이 두 사유만 도시지역 편입일부터 3년이 지나면 제외됩니다(보전녹지지역은 도시지역에서 제외).
          </li>
          <li>
            해당하는데 이 칸을 켜지 않으면 재촌 요건을 채우지 못한 임야는 비사업용 토지로 계산됩니다.
          </li>
        </ul>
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
