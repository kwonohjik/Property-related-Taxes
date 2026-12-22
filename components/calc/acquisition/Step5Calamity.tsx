"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isLuxuryReductionExcluded } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import { calamityFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { calamityLossPreview } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { isReplacementAlsoOn } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { otherReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_VETERAN_CALAMITY } from "@/lib/tax-engine/legal-codes";
import type { CalamityBereavedRelation } from "@/lib/tax-engine/types/acquisition-veteran-calamity.types";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

/**
 * Step 5 보조: 천재지변 등 피해 취득세 면제 — 지방세특례제한법 §92①(복구·대체취득)·§92⑤(유족 상속)
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-veteran-calamity-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-veteran-calamity-era.ts`. 카드는 `calamityFlags().visible`일 때만 렌더한다(Step5 호출부).
 * 입력 순서 = 엔진 판정 순서(①: 멸실일 → 종전·새 연면적 → 건축물분 / ⑤: 관계 → 사망 확인).
 */
export function Step5Calamity({ form, set }: Props) {
  const f = useMemo(() => calamityFlags(form), [form]);
  // 지특법 §177 제외 — 엔진과 같은 술어(2023.3.14. 이후 취득 별장은 제외 아님 · §20 취득일 기준, 물건 유형 무관)
  const luxuryExcluded = useMemo(
    () => isLuxuryReductionExcluded({ isLuxuryProperty: form.isLuxuryProperty, luxuryType: form.luxuryType }, formAcquisitionDateAnyProperty(form) ?? undefined),
    [form],
  );
  const preview = useMemo(() => calamityLossPreview(form), [form]);
  const others = useMemo(() => {
    const names = otherReductionNames(form, { withUrbanRedev: true });
    if (veteranLoanFlags(form).on) names.push("국가유공자 대부금");
    return names;
  }, [form]);
  const bereavedPath = f.path === "bereaved";

  return (
    <ToggleCard
      tone="violet"
      data-testid="calamity-card"
      title="천재지변 등 피해 감면 (지방세특례제한법 §92)"
      description={bereavedPath
        ? "특별재난지역 선포 재난으로 사망한 사람 소유 부동산을 부모·배우자·자녀가 상속으로 취득 — 전액 면제 · 최소납부 제외 · 2024.1.1. 이후 상속개시"
        : "천재지변·그 밖의 불가항력으로 멸실·파손된 건축물을 2년 이내에 복구·대체취득 — 연면적 초과분만 과세 · 최소납부 제외"}
      checked={form.isCalamityReduction}
      onCheckedChange={(v) => set("isCalamityReduction", v)}
      trailing={
        <TaxHelp
          title="천재지변 등 피해 취득세 면제 (지특법 §92)"
          summary="천재지변·불가항력으로 멸실·파손된 건축물을 2년 이내에 복구·대체취득하면 면제하되 연면적 초과분은 과세. 특별재난지역 사망자의 유족이 상속받는 경우는 전액 면제."
          details={`## ① 복구·대체취득 (§92①)
- 천재지변, 그 밖의 불가항력으로 **멸실 또는 파손된 건축물**을 그 멸실일 또는 파손일부터 **2년 이내**에 건축·대체취득
- 새로 취득한 건축물의 **연면적이 종전을 초과**하면 그 초과부분에는 취득세를 부과합니다
- 토지(부속토지 포함)는 「건축물」이 아니라 면제 대상에서 제외하고 과세합니다 — 매매 계열은 과세표준 중 건축물분을 입력합니다
- 신축·증축·개축은 과세표준(공사비) 전체를 건축물분으로 봅니다
- 화재는 원인이 지진·풍수해·낙뢰 수준의 불가항력일 때만 해당합니다(대법원 2016두50044 — 전기적 요인 화재 불인정)

## ⑤ 유족 상속 (2024.1.1.~)
- 「재난 및 안전관리 기본법」 §60의 특별재난지역 선포와 관련된 재난으로 사망한 사람 소유 부동산을 사망자의 부모·배우자·자녀가 상속으로 취득 — 전액 면제

## 최소납부 · 부가세
- §177의2 최소납부 100분의 85는 적용하지 않습니다 · 감면분 농어촌특별세는 비과세 · 지방교육세·농특세 6호는 초과분으로 다시 계산

## 범위 밖
- 선박·자동차·기계장비·항공기의 천재지변 피해 감면과 건축물 개수(간주취득)는 이 계산기가 다루지 않습니다`}
          legalBasis={[ACQUISITION_VETERAN_CALAMITY.SECTION_92_1, ACQUISITION_VETERAN_CALAMITY.SECTION_92_5, ACQUISITION_VETERAN_CALAMITY.MIN_TAX_EXCLUDED_177_2]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="calamity-out-of-range" className={warnBannerCls}>
            {f.regime.outOfRange
              ? "취득일이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(구 지방세법 — 확인 필요)."
              : "§92⑤(사망자·유족 면제)는 2024.1.1. 이후 상속개시일 취득분부터 적용합니다 — 이 상속개시일은 해당하지 않아 감면하지 않습니다."}
          </div>
        )}

        {f.lossDate && (
          <div data-testid="calamity-loss-date">
            <label className={labelCls}>멸실일 또는 파손일</label>
            <DateInput value={form.calamityLossDate} onChange={(v) => set("calamityLossDate", v)} />
            <p className={hintCls}>
              그날부터 2년 이내에 복구·대체취득해야 합니다 — 사실상 피해가 발생한 날을 입력하세요.
              원인 범위: {f.regime.causeHint}. 화재는 원인이 지진·풍수해·낙뢰 수준의 불가항력일 때만 해당합니다(대법원 2016두50044 — 전기적 요인 화재 불인정)
            </p>
            {preview && <p data-testid="calamity-loss-preview" className="text-xs mt-1">{preview}</p>}
          </div>
        )}

        {f.floorAreas && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-testid="calamity-old-area">
              <label className={labelCls}>종전 건축물 연면적</label>
              <DecimalInput value={form.calamityOldFloorArea} onChange={(v) => set("calamityOldFloorArea", v)} unit="㎡" data-testid="calamity-old-area-input" />
            </div>
            <div data-testid="calamity-new-area">
              <label className={labelCls}>새로 취득한 건축물 연면적</label>
              <DecimalInput value={form.calamityNewFloorArea} onChange={(v) => set("calamityNewFloorArea", v)} unit="㎡" data-testid="calamity-new-area-input" />
              <p className={hintCls}>종전보다 넓으면 넓어진 비율만큼 과세합니다</p>
            </div>
          </div>
        )}

        {f.buildingValue && (
          <CurrencyInput
            label="과세표준 중 건축물분 (원)"
            value={form.calamityBuildingValue}
            onChange={(v) => set("calamityBuildingValue", v)}
            hint="토지(부속토지 포함)는 감면 대상이 아닙니다 — 토지가 없으면 과세표준 전액을 입력하세요"
            data-testid="calamity-building-value"
          />
        )}
        {f.on && f.path === "building" && f.buildCause && (
          <p data-testid="calamity-build-cause-note" className="text-xs text-muted-foreground">
            신축·증축·개축은 과세표준(공사비) 전체를 건축물분으로 봅니다 — 건축물분 입력이 필요 없습니다
          </p>
        )}

        {f.bereaved && (
          <>
            <div data-testid="calamity-relation">
              <p className={labelCls}>사망자와 상속인의 관계</p>
              <RadioCardGroup<"" | CalamityBereavedRelation>
                name="calamityBereavedRelation"
                tone="violet"
                layout="inline"
                value={form.calamityBereavedRelation}
                onChange={(v) => set("calamityBereavedRelation", v)}
                options={[
                  { value: "parent", label: "부모", testId: "calamity-relation-parent" },
                  { value: "spouse", label: "배우자", testId: "calamity-relation-spouse" },
                  { value: "child", label: "자녀", testId: "calamity-relation-child" },
                  { value: "other", label: "그 밖", description: "유족이 아니면 감면하지 않습니다", testId: "calamity-relation-other" },
                ]}
              />
            </div>
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="calamity-death-confirmed"
              title="특별재난지역 선포 재난으로 사망한 사람 소유 부동산을 상속"
              description="「재난 및 안전관리 기본법」 §60 특별재난지역 선포와 관련된 재난으로 사망한 사람의 부동산입니다 — 사망일은 위 취득 정보의 상속개시일을 씁니다. 선택하지 않으면 감면하지 않습니다"
              checked={form.calamityDeathConfirmed}
              onCheckedChange={(v) => set("calamityDeathConfirmed", v)}
            />
          </>
        )}

        {f.visible && luxuryExcluded && (
          <p className="text-xs text-muted-foreground">고급주택·골프장 등 사치성 재산은 감면 대상이 아닙니다 — 1단계에서 「해당 없음」으로 바꿀 수 있습니다</p>
        )}

        {isReplacementAlsoOn(form) && (
          <div data-testid="calamity-replacement-banner" className={warnBannerCls}>
            토지수용 등 대체취득(§73)과 §92가 함께 켜져 있습니다 — 두 감면 중 감면세액이 큰 1건만 적용됩니다(지방세특례제한법 §180 단서).
          </div>
        )}
        {others.length > 0 && (
          <div data-testid="calamity-stack-banner" className={warnBannerCls}>
            {others.join("·")} 감면도 함께 켜져 있습니다 — §92 면제 뒤 남은 초과분 세액에 다른 감면 1건을 적용합니다(§180 단서).
          </div>
        )}
      </div>
    </ToggleCard>
  );
}
