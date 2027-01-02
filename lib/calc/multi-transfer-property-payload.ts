/**
 * 다건 양도소득세 — 건별 payload 변환(④⑬). `TransferFormData` 1건 → `/api/calc/transfer/multi` 본문의 `properties[]` 항목.
 * 단건 ④(`transfer-tax-api.ts`)와 같은 leaf를 쓴다. 요청 조립·호출은 `multi-transfer-tax-api.ts`(800줄 정책 분리).
 */

import { residenceDeclarationPayload } from "@/lib/calc/lthd-residence-scope";
import { selfRebuiltHousePayload } from "./selling-house-origin-scope";
import { longResidencePayload } from "@/lib/calc/long-residence-scope";
import { surchargeReliefPayload } from "./surcharge-relief-scope";
import { inheritedPresalePayload } from "./unsold-98-inherited-presale";
import { buildExemptionProvisoPayload } from "./exemption-proviso-payload";
import { calcEffectiveIsRegulatedAtTransfer, calcEffectiveWasRegulatedAtAcquisition, calcStoredRegulatedFlags } from "@/lib/calc/effective-regulated-at-acquisition";
import { GIFT_HOUSEHOLD_SCOPE_PRIMARY } from "@/lib/calc/effective-regulated-at-acquisition";
import { sellingHousePreviousDateOverride } from "@/lib/calc/selling-house-origin-scope";
import { sellingHouseStdPricePayload } from "@/lib/calc/selling-std-price-scope";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { partCarryover } from "./transfer-land-part-cause";
import { primaryEngineStdPriceAtTransfer } from "./engine-std-price-at-transfer";

import { buildCalcGiftHouseholdPayload } from "./gift-household-payload";
import { depreciationSupport } from "./depreciation-scope";
import { buildFinalHouseRestartPayload, calcFinalHouseRestartInScope } from "./final-house-restart";
import { buildInheritanceGeneralHousePayload } from "@/lib/calc/inheritance-general-house-scope";
import { parseAmount } from "@/lib/calc/number-parse";
import { withInScopeTransferExpenses } from "@/lib/calc/transfer-expense-in-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { residenceIntervalsPayload } from "./residence-intervals-payload";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import {
  toEngineReductions,
  toSelfCultivatedExpropriatedLand,
  toRentalHousingExceptionApi,
  buildPre1990LandPayload,
  buildRightThreeYearExceptionPayload,
  buildMergedHouseholdFirstHousePayload,
} from "@/lib/calc/transfer-tax-api-helpers";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-helpers";
import { applyRatio } from "@/lib/calc/transfer-tax-api-helpers";
import { provisoGate } from "@/lib/calc/transfer-tax-api-helpers";
import { resolveHouseholdHousingCount, resolveHouseholdRightCount, temporaryTwoHouseApplies } from "@/lib/calc/household-house-count";
import { resolveExemptionHousingCount } from "@/lib/calc/exemption-house-count";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { makeRatioed } from "@/lib/calc/transfer-tax-api-split";
import { buildSplitPayload, isSplitPayloadActive } from "@/lib/calc/transfer-tax-api-split";
import { buildLandStdAtAcquisitionPayload } from "@/lib/calc/transfer-tax-api-split";
import { legacyExpenseMovesToParts } from "@/lib/calc/split-legacy-expense";
import { buildLandPartCausePayload } from "@/lib/calc/transfer-tax-api-split";
import { buildLandHoldingResidencePayload } from "@/lib/calc/transfer-land-holding-residence-scope";
import { landRegulatedAtAcquisitionPayload } from "@/lib/calc/transfer-later-land-regulated";
import { landHouseholdPayload } from "@/lib/calc/transfer-later-land-household";
import { buildLandRebuildPayload } from "@/lib/calc/transfer-land-rebuild";
import { buildExpropriationInput } from "@/lib/calc/transfer-tax-api-helpers";
import { buildNewConstructionPayload } from "@/lib/calc/transfer-tax-api-body-blocks";
import { buildPreHousingDisclosurePayload } from "@/lib/calc/transfer-tax-api-body-blocks";
import { marriageMergeFact } from "@/lib/calc/transfer-tax-api-body-blocks";
import { buildHouseholdSpecialPayload, buildLateFilingPayload, buildParentalCareMergeFact } from "@/lib/calc/transfer-tax-api-body-blocks";
import { buildNonBusinessLandRaw } from "@/lib/calc/non-business-land-request";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { rosterOriginQuestionOpen } from "@/lib/calc/roster-origin-question";
import { cardRentalSurchargeHouseCount } from "@/lib/calc/card-rental-house-count";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { buildReplacementHousePayload } from "@/lib/calc/transfer-tax-api-helpers";
import { calcReplacementHouseApplies } from "@/lib/calc/replacement-house-scope";
import { buildOneHouseExtraFactsPayload } from "@/lib/calc/one-house-extra-facts-payload";
import { buildSameAdjustmentPeriodInput } from "./transfer-same-adjustment-period-input";
import { unpaidTaxPayload } from "./transfer-unpaid-tax-mode";
import { ruralSurtaxAmountPayload } from "./transfer-unpaid-tax-mode";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { hasPre1990LandEstimation } from "./transfer-pre1990-land-gate";
import { buildPreDeemedPurchasePayload } from "./transfer-pre-deemed-purchase-form";
import { primaryAcquisitionModeFlags } from "./transfer-tax-api-primary-context";
import { buildInheritedAcquisitionPayload } from "./transfer-tax-api-inheritance";
import { buildInheritedHouseValuationPayload } from "./transfer-tax-api-inheritance";
import { buildCommercialInheritanceValuationPayload } from "./transfer-tax-api-inheritance";
import { buildBuildingSec164Payload } from "./transfer-tax-api-inheritance";
import { buildPrimaryCommercialBuildingValuation } from "./transfer-tax-api-commercial";
import { buildCommercialAppurtenantLand } from "./transfer-tax-api-commercial";
import { isInheritedCommercialBuilding } from "./transfer-tax-api-commercial";
import { buildPrimaryGeneralBuildingValuation } from "./transfer-tax-api-gb-shares";
import { isFullFractionalBundle } from "./transfer-tax-api-helpers";
import { selfBuiltActive } from "./self-built-scope";
import { generalExtensionAppraisalApplies } from "./extension-appraisal-penalty";
import { withSelfBuiltHousing } from "./transfer-tax-api-self-built-housing";
import { temporaryTwoHouseCandidateExcludedIds } from "./temp-two-house-candidate-exclusion";
import { rentalResidenceCandidateHouseIds } from "./temp-two-house-candidate-exclusion";
import { primaryReductionsWithRows } from "@/lib/calc/house-count-exclusion-rows";
import { specialHouseExclusionsPayload } from "@/lib/calc/house-count-exclusion-rows";
import { mergeContextOf } from "@/lib/calc/merge-house-origin";
import { calcParentalCareMergeSendable } from "@/lib/calc/temporary-two-house-section-scope";

