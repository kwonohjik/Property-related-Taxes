/**
 * 세금 계산 결과 PDF 문서 컴포넌트
 * 6개 세금 유형(양도·상속·증여·취득·재산·종부세) 전용 섹션 + 입력 조건 요약 지원
 */
import {
  Document,
  Page,
  View,
  Text,
} from "@react-pdf/renderer";
import { type R, C, s, fmt, fmtRate, num, str, bool } from "./ResultPdfPrimitives";
import { isRecord } from "./ResultPdfPrimitives";
import { noFalseHyphen } from "./besshi-pdf-format";
import { stripSoftHyphens } from "./besshi-pdf-format";
import { InheritanceGiftSection } from "./sections/inheritance-gift-section";
import { InheritanceCulturalDeferralPdfNotes } from "./sections/inheritance-cultural-deferral-notes";
import { InheritanceWarningPdfNotes } from "./sections/inheritance-warning-notes";
import { GiftWarningPdfNotes } from "./sections/gift-warning-notes";
import { AcquisitionReductionDetailsPdf } from "./sections/acquisition-reduction-details-section";
import { fmtArea } from "./ResultPdfPrimitives";
import { fmtRatePrecise } from "./ResultPdfPrimitives";
import { PROPERTY } from "@/lib/tax-engine/legal-codes/property";
import { ACQUISITION_REDUCTION_NAMES } from "@/lib/tax-engine/acquisition-reduction-names";
import type { AcquisitionReductionType } from "@/lib/tax-engine/types/acquisition.types";
import { propertyDemolishedVerdictLines } from "@/lib/calc/property-demolished-verdict-text";
import type { LandDemolishedVerdictEcho } from "@/lib/tax-engine/separate-aggregate-land";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { BuildingStdReportPdfPages } from "@/lib/pdf/BuildingStdReportPdfPages";
import { buildBuildingStdReportsFromInput } from "@/lib/calc/building-std-pdf-data";
import { resolveHeadlineTax } from "@/lib/calc/result-headline-tax";
import { DEFAULT_HEADLINE_LABEL } from "@/lib/calc/result-headline-tax";
import { amendmentLocalTaxRow } from "@/lib/calc/result-headline-tax";
import type { HeadlineTax } from "@/lib/calc/result-headline-tax";
import { multiTransferSettlementBreakdown } from "@/lib/calc/result-headline-tax";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
// ⑲ 세액감면대상금액은 조문별로 기준이 다르다(§77·§77의3 = 양도소득금액 전액 / §77의2 = 대토보상분 echo).
// 화면·신고서와 **같은 헬퍼**를 써야 값이 갈리지 않는다 — 순수 함수라 레이어 역행 없이 재사용한다
// (dual-truth 회피: memory `single-source-engine-helper`).
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

// ─── 공통 타입 ──────────────────────────────────────────────────
// 양도·취득 `steps`는 {formula, legalBasis}, 상속·증여 `breakdown`은 {note, lawRef}다 — 둘 다 읽는다(pdf-core-06).
interface CalcStep {
  label: string;
  formula?: string;
  note?: string;
  amount: number;
  legalBasis?: string;
  lawRef?: string;
}

/**
 * 「계산 단계」 표의 대표 leaf — 선택 출력이면 이 중 하나를 골랐을 때만 싣는다(print-wiring-03).
 * 종전에는 선택과 무관하게 늘 실려 별지·계산서만 골라도 1쪽에 계산 단계 전체가 나왔다.
 * 표가 없는 세목(재산·종부·국외)은 비워 둔다.
 */
const STEPS_LEAF_IDS: Record<string, string[]> = {
  transfer: ["calculation"],
  transfer_multi: ["summary", "form-table"],
  acquisition: ["steps"],
  inheritance: ["tax-summary"],
  gift: ["tax-summary"],
};

// result_data를 Record로 받아 각 세금 유형에 맞게 필드 접근

export interface ResultPdfProps {
  taxType: string;       // "transfer" | "transfer_foreign" | "acquisition" | "inheritance" | "gift" | "property" | "comprehensive_property"
  taxTypeLabel: string;
  createdAt: string;
  resultData: R;
  inputData?: R;
  /**
   * 선택 출력(상속세, PR-2). 지정 시 해당 leaf id만 PDF에 포함.
   * undefined(GET 하위호환)면 전체 렌더.
   * 현재 매핑: "tax-summary"→계산 내역 표, "heir-allocation-summary"→상속인별 집계.
   */
  selectedSectionIds?: string[];
}

// ─── 색상·스타일 ──────────────────────────────────────────────────


// ─── 헬퍼 ────────────────────────────────────────────────────────

/**
 * 맨 위 금액 카드의 보조 줄 — 헤드라인 금액이 문서 안에서 어떻게 이뤄졌는지 적는다.
 * 금액(헤드라인) 정의는 정본 `resolveHeadlineTax`(화면·이력과 공용)에 있고, 여기는 표시만 한다.
 */
