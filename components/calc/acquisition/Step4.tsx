"use client";

import { useMemo } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isLuxuryReductionExcluded } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import { burdenedGiftSpecialRateIssue, burdenedGiftWholeSpecialRate, BURDENED_GIFT_WHOLE_SPECIAL_RATE_NOTICE } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import type { FormState } from "./shared";

interface Step4Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  isHousing: boolean;
  isCorporation: boolean;
  isLand: boolean;
}

/**
 * Step 4: 법인·특수 분기
 * - 사치성 + 대도시 법인 중복 (§13⑦)
 * - 법인·공장 중과 (§13①②)
 * - 세율특례 §15 (9종)
 * tone: rose (사치성·법인 중과) / violet (세율특례)
 */
export function Step4({
  form,
  set,
  isCorporation,
}: Step4Props) {
  // §13⑦ 카드는 §13⑤ 중과 대상 사치성일 때만(2023.3.14. 이후 별장 제외 · 유형·날짜 모르면 유지) — ④ 전송 술어와 같다
  const isLuxury = useMemo(
    () => isLuxuryReductionExcluded({ isLuxuryProperty: form.isLuxuryProperty, luxuryType: form.luxuryType }, formAcquisitionDateAnyProperty(form) ?? undefined),
    [form],
  );

  const burdenedSpecialIssue = burdenedGiftSpecialRateIssue(form);
  const burdenedWholeSpecial = burdenedGiftWholeSpecialRate(form);

  return (
    <div className="space-y-4">
      {/* 사치성 + 대도시 법인 중복 §13⑦ */}
      {isLuxury && isCorporation && (
        <ToggleCard
          tone="rose"
          title="사치성 + 대도시 법인 중복 중과 (§13⑦)"
          description="사치성 재산 + 대도시 법인 중과(§13②) 동시 적용 시 별도 산식"
          checked={form.isCorpMetroSurcharge}
          onCheckedChange={(v) => set("isCorpMetroSurcharge", v)}
        >
          <div className="rounded-md bg-rose-50/70 border border-rose-200 p-2 text-xs text-rose-700 space-y-1 dark:text-rose-300 dark:bg-rose-950/40">
            <p>주택: 기본세율 + 12%p (§13⑦ 단서 — 예: 9억 초과 3% → 15%)</p>
            <p>주택 외: 기본세율 × 3 + 4%p (예: 토지 4% → 16%)</p>
          </div>
        </ToggleCard>
      )}

      {/* 법인·공장 중과 §13①② */}
      {isCorporation && (
        <ToneCard
          tone="rose"
          sectionNum={1}
          title="법인·공장 중과 (§13①②)"
          bodyClassName="space-y-3"
          titleExtra={
            <TaxHelp
              title="본점·주사무소 중과 vs 산업단지 (§13①②)"
              summary="과밀억제권역 내 본점·주사무소 신증축은 표준세율+4%p. 산업단지는 제외."
              details={`## 과밀억제권역 대도시 법인 중과 (지방세법 §13①②)

## §13① — 본점·주사무소 신증축
과밀억제권역 내 본점·주사무소 용도로 부동산을 신축·증축:
- **세율: 표준세율 + 중과기준세율(2%) × 200% = 표준세율 + 4%p**
- 예: 토지 4% → 8%, 건물 신축 2.8% → 6.8%

## §13① — 공장 신설·증설 (산업단지·공업지역 제외)
과밀억제권역 내 산업단지 외 지역에 공장 신설·증설:
- 토지 매매: 4% + 4%p = **8%**
- 건물 원시취득: 2.8% + 4%p = **6.8%**
- 토지·건물 분리 과세

## §13② — 대도시 법인 (설립 5년 이내)
과밀억제권역 내 법인 설립·전입 후 5년 이내:
- **세율: 표준세율 × 3 (중과기준세율 × 200% 공제)**
- 예: 토지 4% × 3 = **12%**

## 산업단지 제외
산업입지법에 따른 산업단지 소재 법인은 §13②단서 적용 — 중과 배제.

## §13⑦ 사치성+대도시 법인 중복
- 주택: 기본세율 + 12%p
- 주택 외: 기본세율 × 3 + 4%p`}
              legalBasis={["지방세법 제13조 제1항", "지방세법 제13조 제2항"]}
            />
          }
        >
          {/* 과밀억제권역 */}
          <ToggleCard
            tone="rose"
            title="과밀억제권역 소재"
            description="수도권정비계획법 §6①1호 — 대도시 법인 중과의 전제 조건"
            checked={form.isMetropolitanCongestion}
            onCheckedChange={(v) => set("isMetropolitanCongestion", v)}
          />

          {/* 본점·주사무소 신증축 */}
          {form.isMetropolitanCongestion && (
            <ToggleCard
              tone="rose"
              size="sm"
              title="본점·주사무소 신증축 용도 (§13①)"
              description="과밀억제권역 내 본점·주사무소 신증축 → 표준세율 + 4%p"
              checked={form.isHeadquarterNewBuild}
              onCheckedChange={(v) => set("isHeadquarterNewBuild", v)}
            />
          )}

          {/* 비도시형 공장 */}
          <ToggleCard
            tone="rose"
            title="공장 신설·증설 (§13①)"
            description="과밀억제권역 내 산업단지 외 공장 신설·증설 — 토지·건물 세율 분리 적용"
            checked={form.isNonUrbanFactory}
            onCheckedChange={(v) => set("isNonUrbanFactory", v)}
          >
            <div>
              <p className="text-xs font-medium mb-1">공장 구성요소</p>
              <RadioCardGroup
                tone="rose"
                layout="inline"
                name="factoryComponent"
                value={form.factoryComponent}
                onChange={(v) => set("factoryComponent", v)}
                options={[
                  { value: "land", label: "토지 (매매 4% + 4%p = 8%)" },
                  { value: "building", label: "건물 (원시 2.8% + 4%p = 6.8%)" },
                  { value: "combined", label: "토지+건물 합산" },
                ]}
              />
            </div>
          </ToggleCard>

          {/* 5년 이내 법인 */}
          {form.isMetropolitanCongestion && (
            <ToggleCard
              tone="rose"
              size="sm"
              title="법인 설립·대도시 전입 후 5년 이내 (§13②)"
              description="대도시 법인 표준세율 × 3 중과 적용"
              checked={form.isWithin5YearsOfEstablishment}
              onCheckedChange={(v) => set("isWithin5YearsOfEstablishment", v)}
            />
          )}

          {/* 중과제외업종 */}
          <ToggleCard
            tone="violet"
            title="§13②단서 중과제외업종"
            description="사회기반시설·은행업·해외건설 등 9종 — 법인 대도시 중과 적용 제외"
            checked={!!form.excludedBusinessType}
            onCheckedChange={(v) => set("excludedBusinessType", v ? "infrastructure" : "")}
          >
            <RadioCardGroup
              tone="violet"
              layout="stack"
              name="excludedBusinessType"
              value={form.excludedBusinessType}
              onChange={(v) => set("excludedBusinessType", v)}
              options={[
                { value: "infrastructure", label: "사회기반시설사업" },
                { value: "bank", label: "은행업" },
                { value: "overseas_construction", label: "해외건설업" },
                { value: "housing_construction", label: "주택건설업 (주택법§4)" },
                { value: "telecom", label: "전기통신업" },
                { value: "high_tech", label: "첨단기술업" },
                { value: "distribution", label: "유통산업" },
                { value: "transport", label: "운송사업" },
                { value: "gov_funded", label: "국가출자 20% 이상" },
              ]}
            />
          </ToggleCard>

          {/* 휴면법인 */}
          <ToggleCard
            tone="rose"
            title="휴면법인 인수"
            description="과점주주 도달 시점 = 법인 설립 시점 기산 — 5년 이내로 간주"
            checked={form.isDormantCorpAcquisition}
            onCheckedChange={(v) => set("isDormantCorpAcquisition", v)}
          >
            <div>
              <p className="text-xs font-medium mb-1">휴면법인 유형</p>
              <RadioCardGroup
                tone="rose"
                layout="stack"
                name="dormantCorpType"
                value={form.dormantCorpType}
                onChange={(v) => set("dormantCorpType", v)}
                options={[
                  { value: "dissolved", label: "해산 법인" },
                  { value: "deemed_dissolved", label: "해산간주 법인" },
                  { value: "closed", label: "폐업 법인" },
                  { value: "re_registered_1yr", label: "폐업 후 재사업자등록 1년 이내" },
                  { value: "no_continue_reg_1yr", label: "계속등기 없이 1년 경과" },
                  { value: "officer_50pct_change", label: "임원 50% 이상 교체" },
                ]}
              />
            </div>

            {/* 과점주주 도달일 — 휴면법인 인수 시 5년 기산 기준 */}
            {form.isDormantCorpAcquisition && (
              <div className="mt-2">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-xs font-medium">과점주주 도달일 (선택)</p>
                  <TaxHelp
                    title="과점주주 도달일 (지방세법 시행령 §27②③)"
                    summary="휴면법인 인수는 최초로 과점주주가 된 때 이루어진 것으로 보며(§27②), 그 시점 이후 5년 이내 부동산 취득이 대도시 법인 중과 대상입니다(§27③)."
                    details={`## 휴면법인 인수 시점 (지방세법 시행령 §27②)
휴면법인의 인수는 그 법인의 **과점주주(지방세기본법 §46제2호)가 최초로 된 때** 이루어진 것으로 봅니다.

## 5년 기산 (지방세법 시행령 §27③)
대도시 법인 설립·설치·전입 이후 **5년 이내**에 취득하는 부동산이 §13② 대도시 법인 중과 대상입니다.
따라서 과점주주 도달일(= 휴면법인 인수일)이 기준이 되어 5년 이내 취득으로 처리됩니다.`}
                    legalBasis="지방세법 시행령 제27조"
                  />
                </div>
                <DateInput
                  value={form.majorShareholderDate ?? ""}
                  onChange={(v) => set("majorShareholderDate", v)}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  입력 시 과점주주 도달일 기준으로 5년 이내 취득으로 처리됩니다.
                </p>
              </div>
            )}
          </ToggleCard>
        </ToneCard>
      )}

      {/* 세율특례 §15 */}
      <ToneCard
        tone="violet"
        sectionNum={2}
        title="세율특례 §15① (7호)"
        bodyClassName="space-y-3"
        titleExtra={
          <TaxHelp
            title="세율특례 §15① (7호)"
            summary="해당 사유는 표준세율에서 중과기준세율(2%)을 뺀 세율 적용. §13②(대도시 법인) 동시 시 (표준세율−2%)×3."
            details={`## 세율특례 7호 (지방세법 §15①)
- 1호 환매등기 병행 매매의 환매
- 2호 상속 1가구 1주택·감면대상 농지 (가목·나목)
- 3호 법인 적격합병 (법인세법 §44②③)
- 4호 공유물·합유물 분할·공유권 해소 지분이전
- 5호 건축물의 이전
- 6호 민법상 재산분할
- 7호 그 밖의 형식적 취득 — 벌채용 입목 (시행령 §30①)

## 산식
표준세율 − 중과기준세율(2%). §13②(대도시 법인) 동시 적용 시 (표준세율 − 2%) × 3(§15① 단서). 다만 공유물·합유물 분할(당초 지분 이내)은 행정안전부 운영 예규 법13-5 2호에 따라 §13② 비해당으로 보아 본문 특례 세율만 적용합니다(확인 필요). §13①(본점·공장) 중과 대상이면 §15 배제.

공유물·합유물 분할의 표준세율은 §11①5호·6호 1천분의 23(2.3%)이라 특례 세율은 2.3% − 2% = 0.3%입니다. 이혼 재산분할은 무상취득(§11①2호 3.5%)으로 보아 취득원인을 매매나 부담부증여로 입력해도 3.5% − 2% = 1.5%입니다.

부담부증여에서는 재산분할과 벌채용 입목만 고를 수 있습니다. 두 경우 모두 채무 부분을 나누지 않고 전체를 한 세율로 계산합니다. 환매·상속·합병·공유물분할·건축물 이전은 증여로 취득하는 경우가 아니라 함께 적용할 수 없습니다.

사치성 재산(§13⑤)이 함께 해당하면 §13⑤·§13⑦의 기준은 §15① 특례 세율이 아니라 §11·§12 표준세율이고, §15① 세율과 비교해 §16⑤에 따라 높은 세율을 적용합니다(직접 해석례가 없어 확인 필요).`}
            legalBasis="지방세법 제15조"
          />
        }
      >
        <p className="text-xs text-muted-foreground">
          해당 시 기본세율에서 중과기준세율(2%) 차감 적용
        </p>
        <ToggleCard
          tone="violet"
          title="세율특례 §15 해당"
          description="환매권·상속 1가구1주택·법인합병·공유물분할·건물이전 등"
          checked={!!form.specialRateType}
          onCheckedChange={(v) => set("specialRateType", !v ? "" : form.acquisitionCause !== "burdened_gift" ? "inheritance_one_house" : form.propertyType === "standing_tree" ? "timber" : "divorce_division")}
        >
          <RadioCardGroup
            tone="violet"
            layout="stack"
            name="specialRateType"
            value={form.specialRateType}
            onChange={(v) => set("specialRateType", v)}
            options={[
              { value: "redemption", label: "환매등기 병행 매매의 환매 (§15①1호)" },
              { value: "inheritance_one_house", label: "상속 1가구 1주택 (§15①2호 가목)" },
              { value: "corp_merger", label: "법인 적격합병 (§15①3호)" },
              { value: "co_ownership_split", label: "공유물·합유물 분할 (§15①4호)" },
              { value: "building_relocation", label: "건축물 이전 (§15①5호)" },
              { value: "divorce_division", label: "이혼 재산분할 (§15①6호)" },
              { value: "timber", label: "입목 취득 — 벌채용 원목 (§15①7호·시행령 §30①)" },
            ]}
          />

          {burdenedSpecialIssue && (
            <ToneCard tone="rose" className="mt-2">
              <p data-testid="burdened-special-rate-issue" className="text-xs">{burdenedSpecialIssue}</p>
            </ToneCard>
          )}
          {burdenedWholeSpecial && (
            <ToneCard tone="amber" className="mt-2">
              <p data-testid="burdened-special-rate-notice" className="text-xs">{BURDENED_GIFT_WHOLE_SPECIAL_RATE_NOTICE[burdenedWholeSpecial]}</p>
            </ToneCard>
          )}

          {/* 상속 1가구 1주택 상세 */}
          {form.specialRateType === "inheritance_one_house" && (
            <div className="mt-2 space-y-2">
              <ToggleCard
                tone="violet"
                size="sm"
                title="1가구 1주택 충족"
                description="상속인이 상속 개시일 현재 1가구 1주택자인 경우 (지법 §15①2호 가목) — 고급주택은 제외 (시행령 §29①)"
                checked={form.isOneHouseHousehold}
                onCheckedChange={(v) => set("isOneHouseHousehold", v)}
              />
              <ToggleCard
                tone="violet"
                size="sm"
                title="자경농지 상속 특례"
                description="피상속인이 자경한 농지 상속 (§15①2호 나목 — 지특법 §6① 감면대상 농지)"
                checked={form.isSelfCultivatedFarmlandInheritance}
                onCheckedChange={(v) => set("isSelfCultivatedFarmlandInheritance", v)}
              />
            </div>
          )}
        </ToggleCard>
      </ToneCard>
    </div>
  );
}