import { phdFlagEffective } from "./phd-toggle-scope";
import { nblDesignatedAreaPayload } from "./nbl-designated-area";
import { buildHouseFirstDisclosurePayload } from "./house-first-disclosure";
import { deemedOneHouseContextDeclared, rentalResidenceContextDeclared } from "./deemed-one-house-context";
import { withRedevCarryoverAcqMode } from "./redev-carryover-acq-mode";
import { withoutUnusedBgPriorGifts } from "./transfer-bg-prior-not-used";
import { primaryCarryoverTaxationPayload } from "./transfer-tax-api-carryover-primary";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { buildBurdenedGiftInfo } from "./transfer-tax-api-burdened-gift";
import { buildGeneralBuildingShares } from "./transfer-tax-api-gb-shares";
import { burdenedGiftAssumedDebtOf } from "./burdened-gift-assumed-debt";
import { assetContractDateForCause } from "@/lib/tax-engine/transfer-reductions/asset-contract-date";
import { visibleAssetAcqFlags } from "./asset-acq-mode-hidden";

/** 값이 있을 때만 키를 싣는다 — undefined 키를 보내지 않는다(Zod optional · 단건 ④와 같은 형태). */
function optionalKey<K extends string>(key: K, value: object | undefined): Partial<Record<K, object>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, object>);
}

/**
 * TransferFormData → API 전송용 건별 payload 변환 (단건 API 로직 재사용)
 *
 * @param filingUnitAmendment 🔴 G-28 — **신고서 단위** 수정신고 플래그(`multiForm.amendmentMode`).
 *   자산 form 의 `amendmentMode`가 아니다. 켜져 있으면 자산별 가산세 블록을 전송하지 않는다 —
 *   수정신고(국세기본법 §45·§48②1호)와 무신고·과소신고 가산세(§47의2·§47의3)는 **상호배타**라
 *   같은 과소신고 1건에 신고불성실가산세가 두 번 산출되기 때문이다. 단건 경로는 ④·⑫ 양쪽에서
 *   막는데(`transfer-tax-api-body-blocks.ts:90` · `transfer-tax-schema.ts:536`) 다건만 없었다.
 */
