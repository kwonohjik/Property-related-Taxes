/**
 * FilingFormTable 다자산 합산(aggregate) 모드 행 빌더 — 800줄 분리 정책에 따라 분리.
 *
 * 단건 buildRows(`FilingFormTableHelpers.ts`)의 32행 rowOrder와 동일 구조를 유지하면서
 * 합계 열 + 자산별 열로 enumerate. 자산별 산정이 어려운 합산-only 행
 * (지방세 등)은 합계만 채우고 자산 셀은 null. 기본공제·과세표준은 엔진의 자산별 배정값을 싣는다.
 */

import { localTaxRowsOf } from "@/components/calc/results/transfer/local-income-tax-display";
import { receiveOnlyTransferDateOf } from "./receive-only-display";
import { splitPartIncidentalNote } from "./split-acq-text";
import { gbPartIncidentalNote } from "./split-acq-text";
import { multiFormAssetOf } from "./multi-result-groups";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import {
  effectiveGrossGain,
  acquisitionColumnShiftOfProperty,
} from "@/components/calc/results/transfer/exempt-gross-gain";
import { filingExemptGainOf } from "./DetailedStatementRhPartialFormulas";
import { filingTaxableGainOf } from "./DetailedStatementRhPartialFormulas";
import { filingNontaxableIncomeOf } from "./DetailedStatementRhPartialFormulas";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import {
  type AggregateMeta,
  type ColumnKey,
  type RowDef,
  splitLtDeduction,
  holdingMonthsFromDates,
  holdingPeriodFromDates,
  fmtDate,
  fmtPeriod,
  getAcqDateForCard,
} from "./FilingFormTableHelpers";
import { gbCarryoverAcqDateOverride, purchasedPartAcqDateOverride } from "./FilingFormTableDateHelpers";
import { spouseResidenceNote, spouseResidenceOf } from "./spouse-residence-display";
import { fmtRatePct } from "./FilingFormTableRowDefs";
import { FILING_CODE_ROW_LABEL } from "./FilingFormTableRowDefs";
import { resolveBreakdownLthdFilingCode } from "./filing-form-codes";
import { resolveBreakdownReductionKind } from "./filing-form-codes";
import { ruralPenaltyRow } from "./FilingFormTableRowDefs";
import { resolveFilingRateCode } from "./filing-rate-code";
import { splitPartTotalRateCode } from "./FilingFormSplitRateCode";
import { reductionEligibleIncome } from "./reduction-eligible-income";
import { reductionPartWiseOf } from "@/lib/tax-engine/reduction-part-wise";
import { sumReductionEligibleIncome } from "./reduction-eligible-income";
import { selectPriorFiledIndices } from "@/lib/calc/multi-prior-filed";
import { baseCardId } from "@/lib/tax-engine/general-building-share-id";
import { assetOfCardSuffix } from "./sale-split-unentered-notice";
import { GB_CARD_BASE_IDS } from "@/lib/tax-engine/general-building-share-id";
import { isGbPartCard } from "./gb-part-card";
import { aggregateSingleRate } from "./comparative-tax-display";
import { lthdConversionHoldingNote } from "./lthd-conversion-display";
import { preDeemedAcqDateNote, preDeemedAcqPriceNote, preDeemedDetailOfCard } from "./pre-deemed-purchase-filing-note";
import { purchasedPartParentIdOf } from "@/lib/tax-engine/general-building-share-id";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { summarizeSplitGain } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitAcqBasisFormula } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitAcqBasisView } from "@/lib/tax-engine/transfer-tax-split-display";
import { gbResultDonorBuiltEchoes } from "@/lib/tax-engine/gb-result-donor-built-echoes";
import { donorBuiltPenaltyFilingNote } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import { selfBuiltPenaltyFilingNote, selfBuiltResultEchoes } from "@/lib/tax-engine/transfer-tax-self-built-display";

/**
 * 자산별 환산취득가 표시 소스 — 단건(`FilingFormTableHelpers`)의 `estimatedDisplay`와 **같은 규칙**.
 *
 * · §97②2호 **단서** swap이면 `null`(환산취득가를 차감하지 않으므로 역산이 정본이다)
 * · 본문 환산이면 `estimatedBase` / `estimatedDeduction`
 * · 상가 §164⑥은 엔진이 환산 결과를 실가처럼 주입하므로 플래그가 아니라 detail로 판정한다
 */
function aggregateEstimatedDisplay(
  p: PerPropertyBreakdown,
): { base: number; deduction: number } | null {
  const fd = p.filingDisplay;
  if (!fd || fd.swapApplied) return null;
  // 🔴 토지·건물 분리 자산(`splitDetail`)은 파트별 echo가 정본이다 — 취득가액·필요경비는 엔진이 소유 파트로 낸
  //    `p.acquisitionPrice`·`p.necessaryExpense`(`summarizeSplitGain`)를 그대로 읽는다. `filingDisplay.estimatedBase`는 자산 단위
  //    **레거시 환산 플래그**에서 파생된 값(양 파트 취득가 합 · 비소유 파트 포함)이라, 별개 취득 ON 전에 고른 자산 단위 환산이
  //    stale로 남으면 파트 echo를 덮어 항등식을 깬다.
  if (p.splitDetail) return null;
  // §97③ 감가상각비 — echo(`estimatedBase`·상가 환산 총액)는 공제 **전** 값이라 취득가액 칸에는 공제 후 값을 싣는다.
  const dep = p.depreciationAmount ?? 0;
  if (fd.estimatedBase !== undefined) {
    return { base: fd.estimatedBase - dep, deduction: fd.estimatedDeduction ?? 0 };
  }
  if (fd.commercialEstimatedAcquisition !== undefined) {
    return {
      base: fd.commercialEstimatedAcquisition - dep,
      deduction: fd.commercialEstimatedDeduction ?? 0,
    };
  }
  return null;
}

