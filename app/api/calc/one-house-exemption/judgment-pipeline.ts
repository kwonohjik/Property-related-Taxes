/**
 * 판정 메뉴 route 단계 6~6.9 — 주택 수 제외 → 판정 → §155⑳ → §89①4호 → 비거주자 → 잔금 전 멸실 특약 → 토지만 본인 × 건물 소유자 세대.
 *
 * route에서 그대로 옮겼다. 양론 표시(P4)가 **같은 파이프라인을 반대 입장 입력으로 한 번 더** 돌려야 해서
 * 함수로 뺐다 — 재판정을 손으로 줄여 쓰면(예: `judgeOneHouseExemptionFromInput`만 부르기) §155⑳·§89①4호·
 * 비거주자 단계를 건너뛴 결론이 나온다(`feedback_early_return_branch_skips_pipeline_stages`).
 */
import {
  CONVERTED_RENTAL_RIGHT_UNCONFIRMED_ID,
  convertedRentalRightConfirmNote,
} from "@/lib/tax-engine/transfer-tax/rental-housing-exception/article-89-2-gate";
import { withoutRosterRows } from "@/lib/tax-engine/one-house/without-roster-rows";
import { rosterRentalRows } from "@/lib/tax-engine/one-house/roster-rental-rows";
import { presaleRightStartDate, type ParsedRates } from "@/lib/tax-engine/transfer-tax-helpers";
import { runHouseCountExclusionStep } from "@/lib/tax-engine/transfer-tax-house-exclusion-step";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import {
  oneRightInputAfterSpecialActExclusionOf,
  rightSalePopDeclineUnconfirmedNotice,
} from "@/lib/tax-engine/one-house/right-sale-special-act-exclusion";
import { POP_DECLINE_71_2_UNCONFIRMED_ID } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { resolveRentalResidenceComposition } from "@/lib/tax-engine/transfer-tax-rental-residence-composition";
import { judgeOneHouseExemptionFromInput } from "@/lib/tax-engine/one-house/judge";
import { buildRentalHousingVerdict, applyRentalHousingVerdict } from "@/lib/tax-engine/one-house/rental-housing-verdict";
import { settleRentalVerdictForOtherExemption } from "@/lib/tax-engine/one-house/rental-housing-verdict";
import { settleRentalVerdictForFinalTaxation } from "@/lib/tax-engine/one-house/rental-housing-verdict";
import { rosterCountsRentalUnits } from "@/lib/tax-engine/transfer-tax-rental-housing-judge";
import {
  mergeRentalCarveoutMissingNotice,
  mergeRentalCarveoutNotice,
  withMergeRentalCarveout,
  MERGE_RENTAL_CARVEOUT_MISSING_ID,
  MERGE_RENTAL_CARVEOUT_NOTICE_ID,
} from "@/lib/tax-engine/one-house/merge-rental-carveout";
import { buildOneRightVerdict, applyOneRightVerdict } from "@/lib/tax-engine/one-house/one-right-verdict";
import { applyNonResidentVerdict } from "@/lib/tax-engine/one-house/non-resident";
import { applyDemolishedBeforeBalanceVerdict } from "@/lib/tax-engine/one-house/demolished-before-balance";
import { applyUsageChangedBeforeBalanceVerdict } from "@/lib/tax-engine/one-house/usage-changed-before-balance";
import { applyLandOnlyHouseholdVerdict } from "@/lib/tax-engine/one-house/land-only-verdict";
import type { CalculationStep, TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

export function runOneHouseJudgmentPipeline(
  rawEngineInput: TransferTaxInput,
  parsedRates: ParsedRates,
  judgmentBaseDate: Date,
  isRightSale: boolean,
) {
  // §155④⑤ × ⑳ 상대 쪽 임대 — 계산기 진입과 같은 번역. 성립하면 ⑳ 단계를 건너뛰고 합가 의제로 판정한다.
  const engineInput = withMergeRentalCarveout(rawEngineInput);
  /**
   * 단계 6: 주택 수 제외 → 판정.
   *
   * 계산기(`transfer-tax.ts` STEP 0.9 → STEP 1)와 **같은 순서·같은 함수**다.
   * `steps`는 계산기 표시용이라 여기서는 받아서 버린다 — 판정 메뉴는 세액 산식을 보여주지 않는다.
   *
   * §99의4①·§98의9① 「취득 전 보유」의 일반주택 취득일도 계산기(`transfer-tax.ts` STEP 0.9)와 같은 값이다. 넘기지 않으면
   * 증여일로 폴백해, 같은 세대로 증여받은 주택(세대 보유 통산 시작일)에서 농어촌주택 제외가 빠지고 계산기와 결론이 갈렸다
   * (`docs/00-pm/multi-house-surcharge-menu-residuals.plan.md` §1).
   */
  const judgeRoster = (input: TransferTaxInput) => {
    const steps: CalculationStep[] = [];
    const exclusion = runHouseCountExclusionStep(input, steps, resolveHceGeneralHouseAcquisitionDate(input));
    const judgment = judgeOneHouseExemptionFromInput(
      exclusion.exemptionJudgeInput,
      parsedRates.oneHouseSpecialRules,
      presaleRightStartDate(parsedRates),
      { judgmentBaseDate },
    );
    return { exclusion, judgment };
  };
  const generalHouseAcquisitionDate = resolveHceGeneralHouseAcquisitionDate(engineInput);
  const roster = judgeRoster(engineInput);

  /**
   * 단계 6.5: §155⑳ 장기임대주택 특례 (P4-3a).
   *
   * 계산기는 이것을 **STEP 2.5**(`checkExemption` 이후)에서 본다. 판정 route는 거기까지
   * 가지 않으므로 여기서 **같은 leaf**를 부른다. 부르지 않으면 임대 요건을 하나도 보지 않은 채
   * 「1주택 → 비과세」가 나온다(over-exemption).
   */
  // D12 — 세대 구성(3중첩 불가 등)도 계산기 STEP 2.5와 같은 판정을 거친다. 주택 수 제외 기준일은 위 단계 6과 같다.
  const rentalComposition = engineInput.rentalHousingException?.applyException
    ? resolveRentalResidenceComposition(engineInput, parsedRates, generalHouseAcquisitionDate)
    : undefined;
  const builtRentalVerdict = buildRentalHousingVerdict(engineInput, rentalComposition);
  /**
   * 단계 6.55: ⑳ 충족인데 명부에 「장기임대」 행이 있으면 판정 엔진은 그 행을 센 채 판정했다(`menu-roster-rental-155-20-met.plan.md`).
   * 비과세·부분 비과세가 서지 않았으면 그 행을 빼고 다시 판정한다 — 영 §155⑳ 「국내에 1개의 주택을 소유하고 있는 것으로 보아
   * 제154조제1항을 적용한다」이고, 메뉴 전제(임대주택은 명부 밖)와 같은 입력이다. 보유·거주 요건은 다시 판정 엔진이 본다.
   * 다른 특례로 이미 비과세가 서면(임대주택이 일시적 2주택 신규 주택 등) 그 판정을 둔다 — 계산기 STEP 1a 조기 반환과 같다.
   */
  const rentalRowIds =
    builtRentalVerdict?.passed && !roster.judgment.isExempt && !roster.judgment.isPartialExempt
      ? rosterRentalRows(engineInput).map((h) => h.id)
      : [];
  const { exclusion, judgment: coreJudgment } =
    rentalRowIds.length > 0
      ? judgeRoster(withoutRosterRows(engineInput, rentalRowIds, !isRightSale))
      : roster;
  // F-1 Q-3 · composition-revoke Q-2 — 불성립이어도 명부에 「장기임대」 행이 있으면 엔진이 임대주택을 센 판정을 유지한다(계산기 STEP 0.96과 같은 술어).
  const afterRentalVerdict = applyRentalHousingVerdict(coreJudgment, builtRentalVerdict, rosterCountsRentalUnits(engineInput));
  // N-01 — ⑳ 충족인데 §89²로 막혔고 그 입주권이 ⑳ 임대주택이 전환된 것일 수 있으면 확인 필요(계산기 경고와 같은 문장 · 결론은 그대로).
  const convertedNote = builtRentalVerdict?.passed ? convertedRentalRightConfirmNote(coreJudgment.article89Clause2, coreJudgment.coreWouldPass === true, engineInput) : undefined;
  const afterRental = convertedNote
    ? { ...afterRentalVerdict, undetermined: [...afterRentalVerdict.undetermined, { id: CONVERTED_RENTAL_RIGHT_UNCONFIRMED_ID, reason: convertedNote }] }
    : afterRentalVerdict;
  // 그 비과세가 서면 ㉒ 안내·세대 구성 「확인 필요」는 사실이 아니거나 결론을 가르지 않는다 — 계산기와 같다(composition-revoke D-2 · Q-3).
  const rentalVerdict = settleRentalVerdictForOtherExemption(
    builtRentalVerdict,
    afterRental,
    rentalComposition?.status === "exceeded" ? rentalComposition.confirmNotice : undefined,
  );

  /**
   * 단계 6.6: §89①4호 1세대1입주권 (P4-3b).
   *
   * 🔴 §155⑳과 **방향이 반대다** — 여기는 비과세를 **켠다**. `checkExemption`의 자산 게이트
   *    (`propertyType !== "housing"`)가 입주권을 항상 과세로 돌려보내기 때문에, 켜 주지 않으면
   *    판정 메뉴가 §89①4호 비과세를 영원히 말하지 못한다.
   */
  // 조특법상 소유주택으로 보지 않는 주택은 가·나목 「다른 주택」에서 뺀다(G065 — §155②③ 상속주택 제외는 빼지 않는다).
  //   명부에서 도출하는 §71의2① 인구감소지역주택도 함께 뺀다(결정 #42 — 법률이 4호를 직접 적는다).
  //   계산기 §166 분기(`transfer-tax-redevelopment-steps.ts`)가 같은 함수를 부른다(결정 #2).
  const oneRightVerdict = buildOneRightVerdict(
    isRightSale ? oneRightInputAfterSpecialActExclusionOf(engineInput) : engineInput,
    isRightSale,
  );
  const afterOneRightVerdict = applyOneRightVerdict(afterRental, oneRightVerdict);
  // §71의2 후보가 모름으로 불성립했고 그것이 가·나목 결론을 가를 때만 확인 필요(결정 #42) — 주택 양도의 고지 수집기는 입주권을 보지 않는다.
  const popNotice = isRightSale ? rightSalePopDeclineUnconfirmedNotice(engineInput) : undefined;
  const afterOneRight =
    popNotice && !afterOneRightVerdict.undetermined.some((u) => u.id === POP_DECLINE_71_2_UNCONFIRMED_ID)
      ? {
          ...afterOneRightVerdict,
          undetermined: [...afterOneRightVerdict.undetermined, { id: POP_DECLINE_71_2_UNCONFIRMED_ID, reason: popNotice }],
        }
      : afterOneRightVerdict;

  /**
   * 단계 6.7: 양도일 현재 비거주자(소득세법 §121② 단서 · 시행령 §180의2) — 판정 메뉴 전용.
   * 주택 양도면 §154①2호 나·다목 예외가 아니면 비과세를 끈다(2010.1.1. 전 양도분은 판정 보류).
   * 입주권 양도는 위 §89①4호 판정이 이미 걸렀다(2020.1.1. 이후).
   */
  const afterNonResident = applyNonResidentVerdict(afterOneRight, engineInput, isRightSale);

  /**
   * 단계 6.8: 매매특약에 따른 잔금 전 주택 멸실(결정 #46) — 판정 메뉴 전용.
   * 2022-12-20 이후 계약이면 양도물건을 잔금청산일 현황(나대지)으로 판정해 주택 비과세를 거둔다.
   */
  const afterDemolished = applyDemolishedBeforeBalanceVerdict(afterNonResident, engineInput, isRightSale);

  /**
   * 단계 6.85: 매매특약에 따른 잔금 전 주택 → 주택 외 용도 용도변경(집행기준 89-154-3) — 판정 메뉴 전용.
   * 2022-10-21 ~ 2025-02-27 계약이면 양도물건을 잔금청산일 현황(주택 아님)으로 판정해 주택 비과세를 거둔다(재산세제과-1322).
   */
  const afterUsageChanged = applyUsageChangedBeforeBalanceVerdict(afterDemolished, engineInput, isRightSale);

  /**
   * 단계 6.9: 토지만 본인 × 건물 소유자 세대(2026-11 리뷰 D-39 · 결정 Q-7 (a)) — 계산기 STEP 1과 같은 leaf.
   * 다른 세대면 이 토지는 이 세대 1주택의 부수토지가 아니다(비과세 거둠). 화면 ④는 `selfOwns`를 싣지 않아 API 직접 호출에서만 닿는다.
   */
  const afterBalance = isRightSale ? afterUsageChanged : applyLandOnlyHouseholdVerdict(afterUsageChanged, engineInput);
  // 판정 메뉴에는 계산기 경고 칸이 없다 — 적용 근거를 확인 사항으로 싣는다. 입력이 없어 이 경로를 열지 못했는데 결론을 가르면
  //   그 사실도 같은 자리에 싣는다(계산기 `transfer-tax-one-house-warnings.ts`와 같은 leaf · 2026-11 리뷰 D-10 · 사용자 결정 Q-3 (a)는 화면을 한정하지 않았다).
  //   「적용했지만 보유·거주가 모자라 과세」(`mergeRentalCarveoutUnmetNotice`)는 §155④ 사유가 이미 말하므로 싣지 않는다.
  const exempt = afterBalance.isExempt || afterBalance.isPartialExempt;
  const missing = exempt ? undefined : mergeRentalCarveoutMissingNotice(engineInput, parsedRates.oneHouseSpecialRules.one_house_exemption);
  const judgment =
    engineInput.mergeRentalCarveout && exempt
      ? {
          ...afterBalance,
          undetermined: [...afterBalance.undetermined, { id: MERGE_RENTAL_CARVEOUT_NOTICE_ID, reason: mergeRentalCarveoutNotice(engineInput, afterBalance.appliedExceptions.map((e) => e.id)) }],
        }
      : missing
        ? { ...afterBalance, undetermined: [...afterBalance.undetermined, { id: MERGE_RENTAL_CARVEOUT_MISSING_ID, reason: missing }] }
        : afterBalance;

  return {
    exclusion,
    // D-60 — 최종 판정(6.7·6.8 뒤)이 과세면 ⑳을 적용받지 않았다 — ㉒ 안내·「요건 충족」 초록 카드를 정리한다.
    rentalVerdict: settleRentalVerdictForFinalTaxation(rentalVerdict, judgment),
    oneRightVerdict,
    judgment,
    rentalDeemedHouseIds: rentalRowIds,
    // D-24 — 명세가 판정과 같은 주택 수를 보이게 한다(합가 상대 쪽 임대 1채를 뺐는가).
    mergeRentalCarveout: engineInput.mergeRentalCarveout,
  };
}