function headlineSubLines(taxType: string, r: R, headline: HeadlineTax | undefined): string[] {
  if (headline?.kind !== "amount") return [];
  const d = headline.amendment;
  if (d) {
    // 수정신고·경정청구 — 화면 AmendmentResultCard의 당초·정정 결정세액과 「참고 · 정정 후 전체 세액」(pdf-transfer-01).
    // 부담부증여는 같은 화면에 증여세가 함께 뜨므로 화면처럼 「(양도세분)」으로 한정한다(totalScopeNote).
    const word = d.correctionKind === "refund_claim" ? "경정" : "수정";
    const scope = hasTransferBurdenedGift(r) ? " (양도세분)" : "";
    return [
      `당초 결정세액 ${fmt(d.originalDeterminedTax)}`,
      `${word} 결정세액 ${fmt(d.amendedDeterminedTax)}`,
      // 지방소득세가 참고값이거나 국세와 방향이 다를 때 — 안내 문장은 「계산 상세 주석」이 싣는다.
      ...(d.localIncomeTaxNote ? [`${amendmentLocalTaxRow(d).label} ${fmt(amendmentLocalTaxRow(d).amount)}`] : []),
      `참고 · ${word} 후 전체 세액${scope} ${fmt(r.totalTax)}`,
    ];
  }
  if (taxType === "inheritance") {
    // 헤드라인 = 별지9호 ㊶ — 결정세액 − 징수유예 + 면제분 납부세액 + 가산세 (화면 과세 요약 행과 같은 구성)
    const finalTax = num(r.finalTax);
    if (finalTax === undefined || headline.label === DEFAULT_HEADLINE_LABEL) return [];
    const deferred = num(r.culturalHeritageDeferredTax) ?? 0;
    const exempted = bequestCorporateExemptedPayable(r as unknown as InheritanceTaxResult);
    const penalty = (num(r.underreportPenalty) ?? 0) + (num(r.latePaymentPenalty) ?? 0);
    return [
      `결정세액 ${fmt(finalTax)}`,
      ...(deferred > 0 ? [`징수유예 차감 ${fmt(finalTax - netTaxAfterCulturalDeferral(finalTax, deferred))}`] : []),
      ...(exempted > 0 ? [`면제분 납부세액 ${fmt(exempted)}`] : []),
      ...(penalty > 0 ? [`가산세 ${fmt(penalty)}`] : []),
    ];
  }
  if (taxType === "gift") {
    const withPenalty = num(r.totalPayableWithPenalty);
    const finalTax = num(r.finalTax);
    // 화면 증여 헤드라인 보조 줄과 같은 「결정세액 + 가산세」(pdf-core-02)
    if (withPenalty !== undefined && finalTax !== undefined) {
      return [`결정세액 ${fmt(finalTax)}`, `가산세 ${fmt(withPenalty - finalTax)}`];
    }
    return [];
  }
  if (taxType === "comprehensive_property" && num(r.grandTotal) !== undefined) {
    // 종합 납부 합계 = 주택분 + 토지분 + 재산세(참고 · 7·9월 별도 고지) — 화면 「최종 합계」 섹션과 같은 구성(pdf-core-03).
    // 주택분 줄은 화면 GrandTotalSection처럼 주택분 과세 대상일 때만 싣는다.
    const land = (isRecord(r.aggregateLandTax) ? num(r.aggregateLandTax.totalTax) ?? 0 : 0)
      + (isRecord(r.separateLandTax) ? num(r.separateLandTax.totalTax) ?? 0 : 0);
    return [
      ...(bool(r.isSubjectToHousingTax) ? [`주택분 총납부세액 ${fmt(num(r.totalHousingTax) ?? 0)}`] : []),
      ...(land > 0 ? [`토지분 ${fmt(land)}`] : []),
      `재산세 (참고 · 별도 고지) ${fmt(num(r.totalPropertyTax) ?? 0)}`,
    ];
  }
  const settlement = taxType === "transfer_multi" ? multiTransferSettlementBreakdown(r) : undefined;
  if (settlement) {
    // 다건 「납부할 세액」(§111③ 정산 후) — 정산 전 결정세액·지방소득세가 아니라 세액 합계에서 기납부를 뺀 구성을 적는다.
    // 기납부가 세액을 넘으면 넘는 부분은 환급이라 납부할 세액에서 빠진다(화면 「환급세액」 행).
    // 조건·값은 정본(이력 드로어 요약과 공용).
    return [
      `세액 합계 (기납부 차감 전) ${fmt(settlement.totalBeforePrior)}`,
      `기납부세액 (국세·지방소득세) 차감 ${fmt(settlement.priorPaid)}`,
      ...(settlement.refund > 0 ? [`환급세액 (별도 환급) ${fmt(settlement.refund)}`] : []),
    ];
  }
  const determinedTax = num(r.determinedTax);
  const localIncomeTax = num(r.localIncomeTax);
  if (determinedTax !== undefined && localIncomeTax !== undefined) {
    return [`결정세액 ${fmt(determinedTax)}`, `지방소득세 ${fmt(localIncomeTax)}`];
  }
  return [];
}

/** 부담부증여 양도세 결과인가 — 단건 `transferBurdenedGiftBreakdown`, 다건 자산별·일반건물 일괄 자산별 breakdown */
function hasTransferBurdenedGift(r: R): boolean {
  if (isRecord(r.transferBurdenedGiftBreakdown)) return true;
  if (Array.isArray(r.properties) && r.properties.some((p) => isRecord(p) && isRecord(p.transferBurdenedGiftBreakdown))) return true;
  return isRecord(r.generalBuildingDetailsByAsset)
    && Object.values(r.generalBuildingDetailsByAsset).some((g) => isRecord(g) && isRecord(g.burdenedGiftBreakdown));
}
// ─── 양도세 섹션 3종 — ResultPdfTransferSections.tsx로 분리 (800줄 정책) ───
import { TransferSection, TransferMultiSection, RegulatedAssumptionPdfNote } from "./ResultPdfTransferSections";
import { ForeignTransferSection } from "./ResultPdfForeignSections";
import { TransferConfirmPdfNotes, transferPdfConfirmLines } from "./sections/transfer-confirm-notes";
import type { RegulatedAssumptionPdfGroup } from "@/lib/calc/regulated-area-assumption-text";
import type { FilingHeadPdfRow } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { displayLocalDueDate } from "@/lib/calc/filing-deadline";
import { FiledFrom2027PdfNote } from "./FiledFrom2027PdfNote";
import type { FiledFrom2027PdfNoteLine } from "@/lib/calc/surcharge-relief-scope";


