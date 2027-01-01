"use client";

import { useMemo } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { unsoldAptCheckLines } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_REGIONAL } from "@/lib/tax-engine/legal-codes";
import { ManualRegionField, OrdinanceBlock, StackBanner, hintCls } from "./Step5LocalParts";
import { warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "지방 미분양 아파트";

/**
 * Step 5 보조: 지방 준공 후 미분양 아파트 취득세 25% 경감 — 지방세특례제한법 §33의3④⑤
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-local-reduction-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-regional-housing-era.ts`(취득일 2025.12.31.~2027.12.31.).
 * 입력 순서 = 엔진 판정 순서(아파트 → 미분양 확인 → 최초 직접 취득 → 입주 1년 미만 → 수도권 외·면적·가액 대조 → 조례).
 */
export function Step5UnsoldApt({ form, set }: Props) {
  const f = useMemo(() => unsoldAptFlags(form), [form]);
  const lines = useMemo(() => unsoldAptCheckLines(form), [form]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);

  return (
    <ToggleCard
      tone="violet"
      data-testid="unsold-apt-card"
      title="지방 미분양 아파트 감면 (지방세특례제한법 §33의3④)"
      description="수도권 외 지역의 준공 후 미분양 아파트를 사업주체로부터 최초로 유상 취득 — 취득세 25% 경감 · 전용 85㎡ 이하 · 가액 6억원 이하 · 2027.12.31.까지 취득분"
      checked={form.isUnsoldAptReduction}
      onCheckedChange={(v) => set("isUnsoldAptReduction", v)}
      trailing={
        <TaxHelp
          title="지방 준공 후 미분양 아파트 취득세 경감 (지특법 §33의3④⑤)"
          summary="수도권 외 지역에서 사용검사·사용승인 후 분양되지 않은 아파트를 사업주체로부터 최초로 유상거래로 취득하면 취득세의 25%를 경감합니다."
          details={`## 요건 (§33의3④)
- 사업주체가 사용검사 또는 사용승인(임시사용승인 포함)을 받은 후 **분양되지 아니한 아파트**
- **사업주체로부터 최초로 유상거래(부담부증여 제외)** 로 취득(법인·단체 취득 제외) — 분양권을 승계한 뒤 잔금을 치른 취득은 최초 분양이 아니라는 심판례(조심 2009지0852)가 있습니다
- **실제 입주한 기간이 1년 미만**인 아파트(임차인이 입주한 기간은 제외)
- **수도권 외**의 지역에 있을 것
- **전용면적 85㎡ 이하**이고 취득 당시의 가액 **6억원 이하**
- 취득일 2025.12.31.부터 2027.12.31.까지

## 조례 (§33의3⑤)
조례로 25% 범위에서 추가 경감할 수 있습니다 — 합산 한도는 없습니다.

## 추징
**2027.1.1. 이후 취득분**은 취득일부터 3년 이내에 매각·증여하면 경감된 취득세를 추징합니다 (§33의3⑥). 2026년까지 취득분에는 추징 규정이 없습니다.`}
          legalBasis={[ACQUISITION_REGIONAL.SECTION_33_3_4, ACQUISITION_REGIONAL.SECTION_33_3_5, ACQUISITION_REGIONAL.SECTION_33_3_6]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="unsold-apt-out-of-range" className={warnBannerCls}>
            {f.range === "before_start"
              ? "취득일이 2025.12.31. 전입니다 — 이 감면은 2025.12.31. 이후 납세의무가 성립하는 경우부터 적용하므로 감면하지 않습니다."
              : "취득일이 감면 기한(2027.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.on && (
          <>
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="unsold-apt-is-apartment"
              title="취득하는 주택이 아파트"
              description="「주택법」상 아파트입니다 — 선택하지 않으면 감면하지 않습니다"
              checked={form.unsoldAptIsApartment}
              onCheckedChange={(v) => set("unsoldAptIsApartment", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="unsold-apt-confirmed"
              title="사용검사·사용승인 후 분양되지 않은 아파트"
              description="사업주체가 사용검사 또는 사용승인(임시사용승인 포함)을 받은 뒤에도 분양되지 않았습니다 — 선택하지 않으면 감면하지 않습니다"
              checked={form.unsoldAptConfirmed}
              onCheckedChange={(v) => set("unsoldAptConfirmed", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="unsold-apt-first-from-builder"
              title="사업주체로부터 최초로 유상거래로 직접 취득"
              description="분양권을 승계받아 잔금을 치른 취득은 최초 분양으로 보지 않은 심판례가 있습니다(조심 2009지0852) — 선택하지 않으면 감면하지 않습니다"
              checked={form.unsoldAptFirstFromBuilder}
              onCheckedChange={(v) => set("unsoldAptFirstFromBuilder", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="unsold-apt-occupied-under-year"
              title="실제 입주한 기간이 1년 미만"
              description="임차인이 입주한 기간은 제외합니다 — 선택하지 않으면 감면하지 않습니다"
              checked={form.unsoldAptOccupiedUnderYear}
              onCheckedChange={(v) => set("unsoldAptOccupiedUnderYear", v)}
            />
            <ManualRegionField testId="unsold-apt" form={form} onChange={(v) => set("regionCodeManual", v)} />
            <div data-testid="unsold-apt-check-lines" className="space-y-0.5">
              {lines.map((l, i) => <p key={i} className="text-xs">{l}</p>)}
            </div>
            <OrdinanceBlock
              testId="unsold-apt"
              clause="지방세특례제한법 §33의3⑤"
              on={form.unsoldAptOrdinanceOn}
              rate={form.unsoldAptOrdinanceRate}
              onToggle={(v) => set("unsoldAptOrdinanceOn", v)}
              onRate={(v) => set("unsoldAptOrdinanceRate", v)}
            />
          </>
        )}
        <p className={hintCls}>취득 당시의 가액 요건은 공동명의면 전체 주택 가액으로 판정합니다(조심 2025지2487 유추 · 확인 필요)</p>
        <StackBanner testId="unsold-apt-stack-banner" others={others} />
      </div>
    </ToggleCard>
  );
}
