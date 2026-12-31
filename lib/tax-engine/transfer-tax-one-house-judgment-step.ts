/**
 * 양도세 STEP 0.96 + STEP 1 — §155⑳ 불성립 전제 되돌림 → 1세대1주택 공유 판정 → 임대·토지 세대 고지.
 *
 * `transfer-tax.ts` 800줄 정책 분리 — 로직은 오케스트레이터에서 **그대로** 옮겼다(동작 불변).
 */
import { judgeOneHouseExemptionFromInput } from "./one-house/judge";
import { hasNoMergeRosterInputPath } from "./one-house/roster-input-path";
import { houseJudgmentView } from "./house-judgment-view";
import { applyLandOnlyHouseholdRule, landOnlyMergeResidenceNotice } from "./land-only-owner-household";
import { appurtenantCardExclusionCause } from "./transfer-tax-appurtenant-land";
import { isLaterAcquiredLandHeldTooShort } from "./transfer-tax-appurtenant-land";
import { landCoveredByExpropriationProviso } from "./later-land-residence";
import { expropriationProvisoLandCutoff } from "./later-land-residence";
import { qualifiesLongTermMortgageResidenceExemption } from "./transfer-tax-exemption-residence-waivers";
import { presaleRightStartDate, type ParsedRates } from "./transfer-tax-helpers";
import { restoreRentalUnitsToHouseCount, revokeExemptionOnStandardPathUnmet } from "./transfer-tax-rental-housing-judge";
import { prhpUnmetOtherExemptionNotice, resolvePrhpUnmet } from "./transfer-tax-rental-housing-judge";
import { resolveRentalResidenceComposition } from "./transfer-tax-rental-residence-composition";
import type { TransferTaxInput } from "./types/transfer.types";

/**
 * 판정 뒤에 겸용 서브엔진의 결론을 카드에 싣는다(`unitHouseExemptLoss`는 비과세, 아래 둘은 비과세 거두기).
 *
 * 나중 취득 부수토지 카드의 비과세 거두기 — 판정 입력에 없는 토지 사실(토지 보유 중 거주 개월 · 토지 취득일 기준 조정 여부 등)로 정해지는 제외를 판정 뒤에 적용한다.
 * ① 겸용 「함께 양도」 토지 파트 카드(`unitLandExemptExcluded` — 겸용 서브엔진 결론). `revokeOneHouseExemption`과 달리 §155 의제(`deemedOneHouseBy155`)는 남긴다 —
 *    장기보유특별공제 표2 대상은 자산 단위이고 서브엔진(단독 계산)과 같아야 한다.
 * ② 함께 양도 부수토지 카드(F-13) — `checkExemption`의 제외 분기와 같은 결과(거주 사유는 표2 축 유지)를 전체 입력으로 다시 확인한다.
 */
function revokeUnitLandExemption<T extends ReturnType<typeof applyLandOnlyHouseholdRule>["judgment"]>(judgment: T, input: TransferTaxInput): T {
  const cardCause = appurtenantCardExclusionCause(input);
  if (input.unitHouseExemptLoss) return { ...judgment, isExempt: true, isPartialExempt: false };
  if (!input.unitLandExemptExcluded && !cardCause) return judgment;
  return {
    ...judgment,
    ...(cardCause === "holding" ? { deemedOneHouseBy155: undefined } : {}),
    isExempt: false,
    isPartialExempt: false,
    exemptReason: undefined,
    appliedExceptions: [],
    requirementReview: undefined,
    postManagementNotices: undefined,
    article89ExceptionApplied: undefined,
  };
}

/**
 * 겸용 토지 파트 카드 × 장기저당담보주택(§155의2 — **거주**만 면제). 겸용 서브엔진은 이 면제를 읽지 않아 주택을 과세로 보고 토지분 결론
 * (`unitLandExemptExcluded`)을 싣지 않는데, 카드는 면제를 적용해 주택 판정 뷰로 비과세가 된다 — 나중 취득 토지의 보유요건을 여기서 다시 건다.
 * 세대 사실이 카드에 합쳐진 뒤라야 하므로 카드 조립이 아니라 판정 단계에서 본다. `raw`는 판정 뷰로 바꾸기 전 입력(토지 취득일).
 */
function mortgageCardLandHeldTooShort(raw: TransferTaxInput): boolean {
  return (
    raw.houseJudgmentAcquisitionDate !== undefined &&
    qualifiesLongTermMortgageResidenceExemption(raw) &&
    isLaterAcquiredLandHeldTooShort(raw.acquisitionDate, raw.houseJudgmentAcquisitionDate, raw.transferDate) &&
    !landCoveredByExpropriationProviso(raw.acquisitionDate, expropriationProvisoLandCutoff(raw))
  );
}

