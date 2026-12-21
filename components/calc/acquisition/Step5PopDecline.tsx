"use client";

import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { popDeclineFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { popDeclineAreaLine } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_REGIONAL } from "@/lib/tax-engine/legal-codes";
import type { PopDeclineHousehold } from "@/lib/tax-engine/types/acquisition-regional-housing.types";
import { ManualRegionField, OrdinanceBlock, StackBanner, YesNoField, hintCls } from "./Step5LocalParts";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "인구감소지역 주택";

/**
 * Step 5 보조: 인구감소지역 주택 취득세 25% 경감 — 지방세특례제한법 §75의5④~⑥ · 같은 법 시행령 §35의6③④
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-local-reduction-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-regional-housing-era.ts`. 카드는 `popDeclineFlags().visible`일 때만 렌더한다(Step5 호출부).
 * 입력 순서 = 엔진 판정 순서(소재지 → 조정대상지역 → 세대 → 같은 시·군·구 → 조례).
 */
export function Step5PopDecline({ form, set }: Props) {
  const f = useMemo(() => popDeclineFlags(form), [form]);
  const areaLine = useMemo(() => popDeclineAreaLine(form, f.acquisitionDate, f.regime), [form, f.acquisitionDate, f.regime]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);

  return (
    <ToggleCard
      tone="violet"
      data-testid="pop-decline-card"
      title="인구감소지역 주택 감면 (지방세특례제한법 §75의5④)"
      description="인구감소지역·인구감소관심지역 주택을 유상 취득하거나 신축 — 취득세 25% 경감(75만원 한도) · 2028.12.31.까지 취득분"
      checked={form.isPopDeclineReduction}
      onCheckedChange={(v) => set("isPopDeclineReduction", v)}
      trailing={
        <TaxHelp
          title="인구감소지역 주택 취득세 경감 (지특법 §75의5④~⑥)"
          summary="무주택자 또는 1가구 1주택자가 인구감소지역·관심지역의 일정 가액 이하 주택을 유상거래로 취득하거나 신축하면 취득세의 25%를 경감하되 75만원을 한도로 합니다."
          details={`## 요건 (§75의5④ · 시행령 §35의6③④)
- 취득자: **무주택자** 또는 **1가구 1주택**(부속토지만·조합원입주권·주택분양권도 주택으로 봅니다) 소유자
- 지역: 인구감소지역 · 인구감소관심지역(2026.1.1. 이후) — 수도권·광역시(군 제외)는 제외하되 접경지역 인구감소지역은 대상
- 취득: **유상거래(부담부증여 제외)** 또는 **신축** — 신축은 2026.1.1. 이후 취득분부터. 증축·개축은 문언에 없어 대상으로 보지 않고 계산합니다(확인 필요)
- 가액: 취득 당시가액 3억원 이하 (수도권을 제외한 인구감소지역은 2026.1.1. 이후 12억원 이하)
- 2026.1.1. 이후 취득은 **조정대상지역** 주택 제외, 기존 1주택이 **같은 시·군·구**에 있으면 제외

## 한도 · 조례 (§75의5⑤)
- 경감액이 75만원을 넘으면 75만원 한도
- 조례로 25% 범위에서 추가 경감 가능 — 합산 150만원 한도(공동명의는 지분율을 곱한 한도로 계산 · 확인 필요)
- 2025년 취득분(③)은 유상거래·인구감소지역만 대상이고 한도가 없습니다

## 추징 (§75의5⑥)
취득일부터 3년 이내에 매각·증여하면 경감된 취득세를 추징합니다 — 계산 입력은 없고 결과 화면에 알려 드립니다.`}
          legalBasis={[ACQUISITION_REGIONAL.SECTION_75_5_4, ACQUISITION_REGIONAL.SECTION_75_5_5, ACQUISITION_REGIONAL.SECTION_75_5_6, ACQUISITION_REGIONAL.DECREE_35_6_3, ACQUISITION_REGIONAL.DECREE_35_6_4]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="pop-decline-out-of-range" className={warnBannerCls}>
            {f.regime.outOfRange === "before_start"
              ? "취득일이 2025.1.1. 전입니다 — 이 감면은 2025.1.1. 이후 납세의무가 성립하는 경우부터 적용하므로 감면하지 않습니다."
              : "취득일이 감면 기한(2028.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.on && <ManualRegionField testId="pop-decline" form={form} onChange={(v) => set("regionCodeManual", v)} />}
        <p data-testid="pop-decline-area-line" className="text-xs">소재지: {areaLine}</p>
        {f.on && form.isRegulatedArea && f.regime.clause4 && (
          <div data-testid="pop-decline-regulated-banner" className={warnBannerCls}>
            3단계 「조정대상지역」이 켜져 있습니다 — 2026.1.1. 이후 취득분은 조정대상지역 주택이 대상이 아니라 감면하지 않습니다(시행령 §35의6④).
          </div>
        )}
        {f.on && (
          <>
            <div data-testid="pop-decline-household">
              <p className={labelCls}>세대 구분 (시행령 §35의6③)</p>
              <RadioCardGroup<"" | PopDeclineHousehold>
                name="popDeclineHousehold"
                tone="violet"
                layout="stack"
                columns={3}
                value={form.popDeclineHousehold}
                onChange={(v) => set("popDeclineHousehold", v)}
                options={[
                  { value: "no_house", label: "무주택", description: "취득일 현재 세대가 국내에 주택이 없음", testId: "pop-decline-household-no_house" },
                  { value: "one_house", label: "1가구 1주택", description: "부속토지만·조합원입주권·분양권도 주택으로 봅니다", testId: "pop-decline-household-one_house" },
                  { value: "other", label: "그 밖", description: "2주택 이상 등 — 감면하지 않습니다", testId: "pop-decline-household-other" },
                ]}
              />
            </div>
            {f.existingSame && (
              <YesNoField
                label="기존 1주택이 취득 주택과 같은 시·군·구에 있음"
                name="popDeclineExistingSameSigungu"
                testId="pop-decline-existing-same"
                value={form.popDeclineExistingSameSigungu}
                onChange={(v) => set("popDeclineExistingSameSigungu", v)}
                hint="같은 시·군·구에 있으면 감면하지 않습니다 (시행령 §35의6④)"
              />
            )}
            <OrdinanceBlock
              testId="pop-decline"
              clause="지방세특례제한법 §75의5⑤"
              on={form.popDeclineOrdinanceOn}
              rate={form.popDeclineOrdinanceRate}
              onToggle={(v) => set("popDeclineOrdinanceOn", v)}
              onRate={(v) => set("popDeclineOrdinanceRate", v)}
            />
          </>
        )}
        <p className={hintCls}>취득 당시가액 요건은 공동명의면 전체 주택 가액으로 판정합니다(조심 2025지2487 유추 · 확인 필요)</p>
        <StackBanner testId="pop-decline-stack-banner" others={others} />
        <div className={warnBannerCls}>
          <strong>추징 주의사항</strong><br />
          취득일부터 3년 이내에 해당 주택을 매각·증여하면 경감된 취득세가 추징됩니다 (§75의5⑥).
        </div>
      </div>
    </ToggleCard>
  );
}
