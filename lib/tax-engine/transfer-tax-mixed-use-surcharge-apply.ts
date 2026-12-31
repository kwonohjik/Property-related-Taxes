/**
 * 겸용주택 주택분의 법 §104⑦ 중과 **적용**(판정 결과 → 세율 가산 · 장특 배제 · 고지). `transfer-tax-mixed-use.ts`에서 분리(800줄 정책).
 */

import { MIXED_EXPROPRIATION_SURCHARGED_NOTICE } from "./surcharge-expropriation-5ho";
import { mergeRentalCarveoutSurchargeNotice } from "./one-house/merge-rental-carveout";
import { judgeMixedUsageChangeSurcharge } from "./transfer-tax-mixed-use-usage-change-surcharge";
import { rewriteChangedPartLthdExcluded } from "./transfer-tax-mixed-use-usage-change";
import { mixedSurchargeFallbackFacts } from "./transfer-tax-mixed-use-surcharge-judge";
import { crisisOriginNotice } from "./multi-house-surcharge-crisis-origin";
import { resolveSurchargeApplication } from "./transfer-tax-surcharge-predicate";
import { landBuildingCrisisSplitNotice } from "./transfer-tax-surcharge-date-notices";
import type { judgeMixedUseMultiHouseSurcharge, MixedSurchargeJudgeArgs } from "./transfer-tax-mixed-use-surcharge-judge";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

type Judged = ReturnType<typeof judgeMixedUseMultiHouseSurcharge>;

interface MixedSurchargeApplyArgs {
  asset: MixedUseAssetInput;
  transferDate: Date;
  reductionExclusion: Judged["reductionExclusion"];
  multiHouseSurcharge: Judged["multiHouseSurcharge"];
  surchargeJudgeArgs: MixedSurchargeJudgeArgs;
  surchargeSpecialRules: MixedSurchargeJudgeArgs["rates"]["surchargeSpecialRules"];
  rentalResidence: MixedSurchargeJudgeArgs["rentalResidence"];
  meetsOneHouseRequirements: boolean;
  usageChangeCarve: { changedArea: number; residentialFloorArea: number } | undefined;
  usageChangeNotices: string[];
  warnings: string[];
}