export function buildPropertyPayload(formInput: TransferFormData, filingUnitAmendment = false) {
  // 화면에 보이는 양도비만 싣는다 — 단건 ④·⑥과 같은 leaf(O-9).
  const form = withRedevCarryoverAcqMode(withInScopeTransferExpenses(withoutUnusedBgPriorGifts(formInput))); // 재개발 × 이월과세 산정 방식 — 단건 ④와 같은 사본
  const primary = form.assets?.[0];
  // 명부 행 ⑥의 §99의4·§98의9도 건별로 싣는다(단건과 같은 leaf). 감면주택 행은 아래 `specialHouseExclusions`(Q4).
  const reductions = toEngineReductions(primaryReductionsWithRows(form), primary ?? { acquisitionCause: "purchase" }, primary?.expropriationNoticeDate);
  const primaryKind = primary?.assetKind ?? "";

  // ⑬ 1990.8.30. 이전 취득 토지 기준시가 환산 — 단건과 동일 게이트·공용 헬퍼.
  // pre1990은 useEstimatedAcquisition=true를 선행 조건으로 하므로 위 isEstimated 경로가
  // acquisitionPrice·expenses=0·standardPriceAt{Acq,Transfer} 전송을 이미 담당한다(무변경).
  // A09(2026-09-02): 종전엔 기간 요건도 post-1985 증여 가드도 없었다 — 단건보다 더 약했다.
  // `:30` 주석의 「단건과 동일 게이트」가 실제와 어긋났으므로 단일 술어로 통일한다.
  const hasPre1990 = primary ? hasPre1990LandEstimation(primary) : false;

  // ④⑬ 비사업용 토지 정밀판정 raw 페이로드 (단건 API와 동일 공용 빌더 — drift 차단)
  const nblRaw = primary ? buildNonBusinessLandRaw(primary, form.transferDate) : undefined;

  /**
   * ④⑬ 비주택 → 주택 용도변경 (§95⑤·⑥ · 시행령 §154⑤ 단서) — 단건과 **같은 두 leaf**.
   *
   * 🔴 종전 다건 ⑬은 `nonHousingToHousingConversion` 키를 **아예 만들지 않았다**. Zod 는 받고
   *    (`transfer-tax-schema-refines.ts:36`) 엔진은 장특공제(`transfer-tax-lthd.ts:291`)와
   *    1세대1주택 보유·거주 기산(`resolveResidenceJudgmentDate`·`resolveWasRegulatedAtAcquisition`·`resolveExemptionHoldingStartDate` — `transfer-tax-exemption-holding.ts`)에 쓰는데,
   *    **아무도 보내지 않아 조용히 무시**됐다 — 같은 자산이 단건과 다건에서 다른 세액이 된다.
   *    입력 위젯은 자산 카드(`AssetSectionBasic`·`AssetSectionAcquisition`)에 있어 다건 화면에도
   *    **뜬다**. 분양권·입주권(P1-02)이 같은 이유로 이미 한 번 고쳐진 자리다
   *    ([[feedback_sibling_path_already_implements_rule]]).
   *
   * 🔑 **키만 넣으면 더 나빠진다** — §95⑤2호는 「주택으로 보유한 기간 중의 거주기간」만 산입하는데
   *    다건은 클램프 없이 전 구간을 합산하고 있었다. 용도변경을 켜면서 미클램프 거주기간을 함께
   *    보내면 비과세 요건이 과다 충족된다. 그래서 거주기간도 단건과 같은 leaf 로 바꾼다.
   *    (`deriveResidencePeriodMonths` 는 종전 인라인 식과 **동일**하므로 OFF 일 때 동작 변화 0.)
   */
  const usageConversionOn = primary ? isUsageConversionActive(primary) : false;
  const residence = primary
    ? clampResidenceToHousingPeriod(
        primary,
        form.transferDate,
        form.residencePeriodMonths,
        usageConversionOn ? primary.residentialUseStartDate : undefined,
      )
    : { months: parseInt(form.residencePeriodMonths) || 0, trimmed: 0 };

  // ⑬ 세대 보유 분양권·입주권 — 단건과 **같은 leaf**(P1-02).
  //    다건 마법사는 단건 Step4를 그대로 임베드해 화면에는 이 위젯이 뜨는데, 종전 ⑬은 이 키를
  //    아예 만들지 않아 §104⑦2호·4호 판정이 조용히 빠졌다(실측 79,750,000원 과소).
  const presaleRightsPayload = primary
    ? buildPresaleRightsPayload(primary.assetKind, form.presaleRights)
    : undefined;

  /**
   * ⑬ 세대 보유 주택 목록 — 단건 ④와 **같은 빌더**(`buildHousesPayload`)를 부른다(E-9).
   *
   * 🔴 종전 다건은 `selling` 행을 손으로 만들며 장기임대(`longTermRental`) 하나만 옮겼다. 다건 편집
   *    화면은 단건 계산기를 그대로 마운트해 양도 주택 배제 세 섹션(3주택+ · 2주택 · 장기임대)이 모두
   *    뜨는데, §167의3①4·5·6·8·8의2호와 §167의10①3·7호 선언이 합산 계산에서 **조용히 사라졌다**
   *    (단건 배제 ↔ 다건 중과). 게이트도 달랐다 — 단건은 「명부 ≥1 ‖ 분양권·입주권 ≥1」, 다건은
   *    명부만 봤다. 명부 행은 B1(OH-10)에서 이미 공유했다 — 이 한 층만 남아 있었다.
   */
  const housesPayload = primary
    ? buildHousesPayload(primary, form.houses ?? [], form.presaleRights?.length ?? 0, form.sellingHouseExclusion, form.transferDate, {
        cardRentalHouses: cardRentalSurchargeHouseCount(form), // SR1225-10 — 단건 ④와 같은 leaf
        // SR1225-44 — ⑤ 경위 질문이 열린 행의 원조합원 · 권리 취득 사실. 단건 ④(`transfer-tax-api-household.ts`)와 같은 술어 — 넘기지 않으면 다건에만 빠진다
        originQuestionOpen: (h) => rosterOriginQuestionOpen(form, h, false),
      })
    : undefined;

  // 취득가 산정방식은 자산-수준 플래그에서 도출 (단건 callTransferTaxAPI와 동일 규칙).
  // 폼-전역 form.acquisitionMethod / form.appraisalValue 는 deprecated — 더 이상 사용하지 않음.
  // D2(건물 상속·증여 + 토지 매매) — 자산 단위 추계 플래그는 무시한다: 건물은 평가액(실가), 토지 방식은 파트 모드가 정한다(단건 ④·⑧과 같은 술어).
  //   P4 B(건물만 이월과세 + 토지 매매)도 같다 — 단건 `transfer-tax-api-primary-context.ts` `d2Mix`와 같은 식(계획서 multi-carryover-estimated §3 · Q-2 a).
  const d2Mix = !!primary && (!!effectiveBuildingCauseMix(primary) || partCarryover(primary).building);
  //   이월과세(증여)·신축(자가건축)의 남은 플래그는 읽지 않는다 — 단건 `acqEstimatedLeaf`와 같은 leaf(계획서 carryover-actual-stale-estimated-flag Q-4 a).
  const visible = primary ? visibleAssetAcqFlags(primary) : { useEst: false, appraisal: false, salesCase: false };
  const isSalesCase = !d2Mix && visible.salesCase;
  const isAppraisal = !d2Mix && !isSalesCase && visible.appraisal;
  const isEstimated = !d2Mix && !isSalesCase && !isAppraisal && visible.useEst;
  const acquisitionCause = primary?.acquisitionCause ?? "purchase";
  // 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」 — 단건 ④(`transfer-tax-api.ts` `isCarryoverGeneral`)와 같은 술어. 최상위 환산 플래그·기준시가 2키를
  //   증여자 값으로 싣는다. 종전 다건 ④에는 이 갈래가 없어 ⑧ 통과 · ⑫ 400(자산 플래그 꺼짐) 또는 숨은 자산 환산 잔재로 계산했다(계획서 multi-carryover-estimated §1).
  const isCarryoverGeneral = primary ? primaryAcquisitionModeFlags(primary).isCarryoverGeneral : false;

  // ④⑬ 공유 지분율 — 폼 입력은 100% 기준이고 API 변환이 × ratio를 적용한다
  // (`OwnershipRatioInput.tsx` 규약 · 단건 정본 `transfer-tax-api.ts:198-206`).
  // 단독 소유(100/100)면 ratio=1.0·fractional=false라 아래 전 필드가 무변경(no-op)이다.
  const primaryRatio = primary ? getOwnershipRatio(primary) : 1.0;
  const primaryFractional = primaryRatio < 1.0;
  // 추계 가액(감정가·매매사례가액) 전용 스케일 적용기 — 단건과 동일(`transfer-tax-api.ts:201`).
  const ratioed = makeRatioed(primaryRatio, primaryFractional);
  /**
   * ④⑬ 토지·건물 분리 축(소령 §166⑥) — 단건 ④와 **같은 게이트·같은 빌더**(F-12).
   * PHD(§164⑦)도 단건과 같은 `usesPhd`로 분리 축을 정한다. 부담부증여는 도달한다(트랙 BG) — 게이트 값이 단건과 같은 식이라 분리 축도 단건과 같이 꺼진다.
   */
  const isBurdenedGift =
    primary?.transferType === "burdened_gift" || primary?.acquisitionCause === "burdened_gift";
  const usesPhd = primary ? phdFlagEffective(primary) : false; // 단건 ④와 같은 술어(D1-2)
  // 일반건물 지분 분할 취득 — 단건 ④(`transfer-tax-api-primary-context.ts` `gbShares`)와 같은 빌더·같은 인자. 전 자산이 같은 물건의 지분일 때만 생긴다.
  const gbShares = primaryKind === "general_building"
    ? buildGeneralBuildingShares(form.assets, form.transferDate, form.assetSplitMode, parseAmount(form.totalTransferExpense || "0"))
    : undefined;
  const isSplitActive = primary ? isSplitPayloadActive(primary, isBurdenedGift, { transferDate: form.transferDate }) : false;

  // §97② 단서 swap 분리 입력 — 단건과 동일: 두 필드 중 하나라도 입력되면 분리 전송.
  const capEx = primaryFractional
    ? applyRatio(parseAmount(primary?.capitalExpenditure ?? ""), primaryRatio)
    : parseAmount(primary?.capitalExpenditure ?? "");
  const directTransferExpense = parseAmount(primary?.transferExpense ?? "");
  const formTotalTransferExpense = parseAmount(form.totalTransferExpense ?? "");
  // 양도비 안분 — 단건 primary 규약(`transfer-tax-api.ts:210-219`)을 그대로 따른다.
  //   1) 자산-수준 직접 입력(>0): 지분 모드면 × ratio
  //   2) 지분 모드 + 폼-수준 총 양도비: × ratio
  //   3) 단독 모드: 폼-수준 값을 그대로 (현행 다건 동작 유지)
  const effectiveTransferExpense =
    directTransferExpense > 0
      ? primaryFractional
        ? applyRatio(directTransferExpense, primaryRatio)
        : directTransferExpense
      : primaryFractional && formTotalTransferExpense > 0
        ? applyRatio(formTotalTransferExpense, primaryRatio)
        : formTotalTransferExpense;

  // ⑬ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — 토글 OFF 시 undefined, body에서 제외
  const rhPayload = primary ? toRentalHousingExceptionApi(primary) : undefined;

  // ⑬ §154① 단서 사유 — 단건 ④와 **같은 두 leaf**로 정규화한다(아래 spread에서 소비).
  const provisoMode = provisoGate({
    isOneHousehold: form.isOneHousehold,
    // OH-20 — 재개발 완공APT도 §154① 단서 대상. 단건 ④(`transfer-tax-api.ts`)와 같은 술어.
    isHousing: isOneHouseExemptionAsset(primaryKind),
    // §154① 단서는 제외 **후** 주택 수로 본다 — 단건 ④와 같은 leaf(S03-4).
    householdHousingCount: resolveExemptionHousingCount(form),
    // V-F4 — §155 의제(합가·⑥⑦⑧) 입력이면 2주택 이상에서도 단서 카드를 연다(⑤·④·⑧ 같은 leaf)
    deemedOneHouseContextDeclared: deemedOneHouseContextDeclared(form),
    // §155⑳ 거주주택 특례 선언이면 2주택 이상에서도 단서 카드(1호·2호가목·3호)를 연다(⑤·④·⑧ 같은 leaf)
    rentalResidenceDeclared: rentalResidenceContextDeclared(form.assets?.[0]?.rentalHousingException),
    temporaryTwoHouseApplies: temporaryTwoHouseApplies({
      primaryKind: form.assets?.[0]?.assetKind,
      primaryAcquisitionDate: sellingHousePreviousDateOverride(form.assets?.[0], form.houses?.length) ?? primaryAcquisitionDateOf(form.assets?.[0]), // 단건 body-blocks와 같은 leaf
      houses: form.houses,
      transferDate: form.transferDate,
      legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
      declaredSpecial: form.temporaryTwoHouseSpecial === true,
      declaredNewHouseDate: form.newHouseAcquisitionDate,
      mergeContext: mergeContextOf(form), // D8 — 합가 세대는 같은 쪽 안에서 짝을 고른다
      excludedHouseIds: temporaryTwoHouseCandidateExcludedIds(form),
      rentalResidenceHouseIds: rentalResidenceCandidateHouseIds(form),
    }),
  }).mode;

  // 주의: 재개발(§166)·겸용주택·다필지·가업상속(§97의2④)·건별 다자산(companion)은 다건 합산 route(⑭)가
  // 매핑하지 않으므로 여기서 전송하지 않는다 — ⑧(validateMultiSupportedMode)이 화면에서, ⑫(transfer-tax-schema-multi-refines)가
  // API에서 막는다. (1990 환산·토지/건물 분리·§164⑨는 단건과 같은 leaf로 전송 — F-12. 상업용·일반건물 환산·이월과세(§97의2)·
  // 부담부증여(소령 §159)·개별주택가격 미공시 3시점 환산(영 §164⑦)도 단건과 같은 leaf로 아래에서 싣는다 — 계획서
  // multi-building-valuation-support · multi-carryover-bg-gb-shares · multi-phd-164-7-support.)
  // 분리 축 전송 조각 — 아래 body 스프레드와 ④ 역방향(토지 보유기간 중 거주 개월)이 같은 값을 읽는다.
  const splitPayload = primary
    ? buildSplitPayload(primary, { isBurdenedGift, usesPhd, ratioed, primaryCtx: { transferDate: form.transferDate }, ...(primaryFractional ? { shareRatio: primaryRatio } : {}) })
    : undefined;
  return {
    propertyType: primaryKind,
    // ⑬ §77 직접 경작 토지 — 농특세령 §4①1호 괄호. 단건 ④와 **같은 leaf**를 쓴다 (D11-01).
    //    ⑭(multi/route.ts)도 함께 실어야 도달한다 — 한쪽만 고치면 세액이 1원도 안 움직인다.
    isSelfCultivatedExpropriatedLand: toSelfCultivatedExpropriatedLand(primary?.reductions),
    // 부담부증여(소령 §159)는 엔진 STEP 0.48이 채무 안분으로 양도가액을 다시 정한다 — 단건 ④와 같은 placeholder(인수 채무 합계 · Zod 양수 요구).
    transferPrice: isBurdenedGift && primary
      ? burdenedGiftAssumedDebtOf(primary)
      : primaryFractional
        ? applyRatio(parseAmount(form.contractTotalPrice), primaryRatio)
        : parseAmount(form.contractTotalPrice),
    /** ⑬ 12억 안분 분모용 총 물건 양도가액 — 지분 모드 전용 (단독 소유는 미전송). 부담부증여는 단건 ④처럼 싣지 않는다(엔진이 보충적평가액을 분모로 쓴다). */
    totalPropertyTransferPrice: primaryFractional && !isBurdenedGift
      ? parseAmount(form.contractTotalPrice)
      : undefined,
    transferDate: form.transferDate,
    // 상속: (b) 취득가액 소스 단일화 — fixedAcquisitionPrice(현행 직접입력) 우선, 없으면 publishedValueAtInheritance(신고가액).
    // 통합 UI(P2b)가 상속 fixedAcq 입력을 제거하면 publishedValue로 자동 전환(과도기 fallback, mirror-pattern 3중).
    acquisitionPrice: (() => {
      // 1990 전 토지 등급 환산(`hasPre1990`)은 엔진이 취득가액을 산출한다 — 단건 ④와 같이 0(pre1990-latch-residue Q-3 a).
      if (hasPre1990 || isEstimated || isAppraisal || isSalesCase) return 0;
      const raw =
        acquisitionCause === "inheritance"
          ? parseAmount(primary?.fixedAcquisitionPrice ?? "0") ||
            parseAmount(primary?.publishedValueAtInheritance ?? "0")
          : parseAmount(primary?.fixedAcquisitionPrice ?? "0");
      return primaryFractional ? applyRatio(raw, primaryRatio) : raw;
    })(),
    // 이월과세는 단건 ④와 같은 leaf(증여 등기접수일 — 자산 카드에 취득일 칸이 없어 원시값이 비거나 잔재일 수 있다). 파트 이월과세(P4 B·P2 C)는 빈 값이면 ⑫ 400.
    acquisitionDate: primaryAcquisitionDateOf(primary) ?? "",
    // 자산-수준 매매계약일 — §99의3 등 매매계약일 기준 조문 시한 판정용
    // V-11 — 상속 자산은 싣지 않는다(단건 ④와 같은 leaf).
    assetContractDate: assetContractDateForCause(primary?.acquisitionCause, primary?.assetContractDate || undefined),
    // 분리 계산 자산은 이전 형식 총액을 파트 칸으로 옮긴다(⑧이 막는다 — 단건 ④와 같은 술어).
    expenses: (isEstimated || isAppraisal || isSalesCase || (primary !== undefined && legacyExpenseMovesToParts(primary)))
      ? 0
      : primaryFractional
        ? applyRatio(parseAmount(primary?.directExpenses ?? "0"), primaryRatio)
        : parseAmount(primary?.directExpenses ?? "0"),
    // §97② 단서 swap — 둘 다 0이면 undefined로 보내 swap 비활성 (단건과 동일 게이트)
    capitalExpenditure: (capEx || effectiveTransferExpense) ? capEx : undefined,
    transferExpense: (capEx || effectiveTransferExpense) ? (effectiveTransferExpense || undefined) : undefined,
    // §97③ 감가상각비 — 단건 ④와 같은 규칙(지분 모드 × ratio, 0·미입력은 undefined)
    depreciationAmount: !primary || depreciationSupport(primary).status !== "ok"
      ? undefined
      : parseAmount(primary?.depreciationAmount ?? "")
      ? primaryFractional
        ? applyRatio(parseAmount(primary?.depreciationAmount ?? ""), primaryRatio) || undefined
        : parseAmount(primary?.depreciationAmount ?? "")
      : undefined,
    // §163⑨ 상속 상가는 환산 미적용 — 단건 ④(`transfer-tax-api.ts` `useEstimatedAcquisition`)와 같이 false(숨은 토글의 stale 값이 ⑫ 기준시가 필수를 일으키지 않게).
    //   단건 ④와 같은 순서: 매매사례·상속 상가 → false · 1990 전 토지 환산(서브엔진) → false · 이월과세 일반 환산(상가·일반건물 제외 — 단건은 그 둘을 원 플래그로 보낸다) → true.
    useEstimatedAcquisition: isSalesCase || (primary !== undefined && isInheritedCommercialBuilding(primary)) || hasPre1990
      ? false
      : isCarryoverGeneral && primary?.assetKind !== "commercial_building" && primary?.assetKind !== "general_building"
        ? true
        : isEstimated,
    // 🔴 감정·매매사례도 개산공제(§163⑥) base로 쓴다 — 단건 ④(`transfer-tax-api.ts`)와 **같은 규칙**.
    //    ⚠️ `|| undefined`가 **필수**다. 종전 형태는 미입력 시 `0`을 보내는데 ⑫ 스키마가
    //       `.positive()`라 400이 된다. 환산은 ⑧이 기준시가를 먼저 막아 도달하지 않았을 뿐이다.
    //    분리 축도 §166⑥ 안분 3요소로 이 값을 쓴다 — 단건 ④와 같은 조건(F-12).
    standardPriceAtAcquisition:
      // §164⑦ 3시점 환산이면 싣지 않는다 — 단건 ④(`transfer-tax-api.ts` `hasPre1990 || usesPhd ? undefined`)와 같은 본문(세액 무영향 실측 · 계획서 multi-phd-164-7-support 2-3).
      hasPre1990 || usesPhd
        ? undefined
        // 이월과세 일반 환산 — 증여자 취득 당시 기준시가(지분 스케일 없음 · 단건 ④·`transfer-tax-api-carryover.ts`와 같다)
        : isCarryoverGeneral
          ? parseAmount(primary?.carryover?.donorStandardPriceAtAcquisition ?? "") || undefined
          : isEstimated || isSplitActive || isAppraisal || isSalesCase
            ? parseAmount(primary?.standardPriceAtAcq ?? "") || undefined
            : undefined,
    // 공란이면 싣지 않는다(`|| undefined`) — 단건 ④ `primaryEngineStdPriceAtTransfer`와 같은 형태. 상업용건물 환산은 이 칸이 아니라
    //   `commercialBuildingValuation`의 호별고시가로 환산하므로 공란이다 — 0을 보내면 ⑫ `.positive()`가 400을 낸다.
    //   이월과세 일반 환산은 단건과 같은 leaf(`primaryEngineStdPriceAtTransfer` — 증여자 양도시 기준시가)다.
    //   1990 전 토지 등급 환산도 단건 leaf다(자산 칸 — 의제취득일 전 상속은 useEst가 꺼져 있어 종전엔 분모를 빠뜨렸다 · pre1990-latch-residue Q-3 a).
    standardPriceAtTransfer: (isCarryoverGeneral || hasPre1990) && primary
      ? primaryEngineStdPriceAtTransfer(primary, form)
      : isEstimated ? parseAmount(primary?.standardPriceAtTransfer ?? "") || undefined : undefined,
    // ⑬ §164⑧ 동일조정기간 환산 — 단건과 같은 빌더(단일 소스)
    // 🔴 ⑬ 법정동코드 10자리 — 단건 ④(`transfer-tax-api.ts:421`)에만 있었다.
    //    없으면 엔진이 `isRegulatedArea` boolean fallback으로 떨어져 조정대상지역 **정밀 판정**
    //    (`isRegulatedByBjdCode` — 지정·해제 이력 기준)이 통째로 빠진다. houses 배열 안에는
    //    이미 싣고 있었는데(`:65`) 최상위만 빠져, 같은 값이 층마다 다르게 쓰였다.
    regionCode: primary?.regionCode || form.regionCode || undefined,
    regionInDesignatedDistrict: primary?.regionCode ? primary.regionInDesignatedDistrict : undefined,
    sameAdjustmentPeriod: buildSameAdjustmentPeriodInput(primary),
    // ⑬ §164⑨ 1호(공익수용)·2호(공매·경락) 양도당시 기준시가 특례 — 단건 ④와 같은 leaf(F-12).
    //    종전에는 화면에 입력칸이 뜨는데 ⑬·⑭ 모두 빠져 환산이 특례 없이 계산됐다(49,293,200 → 85,868,200).
    ...(primary ? buildExpropriationInput(primary, form.transferDate) : {}),
    // ⑬ 개별주택가격 미공시 취득 3시점 환산(영 §164⑦) — 단건 ④와 **같은 빌더·같은 인자**(자산 토글 축 + 이월과세 증여자 환산 축 합집합 `phdPayloadActive`).
    //    겸용 판정도 단건(`transfer-tax-api.ts` `isMixed`)과 같은 식 — 겸용은 ⑧·⑫가 막지만 상수로 박지 않는다. ⑭(`route-property-input.ts`)가 최초 고시일을 Date로 옮긴다.
    ...(primary ? buildPreHousingDisclosurePayload(primary, primary.assetKind === "housing" && !!primary.isMixedUseHouse, form.transferDate) : {}),
    // 1990 전 토지 등급 환산은 "actual"로 보낸다 — 단건 ④(`transfer-tax-api.ts` `hasPre1990 || …`)와 같다(엔진 STEP 0.4가 환산 · Q-3 a).
    acquisitionMethod: hasPre1990 ? "actual" : isSalesCase ? "salesCase" : isAppraisal ? "appraisal" : isEstimated ? "estimated" : "actual",
    // 개산공제(§163⑥) base 축소용 지분율 — 금액 필드와 달리 **기준시가는 raw 100% 유지**하고
    // 엔진이 개산공제 지점에서만 적용한다(단건 정본 `transfer-tax-api.ts:205-207`).
    ownershipRatio: primaryFractional ? primaryRatio : undefined,
    // 감정가 모드 — 단건과 동일하게 자산 카드의 취득가 입력란(fixedAcquisitionPrice)이 감정가.
    // 감정·매매사례는 acquisitionPrice가 0이고 이 값이 취득가액이 되므로 총액과 같은 지분 스케일이 필요하다.
    appraisalValue: isAppraisal ? (ratioed(primary?.fixedAcquisitionPrice) ?? 0) : undefined,
    // ④⑬ 매매사례가액 추계(§176의2③1호) — salesCase 모드 시 엔진에 전달
    similarSalesValue: isSalesCase ? ratioed(primary?.similarSalesValue) : undefined,
    // 자산 종류 게이트는 ⑤·⑧과 같은 leaf(`selfBuiltActive`) — 단건 ④와 같은 것.
    isSelfBuilt: selfBuiltActive(primary) || undefined,
    buildingType: primary?.buildingType || undefined,
    constructionDate: selfBuiltActive(primary) && primary?.constructionDate ? primary.constructionDate : undefined,
    // 🔴 ⑧이 증축에서 **필수로 요구하는** 값인데 다건 ④만 만들지 않았다
    //    (`transfer-tax-validate-acquisition.ts` — 「증축부분 취득(완공)당시 기준시가」).
    //    면적만 실리고 base가 빠지면 §114조의2 환산이 조용히 다른 값을 낸다. 단건 ④와 같은 게이트.
    extensionStdPriceAtAcquisition:
      primary?.buildingType === "extension" && primary?.extensionStdPriceAtAcquisition
        ? parseAmount(primary.extensionStdPriceAtAcquisition) || undefined
        : undefined,
    // §114조의2① 감정가액 × 증축 — 증축한 부분에 한정한 감정가액. 단건 ④와 같은 술어·같은 지분 스케일.
    extensionAppraisalValue:
      primary && !isBurdenedGift && generalExtensionAppraisalApplies(primary, form.transferDate) && primary.extensionAppraisalValue
        ? ratioed(primary.extensionAppraisalValue) || undefined
        : undefined,
    extensionFloorArea:
      primary?.buildingType === "extension" && primary?.extensionFloorArea
        ? parseFloat(primary.extensionFloorArea)
        : undefined,
    // ⑬ 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 단건 ④와 같은 빌더·같은 술어(`selfBuiltHousingScope`). 범위 밖이면 키를 싣지 않는다.
    ...withSelfBuiltHousing(primary, { transferDate: form.transferDate, isNonPrimary: false }, primaryRatio),
    // ⑬ 토지·건물 분리 축 — 반드시 `standardPriceAtAcquisition` **뒤**에 둔다(별개 취득이면 빌더가
    //    그 값을 undefined로 덮는다 — 단건 ④와 같은 순서). 종전에는 소유자 분리(`selfOwns`)가 화면에
    //    뜨는데 전송되지 않아 비소유 파트까지 과세됐다(29,216,000 → 35,953,500).
    ...(splitPayload ?? {}),
    ...(primary ? buildLandStdAtAcquisitionPayload(primary) : {}),
    ...(primary ? buildLandPartCausePayload(primary) : {}),
    // ④ 역방향 — 토지를 건물보다 나중에 취득한 주택의 구간 입력은 토지 보유기간과 겹친 거주 개월만 싣는다(단건 ④와 같은 leaf · 직접 입력은 엔진이 보유 개월로 상한).
    ...(primary && splitPayload
      ? buildLandHoldingResidencePayload(primary, {
          propertyType: primaryKind,
          landAcquisitionDate: splitPayload.landAcquisitionDate,
          selfOwns: splitPayload.selfOwns,
          buildingAcquisitionDate: primaryAcquisitionDateOf(primary),
        })
      : {}),
    // ④ 나중에 취득한 부수토지의 거주요건 — 단건 ④와 같은 leaf
    ...(primary && splitPayload
      ? landRegulatedAtAcquisitionPayload(primary, { landDate: splitPayload.landAcquisitionDate, houseDate: primaryAcquisitionDateOf(primary) }, form.regionCode)
      : {}),
    ...(primary ? landHouseholdPayload(primary, form, primary) : {}), // ④ 나중 부수토지의 동일세대 사실 — 단건과 같은 leaf
    // 구주택 멸실·신축 통산(해석 (5)) — 단건 ④와 같은 leaf.
    ...(primary ? buildLandRebuildPayload(primary) : {}),
    // 주택별 개별주택가격 최초공시일 — 영 §163⑨ 단서 2호 구간의 끝(자산 단위·D2-4·D1-H 공용). 바꾸지 않았으면 싣지 않는다
    ...(primary ? buildHouseFirstDisclosurePayload(primary) : {}),
    // 부수토지 배율 한도(영 §168의12) 입력 — 분리 축(별개 취득)에서 엔진이 소비한다.
    ...(primary ? buildNewConstructionPayload(primary) : {}),
    // ⑬ 양도 주택의 양도 당시 기준시가 — 단건과 같은 leaf
    ...(primary ? sellingHouseStdPricePayload(primary) : {}),
    // Q-8 — 명부 정본. 단건(`transfer-tax-api.ts`)과 **같은 leaf**를 쓴다(3중 패턴).
    householdHousingCount: resolveHouseholdHousingCount({
      primaryKind,
      declared: parseInt(form.householdHousingCount) || 0,
      houses: form.houses,
      transferDate: form.transferDate,
      legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
    }),
    // §89①4호 가목·나목 — 조합원입주권 수. PR-D(2026-10-05) — 단건과 같은 leaf로 명부에서 도출.
    householdRightCount: resolveHouseholdRightCount(primaryKind, form.presaleRights, form.transferDate),
    // 거주기간 — 단건과 **같은 leaf**(§95⑤2호 주택 보유기간 클램프 포함, 위 주석 참조)
    residencePeriodMonths: residence.months,
    ...residenceDeclarationPayload(form, 0), // ④⑬ 2028+ 거주 0개월 확인(단건과 같은 leaf)
    ...residenceIntervalsPayload(primary, usageConversionOn ? primary?.residentialUseStartDate : undefined), // ④⑬ 거주 구간(단건과 같은 leaf)
    // 결정 #5(G7-6) 하위 1 — 단건(`transfer-tax-api.ts`)과 같은 leaf: 주소가 있으면 저장된 토글 대신 주소 판정값.
    isRegulatedArea: calcEffectiveIsRegulatedAtTransfer(form),
    // 증여 세대 사실은 위 `buildCalcGiftHouseholdPayload`가 싣는 것과 같은 범위(첫 자산)로 읽는다 — 범위 없이 내면 코드 경로에서 엔진과 값이 갈렸다
    //   (일반 증여 통산 · 이월과세 — 엔진은 코드가 있으면 이 값을 읽지 않아 세액은 같았다 · I-37 (a) 판단 격자).
    wasRegulatedAtAcquisition: primary
      ? calcEffectiveWasRegulatedAtAcquisition(primary, calcStoredRegulatedFlags(form).wasRegulatedAtAcquisition, form.regionCode, GIFT_HOUSEHOLD_SCOPE_PRIMARY)
      : form.wasRegulatedAtAcquisition,
    // §104①4호 단서(영 §167의6 1·2호) — presale_right 전용. 단건(`transfer-tax-api.ts`)과 같은 게이트.
    presaleRightNoOtherRight:
      primaryKind === "presale_right" ? form.presaleRightNoOtherRight : undefined,
    presaleRightAgeOrSpouseMet:
      primaryKind === "presale_right" ? form.presaleRightAgeOrSpouseMet : undefined,
    isUnregistered: form.isUnregistered,
    // assetKind 게이트는 단건(`transfer-tax-api.ts:501`)과 **같은 조건**이어야 한다 —
    // 다건에만 없어 토지가 아닌 자산의 잔존 플래그가 그대로 중과로 흘렀다 (E6-05).
    isNonBusinessLand:
      primary?.assetKind === "land" ? (primary.isNonBusinessLand ?? false) : false,
    // 단건(`transfer-tax-api.ts`)과 같은 leaf — 비사업용 토지 8호 유예 판정용 지정지역 선언.
    isDesignatedArea: nblDesignatedAreaPayload(primary),
    isSuccessorRightToMoveIn:
      primaryKind === "right_to_move_in" ? (primary?.isSuccessorRightToMoveIn ?? false) : undefined,
    acquisitionCause,
    decedentAcquisitionDate:
      acquisitionCause === "inheritance" && primary?.decedentAcquisitionDate
        ? primary.decedentAcquisitionDate
        : undefined,
    nonHeirBequest: acquisitionCause === "inheritance" && primary?.nonHeirBequest ? true : undefined,
    // ④ US-07 — 단건과 같은 leaf
    inheritedPresaleCompletedByHeir: inheritedPresalePayload(primary),
    ...longResidencePayload(form, 0),
    ...surchargeReliefPayload(form, 0),
    // §154⑧3호 상속주택 자체 양도 보유기간 통산
    decedentSameHouseholdBeforeInheritance:
      acquisitionCause === "inheritance"
        ? primary?.decedentSameHouseholdBeforeInheritance
        : undefined,
    ...selfRebuiltHousePayload(primary), // ④⑬ §154⑧1호
    decedentCohabitationHoldingStartDate:
      acquisitionCause === "inheritance" && primary?.decedentCohabitationHoldingStartDate
        ? primary.decedentCohabitationHoldingStartDate
        : undefined,
    decedentCohabitationResidenceMonths:
      acquisitionCause === "inheritance" && primary?.decedentSameHouseholdBeforeInheritance
        ? parseInt(primary.decedentCohabitationResidenceMonths) || 0
        : undefined,
    donorAcquisitionDate:
      acquisitionCause === "gift" && primary?.donorAcquisitionDate
        ? primary.donorAcquisitionDate
        : undefined,
    // ④⑬ 결정 #38-3 — 증여받은 주택의 「증여자와 계속 같은 세대」 사실. 단건 ④(`transfer-tax-api.ts`)와 **같은 빌더** — 다건 화면은
    //    단건 마법사를 임베드하므로 ⑤(칸)·⑧(필수)이 이미 같은 폼 값을 받는다. 이 층이 빠지면 답이 조용히 버려진다(단건 0 · 다건 229,075,000).
    ...buildCalcGiftHouseholdPayload(primary),
    isOneHousehold: form.isOneHousehold,
    reductions,
    // ⑬ P5 모드 2 — 보유 감면주택 주택수 제외(§89①3호 의제) · 명부 행 ⑥ special — 단건 ④와 **같은 leaf**.
    //    종전에는 싣지 않아 ⑭가 빈 배열을 주입했다(§99의2 명부 행: 단건 102,086,600 / 다건 1,327,903,500).
    //    건별 키다 — 명부(`form.houses`)가 건마다 따로라 행 id(`houseId`)도 그 건의 명부를 가리킨다.
    specialHouseExclusions: specialHouseExclusionsPayload(form),
    // ⑬ §155⑤ 일시적 2주택(§155⑯⑱ 포함) · §155⑧ 수도권 밖 부득이 · §155⑦ 농어촌주택 —
    //    단건과 **같은 빌더**를 쓴다. 종전에는 일시적 2주택 두 날짜만 인라인 전송해
    //    §155⑯·⑱ 4필드와 §155⑦·⑧ 블록이 통째로 누락됐다(다건 Step4는 단건 Step4를 그대로 임베드하므로
    //    화면에는 토글이 보인다).
    ...(primary ? buildHouseholdSpecialPayload(form, primary) : {}),
    // ⑬ §156의2⑤ 대체주택 · §155의2 장기저당담보 · §155의3 상생임대 — 단건 ④와 **같은 빌더**(OH-08·OH-11).
    //    「판정 불러오기」는 다건 편집 화면(단건 계산기를 그대로 마운트)에도 뜨고 이 사실을 자산 폼에
    //    쓴다. ⑫·⑭는 세 키를 받는데 이 층만 싣지 않아 같은 폼이 단건 비과세 ↔ 다건 과세로 갈렸다.
    //    운반 상자(`importedOneHouseFacts`)는 UI 메타라 전송하지 않는다 — 빌더가 nested 두 키만 편다.
    //    🔴 대체주택은 단건과 **같은 게이트**(OH-05) — 입주권 없는 1주택의 stale 토글을 보내지 않는다.
    ...(calcReplacementHouseApplies(form) ? buildReplacementHousePayload(form) : {}),
    ...buildOneHouseExtraFactsPayload(form.importedOneHouseFacts),
    // ⑬ §155④⑤ 합가 후 첫 양도 — 엔진 비과세 게이트가 `=== true`를 요구한다(transfer-tax-exemption.ts).
    //    marriageMerge·parentalCareMerge만 보내고 이 플래그를 빠뜨리면 특례가 조용히 미발동한다.
    ...(form.isFirstTransferredInMerge ? { isFirstTransferredInMerge: true } : {}),
    // ⑬ §156의2⑥·⑦ · §156의3④·⑤ 상속 권리 예외 축 — 단건과 같은 키(다건만 빠지면 침묵 소실)
    ...(form.generalHouseGiftedFromDecedentWithin2yr
      ? { generalHouseGiftedFromDecedentWithin2yr: true }
      : {}),
    // ⑬ OH-12c 증여일 · OH-12 신축주택 선언 — 단건과 같은 빌더
    ...buildInheritanceGeneralHousePayload(form),
    ...(form.inheritedRightChoiceWhenBothHeld
      ? { inheritedRightChoiceWhenBothHeld: form.inheritedRightChoiceWhenBothHeld }
      : {}),
    ...(nblRaw ? { nonBusinessLandRaw: nblRaw } : {}),
    // ⑬ 1990.8.30. 이전 취득 토지 환산 (route ⑭·엔진 STEP 0.4 지원) — 단건과 공용 헬퍼
    // ⑬ 상속·증여 §163⑨ 취득가액(① 평가액 · ② §164④·§164⑤~§164⑦ · 의제 전 ③ 환산) — 단건 ④와 **같은 빌더**
    //    (계획서 multi-sec163-9-support.plan.md Q-1 a). 종전에는 ①만 `acquisitionPrice`로 싣고 ②를 버렸다(#2888이 막았던 입력).
    //    `pre1990Land`도 단건과 같이 매매 1990 환산(`hasPre1990`) 또는 §163⑨1호(`hasPre1990ForSec164`)일 때 싣는다.
    ...((hasPre1990 || (primary ? primaryAcquisitionModeFlags(primary).hasPre1990ForSec164 : false)) && primary ? buildPre1990LandPayload(primary, form.transferDate) : {}),
    // ⑬ 의제취득일 전 매수 영 §176조의2④ — 단건 ④와 **같은 빌더**(분리 파트 `part` 포함 · 일반건물은 `generalBuildingValuation` 안에서 싣는다)
    ...(primary ? buildPreDeemedPurchasePayload(primary, ratioed) : {}),
    ...(primary ? buildInheritedAcquisitionPayload(primary, primaryRatio, primaryFractional) : {}),
    ...(primary ? buildInheritedHouseValuationPayload(primary, form.transferDate) : {}),
    // ⑬ 배우자등 이월과세(§97의2) — 단건 ④와 **같은 leaf·같은 예외**(계획서 multi-carryover-bg-gb-shares 트랙 CO). 종전에는 이 키를 만들지 않았다(⑧·⑫가 막았다).
    //    파트 이월과세·채무 인수분은 ⑧이 막는다(⑫ 같은 문구). 부담부증여 지분 분할은 지분마다 싣는다(`generalBuildingShares[].carryoverTaxation`) — 최상위는 ⑫가 거부한다.
    ...(primary && !(gbShares !== undefined && isBurdenedGift) ? primaryCarryoverTaxationPayload(primary, form.transferDate, primaryRatio) : {}),
    // ⑬ 부담부증여(소령 §159) — 단건 ④와 같은 leaf·같은 두 키(트랙 BG). 연간 합산 자산은 각자 다른 증여라 축 B·함께 양도 전용
    //    `burdenedGiftWholeInfo`는 싣지 않는다. 레거시 `acquisitionCause = burdened_gift`도 단건처럼 info를 싣고 `transferType`은 폼 값 그대로.
    ...(isBurdenedGift && primary
      ? {
          transferType: primary.transferType || undefined,
          burdenedGiftInfo: buildBurdenedGiftInfo(
            primary,
            isFullFractionalBundle(form.assets, form.assetSplitMode) ? primaryRatio : undefined,
            form.transferDate,
          ),
        }
      : {}),
    // ⑬ 상업용건물·오피스텔 — 단건 ④(`transfer-tax-api-primary-context.ts`·`transfer-tax-api.ts`)와 **같은 leaf** 3개
    //    (§164⑥ 환산 · 「지방세법 시행령」 §101① 부수토지 초과분 · §163⑨2호 상속 상가 보조 입력). 하나라도 빠지면 엔진이
    //    그 판정을 조용히 건너뛴다(환산 소실 시 양도차익 = 양도가액 전액 — 계획서 multi-building-valuation-support §2.2).
    ...(primary ? optionalKey("commercialBuildingValuation", buildPrimaryCommercialBuildingValuation(primary, form.transferDate)) : {}),
    ...(primary ? optionalKey("commercialAppurtenantLand", buildCommercialAppurtenantLand(primary)) : {}),
    ...(primary ? buildCommercialInheritanceValuationPayload(primary) : {}),
    ...(primary ? buildBuildingSec164Payload(primary) : {}),
    // ⑬ 일반건물 — 단건 ④와 같은 leaf(공유 지분 축 A 축소 포함). route ⑭가 단건과 같은 토지·건물 카드로 펼친다(`multi-gb-expansion.ts`).
    ...(primary
      ? optionalKey(
          "generalBuildingValuation",
          buildPrimaryGeneralBuildingValuation(primary, form.transferDate, isFullFractionalBundle(form.assets, form.assetSplitMode)),
        )
      : {}),
    // ⑬ 일반건물 지분 분할 취득 — 단건 ④(`transfer-tax-api-primary-context.ts` `gbShares`)와 **같은 빌더·같은 인자**(트랙 GS).
    //    전 자산이 같은 물건의 지분일 때만 배열이 생긴다(`isFullFractionalBundle`) — ⑭가 지분 카드로 펼친다.
    ...optionalKey("generalBuildingShares", gbShares),
    // ⑬ 지분 × 부담부증여 — 물건 전체 §159 정보(채무 미안분 · 표시 전용). 단건 축 B ④와 같은 leaf·같은 인자(⑭ 펼침이 결과 명세를 만든다).
    ...(primaryKind === "general_building" && isBurdenedGift && primary && isFullFractionalBundle(form.assets, form.assetSplitMode)
      ? { burdenedGiftWholeInfo: buildBurdenedGiftInfo(primary, undefined, form.transferDate) }
      : {}),
    ...(housesPayload ? { houses: housesPayload, sellingHouseId: "selling" } : {}),
    ...(presaleRightsPayload ? { presaleRights: presaleRightsPayload } : {}),
    // ⑬ §89①4호 가·나목 분양권 게이트 — 단건(`transfer-tax-api.ts`)과 같은 echo(roster-required-other-assets §4-6).
    householdNoPresaleRightsConfirmed: form.householdNoPresaleRightsConfirmed,
    // ⑬ 비주택 → 주택 용도변경 §95⑤·⑥ — 단건(`transfer-tax-api.ts:463`)과 같은 형태.
    //    미정의 시 침묵 stripping 방지를 위해 **명시 선언**한다.
    nonHousingToHousingConversion:
      usageConversionOn && primary
        ? {
            residentialUseStartDate: primary.residentialUseStartDate,
            residenceMonthsTrimmed: residence.trimmed,
          }
        : undefined,
    /**
     * ⑬ §89② 3년 초과 예외 — 단건과 **같은 leaf**를 쓴다.
     * 이 키가 다건에만 빠지면 「화면에는 선언했는데 엔진엔 없다」가 된다 —
     * `presaleRights`가 정확히 그렇게 침묵 소실됐던 전례가 있다(P1-02).
     */
    ...buildRightThreeYearExceptionPayload(form),
    ...buildMergedHouseholdFirstHousePayload(form),
    // ⑬ 다주택 중과 한시 유예/경과조치 — 단건 ④·⑤·⑧과 **같은 술어**(`gracePeriodInScope`, Q03).
    //    종전 다건은 `housesPayload && …`라 한시배제 창 안의 stale 값까지 실었다(단건은 막는다).
    // 다건은 자산별 form이라 gracePeriod도 native per-property.
    ...(gracePeriodInScope(form) && form.gracePeriod ? { gracePeriod: form.gracePeriod } : {}),
    // MHS2612-MS-15 — 새 취득 응답·같은 날 먼저 양도 단서 날짜는 이 leaf가 싣는다
    ...marriageMergeFact({ ...form, primaryKind: primary?.assetKind }),
    // 동거봉양 — 단건 ④·⑧과 같은 게이트(MHS2612-P10-V2 — 숨은 칸의 연령 없는 합가일은 싣지 않는다)
    ...(calcParentalCareMergeSendable(form) ? buildParentalCareMergeFact(form.parentalCareMergeDate, form.parentalCareParentAge) : {}),
    // 🔴 §154① 단서 reason 정규화 — 단건 ④(`transfer-tax-api.ts:521`)와 **같은 두 leaf**를 쓴다.
    //    종전 다건은 `form.provisoReason`을 게이트 없이 그대로 실어, 카드가 숨겨진 상태(mode=null)나
    //    일시적 2주택에서 무효인 사유(나·다목)까지 엔진에 도달했다 — 화면에 없는 선언이 계산을 바꿨다.
    // 2026-11 리뷰 I-16 — 단건 ④·판정 메뉴와 같은 빌더(`buildExemptionProvisoPayload` — 게이트 → 유효 사유 → 일시적 2주택 미완 5호·4호 제외).
    ...buildExemptionProvisoPayload(form, provisoMode),
    // ⑬ OH-22 §154⑤ 단서 처분 이력 — 단건 ④와 같은 빌더·같은 노출 술어(자산별 form이라 native per-property)
    ...buildFinalHouseRestartPayload(form, calcFinalHouseRestartInScope(form)),
    // 자산별 가산세 — 단건 엔진이 자산별 결정세액 기준으로 계산.
    // 🔴 G-28: 신고서 단위 수정신고가 켜져 있으면 전송하지 않는다(상호배타 — JSDoc 참조).
    ...(!filingUnitAmendment && form.enablePenalty && form.filingType !== "correct"
      ? {
          filingPenaltyDetails: {
            determinedTax: 0,
            reductionAmount: 0,
            priorPaidTax: parseAmount(form.priorPaidTax ?? "0"),
            originalFiledTax: parseAmount(form.originalFiledTax ?? "0"),
            excessRefundAmount: parseAmount(form.excessRefundAmount ?? "0"),
            interestSurcharge: parseAmount(form.interestSurcharge ?? "0"),
            /**
             * 🔴 G-11: §47의3①1호 **가목·나목 분해**의 유일한 입력. 단건 빌더는 싣는데
             * 다건 빌더만 키를 빠뜨려 「미입력 = 전액 부정」 하위호환 분기로 떨어졌다.
             *
             * 다건 마법사는 자산 편집에 **단건 계산기를 그대로 임베드**하므로 Step6의
             * 「부정행위로 인한 과소신고분」 칸이 렌더되고 값도 저장된다 — 입력 경로는 있는데
             * 전송만 빠진 것이다. 실측(과소신고납부세액등 1억 · 부정행위분 3천만):
             *   조문대로 19,000,000 → 전송 누락 시 **40,000,000** (21,000,000 과대, 불리)
             *
             * 🔑 빈 문자열이면 키를 넣지 않는 규약을 그대로 지킨다 — 0 은 「부정행위분이 없다」는
             *    유효한 선언이라 0도 보낸다(단건 `transfer-tax-api-body-blocks.ts`와 동일).
             */
            ...((form.fraudulentPortion ?? "").trim() !== ""
              ? { fraudulentPortion: parseAmount(form.fraudulentPortion) }
              : {}),
            filingType: form.filingType,
            penaltyReason: form.penaltyReason,
            // 🔴 G-05 — 단건과 **같은 빌더**를 쓴다(G-11 재발 방지).
            ...buildLateFilingPayload(form),
          },
        }
      : {}),
    ...(!filingUnitAmendment && form.enablePenalty && form.paymentDeadline
      ? {
          delayedPaymentDetails: {
            // PEN-C — 단건 ④와 같은 leaf(모드 + auto면 값 0).
            ...unpaidTaxPayload(form),
            // NH-38 — 기납부 농특세(단건 ④와 같은 leaf)
            ...ruralSurtaxAmountPayload("paidRuralSurtax", form.priorPaidRuralSurtax),
            paymentDeadline: form.paymentDeadline,
            actualPaymentDate: form.actualPaymentDate || undefined,
          },
        }
      : {}),
    // ⑬ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — 다건 route(⑭)가 매핑하는 지원 모드
    ...(rhPayload ? { rentalHousingException: rhPayload } : {}),
  };
}
