"use client";

/**
 * 겸용주택 분리계산 결과 카드 (4-카드 + 합산)
 *
 * 학습·검증 목적: 양도가액 안분 → 주택부분 → 상가부분 → 비사업용토지 → 합산세액
 * 각 항목 하단에 계산 과정(산식)을 한국어로 표기.
 */

import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { FilingFormTable } from "@/components/calc/results/transfer/FilingFormTable";
import type { FilingFormTableProps } from "@/components/calc/results/transfer/FilingFormTable";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { DetailedCalculationStatementCard } from "@/components/calc/results/transfer/DetailedCalculationStatementCard";
import { useState, useMemo } from "react";
import { OneHouseJudgmentProvenanceLine } from "@/components/calc/results/transfer/OneHouseJudgmentProvenanceLine";
import { mixedUseCalcExemption } from "@/lib/calc/one-house-judgment-provenance";
import { SameDayOrderLine } from "@/components/calc/results/transfer/SameDayOrderLine";
import { RegulatedAreaAssumptionLine } from "@/components/calc/results/transfer/RegulatedAreaAssumptionLine";
import { FiledFrom2027AnswerLine } from "@/components/calc/results/transfer/FiledFrom2027AnswerLine";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import {
  BuildingStdPriceReportSection,
  hasBuildingStdReport,
} from "@/components/calc/results/BuildingStdPriceReportSection";
import {
  MIXED_USE_PRINT_SECTIONS,
  type MixedUsePrintSectionId,
} from "@/lib/print/mixed-use-print-sections";
import { MixedUseCalculationSections } from "@/components/calc/results/mixed-use/MixedUseCalculationSections";
import { BurdenedGiftCombinedTaxCard } from "@/components/calc/results/transfer/BurdenedGiftCombinedTaxCard";
import { MixedUseBurdenedGiftDetailCard } from "@/components/calc/results/mixed-use/MixedUseBurdenedGiftDetailCard";
import {
  BurdenedGiftFilingFormSection,
  hasBurdenedGiftFilingForm,
} from "@/components/calc/results/transfer/BurdenedGiftFilingFormSection";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { SurchargeSuspendedNotice } from "@/components/calc/results/transfer/SurchargeSuspendedNotice";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import {
  mixedUseToFilingResult,
} from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";

// 하위 호환 — 종전에 이 모듈에서 어댑터를 가져가던 소비처 유지.
export { mixedUseToFilingResult };

const MIXED_SECTION_IDS = ["apportion", "housing", "commercial", "nbl", "total"] as const;

interface Props {
  breakdown: MixedUseGainBreakdown;
  formData?: TransferFormData;
}

