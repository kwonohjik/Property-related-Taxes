"use client";

import { nonFarmIncomeLimitText } from "@/lib/tax-engine/acquisition-2027-notices";
import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { agriFieldFlags, isAgriLocationExemptKind } from "@/lib/calc/acquisition-agri-fields";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { resolveReturnFarmPeriod } from "@/lib/tax-engine/acquisition-agri-era";
import { residenceMaxKm } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import { ACQUISITION, ACQUISITION_AGRI } from "@/lib/tax-engine/legal-codes";
import type { AgriFacilityKind } from "@/lib/tax-engine/types/acquisition-agri.types";
import { warnBannerCls, type FormState } from "./shared";

interface Step5FarmProps {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";
const OUT_OF_RANGE_TEXT = {
  before_2011: "취득일이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(확인 필요).",
  sunset: "취득일이 감면 기한 뒤입니다 — 감면하지 않습니다.",
} as const;

/**
 * Step 5 보조: 농업 감면 묶음 — 자경농지(§6①) · 농업용 시설(§6②) · 귀농인(§6④)
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-agri-fields.ts`(④·⑧과 같은 소스),
 * 시점 구간·귀농 기간은 엔진 `acquisition-agri-era.ts`를 그대로 쓴다.
 * 입력 순서 = 엔진 판정 순서(신청 → 자경농민 자격 → 시설 종류·귀농 요건 → 소재지·면적).
 * 자경농민 자격·소재지·면적 칸은 세 카드가 공유한다 — §6① 신청을 끄고 §6④만 켜도 닿는다.
 */
export function Step5Farm({ form, set }: Step5FarmProps) {
  const f = useMemo(() => agriFieldFlags(form), [form]);
  const subject = f.subject;
  const ga = subject === "시설" ? "이" : "가";
  const isForest = f.landKind === "forest";
  const landKindLabel = isForest ? "임야" : f.landKind === "pasture" ? "목장용지" : "논·밭·과수원";
  const clause = subject === "시설" ? "§3④" : "§3②";
  const exempt = isAgriLocationExemptKind(form.agriFacilityKind);

  // 귀농일과 취득일의 관계 — 엔진 era 헬퍼를 그대로 호출하는 읽기 전용 미리보기(store 쓰기 없음)
  const period = useMemo(() => {
    if (!f.returnFarmer || !form.returnFarmDate.trim() || !hasAcquisitionDateInput(form)) return null;
    return resolveReturnFarmPeriod(f.acquisitionDate, form.returnFarmDate, f.returnRegime.parenthesisApplies);
  }, [f.returnFarmer, f.acquisitionDate, f.returnRegime.parenthesisApplies, form]);
  const periodText = period === null ? null
    : period.kind === "within_3y" ? `귀농일부터 ${period.days}일 뒤 취득 — 귀농일부터 3년 이내(${period.threeYearEnd}까지)입니다.`
    : period.kind === "within_60d" ? `취득일 ${period.days}일 뒤 귀농 — 취득일부터 60일 이내에 귀농인이 되는 경우(지방세특례제한법 §6④ 괄호)입니다.`
    : period.kind === "invalid_date" ? "귀농일 또는 취득일이 달력에 없는 날짜입니다."
    : form.returnFarmDate.slice(0, 10) <= f.acquisitionDate.slice(0, 10)
      ? `귀농일부터 3년(${period.threeYearEnd})이 지난 뒤 취득 — 기간 밖입니다.`
      : "귀농일이 취득일 뒤 60일을 넘거나 괄호가 적용되지 않는 시점(2022.1.1. 전 취득·귀농)입니다 — 기간 밖입니다.";

  return (
    <div className="space-y-4" data-testid="agri-farm-block">
      {/* §6① 자경농지 50% 감면 — 농지(논·밭·과수원·목장용지) 또는 농지 조성용 임야 */}
      {f.selfCultCard && (
        <ToggleCard
          tone="violet"
          title={isForest ? "자경농민의 농지 조성용 임야 50% 감면 신청" : "자경농지 50% 감면 신청"}
          description={
            isForest
              ? "지방세특례제한법 §6① — 자경농민이 관계 법령에 따라 농지를 조성하기 위하여 취득하는 임야 · 2029.12.31.까지 취득분"
              : "지방세특례제한법 §6① — 자경농민의 농지 취득 · 2029.12.31.까지 취득분"
          }
          checked={form.isSelfCultivatedFarmer}
          onCheckedChange={(v) => set("isSelfCultivatedFarmer", v)}
          trailing={
            <TaxHelp
              title="자경농지 취득세 감면 (지특법 §6①)"
              summary="자경농민이 직접 경작할 목적으로 취득하는 농지와 농지를 조성하기 위하여 취득하는 임야 — 취득세 50% 경감."
              details={`## 자경농민 (지특법 §6① · 시행령 §3①)
- **2년 이상 영농**에 종사 + 농지 소재 시·군·구(인접 포함) 또는 **30km 이내** 거주(2021.1.1. 전 취득은 20km)
- 직전 연도 **농업 외 종합소득금액이 기준 금액 미만** (2015.1.1. 이후 취득 — 2027.1.1. 이후는 농식품부 고시 제2026-89호의 4,700만원)
- 또는 **후계농업경영인·청년창업형 후계농업경영인**

## 대상 (§6① · 시행령 §3③)
- 농지(「지방세법 시행령」 §21): 논·밭·과수원, 축산용으로 쓰는 목장용지(축사·부대시설·초지·사료밭) — 물건 유형 「농지」
- 관계 법령에 따라 농지를 조성하기 위하여 취득하는 임야 — 물건 유형 「토지」

## 경감 기준 (시행령 §3②)
- 농지·임야가 **도시지역 밖**(개발제한구역·녹지지역은 밖으로 봄)
- 농지·임야 소재 시·군·구(인접 포함) 또는 **30km 이내** 거주
- 본인·배우자가 이미 소유한 것과 새로 취득하는 것을 합한 면적이 지목별로 **논·밭·과수원 3만㎡**(농업진흥지역 **20만㎡**) · **목장용지 25만㎡** · **임야 30만㎡** 이내 — 초과부분만 경감 제외

## 추징 (§6① 단서)
- 정당한 사유 없이 취득일부터 **2년**이 지날 때까지 직접 경작하지 않거나 농지 조성을 시작하지 않는 경우
- 직접 경작한 기간이 **2년 미만**인 상태에서 매각·증여하거나 다른 용도로 사용하는 경우`}
              legalBasis={ACQUISITION.SELF_CULTIVATION_REDUCTION}
            />
          }
        >
          <div className={warnBannerCls}>
            <strong>추징 주의사항</strong><br />
            정당한 사유 없이 취득일부터 2년이 지날 때까지 {isForest ? "농지 조성을 시작하지 않거나" : "직접 경작하지 않거나"}, 직접 경작한 기간이 2년 미만인 상태에서 매각·증여하거나 다른 용도로 사용하면 감면세액이 추징됩니다 (§6① 단서).
          </div>
        </ToggleCard>
      )}

      {/* §6② 농업용 시설 50% 감면 */}
      {f.facilityCard && (
        <ToggleCard
          tone="violet"
          data-testid="agri-facility-card"
          title="농업용 시설 50% 감면 신청"
          description="지방세특례제한법 §6② — 자경농민이 농업용으로 직접 사용할 시설 · 취득세 50% 경감 · 2029.12.31.까지 취득분 (시설의 부지인 토지는 대상이 아닙니다)"
          checked={form.isAgriFacilityReduction}
          onCheckedChange={(v) => set("isAgriFacilityReduction", v)}
          trailing={
            <TaxHelp
              title="농업용 시설 취득세 감면 (지특법 §6②)"
              summary="자경농민이 농업용으로 직접 사용하기 위하여 취득하는 양잠·버섯재배용 건축물, 온실, 축산 시설, 창고, 농산물 선별처리시설 — 취득세 50% 경감."
              details={`## 대상 시설 (§6②)
- 1호: 양잠 또는 버섯재배용 건축물 · 고정식 온실
- 2호: 가축을 사육하는 시설 및 그 부속시설(2021.1.1.~ 시행령 §3⑤ — 사육시설·소독 및 방역 시설·착유실·집란실 · 가축분뇨 배출시설·정화시설)
- 3호: 창고(저온창고·상온창고·농기계보관용 창고만 해당) · 농산물 선별처리시설
- 시설을 취득하는 경우에 적용합니다 — 시설의 부지인 토지에는 적용하지 않습니다

## 자경농민 · 시설 기준 (시행령 §3①·④)
- 자경농민: 2년 이상 영농 · 후계농업경영인 등(§6①과 같음) + **본인이 경작하는 농지** 소재 시·군·구(연접) 또는 30km 이내 거주
- 2019.1.1.~ 시설 소재지가 **도시지역 밖** + 시설 소재 시·군·구(연접) 또는 **20km(2021.1.1.~ 30km)** 이내 거주
- 고정식 온실·축산 시설은 시행령 §3④2호 단서에 「소재지에 관한 제한을 받지 않는다」고 정합니다 — 이 계산기는 주소지 거리만 묻지 않고 도시지역 밖 요건은 묻습니다(단서 범위 해석례 미확인 · 확인 필요)

## 추징
- 직접 사용 기간 등 사후관리는 지방세특례제한법 §178 — 계산 입력은 없습니다`}
              legalBasis={[ACQUISITION_AGRI.SECTION_6_2, ACQUISITION_AGRI.DECREE_3_4]}
            />
          }
        >
          {f.facilityOutOfRange && f.facilityRegime.outOfRange && (
            <div className={warnBannerCls}>{OUT_OF_RANGE_TEXT[f.facilityRegime.outOfRange]}</div>
          )}
          {f.facility && !f.facilityRegime.criteriaApplies && (
            <p className={hintCls}>취득일이 2019.1.1. 전입니다 — 시설 소재지·주소지 기준(시행령 §3④)은 그 이후 취득분부터 적용되어 묻지 않습니다.</p>
          )}
        </ToggleCard>
      )}

      {/* §6④ 귀농인 50% 감면 */}
      {f.returnCard && (
        <ToggleCard
          tone="violet"
          data-testid="return-farmer-card"
          title="귀농인 취득세 50% 감면 신청"
          description="지방세특례제한법 §6④ — 귀농일부터 3년 이내 취득하는 농지·임야·농업용 시설(2022.1.1.~ 시설 포함) · 취득세 50% 경감 · 2027.12.31.까지 취득분"
          checked={form.isReturnFarmerReduction}
          onCheckedChange={(v) => set("isReturnFarmerReduction", v)}
          trailing={
            <TaxHelp
              title="귀농인 취득세 감면 (지특법 §6④)"
              summary="농촌으로 이주한 귀농인이 직접 경작·사용할 목적으로 귀농일부터 3년 이내에 취득하는 농지·임야·농업용 시설 — 취득세 50% 경감."
              details={`## 귀농인 (시행령 §3⑥) — 세 요건을 모두 갖출 것
- 농촌 외의 지역에서 귀농일 **1년 이전부터 전입신고를 하고 계속 실제 거주**(2018.1.1.~ 문언 · 그 전은 「귀농일 전까지 계속하여 1년 이상 실제 거주」)
- 귀농일 전까지 계속하여 **1년 이상 농업에 종사하지 않았을 것**
- 농촌에 **전입신고를 하고 실제 거주**

## 귀농일 (시행령 §3⑦)
새로 이주한 해당 농촌으로 **전입신고를 하고 거주를 시작한 날**입니다.

## 기간
- 귀농일부터 **3년 이내** 취득
- 2022.1.1. 이후: 농지·임야·농업용 시설을 취득한 사람이 **취득일부터 60일 이내에 귀농인이 되는 경우**도 포함
- 2022.1.1. 전 취득은 귀농일 전에 취득한 것은 감면요건을 충족하지 못한 것으로 봅니다(조세심판원 2013지0463)

## 기준 (2022.1.1. 이후 취득)
농지·임야는 시행령 §3② 기준(도시지역 밖·주소지 거리·면적 한도), 농업용 시설은 시행령 §3④ 기준을 적용합니다.

## 추징 (계산 범위 밖)
주소 이전·농업 외 소득(시행령 §3⑧⑨)·미경작·매각·증여 등 — 계산 입력은 없고 결과 화면에 고지합니다.`}
              legalBasis={[ACQUISITION_AGRI.SECTION_6_4, ACQUISITION_AGRI.DECREE_3_6, ACQUISITION_AGRI.DECREE_3_7]}
            />
          }
        >
          <div className="space-y-3">
            {f.returnOutOfRange && f.returnRegime.outOfRange && (
              <div className={warnBannerCls}>{OUT_OF_RANGE_TEXT[f.returnRegime.outOfRange]}</div>
            )}
            {f.returnFarmer && (
              <>
                <div>
                  <p className="text-xs font-medium mb-1">귀농일 (새로 이주한 농촌에 전입신고를 하고 거주를 시작한 날)</p>
                  <DateInput value={form.returnFarmDate} onChange={(v) => set("returnFarmDate", v)} data-testid="return-farm-date" />
                </div>
                {periodText && (
                  <p data-testid="return-farm-period" className={hintCls}>{periodText}</p>
                )}
                <ToggleCard
                  tone="violet"
                  size="sm"
                  title="농촌 외 지역에서 귀농일 1년 이전부터 전입신고하고 계속 실제 거주"
                  description="시행령 §3⑥1호 — 선택하지 않으면 감면하지 않습니다"
                  checked={form.returnFarmerPriorResidence}
                  onCheckedChange={(v) => set("returnFarmerPriorResidence", v)}
                />
                <ToggleCard
                  tone="violet"
                  size="sm"
                  title="귀농일 전까지 계속하여 1년 이상 농업에 종사하지 않음"
                  description="시행령 §3⑥2호 — 선택하지 않으면 감면하지 않습니다"
                  checked={form.returnFarmerNoFarming1yr}
                  onCheckedChange={(v) => set("returnFarmerNoFarming1yr", v)}
                />
                <ToggleCard
                  tone="violet"
                  size="sm"
                  title="농촌에 전입신고를 하고 실제 거주"
                  description="시행령 §3⑥3호 — 선택하지 않으면 감면하지 않습니다"
                  checked={form.returnFarmerRuralResidence}
                  onCheckedChange={(v) => set("returnFarmerRuralResidence", v)}
                />
                {!f.returnRegime.criteriaApplies && (
                  <p className={hintCls}>취득일이 2022.1.1. 전입니다 — 소재지·주소지·면적 기준(시행령 §3②)은 그 이후 취득분부터 귀농인에게 적용되어 묻지 않습니다.</p>
                )}
              </>
            )}
            <div className={warnBannerCls}>
              <strong>추징 주의사항</strong><br />
              귀농일부터 3년 이내 주민등록 주소지를 소재지 시·군·구(연접) 또는 30km 밖으로 옮기거나, 농업 외 소득이 기준 이상이거나, 직접 경작·사용 기간이 짧은 상태에서 매각·증여·다른 용도로 사용하면 감면세액이 추징됩니다.
            </div>
          </div>
        </ToggleCard>
      )}

      {f.selfCultAndReturn && (
        <div data-testid="agri-6-1-6-4-banner" className={warnBannerCls}>
          자경농지(§6①)와 귀농인(§6④) 감면은 함께 적용되지 않고(지방세특례제한법 §180) 감면세액이 큰 1건만 적용됩니다.
        </div>
      )}

      {/* 자경농민 자격 — §6①·§6② */}
      {f.qualification && (
        <ToneCard tone="violet" title="자경농민 자격 (지방세특례제한법 시행령 §3①)" bodyClassName="space-y-3" >
          <div data-testid="agri-farm-qualification" className="space-y-3">
            <ToggleCard
              tone="violet"
              size="sm"
              title="후계농업경영인·청년창업형 후계농업경영인"
              description="해당하면 2년 영농·소득 요건(시행령 §3①) 대신 자경농민으로 봅니다"
              checked={form.isSuccessorFarmer}
              onCheckedChange={(v) => set("isSuccessorFarmer", v)}
            />
            {!form.isSuccessorFarmer && (
              <>
                <div>
                  <p className="text-xs font-medium mb-1">영농 종사 연수 (년)</p>
                  <DecimalInput
                    value={form.farmingYears}
                    onChange={(v) => set("farmingYears", v)}
                    placeholder="영농 종사 연수"
                    unit="년"
                  />
                </div>
                <ToggleCard
                  tone="violet"
                  size="sm"
                  title="직전 연도 농업 외 종합소득금액이 기준 금액 미만"
                  description={`시행령 §3①3호 — 이 취득일의 기준 금액은 ${nonFarmIncomeLimitText(f.acquisitionDate)}입니다. 2015.1.1. 이후 취득에 적용. 선택하지 않으면 감면하지 않습니다`}
                  checked={form.nonFarmIncomeBelowLimit}
                  onCheckedChange={(v) => set("nonFarmIncomeBelowLimit", v)}
                />
              </>
            )}
            {f.nearOwnFarmland && (
              <ToggleCard
                tone="violet"
                size="sm"
                title="본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내에 거주"
                description="시행령 §3①2호 — 시설이 아니라 본인이 경작하는 농지를 기준으로 봅니다. 선택하지 않으면 감면하지 않습니다"
                checked={form.farmerResidesNearOwnFarmland}
                onCheckedChange={(v) => set("farmerResidesNearOwnFarmland", v)}
              />
            )}
          </div>
        </ToneCard>
      )}

      {/* 시설 종류 — §6②·§6④(시설) */}
      {f.facilityKind && (
        <ToneCard tone="violet" title="시설 종류 (지방세특례제한법 §6②)" bodyClassName="space-y-3">
          <div data-testid="agri-facility-kind">
            <RadioCardGroup<AgriFacilityKind | "">
              name="agriFacilityKind"
              tone="violet"
              layout="stack"
              columns={2}
              value={form.agriFacilityKind}
              onChange={(v) => set("agriFacilityKind", v)}
              options={[
                { value: "greenhouse", label: "고정식 온실", description: "§6②1호 · 소재지 제한 없음(시행령 §3④2호 단서)", testId: "agri-facility-kind-greenhouse" },
                { value: "sericulture_mushroom", label: "양잠·버섯재배용 건축물", description: "§6②1호", testId: "agri-facility-kind-sericulture_mushroom" },
                {
                  value: "livestock",
                  label: "축산 시설",
                  description: f.facilityRegime.livestockListed
                    ? "§6②2호 · 사육시설·소독 및 방역 시설·착유실·집란실 · 가축분뇨 배출시설·정화시설(시행령 §3⑤)"
                    : "§6②2호 · 축사·축산폐수 및 분뇨 처리시설",
                  testId: "agri-facility-kind-livestock",
                },
                { value: "warehouse", label: "창고", description: "§6②3호 · 저온·상온·농기계보관용 창고만 해당", testId: "agri-facility-kind-warehouse" },
                { value: "sorting", label: "농산물 선별처리시설", description: "§6②3호", testId: "agri-facility-kind-sorting" },
              ]}
            />
          </div>
        </ToneCard>
      )}

      {/* 소재지·면적 — §6①(농지·임야) · §6②·§6④(시설 2019.1.1.~·2022.1.1.~) · §6④(농지·임야 2022.1.1.~) */}
      {f.outsideUrban && (
        <ToneCard tone="violet" title={`소재지·면적 요건 (지방세특례제한법 시행령 ${clause})`} bodyClassName="space-y-3">
          <div data-testid="agri-farm-location" className="space-y-3">
            {f.farmArea && !isForest && (
              <div>
                <p className="text-xs font-medium mb-1">취득 농지 지목 (시행령 §3②3호 면적 한도)</p>
                <RadioCardGroup
                  name="selfCultivationLandKind"
                  layout="inline"
                  value={f.landKind === "pasture" ? "pasture" : "field"}
                  onChange={(v) => set("selfCultivationLandKind", v)}
                  options={[
                    { value: "field", label: "논·밭·과수원", description: "3만㎡ (농업진흥지역 20만㎡)" },
                    { value: "pasture", label: "목장용지", description: "축산용 · 25만㎡" },
                  ]}
                />
              </div>
            )}
            <ToggleCard
              tone="violet"
              size="sm"
              title={`${subject}${ga} 도시지역 밖에 있음`}
              description={`시행령 ${clause}1호 — 개발제한구역·녹지지역은 도시지역 밖으로 봅니다. 선택하지 않으면 감면하지 않습니다`}
              checked={form.farmlandOutsideUrbanArea}
              onCheckedChange={(v) => set("farmlandOutsideUrbanArea", v)}
            />
            {f.residence ? (
              <>
                <ToggleCard
                  tone="violet"
                  size="sm"
                  title={`${subject} 소재 시·군·구 또는 인접 시·군·구 거주`}
                  description={`해당하면 아래 거리 요건과 무관하게 거주 요건을 충족합니다 (시행령 ${subject === "시설" ? "§3④2호" : "§3①2호·②2호"})`}
                  checked={form.residesInSameOrAdjacentJurisdiction}
                  onCheckedChange={(v) => set("residesInSameOrAdjacentJurisdiction", v)}
                />
                <div>
                  <p className="text-xs font-medium mb-1">{subject} 소재지 ~ 거주지 거리 (km)</p>
                  <DecimalInput
                    value={form.farmlandLocationDistance}
                    onChange={(v) => set("farmlandLocationDistance", v)}
                    placeholder="소재지에서 거주지까지 거리"
                    unit="km"
                    disabled={form.residesInSameOrAdjacentJurisdiction}
                  />
                  <p className={hintCls}>이 취득일의 거리 한도는 {residenceMaxKm(f.acquisitionDate)}km입니다</p>
                </div>
              </>
            ) : exempt ? (
              <p data-testid="agri-facility-residence-exempt" className={hintCls}>
                고정식 온실·축산 시설은 시행령 §3④2호 단서에 따라 시설 소재지에 관한 제한을 받지 않아 주소지 거리는 묻지 않습니다. 도시지역 밖 요건(1호)은 묻습니다 — 단서가 1호까지 면제하는지 해석례를 찾지 못했습니다(확인 필요).
              </p>
            ) : null}
            {f.farmArea && (
              <>
                <div>
                  <p className="text-xs font-medium mb-1">취득 {landKindLabel} 면적 (㎡)</p>
                  <DecimalInput
                    value={form.farmlandArea}
                    onChange={(v) => set("farmlandArea", v)}
                    placeholder="취득 면적"
                    unit="㎡"
                  />
                </div>
                <div>
                  <p className="text-xs font-medium mb-1">본인·배우자가 이미 소유한 {landKindLabel} 면적 (㎡ · 도시지역 안 포함 · 없으면 0)</p>
                  <DecimalInput
                    value={form.existingFarmlandArea}
                    onChange={(v) => set("existingFarmlandArea", v)}
                    placeholder="이미 소유한 면적"
                    unit="㎡"
                  />
                </div>
                {f.promotion && (
                  <ToggleCard
                    tone="violet"
                    size="sm"
                    title="농업진흥지역 안의 논·밭·과수원"
                    description="면적 한도 20만㎡ (그 밖의 논·밭·과수원 3만㎡ — 시행령 §3②3호)"
                    checked={form.isFarmlandPromotionArea}
                    onCheckedChange={(v) => set("isFarmlandPromotionArea", v)}
                  />
                )}
              </>
            )}
          </div>
        </ToneCard>
      )}
    </div>
  );
}
