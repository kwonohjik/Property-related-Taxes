/**
 * 신고서 양식 — 토지·건물 2열(split-2col) 채우기. `FilingFormTableHelpers.ts`에서 분리(800줄 정책).
 */
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { SplitPartResult } from "@/lib/tax-engine/types/transfer-split-gain.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { summarizeSplitGain } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitCauseLabel } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitHouseBasisRateNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitRateBasisDateTitle, splitRateBasisNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitAcqBasisFormula } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitAcqBasisView } from "@/lib/tax-engine/transfer-tax-split-display";
import type { splitCarryoverView } from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import { nonPurchaseOwnerSplit } from "@/lib/calc/transfer-land-part-cause";
import { splitPartIncidentalNote } from "./split-acq-text";
import { splitRateHoldingNote } from "@/components/calc/results/transfer/split-acq-text";
import { fillSplitResidenceCells } from "./FilingFormTableSplitResidence";
import { fillSplitCarryoverCells } from "./FilingFormTableSplitCarryover";
import { splitTwoColFinancials, splitNonBusinessLandNotes } from "./FilingFormTableFinancials";
import { hasRentalSplitColumns, rentalSplitTwoColFinancials } from "./FilingFormTableRentalSplit";
import { fmtDate } from "./FilingFormTableDateHelpers";
import { fmtPeriod } from "./FilingFormTableDateHelpers";
import { holdingPeriodFromDates } from "./FilingFormTableDateHelpers";
import { splitLtDeduction } from "./FilingFormTableDateHelpers";
import type { ColumnKey } from "./FilingFormTableTypes";

type SplitDetail = NonNullable<TransferTaxResult["splitDetail"]>;
type SetNum = (rowKey: string, col: ColumnKey, n: number | null) => void;
type SetText = (rowKey: string, col: ColumnKey, s: string) => void;

/** 양도일·취득일·보유기간·거주기간 칸과 금액 칸(양도가액 ~ 양도소득금액) */
export function fillSplitTwoColData({ result, sp, primary, transferDate, acquisitionDate, residenceMonthsTotal, splitCarryover, isRH, spNb, setNum, setStr, setRoseNote, setStatementRoseNote }: {
  result: TransferTaxResult;
  sp: SplitDetail;
  primary: AssetForm | undefined;
  transferDate: string;
  acquisitionDate: string;
  residenceMonthsTotal: number;
  splitCarryover: ReturnType<typeof splitCarryoverView>;
  isRH: boolean;
  spNb: SplitDetail["nonBusinessLandPart"];
  setNum: SetNum;
  setStr: SetText;
  setRoseNote: SetText;
  setStatementRoseNote: SetText;
}): void {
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
  // 부수토지 제외(나중 취득 · 증축으로 늘어난 부수토지)는 토지·건물의 과세비율이 서로 다르다 — 균일 비율 대신 엔진 파트 값을 싣는다.
  const landExcluded = !isRH && (sp.laterLandExemptExcluded === true || sp.extensionLandPart !== undefined);
  splitTwoColFinancials(sp.land, sp.building, taxableRatio, setNum, spNb, taxableTotal, landExcluded);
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

/** 합계 열 취득가액·필요경비와 파트별 취득가액 각주 */
export function fillSplitTwoColTotals({ sp, setNum, setRoseNote, setStatementRoseNote }: {
  sp: SplitDetail;
  setNum: SetNum;
  setRoseNote: SetText;
  setStatementRoseNote: SetText;
}): void {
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
}

/** 장특 보유 기간분·거주 기간분 행 */
export function fillSplitTwoColLthdParts({ sp, result, isRH, spNb, residenceMs, useTable2, transferDate, setNum }: {
  sp: SplitDetail;
  result: TransferTaxResult;
  isRH: boolean;
  spNb: SplitDetail["nonBusinessLandPart"];
  residenceMs: number;
  useTable2: boolean;
  transferDate: string;
  setNum: SetNum;
}): void {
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
}
