/**
 * 별지 제84호서식 — **자산·양도가액·취득가액·필요경비 구간(01~17행)** 행 빌더.
 *
 * `StockFilingFormTableHelpers.ts` 800줄 정책 분리(2026-09-14). 원본은 `buildRows` 하나가
 * 자산정보부터 신고란까지 전 구간을 한 함수에 담고 있었고, 영 §158② 기신고 합산 부기 6행이
 * 붙으며 840줄이 됐다. **거대 단일 함수라 «구조분해»로 가른다** — 파일을 자르는 게 아니라
 * 구간별 빌더로 나눈다([[feedback_800line_split_playbook]]).
 *
 * 🔑 **경계를 넘는 값은 `hasPriorAggregation` 하나뿐이다.** [B] 에서 판정해 [C]·[D] 와
 *    **행 수 가드**가 함께 쓰므로 반환값으로 돌려준다 — 양쪽에서 다시 계산하면 두 벌이 되어
 *    갈린다.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { facilityFormulaLines } from "@/lib/calc/stock-facility-std-price-labels";
import { facilityFormulaNote } from "@/lib/calc/stock-facility-std-price-labels";
import type { RowDef, StockAggregateMeta } from "./StockFilingFormTableHelpers";
import {
  isExitTaxCategory,
  filingSectionLabel,
  acquisitionModeLabel,
  taxCategoryLabel,
  splitBasis,
  basisNoteOf,
  isMixedRateHolding,
} from "./StockFilingFormLabels";
import {
  deductedAcquisitionPrice,
  deductedOwnAcquisitionPrice,
  appliedEstimatedDeduction,
  swapExcludedAcquisitionPrice,
} from "@/lib/calc/stock-swap-display";

/** 구간 빌더가 공유하는 최소 문맥 — `buildRows` 지역 헬퍼를 그대로 넘긴다. */
export interface FilingRowCtx {
  result: StockTransferResult;
  aggregate?: StockAggregateMeta;
  val: (
    singleVal: number | string | null,
    totalFn?: (agg: StockTransferAggregateResult) => number | string | null,
    itemFn?: (item: StockTransferResult) => number | string | null,
  ) => Record<string, number | string | null>;
  holdingMonthsStr: (r: StockTransferResult) => string;
  basicDeductGroupLabel: (r: StockTransferResult) => string;
  basicDeductGroupBasis: (r: StockTransferResult) => string;
}

/** 산정 방식 이름 — 회원권 감정가액은 계산이 매매사례가액과 같아 같은 mode를 쓰지만 이름은 다르다 */
function modeLabelOf(r: StockTransferResult): string {
  return r.marketSampleDetail?.isAppraisal ? "감정가액" : acquisitionModeLabel(r.acquisitionMode);
}

/**
 * [A]~[D] 구간(01~17행)을 `rows` 에 밀어 넣는다.
 *
 * @returns `hasPriorAggregation` — [C]·[D] 와 행 수 가드가 함께 쓰는 판정.
 *          `relatedPartyRowCount` — 07-3·11-3(특수관계인 가격 조정 부기)·11-4(§163⑩1호 증여의제이익 가산)·11-5(§163⑩1호 증여재산가액 가산·차감) 중 실제로 push 한 행 수(행 수 가드가 그대로 쓴다).
 */
