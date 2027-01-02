/**
 * 결과 PDF — **양도세 섹션**(단건 · 분리취득 · 다자산).
 *
 * `ResultPdfDocument.tsx`에서 분리했다(800줄 정책). 그 파일은 문서 전체의 조립을 맡고,
 * 여기는 양도세 세목 섹션만 맡는다. 방향은 한쪽뿐이다(문서 → 여기).
 */
import { renameLthdText } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import type { Sec164_8AppliedDetail } from "@/lib/tax-engine/sec164-7-proviso";
import { Fragment } from "react";
import { splitPartIncidentalNote } from "@/components/calc/results/transfer/split-acq-text";
import { gbPartIncidentalNote } from "@/components/calc/results/transfer/split-acq-text";
import { type R, C, s, fmt, fmtRate, num, str, bool } from "./ResultPdfPrimitives";
import { PdfNoteSection } from "./ResultPdfNoteSection";
import { FILING_CODE_ROW_LABEL } from "@/components/calc/results/transfer/FilingFormTableRowDefs";
import { donorBuiltPenaltyView, resultDonorBuiltEchoes } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import { carryoverPurchasedPartLine } from "@/lib/tax-engine/transfer-tax-carryover-purchased-part-display";
import type { PurchasedPartEchoEntry } from "@/lib/tax-engine/result-purchased-part-echoes";
import { resultSelfBuiltEchoes, selfBuiltPenaltyView, selfBuiltResultEchoes } from "@/lib/tax-engine/transfer-tax-self-built-display";
import {
  View,
  Text,
} from "@react-pdf/renderer";
import { reductionEligibleIncome } from "@/components/calc/results/transfer/reduction-eligible-income";
import { reductionPartWiseOf } from "@/lib/tax-engine/reduction-part-wise";
import type { ReductionPartWiseSource } from "@/lib/tax-engine/reduction-part-wise";
import { incomeDeductionReducible } from "@/components/calc/results/transfer/reduction-eligible-income";
import { incomeDeductionRuralSurtax } from "@/components/calc/results/transfer/reduction-eligible-income";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { sumFilingStageGains } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { filingTaxableGainOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { filingNontaxableIncomeOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { effectiveGrossGain } from "@/components/calc/results/transfer/exempt-gross-gain";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { isGbPartCard } from "@/components/calc/results/transfer/gb-part-card";
import { multiFormPropertyIdOf } from "@/components/calc/results/transfer/multi-result-groups";
import {
  splitAcqBasisFormula,
  splitAcqBasisView,
  splitAcqModeLabel,
  splitCauseLabel,
  splitRateBasisNote,
  splitHouseBasisRateNote,
  splitRateBasisDateText,
  splitRateHoldingLines,
  splitSaleApportionLines,
  summarizeSplitGain,
  type SplitGainPartSummary,
} from "@/lib/tax-engine/transfer-tax-split-display";
import { lossOffsetGiverText } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitNotOwnedHeaderNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { multiTransferFinalDue } from "@/lib/calc/result-headline-tax";
import type { SplitGainResult } from "@/lib/tax-engine/types/transfer-split-gain.types";
import { phdConvertedPriceName } from "@/components/calc/results/transfer/phd-housing-term";
import {
  REGULATED_ASSUMPTION_TITLE,
  regulatedAssumptionFooter,
  regulatedAssumptionRowHead,
  regulatedAssumptionRowVerdict,
  type RegulatedAssumptionPdfGroup,
} from "@/lib/calc/regulated-area-assumption-text";
import {
  splitCarryoverAcquisitionText,
  splitCarryoverApportionText,
  splitCarryoverEstimatedExpenseText,
  splitCarryoverNotices,
  splitCarryoverDebtNotices,
  splitCarryoverVerdictText,
  splitCarryoverView,
} from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import { lthdRateShownInPdf } from "./lthd-rate-label";
import { rental973RateLabel } from "./lthd-rate-label";
import { relatedPartyPriceViews } from "@/lib/tax-engine/related-party-price-display";
import { buyerPaidTaxPdfLines } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { buildRelatedPartyWarnings } from "@/lib/tax-engine/related-party-price-notices";

// ─── 세금 유형별 상세 섹션 ────────────────────────────────────────

/** 공제의 이름 — 2028.1.1. 이후 양도 결과에는 `lthdName`이 실린다. */
const lthdNameOf = (r: R): string => (typeof r.lthdName === "string" ? r.lthdName : "장기보유특별공제");

export function TransferSection({ r, selectedSectionIds, phdApartment, headRows, codeRows, filingNotes = [], confirmLines = [] }: { r: R; selectedSectionIds?: string[]; phdApartment?: boolean; headRows?: { label: string; value: string }[]; codeRows?: { label: string; value: string }[]; filingNotes?: string[]; confirmLines?: readonly string[] }) {
  if (bool(r.isExempt)) return null;
  // calculation 대표 노드 — 선택 필터(POST) 적용 시 미포함이면 null (계산 내역, 검토 U1)
  if (selectedSectionIds !== undefined && !selectedSectionIds.includes("calculation")) return null;
  // Round 11 (2026-05-07): 양도세 신고서 양식 통일 — FilingFormTable과 동일 흐름.
  const transferGain = (num(r.transferGain) ?? 0) as number;
  const ltdAmount = (num(r.longTermHoldingDeduction) ?? 0) as number;
  // 장기임대주택 거주주택 특례(§155⑳·§154⑩)는 신고서 표(`FilingFormTableHelpers`)와 같은 순서다 —
  // 양도차익(전체) − 장특 = §95① 양도소득금액, 엔진 `taxableGain`은 이미 **과세대상 양도소득금액**이라 다시 장특을 빼면 0이 된다(S06-8).
  const rhDetail = r.rentalHousingExceptionDetail as { applied?: boolean; scenarioId?: string } | undefined;
  const isRH = rhDetail?.applied === true;
  // 함께 양도·다건 어댑터는 자산별 소득금액 합 + 장특 합을 따로 싣는다 — 있으면 그 값이 정본(화면 신고서 표 합계 열과 같은 축).
  // 어댑터의 `taxableGain`은 자산별 `transferGain`의 합이라 고가주택(전체 차익)·비과세(0)·입주권 안분(과세분)이 섞여 양도소득금액이 틀어졌다.
  const taxableGain = (isRH ? transferGain : (num(r.aggregateTaxableGain) ?? num(r.taxableGain) ?? transferGain)) as number;
  const incomeAmount = isRH ? transferGain - ltdAmount : Math.max(0, taxableGain - ltdAmount);
  // «전체 양도차익» — 합산 어댑터는 비과세·입주권 안분분을 뺀 `transferGain` 대신 자산별 leaf 합(`aggregateGrossGain`)을 싣는다(화면 합계 열과 같은 축). 없으면(단건·구 이력) 종전 값.
  const grossGain = (isRH ? transferGain : (num(r.aggregateGrossGain) ?? transferGain)) as number;
  // 장특 «율» — 합산(어댑터가 `aggregateTaxableGain`을 실은 일괄·다건)은 율을 적지 않는다: 자산마다 법정 공제율이 달라
  // 공제액 ÷ 과세대상 합은 어느 자산의 율도 아닌 섞인 값이다(사용자 결정 2026-11-22). 율은 단건·구 이력에서만.
  const aggTaxable = num(r.aggregateTaxableGain);
  // 가업상속공제 자산 §95④ 후단은 부분별 율이라 하나의 «(%)»로 쓰지 않는다(`lthdRateShownInPdf`).
  const showLthRate = lthdRateShownInPdf(r, !(!isRH && aggTaxable !== undefined));
  const reducibleIncome = (num(r.reducibleIncome) ?? 0) as number;
  // 함께 양도·다건 어댑터(`aggregateToFilingResult`)는 자산별 ⑲의 합을 따로 싣는다(US-67) — 있으면 그 값이 정본(화면 신고서 표 합계 열과 같은 함수).
  // §161 경로(`isRH`)의 ⑲는 비과세분 차감 전 `incomeAmount`가 아니라 과세대상 양도소득금액(엔진 `taxableGain`)이다 — 화면 신고서 ⑲와 같은 인자(소득세법 §90①의 B).
  const eligible19 = num(r.aggregateReductionEligibleIncome) ?? reductionEligibleIncome(
    r.reductionTypeApplied as string | undefined,
    isRH ? (num(r.taxableGain) ?? 0) : incomeAmount,
    reducibleIncome,
    (r.replacementLandDetail as { eligibleTransferIncome?: number } | undefined)?.eligibleTransferIncome,
    num(r.eligibleIncomeAfterLoss),
    reductionPartWiseOf(r.reductionTypeApplied as string | undefined, r as ReductionPartWiseSource)?.eligibleIncome,
  );
  // 신고서 코드 칸(③·⑯·㉑·㉒) — 화면 신고서 표 행과 같은 라벨·값(`buildFilingCodePdfRows`). PDF가 다시 계산하지 않는다.
  const codeRowsOf = (head: string) => {
    const prefix = r.lthdName ? renameLthdText(head) : head; // 2028.1.1. 이후는 항목명이 새 이름이다
    return (codeRows ?? []).filter((row) => row.label === prefix || row.label.startsWith(`${prefix} `));
  };
  const codeLines = (prefix: string) => codeRowsOf(prefix).map((row, i) => (
    <View key={`cr-${prefix}-${i}`} style={s.row}><Text style={s.lbl}>{row.label}</Text><Text style={s.val}>{row.value}</Text></View>
  ));
  // 소득금액 감면대상 = 소득금액차감방식(§90②) 11개 조문 합 — 화면 신고서 표 ⑳(`FilingFormTableHelpers`)와 같은 헬퍼.
  // 종전에는 `new993Detail`만 읽어 §99·§98의8·하이브리드 차감이 0으로 찍혔다(NH-53).
  // 함께 양도·다건 어댑터(`aggregateToFilingResult`)는 단건 detail이 없어 합산 엔진 적용액 합을 따로 싣는다(NH-65) — 있으면 그 값이 정본.
  const incomeDeduction = num(r.aggregateIncomeDeductionReducible) ?? incomeDeductionReducible(r as unknown as TransferTaxResult);
  // 「감면후 소득금액」에서 빼는 것은 **§90②(소득금액 차감방식)뿐**이다.
  // §90①(세액감면방식)은 세액을 감면할 뿐 소득금액을 줄이지 않는다
  // — 별지84호 본 서식 ⑧ 과세표준 = ④+⑤−⑥−⑦에서 차감 대상 ⑥은 「소득감면대상 소득금액」이고,
  //   작성방법 6번이 이를 §90② 적용 시로 한정한다.
  // 종전에는 세액감면분(reducibleIncome)까지 빼서 화면(DetailedStatementHelpers)과 어긋났다.
  // 합산(일괄)은 §102② 통산 後 양도소득금액이 출발점이다(다건 PDF와 같다). 어댑터 필드가 없는 단건·구 이력은 종전 값.
  const aggIncomeAfterOffset = isRH ? undefined : num(r.aggregateIncomeAfterOffset);
  const incomeAmountAfter = isRH ? ((num(r.taxableGain) ?? 0) as number) : Math.max(0, (aggIncomeAfterOffset ?? incomeAmount) - incomeDeduction);
  // 일괄 «양도소득금액» 표시 — 통산 前 자산별 합(차손 자산이 있으면 음수 가능). 0으로 접으면 아래 통산·소멸 차손이 어디서 왔는지 안 보인다.
  const incomeAmountShown = !isRH && aggTaxable !== undefined ? aggTaxable - ltdAmount : incomeAmount;
  // 「비과세 양도소득금액」 — 단건 §155⑳는 엔진 `nontaxableGainAmount`, 함께 양도 어댑터는 자산 열 leaf 합(`aggregateNontaxableIncome` · 화면 합산 표 합계 열과 같다 · R-c06-04).
  //   합산의 양도소득금액(`aggTaxable − 장특`)·통산 후 양도소득금액은 이 몫을 빼기 전이고, 이 행에서 뺀다(감면후 소득금액은 종전 값 그대로).
  const nontaxableIncome = (num(r.aggregateNontaxableIncome) ?? num(r.nontaxableGainAmount) ?? 0) as number;
  const aggUnusedLoss = (num(r.aggregateUnusedLoss) ?? 0) as number;
  const aggLossTable = Array.isArray(r.aggregateLossOffsetTable) ? (r.aggregateLossOffsetTable as R[]) : [];
  const showLossOffset = aggIncomeAfterOffset !== undefined && (aggLossTable.length > 0 || aggUnusedLoss > 0);
  // 농특세 총액 echo가 정본 — 소득금액차감 detail 합은 총액 echo가 없는 옛 저장 결과 전용 폴백(화면 `resolveRuralSurtax`와 같은 순서).
  const ruralSurtax = (num(r.ruralSurtax) ?? incomeDeductionRuralSurtax(r as unknown as TransferTaxResult)) as number;
  // NH-38 — 농특세 미납분 납부지연가산세(엔진 echo · 소득세 가산세와 별도 줄)
  const ruralPenalty = (r as unknown as TransferTaxResult).ruralSurtaxDelayedPenalty?.penalty ?? 0;
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55 · 엔진 totalTax에 포함)
  const localPenalty = (r as unknown as TransferTaxResult).localIncomePenalty?.total ?? 0;
  /**
   * ㉘ 가산세액 — **두 축의 합**이다(「소득세법」 제92조 제3항 제3호).
   *   · `r.penaltyTax`    : 「소득세법」 제114조의2 환산가액적용가산세
   *   · `r.penaltyDetail` : 「국세기본법」 제47조의2~제47조의4 신고불성실·납부지연
   *
   * 🔴 G-01: 종전에는 §114조의2분만 실어, **같은 PDF의 총 납부세액 카드와 어긋났다**
   * (총액은 엔진 `totalTax`이고 그 안에는 국기법분이 들어 있다 —
   *  `transfer-tax-finalize.ts:502`). 화면 신고서 표는 이미 두 축을 합산한다
   * (`components/calc/results/transfer/FilingFormTableHelpers.ts:657` — 같은 식).
   */
  const penaltyDetailTotal = ((r.penaltyDetail as { totalPenalty?: number } | undefined)
    ?.totalPenalty ?? 0) as number;
  const penaltyTax = ((num(r.penaltyTax) ?? 0) as number) + penaltyDetailTotal;
  const determinedTax = (num(r.determinedTax) ?? 0) as number;
  const totalDeterminedTax = determinedTax + penaltyTax;
  // 단건은 echo 하나, 집계(일반건물·일괄·다건)는 카드별 여러 장 — 카드 라벨을 붙여 각각 그린다
  const donorViews = resultDonorBuiltEchoes(r as Parameters<typeof resultDonorBuiltEchoes>[0]).flatMap(({ label, echo }) => {
    const v = donorBuiltPenaltyView(echo);
    return v ? [{ label, view: v }] : [];
  });
  // 이월과세 × 당초 증여 채무 부분(매입분) — 시나리오 A로 나누어 계산했으면 한 줄(화면 상세명세서와 같은 문장 정본). 서버 PDF에는 비교 카드가 들어가지 않아 이 줄이 유일한 표지다.
  const purchasedPartLines = ((r.purchasedPartEchoes as PurchasedPartEchoEntry[] | undefined) ?? []).map(({ label, split }) => ({ label, line: carryoverPurchasedPartLine(split) }));
  // 일체 주택 본인 신축 §114조의2(건물분) — 화면과 같은 문장 정본. 단건은 echo 하나, 집계 어댑터는 카드별 목록.
  const selfViews = resultSelfBuiltEchoes(r as Parameters<typeof resultSelfBuiltEchoes>[0]).flatMap(({ label, echo }) => {
    const v = selfBuiltPenaltyView(echo);
    return v ? [{ label, view: v }] : [];
  });
  const relatedPartyEcho = r.relatedPartyPriceAdjustment as Parameters<typeof relatedPartyPriceViews>[0];
  const relatedPartyViews = relatedPartyPriceViews(relatedPartyEcho);
  // 화면 「확인이 필요한 사항」의 가격 조정 고지(증여세 확인·§101① 반대 방향). 문서의 「확인이 필요한 사항」(`confirmLines`)에 있으면 주석에서는 빠진다.
  // 「[양도측]/[취득측]」 확인 필요 고지는 위 미적용 줄(statusLine)이 같은 사유를 이미 담는다 — 조정을 적용한 쪽(나목 처분 모름 등)은 그 줄이 없어 여기서 밝힌다.
  const relatedPartyNotices = relatedPartyEcho
    ? buildRelatedPartyWarnings(relatedPartyEcho).filter(
        (w) => !w.startsWith("[") || (w.startsWith("[양도측]") && relatedPartyEcho.sale?.applied) || (w.startsWith("[취득측]") && relatedPartyEcho.purchase?.applied),
      )
    : [];
  /*
   * 「계산 상세 주석」 — 신고서 양식에는 항목명·금액만 둔다(2026-12-18 사용자 요청). 종전에 신고서 표 안에 섞여 있던 ※ 줄을 여기 모은다:
   * 화면 신고서 칸 주석(`filingNotes` — 뷰가 `buildFilingNotePdfLines`로 만든다) · 특수관계인 가격 조정(칸 주석에 같은 산식이 있으면 생략) ·
   * 증여자·본인 신축 가산세 산식·고지 · 이월과세 매입분 줄.
   */
  const label = (l: string | undefined, line: string, always = true) => (l && always ? `[${l}] ${line}` : line);
  const noteLines = [
    ...filingNotes,
    ...buyerPaidTaxPdfLines(r.buyerPaidTaxAddition as Parameters<typeof buyerPaidTaxPdfLines>[0], filingNotes),
    ...relatedPartyViews
      .filter((v) => !(v.applied && v.formula && filingNotes.some((n) => n.includes(v.formula!))))
      .map((v) => {
        if (v.applied && v.formula) return `${v.formula} — ${v.law}`;
        // 확인 필요 사유는 「확인이 필요한 사항」의 「[양도측]/[취득측]」 줄이 싣는다 — 여기에는 거래대가를 그대로 썼다는 사실만 남긴다.
        const shown = confirmLines.some((l) => v.statusLine?.endsWith(l.replace(/^\[[^\]]+\] /, "")));
        return `${v.title}: ${shown ? `${v.priceLabel}은 거래대가 ${fmt(v.contractPrice)} 그대로입니다.` : v.statusLine}`;
      }),
    ...relatedPartyNotices,
    ...donorViews.flatMap(({ label: l, view }) => [...view.formulaLines, view.notice].map((line) => label(l, line))),
    ...purchasedPartLines.map(({ label: l, line }) => label(l, line, purchasedPartLines.length > 1)),
    ...selfViews.flatMap(({ label: l, view }) => [...view.formulaLines, view.notice].map((line) => label(l, line))),
  ];
  return (
    <>
      <Text style={s.sectionTitle}>신고서 양식</Text>
      <View style={s.table}>
        {num(r.transferPrice) !== undefined && (<View style={s.row}><Text style={s.lbl}>양도가액</Text><Text style={s.val}>{fmt(r.transferPrice)}</Text></View>)}
        {num(r.acquisitionPrice) !== undefined && (<View style={s.row}><Text style={s.lbl}>취득가액</Text><Text style={s.val}>{fmt(r.acquisitionPrice)}</Text></View>)}
        {/* 화면 신고서 표와 같은 값(`buildFilingHeadPdfRows`) — 주석은 아래 「계산 상세 주석」 */}
        {headRows?.map((row, i) => (
          <View key={`head${i}`} style={s.row}><Text style={s.lbl}>{row.label}</Text><Text style={s.val}>{row.value}</Text></View>
        ))}
        <View style={s.row}><Text style={s.lbl}>전체 양도차익</Text><Text style={s.val}>{fmt(grossGain)}</Text></View>
        {taxableGain !== grossGain && (<View style={s.row}><Text style={s.lblSub}>과세대상 양도차익</Text><Text style={s.val}>{fmt(taxableGain)}</Text></View>)}
        {num(r.longTermHoldingRate) !== undefined && (<View style={s.row}>{showLthRate ? <Text style={s.lbl}>{`${lthdNameOf(r)} (`}{rental973RateLabel(r) ?? fmtRate(r.longTermHoldingRate)})</Text> : <Text style={s.lbl}>{lthdNameOf(r)}</Text>}<Text style={s.val}>{ltdAmount > 0 ? `- ${fmt(ltdAmount)}` : "해당없음"}</Text></View>)}
        {codeLines(FILING_CODE_ROW_LABEL.lthdCode)}
        <View style={s.row}><Text style={s.lbl}>양도소득금액</Text><Text style={s.val}>{fmt(incomeAmountShown)}</Text></View>
        {showLossOffset && (<View style={s.row}><Text style={s.lbl}>통산 후 양도소득금액</Text><Text style={s.val}>{fmt((aggIncomeAfterOffset ?? 0) + nontaxableIncome)}</Text></View>)}
        {showLossOffset && aggUnusedLoss > 0 && (<View style={s.row}><Text style={s.lblSub}>소멸 차손 (이월 불인정)</Text><Text style={s.val}>- {fmt(aggUnusedLoss)}</Text></View>)}
        {nontaxableIncome > 0 && (<View style={s.row}><Text style={s.lblSub}>비과세 양도소득금액</Text><Text style={s.val}>- {fmt(nontaxableIncome)}</Text></View>)}
        <View style={s.row}><Text style={s.lbl}>세액감면대상금액</Text><Text style={s.val}>{eligible19 > 0 ? fmt(eligible19) : "0"}</Text></View>
        <View style={s.row}><Text style={s.lbl}>소득금액 감면대상</Text><Text style={s.val}>{incomeDeduction > 0 ? fmt(incomeDeduction) : "0"}</Text></View>
        {codeLines("감면종류·감면율")}
        <View style={s.row}><Text style={s.lbl}>감면후 소득금액</Text><Text style={s.val}>{fmt(incomeAmountAfter)}</Text></View>
        {num(r.basicDeduction) !== undefined && (<View style={s.row}><Text style={s.lbl}>기본공제</Text><Text style={s.val}>{(r.basicDeduction as number) > 0 ? `- ${fmt(r.basicDeduction)}` : "0"}</Text></View>)}
        {num(r.taxBase) !== undefined && (<View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>)}
        {codeLines("세율구분 코드")}
        {num(r.calculatedTax) !== undefined && (<View style={s.row}><Text style={s.lbl}>{calculatedTaxLabel(r)}</Text><Text style={s.val}>{fmt(r.calculatedTax)}</Text></View>)}
        {/* 일괄 어댑터는 reductionType을 싣지 않는다 — 빈 괄호 «감면세액 ()»를 찍지 않는다(pdf-transfer-08) */}
        {num(r.reductionAmount) !== undefined && (r.reductionAmount as number) > 0 && (<View style={s.row}><Text style={s.lbl}>{str(r.reductionType) ? `감면세액 (${str(r.reductionType)})` : "감면세액"}</Text><Text style={s.val}>- {fmt(r.reductionAmount)}</Text></View>)}
        <View style={s.rowBg}><Text style={s.lbl}>결정세액</Text><Text style={s.valAccent}>{fmt(determinedTax)}</Text></View>
        {penaltyTax > 0 && (<View style={s.row}><Text style={s.lbl}>가산세액</Text><Text style={s.val}>{fmt(penaltyTax)}</Text></View>)}
        <View style={s.rowBg}><Text style={s.lbl}>총결정세액</Text><Text style={s.valAccent}>{fmt(totalDeterminedTax)}</Text></View>
        {ruralSurtax > 0 && (<View style={s.row}><Text style={s.lbl}>농어촌특별세</Text><Text style={s.val}>{fmt(ruralSurtax)}</Text></View>)}
        {codeLines("소득세 감면세액")}
        {/* NH-38 — 농특세 미납분 납부지연가산세(소득세 가산세와 별도 줄) */}
        {ruralPenalty > 0 && (<View style={s.row}><Text style={s.lbl}>농어촌특별세 납부지연가산세</Text><Text style={s.val}>{fmt(ruralPenalty)}</Text></View>)}
        {localPenalty > 0 && (<View style={s.row}><Text style={s.lbl}>지방소득세 가산세</Text><Text style={s.val}>{fmt(localPenalty)}</Text></View>)}
        {num(r.localIncomeTax) !== undefined && (<View style={s.rowLast}><Text style={s.lbl}>{localTaxLabel(r)}</Text><Text style={s.val}>{fmt(r.localIncomeTax)}</Text></View>)}
      </View>
      {showLossOffset && <LossOffsetTable lossTable={aggLossTable} />}
      <TransferSplitSection r={r} phdApartment={phdApartment} />
      <PdfNoteSection lines={noteLines} localTaxOf={[r, r.amendmentDetail]} confirmLines={confirmLines} />
    </>
  );
}

