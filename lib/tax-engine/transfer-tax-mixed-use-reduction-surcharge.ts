/**
 * 겸용주택 × 차감형 감면주택(조특법 §99·§99의3 등) 다주택 중과 배제 선판정 (리뷰 NH-09).
 *
 * 소득세법 시행령 §167의3①5호(3주택 이상)·§167의10①2호(2주택 — ①5호 준용)는 「조세특례제한법」 §99·§99의3 등에 따라
 * 양도소득세가 «감면되는 주택»을 중과 대상에서 뺀다. 단건 경로는 STEP 0.45(`runSurchargeAndLandSteps`)가 감면 입력이 적격이면
 * 양도 주택 행에 `isTaxSpecialExemption`을 주입해 배제한다. 겸용은 감면 선택을 «차감형은 계산하지 않고 고지»로만 다뤄
 * 이 주입이 빠져 있었다. 이 파일이 **같은 leaf(`resolveSurchargeExclusionByReduction`)·같은 인자**로 겸용에서도 선판정한다.
 *
 * ## 단건과 같은 인자, 겸용에서 다른 것
 *
 * | 인자 | 단건(STEP 0.45) | 겸용 |
 * |---|---|---|
 * | `acquisitionDate` | 자산 취득일 | **건물 취득일** — 겸용 §89 판정이 쓰는 주택 부분 취득일(`transfer-tax-mixed-use-exemption.ts`)과 같다 |
 * | `totalPropertyTransferPrice` | 지분 물건 전체 가액 | **고가주택 판정 가액**(아래) — 라우터는 이 칸으로 «고가주택 가액»을 읽는다 |
 * | `burdenedGiftDenominator` | 증여가액(부담부증여) | 넘기지 않는다 — 부담부증여 겸용의 증여가액은 `asset.totalPropertyTransferPrice`(= C)로 이미 덮여 있다 |
 * | `selfOwns` | 토지·건물 소유자 분리 | 넘기지 않는다 — 겸용은 소유자 분리 축 밖이다(`lib/calc/self-owns-scope.ts` `selfOwnsSplitApplicable`) |
 * | `acquisitionCause` | 자산 취득 원인 | 같다 — 취득 원인 echo(`asset.acquisitionCause`). 컴패니언 겸용은 비어 있다 |
 * | `standardPriceAtTransfer` | 자산 양도시 기준시가 | 넘기지 않는다 — 겸용은 3분할이라 단일 값이 없다. 감면 입력 자신의 칸(`standardPriceAtTransfer99` 등)이 쓰인다 |
 *
 * ## 고가주택 판정 가액 — 겸용 §89①3호 판정(`buildHousingPart` `highValueJudgmentBase ?? highValueBase`)과 같은 소스
 *
 * 조특법 §99①·§99의3① 단서가 가리키는 고가주택은 소득세법 §89①3호의 개념이고, 겸용의 판정 가액은 소령 §156②다.
 * - 1세대1주택 비과세가 적용되고 주택 연면적 > 주택 외 연면적(소령 §154③ 본문): 건물 전부를 주택으로 보므로 **겸용 전체 양도가액**(공유지분이면 물건 전체)
 * - 그 밖(비과세가 아니거나 §154③ 단서): **주택분 양도가액**(공유지분이면 물건 전체 기준 주택분 `wholeHousingTransferPrice`)
 *
 * SR1225-03(결정 Q-2) — 주택 외 부분까지 더해 고가주택을 판정하는 것은 1세대1주택 비과세에 한한다(서일46014-11115 · 서면4팀-1408 · 서면4팀-1412 ·
 * 양도소득세 집행기준 89-156-3). 고가주택을 감면에서 빼는 것은 최초 계약 2003.1.1. 이후분이고, 그 여부는 감면 판정(라우터)이 계약일로 가른다.
 * 코드: `transfer-tax-mixed-use.ts`의 `wholeBuildingPrice`(L-10)와 `transfer-tax-mixed-use-helpers.ts`의 `highValueBase`.
 *
 * 감면 불성립(고가·기간 밖 등)이면 소령 §167의3①5호 «감면되는 주택»이 아니므로 중과도 배제하지 않는다 —
 * 라우터가 `eligibleId`를 주지 않으면 `excluded=false`다(차감 선판정과 본판정이 갈라지지 않는다).
 *
 * 차감(양도소득금액 공제) 자체는 이 파일이 하지 않는다 — §99·§99의3은 `transfer-tax-mixed-use-income-deduction.ts`(NH-33)가 주택분에서 계산하고,
 * 나머지 차감형은 그대로 고지만 한다.
 */
