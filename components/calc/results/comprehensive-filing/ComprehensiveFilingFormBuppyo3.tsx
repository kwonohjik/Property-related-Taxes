"use client";

/**
 * ComprehensiveFilingFormBuppyo3 — 과세표준 계산명세서
 *   (현행 별지 제31호서식 부표 <개정 2025. 3. 21.> — KoreanLaw get_annexes bylSeq 003100)
 *
 * 칸 ①~⑨ (구 별지 제3호서식 부표의 ②과세면적·⑤1세대1주택자 추가공제 행은 현행 서식에 없다)
 * testid prefix: comp-b3-{칸}-{열}  열: -housing / -agg-land / -sep-land
 *
 * 빈칸 정책:
 *   - 토지 없으면 해당 열 빈칸
 *   - ③ 공제금액: 실제 적용 공제액 한 칸 (작성방법 3 — 1세대 1주택자 12억, 단일세율 법인 0, 그 외 9억.
 *     연도별 값은 엔진 basicDeduction — 2022 귀속 1주택이면 11억), 토지열=5억/80억
 *   - ⑨ 괄호 산식: 원문 인쇄는 「(⑤ × ⑥ / ⑦)」이나 칸 번호상 오기로 보아 「(⑥ × ⑦ / ⑧)」로 적고 각주로 원문 표기를 남긴다(사용자 결정)
 */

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
  fmtKRW,
  fmtPct,
  besshiTestId,
} from "./comprehensive-filing-constants";

// ============================================================
// Props
// ============================================================

interface Props {
  result: ComprehensiveTaxResult;
}

// ============================================================
// 파생 헬퍼
// ============================================================
function countIncluded(result: ComprehensiveTaxResult): number {
  return result.aggregationExclusion?.includedCount ?? 0;
}

export function ComprehensiveFilingFormBuppyo3({ result }: Props) {
  const year = parseInt(result.assessmentDate?.slice(0, 4) ?? "2022");
  const header = FORM_HEADER.buppyo3;

  const aggLand = result.aggregateLandTax;
  const sepLand = result.separateLandTax;

  return (
    <div className="print:break-after-page print:break-inside-avoid text-xs">
      {/* 헤더 */}
      <div className="text-center mb-2">
        <p className="text-sm font-bold">{header.titleTemplate(year)}</p>
        <p className="text-micro text-gray-600 dark:text-gray-400">
          {header.formCode} {header.revised}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-gray-400 dark:border-gray-600 text-xs">
          <thead>
            <tr className={BESSHI_ROW_HEADER}>
              <th className="border border-gray-400 px-1 py-1 text-center w-7">칸</th>
              <th className="border border-gray-400 px-1 py-1 text-left">구분</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">주택</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">종합합산토지</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">별도합산토지</th>
            </tr>
          </thead>
          <tbody>
            {/* ① 과세물건수 */}
            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>①</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>과세물건수</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "①", "housing")}
              >
                {countIncluded(result)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "①", "agg-land")}
              >
                {aggLand?.isSubjectToTax ? "1" : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "①", "sep-land")}
              >
                {sepLand?.isSubjectToTax ? "1" : ""}
              </td>
            </tr>

            {/* ② 감면후 공시가격 — 지분·감면 반영 후 실제 과세 기준 공시가격
                지분 적용: 공시가격 × 지분율 → effectiveIncludedAssessedValue
                감면 적용: 공시가격 × (1−감면율) → effectiveIncludedAssessedValue
                미적용: includedAssessedValue (원 공시가격 합산) */}
            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>②</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>감면후 공시가격</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "②", "housing")}
              >
                {fmtKRW(result.effectiveIncludedAssessedValue ?? result.includedAssessedValue)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "②", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.totalOfficialValue) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "②", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.totalPublicPrice) : ""}
              </td>
            </tr>

            {/* ③ 공제금액 — 실제 적용 공제액 한 칸 */}
            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>③</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제금액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "③", "housing")}
              >
                {fmtKRW(result.basicDeduction)}
              </td>
              {/* 토지: 5억/80억 고정 기재 */}
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "③", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.basicDeduction) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "③", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.basicDeduction) : ""}
              </td>
            </tr>

            {/* ④ 공정시장가액비율 */}
            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>④</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공정시장가액비율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b3-", "④", "housing")}
              >
                {fmtPct(result.fairMarketRatio)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b3-", "④", "agg-land")}
              >
                {aggLand ? fmtPct(aggLand.fairMarketRatio) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b3-", "④", "sep-land")}
              >
                {sepLand ? fmtPct(sepLand.fairMarketRatio) : ""}
              </td>
            </tr>

            {/* ⑤ 종합부동산세 과세표준 */}
            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑤</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                종합부동산세 과세표준 (②-③) × ④
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑤", "housing")}
              >
                {fmtKRW(result.taxBase)}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑤", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.taxBase) : ""}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑤", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.taxBase) : ""}
              </td>
            </tr>

            {/* ⑥⑦⑧⑨ 재산세 안분 공제 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-1 text-center font-semibold">
                재산세 비율 안분 공제 (시행령 §4의3·§5의3)
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑥</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>해당연도 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑥", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.totalPropertyTax)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑥", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.propertyTaxAmount) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑥", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.propertyTaxAmount) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑦</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                과세표준 표준세율 재산세액
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑦", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.comprehensiveTaxBase)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑦", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.comprehensiveTaxBase) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑦", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.comprehensiveTaxBase) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑧</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>총표준세율 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑧", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.propertyTaxBase)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑧", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.propertyTaxBase) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑧", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.propertyTaxBase) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑨</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                공제할 재산세액 (⑥ × ⑦ / ⑧)
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑨", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.creditAmount)}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑨", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.creditAmount) : ""}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b3-", "⑨", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.creditAmount) : ""}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {/* 서식 밖 설명 — 「신고서 항목 주석」(2026-12-18 · 신고서 양식은 항목명·금액만). 인쇄 쪽 나눔을 지키려 서식 페이지 끝에 둔다 */}
      <FilingNotesFrame testId="comp-b3-filing-annotations">
      <p className="text-micro">
        ※ ⑨ 괄호 산식: 서식 원문에는 「(⑤ × ⑥ / ⑦)」로 인쇄되어 있으나, 칸 번호상 「⑥ 해당연도 재산세액에 ⑦ 과세표준 표준세율 재산세액을 곱하고 ⑧ 총표준세율 재산세액으로 나눈 금액」을 뜻하는 것으로 보아 「(⑥ × ⑦ / ⑧)」로 적었습니다(서식 오기 여부 확인 필요).
      </p>
      </FilingNotesFrame>
    </div>
  );
}
