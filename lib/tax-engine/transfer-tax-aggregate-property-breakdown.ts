/**
 * 양도소득세 다건 집계 — 자산별 결과(`PerPropertyBreakdown[]`) 조립.
 *
 * `transfer-tax-aggregate-once.ts`의 `computeAggregateOnce`가 합산 재계산을 마친 뒤 부른다.
 * 800줄 정책으로 그 파일에서 옮겼다(동작 불변 — 본문은 옮기기 전과 같다).
 *
 * 순수 함수. DB 직접 호출 없음.
 */

import { localReducibleAmount } from "./transfer-local-income-tax";
import { allocationWeightOf } from "./transfer-tax-aggregate-reduction-step";
import { reducibleIncomeOf, reducibleIncomeOfRecord } from "./transfer-tax-aggregate-reduction-step";
import { filingDisplayEcho, lthdConversionStartEcho, resolveDisplayAcquisitionAndExpense } from "./transfer-tax-aggregate-display-echo";
import { applyRate } from "./tax-utils";
import { pickValuationDetails, pickReductionDetails } from "./transfer-tax-aggregate-pickers";
import type { computeGroupsAndComparison } from "./transfer-tax-aggregate-pickers";
import { surchargeHouseholdHasCountedRight, surchargeReliefEcho } from "./transfer-tax-rate-clause";
import { appliedTaxOf, generalAssetViews, sharedAssetView } from "./transfer-tax-aggregate-applied-rate";
import type { GeneralComparisonCalc } from "./transfer-tax-aggregate-applied-rate";
import type { AssetRecord } from "./transfer-tax-aggregate-helpers";
import type {
  AggregateTransferInput,
  PerPropertyBreakdown,
  ReductionBreakdownEntry,
} from "./types/transfer-aggregate.types";

type GroupsAndComparison = ReturnType<typeof computeGroupsAndComparison>;

export interface PropertyBreakdownArgs {
  input: AggregateTransferInput;
  assetRecords: AssetRecord[];
  reductionBreakdown: ReductionBreakdownEntry[];
  reductionAllocations: Map<number, number>;
  taxableAfterReduction: number[];
  allocatedBasic: number[];
  longResidenceBasic: number[];
  lossOffsetFromSame: number[];
  lossOffsetFromOther: number[];
  incomeAfterOffset: number[];
  incomeDeductionReducible: number[];
  assetApplied: GroupsAndComparison["assetApplied"];
  assetLocalDelta: GroupsAndComparison["assetLocalDelta"];
  /** 지방 기준 합산의 자산별 적용 세율 — 몫을 나눈 자산의 참고 지방소득세 눈금에 쓴다 */
  localApplied: GroupsAndComparison["assetApplied"];
  /** §104⑤1호(전체 누진)를 채택했으면 그 계산 — 자산 열은 그 산출세액의 과세표준 비율 몫이다. 2호를 채택했으면 `undefined` */
  general: GeneralComparisonCalc | undefined;
  /** 지방 기준 비교가 2호를 골랐는가 — 국세는 1호인데 지방은 2호면 자산별 지방 기준은 2호 값이다 */
  localGroupsAdopted: boolean;
}

