/**
 * 겸용주택 §155①④⑤ 의제 판정 입력(`DeemedOneHouseReqInput` 모양) 조립.
 * transfer-tax-mixed-use-exemption.ts에서 분리(800줄 정책) — 동작은 그대로다.
 */
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

/**
 * SR1225-04 — 겸용 의제 입력이 **일부러 싣지 않는** `DeemedOneHouseReqInput` 키. 호출부의 키 가드가 이 목록 밖의 누락을 컴파일 오류로 잡는다
 * (`rightThreeYearException`이 조용히 빠져 단건만 비과세였다). 겸용에 연결하면 이 목록에서 지운다.
 */
export type MixedDeemedOmittedKey =
  // §155⑥1호 선언은 싣지 않는다 — D3(⑥+①)는 호출부가 선언을 실어 다시 판정한다(D2-U1 · ⑦의 `ruralHouse: undefined`와 같은 자리)
  | "culturalHeritageHouse"
  | "culturalHeritageHouseId"
  // 거주 개월은 호출부가 이미 통산한 값이다 — 넘기면 두 번 더한다(호출부 `exemptionReqInput` 주석)
  | "decedentCohabitationResidenceMonths"
  // §154⑧1호 자가 재건축 통산 — 겸용 입력에 대응 필드가 없다(④·⑤가 겸용이면 싣지도 묻지도 않는다)
  | "selfRebuiltHouse"
  // 겸용 입력(`MixedUseAssetInput`)에 대응 필드가 없어 그 갈래를 판정하지 않는다
  | "residenceIntervals"
  | "residenceTransitionAcquisitionDate"
  | "residenceRightConversionDate"
  | "finalOneHouseRestart"
  | "nonResidentHoldingPeriod"
  | "nonHousingUsePeriod"
  | "landPartDonorSameHousehold"
  | "landPartPriorHouseholdResidenceMonths"
  | "exemptionHoldingStartDate"
  // 겸용은 §89②·§155⑳을 별도 경로로 판정한다(`transfer-tax-mixed-use-exemption.ts` · `-rental-residence.ts`)
  | "presaleRights"
  | "rentalHousingException"
  // 합가 명부 입력 경로 표식 — 겸용은 명부를 원시 롤스터로 갖는다
  | "noMergeRosterInputPath";

/** 제외 판정까지 끝난 주택 수 축 — 호출부(`judgeMixedUseOneHouseExemption`)가 정한다. */
interface MixedDeemedHouseCounts {
  householdHousingCount: number;
  knownHouseExclusionCount: number;
  inheritedHouseExclusionCount: number;
  knownHouseExclusionHouseIds: string[];
}

