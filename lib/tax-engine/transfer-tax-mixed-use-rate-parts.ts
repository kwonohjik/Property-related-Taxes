/**
 * 겸용주택 §104 세율 판정용 파트 조립 — `transfer-tax-mixed-use.ts` 800줄 정책 분리(2026-10-16, 겸용 × 부담부증여 seam 삽입 여유분).
 *
 * 로직은 오케스트레이터에 있던 것을 **그대로** 옮겼다(동작 불변) — 호출부 한 곳.
 */
import { LOCAL_NON_BUSINESS_ADDON_RATE, resolveLocalSurchargeAddonRate } from "./data/local-surcharge-rate-history";
import { resolveSurchargeAddonRate } from "./data/multi-house-surcharge-rate-history";
import type { SurchargeReliefAnswer } from "./data/multi-house-surcharge-rate-history";
import { TRANSFER } from "./legal-codes";
import { calculateHoldingPeriod } from "./tax-utils";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";
import type { SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { MixedUseRatePart } from "./transfer-tax-mixed-use-totals";
import { shouldSplitHousingRateParts } from "./transfer-tax-mixed-use-clause2";
import type { TaxBracket } from "./types";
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
  /** 조특법 §98의2①2호 · §98의3④2호 · §98의5③2호 · §98의6③2호 — 주택분에 「소득세법」 §104①1호 세율을 적용한다(단기세율 배제 · 단건 `suppressShortTermRate`와 같은 뜻) */
  housingBasicRateOnly?: boolean;
  /** §55① 누진세율표 — 주택분을 토지·건물로 가를지 판정한다(SR1225-23) */
  brackets: TaxBracket[];
  /** 미등기(§104①10호 70% 단일세율)는 보유기간으로 세율이 갈리지 않는다 — 주택분을 가르지 않는다 */
  isUnregistered: boolean;
  /** SR1225-136(사용자 결정 14) — 비과세에서 뗀 바꾼 부분에만 걸리는 §104⑦ 가산율(당초 주택분과 다를 때만 싣는다) */
  usageChangeSurcharge?: Pick<MixedUseRatePart, "surchargeAddon" | "localSurchargeAddon" | "surchargeClause" | "surchargeRelief">;
}): MixedUseRatePart[] | undefined {
  const { housingGainSplit, commercialGainSplit, commercialPart, nonBusinessLandPart } = args;
  const { landRateYears, buildingRateYears } = args;
  const commercialLandIncome = commercialPart.landIncomeAmount;
  const commercialBuildingIncome = commercialPart.buildingIncomeAmount;
  return commercialLandIncome !== undefined &&
    commercialBuildingIncome !== undefined &&
    // 불변식 — 파트 합이 자산 소득금액과 어긋나면(음수 차익 clamp 등) 진입하지 않는다.
    commercialLandIncome + commercialBuildingIncome === commercialPart.incomeAmount
    ? [
        ...housingRateParts(args),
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

/** SR1225-23 — 나중에 취득한 토지에만 단기세율을 적용했다는 고지(겸용에 대한 정면 해석 미확인). 단건 · 함께 양도가 같은 문장을 쓴다. */
export const MIXED_LATER_LAND_RATE_NOTICE =
  "겸용주택의 주택 부수토지를 건물보다 나중에 취득하여 토지와 건물의 세율 보유기간을 각각 셌습니다 — " +
  `단기세율(${TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y} · ${TRANSFER.TAX_RATE_SHORT_UNDER_1Y}) 해당 여부를 토지는 토지 취득일부터, 건물은 건물 취득일부터 판정했습니다. ` +
  "겸용주택에 대한 정면 해석은 확인하지 못했습니다 — 확인 필요";

/**
 * 주택분 세율 파트 — 보통 하나다(「소득세법」 §104①2호 괄호 — 주택과 이에 딸린 토지).
 *
 * SR1225-23(결정 Q-11) — 토지를 건물보다 나중에 취득했으면 단기세율은 토지에만 걸리고 건물은 건물 취득일부터 센다. 토지를 먼저 취득했으면
 * 주택을 취득하기 전의 토지 보유기간은 세지 않으므로(조심 2024인3140) 토지도 건물 연수를 쓴다 — 그때는 두 연수가 같아 갈리지 않는다.
 * 파트 소득은 장특까지 뺀 파트 echo(`partLthd`)에서 읽는다. 그 합이 주택분 소득금액과 어긋나면 가르지 않는다.
 *
 * SR1225-136(사용자 결정 14) — 비과세에서 뗀 바꾼 부분에만 중과가 걸리면(당초 주택분은 1세대1주택 의제로 영 §167의10①15호 등에서 빠졌다) 바꾼 부분을
 * 따로 세율 파트(`housing_usage_change`)로 두고, 당초 주택분 파트는 바꾼 부분 소득(장특까지 뺀 echo — 토지 · 건물 각각)을 뺀 값으로 가른다.
 * 바꾼 부분의 세율 보유연수는 주택분 토지 연수(토지 · 건물 중 늦은 취득일)다. 가산율이 주택분과 같으면 가르지 않는다.
 * 주택분이 토지 · 건물로 갈리면(위 SR1225-23) 바꾼 부분도 토지(`housing_usage_change_land` — 토지 연수) · 건물(`housing_usage_change_building` — 건물 연수)로
 * 가른다 — 나중에 취득한 토지의 단기세율을 바꾼 부분 건물에 옮기지 않는다(함께 양도의 바꾼 부분 카드 두 장과 같은 결론).
 */
function housingRateParts(args: Parameters<typeof buildMixedRateParts>[0]): MixedUseRatePart[] {
  const { housingPart, surchargeAddon, localSurchargeAddon, surchargeClause, surchargeRelief } = args;
  // 단기세율(§104①2·3호)은 2년 미만에만 걸린다 — 배제 대상이면 하한을 2년으로 둔다
  const floorYears = args.housingBasicRateOnly ? 2 : 0;
  const buildingYears = Math.max(floorYears, args.buildingRateYears(args.housingGainSplit.buildingHoldingYears));
  const landYears = Math.min(Math.max(floorYears, args.landRateYears(args.housingGainSplit.landHoldingYears)), buildingYears);
  const u = housingPart.usageChangePart;
  const c = args.usageChangeSurcharge;
  const changed: MixedUseRatePart | undefined =
    u && c && !args.isUnregistered && (c.surchargeAddon ?? 0) !== (surchargeAddon ?? 0)
      ? { kind: "housing_usage_change", income: u.landGain - (u.landDeduction ?? 0) + u.buildingGain - (u.buildingDeduction ?? 0), holdingYears: landYears, ...c }
      : undefined;
  const changedLand = changed ? u!.landGain - (u!.landDeduction ?? 0) : 0;
  const changedBuilding = changed ? u!.buildingGain - (u!.buildingDeduction ?? 0) : 0;
  // §104⑦ — 상가 파트에는 붙이지 않는다(대상이 「주택+딸린 토지」).
  const surcharge = surchargeAddon !== undefined ? { surchargeAddon, localSurchargeAddon, ...(surchargeClause ? { surchargeClause } : {}), ...(surchargeRelief ? { surchargeRelief } : {}) } : {};
  const whole: MixedUseRatePart = { kind: "housing", income: housingPart.incomeAmount - (changed?.income ?? 0), holdingYears: landYears, ...surcharge };
  const withChanged = (parts: MixedUseRatePart[]) => (changed ? [...parts, changed] : parts);
  const p = housingPart.partLthd;
  if (!p || args.isUnregistered) return withChanged([whole]);
  const land: MixedUseRatePart = { kind: "housing_land", income: p.land.taxableGain - p.land.longTermDeduction - changedLand, holdingYears: landYears, ...surcharge };
  const building: MixedUseRatePart = { kind: "housing_building", income: p.building.taxableGain - p.building.longTermDeduction - changedBuilding, holdingYears: buildingYears, ...surcharge };
  if (land.income + building.income !== whole.income || !shouldSplitHousingRateParts(land, building)) return withChanged([whole]);
  if (!changed) return [land, building];
  return [
    land,
    building,
    { ...changed, kind: "housing_usage_change_land", income: changedLand, holdingYears: landYears },
    { ...changed, kind: "housing_usage_change_building", income: changedBuilding, holdingYears: buildingYears },
  ];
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
export function mixedSurchargeAddons(
  surchargeApplication: SurchargeApplication,
  transferDate: Date,
  assumeLocalCrisisSurcharge = false,
  /** 위기 취득 병기 계산의 완화 답 — 세율이 배제된 주택은 판정에 `reliefHouse`가 없다(§103의3⑪) */
  crisisRelief?: SurchargeReliefAnswer,
) {
  // 「소득세법」 제104조 제7항 가산율 — **주택분 전용**.
  //
  // ⚠️ 세율의 술어는 `surchargeApplicable`이다(장특 배제와 **다르다**). 2008 위기취득
  //    (부칙 §9270호 §14①)은 **세율만** 배제하므로 여기서는 빠지고, 장특 배제는 존속한다.
  // ⚠️ `resolveSurchargeAddonRate`는 2018-04-01 이전 양도에 **null**을 돌려준다(중과 신설 전).
  //    ⇒ 두 축을 각각 노출하는 leaf(`isSurchargeApplied` ↔ `isRateSurchargeApplied`)를 그대로 쓴다.
  //      위 §95② 배제와 **같은 판정 객체**에서 나오므로 「장특은 배제인데 세율은 그대로」가 생길 수 없다.
  // SR1225-58 — 지방소득세 병기 계산(Q-35)만 위기 취득 세율 배제를 무시한다(지방세법 §103의3⑩ · `transfer-tax-local-crisis-notice.ts`).
  //   파트 합산이 국세 가산율이 있는 파트에서만 지방 가산율을 보므로 국세 가산율도 함께 싣는다 — 그 계산에서는 지방소득세만 읽는다.
  const localCrisis = assumeLocalCrisisSurcharge && surchargeApplication.rateSurchargeStatutoryExcluded === true && !surchargeApplication.isSuspended;
  const surchargeAddon =
    (surchargeApplication.isRateSurchargeApplied || localCrisis) &&
    surchargeApplication.effectiveSurchargeType !== "none"
      ? resolveSurchargeAddonRate(transferDate, surchargeApplication.effectiveSurchargeType, surchargeApplication.reliefHouse) ??
        undefined
      : undefined;

  const localSurchargeAddon =
    surchargeAddon !== undefined && surchargeApplication.effectiveSurchargeType !== "none"
      ? resolveLocalSurchargeAddonRate(transferDate, surchargeApplication.effectiveSurchargeType, surchargeApplication.reliefHouse ?? (localCrisis ? crisisRelief : undefined)) ??
        undefined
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