/** 지방소득세 줄 — 값은 감면 뒤 금액이다. 소득세의 10%와 다른 결과는 세율 근거를 라벨에 적는다. */
function localTaxLabel(r: R): string {
  return r.localIncomeTaxDetail ? "지방소득세 결정세액 (지방세법 §103의3 세율)" : "지방소득세 산출세액";
}

/**
 * «산출세액 (율)» — 엔진 `appliedRate`는 이미 중과를 포함한 실효세율이다(transfer-tax-rate-calc `baseRate + additionalRate`).
 * 종전 «52% + 중과 10%»는 중과를 두 번 적어 62%로 읽혔다 — 화면 신고서 ⑨(`fmtRatePct`)·상세명세서처럼 율 하나에 «(중과 포함)» 표지만 단다.
 * 율이 0(세율군이 둘 이상인 일괄 — 단일 세율 없음)이면 «(0%)»를 찍지 않는다(pdf-transfer-03).
 */
function calculatedTaxLabel(r: R): string {
  const rate = (num(r.appliedRate) ?? 0) > 0 ? fmtRate(r.appliedRate) : undefined;
  const surcharged = (num(r.surchargeRate) ?? 0) > 0 ? " (중과 포함)" : "";
  return rate ? `산출세액 (${rate}${surcharged})` : `산출세액${surcharged}`;
}

