"use client";

import { useMemo } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ruralAreaLine } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_REGIONAL } from "@/lib/tax-engine/legal-codes";
import { StackBanner, YesNoField, hintCls } from "./Step5LocalParts";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "농어촌 주택개량";

/**
 * Step 5 보조: 농어촌 주택개량 취득세 감면 — 지방세특례제한법 §16 · 같은 법 시행령 §7
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §7 · Q-5·Q-9). 칸 노출 술어는 `lib/calc/acquisition-local-reduction-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-regional-housing-era.ts`(취득일 2019.1.1.~2027.12.31.).
 * 입력 순서 = 엔진 판정 순서(대상자 선정 → 상시 거주 목적 → 연면적(증축은 기존 연면적 합산) → 과밀억제권역 → 거주 요건).
 * 신축·증축·개축만 카드를 연다(매매는 표시하지 않는다 · Q-9).
 */
export function Step5RuralHousing({ form, set }: Props) {
  const f = useMemo(() => ruralHousingFlags(form), [form]);
  const areaLine = useMemo(() => ruralAreaLine(form), [form]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);

  return (
    <ToggleCard
      tone="violet"
      data-testid="rural-housing-card"
      title="농어촌 주택개량 감면 (지방세특례제한법 §16)"
      description="생활환경정비사업 주택개량 대상자로 선정된 사람이 상시 거주할 목적으로 신축·증축·개축 — 취득세 280만원 이하 전액 면제 · 초과 시 280만원 공제 · 연면적 150㎡ 이하 · 2027.12.31.까지 취득분"
      checked={form.isRuralHousingReduction}
      onCheckedChange={(v) => set("isRuralHousingReduction", v)}
      trailing={
        <TaxHelp
          title="농어촌 주택개량 취득세 감면 (지특법 §16)"
          summary="주택개량 사업계획에 따라 대상자로 선정된 사람이 상시 거주할 목적으로 취득하는 연면적 150㎡ 이하 주거용 건축물의 취득세를 280만원 이하면 면제하고 넘으면 280만원을 공제합니다."
          details={`## 요건 (§16① · 시행령 §7)
- 「농어촌정비법」 생활환경정비사업의 **주택개량 대상자로 선정**된 사람 — 선정되지 않으면 감면할 수 없습니다(조심 2020지3605)
- 본인과 그 가족이 **상시 거주**(전입신고 후 계속 거주)할 목적
- 취득하는 **주거용 건축물의 연면적 150㎡ 이하** — 증축은 새로 증축한 면적에 **기존 주거용 건축물 연면적을 합산**해 판정
- **과밀억제권역**에서 취득하면 취득일 현재 해당 시·군·구에 **1년 이상 계속 거주**한 사실이 증명돼야 합니다
- 2019.1.1.~2021.12.31. 취득분은 취득일 현재 해당 시·군·구 거주 요건이 더 있습니다
- 신축·증축·개축을 대상으로 계산하며 매매는 카드를 열지 않습니다

## 감면 금액
- 취득세액 **280만원 이하**: 전액 면제(지방교육세도 면제 · 최소납부 85% 적용 제외 · 감면분 농어촌특별세 비과세)
- 취득세액 **280만원 초과**: 280만원 공제
- 공동취득은 선정된 사람의 지분만 감면 대상입니다(조심 2017지1037)

## 추징 (§16②)
정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 상시 거주 2년 전에 거주하지 않게 되거나, 2년 미만 거주 상태에서 매각·증여(수용 포함)·다른 용도(임대 포함)로 사용하면 추징합니다.`}
          legalBasis={[ACQUISITION_REGIONAL.SECTION_16_1, ACQUISITION_REGIONAL.SECTION_16_2, ACQUISITION_REGIONAL.DECREE_7]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="rural-housing-out-of-range" className={warnBannerCls}>
            {f.regime.outOfRange === "before_start"
              ? "취득일이 2019.1.1. 전입니다 — 이 계산기는 연면적 150㎡·280만원 기준(2019.1.1. 이후)만 판정하므로 감면하지 않습니다(종전 규정은 확인 필요)."
              : "취득일이 감면 기한(2027.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.on && (
          <>
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="rural-housing-selected"
              title="주택개량 대상자로 선정됨"
              description="농어촌정비법 생활환경정비사업의 주택개량 대상자로 이 계산의 취득자가 선정됐습니다(공동취득이면 선정된 사람의 지분만 감면) — 선택하지 않으면 감면하지 않습니다"
              checked={form.ruralHousingSelected}
              onCheckedChange={(v) => set("ruralHousingSelected", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="rural-housing-reside-intent"
              title="본인과 가족이 상시 거주할 목적"
              description="전입신고를 하고 계속 거주합니다 — 선택하지 않으면 감면하지 않습니다"
              checked={form.ruralHousingResideIntent}
              onCheckedChange={(v) => set("ruralHousingResideIntent", v)}
            />
            <div data-testid="rural-housing-gross-area">
              <label className={labelCls}>{form.acquisitionCause === "extension" ? "새로 증축한 연면적" : "취득하는 주거용 건축물 연면적"}</label>
              <DecimalInput value={form.ruralHousingGrossArea} onChange={(v) => set("ruralHousingGrossArea", v)} unit="㎡" data-testid="rural-housing-gross-area-input" />
              <p className={hintCls}>150㎡ 이하 요건은 연면적으로 판정합니다 — 1단계 「주거전용면적」 칸과 다른 값일 수 있어 따로 입력합니다 (지방세특례제한법 §16①)</p>
            </div>
            {f.existingArea && (
              <div data-testid="rural-housing-existing-area">
                <label className={labelCls}>증축 전 기존 주거용 건축물 연면적</label>
                <DecimalInput value={form.ruralHousingExistingArea} onChange={(v) => set("ruralHousingExistingArea", v)} unit="㎡" data-testid="rural-housing-existing-area-input" />
                <p className={hintCls}>위 새로 증축한 연면적과 합산한 증축 후 연면적으로 150㎡ 이하 요건과 농어촌특별세 국민주택 규모(85㎡ · 수도권 외 읍·면 100㎡)를 판정합니다(국민주택 규모 판정 단위·면적 기준은 확인 필요)</p>
              </div>
            )}
            <p data-testid="rural-housing-area-line" className="text-xs">{areaLine}</p>
            <YesNoField
              label="과밀억제권역에 있음"
              name="ruralHousingOvercrowded"
              testId="rural-housing-overcrowded"
              value={form.ruralHousingOvercrowded}
              onChange={(v) => set("ruralHousingOvercrowded", v)}
              hint="「수도권정비계획법」상 과밀억제권역이면 취득일 현재 해당 시·군·구 1년 이상 계속 거주가 필요합니다"
            />
            {f.resided1Year && (
              <YesNoField
                label="취득일 현재 해당 시·군·구에 1년 이상 계속 거주"
                name="ruralHousingResided1Year"
                testId="rural-housing-resided-1year"
                value={form.ruralHousingResided1Year}
                onChange={(v) => set("ruralHousingResided1Year", v)}
                hint="주민등록표 등으로 증명돼야 합니다 — 아니오이면 감면하지 않습니다"
              />
            )}
            {f.residentAtAcq && (
              <YesNoField
                label="취득일 현재 해당 시·군·구에 거주"
                name="ruralHousingResidentAtAcq"
                testId="rural-housing-resident-at-acq"
                value={form.ruralHousingResidentAtAcq}
                onChange={(v) => set("ruralHousingResidentAtAcq", v)}
                hint="2019.1.1.~2021.12.31. 취득분에만 있는 요건입니다 — 아니오이면 감면하지 않습니다"
              />
            )}
          </>
        )}
        <StackBanner testId="rural-housing-stack-banner" others={others} />
        <div className={warnBannerCls}>
          <strong>추징 주의사항</strong><br />
          정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 상시 거주 2년 전에 거주하지 않게 되거나,
          2년 미만 거주 상태에서 매각·증여(수용된 협의취득 포함 — 조심 2022지0641)·다른 용도(임대 포함)로 사용하면 감면된 취득세가 추징됩니다 (§16②).
        </div>
      </div>
    </ToggleCard>
  );
}
