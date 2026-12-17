"use client";

import { useMemo } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { resolveFirstHomeRegime } from "@/lib/tax-engine/acquisition-first-home-era";
import { isFirstHomeSmallTierInForce } from "@/lib/tax-engine/acquisition-first-home-era";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";
import { format } from "@/lib/tax-engine/utc-date";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { SELF_CULTIVATION_LAND_KIND_LABEL } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import { Step5BirthJeonse } from "./Step5BirthJeonse";
import { Step5RentalBusiness } from "./Step5RentalBusiness";
import { Step5Replacement } from "./Step5Replacement";
import { Step5UrbanRedevelopment } from "./Step5UrbanRedevelopment";
import {
  infoBannerCls,
  warnBannerCls,
  isSelfCultivationVisible,
  isRentalReductionVisible,
  isReplacementReductionVisible,
  isUrbanRedevReductionVisible,
  resolveSelfCultivationLandKind,
  type FormState,
} from "./shared";

const SMALL_TIER_REASON =
  "소형주택 300만원 한도는 2025.1.1. 이후 취득분부터입니다 (법률 제20632호) — 이 취득일은 해당하지 않습니다.";
const DEPOP_TIER_REASON = `인구감소지역 주택(${ACQUISITION.FIRST_HOME_DEPOP_HOUSE})은 2026.1.1. 이후 취득분부터입니다 — 이 취득일은 해당하지 않습니다.`;

interface Step5Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  isHousing: boolean;
  isIndividual: boolean;
  isGiftLike: boolean;
}

/**
 * Step 5: 감면 확인
 * - 생애최초 주택 구매 감면 (violet)
 * - 소형주택 한도 300만원
 * - 자경농지 50% 감면 (violet)
 * - 농특세 읍·면 지역 분기 (violet)
 * - 공유지분 취득 정보
 * tone: violet (감면·자격 정보)
 */
