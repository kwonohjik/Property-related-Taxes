"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isLuxuryReductionExcluded } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import { replacementFieldFlags } from "@/lib/calc/acquisition-replacement-fields";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import type { ReplacementBasisKind } from "@/lib/tax-engine/types/acquisition-replacement.types";
import { labelCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

const BASIS_OPTIONS: { value: ReplacementBasisKind; label: string; date: string }[] = [
  { value: "last_payment", label: "보상금을 마지막으로 받은 날", date: "보상금을 마지막으로 받은 날" },
  { value: "operator_reason", label: "사업인정을 받은 자의 사정으로 대체취득이 불가능해 취득이 가능한 날", date: "대체취득이 가능해진 날" },
  { value: "land_compensation", label: "토지보상법 §63① 토지 보상 — 그 토지 취득이 가능한 날", date: "토지 취득이 가능해진 날" },
  { value: "bond_maturity", label: "토지보상법 §63⑥⑦ 채권 보상 — 채권상환기간 만료일", date: "채권상환기간 만료일" },
];

const YES_NO = (yesLabel: string, noLabel: string) => [
  { value: "no" as const, label: noLabel },
  { value: "yes" as const, label: yesLabel },
];

/**
 * Step 5 보조: 토지수용 등 대체취득 취득세 면제 — 지방세특례제한법 §73 · 같은 법 시행령 §34
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-replacement-fields.ts`
 * (④·⑧과 같은 소스), 시점 게이트는 엔진 `acquisition-replacement-era.ts`. 카드는 `isReplacementReductionVisible`일 때만 렌더한다(Step5 호출부).
 * 입력 순서 = 엔진 판정 순서(경로 → 시기 → 보상금 → 기산일 → 계약일 → 지역 → 자경농민 → 부재부동산 → 초과액 입력).
 */
export function Step5Replacement({ form, set }: Props) {
  const f = useMemo(() => replacementFieldFlags(form), [form]);
  // 지특법 §73②(대체취득)·§177(환매권) 제외 — 엔진과 같은 술어(2023.3.14. 이후 취득 별장은 제외 아님 · §20 취득일 기준, 물건 유형 무관)
  const luxuryExcluded = useMemo(
    () => isLuxuryReductionExcluded({ isLuxuryProperty: form.isLuxuryProperty, luxuryType: form.luxuryType }, formAcquisitionDateAnyProperty(form) ?? undefined),
    [form],
  );
  const { regime } = f;
  const startLabel = form.replacementStartKind === "negotiated_contract" ? "협의매수 계약일" : "사업인정고시일";
  const basisDateLabel = BASIS_OPTIONS.find((o) => o.value === form.replacementBasisKind)?.date ?? "보상금을 마지막으로 받은 날";
  const contractLabel = f.newConstruction ? "건축허가일" : "대체 부동산 계약일";

  return (
    <ToggleCard
      tone="violet"
      data-testid="replacement-card"
      title="토지수용 등 대체취득 취득세 면제 신청"
      description="지방세특례제한법 §73 — 공익사업으로 부동산이 수용·협의매수·철거된 뒤 보상금으로 대체 부동산을 취득"
      checked={form.isReplacementReduction}
      onCheckedChange={(v) => set("isReplacementReduction", v)}
      trailing={
        <TaxHelp
          title="토지수용 등 대체취득 취득세 면제 (지특법 §73)"
          summary="사업인정을 받은 자에게 부동산이 매수·수용·철거된 사람이 보상금을 받고 1년(농지 2년) 안에 대체 부동산을 취득하면 취득세를 면제하되, 보상금을 넘는 가액(초과액)에는 과세."
          details={`## 요건 (§73①)
- 대체 부동산 계약(신축은 건축허가)이 **사업인정고시일 이후**(그 전 협의매수면 그 계약일 이후)
- 보상금을 **마지막으로 받은 날부터 1년** 안에 취득 — 자경농민이 취득하는 농지는 **2년**
- 지역: 종전 부동산이 있는 시·도, 연접 시·군·구, 연접 시·도(지정지역 제외) — 농지는 그 밖의 지역도(지정지역 제외)
- 부재부동산 소유자(§73②·영 §34②)는 대상 아님

## 초과액 (영 §34①)
- 새 부동산의 취득세 과세표준 − 사용 가능 보상금 = 초과액 → 초과액에는 취득세를 부과
- 2018.12.31. 이전 취득은 사실상 취득가격 입증 취득이 아니면 새 부동산 시가표준액 − 종전 부동산 수용 당시 시가표준액

## 환매권 (§73③)
환매권을 행사해 매수하는 부동산은 취득세 전액 면제(대체취득 요건·초과액 없음)

## 기타
- 최소납부 85%(§177의2)는 적용하지 않고 전액 면제 · 감면분 농어촌특별세는 비과세
- 다른 감면(생애최초 등)과 함께 적용됩니다 — §73으로 먼저 면제하고 남은 초과액 세액에 다른 감면 1건을 적용(지방세특례제한법 §180 단서)`}
          legalBasis={[ACQUISITION_REPLACEMENT.SECTION_73, ACQUISITION_REPLACEMENT.DECREE_34_1, ACQUISITION_REPLACEMENT.DECREE_34_2]}
        />
      }
    >
      <div className="space-y-3">
        {regime.outOfRange && (
          <ToneCard tone="amber" bodyClassName="text-sm">
            취득일이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(구 지방세법 §109 — 확인 필요).
          </ToneCard>
        )}

        <div>
          <p className={labelCls}>적용 구분</p>
          <RadioCardGroup
            name="replacementPath"
            tone="violet"
            layout="stack"
            columns={2}
            value={form.replacementPath}
            onChange={(v) => set("replacementPath", v)}
            options={[
              { value: "replacement", label: "대체취득 (§73①)", description: "보상금으로 대체 부동산 취득 — 보상금을 넘는 초과액에는 과세", testId: "replacement-path-replacement" },
              { value: "repurchase", label: "환매권 행사 매수 (§73③)", description: "환매권을 행사해 매수하는 부동산 — 취득세 전액 면제", testId: "replacement-path-repurchase" },
            ]}
          />
        </div>

        {f.replacement && (
          <>
            <div>
              <p className={labelCls}>기간의 시기</p>
              <RadioCardGroup
                name="replacementStartKind"
                tone="violet"
                layout="inline"
                value={form.replacementStartKind}
                onChange={(v) => set("replacementStartKind", v)}
                options={[
                  { value: "project_notice", label: "사업인정고시일" },
                  { value: "negotiated_contract", label: "그 전 협의매수 계약일" },
                ]}
              />
            </div>
            <div data-testid="replacement-start-date">
              <label className={labelCls}>{startLabel}</label>
              <DateInput value={form.replacementStartDate} onChange={(v) => set("replacementStartDate", v)} />
              <p className={hintCls}>대체 부동산 계약일(신축은 건축허가일)이 이 날 이후여야 합니다 — 사업인정고시일 전에 체결한 매매계약은 대상이 아닙니다</p>
            </div>

            <CurrencyInput
              label="보상금 합계 (원)"
              value={form.replacementCompensationTotal}
              onChange={(v) => set("replacementCompensationTotal", v)}
              hint="지장물 보상금은 면제 금액에 포함되지 않습니다 — 지장물 보상금을 뺀 금액을 입력하세요"
              data-testid="replacement-compensation-total"
            />
            <CurrencyInput
              label="이미 다른 대체취득에 충당한 보상금 (원, 없으면 0)"
              value={form.replacementCompensationUsed}
              onChange={(v) => set("replacementCompensationUsed", v)}
              hint="대체 부동산을 여러 건 취득한 경우 앞서 면제에 쓴 보상금 — 배분 순서는 사용자가 정합니다(해석례 없음, 확인 필요)"
              data-testid="replacement-compensation-used"
            />

            <div>
              <p className={labelCls}>기산일의 종류</p>
              <RadioCardGroup
                name="replacementBasisKind"
                tone="violet"
                layout="stack"
                columns={2}
                value={form.replacementBasisKind}
                onChange={(v) => set("replacementBasisKind", v)}
                options={BASIS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            </div>
            <div data-testid="replacement-basis-date">
              <label className={labelCls}>{basisDateLabel}</label>
              <DateInput value={form.replacementBasisDate} onChange={(v) => set("replacementBasisDate", v)} />
              <p className={hintCls}>
                이 날부터 {f.farm ? "1년(자경농민 농지는 2년)" : "1년"} 안에 취득해야 합니다. 보상금을 공탁한 경우(이의·소송 없이 수령만 늦은 경우)는 공탁통지를 받은 날입니다
              </p>
            </div>

            <div data-testid="replacement-contract-date">
              <label className={labelCls}>{contractLabel}</label>
              <DateInput value={form.replacementContractDate} onChange={(v) => set("replacementContractDate", v)} />
              <p className={hintCls}>취득일(잔금일 등)은 위 취득 정보 단계의 날짜를 씁니다</p>
            </div>

            {f.presaleChoice && (
              <ToggleCard
                tone="violet"
                size="sm"
                title="건축 중인 주택을 분양받음"
                description="분양계약을 체결한 때를 취득 시기로 보아 기한을 판정합니다"
                checked={form.replacementIsPresale}
                onCheckedChange={(v) => set("replacementIsPresale", v)}
              />
            )}
            {f.presale && (
              <div data-testid="replacement-presale-date">
                <label className={labelCls}>분양계약일</label>
                <DateInput value={form.replacementPresaleDate} onChange={(v) => set("replacementPresaleDate", v)} />
              </div>
            )}

            <div>
              <p className={labelCls}>대체 부동산이 있는 지역 (종전 부동산 기준)</p>
              <RadioCardGroup
                name="replacementRegion"
                tone="violet"
                layout="stack"
                columns={2}
                value={form.replacementRegion}
                onChange={(v) => set("replacementRegion", v)}
                options={[
                  { value: "same_sido", label: "종전 부동산이 있는 시·도", description: "특별시·통합특별시·광역시·특별자치시·도·특별자치도" },
                  { value: "adjacent_sigungu", label: "연접한 시·군·구" },
                  { value: "adjacent_sido", label: "연접한 시·도" },
                  { value: "other", label: "그 밖의 지역", description: f.farm ? "농지는 지정지역을 제외하고 대상" : "농지 외는 대상 아님" },
                ]}
              />
            </div>
            {f.designatedAsk && (
              <div>
                <p className={labelCls}>「소득세법」 §104의2① 지정지역 소재 여부</p>
                <RadioCardGroup
                  name="replacementInDesignatedArea"
                  tone="violet"
                  layout="inline"
                  value={form.replacementInDesignatedArea}
                  onChange={(v) => set("replacementInDesignatedArea", v)}
                  options={YES_NO("예 (감면 제외)", "아니오")}
                />
                <p className={hintCls}>연접 시·도 또는 그 밖의 지역은 지정지역에서 취득한 경우 대상이 아닙니다</p>
              </div>
            )}

            {f.selfFarmer && (
              <ToggleCard
                tone="violet"
                size="sm"
                title="자경농민 요건을 갖춘 자가 취득하는 농지"
                description="지방세특례제한법 §6① 자경농민이 취득하는 농지만 기한이 2년입니다 — 선택하지 않으면 1년"
                checked={form.replacementIsSelfFarmer}
                onCheckedChange={(v) => set("replacementIsSelfFarmer", v)}
              />
            )}

            <div>
              <p className={labelCls}>종전 부동산 기준 부재부동산 소유자였나요?</p>
              <RadioCardGroup
                name="replacementAbsentee"
                tone="violet"
                layout="inline"
                value={form.replacementAbsentee}
                onChange={(v) => set("replacementAbsentee", v)}
                options={YES_NO("예 (감면 제외)", "아니오")}
              />
              <p className={hintCls}>
                영 §34② — 계약일(사업인정고시일 전 계약에 한함) 또는 사업인정고시일 현재 1년 전부터 계속하여 소재지에 주민등록·사업자등록을 하고 실제 거주·사업을 했는지로 판정합니다.
                소재지 기준은 {f.farm ? `농지 소재 시·군·구·연접 시·군·구 또는 농지로부터 ${regime.absenteeFarmKm}km 이내` : "그 밖의 부동산은 소재 구·시·읍·면 또는 연접 구·시·읍·면"}
                이며, 상속받은 경우 피상속인의 기간을 합산합니다. 부재부동산 소유자이면 감면하지 않습니다
              </p>
            </div>

            {f.askPriceProven && (
              <div>
                <p className={labelCls}>사실상 취득가격 입증 취득 여부</p>
                <RadioCardGroup
                  name="replacementPriceProven"
                  tone="violet"
                  layout="inline"
                  value={form.replacementPriceProven}
                  onChange={(v) => set("replacementPriceProven", v)}
                  options={YES_NO("예 (입증 취득)", "아니오")}
                />
                <p className={hintCls}>
                  2018.12.31. 이전 취득은 국가등 취득·수입·판결·공매·부동산거래신고 검증 등 사실상 취득가격이 입증되는 취득이면 취득가격 − 보상금으로,
                  아니면 새 부동산 시가표준액 − 종전 부동산 수용 당시 시가표준액으로 초과액을 계산합니다
                </p>
              </div>
            )}
            {f.askStandardValues && (
              <>
                <CurrencyInput
                  label="종전 부동산의 사업인정고시일 현재 시가표준액 (원)"
                  value={form.replacementOldStandardValue}
                  onChange={(v) => set("replacementOldStandardValue", v)}
                  data-testid="replacement-old-standard-value"
                />
                <p className={hintCls}>
                  새로 취득한 부동산의 시가표준액: <strong className="font-mono tabular-nums">{form.standardValue.trim() ? `${form.standardValue}원` : "미입력"}</strong> — 1단계(물건 상세)에서 변경
                </p>
              </>
            )}
          </>
        )}

        {f.visible && (
          <p className="text-sm">
            <span className="text-xs text-muted-foreground mr-2">
              고급주택·골프장 등 사치성 재산{form.replacementPath === "replacement" ? "(§73②)" : form.replacementPath === "repurchase" ? `(${reductionExclusionBasis(formAcquisitionDateAnyProperty(form) ?? undefined).replace("지방세특례제한법 ", "")})` : ""}
            </span>
            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 dark:border-sky-800/40 dark:bg-sky-950/20">
              {luxuryExcluded ? "해당 — 감면 제외" : "해당 없음"}
            </span>
            <span className="ml-2 text-xs text-muted-foreground">1단계에서 변경</span>
          </p>
        )}

        <ToneCard tone="amber" title="안내">
          <ul className="list-disc space-y-1 pl-4 text-sm text-amber-800 dark:text-amber-300">
            <li>다른 감면(생애최초 등)과 함께 적용됩니다 — §73으로 먼저 면제하고 남은 초과액 세액에 다른 감면 1건을 적용합니다({ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서). 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요).</li>
            <li>지장물 보상금은 면제 금액에 포함되지 않습니다. 보상금을 공탁한 경우 마지막으로 받은 날은 공탁통지를 받은 날입니다.</li>
            <li>공매는 영 §34①1호가 대체취득의 한 유형으로 적습니다. 경매·교환은 직접 해석례를 찾지 못했습니다(확인 필요).</li>
          </ul>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