function AcquisitionSection({ r, selectedSectionIds }: { r: R; selectedSectionIds?: string[] }) {
  const isExempt = bool(r.isExempt);
  if (isExempt) return null;
  // tax-detail 대표 노드 — 선택 필터(POST) 적용 시 미포함이면 null (단일 계산표, 검토 U1)
  if (selectedSectionIds !== undefined && !selectedSectionIds.includes("tax-detail")) return null;
  const bgRaw = isRecord(r.burdenedGiftBreakdown) ? r.burdenedGiftBreakdown : undefined;
  const bgSplit =
    bgRaw && num(bgRaw.onerousRate) !== undefined && num(bgRaw.gratuitousRate) !== undefined
      ? {
          onerousRate: bgRaw.onerousRate as number,
          gratuitousRate: bgRaw.gratuitousRate as number,
          onerousTax: bgRaw.onerousTax,
          gratuitousTax: bgRaw.gratuitousTax,
          onerousSurcharged: bool(bgRaw.onerousSurcharged),
          gratuitousSurcharged: bool(bgRaw.gratuitousSurcharged),
        }
      : undefined;
  return (
    <>
      <Text style={s.sectionTitle}>계산 내역</Text>
      <View style={s.table}>
        {num(r.acquisitionValue) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>취득가액</Text><Text style={s.val}>{fmt(r.acquisitionValue)}</Text></View>
        )}
        {num(r.taxBase) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>
        )}
        {num(r.appliedRate) !== undefined && !bgSplit && (
          <View style={s.row}>
            <Text style={s.lbl}>적용 세율{bool(r.isSurcharged) ? " (중과)" : ""}</Text>
            {/* 엔진 세율 정밀도 그대로 — 6~9억 선형보간(1.67%)을 소수 첫째 자리로 반올림하면 과세표준 × 세율 ≠ 본세(pdf-core-07) */}
            <Text style={s.val}>{fmtRatePrecise(r.appliedRate)}</Text>
          </View>
        )}
        {/* 부담부증여 분리 계산 — 부분별 세율 (V-3) */}
        {bgSplit && (
          <>
            <View style={s.row}>
              <Text style={s.lbl}>유상분 세율{bgSplit.onerousSurcharged ? " (중과)" : ""} · 세액</Text>
              <Text style={s.val}>{fmtRatePrecise(bgSplit.onerousRate)} · {fmt(bgSplit.onerousTax)}</Text>
            </View>
            <View style={s.row}>
              <Text style={s.lbl}>무상분 세율{bgSplit.gratuitousSurcharged ? " (중과)" : ""} · 세액</Text>
              <Text style={s.val}>{fmtRatePrecise(bgSplit.gratuitousRate)} · {fmt(bgSplit.gratuitousTax)}</Text>
            </View>
          </>
        )}
        {num(r.acquisitionTax) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>취득세 본세</Text><Text style={s.val}>{fmt(r.acquisitionTax)}</Text></View>
        )}
        {num(r.ruralSpecialTax) !== undefined && (r.ruralSpecialTax as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>농어촌특별세</Text><Text style={s.val}>{fmt(r.ruralSpecialTax)}</Text></View>
        )}
        {num(r.localEducationTax) !== undefined && (r.localEducationTax as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>지방교육세</Text><Text style={s.val}>{fmt(r.localEducationTax)}</Text></View>
        )}
        {num(r.totalTax) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>총 납부세액 (감면 전)</Text><Text style={s.valAccent}>{fmt(r.totalTax)}</Text></View>
        )}
        {num(r.reductionAmount) !== undefined && (r.reductionAmount as number) > 0 && isRecord(r.stackedReduction) && num(r.stackedReduction.amount) !== undefined ? (
          <>
            <View style={s.row}><Text style={s.lbl}>{`${ACQUISITION_REDUCTION_NAMES[r.reductionType as AcquisitionReductionType] ?? ACQUISITION_REDUCTION_NAMES.replacement} 감면 — 취득세`}</Text><Text style={s.val}>- {fmt((r.reductionAmount as number) - (r.stackedReduction.amount as number))}</Text></View>
            <View style={s.row}><Text style={s.lbl}>{`${ACQUISITION_REDUCTION_NAMES[r.stackedReduction.type as AcquisitionReductionType] ?? "다른"} 감면 — ${r.reductionType === "urban_redev" ? "남은 세액" : "남은 초과액 세액"}`}</Text><Text style={s.val}>- {fmt(r.stackedReduction.amount)}</Text></View>
          </>
        ) : num(r.reductionAmount) !== undefined && (r.reductionAmount as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>{`${ACQUISITION_REDUCTION_NAMES[r.reductionType as AcquisitionReductionType] ?? "생애최초"} 감면 — 취득세`}</Text><Text style={s.val}>- {fmt(r.reductionAmount)}</Text></View>
        )}
        {num(r.localEducationTaxReduction) !== undefined && (r.localEducationTaxReduction as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>지방교육세 감면</Text><Text style={s.val}>- {fmt(r.localEducationTaxReduction)}</Text></View>
        )}
        {num(r.ruralSpecialTaxReduction) !== undefined && (r.ruralSpecialTaxReduction as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>농어촌특별세 부과분 감면</Text><Text style={s.val}>- {fmt(r.ruralSpecialTaxReduction)}</Text></View>
        )}
        {num(r.ruralSpecialTaxOnReduction) !== undefined && (r.ruralSpecialTaxOnReduction as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>감면분 농어촌특별세</Text><Text style={s.val}>+ {fmt(r.ruralSpecialTaxOnReduction)}</Text></View>
        )}
        {num(r.totalTaxAfterReduction) !== undefined && (r.reductionAmount as number) > 0 && (
          <View style={s.rowLast}><Text style={s.lbl}>감면 후 납부세액</Text><Text style={s.val}>{fmt(r.totalTaxAfterReduction)}</Text></View>
        )}
      </View>
      <AcquisitionReductionDetailsPdf r={r} />
      {str(r.filingDeadline) && (
        <Text style={{ fontSize: 8, color: C.muted, marginTop: 3 }}>신고기한: {displayLocalDueDate(str(r.filingDeadline)!)}</Text>
      )}
    </>
  );
}