/** 판정 결과로 주택분 중과 적용 여부를 정하고 고지를 `warnings`에 싣는다. */
export function applyMixedUseSurcharge(p: MixedSurchargeApplyArgs) {
  const {
    asset, transferDate, reductionExclusion, multiHouseSurcharge, surchargeJudgeArgs, surchargeSpecialRules, rentalResidence, meetsOneHouseRequirements, usageChangeCarve, usageChangeNotices, warnings,
  } = p;
  // §95② 본문 괄호 — 「제104조 제7항 각 호에 따른 자산」의 장기보유특별공제 **배제**.
  //
  // ⚠️ 술어가 `surchargeApplicable`이 **아니다**. 2008 위기취득 배제(부칙 §9270호 §14①)는
  //    **세율만** 배제하고 `surchargeType`은 유지하므로 §104⑦ 각 호 해당 자산인 것은 변함이 없다
  //    → 장특 배제는 존속한다(서울행정법원 2024구단72950 국승 ·
  //    `types/multi-house-surcharge.types.ts:410-412`). 반면 한시 유예(§167의3①12의2)는
  //    각 호에서 빼주는 것이라 장특이 살아난다. 단건 정본도 같은 조합이다
  //    (`transfer-tax-helpers.ts:458-461` — `isSurcharge && !isSuspended`).
  //
  // ⚠️ 적용 범위는 **주택분 한정**이다. §104⑦의 대상이 「주택(이에 딸린 토지를 포함한다)」이므로
  //    상가건물·상가부수토지, 배율초과 비사업용 토지(§104①8호 자산)에는 미치지 않는다.
  /**
   * 🔴 **정밀 판정이 없으면 원시 플래그로 fallback한다** (2026-08-25).
   *
   * 종전에는 `multiHouseSurcharge === undefined`이면 중과가 **통째로 미적용**됐다. 그런데 그
   * 객체는 `houses[]`가 있어야만 조립된다(`route.ts` — 「`houses` 미전송이면 undefined」)
   * ⇒ 사용자가 **세대 보유 주택 목록을 채우지 않으면** 조정지역 다주택인데도 중과가 안 걸렸다.
   * 실측 505,484,136원 과소과세(세율 0.65 → 0.45 · 주택분 장특공제 0 → 445,655,171).
   *
   * 일반 주택(`housing`)·재개발APT는 같은 상황에서 fallback으로 중과가 걸린다 —
   * **겸용만 달랐다**(자산 종류가 세액을 가르는 좌우 불일치).
   *
   * 🔑 `propertyType`으로 **`"housing"`을 넘긴다.** §104⑦의 대상은 「주택」이고 겸용에서
   *    중과가 미치는 것은 **주택분**이다(아래 두 번째 ⚠️). `"mixed-use-house"`를 넘기면
   *    `SURCHARGE_FALLBACK_PROPERTY_TYPES`를 넓혀야 하는데, 그 집합은 일괄·직접호출 경로의
   *    `calculateTransferTax`도 함께 보므로 **이 결함과 무관한 곳까지 움직인다**.
   *
   * ⚠️ fallback은 **근사**다 — 주택 수 제외(영 §167의3① 각 호)·상속 5년 배제·혼인 합가 차감을
   *    반영하지 못한다. 그래서 정밀 판정이 있으면 leaf가 **그것을 우선**하고(재판정 없음),
   *    fallback으로 계산했을 때는 아래에서 경고를 남긴다.
   */
  //   fallback도 양도 주택 자신의 사실(건물 취득일 · 감면주택 선판정)은 본다 — 단건과 같은 술어 입력(리뷰 US-08 · US-38 · 12의2 보유 2년).
  // MHS2612-MS-20 — 겸용은 재개발 완공APT가 아니라 `redevelopment`·`carryoverHoldingStartDate`(fallback 전용 칸)를 싣지 않는다(미도달).
  const surchargeApplication = resolveSurchargeApplication(
    { ...mixedSurchargeFallbackFacts(asset), transferDate, surchargeExcludedByReduction: reductionExclusion?.excluded === true },
    multiHouseSurcharge,
    surchargeSpecialRules,
  );

  /**
   * 정밀 판정 없이 원시 플래그로 **실제 중과를 건** 경우 — 화면에 근사임을 알린다.
   *
   * ⚠️ 술어가 `isSurchargeCase`가 **아니다**. 한시 유예(영 §167의3①12의2) 중에는 `case`가
   *    true여도 세율·장특 어느 쪽도 움직이지 않는다 — 그때 「중과를 적용했습니다」를 띄우면
   *    **하지 않은 일을 했다고 말하는 것**이 된다(실측: 2026-05-09 양도에서 경고만 떴다).
   */
  const surchargeFromFallback =
    multiHouseSurcharge === undefined && surchargeApplication.isSurchargeApplied;
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) — 정밀 판정은 `multiHouseSurcharge.warnings`가 같은 문장을 싣는다(여기서는 fallback만).
  if (multiHouseSurcharge === undefined && surchargeApplication.crisisOriginBar && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(crisisOriginNotice(surchargeApplication.crisisOriginBar));
  }
  for (const n of [landBuildingCrisisSplitNotice(asset.landAcquisitionDate, asset.buildingAcquisitionDate, surchargeApplication)]) if (n) warnings.push(n); // SR1225-51 — 주택분 판정일은 건물 취득일(세액 불변)
  if (rentalResidence?.mergeCarved && surchargeApplication.isRateSurchargeApplied) {
    const source = asset.rentalResidenceInput!;
    warnings.push(
      mergeRentalCarveoutSurchargeNotice(source, multiHouseSurcharge?.effectiveHouseCount ?? source.householdHousingCount, meetsOneHouseRequirements),
    );
  }

  // §95② 본문 괄호 — 「제104조 제7항 각 호에 따른 자산」의 장기보유특별공제 **배제**.
  //
  // ⚠️ 술어가 `surchargeApplicable`이 **아니다**. 2008 위기취득 배제(부칙 §9270호 §14①)는
  //    **세율만** 배제하고 `surchargeType`은 유지하므로 §104⑦ 각 호 해당 자산인 것은 변함이 없다
  //    → 장특 배제는 존속한다(서울행정법원 2024구단72950 국승 ·
  //    `types/multi-house-surcharge.types.ts:410-412`). 반면 한시 유예(§167의3①12의2)는
  //    각 호에서 빼주는 것이라 장특이 살아난다. 단건 정본도 같은 조합이다
  //    (`transfer-tax-helpers.ts:458-461` — `isSurcharge && !isSuspended`).
  //    leaf의 `isSurchargeApplied`가 정확히 그 조합(`isSurchargeCase && !isSuspended`)이다.
  const surchargeLthdExcluded = surchargeApplication.isSurchargeApplied;
  // SR1225-136(사용자 결정 14) — 비과세에서 뗀 바꾼 부분은 15호 등의 「같은 항의 요건을 모두 충족하는 주택」이 아니다 → §154① 요건 미충족으로 다시 판정
  const usageChangeSurcharge = usageChangeCarve ? judgeMixedUsageChangeSurcharge(surchargeJudgeArgs, surchargeSpecialRules) : undefined;
  if (usageChangeSurcharge?.echo.lthdExcluded) for (const list of [warnings, usageChangeNotices]) rewriteChangedPartLthdExcluded(list); // D2-S1 후속

  if (surchargeFromFallback) {
    warnings.push(
      "다른 보유 주택 목록이 입력되지 않아 「세대 보유 주택 수」와 조정대상지역 여부만으로 다주택 중과를 적용했습니다. " +
        "주택 수 제외 특례(소득세법 시행령 §167의3① 각 호)·상속주택 5년 배제·혼인 합가 차감은 반영되지 않았습니다 — " +
        "정확한 판정을 원하시면 보유 주택 목록을 입력하세요.",
    );
  }

  // SR1225-60 — §77 혼합 보상이라 5호로 잇지 않은 채 중과가 남았다(단건과 같은 고지)
  if (reductionExclusion?.expropriation5ho === "mixed" && surchargeApplication.isSurchargeApplied) warnings.push(MIXED_EXPROPRIATION_SURCHARGED_NOTICE);

  return { surchargeApplication, surchargeFromFallback, surchargeLthdExcluded, usageChangeSurcharge };
}