export function buildMixedDeemedInput<R extends object>(
  asset: MixedUseAssetInput,
  /** §154① 요건 입력(호출부 `exemptionReqInput`) — 그대로 펼친다 */
  exemptionReqInput: R,
  counts: MixedDeemedHouseCounts,
) {
  return {
    ...exemptionReqInput,
    isRegulatedArea:
      asset.multiHouse?.isRegulatedArea ?? asset.surchargeFallback?.isRegulatedArea ?? false,
    isOneHousehold: asset.multiHouse?.isOneHousehold ?? asset.isOneHousehold ?? false,
    temporaryTwoHouse: asset.temporaryTwoHouse,
    // SR1225-04 — 신규 주택이 권리로 완공된 주택이면 §155① 의제가 이 선언으로 갈린다(`new-house-origin.ts`).
    rightThreeYearException: asset.rightThreeYearException,
    // 이 호출은 중과 15호 ① 요소와 §155①④⑤ 비과세 축을 겸한다 — §155⑦ 농어촌주택은 여기 넘기지 않는다
    //   (`ruralHouse` 미전달 → §155⑦ 불성립). ⑥·⑦·⑧의 **비과세** 판정은 아래 `special155Basis`(`article155SpecialHouses`)가 맡는다(S08-3 — `transfer-tax-mixed-use-exemption.ts`).
    //   중과 쪽으로의 전달은 ⑥·⑧은 `culturalOrUnavoidableDeemingBasis`(#16 — 상속·조특법 제외로 2주택이 된 세대),
    //   ⑦은 같은 선언을 실어 의제를 다시 판정하는 `resolveMixedUseSurchargeDeemed`(D2-S1)가 맡는다.
    //   ⑥·⑦이 §155①과 겹친 3주택(D3)은 두 축 모두 선언을 실어 다시 판정한다(D2-T1 · D2-U1).
    // `householdHousingCount`는 §155①(일시적 2주택)·④⑤ 합가 의제의 「2주택」 판정에 쓴다 —
    //   단건 E-3·E-3.5와 같은 비과세 축(폼 세대 주택 수, 겸용주택 자신 포함 · 조특법 제외 후)이다.
    //   E-14 — 단건 15호 ① 요소와 같은 규칙(`surcharge15HouseCount`) · E-14d §155②③ 제외 포함.
    householdHousingCount: counts.householdHousingCount,
    ruralHouse: undefined,
    marriageMerge: asset.multiHouse?.marriageMerge,
    parentalCareMerge: asset.multiHouse?.parentalCareMerge,
    isFirstTransferredInMerge: asset.isFirstTransferredInMerge,
    doneeHousehold: asset.doneeHousehold,
    /**
     * §155④⑤ 합가 전 구성(`resolveMergeComposition`) — 겸용은 명부를 **원시 롤스터**
     * (`asset.multiHouse.houses`)로 갖고 있다. `householdHousingCount`를 위에서 제외 후
     * 수치(호출부 `surcharge15Count`)로 강제하므로 롤스터 행 수와 항상 어긋나는데, 위에서 이미
     * 계산한 제외 건(`hceAppliedForMerge`·`specialEntriesForMerge`·`inheritedExclusion`)
     * 중 명부 행으로 특정된 몫은 `knownHouseExclusionHouseIds`로 빼고 다시 센다(PR-3,
     * 사용자 결정 Q-4). 2026-10-05 — `merge-composition-unknown-unfavorable.plan.md` §3-4.
     */
    houses: asset.multiHouse?.houses,
    sellingHouseId: asset.multiHouse?.sellingHouseId,
    knownHouseExclusionCount: counts.knownHouseExclusionCount,
    inheritedHouseExclusionCount: counts.inheritedHouseExclusionCount,
    knownHouseExclusionHouseIds: counts.knownHouseExclusionHouseIds,
  };
}

/**
 * 재고주택을 뺀 **비과세 축 전용** 의제 입력 — 단건(`exemptionJudgeInput`)과 같은 값(주택 수·알려진 제외 건수·행 id에 재고를 더한다). `buildMixedDeemedInput` 값은
 * 중과 15호 ① 요소와 공유하므로 재고를 반영하지 않는다(중과 주택 수 불변 · R1). 재고가 없으면 같은 참조라 종전 동작이다.
 * §155①④⑤ 비과세·notice 문구가 이 입력을 쓴다 — `surchargeDeemedOneHouseBy155` 등 중과 쪽은 `deemedOneHouseBy155`를 쓰고, 그것으로 서지 않을 때만
 * 이 입력의 의제를 잇는다(SR1225-45 — `transfer-tax-mixed-use-surcharge-deemed.ts`).
 */
export function withInventoryExcluded<D extends MixedDeemedHouseCounts>(deemedInput: D, inventoryIds: string[]): D {
  if (inventoryIds.length === 0) return deemedInput;
  return {
    ...deemedInput,
    householdHousingCount: Math.max(deemedInput.householdHousingCount - inventoryIds.length, 0),
    knownHouseExclusionCount: deemedInput.knownHouseExclusionCount + inventoryIds.length,
    knownHouseExclusionHouseIds: [...deemedInput.knownHouseExclusionHouseIds, ...inventoryIds],
  };
}