function PropertySection({ r, selectedSectionIds }: { r: R; selectedSectionIds?: string[] }) {
  // computed-tax 대표 노드 — 선택 필터(POST) 적용 시 미포함이면 계산표 생략 (검토 U1)
  const showCalc = selectedSectionIds === undefined || selectedSectionIds.includes("computed-tax");
  const showSplit = selectedSectionIds === undefined || selectedSectionIds.includes("land-split");
  if (!showCalc && !(showSplit && isRecord(r.landSplit))) return null;
  return (
    <>
      {showSplit && <PropertyLandSplitPdf r={r} />}
      {showCalc && <PropertyCalcPdf r={r} />}
    </>
  );
}

/** 토지 과세 구분별 세액(landSplit echo) — 분류별 합산 산식 요약표. 없으면 렌더하지 않는다. */
function PropertyLandSplitPdf({ r }: { r: R }) {
  const split = r.landSplit;
  if (!isRecord(split)) return null;
  const rows: { key: string; label: string; c: R }[] = [];
  if (isRecord(split.separate)) rows.push({ key: "sep", label: "별도합산분", c: split.separate });
  if (isRecord(split.comprehensive)) rows.push({ key: "comp", label: isRecord(split.separated) ? "종합합산 이관분" : "종합합산분", c: split.comprehensive });
  const limit = isRecord(split.separated) && isRecord(split.separated.areaLimit) ? split.separated.areaLimit : null;
  const factory = limit?.kind === "factory";
  return (
    <>
      <Text style={s.sectionTitle}>토지 과세 구분별 세액 ({str(split.jurisdictionBasis) ?? "같은 지방자치단체 관할구역 합산"})</Text>
      {isRecord(split.demolishedVerdict) && (
        <View style={s.table}>
          {propertyDemolishedVerdictLines(split.demolishedVerdict as unknown as LandDemolishedVerdictEcho).map((l, i, all) => (
            <View key={l.key} style={i === all.length - 1 ? s.rowLast : s.row}><Text style={s.lbl}>철거ㆍ멸실 특례 — {l.label}: {l.text}</Text></View>
          ))}
        </View>
      )}
      {isRecord(split.separated) && (
        <View style={s.table}>
          {limit && (
            <>
              <View style={s.row}><Text style={s.lbl}>{factory ? "공장 부속토지 면적" : "목장용지 면적"}</Text><Text style={s.val}>{fmtArea(limit.totalArea)}</Text></View>
              <View style={s.row}><Text style={s.lbl}>{factory ? "공장입지기준면적" : "가축별 기준면적"}</Text><Text style={s.val}>{fmtArea(limit.standardArea)}</Text></View>
              <View style={s.row}><Text style={s.lbl}>분리과세 인정 면적</Text><Text style={s.val}>{fmtArea(limit.recognizedArea)}</Text></View>
              <View style={s.row}><Text style={s.lbl}>종합합산으로 넘어가는 초과 면적</Text><Text style={s.val}>{fmtArea(limit.excessArea)}</Text></View>
            </>
          )}
          <View style={s.row}><Text style={s.lbl}>분리과세분 이 필지 분리과세 인정 공시가액</Text><Text style={s.val}>{fmt(split.separated.ownValue)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>분리과세분 과세표준 (천원 미만 절사)</Text><Text style={s.val}>{fmt(split.separated.ownTaxBase)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>분리과세분 세율</Text><Text style={s.val}>{fmtRatePrecise(split.separated.appliedRate)}</Text></View>
          <View style={s.rowBg}><Text style={s.lbl}>분리과세분 세액 (합산하지 않음)</Text><Text style={s.valAccent}>{fmt(split.separated.tax)}</Text></View>
        </View>
      )}
      {rows.map(({ key, label, c }) => (
        <View key={key} style={s.table}>
          <View style={s.row}><Text style={s.lbl}>{label} 이 필지 공시가액</Text><Text style={s.val}>{fmt(c.ownValue)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>{label} 같은 관할구역 다른 토지 공시가액 합계</Text><Text style={s.val}>{fmt(c.otherValue)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>{label} 합산 과세표준</Text><Text style={s.val}>{fmt(c.combinedTaxBase)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>{label} 합산 산출세액</Text><Text style={s.val}>{fmt(c.combinedGrossTax)}</Text></View>
          <View style={s.rowBg}><Text style={s.lbl}>{label} 이 필지 몫</Text><Text style={s.valAccent}>{fmt(c.share)}</Text></View>
        </View>
      ))}
      <View style={s.table}>
        {num(split.taxBeforeCap) !== undefined && (
          <View style={s.rowLast}><Text style={s.lbl}>{isRecord(split.cap) ? "이 필지 합계 (세부담상한 적용 전)" : "이 필지 합계 (= 산출세액)"}</Text><Text style={s.val}>{fmt(split.taxBeforeCap)}</Text></View>
        )}
      </View>
    </>
  );
}

/**
 * 재산세 「적용 세율」 칸 — 화면(`PropertyTaxResultView`)처럼 landSplit이 있으면 분류별 합산 문구다.
 * 이 필지 과세표준 옆에 「누진세율」을 적으면 산출세액(합산 세액 중 이 필지 몫)과 맞지 않는다(pdf-core-08).
 */
function propertyRateText(r: R): string {
  if (isRecord(r.landSplit) && isRecord(r.landSplit.separated)) return num(r.appliedRate) === 0 ? "분류별 (위 표)" : fmtRatePrecise(r.appliedRate);
  if (isRecord(r.landSplit)) return "분류별 합산 과세 — 같은 관할구역 합산 세액 중 이 필지 몫의 합계";
  return num(r.appliedRate) === 0 ? "누진세율 (구간별)" : fmtRatePrecise(r.appliedRate);
}

export function PropertyCalcPdf({ r }: { r: R }) {
  return (
    <>
      <Text style={s.sectionTitle}>계산 내역</Text>
      <View style={s.table}>
        {num(r.publishedPrice) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>공시가격</Text><Text style={s.val}>{fmt(r.publishedPrice)}</Text></View>
        )}
        {num(r.fairMarketRatio) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>공정시장가액비율</Text><Text style={s.val}>{bool(r.fairMarketRatioNotApplied) ? `미적용 — 선박·항공기 과세표준 = 시가표준액 (${PROPERTY.VESSEL_AIRCRAFT_TAX_BASE})` : fmtRate(r.fairMarketRatio)}</Text></View>
        )}
        {num(r.taxBase) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>
        )}
        {num(r.appliedRate) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>적용 세율</Text><Text style={s.val}>{propertyRateText(r)}</Text></View>
        )}
        {num(r.calculatedTax) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>산출세액</Text><Text style={s.val}>{fmt(r.calculatedTax)}</Text></View>
        )}
        {isRecord(r.jeonseFraudReduction) && bool(r.jeonseFraudReduction.applied) && num(r.jeonseFraudReduction.reductionAmount) !== undefined && (
          <View style={s.row}>
            <Text style={s.lbl}>{`전세사기피해주택 재산세 경감 (${Math.round((num(r.jeonseFraudReduction.reductionRate) ?? 0) * 100)}%) — 경감 전 본세 ${fmt(r.jeonseFraudReduction.determinedTaxBeforeReduction)}`}</Text>
            <Text style={s.val}>{`-${fmt(r.jeonseFraudReduction.reductionAmount)}`}</Text>
          </View>
        )}
        {num(r.determinedTax) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>확정세액</Text><Text style={s.valAccent}>{fmt(r.determinedTax)}</Text></View>
        )}
        {num(r.totalSurtax) !== undefined && (r.totalSurtax as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>부가세 합계</Text><Text style={s.val}>{fmt(r.totalSurtax)}</Text></View>
        )}
        {num(r.totalPayable) !== undefined && (
          <View style={s.rowLast}><Text style={s.lbl}>총 납부세액</Text><Text style={s.val}>{fmt(r.totalPayable)}</Text></View>
        )}
      </View>
      {bool(r.oneHouseSpecialApplied) && (
        <Text style={{ fontSize: 8, color: C.success, marginTop: 3 }}>1세대1주택 특례 적용됨</Text>
      )}
      {isRecord(r.jeonseFraudReduction) && isRecord(r.jeonseFraudReduction.duplicate) && (
        <Text style={{ fontSize: 8, marginTop: 3 }}>
          {`${bool(r.jeonseFraudReduction.applied) ? "1세대 1주택 특례세율 미적용" : "전세사기피해주택 경감 미적용"} — 지방세법 §111의2④ 중복 배제. 재산세(도시지역분 포함) 특례세율 ${fmt(r.jeonseFraudReduction.duplicate.oneHouseSpecialTax)} · 경감 ${fmt(r.jeonseFraudReduction.duplicate.jeonseReductionTax)} 중 적은 쪽을 적용했습니다.`}
        </Text>
      )}
    </>
  );
}

