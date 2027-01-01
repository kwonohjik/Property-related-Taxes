"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { SigunguSelect } from "@/components/calc/transfer/nbl/shared/SigunguSelect";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupPeriodPreview } from "@/lib/calc/acquisition-business-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_BUSINESS } from "@/lib/tax-engine/legal-codes";
import type { StartupIndustry } from "@/lib/tax-engine/types/acquisition-business.types";
import { StackBanner, YesNoField, hintCls } from "./Step5LocalParts";
import { labelCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "창업중소기업";

/** 목록에 있는 시·군·구 코드만 저장한다 */
function RegionField({ testId, label, code, onChange, hint }: { testId: string; label: string; code: string; onChange: (v: string) => void; hint: string }) {
  const entry = isListedSigunguCode(code.trim()) ? lookupSigungu(code.trim()) : undefined;
  return (
    <div data-testid={testId}>
      <label className={labelCls}>{label}</label>
      <SigunguSelect
        code={entry?.code ?? ""}
        name={entry?.fullName ?? ""}
        placeholder="시·군·구 이름으로 검색"
        onChange={(c) => onChange(isListedSigunguCode(c) ? c : "")}
      />
      <p className={hintCls}>{hint}</p>
    </div>
  );
}

/** §58의3④ 1~12호 업종 */
const INDUSTRY_OPTIONS: { value: StartupIndustry; label: string }[] = [
  { value: "mining", label: "광업" },
  { value: "manufacturing", label: "제조업" },
  { value: "construction", label: "건설업" },
  { value: "info_comm", label: "정보통신업" },
  { value: "professional_sci_tech", label: "전문·과학·기술 서비스업" },
  { value: "facility_mgmt_support", label: "사업시설관리·지원 서비스업" },
  { value: "creative_arts", label: "창작·예술 관련 서비스업" },
  { value: "waste_recycling", label: "수도·하수·폐기물 처리업" },
  { value: "logistics", label: "물류업" },
  { value: "vocational_training", label: "직업기술 분야 학원" },
  { value: "tourism", label: "관광숙박업 등" },
  { value: "exhibition", label: "전시산업" },
];

/**
 * Step 5 보조: 창업중소기업·창업벤처중소기업 취득세 75% 경감 — 지방세특례제한법 §58의3①②·같은 법 시행령 §29의2
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-business-reduction-fields.ts`
 * (④·⑧과 같은 소스). 일몰은 취득일이 아니라 창업일(2029.12.31.)에 걸려 엔진이 사유로 판정한다 — 화면은 기간 미리보기만 낸다.
 * 과밀억제권역 여부는 이 카드가 직접 묻는다(Step4 「과밀억제권역」은 취득 부동산 소재 칸이라 재사용하지 않는다 · D-7).
 * 입력 순서 = 엔진 판정 순서(구분 → 창업일·확인일 → 청년 → 창업 장소·창업지·취득지(창업중소기업만 · ②에는 지역 요건 없음) → 업종 → 확인 칸 → 합산 세액).
 */
export function Step5Startup({ form, set }: Props) {
  const f = useMemo(() => startupFlags(form), [form]);
  const preview = useMemo(() => startupPeriodPreview(form, f.acquisitionDate), [form, f.acquisitionDate]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);
  const dateLabel = form.acquiredBy === "corporation" ? "창업일 (법인 설립등기일)" : "창업일 (사업자등록일)";

  return (
    <ToggleCard
      tone="violet"
      data-testid="startup-card"
      title="창업중소기업 감면 (지방세특례제한법 §58의3)"
      description="수도권 밖(2027년 전 취득분은 과밀억제권역 밖)에서 창업한 중소기업이 창업일부터, 창업벤처중소기업(창업 장소 무관)이 벤처 확인일부터 4년(청년창업 5년) 이내에 사업을 계속 영위하려고 취득하는 부동산 — 취득세 75% 경감(인구감소지역 취득은 면제) · 2029.12.31.까지 창업한 기업"
      checked={form.isStartupReduction}
      onCheckedChange={(v) => set("isStartupReduction", v)}
      trailing={
        <TaxHelp
          title="창업중소기업·창업벤처중소기업 취득세 경감 (지특법 §58의3)"
          summary="창업중소기업(창업일부터)과 창업벤처중소기업(벤처 확인일부터 · 창업 장소 무관)이 4년(청년창업 5년) 이내에 창업일 당시 업종의 사업을 계속 영위하기 위해 취득하는 부동산의 취득세를 75% 경감합니다. 창업중소기업이 2027.1.1. 이후 인구감소지역에서 취득하면 면제합니다."
          details={`## 요건
- **창업일**은 법인은 설립등기일, 개인은 사업자등록일(시행령 §29의2①)이며 **2029.12.31.까지 창업**한 기업이 대상입니다
- **창업중소기업**은 2026.12.31. 이전 취득은 **과밀억제권역 밖에서 창업**, 2027.1.1. 이후 취득은 **수도권 밖(수도권 인구감소지역 포함)에서 창업하고 그 지역에서 취득**해야 합니다(§58의3① · 법률 제22178호)
- 2027.1.1. 전에 과밀억제권역 밖 수도권에서 창업한 기업은 2027년 이후 취득에도 종전 지역 요건을 따릅니다(같은 법 부칙 제9조②)
- **2021.1.1. 전에 창업한 기업**은 종전 규정(창업중소기업은 수도권과밀억제권역·24개 업종)을 따르므로 이 계산기 범위 밖입니다(법률 제17771호 부칙 제9조)
- 취득은 창업일부터 **4년**(청년창업기업은 **5년**) 이내여야 하고, 신축은 사용승인일이 취득일입니다 — 창업일 전 취득은 대상이 아닙니다
- **창업벤처중소기업**은 창업일부터 3년 이내에 벤처기업으로 확인받은 기업으로 **확인일**부터 4년(청년 5년) 이내 취득이며, 이 계산기는 취득일 2024.1.1. 이후만 판정합니다 — 창업 장소(과밀억제권역) 요건은 없습니다(§58의3②)
- 업종은 광업·제조업·건설업·정보통신업(일부 제외)·전문과학기술 등 12종 한정(§58의3④)
- 개인이 창업한 뒤 법인 명의로 취득하거나 같은 종류 사업을 확장하는 경우 등은 **창업으로 보지 않습니다**(§58의3⑥)
- 취득 부동산 **전부를 직접 사용**하는 경우만 계산합니다 — 일부를 임대하면 직접 사용 부분만 면적 안분해야 해 범위 밖입니다

## 계산
- 감면 취득세 = 산출 취득세 × 75%. 감면분 농어촌특별세는 비과세입니다
- 창업중소기업의 인구감소지역 취득(2027.1.1. 이후)은 면제이며, 산출세액(1년 합산)이 200만원을 넘으면 85%를 감면합니다(§177의2①)
- 다른 감면과 겹치면 감면세액이 큰 1건만 적용합니다(§180)

## 신청·추징 (계산에 반영하지 않음)
- 감면신청서(시행규칙 §3의2)를 제출해야 합니다
- 3년 내 미사용·다른 용도·매각, 최초 사용일부터 2년 계속 미사용이면 추징합니다`}
          legalBasis={[ACQUISITION_BUSINESS.SECTION_58_3_1, ACQUISITION_BUSINESS.SECTION_58_3_2, ACQUISITION_BUSINESS.DECREE_29_2]}
        />
      }
    >
      <div className="space-y-3">
        {f.on && (
          <>
            <div data-testid="startup-kind">
              <p className={labelCls}>구분</p>
              <RadioCardGroup<"startup_sme" | "startup_venture">
                name="startupKind"
                tone="violet"
                layout="inline"
                value={form.startupKind}
                onChange={(v) => set("startupKind", v)}
                options={[
                  { value: "startup_sme", label: "창업중소기업 (§58의3①)", testId: "startup-kind-sme" },
                  { value: "startup_venture", label: "창업벤처중소기업 (§58의3②)", testId: "startup-kind-venture" },
                ]}
              />
            </div>
            <div data-testid="startup-date">
              <label className={labelCls}>{dateLabel}</label>
              <DateInput value={form.startupDate} onChange={(v) => set("startupDate", v)} />
              <p className={hintCls}>2021.1.1.~2029.12.31. 창업분만 계산합니다 — 그 전 창업은 종전 규정, 그 뒤는 일몰 후 창업입니다</p>
            </div>
            {f.venture && (
              <div data-testid="startup-venture-confirm-date">
                <label className={labelCls}>벤처기업 최초 확인일</label>
                <DateInput value={form.ventureConfirmDate} onChange={(v) => set("ventureConfirmDate", v)} />
                <p className={hintCls}>창업일부터 3년 이내에 벤처기업으로 확인받아야 하며, 취득 기간은 이 확인일부터 셉니다</p>
              </div>
            )}
            <YesNoField
              label="청년창업기업 (대표자 15~34세)"
              name="startupYouth"
              testId="startup-youth"
              value={form.startupYouth}
              onChange={(v) => set("startupYouth", v)}
              hint="창업 당시 대표자 나이(병역 기간 최대 6년 차감) · 법인은 지배주주등으로서 최대주주·최대출자자여야 합니다 — 「예」이면 취득 기간이 5년입니다 (시행령 §29의2②)"
            />
            {preview && <p data-testid="startup-period-preview" className="text-xs">{preview}</p>}
            {f.outsideCongestion && (
              <YesNoField
                label="창업 장소가 과밀억제권역 밖"
                name="startupOutsideCongestion"
                testId="startup-outside-congestion"
                value={form.startupOutsideCongestion}
                onChange={(v) => set("startupOutsideCongestion", v)}
                hint="창업중소기업은 창업한 장소가 수도권정비계획법상 과밀억제권역 밖이어야 합니다(창업벤처중소기업은 이 요건이 없습니다) — 취득 부동산의 소재를 묻는 「법인·특수」 단계의 「과밀억제권역 소재」와 별개의 질문입니다"
              />
            )}
            {f.regionInputs && (
              <>
                <RegionField
                  testId="startup-founded-region"
                  label="창업한 곳의 시·군·구"
                  code={form.startupFoundedRegionCode}
                  onChange={(v) => set("startupFoundedRegionCode", v)}
                  hint="2027.1.1. 이후 취득은 수도권 밖(수도권 인구감소지역 포함)에서 창업해야 합니다 — 2027.1.1. 전에 과밀억제권역 밖 수도권에서 창업한 기업은 종전 요건을 따릅니다"
                />
                <RegionField
                  testId="startup-property-region"
                  label="취득 부동산이 있는 시·군·구"
                  code={form.startupPropertyRegionCode}
                  onChange={(v) => set("startupPropertyRegionCode", v)}
                  hint="인구감소지역이면 취득세를 면제합니다(창업중소기업만) — 수도권(인구감소지역 제외) 부동산은 2027.1.1. 전에 수도권에서 창업한 기업만 대상입니다"
                />
              </>
            )}
            <div data-testid="startup-industry">
              <p className={labelCls}>창업 업종 (§58의3④)</p>
              <RadioCardGroup<StartupIndustry>
                name="startupIndustry"
                tone="violet"
                layout="stack"
                columns={3}
                value={form.startupIndustry}
                onChange={(v) => set("startupIndustry", v)}
                options={INDUSTRY_OPTIONS.map((o) => ({ ...o, testId: `startup-industry-${o.value}` }))}
              />
            </div>
            <YesNoField
              label="업종 안 제외 항목에 해당"
              name="startupIndustryExcluded"
              testId="startup-industry-excluded"
              value={form.startupIndustryExcluded}
              onChange={(v) => set("startupIndustryExcluded", v)}
              hint="정보통신업의 비디오물 감상실 운영업·뉴스 제공업·가상자산 매매중개업, 창작·예술의 자영예술가 등 제외 업종입니다 — 「예」이면 감면하지 않습니다"
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="startup-not-excluded-case"
              title="창업으로 보지 않는 경우(§58의3⑥)가 아님"
              description="승계·자산인수, 개인사업자의 법인 전환, 폐업 후 같은 사업 재개, 같은 종류 사업의 확장·업종 추가가 아닙니다 · 선택하지 않으면 감면하지 않습니다"
              checked={form.startupNotExcludedCase}
              onCheckedChange={(v) => set("startupNotExcludedCase", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="startup-same-business"
              title="창업일 당시 업종의 사업을 계속 영위하기 위한 취득"
              description="창업일 당시의 업종을 계속하기 위한 취득이며 다른 업종용 취득이 아닙니다 · 선택하지 않으면 감면하지 않습니다"
              checked={form.startupSameBusiness}
              onCheckedChange={(v) => set("startupSameBusiness", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="startup-sme"
              title="중소기업"
              description="「중소기업기본법」 §2 중소기업입니다 · 선택하지 않으면 감면하지 않습니다"
              checked={form.startupSme}
              onCheckedChange={(v) => set("startupSme", v)}
            />
            {f.venture && (
              <ToggleCard
                tone="violet"
                size="sm"
                data-testid="startup-venture-qualified"
                title="창업벤처 대상 기업(시행령 §29의2④)"
                description="시행령 §29의2④의 창업벤처중소기업 요건을 충족합니다 · 선택하지 않으면 감면하지 않습니다"
                checked={form.startupVentureQualified}
                onCheckedChange={(v) => set("startupVentureQualified", v)}
              />
            )}
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="startup-direct-use-whole"
              title="취득 부동산 전부를 직접 사용"
              description="일부를 임대하거나 다른 업종에 쓰면 직접 사용 부분만 면적 안분해야 해 이 계산기 범위 밖입니다 · 선택하지 않으면 감면하지 않습니다"
              checked={form.startupDirectUseWhole}
              onCheckedChange={(v) => set("startupDirectUseWhole", v)}
            />
            {f.minTaxPrior && (
              <CurrencyInput
                label="1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계 (원, 없으면 0)"
                value={form.minTaxSameOwnerPriorTax}
                onChange={(v) => set("minTaxSameOwnerPriorTax", v)}
                hint="면제 감면은 산출세액(합산 포함)이 200만원을 넘으면 100분의 85 감면 — 지방세특례제한법 §177의2 (공장 이전·민간임대·재개발 감면과 같은 칸)"
                data-testid="startup-min-tax-prior"
              />
            )}
          </>
        )}
        <StackBanner testId="startup-stack-banner" others={others} />
        <ToneCard tone="amber" title="신청·추징 주의사항">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            감면신청서(지방세특례제한법 시행규칙 §3의2)를 제출해야 하며, 취득일부터 3년 내 미사용·다른 용도 사용·매각, 최초 사용일부터 2년 계속 미사용이면 감면세액이 추징됩니다.
            {" "}이 계산기는 추징을 계산하지 않습니다.
          </p>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