/** §102② 양도차손 통산 내역 표 — 다건·일괄 PDF 공용(자산 id 또는 라벨 → 받는 자산). 행이 없으면 아무것도 그리지 않는다. */
function LossOffsetTable({ lossTable }: { lossTable: R[] }) {
  if (lossTable.length === 0) return null;
  return (
    <>
      <Text style={s.sectionTitle}>양도차손 통산 내역 (§102②)</Text>
      <View style={s.table}>
        {lossTable.map((row, i) => (
          <View key={i} style={i === lossTable.length - 1 ? s.rowLast : s.row}>
            <Text style={s.lbl}>
              [{lossOffsetGiverText(str(row.fromPropertyId) ?? "", str(row.fromPart) as Parameters<typeof lossOffsetGiverText>[1])}] → [{str(row.toPropertyId) ?? ""}]{" "}
              ({str(row.scope) === "same_group" ? "동일그룹" : "타군안분"})
            </Text>
            <Text style={s.val}>- {fmt(row.amount)}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

export function TransferSplitSection({ r, phdApartment }: { r: R; phdApartment?: boolean }) {
  const sd = r.splitDetail as R | undefined;
  const phd = r.preHousingDisclosureDetail as R | undefined;
  const phdProviso = phd?.sec164_8 as Sec164_8AppliedDetail | undefined;
  if (!sd) return null;
  const land = sd.land as R;
  const bldg = sd.building as R;
  const nb = sd.nonBusinessLandPart as { excessArea: number; gain: number; taxableGainAfterProration?: number; longTermDeduction: number; lthdExcluded2028?: true } | undefined;
  /**
   * 파트별 산정방식·취득가액·필요경비는 화면(카드·신고서·명세서)과 **같은 정본**(`summarizeSplitGain`)을 읽는다.
   * 종전에는 취득가액 행을 「환산취득가」로 못 박고 개산공제만 보여, 실거래가 파트·감정가액 파트·§97②2호 단서(swap) 파트가
   * 화면과 다르게 적혔다. 구 이력(파트 `acqMode` echo 부재)은 종전 표를 그대로 쓴다.
   * 소유 판정(`partOf` — `summary.parts`는 `selfOwns`로 거른 소유 파트)은 구 이력에도 건다 — 종전에는 `modern`일 때만 걸려
   * 구 이력의 타인 소유 파트 값이 표지 없이 찍혔다(계획서 `split-owner-nonowned-part-display.plan.md`).
   */
  const summary = summarizeSplitGain(sd as unknown as SplitGainResult);
  const modern = summary.parts.length > 0 && summary.parts.every((p) => p.mode !== undefined);
  const partOf = (key: "land" | "building"): SplitGainPartSummary | undefined => summary.parts.find((p) => p.key === key);
  const cell = (key: "land" | "building", pick: (p: SplitGainPartSummary) => string) => {
    const p = partOf(key);
    return p ? pick(p) : "-"; // 소유자 분리의 비소유 파트(타인 소유)는 값을 싣지 않는다
  };
  const ownerNote = (key: "land" | "building") => (partOf(key) ? "" : splitNotOwnedHeaderNote(sd as unknown as SplitGainResult, key));
  const swapParts = summary.parts.filter((p) => p.swapApplied);
  const carryover = splitCarryoverView(sd as unknown as SplitGainResult);
  return (
    <>
      <Text style={s.sectionTitle}>토지/건물 분리 내역 (§164⑤·§166⑥)</Text>
      {phd && (
        <View style={s.table}>
          <View style={s.row}><Text style={s.lbl}>취득시 토지+건물 기준시가 합계</Text><Text style={s.val}>{fmt(phd.sumAtAcquisition)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>최초공시일 토지+건물 기준시가 합계</Text><Text style={s.val}>{fmt(phd.sumAtFirstDisclosure)}</Text></View>
          {phdProviso && (
            <>
              <View style={s.row}><Text style={s.lbl}>전기 토지+건물 기준시가 합계</Text><Text style={s.val}>{fmt(Math.floor(phdProviso.priorSum))}</Text></View>
              <View style={s.row}><Text style={s.lbl}>§164⑧ 준용 분모 (보유월수 {phdProviso.holdingMonths} ÷ 조정월수 {phdProviso.adjustMonths})</Text><Text style={s.val}>{fmt(phdProviso.denominator)}</Text></View>
            </>
          )}
          <View style={s.rowBg}><Text style={s.lbl}>{phdConvertedPriceName(phdApartment)} (취득시)</Text><Text style={s.valAccent}>{fmt(phd.estimatedHousingPriceAtAcquisition)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>총 환산취득가</Text><Text style={s.val}>{fmt(phd.totalEstimatedAcquisitionPrice)}</Text></View>
        </View>
      )}
      <View style={s.table}>
        <View style={[s.row, { backgroundColor: "#f3f4f6" }]}>
          <Text style={{ ...s.lbl, flex: 2 }}> </Text>
          <Text style={{ ...s.val, flex: 1, textAlign: "center" }}>토지{ownerNote("land")}</Text>
          <Text style={{ ...s.val, flex: 1, textAlign: "center" }}>건물{ownerNote("building")}</Text>
        </View>
        {modern && (
          <View style={s.row}>
            <Text style={{ ...s.lbl, flex: 2 }}>취득 방식</Text>
            <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => splitAcqModeLabel(p.mode!))}</Text>
            <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => splitAcqModeLabel(p.mode!))}</Text>
          </View>
        )}
        {/* D1-3 — 토지·건물 취득원인이 다를 때만(엔진 `mixedCause`) 원인·세율 기산일 행(화면 카드와 같은 문구). */}
        {modern && summary.mixedCause && (
          <>
            <View style={s.row}>
              <Text style={{ ...s.lbl, flex: 2 }}>취득 원인</Text>
              <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => splitCauseLabel(p.acquisitionCause!))}</Text>
              <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => splitCauseLabel(p.acquisitionCause!))}</Text>
            </View>
            {/* 세율 기산일은 엔진이 파트별 기산일로 세율을 판정했을 때만(`rateBasisShown`). */}
            {summary.rateBasisShown && (
              <View style={s.row}>
                <Text style={{ ...s.lbl, flex: 2 }}>세율 기산일 (소득세법 §104②)</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => splitRateBasisDateText(p))}</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => splitRateBasisDateText(p))}</Text>
              </View>
            )}
            {summary.rateBasisShown && summary.parts.map((p) => {
              const note = splitRateBasisNote(p, partOf("building")?.acquisitionCause);
              return note ? (
                <View key={p.key} style={s.row}>
                  <Text style={{ ...s.lbl, flex: 4 }}>{`${p.label} 세율 기산일: ${note}`}</Text>
                </View>
              ) : null;
            })}
          </>
        )}
        {/* 구주택 멸실·신축 통산(해석 (5)) — 토지 세율 보유기간의 두 구간·합산 개월·환산 기산일(화면 카드와 같은 문구). `mixedCause`와 무관. */}
        {summary.parts.some((p) => p.rateHoldingAggregation) && (
          <>
            <View style={s.row}>
              <Text style={{ ...s.lbl, flex: 4 }}>토지 세율 보유기간 — 구주택 멸실·신축 통산 (서면법규과-1222 · 사전-2023-법규재산-0097)</Text>
            </View>
            {splitRateHoldingLines(sd as unknown as SplitGainResult).map((line, i) => (
              <View key={i} style={s.row}>
                <Text style={{ ...s.lbl, flex: 4 }}>{line}</Text>
              </View>
            ))}
          </>
        )}
        <View style={s.row}>
          <Text style={{ ...s.lbl, flex: 2 }}>양도가액</Text>
          <Text style={{ ...s.val, flex: 1 }}>{modern ? cell("land", (p) => fmt(p.transferPrice)) : partOf("land") ? fmt(land.transferPrice) : "-"}</Text>
          <Text style={{ ...s.val, flex: 1 }}>{modern ? cell("building", (p) => fmt(p.transferPrice)) : partOf("building") ? fmt(bldg.transferPrice) : "-"}</Text>
        </View>
        {/* 양도가액 안분 산식 · 토지 세율을 주택부수토지 보유기간으로 정한 이유 — 화면 카드와 같은 leaf(없으면 빈 배열). */}
        {[...splitSaleApportionLines(sd as unknown as SplitGainResult), splitHouseBasisRateNote(sd as unknown as SplitGainResult)].filter(Boolean).map((line, i) => (
          <View key={`why-${i}`} style={s.row}>
            <Text style={{ ...s.lblSub, flex: 1 }}>{line}</Text>
          </View>
        ))}
        {modern ? (
          <>
            {/* 취득가액 — 엔진이 **차감한** 값이다(§97②2호 단서 swap 파트는 0). */}
            <View style={s.row}>
              <Text style={{ ...s.lbl, flex: 2 }}>취득가액</Text>
              <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => fmt(p.acquisitionDeducted))}</Text>
              <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => fmt(p.acquisitionDeducted))}</Text>
            </View>
            {/* D1-4·D2-4 — 영 §163⑨ 단서 1호(토지)·2호(건물) 비교가 적용된 파트: 화면 카드와 같은 문장. */}
            {summary.parts.map((p) => {
              const basis = splitAcqBasisView(p);
              return basis ? (
                <View key={`basis-${p.key}`} style={s.row}>
                  <Text style={{ ...s.lblSub, flex: 1 }}>{`${splitAcqBasisFormula(basis)} — ${basis.legalBasis}`}</Text>
                </View>
              ) : null;
            })}
            {/* 상속·증여 취득세 등 부대비용(영 §89①3호) — 화면 상세명세서·신고서와 같은 문장(리뷰 M-1) */}
            {summary.parts.map((p) => {
              const note = splitPartIncidentalNote(sd as unknown as SplitGainResult, p);
              return note ? (
                <View key={`incidental-${p.key}`} style={s.row}>
                  <Text style={{ ...s.lblSub, flex: 1 }}>{note}</Text>
                </View>
              ) : null;
            })}
            {summary.parts.some((p) => p.directExpenses > 0) && (
              <View style={s.row}>
                <Text style={{ ...s.lbl, flex: 2 }}>자본적지출·양도비 (필요경비)</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => (p.directExpenses > 0 ? fmt(p.directExpenses) : "-"))}</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => (p.directExpenses > 0 ? fmt(p.directExpenses) : "-"))}</Text>
              </View>
            )}
            {summary.parts.some((p) => p.appraisalDeduction > 0) && (
              <View style={s.row}>
                <Text style={{ ...s.lbl, flex: 2 }}>개산공제 (필요경비, §163⑥)</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("land", (p) => (p.appraisalDeduction > 0 ? fmt(p.appraisalDeduction) : "-"))}</Text>
                <Text style={{ ...s.val, flex: 1 }}>{cell("building", (p) => (p.appraisalDeduction > 0 ? fmt(p.appraisalDeduction) : "-"))}</Text>
              </View>
            )}
            {swapParts.map((p) => (
              <View key={p.key} style={s.row}>
                <Text style={{ ...s.lblSub, flex: 1 }}>
                  {p.label}: 「소득세법」 §97②2호 단서 — 환산취득가액 {fmt(p.acquisitionPrice)}을 차감하지 않고 자본적지출·양도비를 필요경비로 적용
                </Text>
              </View>
            ))}
            {/* 파트 이월과세(§97의2①) — 파트별 판정·기산일·취득가액 분해·증여세 상당액 안분·②3호 비교 (화면 카드·상세명세서·신고서와 같은 view). */}
            {carryover?.parts.map((p) => (
              <View key={`co-${p.key}`} style={s.row}>
                <Text style={{ ...s.lblSub, flex: 1 }}>
                  {`${splitCarryoverVerdictText(p)} — ${splitCarryoverAcquisitionText(p)}${splitCarryoverEstimatedExpenseText(p) ? ` — ${splitCarryoverEstimatedExpenseText(p)}` : ""} — ${splitCarryoverApportionText(carryover, p)}`}
                </Text>
              </View>
            ))}
            {/* 당초 증여 때 인수한 채무(T2) — 분자에서만 뺀 사실 고지(「확인 필요」 접두 없음). */}
            {carryover && splitCarryoverDebtNotices(carryover).map((n, i) => (
              <View key={`co-debt-${i}`} style={s.row}>
                <Text style={{ ...s.lblSub, flex: 1 }}>{n}</Text>
              </View>
            ))}
            {carryover && splitCarryoverNotices(carryover).map((n, i) => (
              <View key={`co-note-${i}`} style={s.row}>
                <Text style={{ ...s.lblSub, flex: 1 }}>{`확인 필요 — ${n}`}</Text>
              </View>
            ))}
          </>
        ) : (
          <>
            <View style={s.row}>
              <Text style={{ ...s.lbl, flex: 2 }}>환산취득가</Text>
              <Text style={{ ...s.val, flex: 1 }}>{partOf("land") ? fmt(land.acquisitionPrice) : "-"}</Text>
              <Text style={{ ...s.val, flex: 1 }}>{partOf("building") ? fmt(bldg.acquisitionPrice) : "-"}</Text>
            </View>
            {(partOf("land") && (num(land.appraisalDeduction) ?? 0) > 0) || (partOf("building") && (num(bldg.appraisalDeduction) ?? 0) > 0) ? (
              <View style={s.row}>
                <Text style={{ ...s.lbl, flex: 2 }}>개산공제 (필요경비, §163⑥)</Text>
                <Text style={{ ...s.val, flex: 1 }}>{partOf("land") && num(land.appraisalDeduction) ? fmt(land.appraisalDeduction) : "-"}</Text>
                <Text style={{ ...s.val, flex: 1 }}>{partOf("building") && num(bldg.appraisalDeduction) ? fmt(bldg.appraisalDeduction) : "-"}</Text>
              </View>
            ) : null}
          </>
        )}
        <View style={s.row}>
          <Text style={{ ...s.lbl, flex: 2 }}>양도차익</Text>
          <Text style={{ ...s.val, flex: 1 }}>{modern ? cell("land", (p) => fmt(p.gain)) : partOf("land") ? fmt(land.gain) : "-"}</Text>
          <Text style={{ ...s.val, flex: 1 }}>{modern ? cell("building", (p) => fmt(p.gain)) : partOf("building") ? fmt(bldg.gain) : "-"}</Text>
        </View>
        <View style={s.row}>
          <Text style={{ ...s.lbl, flex: 2 }}>보유연수</Text>
          <Text style={{ ...s.val, flex: 1 }}>{partOf("land") ? `${num(land.holdingYears)}년` : "-"}</Text>
          <Text style={{ ...s.val, flex: 1 }}>{partOf("building") ? `${num(bldg.holdingYears)}년` : "-"}</Text>
        </View>
        <View style={nb ? s.row : s.rowLast}>
          <Text style={{ ...s.lbl, flex: 2 }}>{lthdNameOf(r)}</Text>
          <Text style={{ ...s.val, flex: 1 }}>{partOf("land") ? fmt(land.longTermDeduction) : "-"}</Text>
          <Text style={{ ...s.val, flex: 1 }}>{partOf("building") ? fmt(bldg.longTermDeduction) : "-"}</Text>
        </View>
        {/* 배율 초과 부수토지(비사업용 토지) 파트(#17) — 위 토지 열은 기준면적 이내분이라 이 두 행을 더해야 자산 값과 맞는다(화면 분리 카드와 같은 echo). */}
        {nb && (
          <>
            <View style={s.row}>
              <Text style={{ ...s.lbl, flex: 2 }}>{`배율 초과 부수토지 ${nb.excessArea}㎡ (비사업용 토지) 과세 양도차익`}</Text>
              <Text style={{ ...s.val, flex: 2 }}>{fmt(nb.taxableGainAfterProration ?? nb.gain)}</Text>
            </View>
            <View style={s.rowLast}>
              <Text style={{ ...s.lbl, flex: 2 }}>{nb.lthdExcluded2028 ? "배율 초과 부수토지 공제 (배제 — 소득세법 §95④3호)" : "배율 초과 부수토지 장기보유특별공제 (표1)"}</Text>
              <Text style={{ ...s.val, flex: 2 }}>{fmt(nb.longTermDeduction)}</Text>
            </View>
          </>
        )}
      </View>
    </>
  );
}