/** 2027 귀속부터의 세액공제 금액 한도(종합부동산세법 §9⑤ 단서)가 걸렸으면 덧붙인다 */
function oneHouseCreditCapNote(r: R): string {
  const d = isRecord(r.oneHouseDeduction) ? r.oneHouseDeduction : undefined;
  const cap = num(d?.amountCap);
  return cap !== undefined && (num(d?.amountBeforeCap) ?? 0) > cap ? ` (한도 ${fmt(cap)} 적용)` : "";
}

function oneHouseDeductionAmount(r: R): number {
  return isRecord(r.oneHouseDeduction) ? num(r.oneHouseDeduction.deductionAmount) ?? 0 : 0;
}

function ComprehensiveSection({ r, selectedSectionIds }: { r: R; selectedSectionIds?: string[] }) {
  // housing-tax 대표 노드 — 선택 필터 적용 시 미포함이면 null (주택분 계산표만, 토지분 PDF 없음, 검토 U1)
  if (selectedSectionIds !== undefined && !selectedSectionIds.includes("housing-tax")) return null;
  // 2027~: 납세의무 기준 이하(§7①) — 공제·세율 행 대신 이유를 적는다(공제 후 금액이 남아도 과세하지 않는다)
  const d27 = isRecord(r.housingDeduction2027) ? r.housingDeduction2027 : undefined;
  if (d27 && d27.exceedsThreshold === false) {
    return (
      <>
        <Text style={s.sectionTitle}>계산 내역 (주택분)</Text>
        <View style={s.table}>
          <View style={s.row}><Text style={s.lbl}>공시가격 합산액 (합산배제 주택 포함)</Text><Text style={s.val}>{fmt(d27.thresholdValue)}</Text></View>
          <View style={s.row}><Text style={s.lbl}>납세의무 기준 (종합부동산세법 §7①)</Text><Text style={s.val}>{fmt(d27.threshold)}</Text></View>
          <View style={s.rowLast}><Text style={s.lbl}>주택분 종합부동산세</Text><Text style={s.val}>납세의무 없음</Text></View>
        </View>
      </>
    );
  }
  return (
    <>
      <Text style={s.sectionTitle}>계산 내역 (주택분)</Text>
      <View style={s.table}>
        {num(r.includedAssessedValue) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>과세 대상 공시가격 합계</Text><Text style={s.val}>{fmt(r.includedAssessedValue)}</Text></View>
        )}
        {num(r.basicDeduction) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>기본공제</Text><Text style={s.val}>{(num(r.basicDeduction) ?? 0) > 0 ? `- ${fmt(r.basicDeduction)}` : "0"}</Text></View>
        )}
        {num(r.fairMarketRatio) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>공정시장가액비율</Text><Text style={s.val}>{fmtRate(r.fairMarketRatio)}</Text></View>
        )}
        {num(r.taxBase) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>
        )}
        {num(r.appliedRate) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>적용 세율</Text><Text style={s.val}>{num(r.appliedRate) === 0 ? "누진세율 (구간별)" : fmtRate(r.appliedRate)}</Text></View>
        )}
        {/* 산출세액 → 결정세액 사이 행 — 화면 「주택분 세액 계산」(같은 print id housing-tax)과 같은 엔진 echo(pdf-core-10) */}
        {(num(r.progressiveDeduction) ?? 0) > 0 && (
          <View style={s.row}><Text style={s.lbl}>누진공제</Text><Text style={s.val}>- {fmt(r.progressiveDeduction)}</Text></View>
        )}
        {num(r.calculatedTax) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>산출세액</Text><Text style={s.val}>{fmt(r.calculatedTax)}</Text></View>
        )}
        {isRecord(r.propertyTaxCredit) && num(r.propertyTaxCredit.creditAmount) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>재산세 비율 안분 공제</Text><Text style={s.val}>{(num(r.propertyTaxCredit.creditAmount) ?? 0) > 0 ? `- ${fmt(r.propertyTaxCredit.creditAmount)}` : "0"}</Text></View>
        )}
        {oneHouseDeductionAmount(r) > 0 && (
          <View style={s.row}><Text style={s.lbl}>1세대1주택 세액공제{oneHouseCreditCapNote(r)}</Text><Text style={s.val}>- {fmt(oneHouseDeductionAmount(r))}</Text></View>
        )}
        {isRecord(r.taxCap) && (
          <View style={s.row}>
            <Text style={s.lbl}>세부담 상한 ({fmtRate(r.taxCap.capRate)} = {fmt(r.taxCap.capAmount)}, {bool(r.taxCap.isApplied) ? "상한 적용됨" : "상한 미도달"})</Text>
            <Text style={s.val}>{fmt(r.taxCap.cappedTax)}</Text>
          </View>
        )}
        {isRecord(r.jointComparison) && (
          <>
            <View style={s.row}><Text style={s.lbl}>공동명의 1주택 특례 세액 (종합부동산세법 §10의2②2호)</Text><Text style={s.val}>{fmt(r.jointComparison.specialTax)}</Text></View>
            <View style={s.row}><Text style={s.lbl}>부부 각각 계산한 세액 합계 (같은 항 1호)</Text><Text style={s.val}>{fmt(r.jointComparison.separateTax)}</Text></View>
          </>
        )}
        {num(r.determinedHousingTax) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>결정세액</Text><Text style={s.valAccent}>{fmt(r.determinedHousingTax)}</Text></View>
        )}
        {num(r.housingRuralSpecialTax) !== undefined && (r.housingRuralSpecialTax as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>농어촌특별세</Text><Text style={s.val}>{fmt(r.housingRuralSpecialTax)}</Text></View>
        )}
        {num(r.totalHousingTax) !== undefined && (
          <View style={s.rowLast}><Text style={s.lbl}>주택분 총납부세액</Text><Text style={s.val}>{fmt(r.totalHousingTax)}</Text></View>
        )}
      </View>
      {/* 공제액이 있을 때만 — 1주택이어도 고령자·장기보유 공제율이 0이면 공제가 없다(화면 세액공제 행과 같은 게이트, pdf-core-09) */}
      {oneHouseDeductionAmount(r) > 0 && (
        <Text style={{ fontSize: 8, color: C.success, marginTop: 3 }}>1세대1주택자 세액공제 적용됨</Text>
      )}
    </>
  );
}

