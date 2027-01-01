"use client";

/**
 * ② 양도 대상 주택 (P4-2b-2 · 2026-09-23 재배치)
 *
 * UI 설계 §3.3 · 계획서 `docs/00-pm/one-house-judgment-step-reorder.plan.md`.
 *
 * ## 🔑 파일명은 `Step3`인데 화면은 **2번째**다
 *
 * 순서를 뒤집은 이유는 `OneHouseJudgmentCalculator.tsx`의 `STEPS` 주석에 있다 —
 * 이 화면이 받는 `acquisitionDate`·`transferDate`를 ③ 보유 주택 화면이 소비하기 때문이다.
 * 파일명 유지는 저장소 관례(유닛 9파일이 경로로 import).
 *
 * ## 🔴 「양도 대상 주택 선택」 위젯은 만들지 않는다 (계획서 §20.4)
 *
 * 설계 초안은 ③ 명부에서 양도 대상을 고르는 `RadioCardGroup`을 두려 했으나, 명부는
 * **「다른 보유 주택」**이라 거기에 양도 대상이 들어 있지 않다
 * (`HousesListSection.tsx:529`). API 변환 층이 `id:"selling"` 행을 앞에 붙이며 그 행의
 * 취득일·기준시가·지역을 전부 `assets[0]`에서 읽는다. ⇒ 양도 대상은 **여기서 직접** 받는다.
 */
import { mergeRentalState } from "@/lib/calc/merge-rental-carveout-form";
import { judgmentSaleAssetView } from "@/lib/calc/judgment-sale-asset-view";
import { isRebuildJudgmentDate } from "@/lib/calc/selling-house-origin-scope";
import { JudgmentOwnershipShareField } from "./JudgmentOwnershipShareField";
import { JUDGMENT_HOUSING_SCOPE_HINT } from "@/lib/calc/judgment-scope-hints";
import { JUDGMENT_SALE_PRICE_WHOLE_HOUSE_HINT } from "@/lib/calc/judgment-scope-hints";
import { JUDGMENT_SALE_PRICE_WHOLE_RIGHT_HINT } from "@/lib/calc/judgment-scope-hints";
import { RIGHT_TO_MOVE_IN_SCOPE_HINT } from "@/lib/calc/right-to-move-in-scope-hint";
import { UNREGISTERED_EXCLUSION_HINT } from "@/lib/calc/unregistered-exclusion-hint";
import { useMemo } from "react";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { DateInput } from "@/components/ui/date-input";
import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import { ResidencePeriodSection } from "@/components/calc/transfer/ResidencePeriodSection";
import { RentalHousingExceptionSection } from "@/components/calc/transfer/RentalHousingExceptionSection";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { RedevelopmentRightExemptionSection } from "@/components/calc/transfer/RedevelopmentRightExemptionSection";
import { InheritedSameHouseholdField } from "@/components/calc/transfer/InheritedSameHouseholdField";
import { GiftedSameHouseholdField } from "@/components/calc/transfer/GiftedSameHouseholdField";
import { WinWinRentalSpecialField } from "@/components/calc/transfer/WinWinRentalSpecialField";
import { winWinResidenceExemptForJudgment } from "@/lib/calc/one-house-extra-facts-payload";
import { UsageConversionField } from "./UsageConversionField";
import { NonHousingUseField } from "./NonHousingUseField";
import { judgmentUsageConversionStart } from "@/lib/calc/one-house-judgment-section-scope";
import { judgmentDemolishedDeclared, judgmentDemolishedVisible } from "@/lib/calc/one-house-demolished";
import { judgmentUsageChangedDeclared } from "@/lib/calc/one-house-usage-changed";
import { judgmentUsageChangedVisible } from "@/lib/calc/one-house-usage-changed";
import { isRegulatedByBjdCode } from "@/lib/tax-engine/data/regulated-areas";
import { highValueThresholdForDisplay, oneRightHighValueThresholdForDisplay } from "@/lib/calc/high-value-threshold-display";
import {
  calcEffectiveWasRegulatedAtAcquisition,
  calcGiftHouseholdBasis,
  calcResidenceJudgmentDate,
  calcStoredRegulatedFlags,
  GIFT_HOUSEHOLD_SCOPE_PRIMARY,
  regulatedAddressVerdicts,
  regulatedVerdictForAcquisition,
} from "@/lib/calc/effective-regulated-at-acquisition";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { DesignatedDistrictQuestion } from "@/components/calc/transfer/DesignatedDistrictQuestion";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { RegulatedAreaField } from "@/components/calc/transfer/RegulatedAreaField";
import { HousingStdPriceLookupField } from "@/components/calc/inputs/HousingStdPriceLookupField";
import type { JudgmentMenu } from "@/lib/calc/judgment-menu-flags";
import { sellingTransferStdPriceRequired } from "@/lib/calc/surcharge-price-criteria";
import { sellingHouseIsValueCriteria } from "@/lib/calc/surcharge-price-criteria";
import { surchargeJudgmentDateInScope } from "@/lib/calc/surcharge-price-criteria";

type Props = {
  form: OneHouseJudgmentFormData;
  onChange: (patch: Partial<OneHouseJudgmentFormData>) => void;
  /** 판정 메뉴 — 다주택 중과 판정은 2-C 안내와 양도 당시 기준시가 칸(M1)이 다르다(계획서 §5.3) */
  menu?: JudgmentMenu;
};

/**
 * 양도 주택 취득일 칸 안내 — 재개발·재건축으로 받은 신축주택은 조합원 경위로 갈린다(D-78).
 * 엔진 정본 `redevAptJudgmentAcquisitionDate`와 같은 규칙이다: 주택을 출자한 원조합원은 멸실 전 주택 취득일(기존주택의 연장),
 * 승계조합원·토지만 출자한 원조합원은 사용승인일. 판정 메뉴는 이 날짜를 「취득 당시」 조정대상지역 판정일·보유 기산일로 그대로 쓴다.
 */
