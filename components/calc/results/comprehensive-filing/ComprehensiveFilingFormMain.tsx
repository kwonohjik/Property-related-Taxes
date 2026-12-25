"use client";

/**
 * ComprehensiveFilingFormMain — 종합부동산세 신고서 본체
 *   (현행 별지 제31호서식 <개정 2025. 3. 21.> — KoreanLaw get_annexes bylSeq 003100)
 *
 * 칸: ①~⑰ 종합부동산세 + ⑱~㉕ 농어촌특별세 납부계산서
 * testid prefix: comp-main-
 * 열: 합계 / 주택 / 종합합산토지 / 별도합산토지
 *
 * 빈칸 정책:
 *   - 가산세(⑪⑫⑬㉑)·납부유예(⑮㉓)·분납(⑯㉔)·토지 열 미해당 칸: 빈칸 — 가산세 0 전제(종전과 같음)
 *   - ⑰ = ⑭ − ⑮ − ⑯, ㉕ = ㉒ − ㉓ − ㉔ (빈칸 0 전제 → ⑭·㉒와 같은 값)
 *   - 상한초과 0이면 "0" 표시 (빈칸 아님)
 *   - ①~④·⑧·⑨: 합계 열 미기재
 *   - ⑧ 1세대 1주택자 세액공제액 = oneHouseDeduction.deductionAmount 한 칸
 *     (작성방법 9 「⑦ 산출세액 × 1주택의 공시가격 안분비율 × 세액공제율」 — 엔진 applyOneHouseDeduction과 같은 산식)
 */

import type { ReactNode } from "react";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";
import {
  BESSHI_ROW,
  BESSHI_ROW_TOTAL,
  BESSHI_ROW_HEADER,
  BESSHI_CELL_NO,
  BESSHI_CELL_LABEL,
  BESSHI_CELL_AMOUNT,
  BESSHI_CELL_RATE,
  FORM_HEADER,
  REQUIRED_DOCS,
  PAPER_SPEC,
  FILING_TYPE_LINE,
  FILING_DECLARATION,
  AGENT_DECLARATION,
  fmtKRW,
  fmtPct,
  besshiTestId,
} from "./comprehensive-filing-constants";

// ============================================================
// 파생 헬퍼: 과세물건수 (합산배제 제외 후 includedCount)
// ============================================================
function countIncluded(result: ComprehensiveTaxResult): number {
  return result.aggregationExclusion?.includedCount ?? result.properties?.length ?? 0;
}

// ============================================================
// 행 컴포넌트 — 칸 번호 · 라벨 · 합계 · 주택 · 종합합산 · 별도합산
// ============================================================

interface RowProps {
  no: string;
  label: string;
  /** 합계 열 값 — undefined면 testid 없는 빈칸 */
  total?: ReactNode;
  housing?: ReactNode;
  agg?: ReactNode;
  sep?: ReactNode;
  /** 합계·강조 행 (⑩⑭⑰⑳㉒㉕) */
  strong?: boolean;
  /** 세율 칸 (가운데 정렬) */
  rate?: boolean;
}

function FormRow({ no, label, total, housing, agg, sep, strong, rate }: RowProps) {
  const border = strong ? "border-gray-400" : "border-gray-300";
  const valueCls = rate ? BESSHI_CELL_RATE : BESSHI_CELL_AMOUNT;
  const cell = (col: string | undefined, v: ReactNode) => (
    <td className={`border ${border} ${valueCls}`} data-besshi-cell={besshiTestId("comp-main-", no, col)}>
      {v}
    </td>
  );
  return (
    <tr className={strong ? BESSHI_ROW_TOTAL : BESSHI_ROW}>
      <td className={`border ${border} ${BESSHI_CELL_NO}`}>{no}</td>
      <td className={`border ${border} ${BESSHI_CELL_LABEL}${strong ? " font-semibold" : ""}`}>{label}</td>
      {total === undefined ? <td className={`border ${border}`}></td> : cell(undefined, total)}
      {cell("housing", housing ?? "")}
      {cell("agg-land", agg ?? "")}
      {cell("sep-land", sep ?? "")}
    </tr>
  );
}

// ============================================================
// 메인 컴포넌트
// ============================================================

interface Props {
  result: ComprehensiveTaxResult;
}