export function TransferMultiSection({ r, selectedSectionIds, codeRows, filingNotes = [], confirmLines }: { r: R; selectedSectionIds?: string[]; codeRows?: { label: string; value: string; note?: string }[]; filingNotes?: string[]; confirmLines?: readonly string[] }) {
  // form-table(1차 소유)·summary(회귀호환 별칭) 대표 노드 — 둘 다 미포함일 때만 null (단일 렌더, 중복 없음)
  if (
    selectedSectionIds !== undefined &&
    !selectedSectionIds.includes("summary") &&
    !selectedSectionIds.includes("form-table")
  )
    return null;
  const props = Array.isArray(r.properties) ? (r.properties as R[]) : [];
  // 신고서 코드 칸(③·⑯·㉑·㉒) — 화면 합산 신고서 표 행과 같은 라벨·값(`buildFilingCodePdfRows`). 자산별 칸은 「라벨 — 자산」으로 나뉜다. PDF가 다시 계산하지 않는다.
  const codeLines = (prefix: string) => (codeRows ?? [])
    .filter((row) => { const head = r.lthdName ? renameLthdText(prefix) : prefix; return row.label === head || row.label.startsWith(`${head} `); })
    .map((row, i) => (<View key={`mcr-${prefix}-${i}`} style={s.row}><Text style={s.lbl}>{row.label}</Text><Text style={s.val}>{row.value}</Text></View>));
  // 통산 내역의 자산 id(스토어 `prop-타임스탬프-n`)를 사용자에게 보이는 자산 라벨로 — 화면 합산 표·일괄 어댑터와 같은 변환(pdf-transfer-05)
  const labelOf = (id: unknown) => str(props.find((p) => p.propertyId === id)?.propertyLabel) ?? str(id);
  const lossTable = (Array.isArray(r.lossOffsetTable) ? (r.lossOffsetTable as R[]) : [])
    .map((row) => ({ ...row, fromPropertyId: labelOf(row.fromPropertyId), toPropertyId: labelOf(row.toPropertyId) }));
  const comparedTax = str(r.comparedTaxApplied) ?? "none";

  // Round 11 (2026-05-07): 다건 모드 신고서 양식 통일 — 자산별 §99의3 reducible · 농특세 합산
  let aggReducibleIncome = 0;
  let aggNew993Reducible = 0;
  let aggRuralSurtax = 0;
  for (const p of props) {
    // D-13 — 자산별로 화면과 같은 헬퍼를 태운 뒤 합산한다(§77 계열은 「양도소득금액 전액」 분기)
    aggReducibleIncome += reductionEligibleIncome(
      p.reductionType as string | undefined,
      (num(p.income) ?? 0) as number,
      (num(p.reducibleIncome) ?? 0) as number,
      (p.replacementLandDetail as { eligibleTransferIncome?: number } | undefined)?.eligibleTransferIncome,
      num(p.eligibleIncomeAfterLoss),
      reductionPartWiseOf(p.reductionType as string | undefined, p as ReductionPartWiseSource)?.eligibleIncome,
    );
    const np = p.new993Detail as { isEligible?: boolean; reducibleTransferIncome?: number; ruralSurtax?: number } | undefined;
    // 소득금액 감면대상 = 합산 엔진이 자산별로 실제 뺀 금액(`incomeDeductionReducible` — 화면 신고서 표 ⑳과 같은 정본).
    // 종전에는 `new993Detail`만 읽어 §99·§98의8·하이브리드 차감이 0으로 찍혔다. echo가 없는 옛 저장 결과만 §99의3 detail로 후퇴한다.
    aggNew993Reducible += num(p.incomeDeductionReducible) ?? (np?.isEligible ? np.reducibleTransferIncome ?? 0 : 0);
    if (np?.isEligible) aggRuralSurtax += np.ruralSurtax ?? 0;
  }
  // 농특세 총액 echo가 정본(화면 합산 신고서 표 총액 칸과 같다) — detail 합은 총액 echo가 없는 옛 저장 결과 전용 폴백.
  aggRuralSurtax = num(r.ruralSurtax) ?? aggRuralSurtax;
  // 집계 가산세 2종(숫자 합계 · totalTax 포함)과 §111③ 정산 — 화면 `MultiTransferTaxSummaryCard`와 같은 필드.
  const aggRuralPenalty = num(r.ruralSurtaxDelayedPenalty) ?? 0;
  const aggLocalPenalty = num(r.localIncomePenalty) ?? 0;
  const priorPaid = num(r.priorPaidTax) ?? 0;
  const priorPaidLocal = num(r.priorPaidLocalTax) ?? 0;
  // 맨 아래 「납부할 세액」 — 맨 위 금액과 같은 정본 식(옛 저장 결과처럼 정산 필드가 없으면 싣지 않는다)
  const finalDue = num(r.settlementTotalDue) === undefined
    ? undefined
    : multiTransferFinalDue({
        settlementTotalDue: r.settlementTotalDue as number,
        ruralSurtax: num(r.ruralSurtax),
        ruralSurtaxDelayedPenalty: aggRuralPenalty,
        localIncomePenalty: aggLocalPenalty,
      });
  // G2-6 — 부분 비과세(고가주택·§155⑳)가 있으면 `totalTransferGain`은 안분 전 값이라 정본 leaf 합으로 3행을 낸다(요약 카드와 같은 규칙).
  //   자산 열 leaf는 화면 합산 신고서와 같다 — §155⑳ 부분과세 자산은 비과세가 양도소득금액 단계(R-c06-04). 판정에 쓰는 표지·시나리오만 더 싣는다.
  const stageOf = (p: R) => ({
    isExempt: bool(p.isExempt),
    exemptGrossGain: num(p.exemptGrossGain) as number | undefined,
    transferGain: (num(p.transferGain) ?? 0) as number,
    income: (num(p.income) ?? 0) as number,
    longTermHoldingDeduction: (num(p.longTermHoldingDeduction) ?? 0) as number,
    rentalHousingApplied: bool(p.rentalHousingApplied),
    rentalHousingScenarioId: str(p.rentalHousingScenarioId),
    splitDetail: p.splitDetail,
    redevelopmentDetail: p.redevelopmentDetail, // §166 결과의 `transferGain`은 안분 후 값 — 전체 양도차익 leaf가 분기 합을 읽는다
  }) as unknown as PerPropertyBreakdown;
  const aggGains = sumFilingStageGains(props.map(stageOf));
  const totalIncomeAfterOffset = (num(r.totalIncomeAfterOffset) ?? 0) as number;
  // D-14 — 세액감면분(aggReducibleIncome)은 소득금액에서 빼지 않는다(위 단건과 같은 근거)
  const incomeAmountAfter = Math.max(0, totalIncomeAfterOffset - aggNew993Reducible);
  const determinedTax = (num(r.determinedTax) ?? 0) as number;
  const penaltyTax = (num(r.penaltyTax) ?? 0) as number;
  const totalDeterminedTax = determinedTax + penaltyTax;
  // 일체 주택 본인 신축 §114조의2(건물분) — 자산별 echo (카드 라벨 = 자산 라벨)
  const selfViews = selfBuiltResultEchoes(props as unknown as Parameters<typeof selfBuiltResultEchoes>[0]).flatMap(({ label, echo }) => {
    const v = selfBuiltPenaltyView(echo);
    return v ? [{ label, view: v }] : [];
  });

  // 「계산 상세 주석」 — 신고서 표 안의 ※ 줄(본인 신축 가산세 산식·고지 · 자산별 취득가액 산정 근거)을 모은다(2026-12-18 — 신고서 양식은 항목명·금액만)
  const multiNoteLines = [
    ...filingNotes, // SR1225-130 — 뷰가 만든 건별 다주택 중과 판정 근거(자산 라벨 포함)
    ...selfViews.flatMap(({ label: l, view }) => [...view.formulaLines, view.notice].map((line) => (l ? `[${l}] ${line}` : line))),
    ...props.flatMap((p, idx) => acqBasisNotesOf(p).map((n) => `[${str(p.propertyLabel) ?? `자산 ${idx + 1}`}] 취득가액 — ${n}`)),
  ];
  return (
    <>
      <Text style={s.sectionTitle}>합산 신고서 양식</Text>
      <View style={s.table}>
        {/* 비과세 양도차손(gross < 0)이 낀 다건은 비과세 양도차익이 음수다 — `> 0`이면 else로 빠져 화면 요약 카드와 달라졌다(#3337 후속, 계획서 exempt-loss-pdf-multi-measure Q-1 a).
            음수면 화면 카드(`value={-exemptGain}`)처럼 부호를 뒤집어 찍는다(총 − (−N) = 과세대상). */}
        {aggGains.exempt !== 0 ? (
          <>
            <View style={s.row}><Text style={s.lbl}>총 양도차익</Text><Text style={s.val}>{fmt(aggGains.gross)}</Text></View>
            <View style={s.row}><Text style={s.lblSub}>비과세 양도차익</Text><Text style={s.val}>{aggGains.exempt > 0 && "- "}{fmt(Math.abs(aggGains.exempt))}</Text></View>
            <View style={s.row}><Text style={s.lblSub}>과세대상 양도차익</Text><Text style={s.val}>{fmt(aggGains.taxable)}</Text></View>
          </>
        ) : (
          <View style={s.row}><Text style={s.lbl}>총 양도차익</Text><Text style={s.val}>{fmt(r.totalTransferGain)}</Text></View>
        )}
        {num(r.totalLongTermHoldingDeduction) !== undefined && (r.totalLongTermHoldingDeduction as number) > 0 && (<View style={s.row}><Text style={s.lbl}>{lthdNameOf(r)}</Text><Text style={s.val}>- {fmt(r.totalLongTermHoldingDeduction)}</Text></View>)}
        {codeLines(FILING_CODE_ROW_LABEL.lthdCode)}
        {/* §155⑳ 부분과세 자산의 양도소득금액은 비과세 양도소득금액 차감 전이다(화면 합산 신고서·요약 카드와 같은 축) — 그 몫은 아래 행에서 뺀다. */}
        <View style={s.row}><Text style={s.lbl}>통산 후 양도소득금액</Text><Text style={s.val}>{fmt(totalIncomeAfterOffset + aggGains.nontaxableIncome)}</Text></View>
        {(num(r.unusedLoss) ?? 0) > 0 && (<View style={s.row}><Text style={s.lblSub}>소멸 차손 (이월 불인정)</Text><Text style={s.val}>- {fmt(r.unusedLoss)}</Text></View>)}
        {aggGains.nontaxableIncome > 0 && (<View style={s.row}><Text style={s.lblSub}>비과세 양도소득금액</Text><Text style={s.val}>- {fmt(aggGains.nontaxableIncome)}</Text></View>)}
        <View style={s.row}><Text style={s.lbl}>세액감면대상금액</Text><Text style={s.val}>{aggReducibleIncome > 0 ? fmt(aggReducibleIncome) : "0"}</Text></View>
        <View style={s.row}><Text style={s.lbl}>소득금액 감면대상</Text><Text style={s.val}>{aggNew993Reducible > 0 ? fmt(aggNew993Reducible) : "0"}</Text></View>
        {codeLines("감면종류·감면율")}
        <View style={s.row}><Text style={s.lbl}>감면후 소득금액</Text><Text style={s.val}>{fmt(incomeAmountAfter)}</Text></View>
        <View style={s.row}><Text style={s.lbl}>기본공제</Text><Text style={s.val}>{(num(r.basicDeduction) ?? 0) > 0 ? `- ${fmt(r.basicDeduction)}` : "0"}</Text></View>
        <View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>
        {codeLines("세율구분 코드")}
        {comparedTax !== "none" && (<><View style={s.row}><Text style={s.lblSub}>방법 A — 전체 누진</Text><Text style={s.val}>{fmt(r.calculatedTaxByGeneral)}</Text></View><View style={s.row}><Text style={s.lblSub}>방법 B — 세율군별</Text><Text style={s.val}>{fmt(r.calculatedTaxByGroups)}</Text></View></>)}
        <View style={s.row}><Text style={s.lbl}>산출세액{comparedTax !== "none" ? ` (${comparedTax === "groups" ? "방법 B" : "방법 A"} 적용)` : ""}</Text><Text style={s.val}>{fmt(r.calculatedTax)}</Text></View>
        {(num(r.reductionAmount) ?? 0) > 0 && (<View style={s.row}><Text style={s.lbl}>감면세액 합계</Text><Text style={s.val}>- {fmt(r.reductionAmount)}</Text></View>)}
        <View style={s.rowBg}><Text style={s.lbl}>결정세액</Text><Text style={s.valAccent}>{fmt(determinedTax)}</Text></View>
        {penaltyTax > 0 && (<View style={s.row}><Text style={s.lbl}>가산세액</Text><Text style={s.val}>{fmt(penaltyTax)}</Text></View>)}
        <View style={s.rowBg}><Text style={s.lbl}>총결정세액</Text><Text style={s.valAccent}>{fmt(totalDeterminedTax)}</Text></View>
        {/* 예정신고 기납부세액 정산(소득세법 §111③) — 화면 합산 결과 카드와 같은 라벨·부호(pdf-transfer-02) */}
        {priorPaid > 0 && (<View style={s.row}><Text style={s.lbl}>기납부세액</Text><Text style={s.val}>- {fmt(priorPaid)}</Text></View>)}
        {priorPaid > 0 && ((num(r.settlementRefund) ?? 0) > 0
          ? (<View style={s.row}><Text style={s.lbl}>환급세액 (국세)</Text><Text style={s.val}>{fmt(r.settlementRefund)}</Text></View>)
          : (<View style={s.row}><Text style={s.lbl}>이번에 납부할 세액</Text><Text style={s.val}>{fmt(r.settlementAdditionalPayable)}</Text></View>))}
        {aggRuralSurtax > 0 && (<View style={s.row}><Text style={s.lbl}>농어촌특별세</Text><Text style={s.val}>{fmt(aggRuralSurtax)}</Text></View>)}
        {codeLines("소득세 감면세액")}
        {/* NH-38·US-29 — 집계 totalTax에 들어가는 두 가산세(단건 표와 같은 라벨, pdf-transfer-06) */}
        {aggRuralPenalty > 0 && (<View style={s.row}><Text style={s.lbl}>농어촌특별세 납부지연가산세</Text><Text style={s.val}>{fmt(aggRuralPenalty)}</Text></View>)}
        <View style={finalDue === undefined ? s.rowLast : s.row}><Text style={s.lbl}>{localTaxLabel(r)}</Text><Text style={s.val}>{fmt(r.localIncomeTax)}</Text></View>
        {aggLocalPenalty > 0 && (<View style={s.row}><Text style={s.lbl}>지방소득세 가산세</Text><Text style={s.val}>{fmt(aggLocalPenalty)}</Text></View>)}
        {priorPaidLocal > 0 && (<View style={s.row}><Text style={s.lbl}>지방세 기납부 세액</Text><Text style={s.val}>- {fmt(priorPaidLocal)}</Text></View>)}
        {priorPaidLocal > 0 && ((num(r.settlementLocalRefund) ?? 0) > 0
          ? (<View style={s.row}><Text style={s.lbl}>환급세액 (지방소득세)</Text><Text style={s.val}>{fmt(r.settlementLocalRefund)}</Text></View>)
          : (<View style={s.row}><Text style={s.lbl}>이번에 납부할 지방소득세</Text><Text style={s.val}>{fmt(r.settlementLocalPayable)}</Text></View>))}
        {finalDue !== undefined && (<View style={s.rowLast}><Text style={s.lbl}>납부할 세액</Text><Text style={s.valAccent}>{fmt(finalDue)}</Text></View>)}
      </View>

      <LossOffsetTable lossTable={lossTable} />

      {props.length > 0 && (
        <>
          <Text style={s.sectionTitle}>자산별 신고서 양식</Text>
          {props.map((p, idx) => {
            const np = p.new993Detail as { isEligible?: boolean; reducibleTransferIncome?: number; ruralSurtax?: number } | undefined;
            const propIncome = (num(p.income) ?? 0) as number;
            /**
             * 고가주택 안분 후 과세대상 양도차익 (OH-62 형제) — `propGrossGain`은 안분 전 전체 차익이고
             * `income`은 안분 후 차익 − 장특공제다. 이 행이 없으면 「전체 양도차익 − 장특공제 ≠
             * 양도소득금액」이 된다. 역산은 화면 아코디언·신고서 어댑터와 같은 leaf다(#019).
             */
            const propGrossGain = effectiveGrossGain(stageOf(p));
            // 자산 열 leaf — §155⑳ 부분과세 자산은 단건 규약(과세대상 = 전체 양도차익 · 양도소득금액은 비과세 양도소득금액 차감 전 · R-c06-04).
            const propTaxableGain = filingTaxableGainOf(stageOf(p));
            const propNontaxableIncome = filingNontaxableIncomeOf(stageOf(p));
            const propReducibleIncome = reductionEligibleIncome(
              p.reductionType as string | undefined,
              propIncome,
              (num(p.reducibleIncome) ?? 0) as number,
              (p.replacementLandDetail as { eligibleTransferIncome?: number } | undefined)?.eligibleTransferIncome,
              num(p.eligibleIncomeAfterLoss),
              reductionPartWiseOf(p.reductionType as string | undefined, p as ReductionPartWiseSource)?.eligibleIncome,
            );
            const propNew993Reducible = num(p.incomeDeductionReducible) ?? ((np?.isEligible && np.reducibleTransferIncome) ? np.reducibleTransferIncome : 0);
            // 자산별 농특세 = 그 자산 엔진의 소득금액차감 감면 detail 합(§99의3·§99·§98의8·하이브리드 — 화면 신고서 표와 같은 헬퍼). 종전에는 `new993Detail`만 읽어 §99 등이 빠졌다.
            const propRuralSurtax = incomeDeductionRuralSurtax(p as unknown as TransferTaxResult);
            // 일반건물 분할 파트 판정 — 결과에는 폼 자산이 없어 자산별 상세(`generalBuildingDetailsByAsset`)의 부모 id 키로 일반건물 자산임을 알린다(`MultiGbAssetGroup`과 같은 키).
            const propIsGbPart = isGbPartCard(
              str(p.propertyId) ?? "",
              (r.generalBuildingDetailsByAsset as Record<string, unknown> | undefined)?.[multiFormPropertyIdOf(str(p.propertyId) ?? "")] ? { assetKind: "general_building" } : undefined,
            );
            // D-14 — 세액감면분은 소득금액에서 빼지 않는다(§90①은 세액만 감면)
            const propIncomeAfter = Math.max(0, propIncome - propNew993Reducible);
            return (
              <View key={idx} style={{ marginBottom: 8 }}>
                <Text style={{ fontSize: 8, fontWeight: 700, color: C.muted, marginBottom: 3 }}>{str(p.propertyLabel) ?? `자산 ${idx + 1}`}{bool(p.isExempt) ? "  [비과세]" : ""}</Text>
                {bool(p.isExempt) ? (
                  <Text style={{ fontSize: 8, color: C.muted, paddingLeft: 8 }}>{str(p.exemptReason) ?? "비과세 대상"}</Text>
                ) : (
                  <View style={s.table}>
                    {num(p.transferPrice) !== undefined && (<View style={s.row}><Text style={s.lbl}>양도가액</Text><Text style={s.val}>{fmt(p.transferPrice)}</Text></View>)}
                    {num(p.acquisitionPrice) !== undefined && (<View style={s.row}><Text style={s.lbl}>취득가액</Text><Text style={s.val}>{fmt(p.acquisitionPrice)}</Text></View>)}
                    {/* 필요경비 — 엔진 자산별 표시 echo(`PerPropertyBreakdown.necessaryExpense`, 양도가액 − 취득가액 − 양도차익과 같은 축).
                        종전엔 빠져 이 표가 「양도가액 − 취득가액 ≠ 양도차익」이었다(2026-10-11 #9). */}
                    {num(p.necessaryExpense) !== undefined && (<View style={s.row}><Text style={s.lbl}>필요경비</Text><Text style={s.val}>{fmt(p.necessaryExpense)}</Text></View>)}
                    <View style={s.row}><Text style={s.lbl}>전체 양도차익</Text><Text style={s.val}>{fmt(propGrossGain)}</Text></View>
                    {propTaxableGain !== propGrossGain && (<View style={s.row}><Text style={s.lblSub}>과세대상 양도차익</Text><Text style={s.val}>{fmt(propTaxableGain)}</Text></View>)}
                    {(num(p.longTermHoldingDeduction) ?? 0) > 0 && (<View style={s.row}><Text style={s.lbl}>{lthdNameOf(p)}</Text><Text style={s.val}>- {fmt(p.longTermHoldingDeduction)}</Text></View>)}
                    <View style={s.row}><Text style={s.lbl}>양도소득금액</Text><Text style={s.val}>{fmt(propIncome + propNontaxableIncome)}</Text></View>
                    {(num(p.lossOffsetFromSameGroup) ?? 0) > 0 && (<View style={s.row}><Text style={s.lblSub}>차손 통산 (동일그룹)</Text><Text style={s.val}>- {fmt(p.lossOffsetFromSameGroup)}</Text></View>)}
                    {(num(p.lossOffsetFromOtherGroup) ?? 0) > 0 && (<View style={s.row}><Text style={s.lblSub}>차손 통산 (타군안분)</Text><Text style={s.val}>- {fmt(p.lossOffsetFromOtherGroup)}</Text></View>)}
                    {propNontaxableIncome > 0 && (<View style={s.row}><Text style={s.lblSub}>비과세 양도소득금액</Text><Text style={s.val}>- {fmt(propNontaxableIncome)}</Text></View>)}
                    <View style={s.row}><Text style={s.lbl}>세액감면대상금액</Text><Text style={s.val}>{propReducibleIncome > 0 ? fmt(propReducibleIncome) : "0"}</Text></View>
                    <View style={s.row}><Text style={s.lbl}>소득금액 감면대상</Text><Text style={s.val}>{propNew993Reducible > 0 ? fmt(propNew993Reducible) : "0"}</Text></View>
                    <View style={s.row}><Text style={s.lbl}>감면후 소득금액</Text><Text style={s.val}>{fmt(propIncomeAfter)}</Text></View>
                    <View style={s.rowBg}><Text style={s.lbl}>과세표준 기여분</Text><Text style={s.valAccent}>{fmt(p.taxBaseShare)}</Text></View>
                    {/* 화면 아코디언·신고서 건별 열과 같은 값(`refCalculatedTax`·`refDeterminedTax`). 건별 `determinedTax`는 기본공제 전 단건 값이라 읽지 않는다(계획서 multi-per-asset-display-followup Q-1 a).
                        일반건물 분할 파트(토지·건물)는 화면이 참고 세액을 숨기는 규칙(`gb-part-card.ts`)을 따른다 — 파트 값의 합이 합계와 맞지 않는다. */}
                    {!propIsGbPart && num(p.refCalculatedTax) !== undefined && (<View style={s.row}><Text style={s.lblSub}>산출세액 기여분 (참고)</Text><Text style={s.val}>{fmt(p.refCalculatedTax)}</Text></View>)}
                    {!propIsGbPart && num(p.refDeterminedTax) !== undefined && (<View style={s.row}><Text style={s.lblSub}>결정세액 기여분 (참고)</Text><Text style={s.val}>{fmt(p.refDeterminedTax)}</Text></View>)}
                    {propRuralSurtax > 0 && (<View style={s.rowLast}><Text style={s.lbl}>농어촌특별세</Text><Text style={s.val}>{fmt(propRuralSurtax)}</Text></View>)}
                  </View>
                )}
              </View>
            );
          })}
        </>
      )}
      <PdfNoteSection lines={multiNoteLines} localTaxOf={[...props, r.amendmentDetail]} confirmLines={confirmLines} />
    </>
  );
}

