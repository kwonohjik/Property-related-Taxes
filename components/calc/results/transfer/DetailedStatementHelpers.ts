/**
 * 계산결과 상세명세서 — 32 항목 매핑 헬퍼
 *
 * 신고서 양식 표(FilingFormTable)와 동일한 32 항목을 5~7 그룹으로 묶어
 * 각 항목별 산식·실제 변수값·법령을 노출.
 *
 * 정책 준수:
 *  - 엔진 변경 0 — 기존 result.steps[]·result 필드·PerPropertyBreakdown만 가공
 *  - 800줄 정책 — Helpers / Groups / Card 3파일 분할
 *  - 4단계(양도소득금액·비과세 양도소득금액·세액감면대상금액·소득금액 감면대상·감면후 소득금액·
 *    기신고 양도소득금액·기본공제) 행 생성은 `DetailedStatementIncomeItems.ts`
 *    (`setIncomeAndBasicDeductionItems`)로 이동 (793줄 → 800줄 정책 분리, 2026-11-08 · 동작 변경 없음).
 */

import { renameLthdText } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { redevLabelContext } from "./DetailedStatementRedevOverrides";
import { redevInverseTransferPrice } from "@/lib/tax-engine/burdened-gift-totals";
import { relatedPartyPriceViews } from "@/lib/tax-engine/related-party-price-display";
import { buyerPaidTaxBasis, buyerPaidTaxFormula, saleDisplayPrice } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { multiFormAssetOf } from "./multi-result-groups";
import type { ReactNode } from "react";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import {
  effectiveGrossGain,
  inverseAcquisitionForDisplay,
  capExInAcquisitionColumnOfResult,
  acquisitionColumnShiftOfProperty,
} from "@/components/calc/results/transfer/exempt-gross-gain";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { estimatedDeductionRate } from "@/lib/tax-engine/legal-codes";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { summarizeSplitGain } from "@/lib/tax-engine/transfer-tax-split-display";
import type { AggregateMeta } from "./FilingFormTableHelpers";
import { getAcqDateForCard, ownershipRatioOfAsset } from "./FilingFormTableHelpers";
import { assetOfProperty } from "./sale-split-unentered-notice";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { preDeemedAcqPriceNote, preDeemedDetailOfCard } from "./pre-deemed-purchase-filing-note";
import { gbCarryoverAcqDateOverride } from "./FilingFormTableDateHelpers";
import {
  buildGbTransferFormula,
  buildGbAcquisitionFormula,
  buildGbExpenseFormula,
  buildSubGainFormula,
  buildAcquisitionPriceFormula,
  buildNecessaryExpenseFormula,
  buildTaxableGainFormula,
  prorationFormulaAsFrac,
} from "./DetailedStatementFormulaBuilders";
import { appendLateStageItems } from "./DetailedStatementLateStages";
import { setLongTermDeductionItems } from "./DetailedStatementLthdItems";
import { setDateAndResidenceItems } from "./DetailedStatementDateItems";
import { setIncomeAndBasicDeductionItems } from "./DetailedStatementIncomeItems";

// 타입·그룹 정의는 DetailedStatementConfig.ts로 분리 (800줄 정책). 하위 호환 re-export.
// ⚠️ 자동 정리(eslint no-unused-vars)가 `PerAssetValue` 를 여기서 **두 번** 지웠다 —
//    `export type { … }` 는 「미사용」으로 보인다. 내 보호 규칙이 `export {` 만 봐서
//    타입 재export 를 놓쳤다([[feedback_800line_split_playbook]] · 소비처 2곳이 tsc 로 잡았다).
export type { PerAssetValue, StatementItem, GroupDef } from "./DetailedStatementConfig";
export { STATEMENT_GROUPS } from "./DetailedStatementConfig";
import type { StatementItem } from "./DetailedStatementConfig";
import { resolveReceiveOnlyDisplay } from "./receive-only-display";
import { allPropertiesReceiveOnly } from "./receive-only-display";
import { receiveOnlyTransferDateOf } from "./receive-only-display";
import {
  resolveBgSingleDisplay,
  resolveBgOwnerSplitDisplay,
  resolveBgCarryoverSingleDisplay,
  buildBgSingleAcquisitionFormula,
  buildBgSingleExpenseFormula,
} from "./DetailedStatementBgFormulas";
import {
  resolveBgMixedDisplay,
  buildBgMixedTransferFormula,
  buildBgMixedAcquisitionFormula,
  buildBgMixedExpenseFormula,
} from "./DetailedStatementBgMixedFormulas";
import { aggregateHeadingModes } from "./split-acq-text";
import { splitSaleApportionLines } from "@/lib/tax-engine/transfer-tax-split-display";
import { isOwnerSplitCarryoverA } from "./split-acq-text";
import { collectSaleSplitUnenteredNotices } from "./sale-split-unentered-notice";

// ── 헬퍼 ─────────────────────────────────────────────────────────

/**
 * 그 자산의 거주 개월수 — 구간 입력(`interval`)이면 구간 합, 아니면 직접 입력 월수.
 *
 * 자산별로 부를 수 있도록 함수로 뽑았다(종전에는 대표 자산 하나에 대해 인라인 IIFE였다).
 * 구간의 종료일이 비면 그 자산의 **양도일**로 마감한다 — 다건에서는 신고단위 양도일이 아니라
 * 그 양도건 자신의 양도일이어야 한다.
 */