// 입력 조건 요약 — 핵심 키만 표시
const INPUT_FIELD_LABELS: Record<string, Record<string, string>> = {
  transfer: {
    transferPrice: "양도가액",
    acquisitionPrice: "취득가액",
    holdingYears: "보유기간(년)",
    residenceYears: "거주기간(년)",
    propertyType: "자산 유형",
    isAdjustedArea: "조정대상지역",
  },
  acquisition: {
    acquisitionPrice: "취득가액",
    propertyType: "물건 종류",
    acquisitionCause: "취득 원인",
    isFirstHome: "생애최초",
    isAdjustedArea: "조정대상지역",
  },
  inheritance: {
    totalPropertyValue: "상속재산 총액",
    numberOfHeirs: "상속인 수",
    spouseInherits: "배우자 상속",
  },
  gift: {
    propertyValue: "증여재산가액",
    donorRelation: "증여자 관계",
    isGenerationSkip: "세대생략 여부",
  },
  property: {
    officialPrice: "공시가격",
    propertyType: "과세 유형",
    isOneHousehold: "1세대1주택",
  },
  comprehensive_property: {
    officialPrice: "공시가격",
    isOneHouseOwner: "1세대1주택",
    numberOfHouses: "주택 수",
  },
};

function InputSection({ taxType, inputData }: { taxType: string; inputData: R }) {
  const fields = INPUT_FIELD_LABELS[taxType] ?? {};
  const entries = Object.entries(fields)
    .map(([key, label]) => {
      const v = inputData[key];
      if (v === undefined || v === null) return null;
      let display: string;
      if (typeof v === "boolean") display = v ? "예" : "아니오";
      else if (typeof v === "number") display = key.toLowerCase().includes("price") || key.toLowerCase().includes("value") ? fmt(v) : String(v);
      else display = String(v);
      return { label, display };
    })
    .filter(Boolean) as { label: string; display: string }[];

  if (entries.length === 0) return null;

  return (
    <>
      <Text style={s.sectionTitle}>입력 조건 요약</Text>
      <View style={[s.table, { marginBottom: 6 }]}>
        <View style={s.inputGrid}>
          {entries.map(({ label, display }, i) => (
            <View key={i} style={s.inputItem}>
              <Text style={s.inputKey}>{label}</Text>
              <Text style={s.inputVal}>{display}</Text>
            </View>
          ))}
        </View>
      </View>
    </>
  );
}