/** 영 §163⑨ 단서 1호·2호 채택값 주석 — 화면 합산 신고서(`FilingFormTableAggregateHelpers` acqNotes)와 같은 leaf·문구(#11). */
function acqBasisNotesOf(p: R): string[] {
  const split = p.splitDetail as SplitGainResult | undefined;
  // 일반건물 파트 카드 — 상속·증여 부대비용(3차 C-1 · 화면 합산 신고서와 같은 leaf)
  const gbIncidental = gbPartIncidentalNote({ propertyId: str(p.propertyId) ?? "", inheritanceIncidentalCost: num(p.inheritanceIncidentalCost) });
  if (gbIncidental) return [gbIncidental];
  return split
    ? summarizeSplitGain(split).parts.flatMap((part) => {
        const basis = splitAcqBasisView(part);
        const incidental = splitPartIncidentalNote(split, part);
        return [
          ...(basis && !part.swapApplied ? [`${splitAcqBasisFormula(basis)} (${basis.legalBasis})`] : []),
          ...(incidental ? [incidental] : []),
        ];
      })
    : [];
}

/**
 * 「조정대상지역 판정 — 확인 필요」 — 결과 화면 줄(`RegulatedAreaAssumptionLine`)과 같은 문구·같은 leaf(결과뷰가 `inputData`로 넘긴다).
 * 화면 줄이 `PrintSection` 밖이라 항상 인쇄되듯 항목 선택과 무관하게 그린다. 계획서 `docs/00-pm/regulated-area-notices-followup.plan.md` 5번.
 */