export function residenceMonthsOfAsset(
  asset: AssetForm | undefined,
  transferDate: string,
): number {
  const ps = asset?.residenceInputMode === "interval" ? (asset.residencePeriods ?? []) : [];
  // interval 모드는 구간이 0개여도 0개월이다 — 숨은 개월 칸은 읽지 않는다(`deriveResidencePeriodMonths`와 같은 규칙, S12-2).
  if (asset?.residenceInputMode === "interval") {
    // 입력 경로(`sumResidenceMonths`)와 같은 §154⑥ 초일 산입 leaf — 결과 표시가 엔진 입력과 갈리지 않게.
    return ps.reduce(
      (sum, pp) => sum + residenceIntervalMonths(pp.moveInDate, pp.moveOutDate || transferDate),
      0,
    );
  }
  return parseInt(asset?.residencePeriodMonthsAsset || "0") || 0;
}

// 800줄 분리 — 양쪽이 함께 쓰는 두 헬퍼는 `DetailedStatementLeaf.ts`(순환 차단 leaf)로 이동.
import { findStepByLabel, buildPerAssetWithFormula } from "./DetailedStatementLeaf";
import { gbFormulaInputsOf } from "./DetailedStatementGbAsset";
import { burdenedGiftOfCard } from "./DetailedStatementGbFormulas";
import { purchasedPartPieceFormula } from "@/lib/tax-engine/transfer-tax-carryover-purchased-part-display";
import { carryoverPurchasedPartLine } from "@/lib/tax-engine/transfer-tax-carryover-purchased-part-display";
import { splitCarryoverDebtNotices } from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import { splitCarryoverView } from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import { nontaxableIncomeLabel } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";
import { filingExemptGainOf } from "./DetailedStatementRhPartialFormulas";
import { filingTaxableGainOf } from "./DetailedStatementRhPartialFormulas";
import { companionRightStatementText } from "./companion-right-exemption-facts";
import { spouseResidenceOf } from "./spouse-residence-display";
export { findStepByLabel, buildPerAssetWithFormula };


// ── 32 항목 빌더 ──────────────────────────────────────────────────

function appendCompanionRightText(formula: string, text: string | undefined): string {
  return text ? `${formula} · ${text}` : formula;
}

/**
 * 32 항목 → StatementItem 매핑 생성.
 *
 * 단건 모드: aggregate 미전달 → 합계 행만 채움 (perAsset 없음)
 * 다건 모드: aggregate.properties 사용 → 자산별 분해 추가
 */
function renameLthdItems(items: Map<string, StatementItem>): void {
  for (const item of items.values()) {
    item.label = renameLthdText(item.label);
    if (typeof item.formula === "string") item.formula = renameLthdText(item.formula);
    if (typeof item.note === "string") item.note = renameLthdText(item.note);
    if (item.perAsset) item.perAsset = item.perAsset.map((a) => (typeof a.formula === "string" ? { ...a, formula: renameLthdText(a.formula) } : a));
  }
}

