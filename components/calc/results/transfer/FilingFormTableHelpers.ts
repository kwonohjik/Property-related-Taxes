/**
 * FilingFormTable 순수 계산 헬퍼 — 800줄 분리 정책 준수.
 *
 * Props 타입, RowDef/Column 타입, buildRows, 재무 열 채우기 함수를 포함.
 * FilingFormTable.tsx는 이 파일에서 import 후 JSX만 담당.
 *
 * 재개발 분기 행 생성은 FilingFormTableRedevRows.ts 에 분리.
 */

import { localTaxRowsOf } from "@/components/calc/results/transfer/local-income-tax-display";
import { donorBuiltPenaltyFilingNote, resultDonorBuiltEcho } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import { splitPartIncidentalNote } from "./split-acq-text";
import { resultSelfBuiltEchoes, selfBuiltPenaltyFilingNote } from "@/lib/tax-engine/transfer-tax-self-built-display";
import { lumpDeductionNote } from "./lump-deduction-note";
import { parcelLumpDeductionNote } from "./lump-deduction-note";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { relatedPartyPriceViews } from "@/lib/tax-engine/related-party-price-display";
import { buyerPaidTaxBasis, buyerPaidTaxFormula, saleDisplayPrice } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { separateAcqFilingNotes } from "@/components/calc/results/mixed-use/mixed-use-separate-acq-text";
import { mixedIncidentalFilingNotes } from "@/components/calc/results/mixed-use/mixed-use-incidental-text";

/** 같은 열의 각주는 「 / 」로 잇는다 — 겸용 별개 취득 파트 각주 + 상속·증여 부대비용 각주(3차 C-2). 둘 다 없으면 undefined. */
function mergeNotes(a: Partial<Record<string, string>> | undefined, b: Partial<Record<string, string>>): Record<string, string> | undefined {
  const out: Record<string, string> = { ...(a as Record<string, string> | undefined) };
  for (const [k, v] of Object.entries(b)) if (v) out[k] = out[k] ? `${out[k]} / ${v}` : v;
  return Object.keys(out).length > 0 ? out : undefined;
}
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { capExInAcquisitionColumnOfResult } from "@/components/calc/results/transfer/exempt-gross-gain";
import { summarizeSplitGain } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitCauseLabel } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitHouseBasisRateNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitRateBasisDateTitle, splitRateBasisNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitAcqBasisFormula } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitRateHoldingNote } from "@/components/calc/results/transfer/split-acq-text";
import { splitAcqBasisView } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitCarryoverView } from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import {
  resolveLthdSplit,
  isTable2Applied,
  table2Fallback,
} from "@/components/calc/results/transfer/lthd-split-display";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { nonPurchaseOwnerSplit } from "@/lib/calc/transfer-land-part-cause";
import { fillSplitResidenceCells } from "./FilingFormTableSplitResidence";
import { fillMixedHousingResidenceCells } from "./FilingFormTableSplitResidence";
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import type { SplitPartResult } from "@/lib/tax-engine/types/transfer-split-gain.types";


// ── Props · 행/열 타입 — FilingFormTableTypes.ts로 분리(800줄 정책). 기존 import 경로 유지를 위해 re-export.
import type { AggregateMeta, ColumnKey, RowDef } from "./FilingFormTableTypes";
export type { AggregateMeta, FilingFormTableProps, ColumnKey, Column, RowDef } from "./FilingFormTableTypes";

// ── 분할 모드 판정 ─────────────────────────────────────────────

export type ColumnMode =
  | "fourpart"
  | "mixed-4col"
  | "split-2col"
  | "single"
  | "aggregate"
  | "redev-4split"
  | "redev-right-pay"
  | "redev-right-receive"
  | "redev-right-land-pay";

// 열 구성 판정은 `FilingFormTableColumns.ts`로 분리했다(800줄 정책). 기존 import 경로 유지를
// 위해 여기서 re-export한다.
export { deriveColumns } from "./FilingFormTableColumns";

// ── 날짜·기간 포맷 · 카드 취득일 · 장특 재안분 — FilingFormTableDateHelpers.ts로 분리(800줄 정책). 기존 import 경로 유지를 위해 re-export.
import {
  holdingMonthsFromDates,
  fmtDate,
  fmtPeriod,
  holdingPeriodFromDates,
  getAcqDateForCard,
  splitLtDeduction,
} from "./FilingFormTableDateHelpers";
export { holdingMonthsFromDates, fmtDate, fmtPeriod, holdingPeriodFromDates, getAcqDateForCard, splitLtDeduction };

// ── 행 정의 생성 ───────────────────────────────────────────────

import { fourPartFinancials, fourPartLthdSplitRows, splitTwoColFinancials, splitNonBusinessLandNotes } from "./FilingFormTableFinancials";
import { hasRentalSplitColumns, rentalSplitTwoColFinancials } from "./FilingFormTableRentalSplit";
import { fillSplitRateCodeCells, splitPartColumnsOf } from "./FilingFormSplitRateCode";
import { fillSplitCarryoverCells } from "./FilingFormTableSplitCarryover";
import { buildAggregateRows } from "./FilingFormTableAggregateHelpers";
import { displayAcquisitionDateOf } from "./FilingFormTableDateHelpers";
import { fillRedev4SplitBranchData, fillRedevRightPayBranchData, fillRedevRightReceiveBranchData, fillRedevRightLandPayBranchData } from "./FilingFormTableRedevRows";
import { buildRowsFromOrder, fmtRatePct } from "./FilingFormTableRowDefs";
import { resolveFilingRateCode } from "./filing-rate-code";
import { fillMixedRateCodeCells } from "./FilingFormMixedRateCode";
import { LTHD_FILING_CODE } from "./filing-form-codes";
import { resolveLthdFilingCode } from "./filing-form-codes";
import { partUnsold982Codes } from "./filing-form-codes";
import { resolveFilingReductionKind } from "./filing-form-codes";
import { resolveRuralSurtaxReductionBase } from "./filing-form-codes";
import {
  reductionEligibleIncome,
  incomeDeductionReducible,
  resolveRuralSurtax,
} from "./reduction-eligible-income";
import { reductionPartWiseOf } from "@/lib/tax-engine/reduction-part-wise";
import { resolveReceiveOnlyDisplay } from "./receive-only-display";
import { resolveBgSingleDisplay, resolveBgCarryoverSingleDisplay, bgSwapAcquisitionNote } from "./DetailedStatementBgFormulas";
import { mixedBgFilingNotes } from "./DetailedStatementBgMixedFormulas";
import { redevFilingTotals } from "./redev-acquisition-inverse";
import { redevInverseTransferPrice } from "@/lib/tax-engine/burdened-gift-totals";
import { surchargeHouseholdHasCountedRight } from "@/lib/tax-engine/transfer-tax-rate-clause";
import { appliedFormTotalTransferExpense } from "@/lib/calc/transfer-expense-in-scope";
import { preDeemedAcqDateNote, preDeemedAcqPriceNote } from "./pre-deemed-purchase-filing-note";
import { spouseResidenceNote, spouseResidenceOf } from "./spouse-residence-display";
export { fmtCell } from "./FilingFormTableRowDefs";

/** 자산의 소유 지분(1.0 = 단독) — 신고서 표·명세서가 양도가액을 지분분으로 표시할 때 같은 값을 쓴다 */
export function ownershipRatioOfAsset(primary: AssetForm | undefined): number {
  const ownNum = parseFloat(primary?.ownershipNumerator || "100");
  const ownDen = parseFloat(primary?.ownershipDenominator || "100");
  return isFinite(ownNum) && isFinite(ownDen) && ownDen > 0 && ownNum > 0 ? Math.min(ownNum / ownDen, 1.0) : 1.0;
}