export function RegulatedAssumptionPdfNote({ groups }: { groups: RegulatedAssumptionPdfGroup[] | undefined }) {
  if (!groups || groups.length === 0) return null;
  return (
    <View wrap={false}>
      {groups.map((g, gi) => (
        <View
          key={`reg-${gi}`}
          style={{ marginTop: 10, padding: 8, borderWidth: 1, borderStyle: "solid", borderColor: "#fcd34d", backgroundColor: "#fffbeb", borderRadius: 4 }}
        >
          <Text style={{ fontSize: 9, fontWeight: 700, color: "#92400e", marginBottom: 4 }}>
            {g.label ? `${REGULATED_ASSUMPTION_TITLE} · ${g.label}` : REGULATED_ASSUMPTION_TITLE}
          </Text>
          {g.rows.map((r) => (
            <Text key={`${r.assetIndex}-${r.which}`} style={{ fontSize: 8, color: "#92400e", marginBottom: 2 }}>
              {`${regulatedAssumptionRowHead(r)}: ${regulatedAssumptionRowVerdict(r)} — ${r.basis}`}
            </Text>
          ))}
          <Text style={{ fontSize: 7, color: "#92400e", marginTop: 3 }}>{regulatedAssumptionFooter("calculator", g.rows)}</Text>
        </View>
      ))}
    </View>
  );
}
