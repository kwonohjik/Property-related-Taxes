"use client";

import { isFormFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { useMemo } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { natHousingFieldFlags } from "@/lib/calc/acquisition-nat-housing-fields";
import { natHousingAreaLimit } from "@/lib/tax-engine/acquisition-nat-housing-scope";
import { burdenedGiftWholeSpecialRate } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { labelCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

const NAT_HOUSING_HELP = `## 서민주택이란 (농어촌특별세법 §4 9호·11호 · 시행령 §4⑤)
- **국민주택 규모**(「주택법」 제2조제6호 — 85㎡, 수도권 외 도시지역이 아닌 읍·면은 100㎡) 이하의 주거용 건물과 이에 부수되는 토지로서 **주택바닥면적에 용도지역별 적용배율을 곱해 산정한 면적 이내의 토지**
- **다가구주택**은 가구당 전용면적을 기준으로 합니다 — 1단계 면적 칸에는 가장 큰 가구의 전용면적을 입력합니다
- 취득일이 2022.12.31. 이전이면 같은 내용이 시행령 §4④에 있습니다

## 용도지역별 적용배율
- 도시지역: 전용주거지역 **5배** · 상업지역·준주거지역 **3배** · 일반주거지역·공업지역 **4배** · 녹지지역 **7배** · 그 밖(미계획) **4배**
- 도시지역 외의 용도지역: **7배**

## 판정 방식
- 공동주택(아파트·연립·다세대)은 대지권이라 부수토지 배율을 묻지 않고 국민주택 규모 이하이면 전부 서민주택으로 봅니다
- 단독·다가구주택에서 부수토지가 배율을 넘거나, 다가구주택에서 일부 가구만 국민주택 규모를 넘으면 **서민주택이 아닌 부분의 과세표준**을 직접 입력합니다 — 그 부분에만 농어촌특별세(§5①6호)를 매깁니다. 계산기는 면적·가액으로 나누지 않습니다`;

/**
 * Step 5 보조: 농특세 서민주택 판정 — 농어촌특별세법 §4 9호·11호 · 같은 법 시행령 §4⑤(2022.12.31. 이전 취득은 §4④)
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §7.3 · §15). 칸 노출 술어는 `lib/calc/acquisition-nat-housing-fields.ts`(④·⑧과 같은 소스 ·
 * 한도·원시취득 판정은 엔진 `acquisition-nat-housing-scope.ts` 재사용). 입력 순서 = 엔진 판정 순서(한도 → 유형 → 배율 → 한도 이하 가구 → 서민주택이 아닌 부분).
 * 숨은 칸의 남은 값은 지우지 않는다(④가 싣지 않고 ⑧이 막지 않는다).
 */
export function Step5NatHousing({ form, set }: Props) {
  const f = useMemo(() => natHousingFieldFlags(form), [form]);
  const limit = natHousingAreaLimit(form.isRuralRegion);
  if (!f.visible) return null;

  const areaLabel = f.scaleAreaSqm !== undefined ? `${f.scaleAreaSqm}㎡` : "미입력";
  const burdenedOneField = form.acquisitionCause === "burdened_gift" && f.nonScaleBase && !f.burdenedTwo;

  return (
    <div data-testid="nat-housing-card">
      <ToneCard
        tone="violet"
        title="농특세 서민주택 판정 (농어촌특별세법 §4 9호·11호 · 시행령 §4⑤)"
        titleExtra={
          <TaxHelp
            title="농어촌특별세 서민주택 판정"
            summary="국민주택 규모 이하 주거용 건물과 주택바닥면적 × 용도지역 배율 이내의 부수토지만 서민주택입니다."
            details={NAT_HOUSING_HELP}
            legalBasis={[ACQUISITION.RURAL_RURAL_REGION_EXEMPT, ACQUISITION.HOUSING_ACT_RULE_2]}
          />
        }
        bodyClassName="space-y-3"
      >
        <p data-testid="nat-housing-area-line" className={hintCls}>
          1단계 주거전용면적 {areaLabel} · 국민주택 규모 한도 {limit}㎡{form.isRuralRegion ? " (수도권 외 읍·면)" : ""} — {f.withinLimit ? "한도 이하" : "한도 초과"}
        </p>

        <div data-testid="nat-housing-kind">
          <p className={labelCls}>주택 유형{f.kindRequired ? " (필수)" : " (선택)"}</p>
          <RadioCardGroup<"collective" | "single_family" | "multi_household">
            name="natHousingKind"
            tone="violet"
            layout="stack"
            columns={3}
            value={f.kind ?? ""}
            onChange={(v) => set("natHousingKind", v)}
            options={[
              { value: "collective", label: "공동주택", description: "아파트·연립·다세대 — 대지권이라 부수토지 배율을 묻지 않습니다", testId: "nat-housing-kind-collective" },
              { value: "single_family", label: "단독주택", description: "부수토지가 주택바닥면적 × 용도지역 배율 이내인지 확인합니다", testId: "nat-housing-kind-single_family" },
              { value: "multi_household", label: "다가구주택", description: "가구당 전용면적(가장 큰 가구)으로 판정합니다", testId: "nat-housing-kind-multi_household" },
            ]}
          />
          {!f.withinLimit && (
            <p data-testid="nat-housing-kind-over-hint" className={hintCls}>
              면적이 한도를 넘으면 선택하지 않아도 됩니다(전부 과세) — 다가구주택이고 일부 가구만 국민주택 규모 이하일 때 「다가구주택」을 선택하세요
            </p>
          )}
        </div>

        {f.landRatio && (
          <div data-testid="nat-housing-land-ratio">
            <p className={labelCls}>부수토지가 주택바닥면적 × 용도지역 배율 이내인가</p>
            <RadioCardGroup<"within" | "over">
              name="natHousingLandRatio"
              tone="violet"
              layout="inline"
              value={form.natHousingLandRatio}
              onChange={(v) => set("natHousingLandRatio", v)}
              options={[
                { value: "within", label: "배율 이내", testId: "nat-housing-land-ratio-within" },
                { value: "over", label: "배율 초과", testId: "nat-housing-land-ratio-over" },
              ]}
            />
            <p className={hintCls}>전용주거지역 5배 · 상업·준주거 3배 · 일반주거·공업 4배 · 녹지 7배 · 미계획 4배 · 도시지역 외 7배 (시행령 §4⑤) — 초과하면 초과 부분이 서민주택이 아닙니다</p>
          </div>
        )}

        {f.withinUnits && (
          <div data-testid="nat-housing-within-units">
            <p className={labelCls}>국민주택 규모 이하 가구가 있는가</p>
            <RadioCardGroup<"exists" | "none">
              name="natHousingWithinUnits"
              tone="violet"
              layout="inline"
              value={form.natHousingWithinUnits}
              onChange={(v) => set("natHousingWithinUnits", v)}
              options={[
                { value: "exists", label: "이하 가구 있음", testId: "nat-housing-within-units-exists" },
                { value: "none", label: "없음 (모든 가구 초과)", testId: "nat-housing-within-units-none" },
              ]}
            />
            <p className={hintCls}>가장 큰 가구가 한도를 넘는 다가구주택입니다 — 한도 이하 가구가 있으면 그 가구는 서민주택이고, 초과 가구분만 과세합니다</p>
          </div>
        )}

        {f.nonScaleBase && (
          <div data-testid="nat-housing-nonscale" className="space-y-2">
            <FieldCard
              label={f.burdenedTwo ? `유상분(${isFormFamilySale(form) ? "지급이 증명된 금액" : "채무 인수분"}) 중 서민주택이 아닌 부분 과세표준` : "서민주택이 아닌 부분 과세표준"}
              hint="배율을 넘는 부수토지분과 국민주택 규모를 넘는 가구분의 과세표준을 합산해 입력 · 지분 취득이면 취득 지분 기준"
              unit="원"
              stacked
              field="natHousingNonScaleBase"
            >
              <CurrencyInput
                label=""
                hideLabel
                hideUnit
                value={form.natHousingNonScaleBase}
                onChange={(v) => set("natHousingNonScaleBase", v)}
                data-testid="nat-housing-nonscale-base"
              />
            </FieldCard>
            {f.burdenedTwo && (
              <FieldCard
                label="무상분(증여분) 중 서민주택이 아닌 부분 과세표준"
                hint="유상분·무상분 중 어느 쪽에 해당하는지는 직접 입력합니다(법령에 나누는 기준이 없습니다) — 한쪽은 0원 가능"
                unit="원"
                stacked
                field="natHousingNonScaleBaseGratuitous"
              >
                <CurrencyInput
                  label=""
                  hideLabel
                  hideUnit
                  value={form.natHousingNonScaleBaseGratuitous}
                  onChange={(v) => set("natHousingNonScaleBaseGratuitous", v)}
                  data-testid="nat-housing-nonscale-base-gratuitous"
                />
              </FieldCard>
            )}
            {burdenedOneField && (
              <p data-testid="nat-housing-burdened-one-field" className={hintCls}>
                {burdenedGiftWholeSpecialRate(form) === "divorce_division"
                  ? "이혼 재산분할은 채무 부분을 나누지 않고 계산하므로 한 칸에 입력합니다"
                  : "증여자가 배우자·직계존비속이고 채무 상환능력을 증명하지 않으면 부담부증여를 전부 증여로 계산하므로 유상분·무상분을 나누지 않고 한 칸에 입력합니다"}
              </p>
            )}
            <ToneCard tone="amber" bodyClassName="space-y-1">
              <p data-testid="nat-housing-notice" className="text-xs">
                배율을 넘는 토지분·국민주택 규모를 넘는 가구분만 과세한다는 해석은 법문과 조세심판원 2008지0037·2013지0928 유추이며 정면 해석례가 없습니다(확인 필요).
                감면이 있으면 감면분 농어촌특별세는 감면액을 과세표준 비율로 나눠 매기며, 나누는 방법은 법령에 없습니다(확인 필요).
              </p>
            </ToneCard>
          </div>
        )}
      </ToneCard>
    </div>
  );
}
