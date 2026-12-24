/**
 * 양도소득세 계산 API 호출 함수
 * TransferFormData (assets[] 기반) → POST /api/calc/transfer → TransferAPIResult
 *
 * Phase 1: 서버 Zod 스키마 미변경 — 클라이언트에서 기존 포맷으로 변환하여 전송.
 * assets.length === 1 → single 엔드포인트, >= 2 → bundled 엔드포인트.
 */

import { longResidencePayload } from "@/lib/calc/long-residence-scope";
import { surchargeReliefPayload } from "./surcharge-relief-scope";
import { inheritedPresalePayload } from "./unsold-98-inherited-presale";
import { buildPreDeemedPurchasePayload } from "./transfer-pre-deemed-purchase-form";
import { buildRelatedPartyPricePayload } from "./related-party-price-payload";
import { buildBuyerPaidTaxPayload } from "./buyer-paid-tax-form";
import { sellingHouseStdPricePayload } from "@/lib/calc/selling-std-price-scope";
import { buildExemptionProvisoPayload } from "./exemption-proviso-payload";
import { depreciationSupport } from "./depreciation-scope";
import { buildFinalHouseRestartPayload, calcFinalHouseRestartInScope } from "./final-house-restart";
import { buildInheritanceGeneralHousePayload } from "@/lib/calc/inheritance-general-house-scope";
import { parseAmount } from "@/lib/calc/number-parse";
import { withInScopeTransferExpenses } from "./transfer-expense-in-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { bundleRightAssetCount, resolveHouseholdHousingCount, resolveHouseholdRightCount } from "@/lib/calc/household-house-count";
import { primaryEngineStdPriceAtTransfer } from "./engine-std-price-at-transfer";
import { effectiveBundledSaleMode } from "@/lib/calc/bundled-sale-mode";
import {
  calcEffectiveIsRegulatedAtTransfer,
  calcEffectiveWasRegulatedAtAcquisition,
  calcStoredRegulatedFlags,
  GIFT_HOUSEHOLD_SCOPE_PRIMARY,
} from "@/lib/calc/effective-regulated-at-acquisition";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { BundledApportionmentResult } from "@/lib/tax-engine/bundled-sale-apportionment";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import {
  buildHouseholdSpecialPayload,
  buildMergeFacts,
  buildPenaltyAmendmentPayload,
  buildPreHousingDisclosurePayload,
  buildNewConstructionPayload,
} from "./transfer-tax-api-body-blocks";
import { toEngineReductions, toSelfCultivatedExpropriatedLand, getOwnershipRatio, applyRatio, toRentalHousingExceptionApi, buildExpropriationInput, buildReplacementHousePayload, buildRightThreeYearExceptionPayload, buildMergedHouseholdFirstHousePayload, buildPre1990LandPayload, buildSameHouseholdInheritancePayload, isFullFractionalBundle } from "./transfer-tax-api-helpers";
// ⚠️ 신규 import는 한 라인에 한 named만 — lint-staged `eslint --fix`가 미사용 import 정리 시
//    같은 라인의 사용 중인 named까지 제거하는 함정이 있다(루트 CLAUDE.md).
import { buildPrimaryContext } from "./transfer-tax-api-primary-context";
import { successorRightActualAcquisition } from "./transfer-successor-right";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { isReceiveOnlyFiling } from "./redev-field-scope";
import { successorRightStdPriceAtAcq } from "./transfer-successor-right";
import { multiParcelIgnoresAssetSec163_9 } from "./multi-parcel-sec163-9";
import { multiParcelSec163_9Proviso1Asset } from "./multi-parcel-sec163-9";
import { buildParcelsPayload } from "./transfer-tax-api-parcels";
import { buildBundledPrimaryPayload } from "./transfer-tax-api-bundled";
import { postTransferCalc } from "./transfer-tax-api-post";
import { buildSplitPayload, makeRatioed, isSplitPayloadActive } from "./transfer-tax-api-split";
import { buildLandStdAtAcquisitionPayload } from "./transfer-tax-api-split";
import { buildLandPartCausePayload } from "./transfer-tax-api-split";
import { buildLandHoldingResidencePayload } from "./transfer-land-holding-residence-scope";
import { buildLandRebuildPayload } from "./transfer-land-rebuild";
import { anyPartCarryover } from "./transfer-land-part-cause";
import { legacyExpenseMovesToParts } from "./split-legacy-expense";
import { buildHousesPayload } from "./transfer-tax-api-houses";
import { rosterOriginQuestionOpen } from "./roster-origin-question";
import { householdFactsAssetOf } from "./household-facts-asset";
import { householdFactsFormView } from "./household-facts-view";
import { householdFactsCompanionAssetId } from "./household-facts-view";
import { primaryCarryoverTaxationPayload } from "./transfer-tax-api-carryover-primary";
import { withHiddenSuccessorRightModeActual } from "./transfer-successor-right";
import { carryoverAcquisitionDateFallback } from "./transfer-tax-api-carryover";
import { buildNonBusinessLandRaw } from "./non-business-land-request";
import { buildMixedUsePayload } from "./transfer-tax-api-mixed-use";
import { buildBurdenedGiftInfo, burdenedGiftBundleTotalSalePrice } from "./transfer-tax-api-burdened-gift";
import { buildCompanionBurdenedGiftWholeInfo } from "./transfer-tax-api-burdened-gift";
import { burdenedGiftAssumedDebtOf } from "./burdened-gift-assumed-debt";
import { burdenedGiftAssumedDebtTotal } from "./burdened-gift-assumed-debt";
import { gbBgInfoTransferDate } from "./transfer-tax-api-burdened-gift";
import { buildSameAdjustmentPeriodInput } from "./transfer-same-adjustment-period-input";
import {
  buildInheritedAcquisitionPayload,
  buildInheritedHouseValuationPayload,
  buildCommercialInheritanceValuationPayload,
  buildBuildingSec164Payload,
} from "./transfer-tax-api-inheritance";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";
import { selfBuiltActive } from "./self-built-scope";
import { generalExtensionAppraisalApplies } from "./extension-appraisal-penalty";
import { withSelfBuiltHousing } from "./transfer-tax-api-self-built-housing";
import { primaryEnginePropertyType } from "./transfer-tax-api-helpers";

// 하위 호환 재수출 — 기존 import 경로 유지
import { buildOneHouseExtraFactsPayload } from "./one-house-extra-facts-payload";
import { calcReplacementHouseApplies } from "./replacement-house-scope";
import { buildCalcGiftHouseholdPayload } from "./gift-household-payload";
import { buildSuccessorGiftHouseholdPayload } from "./gift-household-payload";
import { primaryReductionsWithRows } from "@/lib/calc/house-count-exclusion-rows";
import { specialHouseExclusionsPayload } from "@/lib/calc/house-count-exclusion-rows";
import { calcProvisoMode } from "./transfer-tax-api-residence";
import { redevPreApprovalAcqMode } from "./redev-pre-approval-acq-mode";
import { redevActualAcquisitionPriceRaw } from "./redev-acquisition-price-source";
import { withRedevCarryoverAcqMode } from "./redev-carryover-acq-mode";
import { redevHiddenGeneralStdPrice } from "./redev-acquisition-price-source";
import { nblDesignatedAreaPayload } from "./nbl-designated-area";
import { buildHouseFirstDisclosurePayload } from "./house-first-disclosure";
import { bgIgnoresCommercialEstimated } from "./bg-asset-acq-mode-scope";
import { assetContractDateForCause } from "@/lib/tax-engine/transfer-reductions/asset-contract-date";
import { isForeignRealEstateForm } from "./transfer-foreign-scope";
import { FOREIGN_DOMESTIC_PATH_GUARD_MESSAGE } from "./transfer-foreign-messages";
import { calcParentalCareMergeSendable } from "./temporary-two-house-section-scope";
import type { ForeignTransferResult } from "./transfer-foreign-result";
export { toEngineReductions } from "./transfer-tax-api-helpers";

