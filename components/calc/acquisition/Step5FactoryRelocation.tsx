"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { factoryRelocDatePreview } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocIndustryText } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocKnownTaxBase } from "@/lib/calc/acquisition-business-reduction-fields";
import { trialRunDaysOf } from "@/lib/calc/acquisition-business-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_BUSINESS } from "@/lib/tax-engine/legal-codes";
import { StackBanner, YesNoField, hintCls } from "./Step5LocalParts";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "공장 지방 이전";

/**
 * Step 5 보조: 공장의 지방 이전 취득세 면제 — 지방세특례제한법 §80① · 같은 법 시행규칙 §8 · §177의2①
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §7 · D-8a·D-11). 칸 노출 술어는 `lib/calc/acquisition-business-reduction-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-business-era.ts`. 시행규칙 §8② 요건은 날짜로 받아 엔진이 판정한다 — 화면은 기한 미리보기만 낸다.
 * 과밀억제권역 여부(이전지)는 이 카드가 직접 묻는다(Step4 「과밀억제권역 소재」 재사용 금지 · D-7). 다만 Step4에서 과밀억제권역 안 취득이라고 답했으면 「예」와 모순이라 ⑧이 막는다(후속 리뷰 Q-2).
 * 초과액(규칙 §8③)은 「이전 후 가액이 이전 전보다 큰가」 예/아니오를 먼저 묻고, 「예」일 때만 가액 기준·합계 세 칸을 받는다.
 * 입력 순서 = 엔진 판정 순서(확인 칸 → §8② 날짜 요건 → 초과액 → 최소납부).
 */
