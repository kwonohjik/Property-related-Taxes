/**
 * 겸용주택 §104 세율 판정용 파트 조립 — `transfer-tax-mixed-use.ts` 800줄 정책 분리(2026-10-16, 겸용 × 부담부증여 seam 삽입 여유분).
 *
 * 로직은 오케스트레이터에 있던 것을 **그대로** 옮겼다(동작 불변) — 호출부 한 곳.
 */
import { LOCAL_NON_BUSINESS_ADDON_RATE, resolveLocalSurchargeAddonRate } from "./data/local-surcharge-rate-history";
import { resolveSurchargeAddonRate } from "./data/multi-house-surcharge-rate-history";
import { calculateHoldingPeriod } from "./tax-utils";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";
import type { SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { MixedUseRatePart } from "./transfer-tax-mixed-use-totals";
import type { SurchargeRateClause } from "./transfer-tax-rate-clause";
import type { HousingGainSplit } from "./transfer-tax-mixed-use-housing";
import type { CommercialGainSplit } from "./transfer-tax-mixed-use-commercial";
import type { buildHousingPart, buildCommercialPart, buildNonBusinessPart } from "./transfer-tax-mixed-use-helpers";

export function buildMixedRateParts(args: {
  housingPart: ReturnType<typeof buildHousingPart>;
  housingGainSplit: HousingGainSplit;
  commercialGainSplit: CommercialGainSplit;
  commercialPart: ReturnType<typeof buildCommercialPart>;
  nonBusinessLandPart: ReturnType<typeof buildNonBusinessPart>;
  /** 보유 연수 → 세율 판정 연수 (상속 파트는 피상속인 취득일 기준) */
  landRateYears: (lthdYears: number) => number;
  buildingRateYears: (lthdYears: number) => number;
  /** §104⑦ 가산율 — 주택 파트 전용 */
  surchargeAddon: number | undefined;
  /** 위에 대응하는 지방 가산율(국세 눈금) */
  localSurchargeAddon: number | undefined;
  /** §104⑦ 중과 호 — 가산율과 함께만 싣는다(신고서 ③ 표시 전용) */
  surchargeClause?: SurchargeRateClause;
  /** 위 가산율이 §104⑧ 완화 값인가 */
  surchargeRelief?: boolean;
  /** 조특법 §98의2①2호 — 주택분에 「소득세법」 §104①1호 세율을 적용한다(단기세율 배제 · 단건 `suppressShortTermRate`와 같은 뜻) */
  housingBasicRateOnly?: boolean;
}): MixedUseRatePart[] | undefined {
  const { housingPart, housingGainSplit, commercialGainSplit, commercialPart, nonBusinessLandPart } = args;
  const { landRateYears, buildingRateYears, surchargeAddon, localSurchargeAddon, surchargeClause, surchargeRelief } = args;
  const commercialLandIncome = commercialPart.landIncomeAmount;
  const commercialBuildingIncome = commercialPart.buildingIncomeAmount;
  return commercialLandIncome !== undefined &&
    commercialBuildingIncome !== undefined &&
    // 불변식 — 파트 합이 자산 소득금액과 어긋나면(음수 차익 clamp 등) 진입하지 않는다.
    commercialLandIncome + commercialBuildingIncome === commercialPart.incomeAmount
    ? [
        {
          kind: "housing" as const,
          income: housingPart.incomeAmount,
          // 단기세율(§104①2·3호)은 2년 미만에만 걸린다 — 배제 대상이면 하한을 2년으로 둔다
          holdingYears: Math.max(
            args.housingBasicRateOnly ? 2 : 0,
            Math.min(
              landRateYears(housingGainSplit.landHoldingYears),
              buildingRateYears(housingGainSplit.buildingHoldingYears),
            ),
          ),
          // §104⑦ — 상가 파트에는 붙이지 않는다(대상이 「주택+딸린 토지」).
          ...(surchargeAddon !== undefined ? { surchargeAddon, localSurchargeAddon, ...(surchargeClause ? { surchargeClause } : {}), ...(surchargeRelief ? { surchargeRelief } : {}) } : {}),
        },
        {
          kind: "commercial_land" as const,
          income: commercialLandIncome,
          holdingYears: landRateYears(commercialGainSplit.landHoldingYears),
        },
        {
          kind: "commercial_building" as const,
          income: commercialBuildingIncome,
          holdingYears: buildingRateYears(commercialGainSplit.buildingHoldingYears),
        },
        // §104⑤ 본문 후단 — 배율 초과분(비사업용 토지)은 **별개 자산**으로 보아
        // §104①8호(§55① 세율 + 10%p)를 자기 과세표준에만 적용한다. 2년 미만이면
        // `buildTotalTax`가 §104① 후단으로 토지 단기세율(50%/40%)과 큰 것을 취한다.
        // 보유연수 기산은 **주택 부수토지의 토지 보유연수** — 배율 초과분도 같은 필지다.
        ...((nonBusinessLandPart?.incomeAmount ?? 0) !== 0
          ? [
              {
                kind: "non_business_land" as const,
                income: nonBusinessLandPart!.incomeAmount,
                holdingYears: landRateYears(housingGainSplit.landHoldingYears),
                surchargeAddon: nonBusinessLandPart!.additionalRate,
                localSurchargeAddon: nonBusinessLandPart!.additionalRate > 0 ? LOCAL_NON_BUSINESS_ADDON_RATE : 0,
              },
            ]
          : []),
      ]
    : undefined;
}

/** 파트별 세율 판정 연수 — 장특 보유연수를 받아 §104② 기산으로 바꾼다. `landInherited`는 토지가 상속개시일에 취득한 파트인가 */
export function mixedRateYears(asset: MixedUseAssetInput, transferDate: Date) {
  // 「소득세법」 §104②1호 — 상속받은 파트의 세율 보유기간은 피상속인 취득일부터(장특 보유연수는 상속개시일 기산 그대로 — §95④).
  const landInherited = isInheritedPart(asset, asset.landAcquisitionDate);
  // 수유자(상속인 아닌 유증·사인증여)는 §104②1호의 「상속받은 자산」이 아니다 — 통산하지 않는다(`resolveRateBasis`와 같은 선).
  const rateDecedent = asset.nonHeirBequest === true ? undefined : asset.decedentAcquisitionDate;
  const decedentYears = rateDecedent ? calculateHoldingPeriod(rateDecedent, transferDate).years : 0;
  const landRateYears = (lthdYears: number) => (landInherited && rateDecedent ? decedentYears : lthdYears);
  const buildingRateYears = (lthdYears: number) => (rateDecedent ? decedentYears : lthdYears);
  return { landInherited, landRateYears, buildingRateYears };
}

/** §104⑦ 가산율(국세 · 지방) — 중과가 세율에 걸리지 않으면 둘 다 `undefined` */
export function mixedSurchargeAddons(surchargeApplication: SurchargeApplication, transferDate: Date) {
  // 「소득세법」 제104조 제7항 가산율 — **주택분 전용**.
  //
  // ⚠️ 세율의 술어는 `surchargeApplicable`이다(장특 배제와 **다르다**). 2008 위기취득
  //    (부칙 §9270호 §14①)은 **세율만** 배제하므로 여기서는 빠지고, 장특 배제는 존속한다.
  // ⚠️ `resolveSurchargeAddonRate`는 2018-04-01 이전 양도에 **null**을 돌려준다(중과 신설 전).
  //    ⇒ 두 축을 각각 노출하는 leaf(`isSurchargeApplied` ↔ `isRateSurchargeApplied`)를 그대로 쓴다.
  //      위 §95② 배제와 **같은 판정 객체**에서 나오므로 「장특은 배제인데 세율은 그대로」가 생길 수 없다.
  const surchargeAddon =
    surchargeApplication.isRateSurchargeApplied &&
    surchargeApplication.effectiveSurchargeType !== "none"
      ? resolveSurchargeAddonRate(transferDate, surchargeApplication.effectiveSurchargeType, surchargeApplication.reliefHouse) ??
        undefined
      : undefined;

  const localSurchargeAddon =
    surchargeAddon !== undefined && surchargeApplication.effectiveSurchargeType !== "none"
      ? resolveLocalSurchargeAddonRate(transferDate, surchargeApplication.effectiveSurchargeType) ?? undefined
      : undefined;
  return { surchargeAddon, localSurchargeAddon };
}

/** 상속개시일(`buildingAcquisitionDate`)과 같은 날 취득한 파트인가 — 피상속인 취득일은 그 파트에만 쓴다(다른 날 취득한 토지는 원인을 모른다). */
function isInheritedPart(asset: MixedUseAssetInput, partAcquisitionDate: Date): boolean {
  return (
    asset.decedentAcquisitionDate !== undefined &&
    partAcquisitionDate.getTime() === asset.buildingAcquisitionDate.getTime()
  );
}
