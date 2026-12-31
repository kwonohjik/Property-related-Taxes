/**
 * 결과 PDF — 상속·증여 「계산 내역」 섹션(상속인별 집계 포함).
 *
 * `ResultPdfDocument.tsx`에서 옮겼다(파일 크기 정책 — 동작 불변 이동).
 */
import { View, Text } from "@react-pdf/renderer";
import { type R, s, fmt, num } from "@/lib/pdf/ResultPdfPrimitives";
import { isRecord } from "@/lib/pdf/ResultPdfPrimitives";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritanceGiftSection({
  r,
  taxType,
  inputData,
  selectedSectionIds,
}: {
  r: R;
  taxType: string;
  inputData?: R;
  selectedSectionIds?: string[];
}) {
  const isInheritance = taxType === "inheritance";
  // 선택 필터 (상속세 PR-2·증여세 PR-B1). 미지정(전체 GET)이면 항상 렌더.
  // 증여세 pdf 채널은 tax-summary(계산표) 1종 — 별지는 PR-B2에서 승격.
  const filtered = selectedSectionIds !== undefined;
  const showSummary = !filtered || selectedSectionIds!.includes("tax-summary");
  const showHeirAllocation =
    !filtered || selectedSectionIds!.includes("heir-allocation-summary");
  const hasSplitRows = !isInheritance && Array.isArray(r.penaltyStreams) && (num(r.cashDeferred) ?? 0) > 0;
  return (
    <>
      {showSummary && (
      <>
      <Text style={s.sectionTitle}>계산 내역</Text>
      {isInheritance ? (
        <InheritanceSummaryTable result={r as unknown as InheritanceTaxResult} />
      ) : (
      <View style={s.table}>
        {!isInheritance && num(r.grossGiftValue) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>증여재산가액</Text><Text style={s.val}>{fmt(r.grossGiftValue)}</Text></View>
        )}
        {!isInheritance && num(r.aggregatedGiftValue) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>10년 합산 증여가액</Text><Text style={s.val}>{fmt(r.aggregatedGiftValue)}</Text></View>
        )}
        {num(r.totalDeduction) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>증여재산공제</Text><Text style={s.val}>{(num(r.totalDeduction) ?? 0) > 0 ? `- ${fmt(r.totalDeduction)}` : "0"}</Text></View>
        )}
        {/* 재해손실공제(상증법 §54) — 일반 스트림 몫(별지 제10호 ㉛). 증여재산공제 뒤·감정평가수수료 앞(gift-tax.ts) */}
        {!isInheritance && (num(r.disasterLossDeduction) ?? 0) > 0 && (
          <View style={s.row}><Text style={s.lbl}>재해손실공제 ({GIFT.DISASTER_DEDUCTION})</Text><Text style={s.val}>- {fmt(r.disasterLossDeduction)}</Text></View>
        )}
        {/* 과세표준 = 10년 합산 − 증여재산공제 − 감정평가수수료(gift-tax.ts) — 빠지면 표 안에서 과세표준이 맞지 않는다(pdf-core-11) */}
        {(num(r.appraisalFeeDeduction) ?? 0) > 0 && (
          <View style={s.row}><Text style={s.lbl}>감정평가수수료 공제</Text><Text style={s.val}>- {fmt(r.appraisalFeeDeduction)}</Text></View>
        )}
        {num(r.taxBase) !== undefined && (
          <View style={s.rowBg}><Text style={s.lbl}>과세표준</Text><Text style={s.valAccent}>{fmt(r.taxBase)}</Text></View>
        )}
        {num(r.computedTax) !== undefined && (
          <View style={s.row}><Text style={s.lbl}>산출세액</Text><Text style={s.val}>{fmt(r.computedTax)}</Text></View>
        )}
        {num(r.generationSkipSurcharge) !== undefined && (r.generationSkipSurcharge as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>세대생략 할증</Text><Text style={s.val}>+ {fmt(r.generationSkipSurcharge)}</Text></View>
        )}
        {num(r.totalTaxCredit) !== undefined && (r.totalTaxCredit as number) > 0 && (
          <View style={s.row}><Text style={s.lbl}>세액공제</Text><Text style={s.val}>- {fmt(r.totalTaxCredit)}</Text></View>
        )}
        {/* 조특법 특례 2-스트림 — 위 행들은 일반 스트림 값이고 결정세액에는 특례(·합산배제) 스트림 세액이 더해진다(gift-tax-two-stream.ts, pdf-core-11) */}
        {(num(r.specialStreamTax) ?? 0) > 0 && (
          <View style={s.row}><Text style={s.lbl}>특례 스트림 세액{giftSpecialLawLabel(r.specialTreatmentType)}</Text><Text style={s.val}>+ {fmt(r.specialStreamTax)}</Text></View>
        )}
        {/* 합산배제 스트림은 단일 경로에선 산출세액에 이미 합쳐져 있다 — 2-스트림(특례 유형 echo가 있는 결과)에서만 따로 더한다 */}
        {r.specialTreatmentType !== undefined && isRecord(r.aggregationExcludedDetail) && (
          <View style={s.row}><Text style={s.lbl}>합산배제 증여재산 세액 ({GIFT.AGGREGATION_EXCLUDED_PROPERTY})</Text><Text style={s.val}>+ {fmt(r.aggregationExcludedDetail.finalTax)}</Text></View>
        )}
        {num(r.finalTax) !== undefined && (
          <View style={num(r.totalPayableWithPenalty) !== undefined ? s.rowBg : hasSplitRows ? s.row : s.rowLast}><Text style={s.lbl}>결정세액</Text><Text style={s.valAccent}>{fmt(r.finalTax)}</Text></View>
        )}
        {/* 가산세 — 화면 헤드라인 「총 납부세액 (결정세액 + 가산세)」과 같은 축(pdf-core-02). 상속 표(`inheritance-summary-rows`)와 같은 라벨. */}
        {num(r.totalPayableWithPenalty) !== undefined && num(r.finalTax) !== undefined && (
          <>
            <View style={s.row}><Text style={s.lbl}>가산세</Text><Text style={s.val}>+ {fmt((r.totalPayableWithPenalty as number) - (r.finalTax as number))}</Text></View>
            {/* 2015.6.30. 이전 증여분 — 당시 기준 금액의 산식·조문 */}
            {isRecord(r.filingPenaltyDetail) && isRecord(r.filingPenaltyDetail.eraBasis) && (
              <View style={s.row}>
                <Text style={s.lblSub}>신고불성실 기준 금액 = {String(r.filingPenaltyDetail.eraBasis.formula)} ({String(r.filingPenaltyDetail.eraBasis.ruleRef)})</Text>
                <Text style={s.val}>{fmt(r.filingPenaltyDetail.penaltyBase)}</Text>
              </View>
            )}
            {/* 일반분 + 합산배제·명의신탁·특례분 병존 — 가산세는 서식(신고)별 몫(합계와 같은 echo, gift-penalty-streams.ts) */}
            {Array.isArray(r.penaltyStreams) &&
              r.penaltyStreams.filter(isRecord).map((sh, i) => (
                <View key={`pen-${i}`} style={s.row}><Text style={s.lbl}>  ㄴ {String(sh.label)}</Text><Text style={s.val}>{fmt(sh.totalPenalty)}</Text></View>
              ))}
            <View style={hasSplitRows ? s.row : s.rowLast}><Text style={s.lbl}>총 납부세액 (결정세액 + 가산세)</Text><Text style={s.valAccent}>{fmt(r.totalPayableWithPenalty)}</Text></View>
          </>
        )}
        {/* 병존이면 별지 제10호 (52) 분납칸이 「—」(합계 기준)이라 화면 분납 카드의 값을 여기에도 싣는다 — 가산세는 분납 대상이 아니다 */}
        {hasSplitRows && (
          <>
            <View style={s.row}><Text style={s.lbl}>분납 합계 (§70② — 결정세액 기준, 가산세 제외)</Text><Text style={s.val}>{fmt(r.cashDeferred)}</Text></View>
            {(r.penaltyStreams as unknown[]).filter(isRecord).map((sh, i) =>
              isRecord(sh.installment) && (num(sh.installment.splitAmount) ?? 0) > 0 ? (
                <View key={`split-${i}`} style={s.row}><Text style={s.lbl}>  ㄴ {String(sh.label)} 분납</Text><Text style={s.val}>{fmt(sh.installment.splitAmount)}</Text></View>
              ) : null,
            )}
          </>
        )}
      </View>
      )}
      </>
      )}

      {/* Phase D: 상속인별 상속세부담액 집계 표 (이미지 8) — 상속세 한정·heirs 존재 시 */}
      {showHeirAllocation && isInheritance && r.heirAllocationResult && Array.isArray(inputData?.heirs) && (inputData!.heirs as unknown[]).length > 0 && (
        <InheritanceHeirAllocationSection
          result={r as unknown as InheritanceTaxResult}
          heirs={inputData!.heirs as unknown as Heir[]}
        />
      )}
    </>
  );
}

/** 증여세 특례 스트림 조문 — 화면 `GiftTwoStreamDetailSection`과 같은 구분(창업자금 §30의5 · 가업승계 §30의6) */
function giftSpecialLawLabel(type: unknown): string {
  if (type === "startup") return ` (${TAX_CREDIT.STARTUP_FUND} 창업자금)`;
  if (type === "family_business") return ` (${TAX_CREDIT.FAMILY_BUSINESS} 가업승계)`;
  return "";
}

/** 상속세 「계산 내역」 — 결과 카드 「상속세 과세 요약」과 같은 행 구성(buildInheritanceSummaryRows). */
function InheritanceSummaryTable({ result }: { result: InheritanceTaxResult }) {
  const rows = buildInheritanceSummaryRows(result);
  return (
    <View style={s.table}>
      {rows.map((row, i) => {
        const last = i === rows.length - 1;
        const rowStyle = row.highlight ? s.rowBg : last ? s.rowLast : s.row;
        return (
          <View key={row.label} style={rowStyle}>
            <Text style={row.sub ? s.lblSub : s.lbl}>{row.label}</Text>
            <Text style={row.highlight ? s.valAccent : s.val}>
              {row.sign ? `${row.sign} ` : ""}{fmt(row.amount)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