// 계산 단계 표를 앞 행들과 마지막 행으로 나눌 때 맞닿는 변의 테두리·둥근 모서리를 없앤다.
const STEPS_HEAD = { borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 };
const STEPS_TAIL = { borderTopWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 };

/** 계산 단계 글 칸 안쪽 폭(pt) — 본문 511에서 안여백 30과 가장 긴 금액(1조 이상) 자리를 뺀 값 */
const STEP_TEXT_PT = 380;

function StepCells({ step }: { step: CalcStep }) {
  const detail = step.formula ?? step.note;
  const basis = step.legalBasis ?? step.lawRef;
  return (
    <>
      <View style={s.stepInfo}>
        <Text {...noFalseHyphen(step.label, STEP_TEXT_PT, 8)} style={s.stepLabel}>{step.label}</Text>
        <Text {...noFalseHyphen(detail ?? "", STEP_TEXT_PT, 7)} style={s.stepFormula}>{detail}</Text>
        {basis && <Text {...noFalseHyphen(basis, STEP_TEXT_PT, 7)} style={s.stepLegal}>{basis}</Text>}
      </View>
      <Text style={s.stepAmount}>{fmt(step.amount)}</Text>
    </>
  );
}

function Disclaimer() {
  return (
    <View style={s.disclaimer}>
      <Text style={s.disclaimerText}>
        ※ 이 계산서는 참고용이며 법적 효력이 없습니다. 실제 납부세액은 과세관청 신고 또는 전문 세무사 상담을 통해 확인하시기 바랍니다.
      </Text>
      <Text style={[s.disclaimerText, { marginTop: 2 }]}>
        ※ 세법 개정으로 인해 실제 세액과 다를 수 있습니다. 중요한 의사결정 전 반드시 전문가와 상의하시기 바랍니다.
      </Text>
    </View>
  );
}

