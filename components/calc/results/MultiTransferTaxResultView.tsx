"use client";

import {
  comparativeTaxView,
  describeComparativeDecision,
  groupRateText,
} from "@/components/calc/results/transfer/comparative-tax-display";
import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowRight } from "lucide-react";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { cn } from "@/lib/utils";
import { reductionTypeLabelOf } from "@/lib/tax-engine/transfer-reduction-type-labels";
import { reductionEligibleIncome } from "./transfer/reduction-eligible-income";
import { reductionPartWiseOf } from "@/lib/tax-engine/reduction-part-wise";
import { RATED_REDUCIBLE_INCOME_LABEL } from "./transfer/reduction-eligible-income";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { MultiTransferTaxSummaryCard } from "./MultiTransferTaxSummaryCard";
import { CalculationWarningsCard } from "./shared/CalculationWarningsCard";
import { transferResultWarnings } from "@/lib/calc/transfer-result-warnings";
import { buildAggregateMeta } from "./transfer/build-aggregate-meta";
import { MultiTransferFilingFormSection } from "@/components/calc/results/transfer/MultiTransferFilingFormSection";
import { DetailedCalculationStatementCard } from "@/components/calc/results/transfer/DetailedCalculationStatementCard";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { AmendmentResultCard } from "@/components/calc/results/transfer/AmendmentResultCard";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { OneHouseJudgmentProvenanceLine } from "@/components/calc/results/transfer/OneHouseJudgmentProvenanceLine";
import { SameDayOrderLine } from "@/components/calc/results/transfer/SameDayOrderLine";
import { RegulatedAreaAssumptionLine } from "@/components/calc/results/transfer/RegulatedAreaAssumptionLine";
import { FiledFrom2027AnswerLine } from "@/components/calc/results/transfer/FiledFrom2027AnswerLine";
import { regulatedAssumptionPdfGroups } from "@/lib/calc/regulated-area-assumption-text";
import { filedFrom2027PdfNotes } from "@/lib/calc/surcharge-relief-scope";
import { hasJudgmentProvenance } from "@/lib/calc/one-house-judgment-provenance";
import { FalseContractPriceNoticeForItems } from "@/components/calc/results/shared/FalseContractPriceNotice";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import {
  PropertyBreakdownAccordion,
  perPropertyFilingProps,
  basicDeductionStepFormula,
  formatKRW,
  resolveRefCalculatedTax,
  RATE_GROUP_LABELS,
  RATE_GROUP_COLORS,
} from "./MultiTransferPropertyBreakdown";
import { MultiGbAssetGroup } from "@/components/calc/results/MultiGbAssetGroup";
import { MultiMixedUseAssetGroup } from "@/components/calc/results/MultiMixedUseAssetGroup";
import { groupMultiResultRows, isMixedUseCardGroup } from "@/components/calc/results/transfer/multi-result-groups";
import { multiFormPropertyIdOf } from "@/components/calc/results/transfer/multi-result-groups";
import { surchargeDecisionPdfLines } from "@/lib/pdf/surcharge-decision-pdf-lines";
import { selfRebuildPdfLines } from "@/lib/pdf/self-rebuild-pdf-lines";
import { lossOffsetGiverText } from "@/lib/tax-engine/transfer-tax-split-display";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import {
  BuildingStdPriceReportSection,
  hasBuildingStdReport,
} from "@/components/calc/results/BuildingStdPriceReportSection";
import { extractRelevantBuildingStdSnapshots } from "@/lib/storage/use-auto-save-calculation";
import { buildFilingCodePdfRows } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { downloadSelectedPdf } from "@/components/calc/results/transfer/TransferTaxResultViewHelpers";
import { CrossEngine1045Notice } from "@/components/calc/shared/CrossEngine1045Notice";
import {
  MULTI_TRANSFER_PRINT_SECTIONS,
  type MultiTransferPrintSectionId,
} from "@/lib/print/multi-transfer-print-sections";

interface MultiTransferTaxResultViewProps {
  result: AggregateTransferResult;
  properties: PropertyItem[];
  taxYear: number;
  savedId?: string | null;
}


/**
 * 선택 출력 leaf의 가용성 술어 — **렌더 게이트와 같은 함수를 쓴다**.
 *
 * 🔴 종전에는 `availablePrintIds`가 이 셋을 무조건 `add`했고, 정작 컴포넌트는 데이터가
 *   없으면 `null`을 반환했다. 그래서 「출력 항목 선택」에 **화면에 없는 섹션**이 떠서
 *   선택·인쇄가 가능했다 — 패널의 계약(「가용 노드만 표시 — 데이터 없는 서식 선택 방지」)과
 *   정면으로 어긋난다.
 *
 * ⚠️ 술어를 공유하는 것만으로는 부족하고 **같은 인자**로 불러야 한다
 *   (memory `feedback_shared_predicate_argument_parity`). 셋 다 `result` 하나만 받는다.
 */