export function buildStatementItems(
  result: TransferTaxResult,
  formData: TransferFormData | undefined,
  asset: AssetForm | undefined,
  aggregate: AggregateMeta | undefined,
  transferPriceOverride: number | undefined,
  acquisitionDateLabel?: string,
  acquisitionDateOverride?: string,
): Map<string, StatementItem> {
  const items = new Map<string, StatementItem>();
  // receiveOnly(사례 46) — 신고단위 양도가액·양도일은 청산금 분 단독이다(집행기준 100-166-10).
  // ④ API 변환(`transfer-tax-api.ts:332`·`:341`)과 같은 규칙을 ⑦ 표시에 적용한다.
  const receiveOnly = resolveReceiveOnlyDisplay(
    result,
    // 신고서 표와 같은 규칙 — 폼 계약금액은 100% 기준이라 지분 단건은 지분분으로 표시한다
    // 특수관계인 가격 조정(소득세법 §96③)이 적용됐으면 조정 후 양도가액 — 신고서 표와 같은 leaf
    transferPriceOverride ??
      saleDisplayPrice(
        result,
        applyRatio(parseAmount(formData?.contractTotalPrice), ownershipRatioOfAsset(asset ?? formData?.assets[0])),
      ),
    formData?.transferDate ?? "",
  );
  // 축 B 전 지분 단독 신고 — 합산 결과에는 §166 상세가 자산별로만 있다. 고시일은 전 지분이 같다(⑧·⑫).
  const transferDate =
    aggregate && !aggregate.propertyFormMap && allPropertiesReceiveOnly(aggregate.properties)
      ? receiveOnlyTransferDateOf(aggregate.properties[0], receiveOnly.transferDate)
      : receiveOnly.transferDate;
  const primary = asset ?? formData?.assets[0];
  const isAggregate = !!aggregate && aggregate.properties.length > 0;
  const properties = aggregate?.properties ?? [];

  /**
   * 다건(multi)에서 **그 양도건 자신의** 자산·양도일을 돌려준다.
   *
   * 🔴 종전에는 자산별 날짜를 전부 `primary`(1번 양도건의 자산 하나)로 조회했다.
   *   `getAcqDateForCard`는 «일반건물 자산 안의 파트 카드»를 가르는 함수라 일반건물이 아니면
   *   pid를 무시하고 그 자산의 취득일을 그대로 돌려준다 — 그래서 2019년 아파트와 2005년 토지를
   *   다건으로 신고하면 명세서의 두 자산 취득일이 **둘 다 2019년**이 됐다. 양도일자는 아예
   *   자산 축이 없어 1번 건의 값 하나뿐이었다. 같은 화면 신고서 양식은 `propertyFormMap`으로
   *   정확히 표시하고 있었다 (결과탭 코드리뷰 #054·#093).
   */
  const assetOf = (pid: string) => assetOfProperty(pid, formData, aggregate?.propertyFormMap) ?? primary;
  const transferDateOf = (pid: string) =>
    aggregate?.propertyFormMap?.get(pid)?.transferDate ??
    receiveOnlyTransferDateOf(aggregate?.properties.find((p) => p.propertyId === pid), transferDate);
  // 일반건물 부담부증여 × 이월과세 A 채택 — 당초 증여자 취득일(신고서 표와 같은 leaf).
  const acqDateOf = (pid: string) =>
    gbCarryoverAcqDateOverride(aggregate?.aggregated, pid) ?? getAcqDateForCard(assetOf(pid), pid);
  // 일반건물 일괄 모드(사례 31·33) — 자산별 산식 빌더에 전달할 분모/분자 변수.
  // 비-일반건물 모드에서는 undefined → formulaBuilder가 undefined 반환 → 산식 미표시.
  const gbDetail = result.generalBuildingValuationDetail;
  // 함께 양도 — 일반건물 자산별 상세(카드 접미사로 찾는다). 단건 슬롯이 있으면 그것이 우선한다.
  const gbOf = (p: (typeof properties)[number], fallbackTotal = 0) =>
    gbFormulaInputsOf(p, gbDetail, aggregate?.aggregated.generalBuildingDetailsByAsset, properties, formData, {
      totalTransferPrice: fallbackTotal,
      asset: primary,
    }, (pid) => multiFormAssetOf(aggregate?.propertyFormMap?.get(pid), pid));
  // 부담부증여 모드 — 자산별 §159 산식 빌더에 전달할 분모/분자 변수 (perAsset.{land,building}).
  // 비-부담부증여 모드에서는 undefined → 빌더가 일반건물·기본 분기로 진행.
  const burdenedGift = result.transferBurdenedGiftBreakdown;
  const bgOf = (pid: string) => burdenedGiftOfCard(pid, burdenedGift, aggregate?.aggregated.generalBuildingDetailsByAsset);

  // 단건 부담부증여: §159 슬롯 echo에서 읽는다(`contractTotalPrice`가 빈 칸이라 역산하면 음수).
  // 소유자 분리 부담부증여(증여한 파트만 §159)는 분리 열이 있어 `resolveBgSingleDisplay`가 비켜선다 — 증여한 파트의 슬롯 echo로 같은 산식을 그린다.
  const bgSingle = isAggregate ? undefined : (resolveBgSingleDisplay(result) ?? resolveBgOwnerSplitDisplay(result));
  // 이월과세 단건 부담부증여: 양도가액·취득가액·필요경비 줄도 §159 슬롯 echo에서 읽는다 — 폼 계약금액이 빈 칸이라 역산하면 양도가액 0 · 취득가액 음수였다
  // (계획서 `bg-single-carryover-statement-price-rows.plan.md` Q-1 a).
  const bgCarryoverSingle = isAggregate ? undefined : resolveBgCarryoverSingleDisplay(result);
  // 겸용 × 부담부증여 — 4부분 슬롯 합(단건 빌더는 겸용을 제외한다). 폼 `contractTotalPrice`는 빈 칸이라 역산하면 음수다.
  const bgMixed = isAggregate ? undefined : resolveBgMixedDisplay(result);
  // 양도가액 우선순위: 부담부증여 슬롯 > receiveOnly 보정 > override > result.steps의 amount > 0
  // 부담부증여 §166 자산(원조합원 입주권 등)은 `bgSingle`이 빠지므로(§166 분기가 따로 그린다) §159 양도가액을 여기서 준다 —
  // 폼 계약금액은 빈 칸이라 §166 역산 합계 취득가액이 −400,000,000이 됐다(신고서 표와 같은 leaf · 계획서 D3).
  const totalTransferPrice = bgSingle
    ? bgSingle.transferPrice
    : bgCarryoverSingle
    ? bgCarryoverSingle.transferPrice
    : bgMixed
    ? bgMixed.transferPrice
    : redevInverseTransferPrice(result, receiveOnly.transferPrice);

  // 배우자 이월과세를 적용했으면 증여 전 거주를 더한 값(엔진 echo) — 공제율과 같은 거주기간을 적는다.
  const spouseResidence = spouseResidenceOf(result);
  const residenceMs = spouseResidence?.months ?? residenceMonthsOfAsset(primary, transferDate);
  // ── 1단계: 일자·기간 (DetailedStatementDateItems.ts) ─────────────
  setDateAndResidenceItems(items, {
    preDeemed: isAggregate ? undefined : result.preDeemedPurchaseDetail,
    preDeemedOf: (p) => (aggregate ? preDeemedDetailOfCard(p.propertyId, p.preDeemedPurchaseDetail, aggregate.aggregated) : undefined),
    isAggregate,
    properties,
    primary,
    transferDate,
    residenceMs,
    priorResidenceMonths: spouseResidence?.priorMonths,
    acquisitionDateLabel,
    acquisitionDateOverride,
    transferDateOf,
    acqDateOf,
    splitDetail: result.splitDetail,
  });
  /**
   * 다건 모드에서 **그 양도건 자신의** 거주 개월수. 종전에는 자산별 장특 분할에도
   * 1번 자산의 거주 개월수를 그대로 썼다 — 거주 사실이 없는 토지·상가에까지 「거주 기간분」이
   * 배정되고, 반대 배치에서는 실제 거주한 자산의 거주분이 0으로 눌렸다.
   */
  const residenceMsOf = (pid: string) => {
    const p = properties.find((x) => x.propertyId === pid);
    return (p && spouseResidenceOf(p)?.months) ?? residenceMonthsOfAsset(assetOf(pid), transferDateOf(pid));
  };


  // ── 2단계: 양도차익 산정 ─────────────────────────────────────
  /**
   * 토지·건물 별개 취득(split) 정본 합 — 엔진 leaf `summarizeSplitGain`(신고서·카드·step 문구와 한 정의).
   *
   * 🔴 종전에는 아래 역산(`양도가액 − 양도차익 − result.expenses`)이었다. split의 `result.expenses`는 직접경비 합뿐이라
   *   개산공제가 **취득가액 칸으로** 들어가고 필요경비는 0이 됐다(6조합 중 5조합 — 실측 2026-10-07). 분기 신호는
   *   `usedEstimatedAcquisition`(항상 false)이 아니라 응답에 실재하는 `splitDetail`이다.
   * 위계: 겸용(B1 echo — 별도 산식)·이월과세 시나리오 A(증여자 취득가액 승계)가 우선한다 — 산식 빌더와 같은 순서.
   * 단 소유자 분리(토지만·건물만)는 이월과세 A여도 분리 합을 쓴다 — 양도한 것이 본인 파트뿐이라 자산 전체 A 값(양도가액 12억 · 역산 취득가액
   * 660,000,000)은 신고서 분리 2열(7.2억 · 1.8억)과 어긋난다(계획서 `carryover-owner-split-display-gift-tax.plan.md` V-4 · Q-1 (a)).
   */
  const splitSummary =
    !isAggregate &&
    result.splitDetail &&
    !result.mixedUseDetail &&
    (result.carryoverTaxationDetail?.adoptedScenario !== "A" || isOwnerSplitCarryoverA(result))
      ? summarizeSplitGain(result.splitDetail)
      : undefined;
  /**
   * 소유자 분리(토지만·건물만) 단건의 신고 단위 양도가액 — **소유 파트의 양도가 합**이다. `totalTransferPrice`는 폼의 일괄 총액이라
   * 비소유 파트분이 섞인다. 신고서(`FilingFormTableHelpers` split-2col 합계 열)와 같은 정의·같은 leaf를 읽는다 —
   * 두 카드가 같은 결과에 양도가액을 다르게 적으면(900,000,000 vs 675,000,000) 검증이 안 된다.
   * `selfOwns = both`는 지분 반영 `totalTransferPrice`를 그대로 쓴다(종전과 동일).
   */
  const ownerSplitTransfer =
    splitSummary && result.splitDetail && result.splitDetail.selfOwns !== "both" ? splitSummary : undefined;
  // 소령 §166⑥은 「가액의 구분이 불분명한 때」의 안분 조항이다 — 엔진이 일괄양도가액을 실제로 안분했을 때만
  // (구분 기재 없음 → `saleApportionBasisKind` · §100③ 「불분명한 때로 본다」 발동 → `deemedUnclear`) 붙인다(R-c09-02).
  const ownerSplitApportioned =
    result.splitDetail?.saleApportionBasisKind != null || result.splitDetail?.saleSplitJudgment?.deemedUnclear === true;

  const sumPropTransfer = isAggregate
    ? properties.reduce((s, p) => s + p.transferPrice, 0)
    : 0;

  // «구분 기재를 골랐으나 양도가액 두 칸이 비어 안분했다» — 신고서 각주·결과 카드와 같은 문장(양도가액 칸이 안분값이라는 사실).
  const unenteredNote = collectSaleSplitUnenteredNotices({ result, formData, asset, aggregate }).join(" / ");
  // 단건 분리 취득 — 토지·건물 양도가액을 나눈 산식(엔진 echo). 다건은 자산별 카드가 보인다.
  const apportionNote = !isAggregate && splitSummary && result.splitDetail ? splitSaleApportionLines(result.splitDetail).join(" · ") : "";
  const transferNote = [unenteredNote, apportionNote].filter(Boolean).join(" / ");
  // 특수관계인 가격 조정 — 단건만(다건은 v1 거부). 양도가액 줄의 근거 문구가 「사용자 입력」이 아니라 조정 산식이다.
  const rpViews = isAggregate ? [] : relatedPartyPriceViews(result.relatedPartyPriceAdjustment).filter((v) => v.applied);
  const rpSaleView = rpViews.find((v) => v.side === "sale");
  const rpPurchaseView = rpViews.find((v) => v.side === "purchase");
  // 양도가액이 거래대가와 다른 근거 — 매수자 부담세액 합산 또는 가격 조정(양도측은 함께 쓸 수 없다)
  const buyerPaid = isAggregate ? undefined : result.buyerPaidTaxAddition;
  const saleBasis = buyerPaid
    ? { formula: buyerPaidTaxFormula(buyerPaid), law: buyerPaidTaxBasis(buyerPaid) }
    : rpSaleView?.formula
      ? { formula: rpSaleView.formula, law: rpSaleView.law }
      : undefined;
  items.set("transferPrice", {
    label: "양도가액",
    ...(transferNote ? { note: transferNote } : {}),
    value: isAggregate ? sumPropTransfer : ownerSplitTransfer ? ownerSplitTransfer.transferPrice : totalTransferPrice,
    formula: bgMixed
      ? buildBgMixedTransferFormula(bgMixed)
      : burdenedGift
      ? `양도가액 = 인수 채무액 (임대보증금 + 담보차입금) = ${burdenedGift.assumedDebtAmount.toLocaleString("ko-KR")} (소령 §159 — 채무 인수분이 양도가액으로 의제, 자산별 §166⑥ 비율 안분)`
      : isAggregate
        ? allPropertiesReceiveOnly(properties)
          ? "자산별 청산금 수령액 합계"
          : "자산별 양도가액 합계 — §166⑥ 안분(토지·건물·증축건물 기준시가 비율) 후"
        : ownerSplitTransfer
          ? `본인 소유 파트 양도가 — ${ownerSplitTransfer.parts.map((p) => `${p.label} ${p.transferPrice.toLocaleString("ko-KR")}`).join(" + ")} (일괄양도가액 ${totalTransferPrice.toLocaleString("ko-KR")} 중${ownerSplitApportioned ? ` · ${TRANSFER.BUNDLED_APPORTIONMENT}` : ""})`
          : saleBasis
            ? `${saleBasis.formula} — ${saleBasis.law}`
            : "사용자 입력 (실제 매매계약서상 거래금액)",
    legalBasis: burdenedGift || bgMixed
      ? "소득세법 시행령 §159·§166"
      : !isAggregate && !ownerSplitTransfer && saleBasis?.law
        ? saleBasis.law
        : isAggregate || ownerSplitTransfer
          ? "소득세법 시행령 §166"
          : TRANSFER.TRANSFER_PRICE,
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => p.transferPrice,
          (p) => {
            const g = gbOf(p, totalTransferPrice || sumPropTransfer);
            // 채무 부분(매입분) 조각 카드(증여분·매입분)는 조각 전 카드의 안분 산식으로는 등식이 서지 않는다 — echo 산식을 쓴다.
            return purchasedPartPieceFormula(properties, p.propertyId, "transfer") ?? buildGbTransferFormula(p, g.gb, g.totalTransferPrice, bgOf(p.propertyId));
          },
        )
      : undefined,
  });

  // 취득가액 — 자본적지출은 필요경비 칸에 머문다(§97① 2호). 예외(swap·이월과세 A)만 종전대로
  // 취득가액 칸에 얹는다 — 신고서 양식과 같은 leaf(`capExInAcquisitionColumn`)가 판정한다.
  const sumAcq = isAggregate
    ? properties.reduce(
        (s, p) => s + p.acquisitionPrice + acquisitionColumnShiftOfProperty(p),
        0,
      )
    : 0;
  /** 취득가액 칸으로 옮겨 얹는 자본적지출 — 실가 모드는 0. 원시 자본적지출이 아니다. */
  const capEx = capExInAcquisitionColumnOfResult(result);
  /*
   * 🔴 종전에는 `result.transferGain`을 그대로 뺐다. 전액 비과세 자산은 그 값이 **0**이라
   *   취득가액이 「양도가액 − 0 − 경비」, 즉 사실상 **양도가액 전액**으로 표시됐다
   *   (실측: 취득가 400,000,000 입력 → 1,000,000,000 표시). 같은 화면의 신고서 양식은
   *   이미 gross echo로 보정하고 있어 두 카드가 정면으로 어긋났다.
   */
  const singleGrossGain = effectiveGrossGain(result);
  /**
   * 환산취득가(§97②2호 **본문**) — 엔진이 자본적지출·양도비를 차감하지 않고 필요경비개산공제
   * (§163⑥)로 갈음하는 구간. 신고서 양식의 `estimatedDisplay` 게이트와 **같은 조건**이다
   * (단서 swap은 실가 축으로 내려간다).
   */
  const estimatedNoSwap =
    result.usedEstimatedAcquisition === true && result.swapApplied !== true;
  /** §97③ 엔진이 취득가액에서 실제로 공제한 감가상각비(swap이면 비어 있다). `estimatedBase`는 공제 **전** 값. */
  const depreciation = result.swapApplied ? 0 : (result.depreciationAmount ?? 0);
  const singleAcq = bgSingle
    ? bgSingle.acquisition
    : bgCarryoverSingle
    ? bgCarryoverSingle.acquisition
    : bgMixed
    ? bgMixed.acquisition
    : splitSummary
    ? splitSummary.acquisitionDeducted
    : estimatedNoSwap
    ? // 🔴 종전에는 여기서도 `+ capEx`를 했다. 엔진이 차감하지 않은 금액이라 그만큼
      //   「양도가액 − 취득가액 − 필요경비 = 양도차익」이 깨졌다(결과탭 코드리뷰 #069).
      (result.estimatedBase ?? 0) - depreciation
    : /**
       * 🔴 §97②2호 **단서**(swap)는 환산 축이 아니라 **실가 축**으로 내린다.
       *
       * 종전에는 `usedEstimatedAcquisition`이면 swap에서도 `estimatedBase + capEx`를 실었다.
       * 환산취득가액은 차감되지 않는 값인데(`transfer-tax-helpers.ts:396`) 그 위에 자본적지출까지
       * 얹어 **제3의 수**를 만들었다 — 실측 2026-09-15(양도 400,000,000 · 환산 200,000,000 ·
       * 개산공제 4,500,000 · 자본적지출 230,000,000): 취득가액 **430,000,000**,
       * 400,000,000 − 430,000,000 − 0 = −30,000,000 ≠ 양도차익 170,000,000.
       * 같은 화면의 신고서 양식은 230,000,000을 내고 있어 두 카드가 200,000,000 어긋났다.
       *
       * 신고서 양식은 이미 swap을 실가 역산 분기로 보낸다(`FilingFormTableHelpers.ts:372`
       * `estimatedDisplay = swapApplied ? null`) — **같은 게이트·같은 경로**로 맞춘다.
       */
      inverseAcquisitionForDisplay({
        transferPrice: totalTransferPrice,
        grossGain: singleGrossGain,
        expenses: result.expenses ?? 0,
        capEx,
      });
  // 단건: 실제 변수값을 풀어쓴 산식 (양도차익 항목과 동일 표기). 다건은 자산별 perAsset이 담당.
  // 집계 소제목은 어댑터 상수 플래그가 아니라 자산별 echo(`splitDetail`·GB 카드 `acquisitionMode`·`filingDisplay`)에서 파생한다(G-4).
  const aggModes = isAggregate ? aggregateHeadingModes(properties, gbDetail, bgOf) : undefined;
  // 이월과세 A는 「증여자 취득가액 승계」 문구(`buildAcquisitionPriceFormula`)가 이미 맞다 — 값만 슬롯으로 바뀐다. B는 이월과세가 아닌 단건과 같은 슬롯 산식을 쓴다(Q-2 a).
  const acqFormula = bgSingle
    ? buildBgSingleAcquisitionFormula(bgSingle)
    : bgCarryoverSingle && result.carryoverTaxationDetail?.adoptedScenario === "B"
    ? buildBgSingleAcquisitionFormula(bgCarryoverSingle)
    : bgMixed
    ? buildBgMixedAcquisitionFormula(bgMixed)
    : buildAcquisitionPriceFormula(
        result,
        isAggregate,
        totalTransferPrice,
        singleAcq,
        // 이월과세 단건 부담부증여는 자본적지출이 취득가액이 아니라 §159 필요경비 슬롯(안분 실비)에 들어 있다 — 「+ 자본적지출」을 적으면 값(슬롯)과 어긋난다.
        bgCarryoverSingle ? 0 : capEx,
        depreciation,
        aggModes,
      );

  // 이월과세 × 당초 증여 채무 부분(매입분) — 시나리오 A로 나누어 계산했으면 한 줄 고지(PDF와 같은 문장 정본). 어댑터 echo가 없으면(옛 결과·E3) 비어 있다.
  // 주택 분리 계산(E3)은 나누지 않고 분자에서만 뺀 사실(T2)을 알린다 — 단건 `splitDetail`의 파트 echo가 근거다.
  const splitView = !isAggregate ? splitCarryoverView(result.splitDetail) : undefined;
  const preDeemedSingle = isAggregate ? undefined : result.preDeemedPurchaseDetail;
  const purchasedPartNote = [
    ...(preDeemedSingle ? [preDeemedAcqPriceNote(preDeemedSingle)] : []),
    ...(result.purchasedPartEchoes ?? []).map(({ label, split }) => ((result.purchasedPartEchoes?.length ?? 0) > 1 ? `[${label}] ` : "") + carryoverPurchasedPartLine(split)),
    ...(splitView ? splitCarryoverDebtNotices(splitView) : []),
  ].join(" / ");
  // 특수관계인 가격 조정(영 §163⑩) — 실가 산식 뒤에 조정 산식을 덧붙인다(값은 이미 조정 후 값). 실가 모드는 문자열 산식이다.
  const acqFormulaShown =
    rpPurchaseView?.rhs && typeof acqFormula === "string"
      ? `${acqFormula} ※ ${rpPurchaseView.priceLabel} = ${rpPurchaseView.rhs} — ${rpPurchaseView.law}`
      : acqFormula;
  items.set("acquisitionPrice", {
    label: "취득가액",
    ...(purchasedPartNote ? { note: purchasedPartNote } : {}),
    value: isAggregate ? sumAcq : singleAcq,
    formula: acqFormulaShown,
    // RO2612 r2-transfer-changed-04 — 단건 가업상속공제 자산은 §97의2④ 의제 취득가액이다(산식도 그 분기)
    legalBasis: !isAggregate && result.familyBusinessDetail ? TRANSFER.CARRYOVER_FAMILY_BUSINESS : "소득세법 §97 / 시행령 §163·§176의2",
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => p.acquisitionPrice + acquisitionColumnShiftOfProperty(p),
          (p) => {
            const g = gbOf(p);
            const formula = purchasedPartPieceFormula(properties, p.propertyId, "acquisition") ?? buildGbAcquisitionFormula(p, g.gb, g.asset, bgOf(p.propertyId));
            const preDeemed = aggregate ? preDeemedDetailOfCard(p.propertyId, p.preDeemedPurchaseDetail, aggregate.aggregated) : undefined;
            return preDeemed ? [formula, preDeemedAcqPriceNote(preDeemed)].filter(Boolean).join(" · ") : formula;
          },
        )
      : undefined,
  });

  // 필요경비 — 실가 모드는 자본적지출 + 양도비 전액(엔진이 차감한 값). 예외(swap·이월과세 A)는 양도비 등만.
  const sumExp = isAggregate
    ? properties.reduce(
        (s, p) => s + Math.max(0, p.necessaryExpense - acquisitionColumnShiftOfProperty(p)),
        0,
      )
    : 0;
  // 환산모드 본문에서 result.expenses 는 이미 개산공제(estimatedDeduction)만 담는다
  // (transfer-tax-helpers calcNecessaryExpense).
  // 🔴 그런데도 종전에는 거기서 `capEx`를 **또** 뺐다. 개산공제가 자본적지출보다 작으면 필요경비가
  //   0으로 눌려(실측 3,000,000 − 20,000,000 → 0) 「양도 − 취득 − 경비 = 차익」이 깨졌다.
  //   환산 본문은 자본적지출이 애초에 들어 있지 않으므로 뺄 것이 없다(결과탭 코드리뷰 #069).
  // 이월과세 단건 부담부증여는 슬롯 값을 쓴다 — 이월과세 A의 수증자 자본적지출 가산(`capEx`)을 아래 일반 경로처럼 빼면 필요경비가 0으로 눌린다
  // (실측: 자본적지출 5,000,000 입력 시 슬롯 1,300,000인데 줄 값 0 — 계획서 `bg-single-carryover-statement-price-rows.plan.md` §8).
  const singleExp = bgSingle
    ? bgSingle.expenses
    : bgCarryoverSingle
    ? bgCarryoverSingle.expenses
    : bgMixed
    ? bgMixed.expenses
    : splitSummary
    ? splitSummary.necessaryExpense
    : estimatedNoSwap
    ? (result.expenses ?? 0)
    : Math.max(0, (result.expenses ?? 0) - capEx);
  // 개산공제율은 **엔진 leaf**가 정한다(§163⑥ 1·2호 3% / 미등기 단서 0.3% / 4호 1%).
  // `assetKind`는 ④가 엔진 `propertyType`으로 그대로 보내는 값이라 같은 인자다
  // (`transfer-tax-api.ts:251`) — 사이드바 합계(`calc-wizard-store.ts`)와도 같은 호출이다.
  const lumpRate = estimatedDeductionRate(formData?.isUnregistered, primary?.assetKind);
  // 필요경비 줄은 `bgCarryoverSingle`의 슬롯 산식을 쓴다(엔진 `necessaryExpenseIsLumpDeduction`은 이 경로에서 false라 개산공제를 「양도비 등」으로 적었다).
  const carryoverGuardNote =
    bgCarryoverSingle && result.carryoverTaxationDetail?.adoptedScenario === "A" && result.carryoverTaxationDetail.scenarioA.donorCapexGuardApplied
      ? " ※ 양도일 2024-01-01 전 — 증여자 자본적지출 불산입(§97의2①2호 시행일)"
      : "";
  const expFormula = bgSingle
    ? buildBgSingleExpenseFormula(bgSingle)
    : bgMixed
    ? buildBgMixedExpenseFormula(bgMixed)
    : bgCarryoverSingle
    ? buildBgSingleExpenseFormula(bgCarryoverSingle) + carryoverGuardNote
    : buildNecessaryExpenseFormula(result, isAggregate, singleExp, lumpRate, aggModes);

  items.set("expenses", {
    label: "필요경비",
    value: isAggregate ? sumExp : singleExp,
    formula: expFormula,
    legalBasis: "소득세법 §97 / 시행령 §163⑥",
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => Math.max(0, p.necessaryExpense - acquisitionColumnShiftOfProperty(p)),
          // 채무 부분 매입분 카드는 이월과세 상세가 없어 산식이 비었다 — 증여분 카드의 echo 로 찾는다(양도가액·취득가액과 같은 경로).
          (p) => purchasedPartPieceFormula(properties, p.propertyId, "expense") ?? buildGbExpenseFormula(p, gbOf(p).gb, bgOf(p.propertyId)),
        )
      : undefined,
  });

  // 다필지는 필지별 `[필지 N] 양도차익`이 먼저 들어 있어 "양도차익" 첫 일치가 첫 필지 산식을 잡는다 — 합계 step을 앞세운다.
  // 「양도차익 합계」 라벨은 엔진 전체에서 다필지 분기에만 있다(다른 경로는 종전 그대로 「양도차익 계산」).
  const gainStep = findStepByLabel(result.steps, "양도차익 합계", "양도차익");
  // 비과세 자산은 `transferGain`이 0이므로 gross echo를 쓴다 — 신고서 양식과 같은 축.
  const totalTransferGainVal = isAggregate
    ? properties.reduce((s, p) => s + effectiveGrossGain(p), 0)
    : singleGrossGain;
  items.set("transferGain", {
    label: "전체 양도차익",
    value: totalTransferGainVal,
    formula: gainStep?.formula ?? "양도가액 − 취득가액 − 필요경비",
    legalBasis: gainStep?.legalBasis ?? "소득세법 §95①",
    perAsset: isAggregate
      ? // 🔴 비과세 자산은 `transferGain`이 0이라 자산별 행이 0을 찍고 합계와 어긋났다
        //   (합계는 :366에서 이미 `effectiveGrossGain`으로 고쳐져 있었다 — 같은 축으로 맞춘다).
        buildPerAssetWithFormula(properties, (p) => effectiveGrossGain(p), buildSubGainFormula)
      : undefined,
  });

  /**
   * §161(장기임대주택 보유자 거주주택 비과세) 경로인가 — **양도차익 축이 통째로 다르다**.
   *
   * 🔴 그 경로에서 `result.taxableGain`은 양도차익이 아니라 **장특공제·§161 안분이 끝난
   *   과세대상 양도소득금액**이다(`transfer-tax-rental-housing-step.ts:617`
   *   `taxableGain: totalTaxableIncome`). 그대로 「전체 양도차익 − taxableGain」을 하면
   *   「비과세 양도차익」이 **장특공제액만큼 부풀고**, 「과세대상 양도차익」 자리에는
   *   소득금액이 실린다.
   *
   * §161은 비과세를 **양도차익 단계가 아니라 양도소득금액 단계에서** 가른다. 그래서
   *   신고서 정본(`FilingFormTableHelpers.ts:531~532`)은 같은 상황에서
   *   `비과세 양도차익 = 0` · `과세대상 양도차익 = 전체 양도차익`으로 **명시 분기**한다.
   *   비과세분은 아래 「비과세 양도소득금액 (소령 §161①)」 행이 따로 보여 준다.
   *
   * ⚠️ 이 플래그는 4단계 「양도소득금액」에서도 쓴다 — 두 자리가 같은 사실을 봐야 한다.
   */
  const isRentalHousingException = result.rentalHousingExceptionDetail?.applied === true;
  // 「(소령 §161①)」은 B(직전거주주택보유주택)에만 붙는다 — A는 §155⑳ 전단 → §154①이다(S06-8).
  const rhScenarioId = result.rentalHousingExceptionDetail?.scenarioId;

  // 비과세 자산은 `transferGain`이 0이라 「비과세 양도차익」까지 0이 됐다 — gross 축으로 맞춘다
  // (신고서 정본: `FilingFormTableHelpers.ts:644`).
  // 비과세 자산의 양도차손은 비과세 양도차익도 음수다(`assetExemptGain`과 같은 규칙 — 「전체 = 비과세 + 과세대상」 유지).
  //   부분 비과세 차손도 0 바닥이 없다(R-c10-02 — 신고서 `FilingFormTableHelpers`와 같다).
  const exemptGainSingle = isRentalHousingException ? 0 : singleGrossGain - result.taxableGain;
  //   §155⑳ 부분과세 자산은 단건과 같이 0이다(비과세분은 양도소득금액 단계 — 합산 신고서와 같은 leaf · R-c06-04).
  const exemptGainAgg = isAggregate ? properties.reduce((s, p) => s + filingExemptGainOf(p), 0) : 0;
  const exemptVal = isAggregate ? exemptGainAgg : exemptGainSingle;
  // 집계는 자산별 정본 leaf(`assetTaxableGain`) 합 — 종전 인라인 `차손이면 transferGain`은 엔진 과세분을 버렸다(R-c10-02).
  const taxableGainVal = isAggregate
    ? properties.reduce((s, p) => s + filingTaxableGainOf(p), 0)
    : isRentalHousingException
      ? singleGrossGain
      : result.taxableGain;
  // 순환 참조 제거: 과세대상 양도차익을 독립 산식(엔진 §95③ 고가주택 초과 안분 STEP 재사용)으로,
  // 비과세 양도차익을 차감(전체 − 과세대상)으로 방향 고정. 전액 과세(비과세 0) 케이스는 별도 문구.
  // 🔑 엔진 라벨은 양도일 기준금액을 싣는다(`과세 양도차익 (9억 초과분)` 등 — transfer-tax-taxable-gain.ts).
  //    12억 라벨만 찾으면 9억·6억 시대 양도분에서 산식이 사라지고 두 산식이 서로를 정의한다(OH-64).
  const proratedStep = isAggregate
    ? undefined
    : findStepByLabel(
        result.steps,
        "과세 양도차익 (12억 초과분)",
        "과세 양도차익 (9억 초과분)",
        "과세 양도차익 (6억 초과분)",
      );
  const prorationCitation = `§95 ${
    proratedStep?.label.match(/\((\d+억) 초과분\)/)?.[1] ?? "고가주택 기준금액"
  } 초과 안분`;
  const taxableFormula: ReactNode = isAggregate
    ? "각 자산 과세대상 양도차익 합계"
    : isRentalHousingException
      ? `전체 양도차익 ${totalTransferGainVal.toLocaleString("ko-KR")} (비과세분은 양도소득금액 단계에서 가른다)`
      : proratedStep
      ? prorationFormulaAsFrac(proratedStep.formula)
      : exemptVal === 0
        ? `전체 양도차익 ${totalTransferGainVal.toLocaleString("ko-KR")} (전액 과세)`
        : `전체 양도차익 ${totalTransferGainVal.toLocaleString("ko-KR")} − 비과세 양도차익 ${exemptVal.toLocaleString("ko-KR")}`;
  const exemptFormula = isAggregate
    ? "각 자산 비과세 양도차익 합계 (§89 비과세 또는 §95 고가주택 기준금액 초과 안분)"
    : isRentalHousingException
    ? `비과세분은 양도차익이 아니라 양도소득금액 단계에서 가른다 — 아래 「${nontaxableIncomeLabel(rhScenarioId)}」 행 참조`
    : `전체 양도차익 ${totalTransferGainVal.toLocaleString("ko-KR")} − 과세대상 양도차익 ${taxableGainVal.toLocaleString("ko-KR")} (§89 비과세 또는 ${prorationCitation})`;
  items.set("exemptGain", {
    label: "비과세 양도차익",
    value: exemptVal,
    formula: exemptFormula,
    legalBasis: "소득세법 §89·§95",
  });

  items.set("taxableGain", {
    label: "과세대상 양도차익",
    value: taxableGainVal,
    formula: taxableFormula,
    legalBasis: "소득세법 §92",
    perAsset: isAggregate
      ? properties.map((p) => ({
          label: p.propertyLabel,
          value: filingTaxableGainOf(p),
          // 함께 양도(일괄) 컴패니언 입주권의 §89①4호 비과세·12억 안분 — 화면 카드(`CompanionRightExemptionNote`)와 같은 근거를 밝힌다.
          // 다건(`propertyFormMap` 있음)은 자산마다 따로 양도하므로 「함께 양도 가액 안분」 문구가 맞지 않아 붙이지 않는다.
          formula: appendCompanionRightText(buildTaxableGainFormula(p), aggregate?.propertyFormMap ? undefined : companionRightStatementText(p.redevelopmentDetail, p.transferPrice)),
        }))
      : undefined,
  });

  // ── 3단계: 장기보유특별공제 ──────────────────────────────────
  // 빌더는 sibling 모듈로 분리 (800줄 정책 준수).
  setLongTermDeductionItems(items, {
    result,
    isAggregate,
    properties,
    primary,
    transferDate,
    residenceMs,
    residenceMsOf,
    acqDateOf,
    transferDateOf,
    redevContextOf: (pid) => redevLabelContext(assetOf(pid)),
  });

  // ── 4단계: 양도소득금액·기본공제 ────────────────────────────
  // 4단계 구간은 `DetailedStatementIncomeItems.ts` 로 이동했다(800줄 분리 — out 0, `items` 에 set 만 한다).
  setIncomeAndBasicDeductionItems(items, {
    result,
    isAggregate,
    properties,
    aggregate,
    isRentalHousingException,
    rhScenarioId,
  });

  // 800줄 분리 — 4~7단계 + 재개발 overrides 는 `DetailedStatementLateStages.ts` 로 이동했다.
  //   그 구간은 **out 0**(뒤에 아무것도 없다)이라 `items` 에 append 만 한다.
  appendLateStageItems(items, {
    result, isAggregate, primary, properties, totalTransferPrice, formData, asset, aggregate,
  });

  // 2028.1.1. 이후 양도 — 항목명·산식·비고의 공제 이름을 새 이름으로 맞춘다(§95). 2027년까지 결과에는 `lthdName`이 없다.
  if (result.lthdName) renameLthdItems(items);
  return items;
}

// ── 포맷 헬퍼 ──────────────────────────────────────────────────