export function Step5FactoryRelocation({ form, set }: Props) {
  const f = useMemo(() => factoryRelocFlags(form), [form]);
  const preview = useMemo(() => factoryRelocDatePreview(form, f.acquisitionDate), [form, f.acquisitionDate]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);
  const knownBase = factoryRelocKnownTaxBase(form);
  const thisSide = f.isLand ? "토지" : "건축물";

  return (
    <ToggleCard
      tone="violet"
      data-testid="factory-reloc-card"
      title="공장 지방 이전 감면 (지방세특례제한법 §80)"
      description="대도시에서 공장을 갖추고 직접 사업을 하던 자가 공장을 폐쇄하고 과밀억제권역 밖으로 이전한 뒤 사업을 계속하려고 취득하는 부동산 — 취득세 면제(산출세액 200만원 초과 시 85% 감면) · 2027.12.31.까지 취득분"
      checked={form.isFactoryRelocReduction}
      onCheckedChange={(v) => set("isFactoryRelocReduction", v)}
      trailing={
        <TaxHelp
          title="공장의 지방 이전 취득세 면제 (지특법 §80)"
          summary="대도시의 공장을 폐쇄하고 과밀억제권역 밖으로 이전해 사업을 계속하려고 취득하는 부동산의 취득세를 면제하되, 이전 후 가액이 이전 전을 넘는 초과액은 과세하고 산출세액이 200만원을 넘으면 85%만 감면합니다."
          details={`## 요건 (§80① · 시행규칙 §8)
- **대도시**(시행령 §39): 과밀억제권역(「산업집적활성화 및 공장설립에 관한 법률」을 적용받는 **산업단지는 제외**)에서 공장시설을 갖추고 직접 사업을 하던 자 — 산업단지에서 옮기면 감면하지 않습니다
- 이전지는 **과밀억제권역 외**의 지역으로서 공장 설치가 금지·제한되지 않는 지역
- 공장의 업종·규모(§8①): 생산설비 건축물 연면적 **200㎡ 이상**이고 업종은 취득일에 따라 다릅니다
  - **2026.1.1. 이후 취득**: 한국표준산업분류의 제조업과 전기, 가스, 증기 및 공기조절 공급업(「지방세특례제한법 시행규칙」 부칙(제601호, 2025.12.31.) 제2조)
  - **2025.12.31. 이전 취득**: 「지방세법 시행규칙」 별표 2의 업종 — 1~24호에 열거된 제조업(산업용 기계 및 장비 수리업은 없음), 전기·가스·증기 및 공기조절 공급업, 수도사업, 비금속광물 광업, 자동차 및 모터사이클 수리업. 같은 표 29호(도관 가스업·상수도업·차량 정비·수리업·연탄 제조업·얼음 제조업·등록 신문·뉴스통신 인쇄업·지역난방사업·전기업)는 제외합니다
- **§8② 요건 — 날짜로 판정합니다**
  - 이전한 공장의 사업을 시작하기 **이전에 취득**
  - 대도시 공장을 **6개월(임차 2년) 이상 계속 조업**한 뒤 중단
  - 이전지 사업 시작일부터 **6개월(시운전 기간 제외) 안에** 대도시 공장을 철거·폐쇄
  - 토지만 취득하면 취득일부터 **6개월 안에 공사 시작**, 건축물을 취득하거나 토지와 건축물을 동시에 취득하면 **6개월 안에 사업 시작**(정당한 사유 예외)
- 2022.1.1. 전에 이전한 경우는 종전 규정을 따르므로 이 계산기 범위 밖입니다(법률 제18656호 부칙 제15조③)

## 초과액 (§8③④)
- 이전 후 공장용 부동산 가액 합계가 이전 전 합계를 넘으면 **초과액에는 취득세를 과세**합니다 — 토지·건축물 가액 비율로 나누어 각각 과세
- 가액은 양쪽 모두 사실상 취득가격으로 증명되면 그 차액, 아니면 시가표준액 차액입니다

## 계산
- 면제 대상 세액 = 산출세액 − 초과액 세액. 산출세액(1년 이내 동일 소유자·연접 취득 합산)이 **200만원 이하**이면 면제를 유지하고, 넘으면 면제 대상 세액의 **85%**를 감면합니다(§177의2①)
- 다른 감면과 겹치면 감면세액이 큰 1건만 적용합니다(§180)

## 추징 (계산에 반영하지 않음)
- 이전 전에 생산하던 제품을 대도시에서 다시 설치한 경우, 해당 사업에 직접 사용한 기간이 2년 미만인 상태에서 매각·증여·다른 용도 사용
- 기회발전특구 이전(§80의2)은 이 감면 대상이 아닙니다`}
          legalBasis={[ACQUISITION_BUSINESS.SECTION_80_1, ACQUISITION_BUSINESS.RULE_8, ACQUISITION_BUSINESS.DECREE_39, ACQUISITION_BUSINESS.MIN_TAX_80]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="factory-reloc-out-of-range" className={warnBannerCls}>
            {f.range === "before_start"
              ? "취득일이 2022.1.1. 전입니다 — 2022.1.1. 전 이전분은 종전 규정(이전지 「대도시 외」)을 따르므로 이 계산기 범위 밖입니다. 감면하지 않습니다."
              : "취득일이 감면 기한(2027.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.on && (
          <>
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="factory-reloc-from-major-city"
              title="이전 전 공장이 대도시(과밀억제권역, 산업단지 제외)에 있었음"
              description="과밀억제권역 안 산업단지에서 옮기면 대도시가 아니라 감면하지 않습니다 (시행령 §39) · 선택하지 않으면 감면하지 않습니다"
              checked={form.factoryRelocFromMajorCity}
              onCheckedChange={(v) => set("factoryRelocFromMajorCity", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="factory-reloc-moved-after-2022"
              title="2022.1.1. 이후 이전"
              description="2022.1.1. 전에 이전한 경우는 종전 규정이라 이 계산기 범위 밖입니다 · 선택하지 않으면 감면하지 않습니다"
              checked={form.factoryRelocMovedAfter2022}
              onCheckedChange={(v) => set("factoryRelocMovedAfter2022", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="factory-reloc-industry-scale"
              title="공장 업종·규모 요건 충족 (시행규칙 §8①)"
              description={`${factoryRelocIndustryText(f.acquisitionDate)}이고 생산설비 건축물 연면적(옥외 기계·저장시설 수평투영면적 포함)이 200㎡ 이상입니다 · 선택하지 않으면 감면하지 않습니다`}
              checked={form.factoryRelocIndustryScale}
              onCheckedChange={(v) => set("factoryRelocIndustryScale", v)}
            />
            <YesNoField
              label="이전지가 과밀억제권역 밖이고 공장 설치가 금지·제한되지 않는 지역"
              name="factoryRelocToOutsideCongestion"
              testId="factory-reloc-to-outside"
              value={form.factoryRelocToOutsideCongestion}
              onChange={(v) => set("factoryRelocToOutsideCongestion", v)}
              hint="이전한 공장이 있는 곳을 묻는 질문입니다 — 「아니오」이면 감면하지 않고, 「법인·특수」 단계에서 「과밀억제권역 소재」·「공장 신설·증설 (§13①)」(취득 부동산이 과밀억제권역 안)을 선택했으면 「예」와 함께 고를 수 없습니다"
            />

            <div data-testid="factory-reloc-old-operation-start">
              <label className={labelCls}>대도시 공장 조업 시작일</label>
              <DateInput value={form.factoryRelocOldOperationStartDate} onChange={(v) => set("factoryRelocOldOperationStartDate", v)} />
            </div>
            <div data-testid="factory-reloc-old-operation-stop">
              <label className={labelCls}>대도시 공장 조업 중단일</label>
              <DateInput value={form.factoryRelocOldOperationStopDate} onChange={(v) => set("factoryRelocOldOperationStopDate", v)} />
              <p className={hintCls}>환경 관련 법령에 따른 처분으로 조업을 중지한 기간은 조업 기간으로 보므로, 그 기간을 포함한 날짜를 입력하세요 (시행규칙 §8②2호)</p>
            </div>
            <YesNoField
              label="대도시 공장이 임차한 공장"
              name="factoryRelocOldLeased"
              testId="factory-reloc-old-leased"
              value={form.factoryRelocOldLeased}
              onChange={(v) => set("factoryRelocOldLeased", v)}
              hint="임차한 공장은 2년 이상, 자기 공장은 6개월 이상 계속 조업해야 합니다"
            />
            <div data-testid="factory-reloc-new-business-start">
              <label className={labelCls}>이전지 사업 시작일 (예정일 가능)</label>
              <DateInput value={form.factoryRelocNewBusinessStartDate} onChange={(v) => set("factoryRelocNewBusinessStartDate", v)} />
              <p className={hintCls}>취득일이 이 날 이전이어야 하고, 이 날부터 6개월 안에 대도시 공장을 철거·폐쇄해야 합니다. 아직 오지 않은 날은 예정일을 입력하세요</p>
            </div>
            <div data-testid="factory-reloc-trial-run-days">
              <label className={labelCls}>시운전 기간 (일, 선택)</label>
              <IntegerInput
                allowEmpty
                value={trialRunDaysOf(form.factoryRelocTrialRunDays)}
                onChange={(v) => set("factoryRelocTrialRunDays", v === undefined ? "" : String(v))}
                ariaLabel="시운전 기간(일)"
                placeholder="일수 입력"
              />
              <p className={hintCls}>철거·폐쇄 기한 6개월에서 제외하는 시운전 일수 — 없으면 비워 두세요</p>
            </div>
            <div data-testid="factory-reloc-old-closed">
              <label className={labelCls}>대도시 공장 철거·폐쇄일 (예정일 가능)</label>
              <DateInput value={form.factoryRelocOldClosedDate} onChange={(v) => set("factoryRelocOldClosedDate", v)} />
            </div>
            {f.landWithBuilding && (
              <YesNoField
                label="토지를 건축물과 동시에 취득"
                name="factoryRelocLandWithBuilding"
                testId="factory-reloc-land-with-building"
                value={form.factoryRelocLandWithBuilding}
                onChange={(v) => set("factoryRelocLandWithBuilding", v)}
                hint="기존 공장처럼 토지와 건축물을 함께 취득했으면 「예」 — 취득일부터 6개월 안에 사업을 시작해야 하고, 토지만 취득했으면 「아니오」 — 6개월 안에 공장용 건축물 공사를 시작해야 합니다 (시행규칙 §8②4호)"
              />
            )}
            {f.constructionDate && (
              <div data-testid="factory-reloc-construction-start">
                <label className={labelCls}>공장용 건축물 착공일 (예정일 가능)</label>
                <DateInput value={form.factoryRelocConstructionStartDate} onChange={(v) => set("factoryRelocConstructionStartDate", v)} />
                <p className={hintCls}>토지만 취득하면 취득일부터 6개월 안에 공장용 건축물 공사를 시작해야 합니다 (시행규칙 §8②4호)</p>
              </div>
            )}
            {f.justCause && (
              <ToggleCard
                tone="violet"
                size="sm"
                data-testid="factory-reloc-just-cause"
                title={f.constructionDate ? "6개월 안에 착공하지 못한 정당한 사유가 있음" : "6개월 안에 사업을 시작하지 못한 정당한 사유가 있음"}
                description="시행규칙 §8②4호 단서 — 켜면 6개월 기한을 판정하지 않고 「정당한 사유 인정은 확인 필요」로 알려 드립니다"
                checked={form.factoryRelocJustCause}
                onCheckedChange={(v) => set("factoryRelocJustCause", v)}
              />
            )}
            {preview && <p data-testid="factory-reloc-date-preview" className="text-xs">{preview}</p>}

            <YesNoField
              label="이전 후 공장용 부동산 가액이 이전 전보다 큼"
              name="factoryRelocExceeds"
              testId="factory-reloc-exceeds"
              value={form.factoryRelocExceeds}
              onChange={(v) => set("factoryRelocExceeds", v)}
              hint="이전 후 공장용 토지·건축물 가액 합계가 이전 전 합계를 넘으면 그 초과액에는 취득세를 과세합니다 (시행규칙 §8③) — 「아니오」이면 초과액 없이 계산합니다"
            />
            {f.exceeds && (
              <div className="space-y-3" data-testid="factory-reloc-excess-block">
                <div data-testid="factory-reloc-value-basis">
                  <p className={labelCls}>가액 기준</p>
                  <RadioCardGroup<"actual_price" | "standard_value">
                    name="factoryRelocValueBasis"
                    tone="violet"
                    layout="inline"
                    value={form.factoryRelocValueBasis}
                    onChange={(v) => set("factoryRelocValueBasis", v)}
                    options={[
                      { value: "actual_price", label: "사실상 취득가격", testId: "factory-reloc-basis-actual" },
                      { value: "standard_value", label: "시가표준액", testId: "factory-reloc-basis-standard" },
                    ]}
                  />
                  <p className={hintCls}>이전 전·후 가액이 모두 사실상 취득가격으로 증명되면 그 차액, 그 밖에는 시가표준액 차액입니다. 이전 전 가액은 폐쇄하는 공장만, 감가상각 전 취득가격입니다</p>
                </div>
                <CurrencyInput
                  label="이전 전 공장용 부동산 가액 합계 (원)"
                  value={form.factoryRelocOldTotal}
                  onChange={(v) => set("factoryRelocOldTotal", v)}
                  data-testid="factory-reloc-old-total"
                />
                <CurrencyInput
                  label="이전 후 공장용 토지 가액 합계 (원, 이번 취득 포함)"
                  value={form.factoryRelocNewLandTotal}
                  onChange={(v) => set("factoryRelocNewLandTotal", v)}
                  data-testid="factory-reloc-new-land-total"
                />
                <CurrencyInput
                  label="이전 후 공장용 건축물 가액 합계 (원, 이번 취득 포함)"
                  value={form.factoryRelocNewBuildingTotal}
                  onChange={(v) => set("factoryRelocNewBuildingTotal", v)}
                  data-testid="factory-reloc-new-building-total"
                />
                <p data-testid="factory-reloc-this-acquisition" className="text-xs">
                  이번 취득({thisSide}) 과세표준: {knownBase !== undefined ? `${knownBase.toLocaleString("ko-KR")}원 — 이전 후 ${thisSide} 합계에 이 가액이 들어 있어야 합니다` : "계산할 때 정해집니다 — 이전 후 합계에는 이번 취득 가액을 포함하세요"}
                </p>
              </div>
            )}

            <CurrencyInput
              label="1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계 (원, 없으면 0)"
              value={form.minTaxSameOwnerPriorTax}
              onChange={(v) => set("minTaxSameOwnerPriorTax", v)}
              hint="면제 감면은 산출세액(합산 포함)이 200만원을 넘으면 100분의 85 감면 — 지방세특례제한법 §177의2 (민간임대사업자·재개발 감면과 같은 칸)"
              data-testid="factory-reloc-min-tax-prior"
            />
          </>
        )}
        <StackBanner testId="factory-reloc-stack-banner" others={others} />
        <ToneCard tone="amber" title="신청·추징 주의사항">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            감면신청서(지방세특례제한법 시행규칙 §8⑤)를 제출해야 하며, 이전 전 제품을 대도시에서 다시 생산하는 공장을 설치하거나 직접 사용한 기간이 2년 미만인 상태에서 매각·증여·다른 용도 사용하면 감면세액이 추징됩니다.
            기회발전특구 이전(§80의2)은 이 카드 대상이 아닙니다. 이 계산기는 추징을 계산하지 않습니다.
          </p>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
