import { longResidencePayload } from "@/lib/calc/long-residence-scope";
import { isResidenceTarget, residenceDeclarationPayload, residenceMonthsOfCard } from "@/lib/calc/lthd-residence-scope";
import { laterShareResidenceMonths } from "./axis-b-share-residence";
import { sharePriorResidenceMonths, shareRedevResidenceSplit } from "./axis-b-share-residence";
import { surchargeReliefPayload } from "./surcharge-relief-scope";
import { buildLandHoldingResidencePayload } from "./transfer-land-holding-residence-scope";
import { buildAppurtenantCardHoldingResidencePayload } from "./transfer-land-holding-residence-scope";
import { appurtenantCardAfterPrimaryHouse } from "./transfer-land-holding-residence-scope";
import { landRegulatedAtAcquisitionPayload } from "./transfer-later-land-regulated";
import { landHouseholdPayload } from "./transfer-later-land-household";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import { householdFactsFormView } from "./household-facts-view";
import { householdFactsCompanionAssetId } from "./household-facts-view";
import { selfRebuiltHousePayload } from "./selling-house-origin-scope";
import { primaryReductionsWithRows } from "./house-count-exclusion-rows";
import { toEngineReductions } from "./transfer-tax-api-reductions";
import { parseAmount } from "@/lib/calc/number-parse";
import { sec164LandAreaField } from "./transfer-163-9-base-date";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { effectiveBundledSaleMode } from "@/lib/calc/bundled-sale-mode";
import { applyRatio } from "./transfer-tax-api-helpers";
import { buildAssetPayload } from "./transfer-tax-api-helpers";
import { deriveEngineInheritanceAssetKind } from "./transfer-tax-api-helpers";
import { mergePrimaryBasic } from "./transfer-tax-api-helpers";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { neutralizeCarryoverDonorSplitForCompanion } from "./transfer-land-part-cause";
import type { buildPrimaryContext } from "./transfer-tax-api-primary-context";
import { buildNonBusinessLandRaw } from "./non-business-land-request";
import { buildFractionalShareNblRecord } from "./non-business-land-request";
import { buildAppurtenantExcessFacts } from "./appurtenant-excess-facts";
import { axisBShareNoticeDate } from "./axis-b-reduction-notice-date";
import { withAxisBCompensation } from "./axis-b-compensation";
import { appurtenantExcessShareView } from "./appurtenant-excess-facts";
import { companionRegulatedFlags } from "./effective-regulated-at-acquisition";

/**
 * ④⑬ 일괄양도(assets 2건 이상) 신고 단위 페이로드 — `transfer-tax-api.ts`에서 800줄 정책으로 분리했다(결정 #38-10 작업 중 776줄).
 * 호출부 게이트(`form.assets.length > 1 && gbShares === undefined`)는 그대로 호출부에 있고, 이 함수는 그 안쪽 본문만 만든다 — 무동작 이동이다.
 */