export const hasReductionRecalc = (r: AggregateTransferResult) =>
  (r.reductionBreakdown?.length ?? 0) > 0;
export const hasLossOffsetTable = (r: AggregateTransferResult) => r.lossOffsetTable.length > 0;
export const hasGroupTaxCards = (r: AggregateTransferResult) => r.groupTaxes.length > 1;

// ─── 감면세액 합산 재계산 내역 ─────────────────────────────────
// 조특법 §69(자경) + §127⑦(중복배제) + §133(종합한도) 기반 재계산 결과 표시.
// ⚠️ 종전에는 「의2」가 붙은 조문을 적었으나 조특법에 그런 조문은 **존재하지 않는다**
//    (KoreanLaw 실측 NOT_FOUND). 중복배제는 §127⑦이다.
// 단건 산출세액 × 감면대상소득 / 과세표준 → §133 유형별 한도 적용.

function ReductionRecalculationSection({
  result,
  properties,
}: {
  result: AggregateTransferResult;
  properties: PropertyItem[];
}) {
  if (!hasReductionRecalc(result)) return null;

  const labelMap = new Map(properties.map((p) => [p.propertyId, p.propertyLabel]));
  // 한도에 걸린 유형 둘이 같은 한도를 함께 쓰는가(2024년 이전 자경·수용 1억). 2025년부터는 한도가 따로다.
  const cappedLimits = result.reductionBreakdown.filter((e) => e.cappedByLimit).map((e) => e.annualLimit);
  const sharesLimit = new Set(cappedLimits).size < cappedLimits.length;

  /**
   * 「건별 단독감면」은 **물건** 단위 값이라(`standaloneReduction`) 카드가 여러 장인 물건(일반건물·지분)은 표 전체에서 첫 행에만 그린다.
   * key = 폼 항목 id, value = 그 첫 행의 결과 행 id.
   */
  const standaloneRowOf = new Map<string, string>();
  for (const entry of result.reductionBreakdown)
    for (const p of result.properties) {
      const formId = multiFormPropertyIdOf(p.propertyId);
      if (p.reductionType === entry.type && !standaloneRowOf.has(formId)) standaloneRowOf.set(formId, p.propertyId);
    }
  const isCardUnit = (formId: string) => result.properties.filter((p) => multiFormPropertyIdOf(p.propertyId) === formId).length > 1;

  return (
    <Card>
      <div className="p-4 space-y-3">
        <h3 className="text-sm font-medium">
          감면세액 합산 재계산 (조특법 §127⑦ + §133)
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="조세특례제한법 §133" label="§133 종합한도" />
        </div>
        <p className="text-xs text-muted-foreground">
          산출세액 × (감면대상 양도소득금액 / 과세표준)으로 재계산한 뒤 유형별 연간 한도를 적용합니다.
          세율이 다른 호의 자산이 섞이면 감면 자산이 속한 호의 산출세액·과세표준으로 계산합니다.
        </p>
        {sharesLimit && (
          <p className="text-xs text-muted-foreground" data-testid="reduction-limit-order-note">
            아래 감면은 한도 하나를 함께 씁니다. 먼저 양도한 자산부터 한도를 쓰고, 같은 날 양도했으면 농어촌특별세가 없는 감면부터 씁니다(조특법 §133 · 재산세과-355).
          </p>
        )}
        <div className="space-y-3">
          {result.reductionBreakdown.map((entry) => {
            const perAsset = result.properties.filter(
              (p) => p.reductionType === entry.type,
            );
            /**
             * F-9 — 호별 산정(재산세과-3820)이면 A·D는 **감면 자산이 속한 호**의 값이다.
             * 호가 둘 이상이면 A·D 한 쌍으로 산식이 성립하지 않으므로 호별 행으로 보여 준다.
             */
            const clauseRows = entry.clauseBasis === "per_clause" ? entry.clauseRows ?? [] : [];
            const multiClause = clauseRows.length > 1;
            const clauseSuffix = clauseRows.length === 1 ? ` (${clauseRows[0].clauseLabel})` : "";
            const flat20Suffix = entry.excludesFlat20 ? " (20% 세율 주택 제외)" : "";
            const taxLabel = clauseRows.length > 0 ? `해당 호 산출세액${clauseSuffix}` : `합산 산출세액${flat20Suffix}`;
            const baseLabel = clauseRows.length > 0 ? `해당 호 과세표준${clauseSuffix}` : `합산 과세표준${flat20Suffix}`;
            return (
              <div key={entry.type} className="rounded border border-amber-200/60 bg-amber-50/30 p-3 dark:bg-amber-950/40">
                <p className="text-sm font-medium">
                  {reductionTypeLabelOf(entry.type)}
                  {entry.cappedByLimit && (
                    <span className="ml-2 text-xs text-amber-700 dark:text-amber-300">
                      ⚠ 한도 적용 ({entry.annualLimit.toLocaleString("ko-KR")})
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground mt-1">{entry.legalBasis}</p>

                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {!multiClause && (
                    <>
                      <span className="text-muted-foreground">{taxLabel}</span>
                      <span className="text-right font-mono tabular-nums whitespace-nowrap">
                        {entry.aggregateCalculatedTax.toLocaleString("ko-KR")}
                      </span>
                    </>
                  )}
                  {/*
                    🔴 「합산 감면대상소득」은 `totalReducibleIncome`이 **아니다** (2026-09-03).
                    그 필드는 유형마다 단위가 갈린다 — §97 계열은 감면율 前 소득이지만
                    §77·§77의2·§77의3은 **감면율이 곱해진** 값이라, 같은 결과의 신고서 ⑲
                    (감면율 前)와 화면이 어긋났다(§77 공익수용 6억: 화면 28,800,000 ↔ ⑲ 288,000,000).
                    ⇒ 엔진이 §90①의 B를 `eligibleIncomeBeforeRate`로 따로 싣는다.
                    `totalReducibleIncome`은 자산별 배분 분모로만 남는다.
                  */}
                  {/* 옛 저장 결과(IndexedDB)에는 신규 필드가 없다 — 종전 값으로 폴백한다. */}
                  <span className="text-muted-foreground">합산 감면대상소득 (감면율 前)</span>
                  <span className="text-right font-mono tabular-nums whitespace-nowrap">
                    {(entry.eligibleIncomeBeforeRate ?? entry.totalReducibleIncome).toLocaleString("ko-KR")}
                  </span>
                  {/*
                    양도소득 기본공제 — 「소득세법」 §90①의 C. §103②이 「감면소득금액 외의
                    양도소득금액에서 먼저 공제」하라 정하므로 비감면소득이 있으면 0이 된다.
                    그래서 통상 사안에서는 이 행이 뜨지 않는다.
                  */}
                  {(entry.basicDeductionApplied ?? 0) > 0 && (
                    <>
                      <span className="text-muted-foreground">양도소득 기본공제</span>
                      <span className="text-right font-mono tabular-nums whitespace-nowrap">
                        −{entry.basicDeductionApplied.toLocaleString("ko-KR")}
                      </span>
                    </>
                  )}
                  {/*
                    적용 감면율 — §97 계열·장기임대·신축·미분양은 「합산 감면대상소득」이
                    별지84호 부표1 ⑲ 표시 계약상 **감면율 前** 금액이라, 감면율을 함께 보여야
                    「산출세액 × 감면대상소득 / 과세표준 × 감면율 = 원시 감면」 항등식이 성립한다.
                    §77·§69처럼 소득에 이미 반영된 유형은 1이므로 행을 숨긴다 (코드리뷰 D8-01).
                  */}
                  {/* 옛 저장 결과(IndexedDB)에는 이 필드가 없다 — null 가드가 없으면 「NaN%」가 찍힌다. */}
                  {entry.appliedReductionRate != null && entry.appliedReductionRate !== 1 && (
                    <>
                      <span className="text-muted-foreground">적용 감면율</span>
                      <span className="text-right font-mono tabular-nums whitespace-nowrap">
                        {(entry.appliedReductionRate * 100).toFixed(entry.appliedReductionRate * 100 % 1 === 0 ? 0 : 2)}%
                      </span>
                    </>
                  )}
                  {/*
                    §90①의 `(B − C) × E` — 재계산이 실제로 쓴 분자다.
                    「산출세액 × 이 값 / 과세표준 = 원시 감면」이 **정확히** 성립한다.
                    §77처럼 현금분·채권분의 감면율이 섞이면 위의 단일 「적용 감면율」로는
                    복원되지 않으므로 이 행이 자기일관성을 지킨다.
                    감면율이 1이고 기본공제도 0이면 위 행과 같은 값이라 숨긴다.
                  */}
                  {entry.reducibleIncomeAfterBasicDeduction != null &&
                    entry.reducibleIncomeAfterBasicDeduction !==
                      (entry.eligibleIncomeBeforeRate ?? entry.totalReducibleIncome) && (
                      <>
                        <span className="text-muted-foreground">
                          {RATED_REDUCIBLE_INCOME_LABEL}
                        </span>
                        <span className="text-right font-mono tabular-nums whitespace-nowrap">
                          {entry.reducibleIncomeAfterBasicDeduction.toLocaleString("ko-KR")}
                        </span>
                      </>
                    )}
                  {!multiClause && (
                    <>
                      <span className="text-muted-foreground">{baseLabel}</span>
                      <span className="text-right font-mono tabular-nums whitespace-nowrap">
                        {entry.aggregateTaxBase.toLocaleString("ko-KR")}
                      </span>
                    </>
                  )}
                  <span className="text-muted-foreground">재계산 원시 감면</span>
                  <span className="text-right font-mono tabular-nums whitespace-nowrap">
                    {entry.rawAggregateReduction.toLocaleString("ko-KR")}
                  </span>
                  <span className="text-muted-foreground font-medium">최종 감면세액</span>
                  <span className="text-right font-mono tabular-nums whitespace-nowrap font-medium text-primary">
                    {entry.cappedAggregateReduction.toLocaleString("ko-KR")}
                  </span>
                </div>

                {multiClause && (
                  <div className="mt-2 pt-2 border-t border-amber-200/60" data-testid="reduction-clause-rows">
                    <p className="text-xs text-muted-foreground mb-1">
                      호별 산정 — 감면 자산이 속한 호의 산출세액·과세표준으로 계산합니다
                    </p>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="text-left font-normal">호</th>
                          <th className="text-right font-normal">산출세액</th>
                          <th className="text-right font-normal">{RATED_REDUCIBLE_INCOME_LABEL}</th>
                          <th className="text-right font-normal">과세표준</th>
                          <th className="text-right font-normal">원시 감면</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clauseRows.map((row) => (
                          <tr key={row.clauseLabel}>
                            <td>{row.clauseLabel}</td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">{row.calculatedTax.toLocaleString("ko-KR")}</td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">{row.numerator.toLocaleString("ko-KR")}</td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">{row.taxBase.toLocaleString("ko-KR")}</td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">{row.raw.toLocaleString("ko-KR")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {perAsset.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-amber-200/60">
                    <p className="text-xs text-muted-foreground mb-1">건별 배분</p>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="text-left font-normal">자산</th>
                          <th className="text-right font-normal">건별 산출세액</th>
                          <th className="text-right font-normal">건별 단독감면</th>
                          <th className="text-right font-normal">감면대상소득</th>
                          <th className="text-right font-normal">배분 감면</th>
                        </tr>
                      </thead>
                      <tbody>
                        {perAsset.map((p) => (
                          <tr key={p.propertyId}>
                            <td>{labelMap.get(p.propertyId) ?? p.propertyLabel}</td>
                            {/*
                              「건별 산출세액」 — 자산별 산출세액(참고) `refCalculatedTax`.
                              종전에는 감면세액(`reductionAmount`)을 그리고 목적지 없는 화살표를
                              남겨, 옆 「건별 단독감면」 열과 같은 숫자가 나란히 떴다
                              (감면율 = 감면 ÷ 산출 검산 불가). 옛 저장 결과에서 필드가 없을 수
                              있으므로 아코디언과 같은 가드(`resolveRefCalculatedTax`)를 쓴다.
                            */}
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">
                              {resolveRefCalculatedTax(p).toLocaleString("ko-KR")}
                            </td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">
                              {standaloneRowOf.get(multiFormPropertyIdOf(p.propertyId)) === p.propertyId && (
                                <>
                                  {/* 옛 저장 결과에는 값이 없다 — 기준이 다른 `reductionAmount`로 대신하지 않는다. */}
                                  {p.standaloneReduction?.amount.toLocaleString("ko-KR") ?? "—"}
                                  {isCardUnit(multiFormPropertyIdOf(p.propertyId)) && (
                                    <span className="block font-sans text-muted-foreground">물건 전체</span>
                                  )}
                                  {p.standaloneReduction?.types.some((t) => t !== entry.type) && (
                                    <span className="block font-sans text-muted-foreground whitespace-normal">
                                      {p.standaloneReduction.types.map((t) => reductionTypeLabelOf(t)).join(" · ")}
                                    </span>
                                  )}
                                </>
                              )}
                            </td>
                            {/*
                              🔴 `p.reducibleIncome`을 직접 그리면 §77 계열에서 **감면율이 곱해진**
                                 값이 「감면대상소득」으로 뜬다 — 위 합계 행·신고서 ⑲와 어긋난다.
                                 ⑲의 단일 소스(`reductionEligibleIncome`)를 그대로 쓴다.
                            */}
                            <td className="text-right font-mono tabular-nums whitespace-nowrap">
                              {reductionEligibleIncome(
                                p.reductionType,
                                p.income,
                                p.reducibleIncome ?? 0,
                                p.replacementLandDetail?.eligibleTransferIncome,
                                p.eligibleIncomeAfterLoss,
                                reductionPartWiseOf(p.reductionType, p)?.eligibleIncome,
                              ).toLocaleString("ko-KR")}
                            </td>
                            <td className="text-right font-mono tabular-nums whitespace-nowrap font-medium">
                              {p.reductionAggregated.toLocaleString("ko-KR")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="standalone-reduction-note">
          「건별 단독감면」은 이 자산만 신고한다고 가정해 계산한 감면세액입니다(이미 쓴 기본공제·과거 감면 이력 반영, 가산세 제외).
          합산하기 전 값이라 옆의 「건별 산출세액」보다 클 수 있고, 열의 합은 최종 감면세액과 다를 수 있습니다.
        </p>
      </div>
    </Card>
  );
}

// ─── 차손 통산 표 ──────────────────────────────────────────────

function LossOffsetTable({ result, properties }: { result: AggregateTransferResult; properties: PropertyItem[] }) {
  if (!hasLossOffsetTable(result)) return null;

  const labelMap = new Map(properties.map((p) => [p.propertyId, p.propertyLabel]));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          양도차손 통산 내역{" "}
          <span className="text-sm font-normal text-muted-foreground">(소득세법 §102② + 시행령 §167의2)</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {result.lossOffsetTable.map((row, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">
                [{lossOffsetGiverText(labelMap.get(row.fromPropertyId) ?? row.fromPropertyId, row.fromPart)}]
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">
                [{labelMap.get(row.toPropertyId) ?? row.toPropertyId}]
              </span>
              <span className="ml-auto font-medium font-mono tabular-nums whitespace-nowrap text-red-700 dark:text-red-400">
                -{formatKRW(row.amount)}
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "text-micro",
                  row.scope === "same_group" ? "border-blue-300 text-blue-700 dark:text-blue-300" : "border-purple-300 text-purple-700 dark:text-purple-300",
                )}
              >
                {row.scope === "same_group" ? "동일그룹" : "타군안분"}
              </Badge>
            </div>
          ))}
        </div>
        {result.unusedLoss > 0 && (
          <div className="mt-3 pt-3 border-t flex justify-between text-sm">
            <span className="text-muted-foreground">소멸 차손 (이월공제 규정 없음 — {TRANSFER.LOSS_OFFSET})</span>
            <span className="text-destructive font-medium font-mono tabular-nums whitespace-nowrap">-{formatKRW(result.unusedLoss)}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}


// ─── 세율군 집계 카드 ──────────────────────────────────────────

function GroupTaxCards({ result }: { result: AggregateTransferResult }) {
  if (!hasGroupTaxCards(result)) return null;
  const comparative = comparativeTaxView(result);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">세율군별 산출세액 (방법 B)</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {result.groupTaxes.map((g) => (
            <div key={g.group} className="flex items-center gap-3 text-sm">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-micro font-medium",
                  RATE_GROUP_COLORS[g.group],
                )}
              >
                {RATE_GROUP_LABELS[g.group]}
              </span>
              <span className="text-muted-foreground">과세표준 <span className="font-mono tabular-nums whitespace-nowrap">{formatKRW(g.groupTaxBase)}</span></span>
              <span className="ml-auto font-medium font-mono tabular-nums whitespace-nowrap">{formatKRW(g.groupCalculatedTax)}</span>
              <span className="text-muted-foreground text-xs">{groupRateText(g)}</span>
            </div>
          ))}
          <Separator />
          <div className="flex justify-between font-medium">
            <span>세율군별 합계</span>
            <span className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.calculatedTaxByGroups)}</span>
          </div>
          {comparative && (
            <div className="space-y-1 text-sm" data-testid="comparative-tax-decision">
              <div className="flex justify-between text-muted-foreground">
                <span>전체 누진세율 적용 (방법 A)</span>
                <span className="font-mono tabular-nums whitespace-nowrap">{formatKRW(comparative.methodA)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {describeComparativeDecision(comparative)} (소득세법 §104⑤)
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── 메인 컴포넌트 ─────────────────────────────────────────────

export function MultiTransferTaxResultView({
  result,
  properties,
  taxYear,
}: MultiTransferTaxResultViewProps) {
  // showSteps는 명세서 카드의 EngineStepsSubToggle로 통합됨 (2026-05-12)
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(
    () => new Set()
  );

  /**
   * 건물 기준시가 계산서 소속 판정용 — 다건은 건별 form을 가지므로 전 건의 자산을 모은다.
   * (스냅샷 키의 assetId가 이 목록 JSON에 등장하는지로 이 계산 소속을 가린다.)
   */
  const allAssets = useMemo(
    () => properties.flatMap((p) => p.form?.assets ?? []),
    [properties],
  );

  // 증여세 카드가 같은 화면에 그려지는 두 경로 — 자산 펼침(`MultiTransferPropertyBreakdown`)과 일반건물 묶음(`MultiGbAssetGroup`).
  const hasBurdenedGift =
    result.properties.some((p) => !!p.transferBurdenedGiftBreakdown) ||
    Object.values(result.generalBuildingDetailsByAsset ?? {}).some((d) => !!d.burdenedGiftBreakdown);

  // 현재 결과뷰에 실제 렌더되는 leaf id (설계 §2.6 — sub 컴포넌트 내부 가드라 7개 항상)
  const availablePrintIds = useMemo<Set<MultiTransferPrintSectionId>>(() => {
    const s = new Set<MultiTransferPrintSectionId>();
    s.add("form-table");
    s.add("summary");
    s.add("detailed-statement");
    // 아래 셋은 렌더 게이트와 **같은 술어**를 탄다 — 화면에 없는 섹션을 선택지에 올리지 않는다.
    if (hasReductionRecalc(result)) s.add("reduction-recalc");
    if (hasGroupTaxCards(result)) s.add("group-tax");
    if (hasLossOffsetTable(result)) s.add("loss-offset");
    s.add("per-property");
    // 계산서는 모달 스냅샷이 있는 자산이 있을 때만 렌더된다 → 그때만 선택 가능.
    if (hasBuildingStdReport({ assets: allAssets })) s.add("building-std-report");
    return s;
  }, [allAssets, result]);

  // 선택 항목 클라이언트 PDF 다운로드 — Helpers downloadSelectedPdf 위임 (로컬 result react-pdf 생성)
  const handlePrintPdf = (pdfSections: string[]) =>
    downloadSelectedPdf(
      {
        taxType: "transfer_multi",
        taxTypeLabel: "양도소득세 (다건)",
        resultData: result as unknown as Record<string, unknown>,
        // 건물 기준시가 계산서 PDF는 inputData.buildingStdSnapshots에서 재유도.
        inputData: {
          buildingStdSnapshots: extractRelevantBuildingStdSnapshots({ assets: allAssets }),
          // ③ 세율구분 코드 · ⑯ · ㉑ · ㉒ — 화면 합산 신고서 표(`MultiTransferFilingFormSection`)와 같은 어댑터·메타로 만든 같은 행(Q-27)
          filingCodeRows: buildFilingCodePdfRows({
            result: aggregateToFilingResult(result),
            formData: properties[0]?.form,
            aggregate: buildAggregateMeta(result, properties),
          }),
          // 화면의 건별 「조정대상지역 판정 — 확인 필요」 줄과 같은 leaf — PDF에도 항상 싣는다.
          regulatedAreaAssumptions: regulatedAssumptionPdfGroups(properties.map((p) => ({ form: p.form, label: p.propertyLabel }))),
          filedFrom2027Notes: filedFrom2027PdfNotes(properties.map((p) => ({ form: p.form, label: p.propertyLabel }))),
          // SR1225-130 — 건별 다주택 중과 판정 근거 · §154⑧1호 통산 근거(「계산 상세 주석」 · 자산 라벨을 붙인다)
          filingNoteLines: result.properties.flatMap((p) =>
            [
              ...surchargeDecisionPdfLines(p, properties.find((x) => x.propertyId === multiFormPropertyIdOf(p.propertyId))?.form?.transferDate),
              ...selfRebuildPdfLines(p.steps),
            ].map((l) => `[${p.propertyLabel}] ${l}`),
          ),
        },
        filenamePrefix: "양도소득세_계산결과",
      },
      pdfSections,
      setIsPdfLoading,
    );

  return (
    <div className="space-y-4">
      {/* 자산별 경고 — 집계 엔진이 단건 warnings를 자산 라벨과 함께 모은다(R-5). */}
      {/* 일반건물 배율 초과분 고지까지 — PDF 경고 절과 같은 목록(`transferResultWarnings`). */}
      <CalculationWarningsCard lawChangeNotices={result.lawChangeNotices} warnings={transferResultWarnings(result)} />

      {/*
        출처 (P5-b-1) — **건마다 따로** 띄운다.

        🔴 `properties[0]`에서 한 줄을 뽑지 말 것. 건마다 출처가 다를 수 있고(1번은 판정에서
           왔는데 2번은 직접 입력), 같은 자리에서 `firstProperty` 하나만 본 것이 이미
           #054·#093 결함이었다(:530 주석). 단정형 한 줄은 그 실패의 재현이다.
        🔑 `PrintSection` 밖 — 선택 출력과 무관하게 항상 인쇄되는 **고지**다.
      */}
      {properties
        .filter((p) => hasJudgmentProvenance(p.form))
        .map((p) => (
          <OneHouseJudgmentProvenanceLine
            key={p.propertyId}
            form={p.form}
            label={p.propertyLabel}
            calcExemption={result.properties.find((r) => r.propertyId === p.propertyId)}
          />
        ))}

      {/* §154⑨ 같은 날 양도 순서 선택으로 주택 수에서 뺀 주택 — 건마다(#40). 선택 출력과 무관하게 항상 인쇄되는 근거 고지다. */}
      {properties.map((p) => (
        <SameDayOrderLine key={`sameday-${p.propertyId}`} form={p.form} label={p.propertyLabel} />
      ))}

      {/* 조정대상지역을 주소 문자열로만 판정한 건 — 건마다(계획서 regulated-area-assumption-notice). 항상 인쇄되는 근거 고지다. */}
      {properties.map((p) => (
        <RegulatedAreaAssumptionLine key={`regulated-${p.propertyId}`} form={p.form} label={p.propertyLabel} />
      ))}
      {/* SR1225-120 — 신고 시기 「아니오」 × 2027년 기한 안 신고일(확인 필요 고지만) */}
      {properties.map((p) => (
        <FiledFrom2027AnswerLine key={`filed2027-${p.propertyId}`} form={p.form} label={p.propertyLabel} />
      ))}

      {/* 출력 항목 선택 패널 (선택 항목만 인쇄·PDF) */}
      <PrintSelectionPanel
        allGroups={MULTI_TRANSFER_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={setSelectedPrintIds}
        onPrintPdf={handlePrintPdf}
        pdfReady={true}
        pdfBusy={isPdfLoading}
      />

      {/* 상단 합산 신고서 양식 (합계 + 자산별 컬럼) — 단건 결과와 동일 위치 */}
      <PrintSection id="form-table" selectedIds={selectedPrintIds}>
        <MultiTransferFilingFormSection result={result} properties={properties} />
      </PrintSection>

      {/* 합산 결과 카드 */}
      <PrintSection id="summary" selectedIds={selectedPrintIds}>
      {/**
        [B6] 신고서 단위 수정신고·경정청구 정정 카드 (당초 대비 추가납부/환급).

        📌 **`PrintSection` 안이어야 한다.** 종전에는 이 카드만 첫 `PrintSection`보다 **위**에
           있어 어느 leaf에도 속하지 않았고, 그래서 **인쇄·PDF에 들어가지 않았다**.
           일괄 뷰는 2026-08-27에 같은 비대칭을 `calculation` 그룹 안으로 옮겨 고쳤는데
           (`BundledAllocationCard.tsx`) 다건에만 남아 있었다.

        ⛔ 위로 다시 올리지 말 것 — `data-testid="amendment-result"`가 비유일해지면
           Playwright strict 로케이터가 깨진다.
      */}
      {result.amendmentDetail && (
        <AmendmentResultCard
          detail={result.amendmentDetail}
          fullTotalTax={result.totalTax}
          /* 부담부증여는 자산 펼침에 증여세 카드가 함께 뜬다 — `result.totalTax`는 양도세분뿐이라 한정한다(단건·일괄과 같은 축, R-c01-11). */
          {...(hasBurdenedGift ? { totalScopeNote: "양도세분" } : {})}
        />
      )}
      <MultiTransferTaxSummaryCard
        result={result}
        properties={properties}
        taxYear={taxYear}
      />
      {/* 소득세법 §91② 범위 밖 고지 (결정 #48) — 건별 양도일·비과세/감면 여부를 공용 술어로 가려 한 줄로 묶는다. */}
      <FalseContractPriceNoticeForItems
        className="mt-3"
        items={result.properties.map((p) => ({
          label: p.propertyLabel,
          transferDate: properties.find((x) => x.propertyId === multiFormPropertyIdOf(p.propertyId))?.form?.transferDate,
          isExempt: p.isExempt,
          isPartialExempt: p.isPartialExempt,
          reductionAmount: p.reductionAmount,
          incomeDeductionReducible: p.incomeDeductionReducible,
        }))}
      />
      </PrintSection>

      {/* ── 계산결과 상세명세서 (다건 합산) ── */}
      {/* 신고서 양식 32 항목별 산식·변수값·법령 노출 (자산별 펼침 포함) */}
      <PrintSection id="detailed-statement" selectedIds={selectedPrintIds}>
      {(() => {
        const adapted = aggregateToFilingResult(result);
        // 🔴 종전에는 `{ properties, aggregated }`만 넘겨 **`propertyFormMap`이 없었다**.
        //    그러면 명세서의 자산별 취득일·보유기간·양도일이 조회할 소스가 없어 1번 양도건의
        //    자산 하나만 보게 되고, 바로 위 신고서 표와 **같은 항목에 다른 날짜**가 찍혔다
        //    (결과탭 코드리뷰 #054·#093). 이제 신고서 섹션과 같은 leaf로 조립한다.
        const aggregateMeta = buildAggregateMeta(result, properties);
        const firstProperty = properties[0];
        return (
          <DetailedCalculationStatementCard
            result={adapted}
            formData={firstProperty?.form}
            asset={firstProperty?.form?.assets[0]}
            aggregate={aggregateMeta}
            filingAnnotations={[
              // 합산 신고서(`MultiTransferFilingFormSection`과 같은 props) + 자산별 신고서(아코디언 안 — 같은 props 함수)
              ...filingFormAnnotations({ result: adapted, aggregate: aggregateMeta, formData: firstProperty?.form }),
              ...groupMultiResultRows(result.properties).flatMap((g) => {
                const property = properties.find((x) => x.propertyId === g.formPropertyId);
                return g.rows.flatMap((p) =>
                  filingFormAnnotations(perPropertyFilingProps(p, property, result)).map((a) => ({ ...a, item: `[${p.propertyLabel}] ${a.item}` })),
                );
              }),
            ]}
          />
        );
      })()}
      </PrintSection>

      {/* 감면세액 합산 재계산 내역 (자경·공익수용 등) */}
      <PrintSection id="reduction-recalc" selectedIds={selectedPrintIds}>
        <ReductionRecalculationSection result={result} properties={properties} />
      </PrintSection>

      {/* 세율군별 분리 산출 (2개 이상 그룹일 때) */}
      <PrintSection id="group-tax" selectedIds={selectedPrintIds}>
        <GroupTaxCards result={result} />
      </PrintSection>

      {/* 차손 통산 표 */}
      <PrintSection id="loss-offset" selectedIds={selectedPrintIds}>
        <LossOffsetTable result={result} properties={properties} />
      </PrintSection>

      {/* 건별 breakdown */}
      <PrintSection id="per-property" selectedIds={selectedPrintIds}>
      <div className="space-y-2">
        <h3 className="font-medium text-sm text-muted-foreground">건별 상세</h3>
        {/* 일반건물은 토지·건물 카드를, 겸용주택은 주택·상가 카드를 자산 1행으로 묶는다(Q-2 a · `multi-result-groups.ts`). */}
        {groupMultiResultRows(result.properties).map((g) => {
          const CardGroup = isMixedUseCardGroup(g) ? MultiMixedUseAssetGroup : MultiGbAssetGroup;
          return g.isCardGroup ? (
            <CardGroup
              key={g.formPropertyId}
              result={result}
              formPropertyId={g.formPropertyId}
              cards={g.rows}
              property={properties.find((x) => x.propertyId === g.formPropertyId)}
            />
          ) : (
            g.rows.map((p) => (
              <PropertyBreakdownAccordion
                key={p.propertyId}
                breakdown={p}
                property={properties.find((x) => x.propertyId === g.formPropertyId)}
                aggregated={result}
                basicDeductionFormula={basicDeductionStepFormula(result)}
              />
            ))
          );
        })}
      </div>
      </PrintSection>

      {/* 건물 기준시가 계산서 (모달 스냅샷 재유도 — 스냅샷 있을 때만 렌더) */}
      <PrintSection id="building-std-report" selectedIds={selectedPrintIds}>
        <BuildingStdPriceReportSection inputData={{ assets: allAssets }} />
      </PrintSection>

      {/* 합산 계산 과정 토글은 명세서 카드 내 'EngineStepsSubToggle'로 통합됨 (2026-05-12) */}

      {/* §104⑤ 크로스 엔진 고지 — 비사업용 토지 그룹이 있을 때만 (계획서 C-1 · R-5) */}
      {result.groupTaxes.some((g) => g.group === "non_business_land") && (
        <CrossEngine1045Notice from="real_estate" />
      )}

      {/* ⛔ 로그인 안내 배너를 되살리지 말 것 (2026-09-05 · 코드리뷰 Q30).
          「로그인하면 이력 저장·PDF 가능」은 **사실이 아니었다** — 이력은 로컬 IndexedDB로
          일원화됐고(`proxy.ts:4`에서 /api/history 보호 라우트 제거), PDF는 클라이언트에서
          생성한다. 같은 화면의 PDF 버튼이 비로그인에서도 동작해 안내와 정면으로 모순됐다.
          로그인이 실제로 무엇을 더 주는지가 생기면 그때 그 사실을 쓴다. */}
    </div>
  );
}