/** 계산 기준 표지(서버가 싣는다) — 없으면 2026.12.22. 공포 개정 전 엔진의 결과다 */
type LawRevisionStamp = { lawRevisionLevel?: number };
export type SingleTransferResult = { mode: "single"; result: TransferTaxResult } & LawRevisionStamp;
export type BundledTransferResult = {
  mode: "bundled";
  apportionment: BundledApportionmentResult;
  aggregated: AggregateTransferResult;
  /** 부담부증여 §159·증여세 통합 명세 (일반건물 + 부담부증여 모드에서만 포함). */
  transferBurdenedGiftBreakdown?: import("@/lib/tax-engine/types/transfer-burdened-gift.types").TransferBurdenedGiftBreakdown;
} & LawRevisionStamp;
export type MixedUseTransferResult = { mode: "mixed-use"; result: MixedUseGainBreakdown } & LawRevisionStamp;
export type TransferAPIResult = SingleTransferResult | BundledTransferResult | MixedUseTransferResult | ForeignTransferResult;

/** 엔진이 이해하는 3종 assetKind (right_to_move_in / presale_right → housing) */

/**
 * ④ 요청 본문 — 동기·순수. 가격 조정 범위 판정(⑤ 안내 · ⑥ 사이드바 · ⑧ validate — `related-party-price-form-scope.ts`)이
 * **같은 본문**을 읽는다(계획서 related-party-price-adjustment §4.2 — 술어 단일 소스).
 */
