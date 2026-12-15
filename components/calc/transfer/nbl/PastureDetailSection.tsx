"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BusinessUsePeriodsInput } from "./shared/BusinessUsePeriodsInput";
import { InheritanceWithin3YearsNotice } from "./shared/InheritanceWithin3YearsNotice";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { livestockCountUnit, livestockStandardSummary } from "@/lib/tax-engine/livestock-standard-area";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export interface PastureDetailSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

// 소득세법 시행령 별표 1의3 9개 구분 (사업종류 포함). 비고: 말·노새·당나귀=한우 사육 / 친칠라=토끼 / 개=돼지 / 여우=밍크.
const LIVESTOCK_OPTIONS = [
  { value: "hanwoo_breeding", label: "한우·육우 사육 (말·노새·당나귀 포함)" },
  { value: "hanwoo_fattening", label: "한우·육우 비육" },
  { value: "dairy", label: "유우(젖소)" },
  { value: "sheep", label: "양" },
  { value: "deer", label: "사슴" },
  { value: "rabbit", label: "토끼 (친칠라 포함)" },
  { value: "pig", label: "돼지 (개 포함)" },
  { value: "poultry", label: "가금" },
  { value: "mink", label: "밍크 (여우 포함)" },
] as const;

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

      <FieldCard label="축종">
        <Select
          value={asset.nblPastureLivestockType ?? ""}
          onValueChange={(v) => v && onAssetChange({ nblPastureLivestockType: v })}
        >
          <SelectTrigger>
            <SelectValue>
              {LIVESTOCK_OPTIONS.find((o) => o.value === asset.nblPastureLivestockType)?.label ?? "선택 안 함"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {LIVESTOCK_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldCard>

      {/*
        E2-08 (2026-09-02 코드리뷰) — 별표 1의3 제2호는 가축두수 산정방법 3가지 중
        **납세자가 선택**하도록 정하는데 그것이 안내되지 않았다. 두수는 기준면적에 선형으로
        곱해지므로(§168의10③) 입력 오류가 곧바로 비사업용 면적비에 반영된다 — 한우 30두를
        10두로 넣으면 기준면적 한도가 3분의 1로 줄어 초과분이 통째로 중과 대상이 된다.
      */}
      <FieldCard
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
        {/*
          E2-06 · U1-05 (2026-09-02 코드리뷰) — 종전 마지막 문장은 「위 「기준면적」을 직접
          입력하면 이 선택은 쓰이지 않습니다」였다. **그 입력 필드는 화면에도 AssetForm에도
          없다**(엔진의 `pasture.standardArea` 최우선 경로는 `buildPasture`가 매핑하지 않아
          프로덕션에서 항상 undefined). 사용자가 찾을 수 없는 필드를 안내하던 문장이라 제거하고,
          실제 산출 경로를 밝힌다. 직접입력 필드 신설은 `docs/00-pm/nbl-gaps/gap-3c.plan.md`의
          (E-3)로 이미 deferred 기록돼 있다.
        */}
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