const REDEV_HOUSE_ACQ_DATE_HINT =
  `재개발·재건축으로 받은 신축주택은 조합원 경위에 따라 다릅니다. ` +
  `주택(건물)을 출자한 원조합원은 헐기 전 종전주택 취득일을 넣으세요 — 멸실 전 주택과 보유·거주기간을 통산합니다(${REDEVELOPMENT.REDEV_RESIDENCE_AGGREGATION}). ` +
  `입주권을 승계받은 조합원은 사용승인일(임시사용승인·사실상 사용이 먼저면 그날 — ${TRANSFER.SELF_BUILT_ACQUISITION_DATE})을 넣으세요. ` +
  `토지만 출자한 원조합원도 사용승인일이며, 입주권 전환이 조정대상지역 지정 전이면 거주요건이 없을 수 있으니 양도세 계산기의 재개발 입력으로 확인하세요.`;

/** 입주권 양도의 취득일 칸 안내 — 원조합원은 종전 부동산 취득일(혼인 합가 선후 판정에도 쓴다), 승계조합원은 승계취득일이다. */
const RIGHT_SALE_ACQ_DATE_HINT =
  "입주권이 된 종전 부동산(주택·토지)을 취득한 날입니다. 관리처분계획 인가 뒤에 조합원에게서 입주권을 취득했다면 그 취득일을 넣으세요.";

