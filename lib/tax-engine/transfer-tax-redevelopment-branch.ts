/**
 * STEP 0.65 재개발/재건축 분기 — 시행령 §166. `transfer-tax.ts` 800줄 정책 분리(NBL2611-C3 선행 분리 — **동작 불변**,
 * 본문을 그대로 옮겼다). 호출부는 `isRedevelopmentActive`일 때만 이 함수의 결과를 그대로 return 한다.
 */
import { resolveInheritedRedevelopmentAcqPrice } from "./inheritance-acquisition-helpers";
import { mergeRentalCarveoutSurchargeNotice } from "./one-house/merge-rental-carveout";
import { oneHouseJudgmentWarnings } from "./transfer-tax-one-house-warnings";
import { meetsOneHouseHoldingResidence } from "./transfer-tax-exemption";
import { calculateRedevelopmentTax } from "./transfer-tax-redevelopment";
import { judgeRedevAptOneHouseExemption } from "./transfer-tax-redevelopment-apt-exemption";
import { detectRedevelopmentBurdenedGiftNotice } from "./redevelopment-burdened-gift";
import { redevSettlementSimultaneousHoldingNotice } from "./transfer-tax-redevelopment-land-apt-notices";
import { redevRightSettlementExcludedNotice } from "./transfer-tax-redevelopment-land-apt-notices";
import { redevAptSettlementExcludedNotice } from "./transfer-tax-redevelopment-land-apt-notices";
import { redevSettlementAnotherDayNotice } from "./transfer-tax-redevelopment-land-apt-notices";
import { redevLandReceiveOnlyNotices } from "./transfer-tax-redevelopment-land-apt-notices";
import { burdenedGiftSurchargeSuspendedNotice } from "./burdened-gift-eligibility";
import { resolveSurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { TransferTaxAcquisitionOptions } from "./transfer-tax-acquisition-override";
import type { PreCalcResult } from "./transfer-tax-precalc";
import type { runSurchargeAndLandSteps } from "./transfer-tax-precalc";
import type { CalculationStep, TransferTaxInput, TransferTaxResult } from "./types/transfer.types";
import { MIXED_EXPROPRIATION_SURCHARGED_NOTICE } from "./surcharge-expropriation-5ho";
import { designatedAreaAddonNotice } from "./transfer-tax-rate-era-notice";
import { redevelopmentRightCountOf } from "./transfer-tax-rate-era-notice";

export interface RedevelopmentBranchArgs {
  /** 원본 입력(고지 판정용) */
  input: TransferTaxInput;
  /** STEP 0.45~0.62 이후 파생 입력 */
  effectiveInput: TransferTaxInput;
  options: TransferTaxAcquisitionOptions | undefined;
  parsedRates: PreCalcResult["parsedRates"];
  steps: CalculationStep[];
  warnings: string[];
  multiHouseSurchargeResult: ReturnType<typeof runSurchargeAndLandSteps>["multiHouseSurchargeResult"];
  /** SR1225-60 — §77 수용 감면의 5호 해당 상태(혼합 보상 고지용) */
  expropriation5ho: ReturnType<typeof runSurchargeAndLandSteps>["surchargeExclusionByReduction"]["expropriation5ho"];
  carryoverDetail: PreCalcResult["carryoverDetail"];
  inheritedAcquisitionStep: PreCalcResult["inheritedAcquisitionStep"];
  transferBurdenedGiftBreakdown: PreCalcResult["transferBurdenedGiftBreakdown"];
  hceGeneralHouseAcquisitionDate: Date;
}

export function runRedevelopmentBranch(a: RedevelopmentBranchArgs): TransferTaxResult {
  const {
    input,
    effectiveInput,
    options,
    parsedRates,
    steps,
    warnings,
    multiHouseSurchargeResult,
    carryoverDetail,
    inheritedAcquisitionStep,
    transferBurdenedGiftBreakdown,
    hceGeneralHouseAcquisitionDate,
  } = a;
  // 상속 종전자산: §163⑨ 상속개시일 평가액이 확인되면 취득가액이 "확인 가능"하므로 §166③ 환산·
  // §163⑥ 개산공제를 배제하고 실가(상속평가액)를 종전자산 취득가액으로 사용한다(§166③은 취득가액
  // 확인 불가 시에만 적용). 미확인 시 override 미발동 → 현행 §166③ 유지.
  //
  // 🔴 **`options.acquisitionOverride`가 있으면 발동하지 않는다** (R-15 · 2026-08-23).
  //
  //   `resolveAcquisitionOverride`(STEP 0.46)의 계약은 「STEP 2 결정 결과를 무시하고 본 값 강제」다.
  //   그런데 이 블록이 그 뒤에 돌면서 취득가액을 §163⑨ 평가액으로 **되돌리고 있었다**.
  //
  //   실제 발동 경로는 **가업상속공제 §97의2④**다 — `applyFamilyBusinessCgtStep`이
  //   `{ acquisitionOverride: imputedAcquisitionPrice }`로 재귀 호출하는데, 그 재귀 입력에는
  //   `inheritedAcquisition`이 그대로 남아 있고 `acquisitionCause`도 `"inheritance"`라 여기 걸린다.
  //
  //   실측 (재개발APT · 양도 9억 · 피상속인 취득가 5억 · 상속개시일 평가액 1억 · 적용률 0.5):
  //
  //   | | 의제세액 | 일반세액 |
  //   |---|---|---|
  //   | `inheritedAcquisition` 없음 | 135,133,664 | 211,178,735 |
  //   | 있음 (종전) | **211,178,735** | 211,178,735 |  ← 의제 산식이 일반과 같아졌다
  //
  //   의제세액 **76,045,071원 과대**. ⑤ UI가 assetKind 분기 없이 렌더되고 ④⑫⑭ 배관도 모두
  //   있어 **도달 가능한 활성 결함**이었다(⑧ validate 통과 실측).
  //
  //   법령상으로도 override가 이긴다 — 「소득세법」 §97의2④는 **법률 단서**로
  //   「가업상속공제가 적용된 자산 … **다만, 취득가액은 다음 각 호의 금액을 합한 금액으로 한다**
  //    (1호 피상속인 취득가액 × 적용률 + 2호 상속개시일 자산가액 × (1−적용률))」이라고 정한다.
  //   §163⑨은 시행령이고 「§97①1호 가목을 적용할 때」의 규정이라 이 특례를 덮을 수 없다.
  //
  // 📌 **override가 없을 때 이 블록은 no-op이다** (코드 분석 · R-15).
  //   `resolveInheritedRedevelopmentAcqPrice`가 반환하는 값은 STEP 0.45가 이미
  //   `input.acquisitionPrice`에 넣은 값과 항상 같다:
  //     · post-deemed → `r.acquisitionPrice` 그대로
  //     · pre-deemed  → ①②가 이기면 `clauseA`(STEP 0.45가 실가로 이미 넣음), ③(§166③ — STEP 0.45가 같은 산식으로
  //       비교)이 이기면 null이라 재개발 분기가 §166③을 계산한다(계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §12).
  //   그래서 뮤테이션으로 이 블록을 통째로 무력화해도 회귀가 0건이었다(R-10 M-4).
  //   ⛔ 그렇다고 **지우지는 말 것** — 위 override 가드가 이 블록의 유일한 실효 동작이고,
  //      post-deemed의 「채택 여부가 아니라 확인 가능 여부」 계약을 명시적으로 표현하는 지점이기도 하다.
  let redevInput = effectiveInput;
  if (
    effectiveInput.acquisitionCause === "inheritance" && !transferBurdenedGiftBreakdown /* 부담부증여는 §159 채무비율 안분값을 덮지 않는다(계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §18 결함 R) */ &&
    options?.acquisitionOverride === undefined
  ) {
    const inhAcqPrice = resolveInheritedRedevelopmentAcqPrice(inheritedAcquisitionStep);
    if (inhAcqPrice !== null) {
      redevInput = { ...effectiveInput, acquisitionPrice: inhAcqPrice, useEstimatedAcquisition: false };
    }
  }
  // STEP 0.65a: 완공 신축주택(subject="apt") §89①3호가목 비과세 판정 + 주택수 제외 산출물.
  //   근거·게이트(청산금 수령 단독신고 제외 — OH-19)·거주월수 단일 소스(OH-48)는 분리 파일 주석.
  const {
    exemptionResult: redevExemption,
    houseCountExclusion: redevHouseExclusion,
    oneHouseTable2Axis: redevOneHouseTable2Axis,
    judgeInput: redevJudgeInput,
  } = judgeRedevAptOneHouseExemption(redevInput, steps, hceGeneralHouseAcquisitionDate, parsedRates, warnings);
  // 일반 주택 경로와 같은 판정 안내(미충족 특례 · 판정 보류 · 재기산 등) — 종전엔 하나도 옮기지 않았다(계획서 redev-apt-one-house-warning-parity.plan.md).
  if (redevExemption && redevJudgeInput) {
    warnings.push(
      ...oneHouseJudgmentWarnings(redevExemption, {
        input,
        judgeInput: redevJudgeInput,
        surchargeApplicable: multiHouseSurchargeResult?.surchargeApplicable,
        lthdOnlyExcluded: multiHouseSurchargeResult?.rateSurchargeStatutoryExcluded === true && !multiHouseSurchargeResult.isSurchargeSuspended,
        oneHouseRules: parsedRates.oneHouseSpecialRules,
      }),
    );
  }

  // 🔴 종전에는 `multiHouseSurchargeResult`를 **넘기지 않았다** — STEP 0.5(`:219`)에서
  //    판정해 놓고 이 분기가 버렸다. 형제 경로 둘(`buildExemptEarlyResult` ·
  //    `handleMultiParcelBranch`)은 처음부터 넘기고 있었다.
  //
  // 🔴 `carryoverDetail`도 같은 이유로 버려지고 있었다 (E3-06) — STEP 0.475가 §97의2
  //    A/B를 판정해 `workingInput`까지 교체해 놓고 그 근거가 결과에 실리지 않아
  //    ① 결과 화면 A/B 비교 카드 미표시 ② 다건 §97의2②3호 신고단위 비교에서 자산 누락
  //    ③ 신고서 표시 취득가액이 수증자 것으로 되돌아감 — 셋이 함께 발생했다.
  /**
   * β 적용 고지 (§159 × §166 결합에 명문·해석례 없음) — `warnings`에 push한다.
   * `detectBurdenedGiftMultiHouseWarning` 선례와 같은 배선이다(별도 컴포넌트 없음).
   * 근거·문구는 `redevelopment-burdened-gift.ts`.
   */
  const redevBgNotice = detectRedevelopmentBurdenedGiftNotice({
    propertyType: redevInput.propertyType,
    hasRedevelopment: redevInput.redevelopment !== undefined,
    isBurdenedGift: transferBurdenedGiftBreakdown !== undefined,
  });
  if (redevBgNotice) warnings.push(redevBgNotice);
  // 입주권 양도 + 청산금 수령 — 청산금 상당분(종전 부동산의 분할양도)은 §166①2호 나목이 빼므로 따로 신고해야 함을 알린다.
  const settlementExcludedNotice = redevRightSettlementExcludedNotice(redevInput);
  if (settlementExcludedNotice) warnings.push(settlementExcludedNotice);
  // 완공 아파트 양도 + 청산금 수령 — 청산금분을 뺐으면 그 사유를, 넣고 계산했는데 양도일이 다르면 확인 필요를 알린다(SR1225-33).
  const aptSettlementNotice = redevAptSettlementExcludedNotice(redevInput) ?? redevSettlementAnotherDayNotice(redevInput);
  if (aptSettlementNotice) warnings.push(aptSettlementNotice);
  // SR1225-34 · SR1225-138 — 토지 출자 청산금 단독신고. 「주택의 양도였다면 중과인가」는 출자 종류만 주택으로 바꿔 같은 술어로 본다.
  if (redevInput.redevelopment) {
    const asHouse: TransferTaxInput = { ...redevInput, redevelopment: { ...redevInput.redevelopment, originalAssetType: "housing" } };
    warnings.push(
      ...redevLandReceiveOnlyNotices(redevInput, resolveSurchargeApplication(asHouse, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules).isSurchargeApplied),
    );
  }
  // MHS2612-MS-20 (P-03-h) — 청산금 수령 동시신고 × 토지 출자 준공일 단기세율 기산: 세액은 현행, 몫별 분리는 확인 필요로만 알린다.
  //   고지는 단기세율(104-1-2·104-1-3)이 실제로 세율을 정한 결과에만 싣는다(R20-L5n — 중과·일반 누진이 이기면 준공일 기산 단기세율이 선 것이 아니다). 아래 계산 뒤에 붙인다.
  const redevSettlementHoldingNotice = redevSettlementSimultaneousHoldingNotice(redevInput);
  if (redevInput.mergeRentalCarveout && multiHouseSurchargeResult?.surchargeApplicable) {
    warnings.push(
      mergeRentalCarveoutSurchargeNotice(
        redevInput,
        multiHouseSurchargeResult.effectiveHouseCount,
        !!redevJudgeInput && meetsOneHouseHoldingResidence(redevJudgeInput, parsedRates.oneHouseSpecialRules.one_house_exemption),
      ),
    );
  }

  const redevResult = calculateRedevelopmentTax(redevInput, parsedRates, steps, multiHouseSurchargeResult, {
    exemptionResult: redevExemption,
    oneHouseTable2Axis: redevOneHouseTable2Axis,
    carryoverDetail,
    warnings,
    houseCountExclusion: redevHouseExclusion,
    inheritedAcquisitionStep,
    burdenedGift: transferBurdenedGiftBreakdown,
  });
  if (redevSettlementHoldingNotice && (redevResult.rateClause === "104-1-2" || redevResult.rateClause === "104-1-3")) {
    redevResult.warnings = [...(redevResult.warnings ?? []), redevSettlementHoldingNotice];
  }
  // SR1225-60 — §77 혼합 보상이라 5호로 잇지 않은 채 중과가 남았다(일반 경로 `transfer-tax.ts`와 같은 고지)
  if (a.expropriation5ho === "mixed" && !redevResult.isExempt && redevResult.surchargeType && !redevResult.isSurchargeSuspended) {
    redevResult.warnings = [...(redevResult.warnings ?? []), MIXED_EXPROPRIATION_SURCHARGED_NOTICE];
  }
  // SR1225-112 — 구 §104④ 지정지역 가산 미반영 고지(일반 경로 `transferRateEraNotices`와 같은 문장). 세율이 쓰인 완공 아파트 결과에만.
  const addonNotice = !redevResult.isExempt && redevResult.transferGain > 0
    ? designatedAreaAddonNotice({
        transferDate: redevInput.transferDate,
        isHouse: redevInput.propertyType === "redevelopment_apt",
        houseAndRightCount: redevInput.householdHousingCount + redevelopmentRightCountOf(redevInput.presaleRights),
      })
    : undefined;
  if (addonNotice) redevResult.warnings = [...(redevResult.warnings ?? []), addonNotice];
  // SR1225-91 — 부담부증여 × 한시 유예 고지. 일반 주택(`transfer-tax.ts`)과 같은 문장이고, 전액 비과세면 세율이 쓰이지 않아 싣지 않는다.
  if (transferBurdenedGiftBreakdown && redevResult.isSurchargeSuspended && !redevResult.isExempt) {
    const surcharge = resolveSurchargeApplication(redevInput, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules);
    redevResult.warnings = [
      ...(redevResult.warnings ?? []),
      burdenedGiftSurchargeSuspendedNotice(surcharge, redevInput.transferDate, multiHouseSurchargeResult?.surchargeSuspensionBasis),
    ];
  }
  return redevResult;
}