export function buildTransferTaxRequestBody(formInput: TransferFormData): Record<string, unknown> {
  // 국외 폼을 국내 경로로 보내면 빈 국내 자산이 조용히 계산된다 — 국외는 `callForeignRealEstateAPI`(④)로만 간다.
  if (isForeignRealEstateForm(formInput)) throw new Error(FOREIGN_DOMESTIC_PATH_GUARD_MESSAGE);
  // 화면에 보이는 양도비만 싣는다 — 숨은 총 양도비·꺼진 자산 양도비를 비운다(O-9, ⑥과 같은 leaf).
  // 재개발 × 이월과세 — ⑤ 라디오 대신 이월과세 ② 토글이 산정 방식을 정한 사본(⑧·⑤와 같은 leaf · `redev-carryover-acq-mode.ts`) · 이월과세 승계 입주권은 숨은 승계 산정 방식 플래그를 끈다.
  const form = withHiddenSuccessorRightModeActual(withRedevCarryoverAcqMode(withInScopeTransferExpenses(formInput)));
  const primary = form.assets[0];
  if (!primary) throw new Error("자산이 없습니다.");

  // 지분 모드(같은 물건 분할취득) 여부 — companion basic을 primary에서 병합할지 게이트.
  const fractionalBundleMerge = isFullFractionalBundle(form.assets, form.assetSplitMode);

  // ── 대표 자산 감면 (자산별 reductions 배열 + 명부 행 ⑥의 §99의4·§98의9 — 게이트는 공용 술어) ──
  // NH-14 후속 — 함께 양도 주택이 세대 기준 자산이면 명부 행 ⑥ 감면(§99의4·§98의9)은 그 주택 카드가 받는다(`transfer-tax-api-bundled.ts`).
  const hfCompanionId = householdFactsCompanionAssetId(form);
  const householdView = householdFactsFormView(form);
  const reductions = toEngineReductions(hfCompanionId ? (primary.reductions ?? []) : primaryReductionsWithRows(form), primary, primary.expropriationNoticeDate);

  // ── ④⑬ 비사업용 토지 정밀판정 raw 페이로드 (서버 buildNblEngineInput이 nested+Date 변환) ──
  const nblRaw = buildNonBusinessLandRaw(primary, form.transferDate);

  // ── 다른 보유 주택 목록 (④⑬ 헬퍼로 위임 — transfer-tax-api-houses.ts) ──
  // 분양권/입주권만 있고 다른 주택은 없는 경우(양도주택 + 분양권)도 정밀 판정되도록 게이트 확장.
  // NH-14 — 첫 자산이 주택 계열이 아니어도 함께 양도 주택이 있으면 그 주택이 «세대·주택 현황»의 기준 자산이다(⑤ `Step4` 칸 · ⑧과 같은 leaf).
  //   명부의 양도 주택 행(`sellingHouseId`)·세대 주택 수·분양권 목록이 모두 이 자산 종류로 갈린다.
  const householdAsset = householdFactsAssetOf(form.assets, form.assetSplitMode) ?? primary;
  const housesPayload = buildHousesPayload(
    householdAsset,
    form.houses,
    form.presaleRights.length,
    form.sellingHouseExclusion,
    form.transferDate,
    // MHS2612-MS-16 — 원조합원 기존건물 취득일은 ⑤ 경위 질문이 열린 행만(⑤ `HousesListSection`과 같은 leaf)
    { originQuestionOpen: (h) => rosterOriginQuestionOpen(form, h, false) },
  );

  // ── 세대 보유 분양권·입주권 (취득일 입력분만 — §104⑦2호·4호 주택수 산입) ──
  // 다건 ⑬과 **같은 leaf**를 쓴다 — 종전에는 다건에 이 규칙이 아예 없어 침묵 소실했다(P1-02).
  const presaleRightsPayload = buildPresaleRightsPayload(householdAsset.assetKind, form.presaleRights);

  // 취득가 산정방식은 자산-수준 플래그에서 도출 (Step1↔Step3 통합 후).
  // 폼-전역 form.acquisitionMethod / form.appraisalValue 는 더 이상 사용하지 않음.
  /**
   * 조합원입주권 — 추계 3형 중 **감정가액·매매사례가액은 입력 경로 자체가 없다**(2026-08-23).
   *
   * 원조합원(§166①)의 취득가액은 「기존건물과 그 부수토지의 취득가액」이고, 확인할 수 없는 경우의
   * 대체수단은 §166③ **환산**으로 법이 이미 정해 두었다. 승계조합원(§97①1호 가목)은 승계 매입가가
   * 실지거래가액이다. 어느 쪽도 §176의2③ 감정·매매사례 추계를 쓰지 않으며, 엔진도 §166 경로에서
   * `appraisalValue`·`similarSalesValue`를 **읽지 않는다**(`transfer-tax-redevelopment.ts:90`).
   *
   * 종전에는 상단 축 A 라디오로 그 두 방식을 고를 수 있었고, 고르면 `acquisitionPrice`가 **0**이 되어
   * 「인가전 양도차익 = 권리가액 − 0」으로 **오류 없이 과대과세**됐다. 상단 축 A는 UI에서 제거하되,
   * 이미 저장된 stale 플래그가 남아 있어도 계산이 틀어지지 않도록 여기서 무력화한다.
   * (완공APT는 본 PR 범위 밖 — 현행 동작을 유지한다. anchor A-8이 트립와이어다.)
   */
  /**
   * ④ **주 자산 컨텍스트** — 취득 모드 플래그 + 자산 종류별 서브페이로드.
   *
   * `transfer-tax-api-primary-context.ts`로 분리했다(800줄 정책). 구조분해로 받으므로
   * **하류 참조는 하나도 바뀌지 않는다** — 무동작 리팩터임을 그 형태가 보장한다.
   */
  const {
    isSuccessorRight,
    isSalesCase,
    isAppraisal,
    isEstimated,
    hasPre1990,
    hasPre1990ForSec164,
    usesPhd,
    isCarryoverGeneral,
    parcelModeActive,
    firstParcelAcqDate,
    isCommercialBuilding,
    cbValuation,
    cbAppurtenantLand,
    isGeneralBuilding,
    gbSeparateOn,
    gbValuation,
    gbShares,
    isRedevelopment,
    redevPayload,
    isBurdenedGift,
    companionBgDebtOverrides,
    bgInfo,
  } = buildPrimaryContext(form, primary, fractionalBundleMerge);
  // 원조합원 §166 자산의 화면에 없는 일반 기준시가 칸 — 감면 기준시가 폴백으로 새지 않게 싣지 않는다(⑤⑧과 같은 leaf).
  const redevHiddenStd = redevHiddenGeneralStdPrice(primary, form);

  // 겸용주택 분리계산 payload 빌드
  const isMixed = primary.assetKind === "housing" && primary.isMixedUseHouse;

  // 🚨 이슈 8: silent skip 방지 — 토글 ON & direction 미선택 시 명시적 throw
  if (isMixed && primary.hasPartialUsageChange && !primary.partialChangeDirection) {
    throw new Error("보유 중 일부 용도변경: 취득시 자산 구성을 선택하세요.");
  }

  const mixedUsePayload = buildMixedUsePayload(primary, form);

  // 공유 지분 — primary 자산의 지분 모드 처리 (다자산 일괄양도는 buildAssetPayload에서 별도 처리)
  const primaryRatio = getOwnershipRatio(primary);
  const primaryFractional = primaryRatio < 1.0;
  // 지분 스케일 적용기 — 금액 필드 전용 단일 진입점 (transfer-tax-api-split.ts).
  const ratioed = makeRatioed(primaryRatio, primaryFractional);
  /**
   * 지분(공유) 모드 스케일러 — **숫자 금액용**.
   *
   * 화면 규약은 「모든 금액을 100% 기준으로 입력하고 시스템이 지분율을 적용한다」이다
   * (`OwnershipRatioInput.tsx:13`). 종전 `acquisitionPrice` 삼항은 이 규칙을 **가장 마지막
   * 갈래에만** 붙여 두어 승계조합원 입주권·§166 재개발 갈래가 100%로 새 나갔다(U2-03).
   * ⇒ 삼항 **전체를 한 번** 감싸 갈래가 늘어도 규칙이 따라오게 한다.
   */
  const shareOf = (v: number): number => (primaryFractional ? applyRatio(v, primaryRatio) : v);
  /**
   * 함께양도(다른 물건) 묶음 안의 지분 primary — 축 B(같은 물건 지분 분할, `fractionalBundleMerge`)가 아니다.
   * 양도가액·안분 키는 물건 전체(100%) 입력 × 지분율이고, 「총양도가 × 지분율」 자동가는 축 B 전용이다(2026-10-10).
   */
  const primaryShareInCompanion = primaryFractional && form.assets.length > 1 && !fractionalBundleMerge;
  // 파트 필드 전송은 buildSplitPayload 담당 — 여기선 §166⑥ 안분 3요소 게이트로만 쓴다.
  const isSplitActive = isSplitPayloadActive(primary, isBurdenedGift, { transferDate: form.transferDate });
  // 개산공제(§163⑥) base 축소용 지분율 — 금액 필드와 달리 **기준시가는 raw 100% 유지**하고,
  // 엔진이 개산공제 계산 지점에서만 적용한다(설계 transfer-fractional-lump-sum-deduction).
  const ownershipRatioForDeduction = primaryFractional ? primaryRatio : undefined;
  const totalContractPrice = burdenedGiftBundleTotalSalePrice(form.assets, parseAmount(form.contractTotalPrice), fractionalBundleMerge);
  // 증환지 증가분이 있으면 결정방식은 `apportioned` 강제 — ⑤·⑧과 **같은 leaf**를 쓴다(H8).
  const effBundledSaleMode = effectiveBundledSaleMode(form);
  // 폼-수준 총 양도비 (B3) — 지분 모드 자동 안분의 분자 sourcing.
  // primary.transferExpense가 직접 입력되면 그것이 우선, 미입력시 form.totalTransferExpense × ratio 사용.
  const formTotalTransferExpense = parseAmount(form.totalTransferExpense || "0");
  /**
   * 🔴 **공통 양도비를 자산에 직접 싣는 경로와 신고 단위로 보내는 경로는 배타다** (Q08).
   *
   * 함께양도(컴패니언) 번들이 나갈 때는 폼-수준 총 양도비를 `commonTransferExpense`로
   * **한 번만** 보내고 엔진이 §100② 후단대로 양도가액 비율로 안분한다. 그때 자산에도 실으면
   * 이중 계상이다. 종전에는 이 값이 **주 자산에 100%** 실리고 컴패니언에는 0이 갔다.
   */
  const isCompanionBundle = form.assets.length > 1 && gbShares === undefined;
  const primaryTransferExpenseDirect = parseAmount(primary.transferExpense);
  const primaryEffectiveTransferExpense =
    primaryTransferExpenseDirect > 0
      ? primaryFractional
        ? applyRatio(primaryTransferExpenseDirect, primaryRatio)
        : primaryTransferExpenseDirect
      : isCompanionBundle
        ? 0 // 공통분은 아래 `commonTransferExpense`로 신고 단위 1회 전송 (§100② 후단)
        : primaryFractional && formTotalTransferExpense > 0
          ? applyRatio(formTotalTransferExpense, primaryRatio)
          : formTotalTransferExpense; // 단건: form-level이 있으면 사용, 없으면 0

  // 부담부증여 (소령 §159) — 양도가액은 엔진 STEP 0.48에서 채무 안분 후 자동 override.
  // 단, Zod schema는 transferPrice >0 요구이므로 채무 합계를 placeholder로 전달 (엔진에서 다시 계산 — 값은 응답에 영향이 없다: 실측 1·2억·50억 응답 동일).
  // 함께 부담부증여 묶음(축 B 아님)은 신고 단위 합계다 — 주 자산 자신의 채무는 0 일 수 있다(채무는 설정된 물건에만 입력). 종전에는 주 자산 채무만 실어 0 이면 400 이었다.
  const isBurdenedGiftPrimary = primary.transferType === "burdened_gift";
  const burdenedGiftPlaceholderTransferPrice = isBurdenedGiftPrimary
    ? form.assets.length > 1 && !fractionalBundleMerge
      ? burdenedGiftAssumedDebtTotal(form.assets)
      : burdenedGiftAssumedDebtOf(primary)
    : 0;

  // 사례 46 — receiveOnly 모드: transferPrice = settlementAmount, transferDate = settlementSaleDate 자동 미러
  // memory `mirror-pattern` 3중 패턴 (UI display + API + validate). 엔진은 receiveOnly 분기에서 transferPrice 무시 — 2중 안전망.
  //
  // ⚠️ **완공 APT 양도(subject="apt") 전용이다.** 엔진의 receiveOnly 구현은 `computeAptReceive`
  //    (redevelopment-split.ts) 안에만 있어 입주권(subject="right") 분기에는 대응 산식이 없다.
  //    subject 가드 없이 두면 「양도차익 0 강제」는 걸리지 않은 채 여기서 양도가액만 청산금 수령액으로
  //    교체돼 **양도차익이 조용히 사라진다**(실측: 4.2억 양도 → 청산금 분 양도차익 1.7억 → 0).
  //    subject는 `redevPayload`가 단일 소스 — UI display fallback과 같은 값이다(복제 금지).
  // 술어는 `redev-field-scope.ts` 단일 소스 — ⑥ 사이드바가 **같은 함수**를 쓴다(C1-05).
  // 종전에는 여기에만 있어 사이드바가 계약 총액을 신고단위 양도가액으로 표시했다.
  const isReceiveOnly = isReceiveOnlyFiling(primary);
  const receiveOnlySettlementAmount = isReceiveOnly ? parseAmount(primary.redevSettlementAmount) : 0;
  // 함께 파는 자산이 있으면 묶음 양도일은 폼 값이다 — 첫 자산의 고시일로 바꾸면 다른 자산의 보유기간까지 끝난다.
  // 단독 APT는 자기 `settlementSaleDate` 축으로 계산된다(계획서 `bundle-receive-only-order.plan.md` V-1).
  const receiveOnlyTransferDate = isReceiveOnly && primary.redevSettlementSaleDate && form.assets.every((a) => isReceiveOnlyFiling(a))
    ? primary.redevSettlementSaleDate
    : null;

  // ④ 비주택 → 주택 용도변경 (§95⑤·⑥ · 시행령 §154⑤ 단서).
  // 술어는 단일 소스 — UI·validation과 같은 함수를 쓴다.
  const usageConversionOn = isUsageConversionActive(primary);
  // §95⑤2호 — 주택으로 보유한 기간 중의 거주기간만 산입한다. 구간 입력이면 여기서 잘라낸다.
  // (`direct` 모드는 시점 정보가 없어 클램프 불가 — 원값 유지 + Step4 안내. 계획 C-10b)
  const residence = clampResidenceToHousingPeriod(
    primary,
    form.transferDate,
    form.residencePeriodMonths,
    usageConversionOn ? primary.residentialUseStartDate : undefined,
  );

  // 분리 축 전송 조각 — 아래 body 스프레드와 ④ 역방향(토지 보유기간 중 거주 개월)이 같은 값을 읽는다.
  const splitPayload = buildSplitPayload(primary, { isBurdenedGift, usesPhd, ratioed, primaryCtx: { transferDate: form.transferDate }, ...(primaryFractional ? { shareRatio: primaryRatio } : {}) });
  const body = {
    // commercial_building/general_building은 그대로 송신 — 엔진 진입 조건 충족
    // 추가로 서브객체(commercialBuildingValuation/generalBuildingValuation)로 환산취득가 데이터 전달
    // 겸용주택 → "mixed-use-house" · 부정합 재개발 조합 방어 remap — `primaryEnginePropertyType`(일체과세 배지와 같은 leaf)
    propertyType: primaryEnginePropertyType(primary),
    transferPrice: isReceiveOnly && receiveOnlySettlementAmount > 0
      ? receiveOnlySettlementAmount
      : isBurdenedGiftPrimary
        ? burdenedGiftPlaceholderTransferPrice
        : primaryFractional
          ? applyRatio(totalContractPrice, primaryRatio)
          : totalContractPrice,
    /**
     * 12억 안분 분모용 총 물건 양도가액 — primary 지분 모드 전용. 단건·축 B = 계약 총액(같은 물건 전체).
     * 함께양도 묶음(다른 물건)의 지분 primary = 그 물건 전체 양도가액: actual은 100% 입력값, apportioned는 안분 전이라
     * 모른다(미설정 → route가 안분액 ÷ 지분율로 채운다). 총액은 여러 물건의 합이라 쓰면 안 된다(2026-10-10).
     *
     * 부담부증여 primary는 보내지 않는다(1h-G1-6) — 양도가액이 채무 안분으로 정해져 화면에 「총 양도가액」 칸이 없고
     * (`contractTotalPrice` 검증 면제 — `transfer-tax-validate.ts:84`) ④가 0을 실었다. Zod는 양수만 받아(`transfer-tax-schema-base-shape.ts:62`)
     * 지분 부담부증여가 전부 400이었다. 12억 분모는 엔진이 물건 전체 보충적평가액(`wholePropertySupplementary`)을 `burdenedGiftDenominator`로 싣는다.
     */
    totalPropertyTransferPrice: !primaryFractional || isBurdenedGiftPrimary
      ? undefined
      : primaryShareInCompanion
        ? (effBundledSaleMode === "actual" && primary.actualSalePrice ? parseAmount(primary.actualSalePrice) : undefined)
        : totalContractPrice,
    transferDate: receiveOnlyTransferDate || form.transferDate,
    // ⚠️ 지분 안분(`shareOf`)은 **삼항 전체**에 건다 — 갈래별로 붙이면 새 갈래가 규칙을 빠뜨린다(U2-03).
    acquisitionPrice: shareOf(
      // 승계조합원 입주권 — §97①1호 가목 실지거래가액 = 승계취득가 + 취득 후 추가분담금
      // (기준-2025-법규재산-0057). §166 3분할을 타지 않으므로 청산금이 별도 차감되지 않는다.
      // 승계 + **추계**면 실가 2칸을 보내지 않는다 — 엔진이 `appraisalValue ?? acquisitionPrice`
      // 로 후퇴할 때 실가가 남아 있으면 고른 추계값 대신 그것이 취득가액이 된다(R-12).
      isSuccessorRight && !(isEstimated || isAppraisal || isSalesCase)
        ? successorRightActualAcquisition(primary)
        : hasPre1990 || isEstimated || isAppraisal || isSalesCase || parcelModeActive
        ? 0
        : isRedevelopment
          ? // 재개발 + 실가 모드 — 두 경로 분기:
            //  · 사례 48 승계조합원(완공APT): 자산 카드 fixedAcquisitionPrice 사용
            //  · 그 외(사례 45/46 원조합원): §166 섹션 내부의 redevActualAcquisitionPrice 사용
            //  컴패니언 ④(`fixedAcquisitionPriceRaw`)와 같은 leaf — 단일 소스
            redevActualAcquisitionPriceRaw(primary)
          : parseAmount(primary.fixedAcquisitionPrice),
    ),
    acquisitionDate: parcelModeActive
      ? firstParcelAcqDate
      : primary.acquisitionCause === "carryover_gift"
        ? carryoverAcquisitionDateFallback(primary) // 컴패니언과 같은 leaf (CP-5)
        : primary.acquisitionDate,
    // Round 9 (2026-05-06): 자산-수준 매매계약일 — §99의3 등 13개 매매계약일 기준 조문 시한 판정용
    // V-11 — 상속 자산은 싣지 않는다(⑤ 칸 숨김·엔진 진입부와 같은 leaf).
    assetContractDate: assetContractDateForCause(primary.acquisitionCause, primary.assetContractDate || undefined),
    expenses:
      // P2 C·P3 A·P4 B — 자산 단위 필요경비 총액(이전 입력 형식)은 파트에 안분되지 않는다(엔진 S8). 파트 자본적지출 칸이 정본이라 숨은 잔재는 싣지 않는다.
      // 그 밖의 분리 계산 자산도 이전 형식 총액은 파트 칸으로 옮긴다(⑧이 막는다 — `legacyExpenseMovesToParts`).
      hasPre1990 || isEstimated || isAppraisal || isSalesCase || parcelModeActive || anyPartCarryover(primary) || legacyExpenseMovesToParts(primary)
        ? 0
        : primaryFractional
          ? applyRatio(parseAmount(primary.directExpenses), primaryRatio)
          : parseAmount(primary.directExpenses),
    // §97② 단서 swap 분리 입력 — 두 필드가 명시되면 엔진이 swap 비교 수행.
    // 둘 다 0이면 undefined로 보내 swapEligible=false (legacy 동작 유지).
    // 지분 모드: 자본적지출은 100% 기준 입력 → × ratio 자동 적용 (자산별 자체 지출이므로 자산 카드에서 입력)
    // 양도비는 폼-수준 totalTransferExpense에서 자산별 안분 (B3) — primary.transferExpense는 fallback
    capitalExpenditure:
      parcelModeActive ? undefined :
      (parseAmount(primary.capitalExpenditure) || parseAmount(primary.transferExpense))
        ? primaryFractional
          ? applyRatio(parseAmount(primary.capitalExpenditure), primaryRatio)
          : parseAmount(primary.capitalExpenditure)
        : undefined,
    transferExpense:
      parcelModeActive ? undefined :
      (parseAmount(primary.capitalExpenditure) || primaryEffectiveTransferExpense)
        ? primaryEffectiveTransferExpense || undefined
        : undefined,
    // §97③ 감가상각비 — 취득가액에서 공제. 지분 모드는 취득가액·자본적지출과 같은 100% 기준 입력 × ratio.
    // 0·미입력이면 undefined(종전과 동일). 받을 수 없는 구조·건물 없는 자산(`depreciationSupport` ≠ ok)은
    // 칸이 없는 채 남은 stale 값이므로 **보내지 않는다** — 자산 종류를 바꾼 뒤 값이 엔진에 새면
    // 토지 취득가액에서 감가상각비가 빠진다(⑤ 게이트와 같은 술어).
    depreciationAmount:
      depreciationSupport(primary).status !== "ok" ? undefined :
      parseAmount(primary.depreciationAmount ?? "")
        ? primaryFractional
          ? applyRatio(parseAmount(primary.depreciationAmount ?? ""), primaryRatio) || undefined
          : parseAmount(primary.depreciationAmount ?? "")
        : undefined,
    // 겸용주택은 calcMixedUseTransferTax 별도 엔진에서 처리 → 일반 환산 검증 우회 위해 false 송신
    // 상업용건물·일반건물 환산 모드는 STEP 0.35 진입 조건이 useEstimatedAcquisition === true 이므로 true 송신
    // 매매사례가액 추계(salesCase)는 useEstimatedAcquisition과 별개 경로 — false 송신
    useEstimatedAcquisition: hasPre1990 || parcelModeActive || isMixed || isSalesCase ? false
      // §163⑨: 상속 상가는 환산 미적용 → false 송신(STEP 0.35 게이트 무력화·엔진 가드와 이중).
      : isCommercialBuilding ? (primary.acquisitionCause === "inheritance" || bgIgnoresCommercialEstimated(primary) ? false : primary.useEstimatedAcquisition)
      : isGeneralBuilding ? primary.useEstimatedAcquisition
      : isCarryoverGeneral ? true
      // 재개발 × 부담부증여 — ⑤ 라디오(화면에 없다)가 아니라 부담부증여 K-4/K-5가 정한다(⑤⑧과 같은 leaf). 숨은 라디오의 stale 값이
      //   ⑫ refine(§166③ 분모 필수)을 일으키지 않게 한다. 엔진은 §159 스텝에서 같은 판정을 다시 한다(`redevSec166Conversion`).
      : isRedevelopment && primary.transferType === "burdened_gift" ? redevPreApprovalAcqMode(primary, fractionalBundleMerge) === "estimated"
      : isEstimated,
    standardPriceAtAcquisition: hasPre1990 || usesPhd
      ? undefined
      : isCarryoverGeneral
        ? (parseAmount(primary.carryover?.donorStandardPriceAtAcquisition ?? "") || undefined)
        // 승계 입주권은 §99①2호 가목 → 영 §165①(납입액 + 프리미엄) — **다른 칸**이다 (R-12).
        // 추계 3종 모두 개산공제(§163⑥4호 1%) base로 취득당시 기준시가를 쓴다.
        : isSuccessorRight && (isEstimated || isAppraisal || isSalesCase)
          ? successorRightStdPriceAtAcq(primary) || undefined
        : isEstimated || isSplitActive || isAppraisal || isSalesCase
          // 분리 모드(토지·건물 취득일/소유자 상이) 추가 전송 — §166⑥ 안분 비율(calcApportionRatio,
          // split-gain.ts:26-36)이 취득시 기준시가 3요소를 요구한다. 종전에는 isEstimated에서만
          // 전송돼, 실거래가·감정·매매사례 분리 모드에서 ratio=null → calcSplitGain 전체가 null →
          // 토지·건물 분리 계산이 **오류 없이 조용히 비활성**됐다(계획서 §3.1, probe 실측).
          //
          // 🔴 **감정·매매사례도 개산공제(§163⑥) base로 이 값을 쓴다** (2026-09-15 — 세액 변경).
          //    「소득세법」 제97조 제2항 제2호 **본문**은 제1항제1호 **나목**(= 매매사례가액·감정가액·
          //    환산취득가액)의 금액에 「자산별로 대통령령으로 정하는 금액」을 더하라고 정한다. 셋을
          //    가를 근거가 본문에 없는데 ④만 환산에서만 보내, ⑤에 입력칸이 있고 값이 저장되는데도
          //    엔진에는 base 0이 도달해 **개산공제가 0**이었다(등기 665,280 · 미등기 231,000 과대,
          //    실측). 엔진(`transfer-tax-helpers.ts:364·375`)은 이미 셋 다 개산공제를 적용한다.
          //    바로 윗줄 승계입주권 갈래가 이미 세 방식을 모두 보내고 있었다 — 일반 자산 갈래만
          //    규칙 밖이었다. 분리 축도 `requiresAcqStdPricePart`가 `mode !== "actual"`로 이미 같다.
          ? (redevHiddenStd.acq ? undefined : parseAmount(primary.standardPriceAtAcq) || undefined)
          : undefined,
    // pre1990 모드: 취득시 기준시가는 서브엔진(pre1990Land)이 산출하므로 undefined.
    // 양도시 기준시가는 form 입력값(standardPriceAtTransfer)을 그대로 전달 — 서브엔진은 산출하지 않음.
    // ⑧(감면 기준시가 폴백)이 같은 leaf를 본다 — PHD 제외 · 1990 전 토지 · 이월과세 증여자 값 · 승계 §165① · 환산(숨김 아님)
    standardPriceAtTransfer: primaryEngineStdPriceAtTransfer(primary, form),
    // ⑬ §164⑧ 동일조정기간 양도당시 기준시가 환산 (소령 §164⑧·소칙 §80①~⑤)
    sameAdjustmentPeriod: buildSameAdjustmentPeriodInput(primary),
    // ⑬ 공익수용 양도당시 기준시가 차감 특례 (소득세법 시행령 §164⑨ 1호)
    ...buildExpropriationInput(primary, form.transferDate),
    acquisitionMethod: hasPre1990 || isMixed || gbSeparateOn
      ? ("actual" as const)
      : isSalesCase ? "salesCase"
      : (isAppraisal ? "appraisal" : isEstimated ? "estimated" : "actual"),
    // 감정·매매사례 모드는 `acquisitionPrice`가 0이고 이 값이 취득가액이 된다 →
    // 총액과 동일하게 지분 스케일을 적용해야 한다(종전 raw → 지분 자산 취득가 과대 = 세액 과소).
    ownershipRatio: ownershipRatioForDeduction,
    appraisalValue: !isMixed && !gbSeparateOn && isAppraisal ? (ratioed(primary.fixedAcquisitionPrice) ?? 0) : undefined,
    // ④⑬ 매매사례가액 추계(§176의2③1호) — salesCase 모드 시 엔진에 전달
    similarSalesValue: !gbSeparateOn && isSalesCase ? ratioed(primary.similarSalesValue) : undefined,
    // 자산 종류 게이트는 ⑤·⑧과 같은 leaf(`selfBuiltActive`) — 종류를 바꾼 뒤 남은 플래그가
    // 토지 자산에 §114조의2 가산세를 오발동시키던 경로를 막는다.
    isSelfBuilt: (!isMixed && selfBuiltActive(primary)) || undefined,
    buildingType: primary.buildingType || undefined,
    constructionDate:
      selfBuiltActive(primary) && primary.constructionDate ? primary.constructionDate : undefined,
    extensionFloorArea:
      primary.buildingType === "extension" && primary.extensionFloorArea
        ? parseFloat(primary.extensionFloorArea)
        : undefined,
    extensionStdPriceAtAcquisition:
      primary.buildingType === "extension"
        ? parseAmount(primary.extensionStdPriceAtAcquisition) || undefined
        : undefined,
    // ④⑬ 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 중첩 객체. 범위 판정은 ⑤·⑧과 같은 술어(`selfBuiltHousingScope`),
    // 다건·컴패니언 ④도 같은 빌더를 부른다. 범위 밖이면 키를 싣지 않는다.
    ...withSelfBuiltHousing(primary, { transferDate: form.transferDate, isNonPrimary: false }, primaryRatio),
    // ④⑬ §114조의2① 감정가액 × 증축 — 「증축한 부분에 한정한 감정가액」. ⑤ 칸·⑧과 같은 술어(`generalExtensionAppraisalApplies`)이고,
    // 감정가액(`appraisalValue`)과 같은 지분 스케일을 쓴다(base가 그 부분집합이므로).
    extensionAppraisalValue:
      !isBurdenedGift && generalExtensionAppraisalApplies(primary, form.transferDate) && primary.extensionAppraisalValue
        ? ratioed(primary.extensionAppraisalValue) || undefined
        : undefined,
    // ④⑬ 토지·건물 분리 축 (소령 §166⑥) — 게이트·파트 필드 전체를 sibling 빌더에 위임.
    ...splitPayload,
    /**
     * 엔진 `acquisitionArea` — **취득 당시 단가에 곱할 면적**이며, 일부양도(`partial`)에서는
     * 취득 전체 면적이 아니라 **양도한 부분의 면적**이다.
     *
     * 근거: 「소득세법 시행령」 제176조의2 제2항 제2호의 "취득당시의 기준시가"는
     * 법 제114조 제7항 문맥상 **양도자산의** 것이고, 일부양도에서는 양도한 부분이 그 자산이다.
     * 조심 2018부0572(2018.05.03, 기각)도 "**각 필지의** 취득 당시 기준시가"를 쓴다.
     *
     * 전체 면적을 넣으면 분자(취득 기준시가)만 과대해져 환산비율이 부풀고 환산취득가가
     * 과대 계상된다 — 면적비가 단가비를 상쇄해 **양도차익이 0이 되는** 사례까지 나온다
     * (anchor `basic-info-building-area.anchor.test.ts` B-4).
     *
     * 두 소비처 모두 양도분을 요구한다:
     *   `transfer-tax-split-gain.ts:52`      토지분 취득 기준시가 = 단가 × 이 면적
     *   `transfer-tax-rate-calc.ts:189`      §154⑦ 한도 비교 대상 = **양도하는** 부수토지 면적
     *
     * ⚠️ 부분별 단가가 다르면(용도지역 상이 등) 사용자가 `standardPricePerSqmAtAcq`에
     *    그 부분의 취득 당시 단가를 입력해야 한다 — 면적비 안분은 단가가 같을 때만
     *    기준시가비 안분과 일치한다(조심 2018부0572는 공시지가가 동일한 사안이었다).
     *
     * 계획: docs/01-plan/features/transfer-partial-area-apportionment.plan.md §0 C-6 · §3.3 L-4
     */
    ...buildLandStdAtAcquisitionPayload(primary),
    /**
     * Q-8 — **명부가 정본, 스칼라는 간이 입력**(계획서 §5.11).
     * 파싱 기본값(`|| 0`)은 **그대로 둔다** — 이 호출부의 규약이다(`household-house-count.ts` 🔑).
     */
    // ⑬ 양도 주택의 양도 당시 기준시가 — 명부 없는 중과 판정 구성의 양도 주택 행(명부 양도 행 `officialPrice`와 같은 leaf)
    ...sellingHouseStdPricePayload(primary),
    householdHousingCount: resolveHouseholdHousingCount({
      primaryKind: householdAsset.assetKind,
      declared: parseInt(form.householdHousingCount) || 0,
      houses: form.houses,
      transferDate: form.transferDate,
      legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
    }),
    // 사례 36 §89①4호 가목·나목 — 조합원입주권 수 (양도일 현재). PR-D(2026-10-05) — 스칼라
    // 숫자 칸을 없애고 명부(`presaleRights`)에서 도출한다(판정 메뉴와 같은 leaf, 3중 패턴).
    // 함께 양도 묶음 안 입주권도 양도일 현재 보유로 센다(`companion-right-4ho-open.plan.md` Q-1) — Step4 표시와 같은 식(3중 패턴).
    householdRightCount: resolveHouseholdRightCount(
      householdAsset.assetKind,
      form.presaleRights,
      form.transferDate,
      bundleRightAssetCount(form.assets, fractionalBundleMerge),
    ),
    // 거주기간 — 공용 헬퍼 도출(interval 합산 / direct·form-global fallback). UI 메시지②와 단일 진실.
    // 용도변경 시에는 §95⑤2호 클램프가 적용된 값이다(위 `residence` 참조).
    residencePeriodMonths: residence.months,
    // 결정 #5(G7-6) 하위 1 — 주소(법정동코드)가 있으면 저장된 토글이 아니라 주소 판정값을 싣는다(⑤ 토글을 숨긴 화면과 같은 값).
    isRegulatedArea: calcEffectiveIsRegulatedAtTransfer(form),
    // 결정 #38-10 — 증여받은 주택은 엔진과 같은 세대 사실 basis로 「취득 당시」를 읽는다(단일 기준일이면 거울상·통산 시 엔진과 반대 값이 간다).
    // NH-14 후속(F-1) — 취득 당시 조정대상지역은 1세대1주택 거주요건의 사실이라 세대 기준 자산(함께 양도 주택이면 그 주택)의 주소·취득일로 판정한다.
    //   첫 자산이 주택이면 뷰 = 폼이라 종전과 같다. 토지는 이 값을 읽지 않는다(비과세는 주택 전용).
    wasRegulatedAtAcquisition: calcEffectiveWasRegulatedAtAcquisition(householdView.assets[0], calcStoredRegulatedFlags(form).wasRegulatedAtAcquisition, form.regionCode, GIFT_HOUSEHOLD_SCOPE_PRIMARY),
    // §104①4호 단서(영 §167의6 1·2호) — presale_right 전용. 그 밖의 자산은 보내지 않는다(3중 패턴).
    presaleRightNoOtherRight:
      primary.assetKind === "presale_right" ? form.presaleRightNoOtherRight : undefined,
    presaleRightAgeOrSpouseMet:
      primary.assetKind === "presale_right" ? form.presaleRightAgeOrSpouseMet : undefined,
    // ④ regionCode — primary 자산 법정동코드(AddressSearch PNU 앞10) 우선, 없으면 form-global fallback.
    // 제공 시 엔진 isRegulatedByBjdCode() 정밀 판정, 미제공 시 isRegulatedArea boolean fallback.
    regionCode: primary.regionCode || form.regionCode || undefined,
    // ④ 지정 지구 안인가 — 자산 코드에 붙은 선언이다(폼-전역 코드 폴백에는 선언이 없다).
    regionInDesignatedDistrict: primary.regionCode ? primary.regionInDesignatedDistrict : undefined,
    isUnregistered: form.isUnregistered,
    // 「비사업용 **토지**」는 「소득세법」 제104조의3이 **토지**에만 규정한 개념이다.
    // 토글은 `assetKind === "land"`에서만 렌더되는데(Step4.tsx) 종류를 바꿔도 폼 값은 남으므로,
    // 여기서 막지 않으면 **화면에 없는 값이** §104①8호 +10%p 중과를 붙인다(과대과세).
    // 폼 값 자체는 보존한다 — 토지로 되돌리면 그대로 복귀.
    isNonBusinessLand: primary.assetKind === "land" ? (primary.isNonBusinessLand ?? false) : false,
    // 양도 당시 지정지역(§104의2②) 선언 — 양도일 2009.3.16.~2015.12.31. 비사업용 토지 8호 유예 판정용. 미선언 = 모름(중과 유지 + 확인 필요).
    isDesignatedArea: nblDesignatedAreaPayload(primary),
    /**
     * §77 공익수용 감면의 **농어촌특별세 비과세** 판정값(농특세령 §4①1호 괄호).
     * 감면 항목에 붙어 있는 사실을 **자산 수준**으로 올려 보낸다 — 엔진은 감면 유형이 확정된
     * 뒤(STEP 8.8·집계 M-8 후)에 이 값을 보므로 감면 payload 안이 아니라 자산 축이 맞다.
     * 체크하지 않았으면 `undefined`로 둔다(엔진이 「입증되지 않음 = 과세」로 처리한다).
     */
    isSelfCultivatedExpropriatedLand: toSelfCultivatedExpropriatedLand(primary.reductions),
    isSuccessorRightToMoveIn:
      primary.assetKind === "right_to_move_in"
        ? primary.isSuccessorRightToMoveIn
        : undefined,
    acquisitionCause: primary.acquisitionCause,
    // ⑬ Phase 2 (2026-05-12): transferType 패스스루 — TypeScript 미감지 영역 (ui-engine-sync-checker 발견)
    // 부담부증여 분기 활성화에 필수. body에 미포함 시 Zod parse → undefined → 엔진 isBurdenedGiftEngine=false
    // → §159 분기 비활성 → 일반 양도로 잘못 계산됨.
    transferType: primary.transferType || undefined,
    decedentAcquisitionDate:
      primary.acquisitionCause === "inheritance" && primary.decedentAcquisitionDate
        ? primary.decedentAcquisitionDate
        : undefined,
    // 수유자(상속인 아닌 유증·사인증여) — §104②1호 통산 · §167의3①7호 미적용(계획서 non-heir-bequest-followups.plan.md)
    nonHeirBequest: primary.acquisitionCause === "inheritance" && primary.nonHeirBequest ? true : undefined,
    // ④ US-07 — 상속 자산 §98의3·§98의5·§98의7 분양권 상속 답(⑤·⑧과 같은 술어로 게이트)
    inheritedPresaleCompletedByHeir: inheritedPresalePayload(primary),
    ...longResidencePayload(form, 0), // ④ §103① 단서 요건 답
    ...surchargeReliefPayload(form, 0), // ④ §104⑧ 완화 대상 답
    // §104②1·2호를 **토지 파트**에 적용 (G-4) — 다건과 같은 leaf.
    ...buildLandPartCausePayload(primary),
    // 구주택 멸실·신축 통산(해석 (5)) — 유효 입력이 있을 때만 키를 싣는다(거짓이면 키 없음 — 기존 body 불변). 첫 자산 전용(컴패니언은 ⑫가 400).
    ...buildLandRebuildPayload(primary),
    // 주택별 개별주택가격 최초공시일 — 영 §163⑨ 단서 2호 구간의 끝(자산 단위·D2-4·D1-H 공용). 바꾸지 않았으면 싣지 않는다
    ...buildHouseFirstDisclosurePayload(primary),
    // ⑬ 비주택 → 주택 용도변경 §95⑤·⑥ — 미정의 시 침묵 stripping 방지를 위해 명시 선언.
    // `residenceMonthsTrimmed`는 결과 화면 절사 안내 전용이며 계산에는 쓰이지 않는다.
    nonHousingToHousingConversion: usageConversionOn
      ? {
          residentialUseStartDate: primary.residentialUseStartDate,
          residenceMonthsTrimmed: residence.trimmed,
        }
      : undefined,
    // §154⑧3호 상속주택 자체 양도 보유기간 통산 — 판정 메뉴 ④와 같은 leaf(OH-18)
    ...buildSameHouseholdInheritancePayload(primary),
    donorAcquisitionDate:
      primary.acquisitionCause === "gift" && primary.donorAcquisitionDate
        ? primary.donorAcquisitionDate
        : undefined,
    // ④⑬ 결정 #38 — 「증여자와 계속 같은 세대」 사실(화면 입력 또는 판정 메뉴에서 넘어온 값 · 이월과세 밖 증여 · D2 제외). 위 `donorAcquisitionDate`와 같은 값.
    ...buildCalcGiftHouseholdPayload(primary),
    // 재개발 승계조합원 증여 승계 — 증여자가 주택을 출자한 원조합원이고 같은 세대면 세대 보유 시작일(계획서 redev-successor-gift-holding Q-1 a).
    ...buildSuccessorGiftHouseholdPayload(primary),
    isOneHousehold: form.isOneHousehold,
    reductions,
    annualBasicDeductionUsed: parseAmount(form.annualBasicDeductionUsed),
    // ⑬ §133 5년 누적 한도 — 과거 4개 과세연도 감면 이력 (TypeScript 미감지 영역 — 누락 시 침묵 stripping)
    priorReductionUsage: form.priorReductionUsage ?? [],
    // ⑬ P5 모드 2 — 보유 감면주택 주택수 제외 (폼 전역 + 명부 행 ⑥ · article 입력분만) — 다건 ⑬과 같은 leaf
    specialHouseExclusions: specialHouseExclusionsPayload(householdView), // NH-14 후속 — 세대 기준 폼 뷰(명부 행 ⑥ 게이트)
    // ④⑬ §155⑤ 일시적 2주택 · §155⑧ 수도권 밖 부득이 · §155⑦ 농어촌주택 (body-blocks로 분리)
    ...buildHouseholdSpecialPayload(householdView, householdView.assets[0]), // NH-14 후속 — 양도 주택 = 세대 기준 자산
    // ⑬ NH-14 후속 — 함께 양도 주택이 세대 기준 자산이면 그 id(⑭가 그 카드에 세대 사실을 싣는다)
    ...(hfCompanionId ? { householdFactsCompanionAssetId: hfCompanionId } : {}),
    // ④⑬ §156의2⑤ 대체주택 비과세 특례 FLAT → nested (helpers로 분리, 800줄 정책)
    // 🔴 판정 메뉴와 **같은 조건**으로 게이트한다(OH-05 계산기 경로) — 넘겨받은 stale 토글이
    //    입주권 없는 1주택을 비과세로 만들었다(엔진 대체주택 분기는 주택 수를 보지 않는다).
    ...(calcReplacementHouseApplies(form) ? buildReplacementHousePayload(form) : {}),
    /**
     * ④⑬ §155의2 장기저당담보 · §155의3 상생임대 — **판정 메뉴에서 넘겨받은 사실**(P5-a).
     *
     * 🔴 이 계산기에는 두 특례의 입력 위젯이 없다(D-4). 그래서 여기 실리는 값은 사용자 입력이
     *    아니라 `openTransferWithOneHouseFacts`가 판정 메뉴 폼에서 실어 온 것이다.
     *    ⑨~⑭(Zod·엔진 타입·route 매핑·다건 route)는 **P3이 이미 열어 뒀다** — 막혀 있던 것은
     *    클라이언트 ①~⑧뿐이었다.
     *
     * 🔑 빌더는 판정 메뉴 어댑터와 **같은 함수**다. 베껴 쓰면 같은 사실에 두 본문이 나간다.
     * 🔑 운반 상자(`importedOneHouseFacts`)·출처 id(`sourceJudgmentId`)는 **전송하지 않는다** —
     *    UI 메타이고 엔진이 아는 이름은 nested 두 키뿐이다.
     */
    ...buildOneHouseExtraFactsPayload(form.importedOneHouseFacts),
    ...buildRightThreeYearExceptionPayload(form),
    ...buildMergedHouseholdFirstHousePayload(form),
    ...(nblRaw ? { nonBusinessLandRaw: nblRaw } : {}),
    ...(housesPayload ? { houses: housesPayload, sellingHouseId: "selling" } : {}),
    ...(presaleRightsPayload ? { presaleRights: presaleRightsPayload } : {}),
    // ⑬ §89①4호 가·나목 분양권 게이트(`oneRightPresaleGate`) — PR-D ⑧ 확인 echo(roster-required-other-assets §4-6).
    //    목록이 비어 있을 때만 엔진이 보므로 비조건 전송해도 안전하다(⑫가 게이트, strip 방지).
    householdNoPresaleRightsConfirmed: form.householdNoPresaleRightsConfirmed,
    // §155④⑤ 합가 — 증여세 부담부증여 경로와 공용 leaf(E-1 한계 G4). 동거봉양은 ⑧과 같은 게이트로 거른다(MHS2612-P10-V2 — 숨은 칸의 연령 없는 합가일 미전송).
    ...buildMergeFacts(calcParentalCareMergeSendable(form) ? form : { ...form, parentalCareMergeDate: "" }),
    ...(form.generalHouseGiftedFromDecedentWithin2yr ? { generalHouseGiftedFromDecedentWithin2yr: true } : {}),
    // ⑬ OH-12c 증여일 · OH-12 상속개시 당시 보유 권리의 신축주택 — 게이트와 같은 조건(단일 빌더)
    ...buildInheritanceGeneralHousePayload(form),
    // ⑬ §156의2⑥·⑦ · §156의3④·⑤ 상속 권리 예외 축 — 긍정 선언·⑮ 선택
    ...(form.inheritedRightChoiceWhenBothHeld
      ? { inheritedRightChoiceWhenBothHeld: form.inheritedRightChoiceWhenBothHeld }
      : {}),
    // §154① 단서 reason 정규화 — 카드 숨김(mode=null)·temp-two-house 무효 reason(나·다목)은 미전송 (Part D 게이트, mirror).
    //   게이트 인자는 ⑤ Step4 거주 안내·⑧과 같은 leaf(`calcProvisoMode`) — 종전 이 자리의 인라인 복제본과 인자가 같다. 본문 조립은 증여세 부담부증여 경로와 공용 leaf(E-1 후속).
    ...buildExemptionProvisoPayload(householdView, calcProvisoMode(householdView)), // NH-14 후속 — ② 섹션과 같은 세대 기준 폼 뷰
    // ⑬ OH-22 §154⑤ 단서 처분 이력 — ⑤·⑧과 같은 노출 술어(범위 밖·미답이면 키 없음)
    ...buildFinalHouseRestartPayload(householdView, calcFinalHouseRestartInScope(householdView)), // NH-14 후속 — ② 섹션과 같은 뷰
    // ⑬ 다주택 중과 한시 유예 — houses 제공 시에만 엔진이 소비 (form-global gracePeriod)
    // 술어는 ⑤ 위젯·⑧ validate와 **같은 함수**를 쓴다 (Q03) — 종전에는 셋이 갈라져
    // 「⑤는 열리고 ④는 보내는데 ⑧이 검증 안 함」·「창 안인데 stale 값이 전송됨」으로 400이 났다.
    ...(gracePeriodInScope(form) && form.gracePeriod ? { gracePeriod: form.gracePeriod } : {}),
    ...buildPenaltyAmendmentPayload(form),
    // ⑬ 다필지(§114⑦) — 필지별 페이로드 조립은 `transfer-tax-api-parcels.ts`로 분리(2026-08-23, 800줄 정책).
    ...(parcelModeActive
      ? { parcels: buildParcelsPayload(primary.parcels, primaryFractional, primaryRatio, multiParcelSec163_9Proviso1Asset(primary), multiParcelIgnoresAssetSec163_9(primary)) }
      : {}),
    ...buildPreHousingDisclosurePayload(primary, isMixed, form.transferDate),
    // ── landNature (토지 자산 성격 — 부수토지 vs 독립 나대지) ──
    // 폼 enum("appurtenant"/"standalone") → 엔진 enum("appurtenant_to_housing"/"non_appurtenant") 변환.
    // undefined이면 엔진에 전달하지 않음.
    ...(primary.assetKind === "land" && primary.landNature !== undefined
      ? {
          landNature:
            primary.landNature === "appurtenant"
              ? ("appurtenant_to_housing" as const)
              : ("non_appurtenant" as const),
        }
      : {}),
    // ⑬ 상업용건물·오피스텔 환산취득가 서브객체 (TypeScript 미감지 — 명시 spread 필수)
    // cbValuation === undefined 이면 키 자체를 포함하지 않음 (Zod optional 통과)
    ...(cbValuation !== undefined ? { commercialBuildingValuation: cbValuation } : {}),
    // ⑬ 상업용건물 부수토지 초과분 판정 (TypeScript 미감지 — 누락 시 침묵 stripping)
    ...(cbAppurtenantLand !== undefined ? { commercialAppurtenantLand: cbAppurtenantLand } : {}),
    // ⑬ 일반건물 환산취득가 body spread (TypeScript 미감지 영역 — 누락 시 서브객체 미도달)
    ...(gbValuation !== undefined ? { generalBuildingValuation: gbValuation } : {}),
    // ⑬ 부담부증여 body spread (TypeScript 미감지 영역 — 누락 시 침묵 stripping)
    ...(bgInfo !== undefined ? { burdenedGiftInfo: bgInfo } : {}),
    /**
     * ⑬ 축 B × 부담부증여 — **물건 전체 §159 정보**(채무 미안분). 표시 전용.
     * 위 `bgInfo`는 축 B에서 채무가 지분 안분돼 있어 물건 단위 증여세를 낼 수 없다.
     * 축 B가 아니면 보내지 않는다(단건은 `bgInfo` 자체가 물건 전체다).
     */
    ...(isBurdenedGift && fractionalBundleMerge
      ? { burdenedGiftWholeInfo: buildBurdenedGiftInfo(primary, undefined, gbBgInfoTransferDate(primary, form.transferDate)) }
      : {}),
    /**
     * ⑬ 컴패니언(다른 물건) 함께 부담부증여 — **증여계약 전체 §159 정보**(합산).
     * 카드별 info는 채무가 재배분돼 있어 물건 단위 증여세를 낼 수 없다(누진·공제가 갈라진다).
     */
    ...(companionBgDebtOverrides !== undefined
      ? {
          burdenedGiftWholeInfo: buildCompanionBurdenedGiftWholeInfo(
            form.assets.map((a) => buildBurdenedGiftInfo(a, undefined, gbBgInfoTransferDate(a, form.transferDate))),
            form.assets.map((a) => getOwnershipRatio(a)),
          ),
        }
      : {}),
    // ⑬ 재개발/재건축 spread (시행령 §166) — 누락 시 silent stripping
    ...(redevPayload !== undefined ? { redevelopment: redevPayload } : {}),
    // ⑬ 가업상속공제 §97의2④ 의제 취득가액 spread (TypeScript 미감지 영역 — 누락 시 침묵 stripping)
    // A04(2026-09-02): 취득원인·자산종류 게이트 — ⑤ 렌더 조건과 **같은 술어**여야
    // 취득원인 변경 경로와 GB 전환 경로가 함께 닫힌다(실측 83,281,000 / 71,242,600원 과대).
    ...(primary.familyBusinessInheritance !== undefined &&
    sendsFamilyBusinessInheritance(primary) // 겸용주택 잔재 제외(⑧이 해제 요구)
      ? { familyBusinessInheritance: primary.familyBusinessInheritance }
      : {}),
    /**
     * ⑬ 일반건물 × 지분 분할 — 전용 배열. 존재하면 route가 5-a보다 앞에서 가로챈다.
     * 누락 시 침묵 stripping (TypeScript 미감지 영역).
     */
    ...(gbShares !== undefined ? { generalBuildingShares: gbShares } : {}),
    // ── 일괄양도 (assets 2건 이상) ──
    //
    // 🔴 **지분 분할 일반건물은 제외**한다. 이 블록을 함께 보내면 `totalSalePrice`+`companionAssets`로
    //    route의 `bundledOk`가 참이 되는데, 새 분기가 앞에 있어 도달하지는 않더라도
    //    payload에 **두 개의 서로 다른 계산 지시**가 실리는 모순 상태가 된다.
    //    companion 경로를 아예 쓰지 않는 것이 이 설계의 회귀 0 근거다(설계 D1-1).
    ...(form.assets.length > 1 && gbShares === undefined
      ? buildBundledPrimaryPayload({ form, primary, fractionalBundleMerge, totalContractPrice, primaryRatio, primaryFractional, primaryShareInCompanion, effBundledSaleMode, shareOf, formTotalTransferExpense, companionBgDebtOverrides })
      : {}),
    // ── 상속 취득가액 의제 (소령 §176조의2 ④ pre-deemed / §163 ⑨ post-deemed) — sibling 격리 ──
    ...buildInheritedAcquisitionPayload(primary, primaryRatio, primaryFractional),
    // ── 상속 주택 환산취득가 보조 입력 (3-시점, < 2005-04-30) — sibling 격리 ──
    ...buildInheritedHouseValuationPayload(primary, form.transferDate),
    // ── 상속 상가 §164⑥ 취득당시 기준시가 보조 입력 (< 2005-01-01, §163⑨2호 max) — sibling 격리 ──
    ...buildCommercialInheritanceValuationPayload(primary),
    // ── 상속·증여 건물(토지 제외) §164⑤ 취득당시 기준시가 (기준일 연도 ≤ 2000, §163⑨2호 max) ──
    ...buildBuildingSec164Payload(primary),
    // ── 1990.8.30. 이전 취득 토지 기준시가 환산 (자산-수준 필드 사용, 단건·다건 공용 헬퍼) ──
    // ⑬ pre1990 토지등급 — 환산 모드(`hasPre1990`)뿐 아니라 §163⑨1호 ②(가목) 산출에도 필요하다.
    //    `hasPre1990ForSec164`는 override를 켜지 않고 payload만 공급한다(G-1 입력 계층 분리).
    //    다필지 상속·증여 토지는 그 칸(②)을 숨기고 엔진도 필지 칸만 읽는다 — 남은 등급 값이 결과에 쓰이지 않는 환산 단계를 남겼다(3차 PR-F 리뷰 M-1).
    ...((hasPre1990 || hasPre1990ForSec164) && !multiParcelIgnoresAssetSec163_9(primary)
      ? buildPre1990LandPayload(primary, form.transferDate)
      : {}),
    // ⑬ 의제취득일 전 매수 영 §176조의2④ — 1차 범위 자산이고 실제 취득일이 1985.1.1. 전일 때만(⑤⑧과 같은 leaf)
    ...buildPreDeemedPurchasePayload(primary, ratioed),
    // 겸용주택 분리계산 입력
    ...(mixedUsePayload ? { mixedUse: mixedUsePayload } : {}),
    // 배우자등 이월과세 (§97조의2) — 조건·빌더는 다건과 공용 leaf(`transfer-tax-api-carryover-primary.ts`).
    // 부담부증여 지분 분할(축 B)은 지분마다 싣는다(`generalBuildingShares[].carryoverTaxation`) — 최상위는 보내지 않는다(⑫가 거부).
    ...(!(gbShares !== undefined && isBurdenedGift) ? primaryCarryoverTaxationPayload(primary, form.transferDate, primaryRatio) : {}),
    // ⑬ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — 토글 OFF 시 undefined, body에서 제외
    ...((() => {
      const rhPayload = toRentalHousingExceptionApi(primary);
      return rhPayload ? { rentalHousingException: rhPayload } : {};
    })()),
    ...buildNewConstructionPayload(primary),
  };

  // ④ 역방향 — 토지를 건물보다 나중에 취득한 주택의 구간 입력은 토지 보유기간과 겹친 거주 개월만 싣는다(직접 입력은 엔진이 보유 개월로 상한). 위 body가 싣는 날짜·소유 축으로 판정한다.
  return {
    ...body,
    ...buildLandHoldingResidencePayload(primary, {
      propertyType: body.propertyType,
      landAcquisitionDate: splitPayload.landAcquisitionDate,
      selfOwns: splitPayload.selfOwns,
      buildingAcquisitionDate: body.acquisitionDate,
    }),
    // ⑬ 특수관계인 가격 조정(§96③·영 §163⑩) — 상대방을 고른 쪽만. 범위 밖이면 ⑧·⑫가 같은 술어로 막는다(키를 조용히 떼지 않는다).
    ...buildRelatedPartyPricePayload(primary),
    ...buildBuyerPaidTaxPayload(form), // ⑬ 매수자 부담 양도소득세 — route가 양도가액에 더한다
  };
}

export async function callTransferTaxAPI(formInput: TransferFormData): Promise<TransferAPIResult> {
  return postTransferCalc<TransferAPIResult>(buildTransferTaxRequestBody(formInput));
}

// 거주요건 판정 입력 빌드 — transfer-tax-api-residence.ts로 격리 (800줄 정책)
export { buildResidenceReqInput } from "./transfer-tax-api-residence";