/** 신고서 코드 칸 행은 어느 열에든 값이 있을 때만 낸다(없으면 행 자체를 만들지 않는다 — 단건 `optionalRow`와 같은 정책). */
function hasAnyValue(v: Record<string, Record<ColumnKey, number | string | null>>, key: string): boolean {
  return Object.values(v[key] ?? {}).some((x) => x !== null && x !== undefined && x !== "");
}

export function buildAggregateRows(
  _result: TransferTaxResult,
  aggregate: AggregateMeta,
  formData: TransferFormData | undefined,
  acquisitionDateLabel?: string,
): RowDef[] {
  const { properties, aggregated } = aggregate;
  const transferDate = formData?.transferDate ?? "";
  const v: Record<string, Record<ColumnKey, number | string | null>> = {};

  function setNum(rowKey: string, col: ColumnKey, n: number | null) {
    if (!v[rowKey]) v[rowKey] = {};
    v[rowKey][col] = n;
  }
  function setStr(rowKey: string, col: ColumnKey, s: string) {
    if (!v[rowKey]) v[rowKey] = {};
    v[rowKey][col] = s;
  }

  // propertyId → AssetForm 매핑 (TransferTaxCalculator의 ownershipMap 패턴과 동일):
  //   assets[0] → "primary", assets[i>0] → assetId 그대로
  //   G-2 한도 초과 split: "{assetId}__appurtenant" / "{assetId}__excess" · 이월과세 채무 부분(매입분) 조각 "{assetId}__purchased" suffix 제거 후 재조회 (첫 자산 토지는 "primary__…" → assets[0])
  //   GB(일반건물 토지+건물 일괄): 단일 자산이 엔진 내부에서 "land"/"building"/"building1"/"building2" 카드로 분해됨 → assets[0]로 fallback
  //     - "building" (사례 31 비증축 경로) / "building1" (사례 33 증축 경로 원건물)
  //     - "building2" (사례 33 증축 경로 증축분 — acqDate는 증축일)
  function findAssetByPropertyId(pid: string): AssetForm | undefined {
    // NOTE: 이 함수 결과로 반환된 AssetForm의 landNature로
    // 컬럼 라벨 suffix "(부수토지)" / "(독립 나대지)"를 표시할 수 있음 — buildAggregateRows 호출부에서 사용.
    // 다건 multi: 각 property가 자기 form을 가짐 → propertyFormMap 우선 (bundled는 미주입 → 아래 formData 폴백)
    const fromPropertyForm = multiFormAssetOf(aggregate.propertyFormMap?.get(pid), pid);
    if (fromPropertyForm) return fromPropertyForm;
    if (!formData) return undefined;
    if (pid === "primary") return formData.assets[0];
    // 카드 접미사가 자산을 가리킨다 — 함께 양도 `land#${자산id}` · 지분 `land#1` · 매입분 꼬리 `land__purchased#1`.
    const byCard = assetOfCardSuffix(pid, formData.assets);
    if (byCard) return byCard;
    // 일반건물 단독 — 접미사 없는 파트 카드(`land`·`building`)의 자산은 첫 자산이다.
    if (formData.assets[0]?.assetKind === "general_building" && GB_CARD_BASE_IDS.has(baseCardId(purchasedPartParentIdOf(pid)))) return formData.assets[0];
    const direct = formData.assets.find((a) => a.assetId === pid);
    if (direct) return direct;
    // split suffix 제거 fallback — 부수토지 한도 초과 분리 시 원본 assetId로 재조회
    const basePid = pid.replace(/__(appurtenant|excess|purchased)$/, "");
    // G1 — 첫 자산 주택부수토지도 같은 규약으로 나뉜다(`primary__appurtenant` / `primary__excess`) — 원본은 assets[0]이다.
    if (basePid === "primary") return formData.assets[0];
    if (basePid !== pid) return formData.assets.find((a) => a.assetId === basePid);
    return undefined;
  }

  // (getAcqDateForCard는 FilingFormTableHelpers.ts로 이전 — DRY 정리, DetailedStatementHelpers와 공유)

  // 합계 열 — 머리 정보 (자산별이라 합계는 양도일자만 채움)
  // 자산 양도일이 모두 동일하면 그 값, 다르면 "-" (상이 양도일은 대표값 무의미)
  const allColTransferDates = properties.map(
    (p) => aggregate.propertyFormMap?.get(p.propertyId)?.transferDate ?? receiveOnlyTransferDateOf(p, transferDate),
  );
  const uniqTransferDates = new Set(allColTransferDates.filter(Boolean));
  setStr(
    "transferDate",
    "total",
    uniqTransferDates.size === 1 ? fmtDate([...uniqTransferDates][0]!) : "-",
  );
  setStr("acquisitionDate", "total", "-");
  setStr("holdingPeriod", "total", "-");
  setStr("moveOut", "total", "-");
  setStr("moveIn", "total", "-");
  setStr("residencePeriod", "total", "-");

  let sumTransferPrice = 0;
  let sumAcqPrice = 0;
  let sumExpenses = 0;
  let sumTransferGain = 0;
  let sumTaxableGain = 0;
  let sumExemptGain = 0;
  let sumLtDeduction = 0;
  let sumLtHolding = 0;
  let sumLtResidence = 0;
  let sumNontaxableIncome = 0;
  // 산출세액 행 주석: 자산별 shortTermNote (부수토지 일체과세 등 특수 세율)
  const taxNotes: Record<string, string> = {};
  const taxedAssetCodes: Array<string | undefined> = [];
  const holdingNotes: Record<string, string> = {};
  const residenceNotes: Record<string, string> = {};
  // 취득가액 행 주석: 영 §163⑨ 단서 1호·2호 채택값(D1-4·D2-4) — 단건 신고서(`FilingFormTableHelpers` split 분기)와 같은 leaf·같은 문구.
  //   종전엔 합산 신고서에만 없어 취득가액 칸이 평가액이 아닌 채택값인데 그 이유가 보이지 않았다(2026-10-11 #11).
  const acqNotes: Record<string, string> = {};
  const acqDateNotes: Record<string, string> = {};
  /**
   * §102② 양도차손 통산 행 — 서식(별지 제84호 부표1)에는 이 행이 없어, 종전에는 「감면후 소득금액」
   * 칸의 각주로만 있었다(결과탭 코드리뷰 #072). 각주는 소멸분을 통산으로 적고 합계 열과 가로
   * 합이 어긋났다 — 주식 표(18-1·18-2행)와 같은 **전용 행**으로 옮긴다.
   *
   * 낸 금액은 엔진 `lossOffsetTable`에서 읽는다(재산출 금지). 통산이 없으면 행을 만들지 않는다.
   */
  const lossGiven = new Map<string, number>();
  for (const row of aggregated.lossOffsetTable ?? []) {
    lossGiven.set(row.fromPropertyId, (lossGiven.get(row.fromPropertyId) ?? 0) + row.amount);
  }
  const hasLossOffsetRow = (aggregated.lossOffsetTable?.length ?? 0) > 0;
  const hasLossExpiredRow = (aggregated.unusedLoss ?? 0) > 0;
  let sumLossOffset = 0;
  let sumLossExpired = 0;

  for (const p of properties) {
    const col = p.propertyId;
    // 다건 multi: 자산별 양도일 (bundled는 propertyFormMap 미주입 → 단일 transferDate 폴백)
    const colTransferDate = aggregate.propertyFormMap?.get(col)?.transferDate ?? receiveOnlyTransferDateOf(p, transferDate);
    const a = findAssetByPropertyId(col);
    /**
     * 이 열이 **일반건물 일괄이 엔진 내부에서 쪼갠 파트**인가(토지·건물1·건물2).
     * 다건 양도의 「자산」과 달리 독립 신고 단위가 아니라 한 자산의 계산 파트다 —
     * 아래 세액 행에서 이 구별이 필요하다.
     */
    const isGbPartColumn = isGbPartCard(col, a);
    // GB 카드별 정확한 취득일(원건물=건물취득일·증축건물=증축일·토지=토지취득일).
    // 일반 자산은 asset.acquisitionDate 그대로.
    // 부담부증여 × 이월과세 A 채택이면 당초 증여자 취득일(엔진 보유기간 축) — 각주로 밝힌다.
    const carryoverAcqDate = gbCarryoverAcqDateOverride(aggregated, col);
    if (carryoverAcqDate) acqDateNotes[col] = "당초 증여자 취득일 — 이월과세 적용(시나리오 A) · 소득세법 §95④ 단서";
    // 이월과세 × 채무 부분(매입분) A 채택 — 증여분 열 = 증여자 취득일 · 매입분 열 = 증여 등기접수일(조각 id가 열 id).
    const purchasedPartDate = purchasedPartAcqDateOverride(properties, col);
    if (purchasedPartDate) acqDateNotes[col] = purchasedPartDate.note;
    const acqDate = purchasedPartDate?.date ?? carryoverAcqDate ?? getAcqDateForCard(a, col);

    // 머리 정보
    setStr("transferDate", col, fmtDate(colTransferDate));
    setStr("acquisitionDate", col, fmtDate(acqDate));
    setStr("holdingPeriod", col, holdingPeriodFromDates(acqDate, colTransferDate));
    const conversionNote = lthdConversionHoldingNote(p);
    if (conversionNote) holdingNotes[col] = conversionNote;

    // 입주일 없는 구간(신규 자산 기본값의 빈 구간)은 거주 사실이 없다 — 퇴거일 칸에 양도일을 찍지 않는다.
    const periods = a?.residenceInputMode === "interval" ? (a.residencePeriods ?? []).filter((p) => p.moveInDate) : [];
    const firstMoveIn = periods.length > 0 ? periods[0].moveInDate : "";
    const lastMoveOut = periods.length > 0
      ? (periods[periods.length - 1].moveOutDate || colTransferDate)
      : "";
    const spouseResidence = spouseResidenceOf(p);
    if (spouseResidence) residenceNotes[col] = spouseResidenceNote(spouseResidence);
    const residenceMs = spouseResidence?.months ?? (() => {
      // interval 모드는 구간이 0개여도 0개월이다 — 숨은 개월 칸은 읽지 않는다(`deriveResidencePeriodMonths`와 같은 규칙, S12-2).
      if (a?.residenceInputMode === "interval") {
        // 의제취득일 전 취득 주택 — 1985.1.1. 전 거주는 빼고 센다(단건 `FilingFormTableHelpers`와 같은 규칙)
        const deemed = preDeemedResidenceStart(a);
        return periods.reduce((sum, pp) => {
          const end = pp.moveOutDate || colTransferDate;
          const from = deemed && pp.moveInDate < deemed ? deemed : pp.moveInDate;
          return sum + residenceIntervalMonths(from, end); // §154⑥ 초일 산입(입력 경로와 같은 leaf)
        }, 0);
      }
      return parseInt(a?.residencePeriodMonthsAsset || "0") || 0;
    })();
    setStr("moveOut", col, lastMoveOut ? fmtDate(lastMoveOut) : "-");
    setStr("moveIn", col, firstMoveIn ? fmtDate(firstMoveIn) : "-");
    setStr("residencePeriod", col, fmtPeriod(residenceMs));

    /**
     * 가격 — 실가 모드는 자본적지출이 필요경비 칸에 머문다(§97① 2호). 예외(swap·이월과세 A)만 취득가액 칸에 얹는다.
     *
     * 🔴 **환산취득가 모드는 예외다** (2026-09-07 대장 재대조 · 단건 #069와 같은 결함).
     *    §97②2호 **본문**에서 필요경비는 개산공제(§163⑥)로 **갈음**되므로 엔진은 자본적지출·
     *    양도비를 차감하지 않는다. 그런데 실가 모드와 같은 방식으로 자본적지출을 취득가액에
     *    더하면 그 금액만큼 「양도가 − 취득가 − 경비 = 양도차익」 자기정합이 깨진다.
     *    단건 표는 #069에서 고쳐졌는데 다건만 그대로였다 — 「단건과 동일」 주석이 사실이 아니었다.
     *
     *    분기 판정은 엔진 echo(`filingDisplay`)를 쓴다 — 단서 swap이면 환산 분기로 가지 않는 것도
     *    단건과 같다.
     */
    const est = aggregateEstimatedDisplay(p);
    // 실가 모드는 자본적지출이 필요경비 칸에 머문다(swap·이월과세 A만 종전대로 취득가액 칸) — 단건과 같은 leaf.
    // 취득 부대비용(일반건물 증축 일괄 echo)은 취득가액 칸이다(시행령 §163①1호 · 부표1 ⑫ = 부표3 ⑤) — 명세서와 같은 leaf.
    const capExShift = acquisitionColumnShiftOfProperty(p);
    const displayAcq = est ? est.base : p.acquisitionPrice + capExShift;
    const displayExp = est ? est.deduction : Math.max(0, p.necessaryExpense - capExShift);
    setNum("transferPrice", col, p.transferPrice);
    setNum("acquisitionPrice", col, displayAcq);
    setNum("expenses", col, displayExp);

    // 양도차익 / 비과세 / 과세대상 (자산별 역산)
    // 비과세 자산은 엔진 transferGain=0 → exemptGrossGain echo 사용 (전액 비과세 → 과세대상 0).
    // 비-비과세는 assetTaxableGain = income + 장특공제 (income = taxableGain - 장특 · 차손 자산은 엔진 과세분 income 그대로 — R-c10-02).
    // 자산별 신고서 어댑터(`MultiTransferPropertyBreakdown`)와 **같은 leaf**를 쓴다 —
    // 두 표가 같은 자산을 다르게 표시하던 것을 막는다(#019).
    // R-c06-04 — §155⑳ 부분과세 자산은 단건 신고서 규약(비과세는 양도소득금액 단계 — 비과세 양도차익 0 · 과세대상 = 전체 양도차익)이다.
    //   어댑터도 같은 판정(`rhPartialBasis`)으로 그 자산을 단건 `isRH` 분기에 태우고 비과세 양도소득금액은 `filingNontaxableIncomeOf`를 싣는다.
    const transferGain = effectiveGrossGain(p);
    const longTermDed = p.longTermHoldingDeduction;
    const taxableGainOfAsset = filingTaxableGainOf(p);
    const exemptGainOfAsset = filingExemptGainOf(p);
    setNum("transferGain", col, transferGain);
    setNum("exemptGain", col, exemptGainOfAsset);
    setNum("taxableGain", col, taxableGainOfAsset);

    /**
     * 장기보유공제 (계 + 보유분/거주분 분리).
     *
     * 🔴 **엔진 sub-step이 있으면 그것이 정본**이다 (2026-09-07 대장 재대조 · 단건 #1519와 같은 결함).
     *    종전 `useTable2 = residenceMs >= 24`는 **날 휴리스틱**이라 표1로 계산된 자산에도
     *    「거주 기간분」을 만들어냈다. 단건은 `isTable2Applied`(엔진 신호 우선)로 교체됐는데
     *    다건은 자산별 `steps`가 없어 따라가지 못했다 — 이제 `filingDisplay`가 그 두 금액을 echo한다.
     */
    const holdingMs = holdingMonthsFromDates(acqDate, colTransferDate);
    const echoHolding = p.filingDisplay?.lthdHoldingPart;
    const echoResidence = p.filingDisplay?.lthdResidencePart;
    const split =
      echoHolding !== undefined || echoResidence !== undefined
        ? { holdingAmount: echoHolding ?? longTermDed, residenceAmount: echoResidence ?? 0 }
        : splitLtDeduction(longTermDed, holdingMs, residenceMs, residenceMs >= 24, colTransferDate);
    setNum("ltDeduction", col, longTermDed);
    setNum("ltHoldingPart", col, split.holdingAmount);
    setNum("ltResidencePart", col, split.residenceAmount);

    // 양도소득금액 — §155⑳ 부분과세 자산은 비과세 양도소득금액을 빼기 전(단건 `전체 양도차익 − 장특`) · 비과세분은 바로 아래 행(R-c06-04).
    const nontaxableIncomeOfAsset = filingNontaxableIncomeOf(p);
    setNum("incomeAmount", col, p.income + nontaxableIncomeOfAsset);
    setNum("nontaxableIncome", col, nontaxableIncomeOfAsset);
    sumNontaxableIncome += nontaxableIncomeOfAsset;
    setNum(
      "reductionTargetIncome",
      col,
      reductionEligibleIncome(
        p.reductionType,
        p.income,
        p.reducibleIncome ?? 0,
        p.replacementLandDetail?.eligibleTransferIncome,
        p.eligibleIncomeAfterLoss,
        reductionPartWiseOf(p.reductionType, p)?.eligibleIncome,
      ),
    );
    setNum("reductionTargetIncome2", col, p.incomeDeductionReducible ?? 0);
    setNum("incomeAmountAfter", col, Math.max(0, p.incomeAfterOffset - (p.incomeDeductionReducible ?? 0)));
    // 흡수는 음수(소득이 줄었다) · 유출은 양수(차손이 나갔다) — 주식 18-1행과 같은 부호 규약.
    const received = p.lossOffsetFromSameGroup + p.lossOffsetFromOtherGroup;
    const given = lossGiven.get(col) ?? 0;
    // 한 자산이 받기도 주기도 한다(토지·건물 분리 자산이 건물 차손을 다른 자산에 주고 토지가 차손을 받는 경우 — 계획서 P2 Q-3) — 순액을 싣는다.
    const offsetCell = received > 0 || given > 0 ? given - received : null;
    setNum("lossOffset", col, offsetCell);
    sumLossOffset += offsetCell ?? 0;
    // 소멸 = 차손 − 통산으로 나간 몫. 이월공제 규정이 없어 버려진다(소득세법 §102②·시행령 §167의2에 이월 규정 없음).
    const expiredCell = p.income < 0 && -p.income - given > 0 ? -p.income - given : null;
    setNum("lossExpired", col, expiredCell);
    sumLossExpired += expiredCell ?? 0;
    setNum("priorIncomeAmount", col, null); // 신고서 단위 개념 — 자산별 "-" (합계만 산정)

    // 기본공제·과세표준 — 엔진이 자산마다 배정한 값(`allocatedBasicDeduction`·`taxBaseShare` = 감면후 소득금액 − 배정 기본공제).
    //   종전에는 합산-only로 비워 기본공제 250만원이 어느 자산에서 빠졌는지 보이지 않았다(2026-12-22 사용자 지적 — 지분 60%·40% 사례).
    //   GB 파트 열은 한 자산의 계산 파트라 산출세액 행과 같은 규칙으로 비운다. 값이 없는 옛 저장 결과도 비운다.
    setNum("basicDeduction", col, isGbPartColumn ? null : p.allocatedBasicDeduction ?? null);
    setNum("taxBase", col, isGbPartColumn ? null : p.taxBaseShare ?? null);

    /**
     * 자산별 세액 (참고) — **일반건물이 엔진 내부에서 쪼갠 파트 열에는 싣지 않는다**
     * (2026-08-12 사용자 지적).
     *
     * `refCalculatedTax`는 「자산 단독 참고값」이고 `Σ ref ≠ 합계`는 누진 세율을 쓰는 군(일반 누진·비사업용 중과)에 같은 군 자산이 2건 이상이면
     * 합산 과세표준이 한 누진표를 타서 생기는 것(`comparedTaxApplied`와 무관 · 소득세법 §104⑤ 2호 호별 합산, 고정 세율군은 해당 없음)이라 설계상 의도된 것이다(`transfer-tax-aggregate-helpers.ts` — ❌역안분 재제안 금지).
     * 다건 양도에서는 그 값이 **예정신고 단위**라 의미가 있으므로 그대로 둔다.
     *
     * 그러나 GB 일괄(토지·건물1·건물2)은 **한 자산이 쪼개진 계산 파트**다. 바로 위
     * 과세표준·기본공제가 이미 합산-only(자산 셀 `-`)인데 그 아래 세액만 파트별로 뜨면
     * **과세표준 없이 유도된 값**이 나란히 서고, 누진 합산이라 합도 맞지 않는다
     * (실측: 5,810,841 + 0 + 132,315 = 5,943,156 ≠ 합계 6,340,103).
     * ⇒ 산출세액부터는 합계만 표시한다.
     */
    const assetPenalty = (p.penaltyTax ?? 0) + (p.filingDelayedPenaltyTax ?? 0);
    // ⑨ 세율 — 자산별 실효세율(중과 포함). GB 파트 열은 산출세액과 같은 규칙으로 비운다.
    const assetRate = fmtRatePct(p.appliedRate);
    if (!isGbPartColumn && assetRate) setStr("taxRate", col, assetRate);
    // ③ 세율구분 코드 — 자산별. 엔진이 정한 호·표지(자산 echo `rateClause` 등)로 적는다 — 자산별 신고서(`breakdownToFilingResult`)도 같은 echo를 싣는다.
    //   파트별 세율(§104⑤) 자산은 파트 호 echo로 한 열 규칙(`FilingFormSplitRateCode.ts`) — 다건이 파트를 남기는 분기의 자산 단위 `rateClause`(건물 취득일 기준)를 쓰지 않는다.
    const assetCode = p.splitPartRateClauses
      ? splitPartTotalRateCode(p.splitPartRateClauses, { assetKind: a?.assetKind, transferDate: colTransferDate, hasCountedRight: !!p.surchargeHouseholdHasCountedRight })
      : resolveFilingRateCode({
      rateClause: p.rateClause,
      specialRateBasis: p.specialRateBasis,
      assetKind: a?.assetKind,
      appliedRate: p.appliedRate,
      transferDate: colTransferDate,
      nblSurchargeExcluded: p.nblSurchargeExcluded,
      nonBusinessLandShortTerm: p.nonBusinessLandShortTerm,
      surchargeShortTermClause: p.surchargeShortTermClause,
      surchargeReliefRate: p.surchargeReliefRate,
      surchargeHouseholdHasCountedRight: p.surchargeHouseholdHasCountedRight,
    });
    if (!isGbPartColumn && assetCode) setStr("rateCode", col, assetCode);
    if (!p.isExempt && p.incomeAfterOffset > 0) taxedAssetCodes.push(assetCode);
    if (isGbPartColumn) {
      setNum("calculatedTax", col, null);
      setNum("reductionTax", col, null);
      setNum("determinedTax", col, null);
      setNum("penaltyTax", col, null);
      setNum("totalDeterminedTax", col, null);
    } else {
      setNum("calculatedTax", col, p.refCalculatedTax);
      // 감면세액 ≤ 산출세액, «산출 − 감면 = 결정» 자기일관 (reductionAggregated 미cap 표시 정정).
      setNum("reductionTax", col, Math.max(0, p.refCalculatedTax - p.refDeterminedTax));
      setNum("determinedTax", col, p.refDeterminedTax);
      setNum("penaltyTax", col, assetPenalty);
      setNum("totalDeterminedTax", col, p.refDeterminedTax + assetPenalty);
    }

    // shortTermNote — 부수토지 일체과세 등 특수 세율 주석. 자산 열에 개별 저장.
    if (p.shortTermNote) {
      taxNotes[col] = p.shortTermNote;
    }
    if (p.splitDetail) {
      const basisNotes = summarizeSplitGain(p.splitDetail).parts.flatMap((part) => {
        const basis = splitAcqBasisView(part);
        const incidental = splitPartIncidentalNote(p.splitDetail!, part);
        return [
          ...(basis && !part.swapApplied ? [`${splitAcqBasisFormula(basis)} (${basis.legalBasis})`] : []),
          ...(incidental ? [incidental] : []),
        ];
      });
      if (basisNotes.length > 0) acqNotes[col] = basisNotes.join(" / ");
    }
    // 일반건물 파트 열 — 취득가액에 들어 있는 상속·증여 부대비용(3차 C-1 · 상세명세서·PDF와 같은 leaf)
    const gbIncidental = gbPartIncidentalNote(p);
    if (gbIncidental) acqNotes[col] = [acqNotes[col], gbIncidental].filter(Boolean).join(" / ");
    // 의제취득일 전 매수 영 §176조의2④ — 실제 취득일·①② 채택(V-6). 칸 값은 그대로다.
    const preDeemed = preDeemedDetailOfCard(col, p.preDeemedPurchaseDetail, aggregated);
    if (preDeemed) {
      acqDateNotes[col] = preDeemedAcqDateNote(preDeemed);
      acqNotes[col] = [acqNotes[col], preDeemedAcqPriceNote(preDeemed)].filter(Boolean).join(" / ");
    }

    // 부표1 ⑯ 장기보유특별공제 코드 · ㉑ 감면종류·감면율 — 단건과 같은 해석 함수(`filing-form-codes.ts`). 단정 불가면 칸을 비운다.
    // GB 파트 열은 ㉑을 내지 않는다(감면은 자산 단위로 배분돼 파트별 값이 없다 — 세액 행과 같은 규칙).
    const assetLthdCode = resolveBreakdownLthdFilingCode(p);
    if (assetLthdCode) setStr("lthdCode", col, assetLthdCode);
    const assetReductionKind = isGbPartColumn ? undefined : resolveBreakdownReductionKind(p);
    if (assetReductionKind) setStr("reductionKind", col, assetReductionKind);

    // 농어촌특별세·지방세 — 합산-only
    setNum("ruralSurtax", col, null);
    setNum("localCalculatedTax", col, null);
    setNum("localReduction", col, null);
    setNum("localDeterminedTax", col, null);

    // 기납부·차감납부 (§111③ 예정신고 정산) — 신고서 단위 개념, 자산별 null
    setNum("priorPaidTax", col, null);
    setNum("deductedPayable", col, null);
    setNum("priorPaidLocalTax", col, null);
    setNum("deductedLocalPayable", col, null);

    // 합계 누적
    sumTransferPrice += p.transferPrice;
    sumAcqPrice += displayAcq;
    sumExpenses += displayExp;
    sumTransferGain += transferGain;
    sumTaxableGain += taxableGainOfAsset;
    sumExemptGain += exemptGainOfAsset;
    sumLtDeduction += longTermDed;
    sumLtHolding += split.holdingAmount;
    sumLtResidence += split.residenceAmount;
  }

  // 합계 열
  setNum("transferPrice", "total", sumTransferPrice);
  setNum("acquisitionPrice", "total", sumAcqPrice);
  setNum("expenses", "total", sumExpenses);
  setNum("transferGain", "total", sumTransferGain);
  setNum("exemptGain", "total", sumExemptGain);
  setNum("taxableGain", "total", sumTaxableGain);
  setNum("ltDeduction", "total", sumLtDeduction);
  setNum("ltHoldingPart", "total", sumLtHolding);
  setNum("ltResidencePart", "total", sumLtResidence);
  // 합계도 자산 칸과 **같은 축(통산 전)** — `totalIncomeAfterOffset`은 통산 후라 소멸 차손이 있으면
  // 칸의 합과 갈린다(`양도소득금액 + 통산 + 소멸 = 통산 후`이 가로로 성립해야 한다).
  // §155⑳ 부분과세 자산 칸은 비과세 양도소득금액 차감 전이라 그 몫을 함께 더한다(자산 칸 합 = 합계 · R-c06-04).
  setNum(
    "incomeAmount",
    "total",
    properties.reduce((sum, p) => sum + p.income, 0) + sumNontaxableIncome,
  );
  setNum("lossOffset", "total", sumLossOffset);
  setNum("lossExpired", "total", sumLossExpired);
  setNum("nontaxableIncome", "total", sumNontaxableIncome);
  setNum("reductionTargetIncome", "total", sumReductionEligibleIncome(properties));
  setNum(
    "reductionTargetIncome2",
    "total",
    properties.reduce((s, p) => s + (p.incomeDeductionReducible ?? 0), 0),
  );
  setNum(
    "incomeAmountAfter",
    "total",
    properties.reduce((s, p) => s + Math.max(0, p.incomeAfterOffset - (p.incomeDeductionReducible ?? 0)), 0),
  );
  // 기신고 양도소득금액 (§103) — 가장 늦은 신고일(확정신고분)보다 신고일이 빠른 자산들의 양도소득금액 합산.
  //   신고일 = form.filingDate(입력값) → 없으면 statutoryFilingDeadline(법정신고기한, 양도일 파생) fallback.
  //   bundled(propertyFormMap 미주입)은 filingDates 전부 "" → maxFiling "" → priorIncome 0 (회귀 0).
  const priorFilingDates = properties.map((p) => {
    const f = aggregate.propertyFormMap?.get(p.propertyId);
    return f?.filingDate || f?.statutoryFilingDeadline || "";
  });
  // 신고일 필터는 기납부세액(§111③)과 단일 출처 공유 — computeAutoPriorPaid와 대칭.
  const priorIdx = new Set(selectPriorFiledIndices(priorFilingDates));
  let priorReportedIncome = 0;
  properties.forEach((p, i) => {
    if (priorIdx.has(i)) priorReportedIncome += p.income;
  });
  setNum("priorIncomeAmount", "total", priorReportedIncome);
  setNum("basicDeduction", "total", aggregated.basicDeduction);
  setNum("taxBase", "total", aggregated.taxBase);
  /**
   * ⑨ 세율 · ③ 세율구분 코드 (합계 열) — 합산 과세표준에 실제로 적용된 세율이 하나일 때만 적는다(상세명세서 산식과 같은 판정).
   * 세율군이 둘 이상이거나 호별 합계면 비운다(「0%」·평균값으로 찍지 않는다).
   * 코드는 소득이 남은 자산의 코드가 모두 같을 때만 — 일반건물 파트 열은 코드 칸을 비워 두지만 합계 판정에는 그 코드를 쓴다.
   */
  const totalRate = fmtRatePct(aggregateSingleRate(aggregated));
  if (totalRate) {
    setStr("taxRate", "total", totalRate);
    const [code, ...rest] = taxedAssetCodes;
    if (code && rest.every((c) => c === code)) setStr("rateCode", "total", code);
  }
  setNum("calculatedTax", "total", aggregated.calculatedTax);
  /*
   * 자산별 세액 칸은 자산 단독 누진 참고값(`refCalculatedTax`)이라 합이 합계와 다르다 — 값은 바꾸지 않는다(위 ❌역안분).
   * 종전의 「(참고)」 칸 표기·표 아래 안내(2026-11-09 결정 a)는 열 구조 설명이라 신고서에서 뺐다(2026-12-18 사용자 요청 —
   * 신고서 양식은 항목명·금액만). 상세명세서는 「산출세액(참고)」 표기를 그대로 쓴다.
   */
  setNum("reductionTax", "total", aggregated.reductionAmount);
  setNum("determinedTax", "total", aggregated.determinedTax);
  setNum("penaltyTax", "total", aggregated.penaltyTax);
  // 증여자 신축·증축 §114조의2 — 가산세가 붙은 카드의 근거를 합계 칸 각주로 밝힌다(새 수를 만들지 않는다 · 단건 신고서 `donorBuiltPenaltyFilingNote` 와 같은 문장).
  const donorNotes = gbResultDonorBuiltEchoes(properties, aggregated.donorBuiltPenalty, aggregated.donorBuiltPenaltyByAsset).flatMap(({ label, echo }) => {
    const note = donorBuiltPenaltyFilingNote(echo);
    return note ? [`[${label}] ${note}`] : [];
  });
  // 일체 주택 본인 신축 §114조의2(건물분) — 자산(카드)별 echo 를 같은 합계 칸 각주에 잇는다(Q-12 PR-3).
  const selfNotes = selfBuiltResultEchoes(properties).flatMap(({ label, echo }) => {
    const note = selfBuiltPenaltyFilingNote(echo);
    return note ? [`[${label}] ${note}`] : [];
  });
  const penaltyNotes = [...donorNotes, ...selfNotes];
  const penaltyRoseNotes: Record<string, string> = penaltyNotes.length > 0 ? { total: penaltyNotes.join(" / ") } : {};
  setNum("totalDeterminedTax", "total", aggregated.determinedTax + aggregated.penaltyTax);
  /**
   * 농어촌특별세 — 엔진 2-pass 산정값(`transfer-tax-aggregate.ts`)을 그대로 싣는다.
   *
   * 종전에는 `0` 리터럴이라, 일괄(bundled) + 소득금액차감 감면(§99의3 등) 케이스에서
   * 실제 부과되는 농특세가 서식에서 통째로 사라졌다(엔진 `totalTax`에는 합산돼 있어
   * 같은 화면의 총 납부세액과 그 금액만큼 어긋났다). 단건 `FilingFormTableHelpers.ts`가
   * `incomeDeductionRuralSurtax(result)`를 싣는 것과 같은 층위다.
   *
   * 자산 열은 위 루프에서 `null`(합산-only) — 농특세는 감면 전후 산출세액 차액의 20%라
   * 자산별로 나누어지지 않는다.
   */
  setNum("ruralSurtax", "total", aggregated.ruralSurtax ?? 0);
  // 농특세 납부계산서 ㉒ 소득세 감면세액 — 집계 엔진 echo(과세 대상 감면세액 합 · 합 × 20% = 농특세일 때만). 신고서 단위라 합계 열에만.
  if (aggregated.ruralSurtaxReductionBase !== undefined) setNum("ruralReductionBase", "total", aggregated.ruralSurtaxReductionBase);
  // NH-38 — 농특세 미납분 납부지연가산세(엔진 합계 · totalTax에 포함). 0이면 행을 내지 않는다.
  if ((aggregated.ruralSurtaxDelayedPenalty ?? 0) > 0)
    setNum("ruralSurtaxPenalty", "total", aggregated.ruralSurtaxDelayedPenalty ?? 0);
  /**
   * 지방소득세 산출세액 — 엔진 값을 그대로 싣는다(재계산 금지).
   * 종전에는 `aggregated.penaltyTax`로 base를 재현했는데 그 필드는 **국기법 신고불성실·
   * 납부지연분까지 합한 총액**이라(`transfer-aggregate.types.ts` 주석) 엔진이 실제로 쓴
   * base(`buildingPenaltyTax`)보다 커졌고, 「산출세액 > 결정세액 · 감면 0」 모순이 나왔다.
   */
  const localRows = localTaxRowsOf(aggregated);
  setNum("localCalculatedTax", "total", localRows.calculated);
  setNum("localReduction", "total", localRows.reduction);
  setNum("localDeterminedTax", "total", localRows.determined);
  // 기납부·차감납부 (§111③ 예정신고 정산) — 합계 열만. MultiTransferTaxSummaryCard와 동일 엔진 필드(절대값).
  setNum("priorPaidTax", "total", aggregated.priorPaidTax);
  /**
   * 🔴 「차감납부할세액(환급세액)」은 **부호 있는 한 칸**이다 (Q27 · 별지 제84호서식).
   *
   * 종전에는 `settlementAdditionalPayable`만 실었는데 그 필드는 `max(0, …)`로 clamp된다 —
   * 기납부세액이 결정세액을 넘으면 **환급액이 표에서 통째로 사라졌다**. 표만 인쇄한 서식에는
   * 환급이 있다는 사실 자체가 남지 않는다.
   *
   * 서식 원형이 한 칸이므로 행을 늘리지 않고 부호로 표현한다(음수 = 환급).
   * 두 필드 중 하나는 항상 0이라 뺄셈이 곧 부호 있는 정산액이다.
   */
  setNum(
    "deductedPayable",
    "total",
    aggregated.settlementAdditionalPayable - aggregated.settlementRefund,
  );
  setNum("priorPaidLocalTax", "total", aggregated.priorPaidLocalTax);
  // 지방소득세도 같은 규약 — 엔진이 국세와 대칭으로 `settlementLocalRefund`를 싣는다.
  setNum(
    "deductedLocalPayable",
    "total",
    aggregated.settlementLocalPayable - (aggregated.settlementLocalRefund ?? 0),
  );

  const acqDateRowLabel = acquisitionDateLabel
    ? `취득일자 ${acquisitionDateLabel}`
    : "취득일자";
  const rowOrder: Array<[string, string, Partial<RowDef>?]> = [
    ["transferDate", "양도일자"],
    ["acquisitionDate", acqDateRowLabel, Object.keys(acqDateNotes).length > 0 ? { notes: acqDateNotes } : undefined],
    ["holdingPeriod", "보유기간", Object.keys(holdingNotes).length > 0 ? { notes: holdingNotes } : undefined],
    ["moveOut", "퇴거일"],
    ["moveIn", "입주일"],
    ["residencePeriod", "거주기간", { separatorAfter: true, ...(Object.keys(residenceNotes).length > 0 ? { notes: residenceNotes } : {}) }],
    ["transferPrice", "양도가액"],
    ["acquisitionPrice", "취득가액", Object.keys(acqNotes).length > 0 ? { notes: acqNotes } : undefined],
    ["expenses", "필요경비", { separatorAfter: true }],
    ["transferGain", "전체 양도차익"],
    ["exemptGain", "비과세 양도차익"],
    ["taxableGain", "과세대상 양도차익", { separatorAfter: true }],
    ["ltDeduction", "장기보유특별공제"],
    ["ltHoldingPart", " 보유 기간분 장특", { indent: true }],
    ["ltResidencePart", " 거주 기간분 장특", { indent: true, separatorAfter: !hasAnyValue(v, "lthdCode") }],
    ...(hasAnyValue(v, "lthdCode") ? ([["lthdCode", FILING_CODE_ROW_LABEL.lthdCode, { separatorAfter: true }]] as Array<[string, string, Partial<RowDef>]>) : []),
    ["incomeAmount", "양도소득금액"],
    ...(hasLossOffsetRow
      ? ([["lossOffset", "양도차손 통산"]] as Array<[string, string]>)
      : []),
    ...(hasLossExpiredRow
      ? ([["lossExpired", "통산되지 못한 차손 소멸 (이월 불가)"]] as Array<[string, string]>)
      : []),
    ["nontaxableIncome", "비과세 양도소득금액", { indent: true }],
    ["reductionTargetIncome", "세액감면대상금액"],
    ["reductionTargetIncome2", "소득금액 감면대상"],
    ...(hasAnyValue(v, "reductionKind") ? ([["reductionKind", FILING_CODE_ROW_LABEL.reductionKind]] as Array<[string, string]>) : []),
    ["incomeAmountAfter", "감면후 소득금액"],
    ["priorIncomeAmount", "기신고 양도소득금액"],
    ["basicDeduction", "기본공제", { separatorAfter: true }],
    ["taxBase", "과세표준", { highlight: true }],
    // ⚠️ 이 rowOrder는 `FilingFormTableRowDefs.ts`의 단건 rowOrder와 **별도 정의**다 —
    //    행을 추가할 때 양쪽을 함께 고쳐야 한다. 신고서 정본(별지 제84호서식)의
    //    ⑧과세표준 → ⑨세율 → ⑩산출세액 순서를 따른다.
    ["rateCode", "세율구분 코드"],
    ["taxRate", "세율"],
    [
      "calculatedTax",
      "산출세액",
      Object.keys(taxNotes).length > 0 ? { notes: taxNotes } : undefined,
    ],
    ["reductionTax", "감면세액"],
    ["determinedTax", "결정세액", { highlight: true }],
    // 신축 가산세 산식은 상세명세서 가산세 항목에 같은 문장이 있다(`DetailedStatementLateStages.ts`).
    ["penaltyTax", "가산세액", Object.keys(penaltyRoseNotes).length > 0 ? { roseNotes: penaltyRoseNotes, notesInStatement: { roseNotes: ["total"] } } : undefined],
    ["totalDeterminedTax", "총결정세액", { highlight: true }],
    ["priorPaidTax", "기납부세액 (예정신고)"],
    ["deductedPayable", "차감납부할세액(환급세액)", { highlight: true, separatorAfter: true }],
    ["ruralSurtax", "농어촌특별세"],
    ...(hasAnyValue(v, "ruralReductionBase") ? ([["ruralReductionBase", FILING_CODE_ROW_LABEL.ruralReductionBase, { indent: true }]] as Array<[string, string, Partial<RowDef>]>) : []),
    ...(ruralPenaltyRow(v) ? [ruralPenaltyRow(v)!] : []),
    ["localCalculatedTax", "지방소득세 산출세액"],
    ["localReduction", "지방세 감면세액"],
    ["localDeterminedTax", "지방세 결정세액", { highlight: true }],
    ["priorPaidLocalTax", "기납부세액 (지방, 예정신고)"],
    ["deductedLocalPayable", "차감납부할 지방소득세(환급세액)", { highlight: true }],
  ];

  return rowOrder.map(([key, label, opts]) => ({
    label,
    values: v[key] ?? {},
    ...(opts ?? {}),
  }));
}