import { resolveSurchargeExclusionByReduction, buildSurchargeExclusionStep } from "./transfer-reductions";
import { expropriation5hoStatus } from "./surcharge-expropriation-5ho";
import { stripAcquisitionCauseGatedReductions } from "./transfer-reductions/unsold-98-acquisition-cause";
import type { MixedUseApportionment, MixedUseAssetInput, MixedUseStep } from "./types/transfer-mixed-use.types";
import type { HouseInfo } from "./types/multi-house-surcharge.types";

/** 겸용 주택분 차감 계산 조문 — 정본은 의존성 없는 leaf(감면 패널 안내도 같은 집합을 본다). */
export { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-reductions/mixed-use-computed-ids";
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-reductions/mixed-use-computed-ids";

export type MixedReductionSurchargeExclusion = ReturnType<typeof resolveSurchargeExclusionByReduction>;

/** 고가주택 판정 가액 — 위 헤더 참조. `transferPrice`는 부담부증여면 채무 합계라 BG에서는 `asset.totalPropertyTransferPrice`(증여가액 C)가 우선한다. */
export function mixedHighValueJudgmentPrice(
  asset: Pick<MixedUseAssetInput, "residentialFloorArea" | "nonResidentialFloorArea" | "totalPropertyTransferPrice">,
  transferPrice: number,
  apportionment: Pick<MixedUseApportionment, "wholeHousingTransferPrice" | "housingTransferPrice">,
  /** 양도 주택이 1세대1주택 비과세 요건을 갖췄는가 — `transfer-tax-mixed-use.ts`의 건물 전체 의제와 같은 값(SR1225-03) */
  isOneHouseExempt: boolean,
): number {
  const wholeBuildingDeemedHouse = isOneHouseExempt && asset.residentialFloorArea > asset.nonResidentialFloorArea;
  return wholeBuildingDeemedHouse
    ? (asset.totalPropertyTransferPrice ?? transferPrice)
    : (apportionment.wholeHousingTransferPrice ?? apportionment.housingTransferPrice);
}

/** STEP 0.45 겸용판 — 감면 입력이 적격이면 `excluded: true`. */
export function resolveMixedReductionSurchargeExclusion(
  asset: MixedUseAssetInput,
  transferDate: Date,
  transferPrice: number,
  apportionment: MixedUseApportionment,
  isOneHouseExempt: boolean,
): MixedReductionSurchargeExclusion {
  // US-07 — 상속·증여로 받은 주택은 §98 시리즈 «감면되는 주택»이 아니다. 단건은 진입부(`stripUnsold98GatedReductions`)가 걷어 내지만
  //   겸용은 `calculateTransferTax`를 거치지 않으므로 여기서 같은 leaf로 거른다(리뷰 게이트 N-1 실측: 증여 겸용 + §98의3 → 중과 배제).
  const reductions = stripAcquisitionCauseGatedReductions(
    asset.reductions,
    asset.acquisitionCause,
    asset.inheritedPresaleCompletedByHeir,
  ).reductions;
  return resolveSurchargeExclusionByReduction(reductions, {
    transferDate,
    acquisitionDate: asset.buildingAcquisitionDate,
    assetContractDate: asset.assetContractDate,
    transferPrice,
    totalPropertyTransferPrice: mixedHighValueJudgmentPrice(asset, transferPrice, apportionment, isOneHouseExempt),
    // 조특법 §129② — 미등기면 «감면되는 주택»이 아니다(단건 STEP 0.45와 같은 게이트 · NH-58)
    isUnregistered: asset.isUnregistered,
    // 취득 원인 게이트 — 상속·증여(지분 포함)로 받은 주택은 §99·§99의3 «감면되는 주택»이 아니다(단건 STEP 0.45와 같은 값 · L1c).
    // 컴패니언 겸용은 이 echo가 비어 매매로 보고 최초 계약 여부(감면 입력 칸)로 판정한다.
    acquisitionCause: asset.acquisitionCause,
    // SR1225-60 — §77 세액감면. 겸용은 토지·건물 취득일이 따로 있어 둘 다 본다(감면 계산은 토지 취득일로 판정한다). 양도가액은 상가분까지 더한 값이라 보상 합계와 견주지 않는다.
    expropriation5ho: expropriation5hoStatus(reductions, {
      transferDate,
      // §77⑨ 상속 — 상속개시일(= 건물 취득일)에 취득한 파트만 피상속인 취득일(`transfer-tax-mixed-use.ts` `isInheritedPart`와 같은 규칙)
      acquisitionDates: [asset.landAcquisitionDate, asset.buildingAcquisitionDate].map((d) =>
        asset.nonHeirBequest !== true && d.getTime() === asset.buildingAcquisitionDate.getTime() ? (asset.decedentAcquisitionDate ?? d) : d,
      ),
      isUnregistered: asset.isUnregistered,
    }),
  });
}

/**
 * 단건 `housesForSurcharge`와 같다 — 양도 주택 행에만 «조세특례제한법 특례 적용 주택» 표시를 얹는다.
 * 사용자가 이미 선언했으면 자기 선언 문구를 유지하고, 자동 판정만 조문 표지를 단다(배제 사유 문구 구분 — US-19).
 */
export function withReductionExcludedSellingHouse(
  houses: HouseInfo[],
  sellingHouseId: string,
  exclusion: MixedReductionSurchargeExclusion,
): HouseInfo[] {
  return exclusion.excluded
    ? houses.map((h) => (h.id === sellingHouseId ? { ...h, isTaxSpecialExemption: true, ...(h.isTaxSpecialExemption ? {} : { taxSpecialExemptionAutoId: exclusion.appliedId }) } : h))
    : houses;
}

/** 단건 `buildSurchargeExclusionStep`을 겸용 step 모양으로 옮긴다 — 같은 라벨·근거를 쓴다. */
export function buildMixedReductionSurchargeExclusionStep(exclusion: MixedReductionSurchargeExclusion): MixedUseStep {
  const s = buildSurchargeExclusionStep(exclusion);
  return {
    id: "surcharge-exclusion-by-reduction",
    title: s.label,
    legalBasis: s.legalBasis,
    values: [{ label: s.formula, value: "중과 배제", isResult: true }],
  };
}

/** 중과 배제 반영 고지 — §99·§99의3·§98의3~§98의8은 주택분 차감도 함께 계산하므로(NH-33 · US-13) «차감 미반영» 문구를 붙이지 않는다. 그 밖의 차감형은 종전 문구를 유지한다. */
export function mixedReductionSurchargeExclusionNotice(exclusion: MixedReductionSurchargeExclusion): string {
  const s = buildSurchargeExclusionStep(exclusion);
  // §98의2는 차감형이 아니라 장특·세율 특칙이고 주택분에 반영한다(`transfer-tax-mixed-use-unsold982.ts`). §77은 세액감면이라 감면 단계가 계산한다(SR1225-60).
  const deductionComputed =
    exclusion.appliedId !== undefined &&
    (MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(exclusion.appliedId) || exclusion.appliedId === "unsold_98_2" || exclusion.appliedId === "public_expropriation");
  return (
    `다주택 중과 배제를 반영했습니다 — ${s.formula}(${s.legalBasis}).` +
    (deductionComputed
      ? ""
      : " 겸용주택 계산은 감면의 양도소득금액 차감은 반영하지 않으므로 중과 배제만 적용된 결과입니다.")
  );
}