export function MixedUseResultCard({ breakdown, formData }: Props) {
  // 출력 항목 선택 (PR-F4) — 기존 자체 printScoped("full"/"form-table") → PrintSelectionPanel 통일.
  // ⚠️ pdf 채널 0(ResultPdfDocument에 mixed-use 섹션 부재) → onPrintPdf 미전달.
  //    "선택 항목 인쇄"(window.print → 브라우저 PDF 저장)만 노출. 설계 §2.8.
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(() => new Set());
  // 계산 섹션(①~④·합산)의 펼침 상태 — 상단 전체 토글로 일괄 제어. 기본 전체 펼침.
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(MIXED_SECTION_IDS.map((id) => [id, true])),
  );
  // 현재 결과뷰에 실제 렌더되는 leaf id (본문·신고서·명세서 항상 + 건물 기준시가 계산서는
  // 소속 스냅샷이 있을 때만 — 단건 TransferTaxResultView와 동일 판정).
  const availablePrintIds = useMemo<Set<MixedUsePrintSectionId>>(() => {
    const ids = new Set<MixedUsePrintSectionId>(["calculation", "form-table", "detailed-statement"]);
    if (hasBuildingStdReport({ assets: formData?.assets })) ids.add("building-std-report");
    // 부담부증여 — 화면 게이트(아래 렌더 조건)와 같은 술어를 쓴다.
    if (breakdown.burdenedGift) ids.add("burdened-gift");
    if (hasBurdenedGiftFilingForm(breakdown.burdenedGift)) ids.add("gift-filing-form");
    return ids;
  }, [formData?.assets, breakdown.burdenedGift]);

  if (breakdown.splitMode === "pre-2022-rejected") {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200">
        <p className="font-semibold mb-1">겸용주택 분리계산 불가</p>
        {breakdown.warnings.map((w, i) => (
          <p key={i}>{w}</p>
        ))}
      </div>
    );
  }

  // SR1225-25 — 다주택 중과 판정 echo를 단건 결과(`TransferTaxResultView`)와 같은 카드로 보인다. 재도출하지 않고 그대로 읽는다
  // (장특 배제는 별도 echo `surchargeLthdExclusion`). 전액 비과세면 세율이 쓰이지 않아 그리지 않는다.
  // 판정 경고는 엔진이 `breakdown.warnings`에 이미 합쳐 위쪽 「확인이 필요한 사항」에 나오므로 카드에서는 뺀다.
  // SR1225-136(결정 14 · D2-R2) — 바꾼 부분에 중과가 걸렸으면 그 부분 판정(§154① 요건 미충족으로 다시 한 판정)을 따로 그린다. 당초 주택분이
  //   과세되면(12억 초과 안분) 당초 주택분 판정도 함께 그리고, 두 카드에 어느 부분 판정인지 머리말을 단다. 비과세면 당초 주택분 카드는 그리지 않는다.
  const changedSurcharge = breakdown.usageChangeSurcharge?.applied ? breakdown.usageChangeSurcharge.judgment : undefined;
  const mainSurcharge = breakdown.housingPart.isExempt ? undefined : breakdown.multiHouseSurcharge;
  const surchargeCards = [
    ...(mainSurcharge
      ? [{ key: "main", heading: changedSurcharge ? "당초 주택분" : undefined, detail: mainSurcharge, lthdExcluded: breakdown.surchargeLthdExclusion !== undefined }]
      : []),
    ...(changedSurcharge
      ? [{ key: "changed", heading: "상가에서 바꾼 부분", detail: changedSurcharge, lthdExcluded: breakdown.usageChangeSurcharge?.lthdExcluded === true }]
      : []),
  ];
  // 🔑 `breakdown` 파생은 **자식이 한다** — 분리계산 본문이 그 15개를 전부 쓰기 때문이다.
  //    부모에 남기면 props 가 17개가 되고 dual-truth 가 생긴다(자식 파일 상단 주석 참조).
  const nb = breakdown.nonBusinessLandPart;

  // 실제 렌더되는 섹션만 전체 토글 대상 (nbl은 nb 있을 때만).
  const renderedSectionIds = MIXED_SECTION_IDS.filter((id) => id !== "nbl" || !!nb);
  const allSectionsOpen = renderedSectionIds.every((id) => openSections[id]);
  const setAllSections = (value: boolean) =>
    setOpenSections((prev) => {
      const next = { ...prev };
      for (const id of renderedSectionIds) next[id] = value;
      return next;
    });
  const toggleSection = (id: string) =>
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));

  // 신고서 양식 표 props — 표와 상세명세서 「신고서 항목 주석」이 같은 행을 쓴다(`filing-annotations.ts`).
  // 겸용주택은 재개발과 배타적이라 redev props가 없다(`redevelopmentDetail`이 항상 undefined).
  const filingProps: FilingFormTableProps = { result: mixedUseToFilingResult(breakdown), formData };

  return (
    <div className="space-y-4">
      {/* 출력 항목 선택 패널 (선택 항목만 인쇄 — 브라우저 PDF 저장) */}
      {/*
        출처 한 줄 (P5-b-1) — 판정 메뉴에서 넘겨받았을 때만 뜬다.
        🔑 `PrintSection` **밖**이다 — 「이 세액이 어떤 사실에 근거하는가」는 선택 출력과
           무관하게 항상 인쇄돼야 한다(`DisclaimerBanner`와 같은 층위).
        🔑 `formData`에서 읽는다 — 엔진 result에 실으면 어댑터 화이트리스트가 침묵 strip한다.
      */}
      <OneHouseJudgmentProvenanceLine form={formData} calcExemption={mixedUseCalcExemption(breakdown)} />
      <SameDayOrderLine form={formData} />
      <RegulatedAreaAssumptionLine form={formData} />
      {/* SR1225-120 — 신고 시기 「아니오」 × 2027년 기한 안 신고일(확인 필요 고지만) */}
      <FiledFrom2027AnswerLine form={formData} />

      <PrintSelectionPanel
        allGroups={MIXED_USE_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={setSelectedPrintIds}
      />

      {/* ── 신고서 양식 표 (결과탭 첫번째 보고서) ── */}
      <PrintSection id="form-table" selectedIds={selectedPrintIds}>
      <FilingFormTable {...filingProps} />
      </PrintSection>

      {/* ── 분리계산 본문 (안분·주택·상가·비사업용·합산세액·계산경로) ── */}
      {/* ── 분리계산 본문 → `MixedUseCalculationSections.tsx` (800줄 분리) ── */}
      <MixedUseCalculationSections
        breakdown={breakdown}
        formData={formData}
        selectedPrintIds={selectedPrintIds}
        openSections={openSections}
        toggleSection={toggleSection}
        allSectionsOpen={allSectionsOpen}
        setAllSections={setAllSections}
        footer={
          // 다주택 중과 판정 — 「계산 내역」 인쇄 구역 안에 그린다
          surchargeCards.length > 0 && (
            <>
              {surchargeCards.map(({ key, heading, detail, lthdExcluded }) => (
                <div key={key} className="space-y-4">
                  {heading && <p className="text-xs font-semibold text-muted-foreground">다주택 중과 판정 — {heading}</p>}
                  {detail.isSurchargeSuspended && <SurchargeSuspendedNotice suspension={detail} transferDate={formData?.transferDate} />}
                  <MultiHouseSurchargeDetailCard
                    detail={{ ...detail, warnings: detail.warnings.filter((w) => !breakdown.warnings.includes(w)) }}
                    lthdExcludedBySurcharge={lthdExcluded}
                    houses={formData?.houses}
                  />
                </div>
              ))}
            </>
          )
        }
      />

      {/* ── 부담부증여 평가 명세·증여세 (겸용 × 부담부증여일 때만) ── */}
      {breakdown.burdenedGift && (
        <PrintSection id="burdened-gift" selectedIds={selectedPrintIds} className="space-y-4">
          <MixedUseBurdenedGiftDetailCard
            bg={breakdown.burdenedGift}
            valuationMode={formData?.assets?.[0]?.bgValuationMode}
          />
          {/* 증여자 양도소득세와 수증자 증여세의 합계(정정 신고 결과는 이번에 낼 금액과 달라 뺀다) */}
          {!breakdown.amendmentDetail && (
            <BurdenedGiftCombinedTaxCard transferTotalTax={breakdown.total.totalPayable} breakdown={breakdown.burdenedGift} />
          )}
        </PrintSection>
      )}

      {/* ── 계산결과 상세명세서 (겸용주택 모드) ── */}
      {/* 신고서 양식 32 항목별 산식·변수값·법령 노출 — mixedUseDetail은 단건 모드로 처리 */}
      <PrintSection id="detailed-statement" selectedIds={selectedPrintIds}>
      <DetailedCalculationStatementCard
        result={filingProps.result}
        formData={formData}
        asset={formData?.assets[0]}
        filingAnnotations={filingFormAnnotations(filingProps)}
      />
      </PrintSection>

      {/* ── 증여세 신고서 양식(별지 제10호) — 부담부증여 무상이전분. 납세의무자는 수증자 ── */}
      {hasBurdenedGiftFilingForm(breakdown.burdenedGift) && (
        <PrintSection id="gift-filing-form" selectedIds={selectedPrintIds}>
          <BurdenedGiftFilingFormSection breakdown={breakdown.burdenedGift} />
        </PrintSection>
      )}

      {/* ── 건물 기준시가 계산서 (PHD 3시점 일괄 스냅샷 소속 시) ── */}
      {/* 겸용 입력폼 PHD 배치가 bsp-{assetId}-phd-* 스냅샷을 저장 → 여기서 소속 재유도·출력.
          엔진·스냅샷 생성 무변경, 단건 TransferTaxResultView와 동일 배선(inputData=assets). */}
      {hasBuildingStdReport({ assets: formData?.assets }) && (
        <PrintSection id="building-std-report" selectedIds={selectedPrintIds}>
          <BuildingStdPriceReportSection inputData={{ assets: formData?.assets }} />
        </PrintSection>
      )}

      {/*
        면책 고지 — 선택 출력과 무관하게 **항상** 인쇄되어야 하므로 `PrintSection` 밖이다
        (`TransferTaxResultView.tsx:709`와 같은 규약).

        🔴 겸용주택 결과·PDF에만 이 고지가 없었다 (2026-09-07 UI 리뷰). 같은 물건을 단건(주택)으로
           계산하면 붙으므로, **자산 종류를 겸용으로 바꾸는 것만으로 고지가 사라졌다**.
      */}
      <DisclaimerBanner />
    </div>
  );
}