export function Step5({
  form,
  set,
  isHousing,
  isIndividual,
}: Step5Props) {
  // 지특법 §36의3 연혁 구간 — 엔진 단일 소스(`acquisition-first-home-era.ts`)에 화면 취득일을 넣는다.
  // 날짜 칸이 비면 엔진은 오늘을 쓴다.
  const firstHomeRegime = useMemo(
    () => resolveFirstHomeRegime(formAcquisitionDate(form) ?? format(localTodayAsUtc(), "yyyy-MM-dd")),
    [form],
  );
  const smallTierInForce = isFirstHomeSmallTierInForce(firstHomeRegime);
  const depopTierInForce = firstHomeRegime === "small_300_depop";
  const firstHomeUnavailable = firstHomeRegime === "before_36_3" || firstHomeRegime === "sunset";
  // 지특령 §3②3호 지목 — 「토지」는 농지 조성용 임야(§6①), 농지는 논·밭·과수원/목장용지 선택
  const landKind = resolveSelfCultivationLandKind(form);
  const isForest = landKind === "forest";
  const landKindLabel = SELF_CULTIVATION_LAND_KIND_LABEL[landKind];
  const landSubject = isForest ? "임야" : "농지";
  return (
    <div className="space-y-4">
      {/* 생애최초 주택 감면 */}
      {isHousing && isIndividual ? (
        <ToggleCard
          tone="violet"
          title="생애최초 주택 구매 감면 신청"
          description={
            firstHomeRegime === "pre_19232"
              ? "지방세특례제한법 §36의3 — 2022.6.20. 이전 취득: 1억5천만원 이하 면제 · 초과 50% 경감"
              : firstHomeRegime === "small_300_depop"
                ? "지방세특례제한법 §36의3 — 최대 200만원 (소형·인구감소지역 주택 300만원) · 본인(대한민국 국민)이 거주할 목적으로 취득"
                : "지방세특례제한법 §36의3 — 최대 200만원 (소형주택 300만원)"
          }
          checked={form.isFirstHome}
          onCheckedChange={(v) => set("isFirstHome", v)}
          trailing={
            <TaxHelp
              title="생애최초 주택 감면 (지특법 §36의3)"
              summary="취득일에 따라 요건과 감면액이 다릅니다. 추징 주의."
              details={`## 취득일별 요건 (지특법 §36의3)
- **2020.7.9. 이전**: §36의3 적용 전 (2020.7.10. 이후 최초 취득분부터 — 법률 제17474호 부칙 제4조)
- **2020.7.10.~2022.6.20.**: 무주택(2021.12.31.까지는 세대원 전원, 2022.1.1.부터 본인·배우자) + **부부 합산소득 7천만원 이하** + 취득 당시의 가액 **3억 원(수도권 4억 원) 이하** → 1억 5천만 원 이하 **면제**, 초과 **50% 경감**
- **2022.6.21.~**: 본인·배우자 무주택 + **12억 원 이하** → 최대 **200만 원** 감면 (법률 제19232호 부칙 제5조)
- **2025.1.1.~**: 소형주택(전용 60㎡ 이하·3억 원(수도권 6억 원) 이하 아파트 외 공동주택·도시형 생활주택·다가구 호수) 최대 **300만 원**
- **2026.1.1.~**: 인구감소지역 주택도 300만 원 · 본인(대한민국 국민)이 거주할 목적 · 2028.12.31.까지
- 미성년자(2021년까지 20세 미만) 취득은 제외

## 주택이 있어도 「소유한 사실이 없는 경우」로 보는 경우 (§36의3③)
- 상속으로 받은 주택 공유지분(부속토지 지분 포함)을 모두 처분한 경우
- 도시지역 밖 또는 면 지역(수도권 제외)의 20년 이상 된 단독주택·85㎡ 이하 단독주택·상속 주택을 가진 사람이 그 지역에 살다가 다른 지역으로 이주한 경우 — 감면 주택 취득 전 또는 취득일부터 3개월 이내에 처분한 경우만
- 전용면적 20㎡ 이하 주택을 소유하고 있거나 처분한 경우 (둘 이상이면 제외)
- 시가표준액 100만원 이하 주택을 소유하고 있거나 처분한 경우
- 전세사기피해주택(§36의4①)을 소유하고 있거나 처분한 경우
- 임차인으로 1년 이상 상시 거주한 소형주택(①1호, 2억 원·수도권 3억 원 이하)을 2024.1.1.~2025.12.31.에 취득해 이 감면을 받은 경우 (추징된 경우 제외)

## 추징 사유 (§36의3④)
- **2026.1.1. 이후 취득**: 취득일부터 **3년 이내** 매각·증여(배우자 지분 제외)·다른 용도(임대 포함) 사용 — 임대인 지위를 승계했고 그 임차인이 계속 거주하며 남은 임대차기간이 1년 이내이면 그 만료일부터 3년
- **그 전 취득**: 3개월 내 상시 거주 미개시·3개월 내 추가 주택 취득(2021년까지는 1가구 1주택 미충족)·상시 거주 3년 미만 상태의 매각·증여·다른 용도 사용`}
              legalBasis={ACQUISITION.FIRST_HOME_REDUCTION}
            />
          }
        >
          {firstHomeUnavailable && (
            <div className={warnBannerCls}>
              {firstHomeRegime === "before_36_3"
                ? "이 취득일(2020.7.9. 이전)에는 §36의3 감면이 적용되지 않습니다. 구 §36의2(2013년 생애최초 주택 면제·생애최초 주택 구입 신혼부부 경감)는 이 계산기가 계산하지 않습니다."
                : "현행 §36의3①은 2028.12.31.까지 취득분을 감면합니다. 그 뒤 취득은 감면 기한 연장 여부를 확인하세요."}
            </div>
          )}

          {firstHomeRegime === "pre_19232" && (
            <ToggleCard
              tone="violet"
              size="sm"
              title="부부 합산소득 7천만원 이하"
              description="2022.6.20. 이전 취득 — 취득자와 배우자의 급여·상여 등 일체의 소득 합계 (종전 §36의3①·②). 선택하지 않으면 감면하지 않습니다. 수도권 4억/수도권 외 3억 한도는 3단계 「수도권 소재」로 판정합니다."
              checked={form.firstHomeIncomeWithin70M}
              onCheckedChange={(v) => set("firstHomeIncomeWithin70M", v)}
            />
          )}

          <ToggleCard
            tone="violet"
            size="sm"
            title="소형주택 (감면 한도 300만원)"
            description="전용 60㎡ 이하·3억 원(수도권 6억 원) 이하 아파트 외 공동주택·도시형 생활주택·다가구 호수 (§36의3①1호 가~다목) — 「물건 상세」 전용면적·취득가액·「중과 분기」 수도권 소재와 대조합니다"
            checked={form.isSmallHouseFirstHome}
            onCheckedChange={(v) => set("isSmallHouseFirstHome", v)}
            // 300만원 구간 밖이면 켤 수 없다 — 다른 취득일에서 켜 둔 값은 끌 수 있게 열어 둔다(엔진은 200만원으로 계산·고지)
            disabled={!smallTierInForce && !form.isSmallHouseFirstHome}
            disabledReason={SMALL_TIER_REASON}
          />
          {!smallTierInForce && form.isSmallHouseFirstHome && (
            <div className={warnBannerCls}>{SMALL_TIER_REASON} 끄면 이 안내가 사라집니다.</div>
          )}

          <ToggleCard
            tone="violet"
            size="sm"
            title="인구감소지역 주택 (감면 한도 300만원)"
            description={`인구감소지역에 있는 주택 — 면적·가액 요건 없음 · 2026.1.1. 이후 취득 (${ACQUISITION.FIRST_HOME_DEPOP_HOUSE})`}
            checked={form.isDepopulationAreaFirstHome}
            onCheckedChange={(v) => set("isDepopulationAreaFirstHome", v)}
            // 소형주택 토글과 같은 패턴 — 구간 밖에서 켜 둔 값은 끌 수 있게 열어 둔다(엔진은 200만원으로 계산·고지)
            disabled={!depopTierInForce && !form.isDepopulationAreaFirstHome}
            disabledReason={DEPOP_TIER_REASON}
          />
          {!depopTierInForce && form.isDepopulationAreaFirstHome && (
            <div className={warnBannerCls}>{DEPOP_TIER_REASON} 끄면 이 안내가 사라집니다.</div>
          )}

          <div className={warnBannerCls}>
            <strong>추징 주의사항</strong><br />
            {firstHomeRegime === "small_300_depop"
              ? "취득일부터 3년 이내 매각·증여하거나 다른 용도(임대 포함)로 사용하면 감면세액이 추징됩니다 (§36의3④)."
              : "취득일부터 3개월 내 상시 거주 시작 + 상시 거주 3년 미만 상태의 매각·증여·다른 용도 사용 금지. 위반 시 감면세액이 추징됩니다 (§36의3④)."}
          </div>
        </ToggleCard>
      ) : isHousing && !isIndividual ? (
        <div className={infoBannerCls}>
          법인·국가·비영리법인 취득은 생애최초·출산·양육·전세사기피해자 주택 감면 대상이 아닙니다.
        </div>
      ) : null}

      {/* 출산·양육(§36의5) · 전세사기피해자(§36의4) — 정액 공제형 */}
      {isHousing && isIndividual && <Step5BirthJeonse form={form} set={set} />}

      {/* 민간임대사업자(§31·§31의3) — 공동주택·오피스텔·임대형기숙사 신축/분양, 건축할 토지 */}
      {isRentalReductionVisible(form) && <Step5RentalBusiness form={form} set={set} />}

      {/* 토지수용 등 대체취득(§73) — 주택·토지·농지·건물 + 매매·신축·공매경매·교환 */}
      {isReplacementReductionVisible(form) && <Step5Replacement form={form} set={set} />}

      {/* 주거환경개선·재개발(§74④⑤) — 주택·토지·농지·건물 + 신축·매매 */}
      {isUrbanRedevReductionVisible(form) && <Step5UrbanRedevelopment form={form} set={set} />}

      {/* 자경농지 50% 감면 — 농지(논·밭·과수원·목장용지) 또는 농지 조성용 임야 */}
      {isSelfCultivationVisible(form) && (
        <ToggleCard
          tone="violet"
          title={isForest ? "자경농민의 농지 조성용 임야 50% 감면 신청" : "자경농지 50% 감면 신청"}
          description={
            isForest
              ? "지방세특례제한법 §6① — 자경농민이 관계 법령에 따라 농지를 조성하기 위하여 취득하는 임야 · 2026.12.31.까지 취득분"
              : "지방세특례제한법 §6① — 자경농민의 농지 취득 · 2026.12.31.까지 취득분"
          }
          checked={form.isSelfCultivatedFarmer}
          onCheckedChange={(v) => set("isSelfCultivatedFarmer", v)}
          trailing={
            <TaxHelp
              title="자경농지 취득세 감면 (지특법 §6①)"
              summary="자경농민이 직접 경작할 목적으로 취득하는 농지와 농지를 조성하기 위하여 취득하는 임야 — 취득세 50% 경감."
              details={`## 자경농민 (지특법 §6① · 시행령 §3①)
- **2년 이상 영농**에 종사 + 농지 소재 시·군·구(인접 포함) 또는 **30km 이내** 거주(2021.1.1. 전 취득은 20km)
- 직전 연도 **농업 외 종합소득금액이 기준 금액 미만** (2015.1.1. 이후 취득)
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
          <div className="space-y-3">
            {!isForest && (
              <div>
                <p className="text-xs font-medium mb-1">취득 농지 지목 (시행령 §3②3호 면적 한도)</p>
                <RadioCardGroup
                  name="selfCultivationLandKind"
                  layout="inline"
                  value={landKind === "pasture" ? "pasture" : "field"}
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
                  description="시행령 §3①3호 — 2015.1.1. 이후 취득에 적용. 선택하지 않으면 감면하지 않습니다"
                  checked={form.nonFarmIncomeBelowLimit}
                  onCheckedChange={(v) => set("nonFarmIncomeBelowLimit", v)}
                />
              </>
            )}
            <ToggleCard
              tone="violet"
              size="sm"
              title={`${landSubject}가 도시지역 밖에 있음`}
              description="시행령 §3②1호 — 개발제한구역·녹지지역은 도시지역 밖으로 봅니다. 선택하지 않으면 감면하지 않습니다"
              checked={form.farmlandOutsideUrbanArea}
              onCheckedChange={(v) => set("farmlandOutsideUrbanArea", v)}
            />
            <ToggleCard
              tone="violet"
              size="sm"
              title={`${landSubject} 소재 시·군·구 또는 인접 시·군·구 거주`}
              description="해당하면 아래 거리 요건과 무관하게 거주 요건을 충족합니다 (시행령 §3①2호·②2호)"
              checked={form.residesInSameOrAdjacentJurisdiction}
              onCheckedChange={(v) => set("residesInSameOrAdjacentJurisdiction", v)}
            />
            <div>
              <p className="text-xs font-medium mb-1">{landSubject} 소재지 ~ 거주지 거리 (km)</p>
              <DecimalInput
                value={form.farmlandLocationDistance}
                onChange={(v) => set("farmlandLocationDistance", v)}
                placeholder="소재지에서 거주지까지 거리"
                unit="km"
                disabled={form.residesInSameOrAdjacentJurisdiction}
              />
            </div>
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
            {landKind === "field" && (
              <ToggleCard
                tone="violet"
                size="sm"
                title="농업진흥지역 안의 논·밭·과수원"
                description="면적 한도 20만㎡ (그 밖의 논·밭·과수원 3만㎡ — 시행령 §3②3호)"
                checked={form.isFarmlandPromotionArea}
                onCheckedChange={(v) => set("isFarmlandPromotionArea", v)}
              />
            )}
            <div className={warnBannerCls}>
              <strong>추징 주의사항</strong><br />
              정당한 사유 없이 취득일부터 2년이 지날 때까지 {isForest ? "농지 조성을 시작하지 않거나" : "직접 경작하지 않거나"}, 직접 경작한 기간이 2년 미만인 상태에서 매각·증여하거나 다른 용도로 사용하면 감면세액이 추징됩니다 (§6① 단서).
            </div>
          </div>
        </ToggleCard>
      )}

      {/* 농특세 읍·면 지역 분기 */}
      {isHousing && (
        <ToggleCard
          tone="violet"
          title="수도권 외 도시지역 외 읍·면 지역 소재"
          description="농특세 비과세 한도 100㎡ 적용 (기본 85㎡에서 확대) — 농어촌특별세법 시행령 §4⑤ · 「주택법」 §2 6호 국민주택 규모"
          checked={form.isRuralRegion}
          onCheckedChange={(v) => set("isRuralRegion", v)}
        />
      )}

      {/* 공유지분 취득 정보 */}
      {isHousing && (
        <ToggleCard
          tone="violet"
          title="지분 취득 (공유지분)"
          description="전체 소유권이 아닌 지분 취득 시 — 주택 매매 세율(1~3%)은 전체 주택 가액(지분 가액을 지분율로 나눈 값)으로 판정 (§11①8호 후단) · 1세대 판정에 영향 (§28의4④)"
          checked={parseFloat(form.acquisitionOwnershipShare) < 1}
          onCheckedChange={(v) => set("acquisitionOwnershipShare", v ? "0.5" : "1")}
        >
          <div>
            <label className="text-xs font-medium block mb-1">취득 지분율 (0~1)</label>
            <DecimalInput
              value={form.acquisitionOwnershipShare}
              onChange={(v) => set("acquisitionOwnershipShare", v)}
              placeholder="취득 지분율 (단독이면 1)"
              unit=""
            />
          </div>
          <ToggleCard
            tone="violet"
            size="sm"
            title="공동소유자 모두 동일 1세대"
            description="1세대 내 공유 → 1주택으로 산정 (§28의4④)"
            checked={form.coOwnersAllInHousehold}
            onCheckedChange={(v) => set("coOwnersAllInHousehold", v)}
          />
        </ToggleCard>
      )}

      <p className="text-xs text-muted-foreground pt-2">
        모든 입력이 완료되면 아래 <strong>취득세 계산</strong> 버튼을 눌러주세요.
      </p>
    </div>
  );
}