export function buildBundledPrimaryPayload(c: {
  form: TransferFormData;
  primary: AssetForm;
  fractionalBundleMerge: boolean;
  totalContractPrice: number;
  primaryRatio: number;
  primaryFractional: boolean;
  primaryShareInCompanion: boolean;
  effBundledSaleMode: ReturnType<typeof effectiveBundledSaleMode>;
  shareOf: (v: number) => number;
  formTotalTransferExpense: number;
  companionBgDebtOverrides: ReturnType<typeof buildPrimaryContext>["companionBgDebtOverrides"];
}) {
  const {
    form,
    primary,
    fractionalBundleMerge,
    totalContractPrice,
    primaryRatio,
    primaryFractional,
    primaryShareInCompanion,
    effBundledSaleMode,
    shareOf,
    formTotalTransferExpense,
    companionBgDebtOverrides,
  } = c;
  return {
    totalSalePrice: totalContractPrice,
    // §166⑥ 안분 키 — 함께양도 묶음의 지분 primary는 물건 전체(100%) 기준시가 × 지분율(양도하는 것이 지분이다).
    standardPriceAtTransferForApportion:
      parseAmount(primary.standardPriceAtTransfer) > 0
        ? primaryShareInCompanion
          ? applyRatio(parseAmount(primary.standardPriceAtTransfer), primaryRatio)
          : parseAmount(primary.standardPriceAtTransfer)
        : undefined,
    primaryInheritanceValuation:
      primary.acquisitionCause === "inheritance" && !effectiveBuildingCauseMix(primary) // D2: 건물 평가액은 파트 가액
        ? {
            inheritanceDate: primary.acquisitionDate,
            // 보충적평가 자산 구분 — 상단 assetKind 기준 파생(land vs 非land; housing은 개별/공동).
            // 상속 자산구분 라디오 폐지 대응(deriveEngineInheritanceAssetKind). 결과는 schema enum 값.
            assetKind: deriveEngineInheritanceAssetKind(primary),
            landAreaM2: primary[sec164LandAreaField(primary)] ? parseFloat(primary[sec164LandAreaField(primary)]) : undefined,
            // 지분 모드: 100% 기준 입력값(공동주택가격 등)에 × ratio 적용
            publishedValueAtInheritance: primaryFractional
              ? applyRatio(parseAmount(primary.publishedValueAtInheritance), primaryRatio)
              : parseAmount(primary.publishedValueAtInheritance),
          }
        : undefined,
    companionAssets: form.assets
      .slice(1)
      // 지분 모드(같은 물건 분할취득): companion ① 기본정보를 UI에서 숨기므로
      // primary basic(자산종류·면적·토지성격)을 병합해 엔진에 전달 (mergePrimaryBasic).
      // ⑬ 폼-수준 총 양도비를 **자산에 싣지 않는다** — 아래 `commonTransferExpense`로
      //    신고 단위 1회만 보내고 엔진이 §100② 후단(가액 비례)으로 안분한다(Q08).
      //    자산별 직접 입력분(`transferExpense`)은 그대로 `directExpenses`로 더해진다.
      .map((a, ci) => {
        // 축 B 지분 카드의 §77 보상액은 물건 단위 사실 — 첫 카드 값을 싣는다(⑤·⑧과 같은 leaf).
        const shareRows = fractionalBundleMerge ? { ...a, reductions: withAxisBCompensation(a.reductions, primary) } : a;
        const companionAsset = neutralizeCarryoverDonorSplitForCompanion(fractionalBundleMerge ? mergePrimaryBasic(shareRows, primary) : a, true);
        const payload = buildAssetPayload(companionAsset, effBundledSaleMode, form.transferDate, totalContractPrice, undefined, form.assets[0], form.isOneHousehold, companionBgDebtOverrides?.[ci + 1], form, fractionalBundleMerge ? axisBShareNoticeDate(primary) : undefined);
        // ⑬ 축 B 토지 지분 — 첫 카드 정밀판정을 이 지분 취득 사실로 다시 판정하게 싣는다(없으면 첫 카드 표지 `true`만 남아 «사업용» 판정이어도 +10%p).
        // NBL2611-V6-PU01 — 비지분 컴패니언 토지도 자기 카드의 정밀판정을 싣는다. 종전에는 raw가 없어 화면이 「무조건 사업용」·「사업용」을
        //   확정해도 서버는 표지(`isNonBusinessLand: true`)만 보고 이 카드 전량에 +10%p를 붙였다. 주 자산(`transfer-tax-api.ts`)과 같은 빌더다.
        const nblRaw = fractionalBundleMerge
          ? buildNonBusinessLandRaw(buildFractionalShareNblRecord(a, primary), form.transferDate)
          : buildNonBusinessLandRaw(a, form.transferDate);
        // ⑬ 축 B에서 늦게 취득한 지분의 거주 — 그 지분을 보유한 동안의 구간만 센다(없으면 서버가 주 자산 값을 승계).
        const shareResidence = laterShareResidenceMonths(a, form);
        // ⑬ 배우자에게 증여받은 지분 — 증여 전 거주는 첫 카드와 같은 필드로 나눠 싣는다(거주 개월에 합치면 엔진이 이월과세를 적용한 계산과 미적용 계산을 가르지 못한다).
        const shareCarryover = fractionalBundleMerge ? (payload as { carryoverTaxation?: object }).carryoverTaxation : undefined;
        const redevSplit = shareCarryover && (payload as { redevelopment?: object }).redevelopment ? shareRedevResidenceSplit(companionAsset) : undefined;
        const sharePrior = redevSplit ? { months: redevSplit.beforeGift, partial: false } : shareCarryover ? sharePriorResidenceMonths(companionAsset, form) : undefined;
        // ④ 역방향 게이트가 읽는 사실 — 이 카드 payload에 실제로 실린 값. 컴패니언 payload에는 `propertyType`이 없고 `assetKind`뿐이다
        //   (엔진 `isSplitable`(housing·building)과 같은 범위 — 겸용은 `mixed_use_house`로 접혀 제외).
        const sentSplit = {
          propertyType: (payload as { assetKind?: unknown }).assetKind,
          landAcquisitionDate: (payload as { landAcquisitionDate?: unknown }).landAcquisitionDate,
          selfOwns: (payload as { selfOwns?: unknown }).selfOwns,
          buildingAcquisitionDate: (payload as { acquisitionDate?: unknown }).acquisitionDate,
        };
        // ④ 역방향 × 축 B — 지분 카드는 거주를 주 자산 칸에서 승계한다(거주 칸은 주 자산에 하나뿐). 그래서 겹침도 **주 자산의 거주 구간**으로
        //   이 지분의 [토지 취득일, 양도일]과 센다(주 자산과 같은 leaf). 직접 입력이면 싣지 않는다 — 엔진이 그 지분의 토지 보유 개월로 상한한다.
        const shareLandHolding = fractionalBundleMerge
          ? buildLandHoldingResidencePayload({ ...a, residenceInputMode: primary.residenceInputMode, residencePeriods: primary.residencePeriods }, sentSplit)
          : {};
        // ⑬ NH-14 후속 — 세대 기준 주택 카드는 명부 행 ⑥ 감면(§99의4·§98의9)까지 받는다(주택 먼저의 대표 자산 감면과 같은 leaf · 같은 게이트).
        //   F-1 — 그 주택의 거주기간도 싣는다(② 섹션이 이 주택 카드에 저장한다 — 주 자산과 같은 클램프 leaf · 폼-전역 옛 값 폴백 없음).
        const hfReductions =
          a.assetId === householdFactsCompanionAssetId(form)
            ? {
                reductions: toEngineReductions(primaryReductionsWithRows(householdFactsFormView(form)), a, a.expropriationNoticeDate),
                residencePeriodMonths: clampResidenceToHousingPeriod(a, form.transferDate, "", isUsageConversionActive(a) ? a.residentialUseStartDate : undefined).months,
                // ④ 역방향 — 이 카드가 자기 거주 구간을 가진 주택이면 토지를 건물보다 나중에 취득한 분리취득의 토지 보유기간 중 거주 개월도 싣는다(주 자산과 같은 leaf).
                //   다른 컴패니언은 자기 거주 입력이 없어 거주가 0이다(축 B 지분은 아래 `shareLandHolding`).
                ...buildLandHoldingResidencePayload(a, sentSplit),
                ...selfRebuiltHousePayload(a), // ④⑬ §154⑧1호 — 화면이 이 주택에 칸을 띄운다(주 자산이면 `transfer-tax-api.ts`)
              }
            : {};
        // ④⑬ 2028+ 함께 양도 주택은 카드마다 자기 거주를 싣는다(세대 기준 카드는 위 `hfReductions`가 같은 값을 싣는다).
        const ownResidence = isResidenceTarget(form, ci + 1)
          ? {
              residencePeriodMonths: residenceMonthsOfCard(form, ci + 1),
              ...residenceDeclarationPayload(form, ci + 1),
              ...buildLandHoldingResidencePayload(a, sentSplit),
            }
          : {};
        // ④ 나중에 취득한 부수토지의 거주요건 — 그 토지(카드) 취득일의 조정대상지역. 겸용은 `mixedUse`의 두 날짜, 분리취득은 payload의 두 날짜다.
        //   부수토지 카드는 짝 주택의 소재지(없으면 카드 자신) — 엔진이 코드 판정에 짝 주택의 법정동코드를 쓰는 것과 같은 쪽이다.
        //   축 B 지분은 같은 물건이라 첫 카드의 소재지다.
        const mixedDates = (payload as { mixedUse?: { landAcquisitionDate?: string; buildingAcquisitionDate?: string } }).mixedUse;
        const isCard = appurtenantCardAfterPrimaryHouse(a, primary);
        const landRegulated = landRegulatedAtAcquisitionPayload(
          fractionalBundleMerge || (isCard && (primary.regionCode || primary.addressRoad || primary.addressJibun)) ? primary : a,
          isCard
            ? { landDate: primaryAcquisitionDateOf(a), houseDate: primaryAcquisitionDateOf(primary) }
            : mixedDates
              ? { landDate: mixedDates.landAcquisitionDate, houseDate: mixedDates.buildingAcquisitionDate }
              : { landDate: sentSplit.landAcquisitionDate, houseDate: sentSplit.buildingAcquisitionDate },
          fractionalBundleMerge ? form.regionCode : undefined,
        );
        // ④ 동일세대 사실 — 거주 겹침은 그 카드의 거주 칸을 가진 자산에서 센다(부수토지 카드·축 B 지분은 주 자산 · 세대 기준 주택 카드는 자신).
        const landHousehold = landHouseholdPayload(
          a,
          form,
          isCard || fractionalBundleMerge ? primary : a.assetId === householdFactsCompanionAssetId(form) ? a : undefined,
        );
        return {
          ...payload,
          ...landRegulated,
          ...landHousehold,
          // NBL2611-C6 — 축 B 지분 카드의 배율 초과분 사실(수용 의제 고시일·유예 행)은 첫 카드 값 + 지분 자신의 취득일 기산. 지분 카드에는 두 칸이 없어 payload 안(병합 자산) 값은 비어 있다.
          ...(fractionalBundleMerge
            ? { appurtenantExcessFacts: buildAppurtenantExcessFacts(appurtenantExcessShareView(companionAsset, primary), form.transferDate) }
            : {}),
          // ⑬ 컴패니언 주택은 자기 소재지·날짜로 조정대상지역을 판정한다(없으면 ⑭가 주 자산 값) — 같은 물건 지분(축 B)은 소재지가 주 자산과 같다.
          ...(fractionalBundleMerge ? {} : companionRegulatedFlags(a, form.transferDate)),
          // ⑬ 겸용 컴패니언은 자기 법정동코드도 싣는다(SR1225-136) — 상가를 주택으로 바꾼 부분의 거주요건은 용도변경일의 조정대상지역으로 본다.
          //   위 불리언은 취득일 하나로 판정한 값이라 엔진이 코드로 날짜마다 다시 판정한다(주 자산 겸용과 같은 입력). 축 B 지분은 서버가 주 자산 코드를 쓴다.
          ...(!fractionalBundleMerge && (payload as { assetKind?: unknown }).assetKind === "mixed_use_house" && a.regionCode
            ? { regionCode: a.regionCode, regionInDesignatedDistrict: a.regionInDesignatedDistrict }
            : {}),
          ...ownResidence,
          ...hfReductions,
          ...shareLandHolding,
          // ⑬ 역방향 — 주택 부수토지 카드를 주 주택보다 나중에 취득했고 주 자산 거주가 구간 입력이면 카드 보유기간과 겹친 개월만 싣는다(직접 입력은 엔진이 카드 보유 개월로 상한).
          ...buildAppurtenantCardHoldingResidencePayload(a, primary),
          ...longResidencePayload(form, ci + 1), // ④ §103① 단서 요건 답(축 B 지분은 첫 카드 값)
          ...surchargeReliefPayload(form, ci + 1), // ④ §104⑧ — 카드마다의 답(축 B 지분 포함)
          ...(nblRaw ? { nonBusinessLandRaw: nblRaw } : {}),
          ...(shareResidence !== undefined ? { residencePeriodMonths: shareResidence } : {}),
          ...(sharePrior
            ? {
                carryoverTaxation: {
                  ...shareCarryover,
                  donorPriorHouseholdResidenceMonths: sharePrior.months,
                  ...(sharePrior.partial ? { donorPriorHouseholdResidencePartial: true } : {}),
                },
              }
            : {}),
          ...(redevSplit
            ? {
                redevelopment: {
                  ...(payload as { redevelopment?: object }).redevelopment,
                  priorHouseResidenceMonths: redevSplit.priorHouseResidenceMonths,
                  priorResidenceStartDate: redevSplit.priorResidenceStartDate,
                  priorResidenceEndDate: redevSplit.priorResidenceEndDate,
                },
              }
            : {}),
        };
      }),
    // 🔴 신고 단위 선언도 **파생값**이다(H8) — 자산별 계산만 안분하고 여기를 raw로 두면
    //    한 요청 안에서 「자산은 안분 / 신고는 구분기재」로 어긋난다.
    bundledSaleMode: effBundledSaleMode,
    /**
     * ⑬ 같은 물건 지분 분할(축 B)인가 — 서버(⑫⑭)는 이 값을 본문 모양 추론보다 앞세운다.
     * 함께 양도 지분 자산도 물건 전체 양도가액(`totalPropertyTransferPrice`)을 실으므로, 전 자산이 지분이면 모양만으로는
     * 축 B와 구분되지 않는다(계획서 `transfer-companion-all-fractional-distinct-assets.plan.md`).
     */
    fractionalSplitBundle: fractionalBundleMerge,
    /**
     * ⑬ 신고 단위 공통 양도비 (§100② 후단) — 「공통되는 … 양도비용은 해당 자산의
     * 가액에 비례하여 안분계산한다」. 안분은 `apportionBundledSale`의 `commonExpenses`가
     * 수행하고 마지막 자산이 잔액을 흡수해 Σ가 보존된다.
     */
    ...(formTotalTransferExpense > 0
      ? { commonTransferExpense: formTotalTransferExpense }
      : {}),
    // primary 확정 양도가액.
    //  - 축 B(같은 물건 지분 분할): 총계약가 × ratio 자동 결정 (bundledSaleMode 무관, actualSalePrice 무시 —
    //    companion `buildAssetPayload` 정책과 일관). route가 fixedSalePrice로 주입해
    //    기준시가 안분 없이 지분율 안분 성립.
    //  - actual 모드: 계약서상 양도가액 — 함께양도 묶음의 지분 primary는 물건 전체(100%) 입력 × 지분율.
    //  - apportioned(축 B 아님): undefined (양도시 기준시가 비율 안분).
    primaryActualSalePrice: primaryFractional && !primaryShareInCompanion
      ? applyRatio(totalContractPrice, primaryRatio)
      : effBundledSaleMode === "actual" && primary.actualSalePrice
        ? shareOf(parseAmount(primary.actualSalePrice))
        : undefined,
  };
}