export function buildRows(
  result: TransferTaxResult,
  mode: ColumnMode,
  formData?: TransferFormData,
  asset?: AssetForm,
  transferPriceOverride?: number,
  acquisitionDateLabel?: string,
  acquisitionDateOverride?: string,
  aggregate?: AggregateMeta,
): RowDef[] {
  // 다자산 합산 모드 — 별도 빌더 위임. 합계 열은 aggregated, 자산 열은 properties[]로 채움.
  if (mode === "aggregate" && aggregate) {
    return buildAggregateRows(result, aggregate, formData, acquisitionDateLabel);
  }

  const primary = asset ?? formData?.assets[0];
  // 파트 이월과세(P2 C) — 수증자 취득일 = 증여 등기접수일(자산 카드에 취득일 칸이 없다). 파트 열은 아래에서 파트별 기산일로 덮는다.
  //   토지만 이월과세(P3 A)는 건물을 매수·신축했으므로 자산 취득일은 건물 취득일 그대로다(`buildingGifted`).
  const splitCarryover = mode === "split-2col" ? splitCarryoverView(result.splitDetail) : undefined;
  const acquisitionDate =
    acquisitionDateOverride && acquisitionDateOverride !== ""
      ? acquisitionDateOverride
      : (splitCarryover?.buildingGifted ? splitCarryover.giftRegistryDate : undefined) || displayAcquisitionDateOf(primary);

  // 양도가액 표시 — 지분 모드(자산 1건 + ratio < 1.0) 방어적 처리:
  //   form.contractTotalPrice는 100% 기준값이므로, 자산이 지분이라면 × ratio 적용해서 본 자산의 지분분 표시.
  //   F4-1 검증으로 본 케이스는 차단되지만, 단독 모드(ratio=1.0)는 무영향이므로 안전한 방어 코드로 유지.
  // 매수자 부담세액 합산·특수관계인 가격 조정(소득세법 §96③)이 적용됐으면 그 뒤의 양도가액을 쓴다 — 폼의 거래대가가 아니다.
  // 취득가액 칸은 아래에서 「양도가액 − 양도차익 − 필요경비」로 역산하므로 이 값이 맞으면 조정된 취득가액(영 §163⑩)도 맞게 나온다.
  const rawTotalPrice =
    transferPriceOverride ??
    saleDisplayPrice(
      result,
      parseAmount(formData?.contractTotalPrice || primary?.actualSalePrice || "0"),
    );
  const ownRatio = ownershipRatioOfAsset(primary);
  // receiveOnly(사례 46) — 신고단위 양도가액·양도일은 청산금 분 단독이다(집행기준 100-166-10).
  // ④ API 변환(`transfer-tax-api.ts:332`·`:341`)과 같은 규칙을 ⑦ 표시에 적용한다.
  // 미발동이면 fallback을 그대로 돌려주므로 아래 지분 안분 분기가 종전대로 살아 있다.
  const receiveOnly = resolveReceiveOnlyDisplay(
    result,
    transferPriceOverride === undefined && ownRatio < 1.0
      ? applyRatio(rawTotalPrice, ownRatio)
      : rawTotalPrice,
    formData?.transferDate ?? "",
  );
  const transferDate = receiveOnly.transferDate;
  const totalTransferPrice = receiveOnly.transferPrice;
  const rawExpenses = Number(primary?.directExpenses || 0);
  const totalExpenses =
    transferPriceOverride === undefined && ownRatio < 1.0
      ? applyRatio(rawExpenses, ownRatio)
      : rawExpenses;

  const mu = result.mixedUseDetail;
  const sp = result.splitDetail;
  const isRH = result.rentalHousingExceptionDetail?.applied === true;
  // 배율 초과 부수토지(비사업용 토지) 파트 — 있으면 split-2col 열이 균일 비율이 아니라 엔진 echo를 읽는다(초과분은 토지 열에 합산).
  // §155⑳ 특례(`isRH`)는 합계 행의 의미(과세대상 양도차익 = 전체 양도차익)가 달라 이 경로 밖이다 — 종전 표시 그대로.
  const spNb = mode === "split-2col" && !isRH ? sp?.nonBusinessLandPart : undefined;
  // 단건 부담부증여(이월과세 단건 포함): 양도가액·취득가액·필요경비는 §159 슬롯 echo다(`contractTotalPrice`는 빈 칸이 정상 — 역산하면 「-」·음수).
  const bgSingle = resolveBgSingleDisplay(result) ?? resolveBgCarryoverSingleDisplay(result);

  // 입주일 없는 구간(신규 자산 기본값의 빈 구간)은 거주 사실이 없다 — 퇴거일 칸에 양도일을 찍지 않는다.
  const periods = primary?.residenceInputMode === "interval" ? (primary.residencePeriods ?? []).filter((p) => p.moveInDate) : [];
  const firstMoveIn = periods.length > 0 ? periods[0].moveInDate : "";
  const lastMoveOut = periods.length > 0
    ? (periods[periods.length - 1].moveOutDate || transferDate)
    : "";

  const v: Record<string, Record<ColumnKey, number | string | null>> = {};
  const roseNotesMap: Record<string, Record<ColumnKey, string>> = {};

  function setNum(rowKey: string, col: ColumnKey, n: number | null) {
    if (!v[rowKey]) v[rowKey] = {};
    v[rowKey][col] = n;
  }
  function setStr(rowKey: string, col: ColumnKey, s: string) {
    if (!v[rowKey]) v[rowKey] = {};
    v[rowKey][col] = s;
  }
  function setRoseNote(rowKey: string, col: ColumnKey, note: string) {
    if (!roseNotesMap[rowKey]) roseNotesMap[rowKey] = {};
    roseNotesMap[rowKey][col] = note;
  }
  /**
   * 상세명세서 본문이 같은 헬퍼로 이미 적는 주석 — 신고서 격자에서 빠진 주석을 모으는 「신고서 항목 주석」 그룹에
   * 다시 싣지 않는다(`filing-annotations.ts` · 계획서 `filing-form-annotation-cleanup.plan.md` 3-2 「삭제만」).
   */
  const roseInStatement: Record<string, ColumnKey[]> = {};
  function setStatementRoseNote(rowKey: string, col: ColumnKey, note: string) {
    setRoseNote(rowKey, col, note);
    (roseInStatement[rowKey] ??= []).push(col);
  }

  setStr("transferDate", "total", fmtDate(transferDate));
  setStr("acquisitionDate", "total", fmtDate(acquisitionDate));
  setStr("holdingPeriod", "total", holdingPeriodFromDates(acquisitionDate, transferDate));

  const spouseResidence = spouseResidenceOf(result);
  const residenceMonthsTotal = spouseResidence?.months ?? (() => {
    // interval 모드는 구간이 0개여도 0개월이다 — 숨은 개월 칸은 읽지 않는다(`deriveResidencePeriodMonths`와 같은 규칙, S12-2).
    if (primary?.residenceInputMode === "interval") {
      // 의제취득일 전 취득 주택 — 1985.1.1. 전 거주는 빼고 센다(④ `clampResidenceToHousingPeriod`와 같은 기준일 · 입주일 행은 실제 날짜 그대로)
      const deemed = preDeemedResidenceStart(primary);
      return periods.reduce((sum, p) => {
        const end = p.moveOutDate || transferDate;
        const from = deemed && p.moveInDate < deemed ? deemed : p.moveInDate;
        return sum + residenceIntervalMonths(from, end); // §154⑥ 초일 산입(입력 경로와 같은 leaf)
      }, 0);
    }
    return parseInt(primary?.residencePeriodMonthsAsset || formData?.residencePeriodMonths || "0") || 0;
  })();
  setStr("moveOut", "total", lastMoveOut ? fmtDate(lastMoveOut) : "-");
  setStr("moveIn", "total", firstMoveIn ? fmtDate(firstMoveIn) : "-");
  setStr("residencePeriod", "total", fmtPeriod(residenceMonthsTotal));
  if (spouseResidence) setRoseNote("residencePeriod", "total", spouseResidenceNote(spouseResidence));

  // ── 재개발/재건축 분할 모드 (시행령 §166) — FilingFormTableRedevRows.ts 위임 ──
  const isRedevMode = mode === "redev-4split" || mode === "redev-right-pay" || mode === "redev-right-receive" || mode === "redev-right-land-pay";
  /**
   * 환산취득가 표시 소스 — `usedEstimatedAcquisition` 플래그에만 의존하지 않는다.
   *
   * 🔴 상업용건물 「소득세법 시행령」 제164조 제6항은 엔진이 환산 결과를 **실가처럼 주입**하고
   * `useEstimatedAcquisition:false`로 내린다(`transfer-tax-commercial-step.ts:119~151` — 설계상 의도).
   * 그 플래그로 표시 분기를 가르면 상가가 **실가 분기로 떨어져** 취득가액을
   * 역산(`양도가액 − 양도차익 − 필요경비`)하게 된다. 양도차익이 0이면 역산은 필연적으로
   * `취득가액 = 양도가액`을 내놓아 환산이 수행됐는지조차 화면에서 알 수 없다
   * (2026-08-04 실사례: 최초고시 ㎡당 고시가 10배 오입력 → 사용자가 엔진 결함으로 오인).
   *
   * ⚠️ 「소득세법」 제97조 제2항 제2호 단서 swap 시에는 환산취득가를 **차감하지 않으므로**
   *    (같은 파일 :153) 취득가액 칸에 환산취득가를 쓰면 「양도가 − 취득가 − 경비 = 양도차익」
   *    자기정합이 깨진다 → swap이면 종전 역산을 유지한다(현행 동작 보존).
   */
  const cbDetail = result.commercialBuildingValuationDetail;
  /**
   * §97③ 감가상각비 — 엔진이 취득가액에서 **실제로 공제한** 금액(swap이면 비어 있다). 환산 취득가액 echo
   * (`estimatedBase`·상가 환산 총액)는 공제 **전** 값이라 취득가액 칸에는 공제 후 값을 싣는다 —
   * 실가 분기는 아래 역산이 이미 공제 후 값이다.
   */
  const depreciation = result.swapApplied ? 0 : (result.depreciationAmount ?? 0);
  const estimatedDisplay: { base: number; deduction: number } | null = result.swapApplied
    ? null
    : result.usedEstimatedAcquisition && result.estimatedBase !== undefined
      ? { base: result.estimatedBase - depreciation, deduction: result.estimatedDeduction ?? 0 }
      : cbDetail
        ? { base: cbDetail.estimatedAcquisitionTotal - depreciation, deduction: cbDetail.estimatedDeductionTotal }
        : null;

  if (isRedevMode && result.redevelopmentDetail) {
    if (mode === "redev-right-land-pay") {
      fillRedevRightLandPayBranchData(result.redevelopmentDetail, setNum, setStr, setRoseNote);
    } else if (mode === "redev-right-pay") {
      fillRedevRightPayBranchData(result.redevelopmentDetail, setNum, setStr, setRoseNote);
    } else if (mode === "redev-right-receive") {
      fillRedevRightReceiveBranchData(result.redevelopmentDetail, setNum, setStr, setRoseNote);
    } else {
      fillRedev4SplitBranchData(result.redevelopmentDetail, setNum, setStr, setRoseNote);
    }
    // 승계조합원 추계 — 원조합원은 재개발 상세 카드가 같은 사실을 알린다(사용자 결정 2026-12-25 Q-3 a).
    const succNotDeducted = result.redevelopmentDetail.successorMemberDetail?.notDeductedExpense ?? 0;
    if (succNotDeducted > 0) setRoseNote("expenses", "total", lumpDeductionNote(succNotDeducted));
    // 합계 열은 아래 공용 매핑에서 result.* 필드로 채워짐
  } else if ((mode === "fourpart" || mode === "mixed-4col") && mu) {
    const hp = mu.housingPart;
    const cp = mu.commercialPart;
    setStr("transferDate", "housingLand", fmtDate(transferDate));
    setStr("transferDate", "housingBuilding", fmtDate(transferDate));
    setStr("transferDate", "commercialLand", fmtDate(transferDate));
    setStr("transferDate", "commercialBuilding", fmtDate(transferDate));
    // 토지/건물 취득일 분리 표시 — 토지 열=토지 취득일, 건물 열=건물 취득일.
    // 건물 취득일 = 기존 acquisitionDate 변수(override 반영, total 열과 정합).
    // 토지 취득일 = primary.landAcquisitionDate || acquisitionDate (API transfer-tax-api.ts:147 미러 — single-source).
    const landAcqDate = primary?.landAcquisitionDate || acquisitionDate;
    setStr("acquisitionDate", "housingLand", fmtDate(landAcqDate));
    setStr("acquisitionDate", "housingBuilding", fmtDate(acquisitionDate));
    setStr("acquisitionDate", "commercialLand", fmtDate(landAcqDate));
    setStr("acquisitionDate", "commercialBuilding", fmtDate(acquisitionDate));
    const landHold = holdingPeriodFromDates(landAcqDate, transferDate);
    const buildingHold = holdingPeriodFromDates(acquisitionDate, transferDate);
    setStr("holdingPeriod", "housingLand", landHold);
    setStr("holdingPeriod", "housingBuilding", buildingHold);
    setStr("holdingPeriod", "commercialLand", landHold);
    setStr("holdingPeriod", "commercialBuilding", buildingHold);
    setStr("moveOut", "housingLand", lastMoveOut ? fmtDate(lastMoveOut) : "-");
    setStr("moveOut", "housingBuilding", lastMoveOut ? fmtDate(lastMoveOut) : "-");
    setStr("moveIn", "housingLand", firstMoveIn ? fmtDate(firstMoveIn) : "-");
    setStr("moveIn", "housingBuilding", firstMoveIn ? fmtDate(firstMoveIn) : "-");
    // 토지를 건물보다 나중에 취득했으면 토지 열은 토지 보유기간 중 거주 연수(엔진 echo) — 그 밖에는 두 열이 같은 본인 거주다.
    if (!fillMixedHousingResidenceCells(hp, residenceMonthsTotal, setStr, setRoseNote)) {
      setStr("residencePeriod", "housingLand", fmtPeriod(residenceMonthsTotal));
      setStr("residencePeriod", "housingBuilding", fmtPeriod(residenceMonthsTotal));
    }
    const taxableSplit = fourPartFinancials(hp, cp, mu.nonBusinessLandPart, setNum);
    fillMixedRateCodeCells(mu, transferDate, setStr, taxableSplit); // ③ 열별 세율구분 코드(엔진 파트 호 echo · 열별 과세분 구성)
    // 겸용 × 부담부증여 — 양도 없는 쪽 열의 양도가액 칸에 사유를 단다(0원 양도가 아니라 양도 자체가 없다).
    if (mu.burdenedGift) mixedBgFilingNotes(mu.burdenedGift, setStatementRoseNote);
  } else if (mode === "split-2col" && sp) {
    setStr("transferDate", "land", fmtDate(transferDate));
    setStr("transferDate", "building", fmtDate(transferDate));
    // 토지·건물 취득일은 상이할 수 있다(별개취득) — 열별 자기 취득일 표시 (:477 4열 모드와 동일 규약).
    // 토지·건물 취득원인이 다르면(D1-3) 토지 열은 엔진 echo(엔진이 실제로 쓴 토지 상속개시일·증여일)를 쓴다.
    // 원인이 같으면 종전대로 폼 — 이월과세 증여자 취득일 override(`acquisitionDate`)가 토지 열에도 그대로 이어지게 한다.
    // 매매 외 소유자 분리(상속·증여·신축·이월과세)는 토지 취득일 칸이 없고 취득시기가 하나다 — 남은 폼 값 대신 그 날짜(④가 보내는 값 · 이월과세는 위 증여자 취득일 override).
    const spLandAcqDate =
      (summarizeSplitGain(sp).mixedCause ? sp.land.acquisitionDate : undefined) ??
      ((primary && !nonPurchaseOwnerSplit(primary) ? primary.landAcquisitionDate : "") || acquisitionDate);
    setStr("acquisitionDate", "land", fmtDate(spLandAcqDate));
    setStr("acquisitionDate", "building", fmtDate(acquisitionDate));
    // 보유기간은 일자 차이(월 단위 절사)로 산정한다. 엔진 holdingYears는 만-연수 정수라
    // 보유 1년 미만이면 `0 × 12 = 0` → fmtPeriod가 "-"를 반환해 건물 열이 비어 보였다.
    // 합계 열(:439)·4열 모드(:482)와 동일 소스.
    const spLandHold = holdingPeriodFromDates(spLandAcqDate, transferDate);
    const spBuildingHold = holdingPeriodFromDates(acquisitionDate, transferDate);
    // 일자가 없는 호출 경로(formData 미전달)에서는 종전대로 엔진 만-연수로 폴백.
    setStr("holdingPeriod", "land", spLandHold !== "-" ? spLandHold : fmtPeriod(Math.round(sp.land.holdingYears * 12)));
    setStr("holdingPeriod", "building", spBuildingHold !== "-" ? spBuildingHold : fmtPeriod(Math.round(sp.building.holdingYears * 12)));
    // 4289 — 건물 증여 전 같은 세대 거주를 더한 토지 파트의 거주기간별 공제율 산정 연수(건물과 다를 때만)
    fillSplitResidenceCells(sp, residenceMonthsTotal, setStr, setRoseNote);
    // 과세비율 분모는 본인 소유 파트의 gain만 — building_only인데 land.gain을 포함하면
    // 분자(result.taxableGain=건물분)와 불일치해 토지·건물 셀이 모두 오염됨.
    const ownedGain =
      (sp.selfOwns === "building_only" ? 0 : sp.land.gain) +
      (sp.selfOwns === "land_only" ? 0 : sp.building.gain);
    const taxableRatio = ownedGain > 0 ? result.taxableGain / ownedGain : 1;
    // §155⑳ 특례 결과(파트 echo가 채워진 분리 취득)는 합계 열 의미가 달라 별도 echo 경로다 — 균일 비율을 곱하면 `result.taxableGain`(장특 차감 후)에서 파트 장특을 또 빼 음수가 된다.
    // 잔액 흡수는 두 파트를 모두 소유할 때만 — 한 파트만 소유하면 합계 열이 그 파트 하나라 열 합과 같은 정의가 아니다.
    const taxableTotal = (sp.selfOwns ?? "both") === "both" ? result.taxableGain : undefined;
    splitTwoColFinancials(sp.land, sp.building, taxableRatio, setNum, spNb, taxableTotal);
    if (isRH && hasRentalSplitColumns(sp, result.rentalHousingExceptionDetail)) {
      // 양도가·취득가·필요경비·양도차익 행은 위 공통 값을 그대로 쓰고, 과세·장특·소득금액 계열만 특례 의미로 덮어쓴다.
      rentalSplitTwoColFinancials(sp, result.rentalHousingExceptionDetail!, setNum, setRoseNote);
    }
    if (spNb) {
      for (const [rowKey, note] of Object.entries(splitNonBusinessLandNotes(sp.land, spNb))) setRoseNote(rowKey, "land", note);
    }
    // 세율 기산일(§104②)은 서식 행이 없다 — 원인이 다를 때만 취득일 칸 각주로 밝힌다(D1-3).
    const spSummary = summarizeSplitGain(sp);
    // 파트 이월과세(§97의2①) — 파트별 기산일·취득가액 분해·증여세 상당액 안분 (P2 C, 별도 파일)
    if (splitCarryover) fillSplitCarryoverCells(splitCarryover, transferDate, spSummary.mixedCause, setStr, setRoseNote);
    // 구주택 멸실·신축 통산(해석 (5)) — 원인이 같아 아래 각주가 없을 때도 토지 세율 판정 보유기간의 근거(두 구간·합산 개월)를 밝힌다.
    // 주택부수토지로서의 보유기간으로 토지 단기세율 구간이 바뀐 경우도 같은 자리(통산과 배타).
    const rebuildNote = splitRateHoldingNote(sp) ?? splitHouseBasisRateNote(sp);
    if (rebuildNote) setStatementRoseNote("acquisitionDate", "land", rebuildNote);
    if (spSummary.mixedCause) {
      for (const k of ["land", "building"] as const) {
        const cause = splitCauseLabel(sp[k].acquisitionCause!);
        // 세율 판정 기산일은 엔진이 파트별로 판정했을 때만 — 자산 단위 세율이면 원인만 밝힌다.
        if (!spSummary.rateBasisShown || !sp[k].appliedRateBasisDate) {
          setStatementRoseNote("acquisitionDate", k, cause);
          continue;
        }
        const note = splitRateBasisNote(sp[k], sp.building.acquisitionCause);
        setStatementRoseNote("acquisitionDate", k, `${cause} · ${splitRateBasisDateTitle(sp[k], "세율 판정 기산일")} ${sp[k].appliedRateBasisDate}${note ? ` (${note})` : ""}`);
      }
    }
  }

  // 겸용 × 부담부증여 — 화면에 폼 계약금액 칸이 없어(양도가액 = 양도로 보는 채무액 · 소령 §159①2호) `totalTransferPrice`가 0이라 합계 열만 «-»였다.
  // 4열에 표시한 값의 합으로 채운다 — 합계 열 항등식이 4열과 같은 값으로 성립한다(계획서 `mixed-use-4col-separate-acq-bg-carryover.plan.md` Q-2 a).
  const mixedBgTransferPrice = mu?.burdenedGift
    ? mu.housingPart.landTransferPrice + mu.housingPart.buildingTransferPrice + mu.commercialPart.landTransferPrice + mu.commercialPart.buildingTransferPrice
    : undefined;
  setNum("transferPrice", "total", (bgSingle?.transferPrice ?? mixedBgTransferPrice ?? totalTransferPrice) || null);
  if (isRedevMode && result.redevelopmentDetail) {
    const r = result.redevelopmentDetail;
    // ★ 재개발/재건축 합계 취득가액 — 역산 규칙 (memory: feedback_redev_filing_form_acquisition_inverse)
    //   합계 취득가액 = 합계 양도가 − 합계 필요경비 − 합계 양도차익
    //   자기일관성(양도가 = 취득가 + 필요경비 + 차익) 자동 보장.
    //   전 분기 공통 적용 — redev-right-pay/receive/land-pay/4split/승계조합원.
    //   사례 37 검산: 520M − 103M − 217M = 200M (환산취득가 = §166③ 결과).
    //   조립까지 계산명세서·사이드바와 **공용 leaf**를 쓴다 — 종전엔 세 곳이 각각 조립해
    //   양도가액 인자가 갈릴 수 있었다(`redev-acquisition-inverse.ts` 주석 참조).
    // 부담부증여 §166 자산(원조합원 입주권 등)은 §159 양도가액이 역산 인자다 — 폼 계약금액(부담부증여 화면에 칸 없음 = 0)이면
    // 합계 취득가액이 −400,000,000이 됐다(계획서 `docs/00-pm/burdened-gift-display-acquisition.plan.md` D3).
    const t = redevFilingTotals(r, redevInverseTransferPrice(result, totalTransferPrice || 0));
    // 청산금 수령 동시신고는 신고 단위가 **두 개의 양도**라 합계 양도가액이 폼값 + 청산금이다.
    setNum("transferPrice", "total", t.transferPrice || null);
    setNum("acquisitionPrice", "total", t.acquisition);
    // 필요경비 합계는 redev 분기 합으로 이미 설정됨 — 덮어쓰기 금지.
  } else if ((mode === "fourpart" || mode === "mixed-4col") && mu) {
    const hp = mu.housingPart;
    const cp = mu.commercialPart;
    // 취득가액 합계 = 4분할 취득가 합 (= hp/cp.estimatedAcquisitionPrice 합과 동일: land+building=est).
    setNum("acquisitionPrice", "total", hp.landAcqPrice + hp.buildingAcqPrice + cp.landAcqPrice + cp.buildingAcqPrice);
    setNum("expenses", "total", hp.landAppraisalDed + hp.buildingAppraisalDed + cp.landAppraisalDed + cp.buildingAppraisalDed);
  } else if (mode === "split-2col" && sp) {
    // 합계 열 — 엔진 leaf `summarizeSplitGain`(소유 파트의 **차감된** 취득가 합 · 직접경비 + 개산공제 합). 명세서·카드·step 문구와
    // 한 정의다 — §97②2호 단서 swap 파트는 취득가액 0 + 필요경비 = 직접경비라 항등식이 성립한다(H-7).
    const ss = summarizeSplitGain(sp);
    if (sp.selfOwns === "building_only" || sp.selfOwns === "land_only") {
      // 본인이 소유한 파트만 신고 대상 — 합계도 소유 파트 단독 (자기정합 + line 613 override).
      setNum("transferPrice", "total", ss.transferPrice || null);
    }
    // both면 양도가액은 지분 반영 totalTransferPrice(613)를 유지한다.
    setNum("acquisitionPrice", "total", ss.acquisitionDeducted);
    setNum("expenses", "total", ss.necessaryExpense);
    for (const part of ss.parts) {
      // D1-4·D2-4 — 취득가액 칸 값은 이미 채택값이다. 비교한 두 값을 각주로 밝힌다(영 §163⑨ 단서 1호·2호 — echo `rule`).
      const basis = splitAcqBasisView(part);
      // 취득가액 칸이 부대비용을 포함하면 그 사실도 같은 각주에 잇는다(영 §89①3호 · 리뷰 M-1).
      const acqNote = [
        basis && !part.swapApplied ? `${splitAcqBasisFormula(basis)} (${basis.legalBasis})` : undefined,
        sp ? splitPartIncidentalNote(sp, part) : undefined,
      ].filter(Boolean).join(" / ");
      if (acqNote) setStatementRoseNote("acquisitionPrice", part.key, acqNote);
      if (part.swapApplied) {
        setRoseNote(
          "acquisitionPrice",
          part.key,
          `${part.label}: 「소득세법」 §97②2호 단서 — 환산취득가액 ${part.acquisitionPrice.toLocaleString("ko-KR")}을 차감하지 않고 자본적지출·양도비를 필요경비로 적용`,
        );
      }
    }
  } else if (bgSingle) {
    setNum("acquisitionPrice", "total", bgSingle.acquisition || null);
    setNum("expenses", "total", bgSingle.expenses || null);
    const swapNote = bgSwapAcquisitionNote(bgSingle);
    if (swapNote) setStatementRoseNote("acquisitionPrice", "total", swapNote);
  } else if (estimatedDisplay !== null) {
    /**
     * 환산취득가 모드 — 엔진은 자본적지출·양도비를 **차감하지 않는다**. §97②2호 본문에서
     * 필요경비는 `필요경비개산공제`(§163⑥)로 갈음되기 때문이다.
     *
     * 🔴 종전에는 실가 모드와 같은 방식으로 자본적지출을 취득가액에 더하고 양도비를 필요경비에
     *   더했다. 엔진이 차감하지 않은 금액이라 **그 합만큼 네 행이 어긋났다** — 실측
     *   (양도 900,000,000 · 환산 300,000,000 · 개산공제 3,000,000 · 자본적지출 20,000,000 ·
     *   양도비 5,000,000): 900,000,000 − 320,000,000 − 8,000,000 = 572,000,000인데
     *   전체 양도차익 행은 597,000,000이었다(결과탭 코드리뷰 #069).
     *
     * ⇒ 두 칸은 엔진이 실제로 쓴 값만 담고, 입력했으나 차감되지 않은 금액은 **행 고지**로 알린다.
     *   (§97②2호 **단서** swap 시에는 `estimatedDisplay`가 null이라 여기 오지 않는다 — 실가 분기의
     *    기존 「미차감」 고지가 담당한다.)
     */
    const capExp = result.capitalExpenditureForDisplay ?? 0;
    setNum("acquisitionPrice", "total", estimatedDisplay.base > 0 ? estimatedDisplay.base : null);
    setNum("expenses", "total", estimatedDisplay.deduction > 0 ? estimatedDisplay.deduction : null);
    /**
     * 🔴 **양도비가 빠져 있었다** (2026-09-07 UI 리뷰).
     *
     * 종전 비교항은 `capExp`(자본적지출)와 `totalExpenses`뿐이었는데, 후자는 폼의 **legacy**
     * `directExpenses`다(`calc-wizard-asset.ts:178~182` — 신규 입력은 `capitalExpenditure`·
     * `transferExpense`로 **분리**된다). ⇒ 자본적지출 0 + **양도비만** 입력하면 두 항이 다 0이라
     * **고지 자체가 뜨지 않고**, 사용자는 입력한 양도비가 왜 세액에 반영되지 않는지 알 수 없었다.
     *
     * 지분 스케일은 `totalExpenses`와 **같은 규칙**을 쓴다(지분 모드에서 폼값은 물건 전체다).
     */
    // 총 양도비가 쓰이면 자산 양도비 칸은 꺼져 계산에 들어가지 않는다 — 「입력했는데 공제되지 않음」으로 세지 않는다(O-9).
    const assetTransferExpense = formData && appliedFormTotalTransferExpense(formData) > 0 ? 0 : Number(primary?.transferExpense || 0);
    const rawEntered = Number(primary?.capitalExpenditure || 0) + assetTransferExpense;
    const enteredExpenses =
      transferPriceOverride === undefined && ownRatio < 1.0
        ? applyRatio(rawEntered, ownRatio)
        : rawEntered;
    const notDeducted = Math.max(capExp, totalExpenses, enteredExpenses);
    if (notDeducted > 0) {
      setRoseNote(
        "expenses",
        "total",
        lumpDeductionNote(notDeducted),
      );
    }
  } else {
    // 실가 모드: 자본적지출은 필요경비 칸에 머문다 (§97① 2호 · 서식 부표3 ⑥→⑬ → 부표1 ⑭).
    // 예외(swap·이월과세 A)만 종전대로 취득가액 칸에 얹는다 — `capExInAcquisitionColumn` 참고.
    // 엔진 result.expenses는 capitalExpenditure + transferExpense 합산값. split 입력 케이스에서는 form의 legacy directExpenses 대신 사용.
    const capExShift = capExInAcquisitionColumnOfResult(result);
    const engineExpenses = result.expenses ?? 0;
    const totalEngineExpenses = engineExpenses > 0 ? engineExpenses : totalExpenses;
    // 비과세 자산은 transferGain=0 → exemptGrossGain echo로 취득가액 역산 (그렇지 않으면 취득가액=양도가액−경비로 왜곡).
    const effGainForAcq = result.isExempt ? (result.exemptGrossGain ?? 0) : result.transferGain;
    const engineAcqPrice = totalTransferPrice - effGainForAcq - totalEngineExpenses;
    const displayAcqPrice = engineAcqPrice + capExShift;
    const displayExpenses = Math.max(0, totalEngineExpenses - capExShift);
    setNum("acquisitionPrice", "total", displayAcqPrice > 0 ? displayAcqPrice : null);
    setNum("expenses", "total", displayExpenses || null);
    // 다필지의 환산 필지 — 위 환산 분기와 같은 고지(필지 echo).
    const parcelNote = parcelLumpDeductionNote(result.parcelDetails);
    if (parcelNote) setRoseNote("expenses", "total", parcelNote);
  }

  // §97③ 감가상각비 — 서식 부표3 ⑤ 계(= ①+③−④)가 부표1 ⑫ 취득가액으로 가므로 이 칸은 공제 후 값이다.
  // 한 칸뿐이라 공제 사실을 행 고지로 알린다(환산 본문의 「미차감」 고지와 같은 메커니즘).
  if (depreciation > 0) {
    setStatementRoseNote(
      "acquisitionPrice",
      "total",
      `감가상각비 ${depreciation.toLocaleString("ko-KR")}을 공제한 취득가액입니다 (소득세법 §97③ · 별지 제84호서식 부표3 ④)`,
    );
  }

  // §161 적용 분기 (장기임대주택 거주주택 비과세 특례) — 산식 순서:
  // 양도차익 → 장기보유공제 → §95① 양도소득금액 → §161① 안분 → 비과세/과세 분리
  // 비과세는 양도차익 단계가 아닌 양도소득금액 단계에서 분리하므로 비과세 양도차익=0,
  // 과세대상 양도차익=전체 양도차익으로 표기. (`isRH`는 위 `mu`·`sp` 옆에서 선언했다.)

  // redev 모드는 분기 합으로 이미 설정됨 — 덮어쓰지 않음.
  if (!isRedevMode) {
    // 비과세 자산은 transferGain=0 → exemptGrossGain echo 사용 (전체·비과세 양도차익 표시).
    const effGain = result.isExempt ? (result.exemptGrossGain ?? 0) : result.transferGain;
    setNum("transferGain", "total", effGain);
    // 비과세 자산의 양도차손은 비과세 양도차익도 음수 — 「전체 = 비과세 + 과세대상」을 유지한다(`assetExemptGain`과 같은 규칙).
    //   부분 비과세 차손(고가주택 기준금액 이하분 · 과세분이 gross보다 큰 배율 초과분 이익)도 0 바닥이 없다(R-c10-02).
    setNum("exemptGain", "total", isRH ? 0 : effGain - result.taxableGain);
    setNum("taxableGain", "total", isRH ? effGain : result.taxableGain);
    /**
     * 양도차손 고지 — 「소득세법」 §102②.
     *
     * 🔑 **`buildRows`의 aggregate 조기반환(:272) 뒤이므로 다건에는 닿지 않는다.**
     *   다건은 이미 합산 중이라 「합산하세요」가 모순이 된다. 단건·일반건물 일괄·겸용주택
     *   세 경로만 이 문구를 받는다(양도세 결과뷰는 4개 —
     *   memory `feedback_transfer_result_view_is_not_one`).
     */
    // 비과세 자산의 손실은 과세 대상 양도차손이 아니라 통산 안내를 붙이지 않는다 — gross가 음수로 오기 시작한 뒤 생긴 가드.
    if (effGain < 0 && !result.isExempt) {
      setRoseNote(
        "transferGain",
        "total",
        `양도차손 ${Math.abs(effGain).toLocaleString("ko-KR")}이 발생했습니다. 같은 과세연도에 양도한 다른 자산이 있으면 연간 합산에서 통산할 수 있습니다 (소득세법 §102②).`,
      );
    }
  }
  setNum("ltDeduction", "total", result.longTermHoldingDeduction);

  const holdingMs = holdingMonthsFromDates(acquisitionDate, transferDate);
  const residenceMs = residenceMonthsTotal;
  // §161 적용 + 표1(일반)인 경우 거주 기간분 개념 없음 — 보유 기간분에 전액 할당 (§161④)
  // appliedTable === "mixed"(B2) 또는 "table-2"(A2)는 기존 분할 로직 유지
  const isRHTable1Only = result.rentalHousingExceptionDetail?.applied === true
    && result.rentalHousingExceptionDetail.appliedTable === "table-1";
  /*
   * 표2 여부 — **엔진 신호 우선**. 종전 `residenceMs >= 24`는 UI 폼값만 보는 휴리스틱이라,
   * 표1로 계산된 자산에도 「거주 기간분」을 만들어내고 「표2 적용」이라 적었다(#067).
   */
  const useTable2 = mu
    ? mu.housingPart.longTermDeductionTable === 2
    : (isRHTable1Only ? false : isTable2Applied(result.steps, table2Fallback(result, residenceMs)));

  if ((mode === "fourpart" || mode === "mixed-4col") && mu) {
    // 엔진 파트 echo가 정본, 옛 결과는 종전 근사 — `FilingFormTableFinancials.ts` `fourPartLthdSplitRows`.
    fourPartLthdSplitRows(mu, holdingMs, residenceMs, useTable2, setNum, transferDate);
  } else if (mode === "split-2col" && sp) {
    // 보유분·거주분은 **엔진 echo가 정본**이다(E-1 — 파트별 정수 % 분해, 합 = 파트 공제액). 종전에는 파트 공제액을 여기서
    // `splitLtDeduction`(부동소수 율 재안분)으로 다시 쪼개 1원 어긋날 수 있었다. echo가 없는 구 이력은 종전대로 재안분한다.
    const lthdOfPart = (part: SplitPartResult) =>
      part.holdingDeductionAmount !== undefined && part.residenceDeductionAmount !== undefined
        ? { holdingAmount: part.holdingDeductionAmount, residenceAmount: part.residenceDeductionAmount }
        : splitLtDeduction(part.longTermDeduction, Math.round(part.holdingYears * 12), residenceMs, useTable2, transferDate);
    const landSplit = lthdOfPart(sp.land);
    const buildSplit = lthdOfPart(sp.building);
    // 배율 초과 부수토지분 장특은 표1 **보유분** 단독이다(거주분 없음) — 토지 열의 보유 기간분에 싣는다(합계 열 `sumSplitLthdAmounts`와 같은 규약).
    // §155⑳ 특례 결과의 초과분 장특도 같은 보유분 규약이다(`spNb`는 특례를 제외하므로 파트 echo가 채워진 특례만 별도로 읽는다).
    const nbLt = (spNb ?? (isRH && hasRentalSplitColumns(sp, result.rentalHousingExceptionDetail) ? sp.nonBusinessLandPart : undefined))?.longTermDeduction ?? 0;
    setNum("ltHoldingPart", "total", landSplit.holdingAmount + buildSplit.holdingAmount + nbLt);
    setNum("ltResidencePart", "total", landSplit.residenceAmount + buildSplit.residenceAmount);
    setNum("ltHoldingPart", "land", landSplit.holdingAmount + nbLt);
    setNum("ltResidencePart", "land", landSplit.residenceAmount);
    setNum("ltHoldingPart", "building", buildSplit.holdingAmount);
    setNum("ltResidencePart", "building", buildSplit.residenceAmount);
  } else if (isRedevMode) {
    // 분기별 lthdHoldingPart/lthdResidencePart 합으로 이미 정확하게 설정됨.
    // result.longTermHoldingDeduction 기반 재계산은 분기별 분리 정보를 잃으므로 덮어쓰지 않는다.
  } else {
    /*
     * 🔴 종전에는 여기서 `splitLtDeduction`으로 **다시 안분**했다. 엔진은 표2·§95⑤에서 정식
     *   sub-step(「보유 기간분 장특」·「거주 기간분 장특」)을 emit하는데 그것을 한 번도 읽지
     *   않아, 같은 화면의 상세명세서와 다른 금액이 나왔다 — 실측 보유분
     *   **448,000,000(여기) vs 224,000,000(엔진·명세서)**.
     *   §95⑤ 용도변경은 보유분이 「비주택 표1 + 주택 표2」 혼합이라 균일 4%/년 재안분으로는
     *   애초에 재현되지 않는다. 축 설명·단일 소스: `transfer/lthd-split-display.ts`.
     */
    const split = resolveLthdSplit(result.steps, {
      total: result.longTermHoldingDeduction,
      holdingMs,
      residenceMs,
      useTable2,
      transferDate,
    });
    setNum("ltHoldingPart", "total", split.holdingAmount);
    setNum("ltResidencePart", "total", split.residenceAmount);
  }

  // §161 적용 시: 양도소득금액(§95①) = 양도차익 − 장기보유공제 (전체 양도차익 기준)
  // 일반 케이스: 양도소득금액 = 과세대상 양도차익 − 장기보유공제 (기존 로직)
  const incomeAmount = isRH
    ? result.transferGain - result.longTermHoldingDeduction
    : result.taxableGain - result.longTermHoldingDeduction;
  setNum("incomeAmount", "total", incomeAmount);
  // §161 비과세 양도소득금액 — 양도소득금액 단계 차감 (§95①에서 안분)
  setNum("nontaxableIncome", "total", isRH ? (result.nontaxableGainAmount ?? 0) : 0);
  // ⑲ 세액감면대상금액 = 감면대상 양도소득금액 (§90① — 감면율 前). §77 계열 reducibleIncome은 감면율 곱값이라 부적합.
  // §90①의 B는 §95 양도소득금액 **안의** 감면대상 소득이다 — §161 경로는 위 `incomeAmount`가 비과세분 차감 전이므로
  //   과세대상 양도소득금액(엔진 `taxableGain` — 아래 「감면후 소득금액」과 같은 축)을 넘긴다. 일반 고가주택 경로·다건 ⑲와 같은 값이다.
  setNum(
    "reductionTargetIncome",
    "total",
    reductionEligibleIncome(
      result.reductionTypeApplied,
      isRH ? result.taxableGain : incomeAmount,
      result.reducibleIncome ?? 0,
      result.replacementLandDetail?.eligibleTransferIncome,
      result.eligibleIncomeAfterLoss,
      reductionPartWiseOf(result.reductionTypeApplied, result)?.eligibleIncome,
    ),
  );
  // 소득금액차감방식(§90②) 5년 안분 차감액 — §99의3·§99·§98의8·하이브리드 공용.
  // 산식: 양도소득금액 × (5년시점 공시가격 - 취득시 공시가격) / (양도시 공시가격 - 취득시 공시가격)
  const incomeDeductionAmount = incomeDeductionReducible(result);
  setNum("reductionTargetIncome2", "total", incomeDeductionAmount);
  // 감면후 소득금액 = 양도소득금액 − 소득금액 감면대상(⑳ §90② 소득금액차감방식)
  // §90①(세액감면방식·§77 등)은 소득금액 미차감 → ⑲(세액감면대상)은 빼지 않는다 (다건·상세명세서와 일치).
  // §161 (장기임대 거주주택 비과세) 케이스는 result.taxableGain이 이미 안분 후 값이므로 그 값에서 차감한다.
  //   §155⑳ 경로의 차감(§99·§99의3 NH-37 · §98 시리즈 US-43)은 엔진이 `taxableGain`(차감 전)에서 뺀다 — 빼지 않으면 과세표준 + 기본공제와 어긋난다.
  const incomeAmountAfter = isRH
    ? Math.max(0, result.taxableGain - incomeDeductionAmount)
    : Math.max(0, incomeAmount - incomeDeductionAmount);
  setNum("incomeAmountAfter", "total", incomeAmountAfter);
  // R-c06-05 — 소득금액 감면대상은 파트(열)별 귀속 echo가 없다. 차감이 있으면 파트 열 칸(차감 전 값)을 비우고 합계 열만 남긴다
  //   (열 합이 합계와 어긋나 「감면후」 열에 차감 전 값이 찍히던 것 · UI에서 새로 안분하지 않는다).
  const partCols = Object.keys(v.incomeAmountAfter ?? {}).filter((col) => col !== "total");
  if (incomeDeductionAmount > 0 && partCols.length > 0) {
    for (const col of partCols) {
      setNum("incomeAmountAfter", col, null);
      delete roseNotesMap.incomeAmountAfter?.[col];
    }
  }
  setNum("priorIncomeAmount", "total", 0);
  setNum("basicDeduction", "total", result.basicDeduction);
  setNum("taxBase", "total", result.taxBase);
  // ③ 세율구분 코드 · ⑨ 세율 — 실효세율(중과 포함). 단정 불가·0이면 「-」. 파트별 세율(§104⑤) 자산은 파트 호 echo로(`FilingFormSplitRateCode.ts`).
  const splitRc = result.splitPartRateClauses;
  if (splitRc) fillSplitRateCodeCells(splitRc, { assetKind: primary?.assetKind, transferDate, hasCountedRight: surchargeHouseholdHasCountedRight(result) }, setStr, mode === "split-2col" && sp ? splitPartColumnsOf(sp.selfOwns) : []);
  const rateCode = splitRc ? undefined : resolveFilingRateCode({
    rateClause: result.rateClause,
    specialRateBasis: result.specialRateBasis,
    assetKind: primary?.assetKind,
    transferDate,
    nblSurchargeExcluded: result.nblSurchargeExcluded,
    nonBusinessLandShortTerm: result.nonBusinessLandShortTerm,
    surchargeShortTermClause: result.surchargeShortTermClause,
    surchargeReliefRate: result.surchargeReliefRate,
    surchargeHouseholdHasCountedRight: surchargeHouseholdHasCountedRight(result),
  });
  if (rateCode) setStr("rateCode", "total", rateCode);
  const ratePct = fmtRatePct(result.appliedRate);
  if (ratePct) setStr("taxRate", "total", ratePct);
  setNum("calculatedTax", "total", result.calculatedTax);
  setNum("reductionTax", "total", result.reductionAmount);
  setNum("determinedTax", "total", result.determinedTax);
  /**
   * ㉘ 가산세액 — **두 축의 합**이다(「소득세법」 제92조 제3항 제3호).
   *   · `result.penaltyTax`      : 「소득세법」 제114조의2 환산가액적용가산세
   *   · `result.penaltyDetail`   : 「국세기본법」 제47조의2~제47조의4 신고불성실·납부지연
   *
   * 종전에는 §114조의2분만 실어, 같은 화면의 상세명세서(`DetailedStatementHelpers.ts`)·
   * 다건 신고서 표(`FilingFormTableAggregateHelpers.ts`)·상단 총납부세액 카드가 합산해 보여주는
   * 값과 이 표만 어긋났다. 「신고서 양식」은 단독 print leaf라 이 표만 인쇄하면 국기법
   * 가산세가 통째로 빠진 서식이 나온다.
   */
  const totalPenalty = result.penaltyTax + (result.penaltyDetail?.totalPenalty ?? 0);
  setNum("penaltyTax", "total", totalPenalty);
  // 이월과세 × 증여자 신축·증축 §114조의2 — 가산세가 붙었으면 칸 값을 설명하는 각주(새 수를 만들지 않는다)
  const donorNote = donorBuiltPenaltyFilingNote(resultDonorBuiltEcho(result));
  if (donorNote) setStatementRoseNote("penaltyTax", "total", donorNote);
  // 일체 주택 본인 신축 §114조의2 — base 가 건물분임을 같은 방식으로 밝힌다(echo 가 있을 때만 · 증여자 신축과 상호 배타)
  const selfNotes = resultSelfBuiltEchoes(result).flatMap(({ label, echo }) => {
    const note = selfBuiltPenaltyFilingNote(echo);
    return note ? [label ? `[${label}] ${note}` : note] : [];
  });
  if (!donorNote && selfNotes.length > 0) setStatementRoseNote("penaltyTax", "total", selfNotes.join(" / "));
  setNum("totalDeterminedTax", "total", result.determinedTax + totalPenalty);
  // Round 11 (2026-05-06): §99의3 등 감면 적용 시 농어촌특별세 (감면세액 × 20%, 농특세법 §3·§5)
  // 농특세는 **총액 echo가 정본**이다 — 종전 `incomeDeductionRuralSurtax`는 소득금액차감형
  // detail 11종만 훑어 §77·§77의2·§77의3·§97 계열이 통째로 빠졌다(`resolveRuralSurtax` 주석).
  setNum("ruralSurtax", "total", resolveRuralSurtax(result));
  // 부표1 ⑯ 장기보유특별공제 코드 · ㉑ 감면종류·감면율 · 농특세 납부계산서 ㉒ — 단일 소스 `filing-form-codes.ts`(별지 제84호서식 작성방법 원문). 단정 불가면 행을 내지 않는다.
  const lthdCode = resolveLthdFilingCode(result, !!(mu || sp || isRedevMode));
  // 겸용주택은 조특법 §97의3·§97의4·§98의2 특례가 주택부분에만 붙는다 — 상가 열은 표1이라 합계 열이 아니라 주택 두 열에 적는다(배제 03은 전체라 합계 열).
  if (lthdCode) for (const col of mu && lthdCode !== LTHD_FILING_CODE.excluded ? (["housingLand", "housingBuilding"] as const) : (["total"] as const)) setStr("lthdCode", col, lthdCode);
  // §98의2 공제율이 토지에만 쓰였거나 배율 초과분 표1이 섞인 결과 — 토지·건물 열의 코드가 다르다.
  const part982Codes = partUnsold982Codes(result);
  if (part982Codes?.land) setStr("lthdCode", mu ? "housingLand" : "land", part982Codes.land);
  if (part982Codes?.building) setStr("lthdCode", mu ? "housingBuilding" : "building", part982Codes.building);
  const reductionKind = resolveFilingReductionKind(result);
  if (reductionKind) setStr("reductionKind", "total", reductionKind);
  const ruralReductionBase = resolveRuralSurtaxReductionBase(result);
  if (ruralReductionBase !== undefined) setNum("ruralReductionBase", "total", ruralReductionBase);
  // NH-38 — 농특세 미납분 납부지연가산세(엔진 echo · totalTax에 포함). 0이면 행을 내지 않는다.
  if ((result.ruralSurtaxDelayedPenalty?.penalty ?? 0) > 0)
    setNum("ruralSurtaxPenalty", "total", result.ruralSurtaxDelayedPenalty?.penalty ?? 0);
  /**
   * 지방소득세 산출세액 — **다시 계산하지 않는다**.
   *
   * 지방세 감면세액(아래 `localReduction`)이 0 하드코딩이므로 「산출세액 ≡ 결정세액」이고,
   * 결정세액은 엔진 `localIncomeTax`가 정본이다. 종전에는 여기서 base를 재현했는데
   * 그 방식은 **어댑터 경유 result에서 조용히 틀렸다** — `result.penaltyTax` 슬롯이
   * 겸용(`mixedUseToFilingResult`)에서는 국기법분 그 자체이고, 건별
   * (`breakdownToFilingResult`)에서는 국기법분이 합산된 총액이기 때문이다.
   * 축 설명은 `local-income-tax-display.ts` 참조.
   */
  const localRows = localTaxRowsOf(result);
  setNum("localCalculatedTax", "total", localRows.calculated);
  setNum("localReduction", "total", localRows.reduction);
  setNum("localDeterminedTax", "total", localRows.determined);

  // 특수관계인 가격 조정(소득세법 §96③ · 영 §163⑩) — 칸 값은 조정 후 값이다. 거래대가·증여재산가액을 행 주석으로 밝힌다(계획서 Q-10 · 새 수를 만들지 않는다).
  for (const view of relatedPartyPriceViews(result.relatedPartyPriceAdjustment)) {
    if (!view.applied || !view.formula) continue;
    const key = view.side === "sale" ? "transferPrice" : "acquisitionPrice";
    const prev = roseNotesMap[key]?.total;
    setStatementRoseNote(key, "total", `${prev ? `${prev} / ` : ""}${view.formula} — ${view.law}`);
  }

  // 매수자 부담 양도소득세 합산 — 칸 값은 합산 양도가액이다. 매매대금·부담세액을 행 주석으로 밝힌다.
  const buyerPaid = result.buyerPaidTaxAddition;
  if (buyerPaid) setStatementRoseNote("transferPrice", "total", `${buyerPaidTaxFormula(buyerPaid)} — ${buyerPaidTaxBasis(buyerPaid)}`);

  // 단건 — shortTermNote 산출세액 행 주석 (부수토지 일체과세 등 특수 세율)
  const singleTaxNotes: Record<ColumnKey, string> | undefined =
    result.shortTermNote ? { total: result.shortTermNote } : undefined;

  const acqDateRowLabel = acquisitionDateLabel
    ? `취득일자 ${acquisitionDateLabel}`
    : "취득일자";

  // B1 — 겸용 별개 취득 파트 모델: 취득가액 행 열별 주석(엔진 echo 소비 — 재도출 금지)
  const preDeemed = result.preDeemedPurchaseDetail;
  const preDeemedCol = preDeemed?.part ?? "total";
  const acqNotes =
    mode === "fourpart" || mode === "mixed-4col"
      ? mergeNotes(separateAcqFilingNotes(mu), mixedIncidentalFilingNotes(mu))
      : preDeemed
        ? { [preDeemedCol]: preDeemedAcqPriceNote(preDeemed) }
        : undefined;
  // 산출세액 주석(shortTermNote)·취득가액 주석(겸용 별개 취득·의제취득일 전 매수)은 상세명세서 본문에 같은 문장이 있다
  // (`DetailedStatementLateStages.ts` 세율 항목 · `DetailedStatementAcqExpenseFormulas.ts` · `DetailedStatementHelpers.ts`).
  return buildRowsFromOrder(v, roseNotesMap, acqDateRowLabel, singleTaxNotes, acqNotes, preDeemed ? { [preDeemedCol]: preDeemedAcqDateNote(preDeemed) } : undefined, roseInStatement);
}