export function runOneHouseJudgmentStep(args: {
  judgeInputBeforeRental: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  parsedRates: ParsedRates;
  generalHouseAcquisitionDate: Date | undefined;
  warnings: string[];
}) {
  const { parsedRates, generalHouseAcquisitionDate: hceGeneralHouseAcquisitionDate, warnings } = args;
  // 겸용 토지 파트 카드는 주택의 취득일로 판정한다. 돌려주는 `exemptionJudgeInput`은 장특 계산에도 쓰여 카드 취득일로 되돌린다.
  const judgeInputBeforeRental = houseJudgmentView(args.judgeInputBeforeRental);
  const effectiveInput = houseJudgmentView(args.effectiveInput);
  // STEP 0.96 (E-1 한계 G5): §155⑳ A 미충족이면 「임대주택 제외」 주택 수 1 전제를 되돌린다 — 판정·장특이 한 전제를 본다.
  const rentalPremise = restoreRentalUnitsToHouseCount(judgeInputBeforeRental, effectiveInput, parsedRates, hceGeneralHouseAcquisitionDate);
  // 증여세 마법사는 세대 보유 주택 명부 입력 칸이 없어 합가 전 구성 「모름」을 불리하게 쓰지 않는다(Q-10) — 그 화면이 싣는
  // 표식(`burdenedGiftInfo.houseRosterInputUnavailable`)이 있을 때만 세운다(1h-G1-12). 계산기·판정 메뉴·표식 없는 호출은 세우지 않는다.
  const exemptionJudgeInput = {
    ...rentalPremise.input,
    noMergeRosterInputPath: hasNoMergeRosterInputPath(effectiveInput),
  };

  /**
   * STEP 1: 1세대1주택 비과세 판정 — **공유 판정 엔진**을 거친다(P2 · D-1).
   *
   * 판정 메뉴(P4)와 같은 진입점이다. 계산기는 이미 `TransferTaxInput`을 들고 있지만 일부러
   * `OneHouseFacts`로 분해했다가 다시 조립한다 — 「사실만으로 같은 판정이 나오는가」를 매
   * 테스트마다 증명시키기 위해서다(`one-house/judge.ts` 머리 주석).
   */
  // §154⑩ 표준 경로(B · 0호) 불성립이면 비과세를 거둔다. 세대 구성 불성립은 거두지 않는다 — 판정이 임대주택을 센 결론이 정본(composition-revoke Q-1).
  const rentalComposition = revokeExemptionOnStandardPathUnmet(
    judgeOneHouseExemptionFromInput(exemptionJudgeInput, parsedRates.oneHouseSpecialRules, presaleRightStartDate(parsedRates)),
    effectiveInput,
  );
  // V-3′ — 토지만 본인 × 건물(주택) 소유자 다른 세대면 이 세대의 1주택에 딸린 토지가 아니다(`land-only-owner-household.ts`).
  // D3-Y1 — 표2 1주택 축은 표2 계산(`transfer-tax.ts` `lthdHouseInput`)과 같은 주택 수 제외 반영 입력으로 잰다.
  const landOnlyHousehold = applyLandOnlyHouseholdRule(rentalComposition.judgment, {
    ...effectiveInput,
    isOneHousehold: exemptionJudgeInput.isOneHousehold,
    householdHousingCount: exemptionJudgeInput.householdHousingCount,
  });
  const exemptionResult = revokeUnitLandExemption(
    landOnlyHousehold.judgment,
    mortgageCardLandHeldTooShort(args.effectiveInput) ? { ...effectiveInput, unitLandExemptExcluded: true } : effectiveInput,
  );
  // §155⑳ 불성립 원인(호별·거주 · 세대 구성) — 조기 반환·㉒ 안내·불성립 고지가 한 판정을 본다(composition-revoke D-2).
  const composition =
    effectiveInput.rentalHousingException?.applyException === true
      ? resolveRentalResidenceComposition(effectiveInput, parsedRates, hceGeneralHouseAcquisitionDate)
      : undefined;
  const prhpUnmet = composition && resolvePrhpUnmet(effectiveInput, composition);
  // F-1 D-3 — STEP 0.96 고지는 판정 뒤에 확정한다: 임대주택을 센 판정이 다른 특례로 비과세를 내면 「…적용하지 않습니다」 대신 불성립 고지.
  const rentalUnmetOther = prhpUnmetOtherExemptionNotice(effectiveInput, exemptionResult, prhpUnmet);
  if (rentalUnmetOther) warnings.push(rentalUnmetOther);
  else if (rentalPremise.notice) warnings.push(rentalPremise.notice);
  if (rentalComposition.notice) warnings.push(rentalComposition.notice);
  // 거주기간 합가일 이후 통산 고지 — 비과세로 끝나는 경로에서도 실려야 하므로 합가 판정 고지와 같은 자리에서 단다.
  for (const n of [landOnlyHousehold.notice, landOnlyHousehold.priceNotice, landOnlyMergeResidenceNotice(effectiveInput)]) if (n) warnings.push(n);
  return {
    exemptionJudgeInput: { ...exemptionJudgeInput, acquisitionDate: args.effectiveInput.acquisitionDate },
    exemptionResult,
    prhpUnmet,
    rentalOverlapNotice: composition?.status === "met" ? composition.confirmNotice : undefined,
  };
}
