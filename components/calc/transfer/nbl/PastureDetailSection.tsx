"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { LivestockTypeSelect } from "./LivestockTypeSelect";
import { PastureExtraLivestockRows } from "./PastureExtraLivestockRows";
import { BusinessUsePeriodsInput } from "./shared/BusinessUsePeriodsInput";
import { InheritanceWithin3YearsNotice } from "./shared/InheritanceWithin3YearsNotice";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { livestockCountUnit, livestockStandardSummary } from "@/lib/tax-engine/livestock-standard-area";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export interface PastureDetailSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

export function PastureDetailSection({
  asset,
  onAssetChange,
}: PastureDetailSectionProps) {
  return (
    <div className="space-y-3">
      <SectionHeader
        title="목장용지 세부 정보"
        description="소득령 §168의10 목장용지 판정"
        action={<LawArticleModal legalBasis="소득세법 시행령 §168의10" label="§168의10 목장용지" />}
      />

      <ToggleCard
        tone="sky"
        title="축산업 영위"
        checked={asset.nblPastureIsLivestockOperator}
        onCheckedChange={(v) => onAssetChange({ nblPastureIsLivestockOperator: v })}
      />

      <ToggleCard
        data-testid="nbl-pasture-count-unavailable"
        tone="amber"
        title="가축두수를 산정할 수 없음"
        description="별표 1의3 제2호의 산정방법 3가지를 모두 쓸 수 없을 때만 켜세요(예: 최근 6과세기간에 축산업을 영위한 과세기간이 부족함). 면적기준을 적용하지 않고 «확인 필요»로 표시합니다."
        checked={asset.nblPastureCountUnavailable}
        onCheckedChange={(v) => onAssetChange({ nblPastureCountUnavailable: v })}
      />

      {!asset.nblPastureCountUnavailable && (
        <>
          <FieldCard field="nblPastureLivestockType" label="축종">
            <LivestockTypeSelect value={asset.nblPastureLivestockType ?? ""} onChange={(v) => onAssetChange({ nblPastureLivestockType: v })} />
          </FieldCard>

          {/*
            E2-08 (2026-09-02 코드리뷰) — 별표 1의3 제2호는 가축두수 산정방법 3가지 중
            **납세자가 선택**하도록 정하는데 그것이 안내되지 않았다. 두수는 기준면적에 선형으로
            곱해지므로(§168의10③) 입력 오류가 곧바로 비사업용 면적비에 반영된다 — 한우 30두를
            10두로 넣으면 기준면적 한도가 3분의 1로 줄어 초과분이 통째로 중과 대상이 된다.
          */}
          <FieldCard
            field="nblPastureLivestockCount"
            label="사육 두수"
            unit={livestockCountUnit(asset.nblPastureLivestockType ?? "")}
            hint={
              livestockStandardSummary(asset.nblPastureLivestockType ?? "")
                ? `산정방법 3가지 중 납세자가 선택합니다. 별표 1의3 기준: ${livestockStandardSummary(asset.nblPastureLivestockType ?? "")}`
                : "산정방법 3가지 중 납세자가 선택합니다."
            }
          >
            <DecimalInput
              value={asset.nblPastureLivestockCount}
              onChange={(v) => onAssetChange({ nblPastureLivestockCount: v })}
            />
          </FieldCard>
          {/* 조문 열거는 접힘으로 강등한다 — 요약 한 줄만 남기고, 인쇄 시에는 본문이 자동
              노출되므로 법적 설명이 PDF에서 사라지지 않는다(print-only-css-toggle). */}
          <CollapsibleHintCard
            tone="sky"
            summary="사육 두수 산정방법 3가지 — 「소득세법 시행령」 [별표 1의3] 제2호"
          >
            <ol className="list-decimal space-y-1 pl-4">
              <li>최근 6과세기간(양도일이 속한 기간 포함) 중 선택한 축산업 영위 3과세기간의 최고사육두수 평균</li>
              <li>최근 4과세기간 중 축산업 영위 2과세기간의 최고사육두수 평균</li>
              <li>영위기간이 2년 이하이면 영위한 과세기간의 최고사육두수 평균</li>
            </ol>
          </CollapsibleHintCard>

          <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3 space-y-2 dark:bg-sky-950/40">
            <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">보유 시설 (해당하는 것을 모두 선택)</p>
            {/* 기준면적은 별표 1의3 산식으로만 정한다(영 §168의10③) — 직접 입력 칸은 두지 않는다(계획서 nbl-unapproved-building-and-pasture-area.plan.md Q-3). */}
            <p className="text-caption text-sky-800 dark:text-sky-200">
              별표1의3의 4개 열은 <b>항목별 인정 한도</b>입니다 — 없는 시설의 몫은 기준면적에 더하지
              않습니다. 축사는 축산업의 전제이므로 항상 포함됩니다. 기준면적은 축종·두수·보유시설로
              자동 산출됩니다.
            </p>
            <ToggleCard
              variant="chip"
              tone="sky"
              title="부대시설"
              checked={asset.nblPastureHasFacility}
              onCheckedChange={(v) => onAssetChange({ nblPastureHasFacility: v })}
            />
            <ToggleCard
              variant="chip"
              tone="emerald"
              title="초지 (방목)"
              checked={asset.nblPastureHasGrassland}
              onCheckedChange={(v) => onAssetChange({ nblPastureHasGrassland: v })}
            />
            <ToggleCard
              variant="chip"
              tone="amber"
              title="사료포 (사료 재배)"
              checked={asset.nblPastureHasFodder}
              onCheckedChange={(v) => onAssetChange({ nblPastureHasFodder: v })}
            />
          </div>

          <PastureExtraLivestockRows asset={asset} onAssetChange={onAssetChange} />
        </>
      )}

      <InheritanceWithin3YearsNotice asset={asset} landLabel="목장용지" legalBasis={NBL.PASTURE_INHERIT_3Y} />

      <ToggleCard
        tone="sky"
        title="사회복지법인·학교·종교·정당 직접 사용"
        checked={asset.nblPastureIsSpecialOrgUse}
        onCheckedChange={(v) => onAssetChange({ nblPastureIsSpecialOrgUse: v })}
      />

      <FieldCard label="축산 사육기간">
        <BusinessUsePeriodsInput
          periods={asset.nblPastureLivestockPeriods}
          onChange={(periods) => onAssetChange({ nblPastureLivestockPeriods: periods })}
          label="축산 사육기간"
          fieldPrefix="nblPastureLivestockPeriods"
        />
      </FieldCard>
    </div>
  );
}