export function Step3({ form, onChange, menu = "one_house" }: Props) {
  const primary = form.assets[0];
  /** 양도 대상이 조합원입주권인가 — §89①3호(주택)와 §89①4호(입주권)를 가르는 축이다. */
  const isRightSale = primary.assetKind === "right_to_move_in";

  /** 자산-수준 patch — `assets[0]`만 갈아 끼운다(계산기 Step4:613-617과 같은 형태). */
  const patchAsset = (patch: Record<string, unknown>) =>
    onChange({ assets: form.assets.map((a, i) => (i === 0 ? { ...a, ...patch } : a)) });

  /**
   * 취득 당시 조정대상지역 — **엔진과 같은 함수**로 미리 보여준다.
   *
   * 🔴 여기서 별도 판정식을 쓰면 dual-truth가 된다. `regulated-areas.ts` 머리 주석이
   *    「엔진·클라이언트 판별이 이 모듈의 데이터·헬퍼를 공유한다. 별도 매칭/판정 함수 재정의
   *    금지」라고 못 박았고, 엔진 쪽 소비처는
   *    `transfer-tax-exemption-holding.ts` `resolveWasRegulatedAtAcquisition`이다.
   *
   * 🔑 **`regionCode`가 있으면 엔진이 토글을 무시한다**(같은 함수 첫 분기 `if (input.regionCode)`). 그래서 주소가
   *    들어온 순간 토글을 읽기 전용 자동 판정으로 바꾼다 — 그러지 않으면 사용자가 켠 값이
   *    조용히 버려진다.
   */
  // 2026-11 리뷰 D-67 — 입주권 양도면 ②가 숨긴 주택 전용 사실(동일세대 상속·증여 세대 사실·용도변경)을 기준일에 쓰지 않는다(④와 같은 뷰).
  const basisAsset = useMemo(() => judgmentSaleAssetView(form), [form]);
  // 2026-11 리뷰 I-37 — 기준일·증여 basis를 여기서 다시 고르지 않는다. 메뉴 ④·⑧과 같은 leaf다:
  //   기준일 `calcResidenceJudgmentDate`(용도변경 → §154⑧3호 동일세대 상속 → 취득일 — 엔진 `resolveResidenceJudgmentDate` 순서),
  //   증여 basis `calcGiftHouseholdBasis`(결정 #38·#38-10 — 계속 같은 세대면 세대 보유 시작일과 증여일 둘 다 지정 중일 때만 해당).
  //   판정 메뉴에는 이월과세·재개발 APT 선택지가 없어 그 갈래는 닿지 않는다. 기준일은 아래 2-C 라벨과 자동 판정에만 쓴다.
  // 렌더마다 새 객체가 되면 아래 `regulatedVerdict` 메모 의존성이 매번 바뀌어 메모가 무의미하다 — 자산 객체가 같으면 같은 basis다.
  const giftBasis = useMemo(() => calcGiftHouseholdBasis(basisAsset, GIFT_HOUSEHOLD_SCOPE_PRIMARY), [basisAsset]);
  const residenceJudgmentDate = calcResidenceJudgmentDate(basisAsset);
  const conversionStart = judgmentUsageConversionStart(form);
  /** 2-C 라벨 — 기준일이 취득일이 아닌 갈래는 용도변경·헐기 전 주택 취득일(§154⑧1호)·동일세대 상속 보유 개시일이다. */
  const rebuildStart = !conversionStart && isRebuildJudgmentDate(basisAsset, residenceJudgmentDate);
  const sameHouseholdStart = !conversionStart && !rebuildStart && residenceJudgmentDate !== basisAsset.acquisitionDate;
  // 증여 basis가 있으면 후보일·결합 방식(`all`/`any`)까지 엔진 plan대로 읽는다 — 거울상(시작일에만 지정 중)·반대 방향도 엔진과 같은 값이다.
  const regulatedVerdict = useMemo(
    () =>
      regulatedVerdictForAcquisition({
        regionCode: primary.regionCode,
        regionInDesignatedDistrict: primary.regionInDesignatedDistrict,
        date: residenceJudgmentDate,
        giftHouseholdBasis: giftBasis,
      }),
    [primary.regionCode, primary.regionInDesignatedDistrict, residenceJudgmentDate, giftBasis],
  );
  /**
   * ⑳ 카드·입주권 카드가 읽는 「취득 당시 조정대상지역」 — 주소(법정동코드)가 있으면 위 2-C 자동 판정과 **같은 값**
   * (엔진은 코드가 있으면 숨은 토글 `form.wasRegulatedAtAcquisition`을 읽지 않는다). 원시 토글을 넘기면 같은 화면에서
   * 「조정대상지역 해당」과 반대로 「거주요건이 없습니다」가 뜨고 권고 경고가 사라진다(S10-6·S13-14).
   */
  /**
   * 법정동코드 없이 주소 문자열만 있으면 두 토글의 값은 **계산기 ④와 같은 leaf**다 — 안 만진 토글은 주소 판정값, 만진 토글은 그 값
   * (계획서 `judgment-menu-regulated-area-address.plan.md` Q-1·Q-2 a). ④·⑧도 같은 함수를 부른다. 저장값을 바꾸지 않고 화면이 파생한다.
   */
  const storedRegulated = calcStoredRegulatedFlags(form);
  const addressVerdicts = regulatedAddressVerdicts(form);
  // I-37 — 메뉴 ④(`buildOneHouseExemptionApiBody`)와 같은 호출이다.
  const wasRegulatedAtAcquisition = calcEffectiveWasRegulatedAtAcquisition(
    basisAsset,
    storedRegulated.wasRegulatedAtAcquisition,
    undefined,
    GIFT_HOUSEHOLD_SCOPE_PRIMARY,
  );

  /** ⑳ 카드 ③ 거주요건 표시용 상생임대 면제 — ⑧(`validateStep3`)과 같은 leaf·같은 사실. 카드 useMemo 의존성이라 객체를 메모한다. */
  const winWinResidenceExempt = winWinResidenceExemptForJudgment(form, form.transferDate, {
    acquisitionDate: primary.acquisitionDate,
    sameHouseholdInheritance:
      primary.acquisitionCause === "inheritance" && primary.decedentSameHouseholdBeforeInheritance === true,
  });
  const winWinResidenceFacts = useMemo(() => ({ winWinResidenceExempt }), [winWinResidenceExempt]);

  /**
   * 「양도 **당시**」 — 취득 당시와 **같은 규약**이다(F-3, 2026-09-25).
   *
   * 기준일만 `form.transferDate`로 바뀐다. 엔진 쪽 소비처 둘도 `regionCode`를 우선한다:
   *   · §155① 처분기한 — `transfer-tax-temporary-two-house-timing.ts`의 `resolveIsRegulatedAtTransfer`
   *   · 다주택 중과 — `multi-house-surcharge.ts:226` (양도일 기준)
   *
   * 🔴 종전에는 「취득 당시」만 자동 판정으로 바뀌고 이쪽은 수동 토글이라, **주소를 넣으면
   *    중과에서는 무시되는 토글**이 화면에 남아 있었다 — 형제 축에서 이미 고친 것과 같은 병이다.
   */
  const transferRegulatedVerdict = useMemo(() => {
    if (!primary.regionCode || !form.transferDate) return null;
    return isRegulatedByBjdCode(primary.regionCode, form.transferDate, primary.regionInDesignatedDistrict);
  }, [primary.regionCode, primary.regionInDesignatedDistrict, form.transferDate]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="② 양도 대상 주택"
        description="양도하려는 주택과 예정 조건을 입력하세요. 다른 보유 주택은 ③ 단계에서 입력합니다."
      />

      {/*
        🔴 **양도 대상 종류가 판정 조문을 가른다** (P4-3b).
           주택 → §89①3호(보유·거주요건·§155 각 항) · 조합원입주권 → §89①4호(가목·나목).
           엔진의 자산 게이트가 `propertyType !== "housing"`이라 이 선택이 곧 경로 선택이다.
        🔑 `redevSubject`를 함께 세운다 — §89①4호 카드의 노출 게이트가 그 값을 읽는다.
      */}
      <ToneCard tone="violet" sectionNum="2-A" title="양도 대상">
        <RadioCardGroup
          name="one-house-sale-target"
          tone="violet"
          layout="stack"
          options={[
            {
              value: "housing",
              label: "주택",
              description: `소득세법 §89①3호 — 보유 2년(조정대상지역 취득 시 거주 2년) 요건과 §155 각 항 특례로 판정합니다. ${JUDGMENT_HOUSING_SCOPE_HINT}`,
            },
            {
              value: "right_to_move_in",
              label: "조합원입주권",
              description: `소득세법 §89①4호 — 다른 주택·분양권 보유 여부와 인가일 기준 요건으로 판정합니다. ${RIGHT_TO_MOVE_IN_SCOPE_HINT}`,
            },
          ]}
          value={primary.assetKind === "right_to_move_in" ? "right_to_move_in" : "housing"}
          onChange={(v) =>
            patchAsset(
              v === "right_to_move_in"
                ? { assetKind: "right_to_move_in", redevSubject: "right" }
                : { assetKind: "housing" },
            )
          }
        />
        {/*
          잔금 전 멸실 특약(결정 #46) — 판정 메뉴 전용. ⑤·④·⑧ 게이트: `judgmentDemolishedVisible`·`judgmentDemolishedDeclared`
          (lib/calc/one-house-demolished.ts). 양도물건은 양도일(잔금청산일) 현황으로 판정한다(재산세제과-1543).
        */}
        {judgmentDemolishedVisible(form) && (
          <ToggleCard
            data-testid="one-house-demolished"
            data-field="demolishedBeforeBalance"
            checked={form.demolishedBeforeBalance}
            onCheckedChange={(demolishedBeforeBalance) => onChange({ demolishedBeforeBalance })}
            title="매매특약에 따라 잔금청산 전에 주택을 멸실(철거)합니다"
            description="양도물건은 양도일(잔금청산일) 현황으로 판정합니다. 2022.12.20. 이후 체결한 계약에서 잔금청산 전에 주택을 멸실하면 원칙적으로 주택이 아닌 토지의 양도로 봅니다(기획재정부 재산세제과-1543)."
            tone="violet"
          >
            {judgmentDemolishedDeclared(form) && (
              <div className="pt-1">
                <FieldCard
                  field="demolishedBeforeBalanceContractDate"
                  label="매매계약일"
                  required
                  hint="재작성한 계약이 있으면 그 계약의 체결일과 최초 계약의 체결일 중 어느 쪽인지 확인이 필요합니다"
                >
                  <DateInput
                    data-testid="one-house-demolished-contract-date"
                    value={form.demolishedBeforeBalanceContractDate}
                    onChange={(demolishedBeforeBalanceContractDate) => onChange({ demolishedBeforeBalanceContractDate })}
                  />
                </FieldCard>
              </div>
            )}
          </ToggleCard>
        )}
        {/*
          잔금 전 용도변경 특약(집행기준 89-154-3) — 판정 메뉴 전용. ⑤·④·⑧ 게이트: `judgmentUsageChangedVisible`·`judgmentUsageChangedDeclared`
          (lib/calc/one-house-usage-changed.ts). 2022.10.21.~2025.2.27. 계약은 양도일 현황으로 판정한다(재산세제과-1322).
          SR1225-08 — 다주택 중과 판정 메뉴는 2022.10.21. 이후 계약 전부를 양도일 현황으로 판정한다(메뉴별 설명).
        */}
        {judgmentUsageChangedVisible(form) && (
          <ToggleCard
            data-testid="one-house-usage-changed"
            data-field="usageChangedBeforeBalance"
            checked={form.usageChangedBeforeBalance}
            onCheckedChange={(usageChangedBeforeBalance) => onChange({ usageChangedBeforeBalance })}
            title="매매특약에 따라 잔금청산 전에 주택을 상가 등 주택 외 용도로 용도변경합니다"
            description={
              menu === "surcharge"
                ? "2022.10.21. 이후 계약은 양도일(잔금청산일) 현황으로 판정해 주택 양도로 보지 않습니다(기획재정부 재산세제과-1322 — 2025.2.28. 이후 계약은 정면 해석례가 없어 확인 필요). 그 전 계약은 매매계약일 현재로 판정합니다."
                : "2022.10.21.~2025.2.27. 계약은 양도일(잔금청산일) 현황으로 판정해 주택 양도로 보지 않습니다(기획재정부 재산세제과-1322). 그 밖의 계약은 매매계약일 현재로 판정합니다(소득세법 시행령 §154①)."
            }
            tone="violet"
          >
            {judgmentUsageChangedDeclared(form) && (
              <div className="pt-1">
                <FieldCard
                  field="usageChangedBeforeBalanceContractDate"
                  label="매매계약일"
                  required
                  hint="주택 일부만 용도변경해 주택과 주택 외 부분의 면적 비교가 바뀌는 경우(겸용주택)는 이 판정이 다루지 않습니다 — 확인 필요"
                >
                  <DateInput
                    data-testid="one-house-usage-changed-contract-date"
                    value={form.usageChangedBeforeBalanceContractDate}
                    onChange={(usageChangedBeforeBalanceContractDate) => onChange({ usageChangedBeforeBalanceContractDate })}
                  />
                </FieldCard>
              </div>
            )}
          </ToggleCard>
        )}
      </ToneCard>

      <ToneCard tone="amber" sectionNum="2-B" title={isRightSale ? "양도 대상 입주권" : "양도 대상 주택"}>
        {/*
          소재지 — **선택 입력**이다. 넣으면 조정대상지역을 읍·면·동·택지지구 예외까지
          정밀 판정하고(2-C), 넣지 않으면 2-C의 토글이 그대로 판정 근거가 된다.
          🔑 PNU 앞 10자리가 법정동코드다(계산기 `AssetSectionBasic.tsx:315-317`과 같은 leaf).
             ⑫ `propertySchema`가 `z.string().length(10)`을 요구하므로 **정확히 10자리**여야 한다.
        */}
        <FieldCard label="소재지" hint="선택 — 입력하면 조정대상지역을 자동 판정합니다">
          <AddressSearch
            value={
              {
                road: primary.addressRoad ?? "",
                jibun: primary.addressJibun ?? "",
                building: primary.buildingName ?? "",
                detail: primary.addressDetail ?? "",
                // MHS2612-MS-08 — 고른 동·호를 저장해 M1 공시가격 조회가 그 세대로 나간다(계산기 `AssetSectionBasic`과 같다).
                dong: primary.addressDong || undefined,
                ho: primary.addressHo || undefined,
                lng: "",
                lat: "",
              } satisfies AddressValue
            }
            onChange={(v) => {
              const patch: Record<string, unknown> = {
                addressRoad: v.road,
                addressJibun: v.jibun,
                buildingName: v.building,
                addressDetail: v.detail,
                addressDong: v.dong ?? "",
                addressHo: v.ho ?? "",
              };
              if (v.pnu && v.pnu.length >= 10) {
                patch.regionCode = v.pnu.slice(0, 10);
              } else if (v.pnu !== undefined || (!v.road && !v.jibun)) {
                /**
                 * 🔴 **주소를 바꿨는데 PNU가 없으면 이전 코드를 지운다**(OH-32).
                 *
                 * 「지우기」·「입력한 주소를 그대로 사용」은 `pnu: ""`를 보낸다
                 * (`address-search.tsx` `handleClear`·`handleUseTypedAddress`). 여기서 코드를 두면
                 * 사라진 주소로 조정대상지역이 판정되고(엔진은 `regionCode`를 토글보다 우선한다),
                 * 저신뢰 안내가 약속한 「지우면 토글이 나타난다」가 거짓이 된다.
                 *
                 * 🔑 `pnu`가 **아예 없는**(undefined) 호출은 상세주소·동호 변경이다 — 위젯이
                 *    `{ ...value, detail }`로 보내는데 이 화면의 `value`에는 `pnu`가 없다. 같은
                 *    물건이므로 코드를 지키고, 주소 자체가 빈 경우만 해제한다.
                 */
                patch.regionCode = "";
              }
              // 「지정 지구 안인가」 답은 그 소재지에 붙는다 — 법정동이 바뀌면 지운다.
              if (patch.regionCode !== undefined && patch.regionCode !== primary.regionCode) {
                patch.regionInDesignatedDistrict = undefined;
              }
              patchAsset(patch);
            }}
          />
        </FieldCard>
        <DesignatedDistrictQuestion
          regionCode={primary.regionCode}
          value={primary.regionInDesignatedDistrict}
          onChange={(regionInDesignatedDistrict) => patchAsset({ regionInDesignatedDistrict })}
          idSuffix="selling"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <FieldCard
            label="취득일"
            field="acquisitionDate"
            hint={
              isRightSale
                ? RIGHT_SALE_ACQ_DATE_HINT
                : (
                  <>
                    {REDEV_HOUSE_ACQ_DATE_HINT}
                    {primary && preDeemedResidenceStart(primary) && (
                      <span data-testid="one-house-acq-deemed-hint" className="mt-1 block">
                        1984.12.31. 이전에 취득한 주택(매매·상속·증여)은 1985.1.1.에 취득한 것으로 봅니다(소득세법 부칙 제8조 · 법률 제4803호) — 보유·거주기간은 그날부터 셉니다. 취득일과 입주일은 실제 날짜 그대로 입력하세요.
                      </span>
                    )}
                  </>
                )
            }
          >
            <DateInput
              data-testid="one-house-acq-date"
              value={primary?.acquisitionDate ?? ""}
              onChange={(acquisitionDate) => patchAsset({ acquisitionDate })}
            />
          </FieldCard>
          <FieldCard label="양도 예정일" field="transferDate">
            <DateInput
              data-testid="one-house-sale-date"
              value={form.transferDate}
              onChange={(transferDate) => onChange({ transferDate })}
            />
          </FieldCard>
        </div>
        {/*
          §154⑧3호 동일세대 상속 통산 (OH-18) — 보유기간 기산일을 옮기므로 취득일 바로 다음에 둔다
          (UI 순서 = 로직 순서). 입주권 양도에는 이 축이 없다 — ④·⑧과 같은 게이트.
        */}
        {!isRightSale && <InheritedSameHouseholdField asset={primary} onChange={patchAsset} crisisOrigin={menu === "surcharge"} />}
        {!isRightSale && <GiftedSameHouseholdField asset={primary} onChange={patchAsset} crisisOrigin={menu === "surcharge"} />}
        {/*
          §154⑤ 단서 — 비주택 → 주택 용도변경. 보유 기산·거주요건 기준일을 옮기므로 취득일 축 바로 뒤.
          입주권 양도에는 이 축이 없다 — ④·⑧과 같은 `judgmentUsageConversionStart` 게이트.
        */}
        {!isRightSale && <UsageConversionField asset={primary} onChange={patchAsset} />}
        {/* 보유 중 주택 외 용도 사용 기간(집행기준 89-154-24) — 보유 기산일을 옮기므로 같은 자리. 판정 메뉴 전용. */}
        <div data-field="nonHousingUse">
          <NonHousingUseField form={form} onChange={onChange} />
        </div>

        <FieldCard
          field="contractTotalPrice"
          label={isRightSale ? "예상 양도가액 (입주권 전체)" : "예상 양도가액 (주택 전체)"}
          // 기준금액은 양도일 연혁(9억·6억·12억) — 엔진과 같은 leaf를 읽는다. 입주권 양도는 §89①4호의 연혁이 따로다(S01-9).
          // D-48 — 공동명의는 다른 사람 몫을 포함한 전체 가액(§156①). 본인 지분 가액을 넣으면 고가주택이 비과세로 뒤집힌다.
          hint={`${(isRightSale ? oneRightHighValueThresholdForDisplay : highValueThresholdForDisplay)(form.transferDate).label} 초과 여부(고가주택)를 판정하는 데 쓰입니다. ${isRightSale ? JUDGMENT_SALE_PRICE_WHOLE_RIGHT_HINT : JUDGMENT_SALE_PRICE_WHOLE_HOUSE_HINT}`}
        >
          <CurrencyInput
            data-testid="one-house-sale-price"
            label="예상 양도가액"
            hideLabel
            hideUnit
            value={form.contractTotalPrice}
            onChange={(contractTotalPrice) => onChange({ contractTotalPrice })}
          />
        </FieldCard>
        {/* 결정 Q-24(PR-20b) — 공동명의 지분은 판정이 아니라 세액 계산 넘기기용. 예상 양도가액(주택 전체) 바로 뒤. */}
        <JudgmentOwnershipShareField asset={primary} onChange={patchAsset} />
      </ToneCard>

      <ToneCard tone="rose" sectionNum="2-C" title="조정대상지역">
        {menu === "surcharge" ? (
          <p className="text-sm leading-relaxed">
            <b>양도일 현재</b> 조정대상지역에 있는 주택을 양도하면 다주택 중과 대상이 될 수 있습니다(소득세법 §104⑦).
            취득 당시 지정 여부는 함께 보여 드리는 1세대1주택 비과세 요약의 거주요건 판정에 쓰입니다.
          </p>
        ) : (
          <p className="text-sm leading-relaxed">
            <b>취득 당시</b> 조정대상지역이었다면 보유 2년에 더해 <b>거주 2년</b>이 필요합니다.
            양도 당시 지정 여부는 거주요건과 무관합니다.
          </p>
        )}

        {/*
          입주권 양도는 계산기 leaf가 「직접 만짐」 표지를 보지 않는다(§154① 판정 대상 아님) — 토글을 두면 판정 메뉴에서만 반영되고
          계산기로 넘기면 버려진다. 그래서 주소 문자열 판정도 코드 판정처럼 읽기 전용으로 보인다(Q-3 a).
        */}
        <RegulatedAreaField
          verdict={regulatedVerdict ?? (isRightSale ? (addressVerdicts.acquisition ?? null) : null)}
          addressVerdict={addressVerdicts.acquisition}
          autoLabel={
            conversionStart
              ? "주거용 사용 개시 당시 조정대상지역"
              : rebuildStart
                ? "헐기 전 주택 취득 당시 조정대상지역"
                : sameHouseholdStart
                  ? "동일세대 보유 개시 당시 조정대상지역"
                  : "취득 당시 조정대상지역"
          }
          autoTestId="one-house-regulated-auto"
          toggleTestId="one-house-was-regulated"
          toggleTitle={
            conversionStart
              ? "주거용으로 사용하기 시작한 당시 조정대상지역이었습니다"
              : rebuildStart
                ? "헐기 전 주택을 취득한 당시 조정대상지역이었습니다"
                : sameHouseholdStart
                  ? "피상속인과 동일세대로 보유하기 시작한 당시 조정대상지역이었습니다"
                  : "취득 당시 조정대상지역이었습니다"
          }
          checked={storedRegulated.wasRegulatedAtAcquisition}
          onCheckedChange={(wasRegulatedAtAcquisition) =>
            onChange({ wasRegulatedAtAcquisition, wasRegulatedAtAcquisitionTouched: true })
          }
        />

        <RegulatedAreaField
          verdict={transferRegulatedVerdict ?? (isRightSale ? (addressVerdicts.transfer ?? null) : null)}
          addressVerdict={addressVerdicts.transfer}
          autoLabel="양도 당시 조정대상지역"
          autoTestId="one-house-transfer-regulated-auto"
          toggleTestId="one-house-is-regulated"
          toggleTitle="양도 당시 조정대상지역입니다"
          checked={storedRegulated.isRegulatedArea}
          onCheckedChange={(isRegulatedArea) => onChange({ isRegulatedArea, isRegulatedAreaTouched: true })}
        />

        {/*
          M1 — 양도 주택의 양도 당시 기준시가. 계산기의 일반 매매·실가 경로에는 이 칸이 없어(V-7) 판정 메뉴가 받는다.
          가액기준 지역이면 §167의3①1호(3억 이하 불산입)를 가르므로 필수 — 칸·⑧이 같은 술어(`sellingTransferStdPriceRequired`).
          2주택이면 §167의10①9호(1억 이하) 판정에도 쓰인다.
        */}
        {menu === "surcharge" && !isRightSale && (
          <HousingStdPriceLookupField
            data-field="standardPriceAtTransfer"
            label="양도 당시 기준시가 (공시가격)"
            required={sellingTransferStdPriceRequired(form)}
            hint={
              // MHS2612-MS-60 — 2018-04-01 전 양도는 이 메뉴가 중과를 판정하지 않는다(날짜 범위 밖이면 가액기준 문구를 쓰지 않는다).
              !surchargeJudgmentDateInScope(form)
                ? "2018년 4월 1일 전 양도는 이 메뉴가 다주택 중과를 판정하지 않습니다"
                : sellingHouseIsValueCriteria(form)
                ? "가액기준 지역 주택입니다 — 양도 당시 기준시가 3억원 이하면 주택 수에 넣지 않습니다(소득세법 시행령 §167의3①1호)"
                : "지역기준 지역은 주택 수와 무관합니다 — 2주택이면 1억원 이하 소형주택 배제(§167의10①9호) 판정에 씁니다"
            }
            value={primary.standardPriceAtTransfer ?? ""}
            onChange={(standardPriceAtTransfer) => patchAsset({ standardPriceAtTransfer })}
            jibun={primary.addressJibun || undefined}
            dong={primary.addressDong || undefined}
            ho={primary.addressHo || undefined}
            referenceDate={form.transferDate || undefined}
            testidPrefix="surcharge-selling-std-price"
          />
        )}

        {/*
          V-5 — 양도 조합원입주권의 종전 주택의 가격. 입주권 양도는 중과가 없지만(주택이 아님) 보유 주택별 표는 「다른 주택을 대신 양도한다면」을
          보인다 — 그때 이 입주권은 보유 권리라 가액기준 지역이면 이 값이 주택 수 산입을 가른다. 선택 칸: 비우면 산입(④·route 같은 규칙).
        */}
        {menu === "surcharge" && isRightSale && (
          <FieldCard
            label="종전 주택의 가격 (선택)"
            hint="도시정비법 §74①5호 종전 주택의 가격(사업시행계획인가 고시가 있은 날을 기준으로 한 가격)입니다. 가액기준 지역이면 3억원 이하일 때 이 입주권을 주택 수에 넣지 않습니다(소득세법 시행령 §167의4②1호·§167의11②1호). 비우면 넣습니다."
          >
            <CurrencyInput
              data-testid="surcharge-selling-right-value"
              label="종전 주택의 가격"
              hideLabel
              hideUnit
              value={form.surchargeSellingRightValue}
              onChange={(surchargeSellingRightValue) => onChange({ surchargeSellingRightValue })}
            />
          </FieldCard>
        )}
      </ToneCard>

      {/*
        §89①4호 1세대1입주권 — **이 화면이 유일한 입력 경로**다 (P6-c-1).
        종전에는 계산기 `RedevelopmentBlock`도 같은 컴포넌트를 `mode="full"`로 띄웠으나,
        입력 4종이 전부 판정 사실이라 계산기 쪽을 읽기 전용 요약으로 바꿨다.
        🔑 §166 3분할 산식 입력은 애초에 이 컴포넌트가 아니라 `RedevelopmentBlock`이 갖는다 —
           세액 맥락(§95② 장기보유특별공제 구조 안내)도 그쪽으로 옮겼다.
      */}
      {isRightSale && (
        <RedevelopmentRightExemptionSection
          asset={primary}
          onChange={patchAsset}
          wasRegulatedAtAcquisition={wasRegulatedAtAcquisition}
          transferDate={form.transferDate}
          contractTotalPrice={form.contractTotalPrice}
        />
      )}

      {/*
        거주기간 — **자산-수준** 필드에 바인딩한다. 폼-전역 `residencePeriodMonths`는 이
        위젯이 건드리지 않는 옛 필드이고, 어댑터도 같은 leaf로 자산-수준을 읽는다.

        🔑 입주권 양도에는 띄우지 않는다 — §89①4호의 거주 축은 **인가일 기준 종전주택** 거주이고
           그 값은 위 카드의 `redevPriorHouseResidenceMonths`가 받는다. 둘 다 띄우면 사용자는
           같은 질문을 두 번 받고, 판정에는 그중 하나만 쓰인다.
      */}
      {!isRightSale && (
      <div data-field="residencePeriods">
        <ResidencePeriodSection
          residenceInputMode={primary.residenceInputMode}
          residencePeriods={primary.residencePeriods}
          residencePeriodMonthsAsset={primary.residencePeriodMonthsAsset}
          transferDate={form.transferDate}
          deemedStartDate={preDeemedResidenceStart(primary)}
          onChange={patchAsset}
        />
        {/* 개월 수 직접 입력에는 시점이 없어 용도변경 전 거주를 자를 수 없다(계산기 Step4 C-10b와 같은 안내 · 구간 입력은 ④가 자른다). */}
        {conversionStart && primary.residenceInputMode === "direct" && (
          <p data-testid="judgment-conversion-direct-residence-notice" className="mt-2 rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-caption leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            ⚠️ 주거용 사용 개시일({conversionStart}) 이후의 거주기간만 입력하세요. 그 전에는 주택이 아니었고, 거주기간은 주택에 거주한 기간만
            셉니다(「소득세법 시행령」 제154조 제1항). 입주일·퇴거일 구간으로 입력하면 자동으로 잘라 계산합니다.
          </p>
        )}
      </div>
      )}

      {/*
        미등기 — 엔진의 첫 관문이다(「소득세법」 §91① — 비과세 규정 배제). 계획서 step-reorder §5의 「거주기간 · 미등기」 순서대로 특례 칸보다 앞에 둔다
        (2026-11 리뷰 D-30 — 종전엔 화면 맨 끝이라 §154⑩ 답을 먼저 요구받았다).
      */}
      <ToggleCard
        data-testid="one-house-unregistered"
        checked={form.isUnregistered}
        onCheckedChange={(isUnregistered) => onChange({ isUnregistered })}
        title="미등기 양도자산입니다"
        description={`미등기 양도는 비과세(소득세법 §91①)와 감면(조세특례제한법 §129②)이 모두 배제됩니다. ${UNREGISTERED_EXCLUSION_HINT}`}
        tone="rose"
      />

      {/*
        ── §155의2 · §155의3 · §155⑳ — 거주요건을 면제하는 특례 3종 (2026-09-23 ③에서 이동) ──

        셋 다 **양도 대상 주택 자신**에 매달리고, 세 판정이 모두 위 「거주기간」 축을 면제한다.
        ⇒ 거주기간 바로 다음이 계산 로직 순서와도 맞다(UI 순서 = 로직 순서).

        🔑 ⑧ 검증도 함께 옮겼다(`validateStep3`). 다만 §155⑳ **이중입력 경고**만은
           `validateStep2`에 남겼다 — 조건이 `form.houses.length > 0`인데 명부는 ③에서
           입력되므로, 여기로 옮기면 명부 입력 시점에 평가되지 않아 경고가 죽는다.
      */}
      {/*
        §155의2 장기저당담보주택 — **양도 대상 주택**의 특례다(「…주택을 양도하는 경우 … 거주기간의 제한을 받지 아니한다」).
        입주권 양도(§89①4호)에는 적용 여지가 없어 엔진이 무시하므로(`transfer-tax-exemption.ts`의 `propertyType !== "housing"`)
        칸을 띄우지 않는다 — 켜 봐야 ⑧이 쓰이지 않는 필수값만 요구한다(S10-8). 상생임대와 같은 `judgmentSaleIsHousing` 게이트
        (⑤·④·⑧·사이드바).
      */}
      {!isRightSale && (
        <ToggleCard
          data-testid="one-house-long-term-mortgage"
          checked={form.longTermMortgageSpecial}
          onCheckedChange={(longTermMortgageSpecial) => onChange({ longTermMortgageSpecial })}
          title="장기저당담보주택 특례"
          description="주택을 담보로 연금을 받는 계약(역모기지) — 거주기간 요건이 면제됩니다"
          tone="violet"
          lawRefs={[{ legalBasis: "소득세법 시행령 §155의2", label: "영 §155의2" }]}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldCard label="계약체결일" required field="longTermMortgageContractDate">
              <DateInput
                data-testid="ltm-contract-date"
                value={form.longTermMortgageContractDate}
                onChange={(longTermMortgageContractDate) =>
                  onChange({ longTermMortgageContractDate })
                }
              />
            </FieldCard>
            <FieldCard label="계약체결일 현재 가입자 나이" hint="만 나이(세)" required field="longTermMortgageBorrowerAge">
              <IntegerInput
                allowEmpty
                value={form.longTermMortgageBorrowerAge === "" ? undefined : Number(form.longTermMortgageBorrowerAge)}
                onChange={(v) => onChange({ longTermMortgageBorrowerAge: v === undefined ? "" : String(v) })}
              />
            </FieldCard>
            <FieldCard label="계약기간" hint="연 단위" required field="longTermMortgageContractYears">
              <IntegerInput
                allowEmpty
                value={form.longTermMortgageContractYears === "" ? undefined : Number(form.longTermMortgageContractYears)}
                onChange={(v) => onChange({ longTermMortgageContractYears: v === undefined ? "" : String(v) })}
              />
            </FieldCard>
          </div>
          <div className="space-y-2 pt-1">
            <ToggleCard
              variant="chip"
              checked={form.longTermMortgageMaturityLumpSum}
              onCheckedChange={(longTermMortgageMaturityLumpSum) =>
                onChange({ longTermMortgageMaturityLumpSum })
              }
              title="만기에 이 주택을 처분해 일시 상환하는 계약조건"
              tone="violet"
            />
            <ToggleCard
              variant="chip"
              checked={form.longTermMortgageIsTransferredHouseMortgaged}
              onCheckedChange={(longTermMortgageIsTransferredHouseMortgaged) =>
                onChange({ longTermMortgageIsTransferredHouseMortgaged })
              }
              title="양도할 주택이 담보로 제공된 그 주택이다"
              tone="violet"
            />
            <ToggleCard
              variant="chip"
              checked={form.longTermMortgageParentalCareMerge}
              onCheckedChange={(longTermMortgageParentalCareMerge) =>
                onChange({ longTermMortgageParentalCareMerge })
              }
              title="담보주택을 보유한 직계존속과 동거봉양 합가로 2주택이 되었다"
              tone="violet"
            />
            {/*
              §155의2② 「먼저 양도하는 주택」 — 법정 요건이다. 합가일 칸(`MergeDateSection`)은 합가일을 입력해야만 열려서, 기한이 없는
              이 특례에서는 합가일을 비운 세대가 이 선언을 할 길이 없었다(X3-5). 값은 그 칸과 **같은 필드**(`isFirstTransferredInMerge`)다 —
              두 토글이 서로를 복사하지 않는다. ④는 합가일이나 이 칩이 있을 때만 이 값을 보낸다(`buildMergePayload`).
            */}
            {form.longTermMortgageParentalCareMerge && (
              <ToggleCard
                data-testid="ltm-first-transferred-in-merge"
                variant="chip"
                checked={form.isFirstTransferredInMerge}
                onCheckedChange={(isFirstTransferredInMerge) => onChange({ isFirstTransferredInMerge })}
                title="합가 후 세대에서 먼저 양도하는 주택이다"
                tone="violet"
              />
            )}
            <ToggleCard
              variant="chip"
              checked={form.longTermMortgageTransferredBeforeMaturity}
              onCheckedChange={(longTermMortgageTransferredBeforeMaturity) =>
                onChange({ longTermMortgageTransferredBeforeMaturity })
              }
              title="계약기간이 끝나기 전에 양도한다"
              tone="rose"
            />
          </div>
        </ToggleCard>
      )}

      {/* §155의3 상생임대주택 — 증여세 부담부증여 경로와 같은 위젯(E-1 한계 G2에서 옮겼다 · JSX 그대로).
          🔑 입주권 양도에는 띄우지 않는다 — §89①4호 판정은 인가일 현재 기존주택 요건을 위 자기선언으로 받는다
          (상생임대 요건을 갖추면 거주기간 제한이 없으므로 그 선언에 반영한다 — 서면-2024-법규재산-0802).
          게이트는 ④(`one-house-exemption-api.ts`)·⑧(`validateStep3`)과 같은 `judgmentSaleIsHousing`. */}
      {!isRightSale && <WinWinRentalSpecialField value={form} onChange={onChange} />}

      {/*
        §155⑳ 장기임대주택 보유자 거주주택 특례 (P4-3a · 계획서 Q-7).

        🔑 계산기와 **같은 컴포넌트**를 `mode="facts"`로 쓴다 — 복제 금지가 Q-7의 조건이었다.
           §161① 안분 3시점 기준시가·직전거주주택 양도일은 세액 산식 입력이라 계산기에 남는다.

        🔴 `onChangeResidence`를 **넘기지 않는다**. 그 prop을 주면 섹션 안에 거주기간 편집기가
           열리는데, 그것은 위 `ResidencePeriodSection`과 **같은 자산-수준 필드**를 쓴다.
           둘 다 띄우면 같은 칸이 두 벌이 된다(F-3과 같은 층위). 실시간 충족 표시는 그대로 뜬다.

        🔑 여기 선언한 임대주택은 ③ **명부에 다시 넣지 않는다** — 특례가 주택 수에서 빼 주는
           대상이다. 이중 입력은 ⑧이 ③ 단계에서 경고한다.

        🔴 입주권 양도에는 띄우지 않는다(M10 · 평가셋 G066) — ⑳은 주택 양도의 특례라 입주권 양도에 적용되지
           않는다(서면-2017-법령해석재산-1581). 칸을 띄우면 명부 밖에 둔 임대주택이 §89①4호의 다른 주택 수에서
           빠져 비과세가 났다. 임대주택은 ③ 명부에 넣게 안내한다 — ⑤·④·⑧ 같은 `judgmentSaleIsHousing` 게이트.
      */}
      {isRightSale ? (
        <ToneCard tone="slate">
          <p className="text-xs leading-relaxed" data-testid="one-house-right-sale-rental-notice">
            장기임대주택 보유자 거주주택 특례(소득세법 시행령 §155⑳)는 조합원입주권 양도에는 적용되지 않습니다.
            장기임대주택이 있으면 다음 「보유 주택·권리」 단계의 보유 주택 목록에 넣으세요 — 입주권 비과세(§89①4호)
            판정에서 다른 주택으로 셉니다.
          </p>
        </ToneCard>
      ) : (
      <RentalHousingExceptionSection
        mode="facts"
        rh={primary.rentalHousingException}
        asset={primary}
        acquisitionDate={primary.acquisitionDate ?? ""}
        transferDate={form.transferDate}
        onChange={(rentalHousingException) => patchAsset({ rentalHousingException })}
        mergeRental={mergeRentalState(form)}
        // §154⑩ 표준 경로(I-5) — 2019.2.12 전 취득 분기의 거주요건 실시간 표시(③)에 쓴다.
        wasRegulatedAtAcquisition={wasRegulatedAtAcquisition}
        // OH-42 — 상생임대주택이면 거주요건 면제. ⑧·엔진과 같은 술어·같은 사실(V-8 — 빠지면 엔진 비과세인데 카드 「✗ 미충족」).
        residenceFacts={winWinResidenceFacts}
      />
      )}

    </div>
  );
}