export function pushAssetAndCostRows(
  rows: RowDef[],
  ctx: FilingRowCtx,
): { hasPriorAggregation: boolean; relatedPartyRowCount: number } {
  const { result, aggregate, val, holdingMonthsStr, basicDeductGroupLabel, basicDeductGroupBasis } = ctx;

  // ── [A] 자산 정보 (01~06) ──────────────────────────────────────

  // 01. 적용 조문
  rows.push({
    // 국외전출세는 §94 각 호의 「양도」가 아니라 §118의9 간주양도다 — 괄호를 붙이면 틀리다.
    label: "01. 적용 조문",
    values: val(
      filingSectionLabel(result),
      () => "— (종목별 상이)",
      (item) => filingSectionLabel(item),
    ),
    separatorAfter: false,
  });

  // 02. 분류 (대주주·비대주주 등)
  rows.push({
    label: "02. 과세 분류",
    labelNote: basisNoteOf((aggregate?.items ?? [result]).map((r) => taxCategoryLabel(r.taxCategory))),
    values: val(
      splitBasis(taxCategoryLabel(result.taxCategory)).value,
      () => "— (종목별 상이)",
      (item) => splitBasis(taxCategoryLabel(item.taxCategory)).value,
    ),
  });

  // 03. 기본공제 그룹
  rows.push({
    label: "03. 기본공제 그룹",
    labelNote: [...new Set((aggregate?.items ?? [result]).map((r) => `${basicDeductGroupLabel(r)} ${basicDeductGroupBasis(r)}`))].join(" · "),
    values: val(
      basicDeductGroupLabel(result),
      () => "— (종목별 상이)",
      (item) => basicDeductGroupLabel(item),
    ),
  });

  // 04. 취득가액 산정 방식
  rows.push({
    label: "04. 취득가액 산정 방식",
    labelNote: basisNoteOf((aggregate?.items ?? [result]).map(modeLabelOf)),
    values: val(
      splitBasis(modeLabelOf(result)).value,
      () => "— (종목별 상이)",
      (item) => splitBasis(modeLabelOf(item)).value,
    ),
  });

  // 05. 보유기간
  rows.push({
    label: "05. 보유기간",
    values: val(
      holdingMonthsStr(result),
      () => "— (종목별 상이)",
      (item) => holdingMonthsStr(item),
    ),
  });

  // 06. 단기보유 여부
  rows.push({
    label: "06. 단기보유 (1년 미만)",
    values: val(
      // §118의11은 §104①11**가목2)**만 준용한다 — 단기 30%(가목1))가 오지 않는다.
      isExitTaxCategory(result)
        ? "-"
        : isMixedRateHolding(result)
          ? "일부 해당 (단기·장기 혼합)"
          : result.isShortTermHolding
            ? "해당 (30% 적용)"
            : "해당없음",
      () => "— (종목별 상이)",
      (item) => (isMixedRateHolding(item) ? "일부 해당" : item.isShortTermHolding ? "해당" : "해당없음"),
    ),
    separatorAfter: true,
  });

  // ── [B] 양도가액 (07~10) ──────────────────────────────────────

  // 07. 양도가액
  rows.push({
    label: "07. 양도가액 (①)",
    values: val(
      result.transferPrice,
      (agg) => agg.items.reduce((s, r) => s + r.transferPrice, 0),
      (item) => item.transferPrice,
    ),
    highlight: false,
  });

  /**
   * 07-1·07-2 — 영 §158② 기신고분 합산 내역 (조건부)
   *
   * 07행은 **합산 «후» 총액**이다(과세표준 산식 근거). 사용자가 「2,100,000,000 이 어디서
   * 나왔는가」를 검산할 수 있게 기신고분·당회차분을 펼친다.
   *
   * 🔴 **엔진 echo 를 그대로 읽는다** — 총액에서 빼서 만들지 않는다. 화면이 산식을 다시 적으면
   *    엔진이 분기를 바꿔도 표가 따라오지 않는다([[feedback_aggregate_display_rederives_engine_value]]).
   */
  const hasPriorAggregation =
    result.priorAggregation !== undefined ||
    (aggregate?.items.some((r) => r.priorAggregation !== undefined) ?? false);
  if (hasPriorAggregation) {
    rows.push({
      label: "07-1.  기신고분 합산",
      labelNote: "영 §158②",
      values: val(
        result.priorAggregation?.transferPrice ?? null,
        (agg) => agg.items.reduce((s, r) => s + (r.priorAggregation?.transferPrice ?? 0), 0),
        (item) => item.priorAggregation?.transferPrice ?? null,
      ),
      indent: true,
    });
    rows.push({
      label: "07-2.  당회차분",
      values: val(
        result.ownTransferPrice,
        (agg) => agg.items.reduce((s, r) => s + r.ownTransferPrice, 0),
        (item) => item.ownTransferPrice,
      ),
      indent: true,
    });
  }

  /**
   * 07-3 — 특수관계인 가격 조정(소득세법 §96③) 거래대가 부기 (조건부)
   *
   * 07행은 **조정 «후» 양도가액**(법 §96③ 본문 — 조정값을 실지거래가액으로 본다)이다. 조정 전 거래대가를 따로 적어
   * 「입력한 값과 왜 다른가」를 검산할 수 있게 한다. 엔진 echo(`relatedPartyPriceAdjustment.sale`)를 그대로 읽는다.
   * 서식 칸의 공식 기재 방식은 계획서 V-20(확인 필요) — 07행 값은 바꾸지 않고 부기 행만 둔다. 다종목 합산은 가격 조정을 받지 않는다.
   */
  const rpSale = result.relatedPartyPriceAdjustment?.sale;
  if (rpSale?.applied) {
    rows.push({
      label: "07-3.  거래대가 (조정 전)",
      labelNote: "소득세법 §96③",
      values: val(rpSale.contractPrice, () => null, () => null),
      indent: true,
    });
  }

  // 08. 교환 - 부동산 정상가액 (조건부)
  const hasExchange = result.transferPriceBreakdown !== undefined;
  rows.push({
    label: "08.   교환 — 부동산 정상가액",
    values: val(
      hasExchange ? (result.transferPriceBreakdown?.property ?? null) : null,
      () => null,
      (item) => item.transferPriceBreakdown?.property ?? null,
    ),
    indent: true,
  });

  // 09. 교환 - 채무면제액 (조건부)
  rows.push({
    label: "09.   교환 — 채무면제액",
    values: val(
      hasExchange ? (result.transferPriceBreakdown?.debt ?? null) : null,
      () => null,
      (item) => item.transferPriceBreakdown?.debt ?? null,
    ),
    indent: true,
  });

  // 10. 교환 - 현금 (조건부)
  rows.push({
    label: "10.   교환 — 현금",
    values: val(
      hasExchange ? (result.transferPriceBreakdown?.cash ?? null) : null,
      () => null,
      (item) => item.transferPriceBreakdown?.cash ?? null,
    ),
    indent: true,
    separatorAfter: true,
  });

  // ── [C] 취득가액 (11~13) ──────────────────────────────────────

  // 11. 취득가액 — 항목명은 「11. 취득가액 (②)」(서식 칸 ②)만, 산정 근거는 주석으로(2026-12-18 · 신고서 양식은 항목명·금액만)
  const LOTS_MAX_NOTE = "영 §176의2④ 많은 것 — 매수 건별 ①·② 채택은 결과 카드";
  const acqNote: string | undefined = result.swapApplied
      ? // §97②2호 단서 — 환산취득가액을 차감하지 않았다(필요경비 = 실비). 표의 ①−②−③ 이 18행과 맞도록 차감된 값만 싣는다.
        `§97②2호 단서로 환산취득가액 ${swapExcludedAcquisitionPrice(result).toLocaleString("ko-KR")} 미차감`
      : result.usedEstimatedAcquisition
      ? "② = 환산취득가액"
      : (aggregate?.items ?? [result]).some((r) => r.familyBusinessDetail !== undefined)
        ? // 가업상속공제 주식 — 소득세법 §97의2④ 의제 취득가액(피상속인 취득가액 × 적용률 + 상속개시일 평가액 × (1 − 적용률)). 다건이면 가업 종목이 하나라도 있으면 표기한다.
          "② = 의제 취득가액 · 소득세법 §97의2④"
      : (aggregate?.items ?? [result]).some((r) => r.splitAcquisitionDetail !== undefined || r.lotSplitAcquisitionDetails !== undefined) &&
          result.preDeemedAcquisitionDetail?.selected !== "clause2" &&
          !result.preDeemedLotsDetail // 의제취득일 전 매수 라벨(아래)을 가리지 않는다
        ? // 분할로 취득한 주식 — 1주당 취득가액을 분할 전 취득비용에서 산출한 값(영 §163①5호). 산식은 결과 카드. 다건이면 한 종목이라도 있으면 표기한다.
          "② = 분할 취득 1주당 취득가액 × 주식수 · 영 §163①5호"
      : result.preDeemedAcquisitionDetail?.selected === "clause2"
        ? // 의제취득일 전 매수 — 실가 + 생산자물가상승분(영 §176의2④2호). 실가 방식이라 개산공제 행은 없다.
          "② = 실가 + 생산자물가상승분 · 영 §176의2④2호"
        : result.preDeemedLotsDetail
          ? // 분할·다건 lot — ① 비교가 켜지면 매수 건·매도 건마다 채택이 갈린다(환산 분모가 매도 건별이라 12-1·12-2 단일 행 불가).
            // 꺼져 있으면 ② 만 적용한 값이다.
            result.preDeemedLotsDetail.clause1
            ? LOTS_MAX_NOTE
            : "② = 실가 + 생산자물가상승분 · 영 §176의2④2호"
          : undefined;
  rows.push({
    // 환산 모드에서는 이 값이 곧 환산취득가액(영 §176의2②1호)이다 — 12-1·12-2가 그 분자·분모다.
    // ① 비교가 켜진 분할·다건 lot은 ①·② 중 많은 것이라 서식 칸 ②만이 아니다.
    label: acqNote === LOTS_MAX_NOTE ? "11. 취득가액" : "11. 취득가액 (②)",
    ...(acqNote ? { labelNote: acqNote } : {}),
    values: val(
      deductedAcquisitionPrice(result),
      (agg) => agg.items.reduce((s, r) => s + deductedAcquisitionPrice(r), 0),
      (item) => deductedAcquisitionPrice(item),
    ),
  });

  // 11-1·11-2 — 영 §158② 기신고분 합산 내역 (07-1·07-2와 같은 규약)
  if (hasPriorAggregation) {
    rows.push({
      label: "11-1.  기신고분 합산",
      labelNote: "영 §158②",
      values: val(
        result.priorAggregation?.acquisitionPrice ?? null,
        (agg) => agg.items.reduce((s, r) => s + (r.priorAggregation?.acquisitionPrice ?? 0), 0),
        (item) => item.priorAggregation?.acquisitionPrice ?? null,
      ),
      indent: true,
    });
    rows.push({
      label: "11-2.  당회차분",
      values: val(
        deductedOwnAcquisitionPrice(result),
        (agg) => agg.items.reduce((s, r) => s + deductedOwnAcquisitionPrice(r), 0),
        (item) => deductedOwnAcquisitionPrice(item),
      ),
      indent: true,
    });
  }

  // 11-3 — 특수관계인 가격 조정(영 §163⑩) 거래대가 부기 (07-3과 같은 규약 · 11행은 가산 «후» 취득가액)
  const rpPurchase = result.relatedPartyPriceAdjustment?.purchase;
  if (rpPurchase?.applied) {
    rows.push({
      label: "11-3.  거래대가 (가산 전)",
      labelNote: "시행령 §163⑩",
      values: val(rpPurchase.contractPrice, () => null, () => null),
      indent: true,
    });
  }
  // 11-4 — 상증법 §45의3~§45의5 증여의제이익 중 양도분(영 §163⑩1호) 부기 (11행은 가산 «후» 취득가액)
  //   다건 신고는 종목마다 따로 입력하므로 합계 열은 종목 합, 종목 열은 그 종목 값이다(한 종목이라도 있으면 행을 띄운다)
  const dp453 =
    result.deemedProfit453Addition !== undefined ||
    (aggregate?.items.some((r) => r.deemedProfit453Addition !== undefined) ?? false);
  if (dp453) {
    rows.push({
      label: "11-4.  증여의제이익 가산",
      labelNote: "시행령 §163⑩1호",
      values: val(
        result.deemedProfit453Addition?.addition ?? null,
        (agg) => agg.items.reduce((s, r) => s + (r.deemedProfit453Addition?.addition ?? 0), 0),
        (item) => item.deemedProfit453Addition?.addition ?? null,
      ),
      indent: true,
    });
  }

  // 11-5 — 과세받은 증여재산가액 중 양도분(영 §163⑩1호) 부기. 차감은 음수. 다건 표시는 11-4와 같은 규약
  const tg163 =
    result.taxedGiftAdjustmentDetail !== undefined ||
    (aggregate?.items.some((r) => r.taxedGiftAdjustmentDetail !== undefined) ?? false);
  if (tg163) {
    rows.push({
      label: "11-5.  증여재산가액 가산·차감",
      labelNote: "시행령 §163⑩1호",
      values: val(
        result.taxedGiftAdjustmentDetail?.signedDelta ?? null,
        (agg) => agg.items.reduce((s, r) => s + (r.taxedGiftAdjustmentDetail?.signedDelta ?? 0), 0),
        (item) => item.taxedGiftAdjustmentDetail?.signedDelta ?? null,
      ),
      indent: true,
    });
  }

  // 회원권(§94①4호 나목)만 있으면 1주당이 아니라 1건의 시가표준액이다. 주식과 섞인 다건 신고는 공용 이름을 쓴다
  const onlyFacility = (aggregate?.items ?? [result]).every((r) => r.taxCategory === "other_asset_facility_right");
  const stdPriceName = onlyFacility ? "시가표준액" : "1주당 기준시가";
  // 2009.2.4. 전에 취득한 회원권이 있으면 취득 당시 값은 고시된 시가표준액이 아니다(영 부칙 §22로 구한 기준시가)
  const acqStdPriceName =
    onlyFacility && (aggregate?.items ?? [result]).some((r) => r.facilityAcquiredBefore2009) ? "기준시가" : stdPriceName;
  // 산식으로 구한 기준시가의 근거 — 그 값이 환산에 쓰인 종목만(이월과세를 적용하지 않은 종목의 증여자 값은 제외)
  const stdPriceNote = (key: "conversionAcqStdPerShare" | "conversionTransferStd", pick: 0 | 1) => {
    const notes = (aggregate?.items ?? [result]).flatMap((r) => {
      const d = r.facilityStdPriceDetail;
      const line = d && facilityFormulaLines(d)[pick];
      return line && r.valuationDetail?.[key] === line.value ? [facilityFormulaNote(d, line)] : [];
    });
    return notes.length > 0 ? { labelNote: notes.join(" · ") } : {};
  };

  // 12~13. 환산취득가액 산식(영 §176의2②1호) — 분자·분모 (모두 **1주당**)
  //
  // 종전에는 「12. 환산 base (취득기준시가)」 한 줄에 **총액**을 보여줬다. 라벨이 「환산…」으로
  // 시작하는데 값은 환산의 base라, 정작 환산취득가액(11행)이 어떻게 나왔는지는 화면 어디에도
  // 드러나지 않았다. 산식을 분자·분모로 펼쳐 11행과 이어지게 한다.
  //
  // ⚠️ 12·13은 **1주당**, `estimatedBase`는 **총액**이다. 섞으면 항등식이 깨진다 —
  //    총액 base는 17행(개산공제 §163⑥4)이 이미 그 역할로 쓰고 있다.
  rows.push({
    label: `12-1.  환산 분자 — 취득 당시 ${acqStdPriceName}`,
    ...stdPriceNote("conversionAcqStdPerShare", 0),
    values: val(
      result.valuationDetail?.conversionAcqStdPerShare ?? null,
      () => null,
      (item) => item.valuationDetail?.conversionAcqStdPerShare ?? null,
    ),
    indent: true,
  });

  /**
   * 분모 라벨은 **무조건**이다 — 종전에는 「미입력 · 1주당 양도가액으로 대체」를 병기했는데,
   * 그 자동 대체 자체를 없앴다(Q-1 차단 정본, 2026-09-10). 분모가 비면 이제 12-2도 0이다.
   */
  const TRANSFER_STD_LABEL = `12-2.  환산 분모 — 양도 당시 ${stdPriceName}`;

  rows.push({
    label: TRANSFER_STD_LABEL,
    ...stdPriceNote("conversionTransferStd", 1),
    values: val(
      result.valuationDetail?.conversionTransferStd ?? null,
      () => null,
      (item) => item.valuationDetail?.conversionTransferStd ?? null,
    ),
    indent: true,
  });

  // 13. 액면가 합계 (face_value 모드)
  rows.push({
    label: "13.   액면가 합계 (장부분실)",
    labelNote: "§99①4",
    values: val(
      result.acquisitionMode === "face_value" ? result.acquisitionPrice : null,
      () => null,
      (item) => (item.acquisitionMode === "face_value" ? item.acquisitionPrice : null),
    ),
    indent: true,
    separatorAfter: true,
  });

  // ── [D] 필요경비 (14~17) ──────────────────────────────────────

  // 14. 필요경비 합계
  rows.push({
    label: "14. 필요경비 합계 (③)",
    values: val(
      result.expenses,
      (agg) => agg.items.reduce((s, r) => s + r.expenses, 0),
      (item) => item.expenses,
    ),
  });

  // 14-1·14-2 — 영 §158② 기신고분 합산 내역 (07-1·07-2와 같은 규약)
  if (hasPriorAggregation) {
    rows.push({
      label: "14-1.  기신고분 합산",
      labelNote: "영 §158②",
      values: val(
        result.priorAggregation?.expenses ?? null,
        (agg) => agg.items.reduce((s, r) => s + (r.priorAggregation?.expenses ?? 0), 0),
        (item) => item.priorAggregation?.expenses ?? null,
      ),
      indent: true,
    });
    rows.push({
      label: "14-2.  당회차분",
      values: val(
        result.ownExpenses,
        (agg) => agg.items.reduce((s, r) => s + r.ownExpenses, 0),
        (item) => item.ownExpenses,
      ),
      indent: true,
    });
  }

  // 15. 증권거래세
  //   소득세법상 필요경비(§163①6호)이지만 사용자가 actualExpenses에 포함해 입력.
  //   echo 채우기 시 필요경비 이중 차감 왜곡 → null 유지.
  //   정보용 STX 계산·표시는 SecuritiesTransactionTaxCard(결과뷰·Step3 인라인) 참조.
  //   설계: docs/02-design/features/stock-transfer-tax.ui.design.md §2-5
  rows.push({
    label: "15.   증권거래세",
    values: val(
      null,
      () => null,
      () => null,
    ),
    indent: true,
  });

  // 16. 매매수수료·기타 양도비용
  const otherExpenses = (r: StockTransferResult) =>
    r.expenseMode === "actual"
      ? r.expenses - (appliedEstimatedDeduction(r) ?? 0)
      : null;

  rows.push({
    label: "16.   매매수수료·기타 양도비용 (실가 방식)",
    values: val(
      otherExpenses(result),
      // 🔑 바로 아래 17행(개산공제)과 **같은 모양**으로 집계한다. 종전에는 이 자리만
      //    `() => null` 이라 합계 열이 「–」였고, 14행 합계(③)의 **출처를 표가 설명하지 못했다**
      //    — 종목 열에는 값이 찍히는데 합계만 비어 있는 비대칭이었다.
      // ⚠️ `otherExpenses` 는 estimated 모드 종목에 null 을 준다(그 종목은 0으로 집계된다).
      //    라벨의 「(actual 모드)」가 그 범위를 이미 말한다 — 혼재 시 14행과 갈리는 것은
      //    **의도된 범위 차이**다(계획서 §4.3 V-2).
      () => aggregate?.items.reduce((s, r) => s + (otherExpenses(r) ?? 0), 0) ?? null,
      (item) => otherExpenses(item),
    ),
    indent: true,
  });

  // 17. 개산공제 §163⑥4
  rows.push({
    label: "17.   개산공제",
    labelNote: "§163⑥4 — 취득기준시가 × 1%",
    values: val(
      appliedEstimatedDeduction(result) ?? null,
      () => aggregate?.items.reduce((s, r) => s + (appliedEstimatedDeduction(r) ?? 0), 0) ?? null,
      (item) => appliedEstimatedDeduction(item) ?? null,
    ),
    indent: true,
    separatorAfter: true,
  });

  const relatedPartyRowCount = (rpSale?.applied ? 1 : 0) + (rpPurchase?.applied ? 1 : 0) + (dp453 ? 1 : 0) + (tg163 ? 1 : 0);
  return { hasPriorAggregation, relatedPartyRowCount };
}