// ─── 메인 PDF 문서 ────────────────────────────────────────────────
export function ResultPdfDocument({
  taxType,
  taxTypeLabel,
  createdAt,
  resultData,
  inputData: rawInputData,
  selectedSectionIds,
}: ResultPdfProps) {
  // 소프트 하이픈만인 이름은 PDF 생성을 실패시킨다 — 모든 섹션·별지가 이 두 값만 읽으므로 여기 한 곳에서 뺀다
  const r = stripSoftHyphens(resultData);
  const inputData = stripSoftHyphens(rawInputData);
  // 맨 위 금액 — 세목별 정본(화면·이력과 같은 축). 비과세 경정청구는 비과세 카드 대신 환급 금액을 싣는다.
  const headline = resolveHeadlineTax(taxType, r);
  const isExempt = headline?.kind === "exempt";
  const subLines = headlineSubLines(taxType, r, headline);
  const stepsSelected = selectedSectionIds === undefined
    || (STEPS_LEAF_IDS[taxType] ?? []).some((id) => selectedSectionIds.includes(id));
  const steps = !stepsSelected ? []
    : Array.isArray(r.steps) ? (r.steps as CalcStep[])
    : Array.isArray(r.breakdown) ? (r.breakdown as CalcStep[])
    : [];
  // 양도세 「확인이 필요한 사항」 — 화면 카드와 같은 문장. 다른 PDF 줄(계산 상세 주석)은 이 문장을 되풀이하지 않는다.
  const confirmLines = taxType === "transfer" || taxType === "transfer_multi" ? transferPdfConfirmLines(r) : [];

  return (
    <Document title={`${taxTypeLabel} 계산 결과`} author="KoreanTaxCalc">
      <Page size="A4" style={s.page}>

        {/* 헤더 */}
        <View style={s.header}>
          <View style={s.headerRow}>
            <Text style={s.appName}>KoreanTaxCalc</Text>
            <Text style={s.headerDate}>{createdAt} 생성</Text>
          </View>
          <Text style={s.headerTitle}>세금 계산 결과서</Text>
          <View style={s.badge}><Text style={s.badgeText}>{taxTypeLabel}</Text></View>
        </View>

        {/* 총 납부세액 카드 */}
        {isExempt ? (
          <View style={s.totalCardExempt}>
            <Text style={s.exemptTitle}>비과세</Text>
            <Text style={s.exemptSub}>{str(r.exemptReason) ?? "납부세액 0"}</Text>
          </View>
        ) : (
          <View style={s.totalCard}>
            <Text style={s.totalLabel}>{headline?.kind === "amount" ? headline.label : DEFAULT_HEADLINE_LABEL}</Text>
            <Text style={s.totalAmount}>{fmt(headline?.kind === "amount" ? headline.amount : undefined)}</Text>
            {subLines.length > 0 && (
              <View style={s.totalSub}>
                {subLines.map((line) => (<Text key={line} style={s.totalSubText}>{line}</Text>))}
              </View>
            )}
          </View>
        )}

        {/* 입력 조건 요약 */}
        {inputData && <InputSection taxType={taxType} inputData={inputData} />}

        {/* 세금 유형별 상세 섹션 */}
        {taxType === "transfer" && <TransferSection r={r} selectedSectionIds={selectedSectionIds} phdApartment={inputData?.phdApartment === true} headRows={inputData?.filingHeadRows as FilingHeadPdfRow[] | undefined} codeRows={inputData?.filingCodeRows as FilingHeadPdfRow[] | undefined} filingNotes={Array.isArray(inputData?.filingNoteLines) ? (inputData.filingNoteLines as string[]) : undefined} confirmLines={confirmLines} />}
        {taxType === "transfer_foreign" && <ForeignTransferSection r={r} inputData={inputData} selectedSectionIds={selectedSectionIds} />}
        {taxType === "transfer_multi" && <TransferMultiSection r={r} selectedSectionIds={selectedSectionIds} codeRows={inputData?.filingCodeRows as FilingHeadPdfRow[] | undefined} filingNotes={Array.isArray(inputData?.filingNoteLines) ? (inputData.filingNoteLines as string[]) : undefined} confirmLines={confirmLines} />}
        {/* 조정대상지역 주소 문자열 판정 가정 — 화면 줄처럼 항목 선택과 무관하게 싣는다(결과뷰가 같은 leaf로 만든 값). */}
        {(taxType === "transfer" || taxType === "transfer_multi") && (
          <RegulatedAssumptionPdfNote groups={inputData?.regulatedAreaAssumptions as RegulatedAssumptionPdfGroup[] | undefined} />
        )}
        {(taxType === "transfer" || taxType === "transfer_multi") && (
          <FiledFrom2027PdfNote notes={inputData?.filedFrom2027Notes as FiledFrom2027PdfNoteLine[] | undefined} />
        )}
        {/* 확인이 필요한 사항 — 맨 위 금액 카드에도 걸리는 사항이라 항목 선택과 무관하게 싣는다. */}
        <TransferConfirmPdfNotes lines={confirmLines} />
        {taxType === "acquisition" && <AcquisitionSection r={r} selectedSectionIds={selectedSectionIds} />}
        {(taxType === "inheritance" || taxType === "gift") && <InheritanceGiftSection r={r} taxType={taxType} inputData={inputData} selectedSectionIds={selectedSectionIds} />}
        {/* §74 징수유예 확인 필요 고지 — 징수유예 차감·가산세가 맨 위 금액 카드·별지9호에도 찍히므로 항목 선택과 무관하게 싣는다(RO2612 별건 4). */}
        {taxType === "inheritance" && <InheritanceCulturalDeferralPdfNotes result={r as unknown as InheritanceTaxResult} />}
        {/* 주의 사항 — 화면 「주의 사항」 카드와 같은 목록. 금액의 확인 필요 사항이라 항목 선택과 무관하게 싣는다. */}
        {taxType === "inheritance" && <InheritanceWarningPdfNotes result={r as unknown as InheritanceTaxResult} estateItems={inputData?.estateItems as EstateItem[] | undefined} />}
        {taxType === "gift" && (
          <GiftWarningPdfNotes
            result={r as unknown as GiftTaxResult}
            simultaneousResults={r.simultaneousResults as GiftTaxResult[] | undefined}
            simultaneousLabels={r.simultaneousResultLabels as string[] | undefined}
          />
        )}
        {taxType === "property" && <PropertySection r={r} selectedSectionIds={selectedSectionIds} />}
        {taxType === "comprehensive_property" && <ComprehensiveSection r={r} selectedSectionIds={selectedSectionIds} />}

        {/* 계산 단계 — 행은 쪽 경계에서 가르지 않고, 마지막 행은 면책 고지와 묶어 고지만 남는 쪽을 막는다(그래서 표를 둘로 나눈다). */}
        {steps.length > 0 && (
          <>
            <Text style={s.sectionTitle} minPresenceAhead={40}>계산 단계</Text>
            {steps.length > 1 && (
              <View style={[s.stepsTable, STEPS_HEAD]}>
                {steps.slice(0, -1).map((step, i) => (
                  <View key={i} style={s.stepRow} wrap={false}><StepCells step={step} /></View>
                ))}
              </View>
            )}
            <View wrap={false}>
              <View style={steps.length > 1 ? [s.stepsTable, STEPS_TAIL] : s.stepsTable}>
                <View style={s.stepRowLast}><StepCells step={steps[steps.length - 1]} /></View>
              </View>
              <Disclaimer />
            </View>
          </>
        )}

        {/* 면책 고지 — 계산 단계가 있으면 위 묶음 안에서 그린다 */}
        {steps.length === 0 && <Disclaimer />}

        <Text style={s.pageNumber} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} fixed />
      </Page>

      {/* 상속세 별지 선택 출력 (PR-3a/3b) — filing-form-9·부표2·부표3묶음·상장·비상장 */}
      {taxType === "inheritance" && (
        <InheritanceSelectedBesshiPages
          resultData={r}
          inputData={inputData}
          selectedSectionIds={selectedSectionIds}
        />
      )}

      {/* 증여세 별지 선택 출력 (PR-B2) — 별지10호·부표1·상장·비상장 */}
      {taxType === "gift" && (
        <GiftSelectedBesshiPages
          resultData={r}
          inputData={inputData}
          selectedSectionIds={selectedSectionIds}
        />
      )}

      {/* 건물 기준시가 계산서 — 양도(단건·다건)·상속·증여 공통(input_data 스냅샷 재유도).
          `transfer_multi`는 다건 결과뷰의 taxType이다 — 빠뜨리면 선택해도 PDF에 조용히 안 실린다. */}
      {(taxType === "transfer" || taxType === "transfer_multi" || taxType === "inheritance" || taxType === "gift") && (
        <BuildingStdReportPdfPages
          models={buildBuildingStdReportsFromInput(inputData)}
          selectedSectionIds={selectedSectionIds}
        />
      )}
    </Document>
  );
}