/** properties breakdown 조립 — 합산 재계산 후 건별 배분액 포함 */
export function buildPropertyBreakdowns({
  input,
  assetRecords,
  reductionBreakdown,
  reductionAllocations,
  taxableAfterReduction,
  allocatedBasic,
  longResidenceBasic,
  lossOffsetFromSame,
  lossOffsetFromOther,
  incomeAfterOffset,
  incomeDeductionReducible,
  assetApplied,
  assetLocalDelta,
  localApplied,
  general,
  localGroupsAdopted,
}: PropertyBreakdownArgs): PerPropertyBreakdown[] {
  // 1호 계산에 든 자산 — 비과세·100분의 20 특례·차손(세율이 없다)은 빠진다. 과세표준 0원 자산도 2호의 세율·가산을 남기지 않는다.
  const generalViews =
    general &&
    generalAssetViews(
      assetRecords.map((r, i) => {
        if (r.result.isExempt || general.flatAssetIdx.includes(i)) return undefined;
        const taxBase = Math.max(0, taxableAfterReduction[i] - allocatedBasic[i]);
        return taxBase > 0 || r.result.appliedRate > 0 ? taxBase : undefined;
      }),
      general,
      assetRecords.map((r) => r.sortId),
    );
  return assetRecords.map((r, idx) => {
    const reductionType = r.result.reductionTypeApplied;
    /** 표시·배분은 영 §167의2② 반영 후(Q-3), 재계산 경로 판정은 통산 전(C-1 — B′ = 0이어도 단건 감면액으로 돌아가지 않는다). */
    const reducibleIncome = reducibleIncomeOfRecord(r);
    const grossReducible = r.result.isExempt ? 0 : r.result.reducibleIncome ?? 0;
    const standalone = r.result.isExempt ? 0 : r.result.reductionAmount ?? 0;

    // 유형별 재계산 엔트리가 있으면 비율 배분, 없으면 단독값 그대로
    let reductionAggregated = standalone;
    let reductionAllocationRatio = 0;
    if (reductionType && grossReducible > 0) {
      const entry = reductionBreakdown.find((b) => b.type === reductionType);
      if (entry) {
        const w = allocationWeightOf(entry, assetRecords)(idx);
        reductionAllocationRatio = w.total > 0 ? w.own / w.total : 0;
        // 배분액은 위 선계산(말단 잔액 흡수)에서 가져온다 — 여기서 재-floor하면 드리프트가 되살아난다.
        reductionAggregated = reductionAllocations.get(idx) ?? 0;
      }
    }

    // 취득가액·필요경비 echo — 800줄 정책 분리. 분리 취득(split) 정정 사유는 leaf 주석(E-U1).
    const {
      transferPrice: effectiveTransferPrice,
      acquisitionPrice: effectiveAcquisitionPrice,
      necessaryExpense: effectiveNecessaryExpense,
    } = resolveDisplayAcquisitionAndExpense(r);
    // 다건 컨텍스트 자산별 산출세액·결정세액 (참고).
    // 단건 엔진은 skipBasicDeduction=true로 호출되어 r.result.determinedTax는 양도소득금액 기준 부정확.
    // taxBaseShare(= incomeAfterOffset - allocatedBasic) 기준으로 다건 컨텍스트에서 재계산해 노출한다.
    const taxBaseShare = Math.max(0, taxableAfterReduction[idx] - allocatedBasic[idx]);
    /**
     * 세율·누진공제·가산율·호는 **통산·기본공제 뒤 합산 재계산이 적용한 값**을 싣는다 — 단건 값(통산 전 소득)은
     * 누진구간이 바뀌거나 승자 호가 뒤바뀌면 신고 세액과 어긋난다. 과세표준 0인 자산은 단건 값 그대로다.
     * 단 **단건에서 붙은 가산이 재계산에서 빠진 자산**은 0원이어도 재계산 값을 싣는다 — 아니면 「단기세율 적용」 문구 옆에 가산율이 남는다.
     * 🔴 `appliedRate`는 **이미 중과 포함 실효세율**이다 — `surchargeRate`를 더하면 이중 계상이다.
     */
    const recalc = assetApplied[idx];
    // 승자 호가 단건과 갈린 자산(SR1225-131). 파트 자산의 호는 `splitPartRateClauses`가 정본이다.
    const clauseChanged = !!recalc && !recalc.hasParts && !!r.result.rateClause && recalc.rateEcho.rateClause !== r.result.rateClause;
    const surchargeDropped = clauseChanged && !!r.result.surchargeRate && !recalc.surchargeRate;
    const applied = recalc && (taxBaseShare > 0 || surchargeDropped) ? recalc : undefined;
    // 같은 호 합산의 승자가 단독 승자와 갈린 자산 — 실제 과세한 세율·호와 버킷 산출세액의 몫(`transfer-tax-aggregate-applied-rate.ts`).
    const shared = !general && recalc ? sharedAssetView(recalc.units, recalc.partRateClauses) : undefined;
    // §104⑤1호를 채택한 신고 — 2호 계산의 세율·세액은 과세되지 않았다.
    const generalView = generalViews?.[idx];
    const rate = generalView ?? shared ?? applied ?? r.result;
    const clauseSource = generalView?.rateEcho ?? shared?.rateEcho ?? (applied && clauseChanged ? applied.rateEcho : r.result);
    const rateChanged =
      rate.appliedRate !== r.result.appliedRate ||
      rate.progressiveDeduction !== r.result.progressiveDeduction ||
      rate.surchargeRate !== r.result.surchargeRate ||
      clauseSource !== r.result;
    // 파트 자산과 세율이 달라진 자산은 재계산 세액 그대로다 — `appliedRate`는 파트 최고세율일 수 있다(계획서 §4.12).
    // 중과 자산도 그렇다 — 기본세율분·가산분을 따로 절사해 합친 세율 한 번의 곱은 1원 클 수 있다.
    // ⚠️ 나머지는 닫힌 산식 「과세표준 × 세율 − 누진공제」 — 상세명세서가 이 등식을 그대로 적는다.
    //    곱은 세액과 같은 `applyRate`로 한다 — double 곱 floor는 95,000,000 × 0.35를 33,249,999로 떨어뜨려
    //    등식이 1원 틀린다(17,809,999 · 결과뷰 리뷰 2026-11-21 R-c05-02 형제).
    const refCalculatedTax = r.result.isExempt
      ? 0
      : generalView
        ? generalView.refCalculatedTax
        : shared
          ? shared.refCalculatedTax
          : recalc && (recalc.hasParts || rateChanged || applied?.surchargeRate)
            ? recalc.tax
            : Math.max(0, applyRate(taxBaseShare, r.result.appliedRate) - r.result.progressiveDeduction);
    // 1호에는 지방 가산율이 따로 없다 — 지방도 1호면 차이가 없고, 지방만 2호면 그 자산의 지방 2호 값이다.
    const local2 = generalView && localGroupsAdopted ? localApplied[idx] : undefined;
    const localDelta = generalView
      ? local2
        ? (sharedAssetView(local2.units, local2.partRateClauses)?.refCalculatedTax ?? local2.tax) - refCalculatedTax
        : 0
      : shared
        ? appliedTaxOf(localApplied[idx]!.units) - refCalculatedTax
        : assetLocalDelta[idx];
    // 🔴 감면은 **배분액(reductionAggregated)** 으로 뺀다 — `standalone`은 기본공제 전(skipBasicDeduction) 소득 기준이라
    //    기본공제 후 `refCalculatedTax`에서 빼면 기준이 섞여 1건에서도 단건·합산 결정세액과 어긋나고 산식 «A − B = C»가 등식이 아니다
    //    (§97 본문 84,030,000 ≠ 84,530,000 — 계획서 multi-per-asset-reduction-display.plan.md Q-1 a). 유형별 재계산 엔트리가 없으면 위에서 `standalone` 그대로다.
    const refDeterminedTax = Math.max(0, refCalculatedTax - reductionAggregated);
    const refLocalReducible = localReducibleAmount(r.item.transferDate, [{ type: r.result.reductionTypeApplied, amount: reductionAggregated }], reductionAggregated);
    const localReliefSunset = refLocalReducible < reductionAggregated;

    return {
      propertyId: r.item.propertyId,
      ...(r.sortId !== undefined ? { orderKey: r.sortId } : {}),
      propertyLabel: r.item.propertyLabel,
      isExempt: r.result.isExempt,
      isPartialExempt: r.result.isPartialExempt, // [echo] §91② 범위 밖 고지 술어용 (표시 전용)
      ...(r.result.isExemptCore ? { isExemptCore: true as const } : {}),
      ...(r.result.rentalHousingExceptionDetail?.applied === true ? { rentalHousingApplied: true, rentalHousingScenarioId: r.result.rentalHousingExceptionDetail.scenarioId } : {}), // [echo] §155⑳ 경로 표지·시나리오 — 장특 기준(전체 차익)·비과세 양도소득금액 행 라벨 표시 분기 (표시 전용)
      exemptReason: r.result.exemptReason,
      ...(r.result.article89ExceptionApplied ? { article89ExceptionApplied: r.result.article89ExceptionApplied } : {}),
      ...(r.result.housingLandExemptExclusion ? { housingLandExemptExclusion: r.result.housingLandExemptExclusion } : {}),
      transferPrice: effectiveTransferPrice,
      acquisitionPrice: effectiveAcquisitionPrice,
      necessaryExpense: effectiveNecessaryExpense,
      // 신고서 양식: 실가 모드는 자본적지출이 필요경비 칸에 머문다(예외 swap·이월과세 A는 표시 leaf `capExInAcquisitionColumn`)
      // 🔴 필요경비를 넘지 못한다 — 이월과세 A(환산 donor)는 본인 자본적지출 몫이 입력에 실려도 단서가 불발이면(본문 = 개산공제) 필요경비에 들어가지 않는다.
      //    그 값을 그대로 취득가액 칸으로 옮기면 「취득가액 + 필요경비 ≠ 양도가액 − 양도차익」이 된다(일반건물 카드가 본인 몫을 싣기 시작하며 드러났다 — 계획서 V-4).
      capitalExpenditureForDisplay: Math.min(r.singleInput.capitalExpenditure ?? 0, effectiveNecessaryExpense),
      depreciationAmount: r.result.depreciationAmount,
      determinedTax: r.result.determinedTax,
      transferGain: r.result.transferGain,
      exemptGrossGain: r.result.exemptGrossGain, // [echo] 비과세 gross (표시 전용). transferGain·:444 불변.
      longTermHoldingDeduction: r.lthd,
      income: r.income,
      rateGroup: r.rateGroup,
      // §102② 세율축 — `AssetRecord`가 이미 들고 있다(`-asset-records.ts:227`). 재유도 금지.
      lossOffsetRateKey: r.lossOffsetRateKey,
      ...(r.lossParts ? { lossOffsetParts: r.lossParts } : {}),
      lossOffsetFromSameGroup: lossOffsetFromSame[idx],
      lossOffsetFromOtherGroup: lossOffsetFromOther[idx],
      incomeAfterOffset: incomeAfterOffset[idx],
      incomeDeductionReducible: incomeDeductionReducible[idx],
      allocatedBasicDeduction: allocatedBasic[idx],
      ...(longResidenceBasic[idx] > 0 ? { longResidenceBasicDeduction: longResidenceBasic[idx] } : {}),
      taxBaseShare,
      appliedRate: rate.appliedRate,
      // 신고서 ③ 세율구분 코드의 단일 소스 — 자산 열도 엔진이 정한 호를 그대로 쓴다.
      rateClause: clauseSource.rateClause,
      // 파트 호 echo는 다건 재계산(`assetTaxOf`) 것 — 단건 결과의 echo·`rateClause`와 분기가 다를 수 있다(1호 동액이어도 파트를 남기는 분기 · 트랙 B V-5).
      ...(recalc?.partRateClauses
        ? {
            splitPartRateClauses: generalView
              ? recalc.partRateClauses.map((p) => ({ kind: p.kind, ...generalView.rateEcho, taxed: p.taxed }))
              : (shared?.partRateClauses ?? recalc.partRateClauses),
          }
        : {}),
      ...(r.result.rateSurchargeStatutoryExcluded ? { rateSurchargeStatutoryExcluded: true } : {}),
      ...(clauseSource.specialRateBasis ? { specialRateBasis: clauseSource.specialRateBasis } : {}),
      ...(clauseSource.nonBusinessLandShortTerm ? { nonBusinessLandShortTerm: true } : {}),
      ...(clauseSource.surchargeShortTermClause ? { surchargeShortTermClause: clauseSource.surchargeShortTermClause } : {}), ...surchargeReliefEcho(clauseSource),
      ...(surchargeHouseholdHasCountedRight(r.result) ? { surchargeHouseholdHasCountedRight: true } : {}),
      nblSurchargeExcluded: r.result.nblSurchargeExcluded,
      nblSurchargeExcludedBy: r.result.nblSurchargeExcludedBy,
      progressiveDeduction: rate.progressiveDeduction,
      surchargeRate: rate.surchargeRate,
      refCalculatedTax,
      refCalculatedTaxNote: generalView ? generalView.formula : shared ? shared.formula : recalc?.hasParts ? recalc.note : undefined,
      displayAcquisitionMode: r.item.displayAcquisitionMode,
      ...(r.item.acquisitionIncidentalCost ? { acquisitionIncidentalCost: r.item.acquisitionIncidentalCost } : {}),
      ...(r.item.inheritanceIncidentalCost ? { inheritanceIncidentalCost: r.item.inheritanceIncidentalCost } : {}),
      ...lthdConversionStartEcho(r.singleInput, r.result),
      // [echo] 신고서 표가 단건과 같은 분기를 하도록 파생 입력을 그대로 실어 보낸다(세액 불변).
      filingDisplay: filingDisplayEcho(r),
      // [echo] §166 분할 열 게이트용 (표시 전용 — 세액 불변). 결과탭 코드리뷰 #080 ③.
      redevelopmentDetail: r.result.redevelopmentDetail,
      // [echo] 자산별 부담부증여 §159 명세 — 연간 합산만. 묶음(`burdenedGiftWholeInfo`)은 물건 전체 1건(`burdenedGift`)이 맡는다(타입 주석 · V-BG1).
      ...(input.burdenedGiftWholeInfo || !r.result.transferBurdenedGiftBreakdown ? {} : { transferBurdenedGiftBreakdown: r.result.transferBurdenedGiftBreakdown }),
      refDeterminedTax,
      ...(!r.result.isExempt && (localDelta !== 0 || localReliefSunset) ? { refLocalBasisTax: Math.max(0, refCalculatedTax + localDelta) } : {}),
      ...(!r.result.isExempt && localReliefSunset ? { refLocalReducible } : {}),
      reductionAmount: standalone,
      reductionType,
      reducibleIncome,
      reductionAggregated,
      reductionAllocationRatio,
      ...(r.reducibleAfterLoss ? { eligibleIncomeAfterLoss: reducibleIncomeOf(r) } : {}),
      ...pickReductionDetails(r.result),
      ...pickValuationDetails(r.result),
      penaltyTax: r.result.isExempt ? 0 : r.result.penaltyTax ?? 0,
      penaltyBase: r.result.isExempt ? 0 : r.result.penaltyBase ?? 0,
      filingDelayedPenaltyTax: r.result.isExempt ? 0 : r.result.penaltyDetail?.totalPenalty ?? 0,
      penaltyDetail: r.result.penaltyDetail,
      ...(!r.result.isExempt && r.result.ruralSurtaxDelayedPenalty
        ? { ruralSurtaxDelayedPenalty: r.result.ruralSurtaxDelayedPenalty }
        : {}),
      ...(!r.result.isExempt && r.result.localIncomePenalty ? { localIncomePenalty: r.result.localIncomePenalty } : {}),
      lthdAppliedTable: r.result.lthdAppliedTable,
      ...(r.result.lthdName ? { lthdName: r.result.lthdName } : {}),
      steps: r.result.steps,
      // 파트가 있는 자산의 문구는 1패스 단건 값이 아니라 통산·기본공제를 반영한 재계산 값이다. 재계산 승자 호가 단건과 갈린 자산도 그렇다(SR1225-131).
      shortTermNote: generalView ? undefined : shared ? shared.note : recalc && (recalc.hasParts || clauseChanged) ? recalc.note : r.result.shortTermNote,
    };
  });
}