export function ComprehensiveFilingFormMain({ result }: Props) {
  const year = parseInt(result.assessmentDate?.slice(0, 4) ?? "2022");
  const header = FORM_HEADER.main;

  // 주택분
  const h = result;
  const aggLand = result.aggregateLandTax;
  const sepLand = result.separateLandTax;
  const agg = aggLand?.isSubjectToTax ? aggLand : undefined;
  const sep = sepLand?.isSubjectToTax ? sepLand : undefined;

  // ⑨ 세부담상한초과 = taxCap이 있을 때: taxBeforeCap - taxCap.cappedTax (≥0)
  const housingCapExcess = h.taxCap ? Math.max(0, h.taxBeforeCap - h.taxCap.cappedTax) : 0;

  // ⑱ 농특세 과세표준 = 결정세액 합계 (⑪ 이자상당가산액 빈칸 전제)
  const ruralTaxBase = h.determinedHousingTax + (aggLand?.determinedTax ?? 0) + (sepLand?.determinedTax ?? 0);

  // ⑳ 농특세 산출세액
  const ruralTaxAmount =
    h.housingRuralSpecialTax + (aggLand?.ruralSpecialTax ?? 0) + (sepLand?.ruralSpecialTax ?? 0);

  const calcTaxTotal = h.calculatedTax + (aggLand?.calculatedTax ?? 0) + (sepLand?.calculatedTax ?? 0);
  const creditTotal =
    h.propertyTaxCredit.creditAmount +
    (aggLand?.propertyTaxCredit.creditAmount ?? 0) +
    (sepLand?.propertyTaxCredit.creditAmount ?? 0);
  const determinedTotal = ruralTaxBase; // ⑩ 합계 = 결정세액 합계 (가산세 0 전제로 ⑭·⑰도 같음)

  const blank = { total: "", housing: "", agg: "", sep: "" };
  // ⑩·⑭·⑰ 공통 — 결정세액
  const determined = {
    total: fmtKRW(determinedTotal),
    housing: fmtKRW(h.determinedHousingTax),
    agg: agg ? fmtKRW(agg.determinedTax) : "",
    sep: sep ? fmtKRW(sep.determinedTax) : "",
  };
  // ⑳·㉒·㉕ 공통 — 농특세
  const rural = {
    total: fmtKRW(ruralTaxAmount),
    housing: fmtKRW(h.housingRuralSpecialTax),
    agg: agg ? fmtKRW(agg.ruralSpecialTax) : "",
    sep: sep ? fmtKRW(sep.ruralSpecialTax) : "",
  };

  return (
    <div className="print:break-after-page print:break-inside-avoid text-xs">
      {/* 서식 헤더 */}
      <div className="text-center mb-2">
        <p className="text-sm font-bold">{header.titleTemplate(year)}</p>
        <p className="text-micro text-gray-600 dark:text-gray-400">
          {header.formCode} {header.revised}
        </p>
        <p className="text-micro text-gray-600 dark:text-gray-400 mt-0.5">{FILING_TYPE_LINE}</p>
      </div>

      {/* 과세기준일 안내 */}
      <div className="mb-2 text-micro text-gray-600 dark:text-gray-400 border border-gray-300 rounded px-2 py-1">
        과세기준일: {result.assessmentDate}
      </div>

      {/* 본체 표 */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-gray-400 dark:border-gray-600 text-xs">
          <thead>
            <tr className={BESSHI_ROW_HEADER}>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-center w-7">칸</th>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-left">구분</th>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-right min-w-[90px]">합계</th>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-right min-w-[90px]">주택</th>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-right min-w-[90px]">종합합산토지</th>
              <th className="border border-gray-400 dark:border-gray-600 px-1 py-1 text-right min-w-[90px]">별도합산토지</th>
            </tr>
          </thead>
          <tbody>
            <FormRow no="①" label="과세물건수" housing={countIncluded(h)} agg={agg ? "1" : ""} sep={sep ? "1" : ""} />
            {/* ② 감면 후 공시가격 = 부표 ② (지분·감면 반영) — 작성방법 4에 따라 부표 ②와 같은 조건(토지 결과가 있으면)으로 적는다 */}
            <FormRow
              no="②"
              label="감면 후 공시가격"
              housing={fmtKRW(h.effectiveIncludedAssessedValue ?? h.includedAssessedValue)}
              agg={aggLand ? fmtKRW(aggLand.totalOfficialValue) : ""}
              sep={sepLand ? fmtKRW(sepLand.totalPublicPrice) : ""}
            />
            <FormRow
              no="③"
              label="과세표준"
              housing={fmtKRW(h.taxBase)}
              agg={agg ? fmtKRW(agg.taxBase) : ""}
              sep={sep ? fmtKRW(sep.taxBase) : ""}
            />
            <FormRow
              no="④"
              label="세율"
              rate
              housing={fmtPct(h.appliedRate, 2)}
              agg={agg ? fmtPct(agg.appliedRate, 2) : ""}
              sep={sep ? fmtPct(sep.appliedRate, 2) : ""}
            />
            <FormRow
              no="⑤"
              label="종합부동산세액"
              total={fmtKRW(calcTaxTotal)}
              housing={fmtKRW(h.calculatedTax)}
              agg={agg ? fmtKRW(agg.calculatedTax) : ""}
              sep={sep ? fmtKRW(sep.calculatedTax) : ""}
            />
            <FormRow
              no="⑥"
              label="공제할 재산세액"
              total={fmtKRW(creditTotal)}
              housing={fmtKRW(h.propertyTaxCredit.creditAmount)}
              agg={agg ? fmtKRW(agg.propertyTaxCredit.creditAmount) : ""}
              sep={sep ? fmtKRW(sep.propertyTaxCredit.creditAmount) : ""}
            />
            {/* 토지 열은 종전과 같이 빈칸 */}
            <FormRow
              no="⑦"
              label="산출세액 (⑤-⑥)"
              total={fmtKRW(h.taxAfterPropertyCredit)}
              housing={fmtKRW(h.taxAfterPropertyCredit)}
            />
            <FormRow
              no="⑧"
              label="1세대 1주택자 세액공제액"
              housing={h.oneHouseDeduction ? fmtKRW(h.oneHouseDeduction.deductionAmount) : ""}
            />
            {/* 별도합산도 §15② 세부담상한 대상 (엔진 G-3) — 종합합산 열과 같은 식 (RO2612 view-03) */}
            <FormRow
              no="⑨"
              label="세부담상한초과세액"
              housing={fmtKRW(housingCapExcess)}
              agg={aggLand?.taxCap ? fmtKRW(Math.max(0, (aggLand.taxBeforeCap ?? 0) - aggLand.taxCap.cappedTax)) : ""}
              sep={sepLand?.taxCap ? fmtKRW(Math.max(0, (sepLand.taxBeforeCap ?? 0) - sepLand.taxCap.cappedTax)) : ""}
            />
            <FormRow no="⑩" label="결정세액 (⑤-⑥-⑧-⑨)" strong {...determined} />
            <FormRow no="⑪" label="이자상당가산액" {...blank} />
            <FormRow no="⑫" label="과소신고가산세" {...blank} />
            <FormRow no="⑬" label="납부지연가산세" {...blank} />
            <FormRow no="⑭" label="납부할총세액 (⑩+⑪+⑫+⑬)" strong {...determined} />
            <FormRow no="⑮" label="납부유예세액" {...blank} />
            <FormRow no="⑯" label="분납할세액" {...blank} />
            <FormRow no="⑰" label="신고기한 이내 납부할 세액 (⑭-⑮-⑯)" strong {...determined} />

            {/* 농어촌특별세 납부계산서 ⑱~㉕ */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={6} className="border border-gray-400 px-2 py-1 font-semibold text-center">
                농어촌특별세 납부계산서
              </td>
            </tr>
            <FormRow
              no="⑱"
              label="과세표준 (⑩+⑪)"
              total={fmtKRW(ruralTaxBase)}
              housing={fmtKRW(h.determinedHousingTax)}
              agg={agg ? fmtKRW(agg.determinedTax) : ""}
              sep={sep ? fmtKRW(sep.determinedTax) : ""}
            />
            <FormRow no="⑲" label="세율" rate total="20%" housing="20%" agg="20%" sep="20%" />
            <FormRow no="⑳" label="산출세액 (⑱×⑲)" strong {...rural} />
            <FormRow no="㉑" label="납부지연가산세" {...blank} />
            <FormRow no="㉒" label="납부할총세액 (⑳+㉑)" strong {...rural} />
            <FormRow no="㉓" label="납부유예세액" {...blank} />
            <FormRow no="㉔" label="분납할세액" {...blank} />
            <FormRow no="㉕" label="신고기한 이내 납부할 세액 (㉒-㉓-㉔)" strong {...rural} />
          </tbody>
        </table>
      </div>

      {/* 신고 확인 문구·서명란 */}
      <div className="mt-3 space-y-2 text-micro text-gray-600 dark:text-gray-400">
        <p>{FILING_DECLARATION}</p>
        <p className="text-right">년 월 일 · 신고인: (서명 또는 인)</p>
        <p>{AGENT_DECLARATION}</p>
        <p className="text-right">세무대리인: (서명 또는 인)</p>
        <p className="font-semibold">세무서장 귀하</p>
      </div>

      {/* 제출 서류 */}
      <div className="mt-3 border border-gray-300 rounded px-2 py-1.5 text-micro text-gray-600 dark:text-gray-400">
        <p className="font-semibold mb-1">제출 서류</p>
        <ol className="list-decimal pl-4 space-y-0.5">
          {REQUIRED_DOCS.map((doc, i) => <li key={i}>{doc}</li>)}
        </ol>
      </div>

      {/* 용지규격 */}
      <p className="text-micro text-gray-600 dark:text-gray-400 text-right mt-1">{PAPER_SPEC}</p>
      {/* 서식 밖 설명 — 「신고서 항목 주석」(2026-12-18 · 신고서 양식은 항목명·금액만). 인쇄 쪽 나눔을 지키려 서식 페이지 끝에 둔다 */}
      <FilingNotesFrame testId="comp-main-filing-annotations">
        <p className="text-micro">※ {header.hint}</p>
        {h.jointComparison?.applied === "separate" && (
          <p className="text-micro" data-testid="comp-main-note-joint">
            ※ ⑤~⑨는 공동명의 1주택 특례로 계산한 금액이고, ⑩ 결정세액은 부부 각각 계산한 합계(종합부동산세법 §10의2②1호)입니다.
          </p>
        )}
      </FilingNotesFrame>
    </div>
  );
}
