"use client";

/**
 * ComprehensiveFilingFormBuppyo5Sub — 직전연도 종합부동산세상당액 계산서
 *   (현행 별지 제35호서식 부표 <개정 2025. 3. 21.> — KoreanLaw get_annexes bylSeq 003500)
 *
 * 설계: ui.design §1-4 표(1)~(2) 칸 ①~⑫ (구 별지 제5호서식 부표와 번호·행 구성 같음)
 * testid prefix: comp-b5sub-{칸}-{열}  열: -housing (토지 행 빈칸)
 *
 * 자동계산 모드일 때만 출력 (직접입력 모드: 게이팅 OFF → 컨테이너에서 조건부 렌더)
 * ② 공제금액: 실제 적용 공제액 한 칸 (현행 서식 주택 ②는 미리 인쇄된 금액 없는 빈칸 — 사용자 결정)
 */

import { isAmountCapped } from "@/components/calc/results/comprehensive-result/OneHouseCredit2027";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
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
// 메인
// ============================================================

export function ComprehensiveFilingFormBuppyo5Sub({ result }: Props) {
  const year = parseInt(result.assessmentDate?.slice(0, 4) ?? "2022");
  const header = FORM_HEADER.buppyo5sub;

  const pyEquiv = result.previousYearEquivalent;
  if (!pyEquiv) return null;

  const d = pyEquiv.detail;
  // 직전연도 재산세상당액(⑦)에 §111의2 특례세율이 쓰인 주택이 있는지 — 엔진 echo(이력 저장분은 미존재 → 각주 없음)
  const hasSpecialRate = d.propertyTaxBreakdown?.some((l) => l.oneHouseSpecialApplied === true) ?? false;

  return (
    <div className="print:break-inside-avoid text-xs">
      {/* 헤더 */}
      <div className="text-center mb-2">
        <p className="text-sm font-bold">{header.titleTemplate(year)}</p>
        <p className="text-micro text-gray-600 dark:text-gray-400">{header.formCode} {header.revised}</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-gray-400 text-xs">
          <thead>
            <tr className={BESSHI_ROW_HEADER}>
              <th className="border border-gray-400 px-1 py-1 text-center w-7">칸</th>
              <th className="border border-gray-400 px-1 py-1 text-left">구분</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[100px]">주택</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">종합합산토지</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">별도합산토지</th>
            </tr>
          </thead>
          <tbody>
            {/* (1) 과세표준·세율·세액 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (1) 과세표준 및 세액
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>①</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>감면후 공시가격</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "①", "housing")}
              >
                {/* 「감면후 공시가격」 — 엔진 echo 지분·감면 후 값 (RO2612 view-05) */}
                {fmtKRW(d.effectiveAssessedValue ?? d.assessedValue)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>②</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                공제금액
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT} text-xs`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "②", "housing")}
              >
                {fmtKRW(d.basicDeduction)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>③</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공정시장가액비율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "③", "housing")}
              >
                {fmtPct(d.fairMarketRatio)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>④</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>과세표준 (①−②)×③</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "④", "housing")}
              >
                {fmtKRW(d.taxBase)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑤</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>세율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑤", "housing")}
              >
                {fmtPct(d.appliedRate, 2)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑥</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                재산세공제전 종부세액
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑥", "housing")}
              >
                {fmtKRW(d.calculatedTax)}
              </td>
              <td className="border border-gray-400"></td>
              <td className="border border-gray-400"></td>
            </tr>

            {/* (2) 재산세상당액 및 종부세상당액 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (2) 재산세상당액 및 종합부동산세상당액
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑦</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>재산세 상당액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑦", "housing")}
              >
                {fmtKRW(pyEquiv.propertyTaxEquiv)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑧</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                과세표준에 대한 표준세율 재산세액
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑧", "housing")}
              >
                {fmtKRW(d.stdTaxNumerator)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑨</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>총표준세율 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑨", "housing")}
              >
                {fmtKRW(d.stdTaxDenominator)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑩</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                공제할 재산세액 (⑦×⑧/⑨)
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑩", "housing")}
              >
                {fmtKRW(d.creditAmount)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑪</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                1세대1주택자 세액공제액
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑪", "housing")}
              >
                {fmtKRW(d.oneHouseDeductionAmount)}
              </td>
              <td className="border border-gray-300"></td>
              <td className="border border-gray-300"></td>
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑫</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                종합부동산세 상당액 (⑥−⑩−⑪)
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5sub-", "⑫", "housing")}
              >
                {fmtKRW(pyEquiv.comprehensiveTaxEquiv)}
              </td>
              <td className="border border-gray-400"></td>
              <td className="border border-gray-400"></td>
            </tr>
          </tbody>
        </table>
      </div>
      {/* 서식 밖 설명 — 「신고서 항목 주석」(2026-12-18 · 신고서 양식은 항목명·금액만). 인쇄 쪽 나눔을 지키려 서식 페이지 끝에 둔다 */}
      <FilingNotesFrame testId="comp-b5sub-filing-annotations">
        <p className="text-micro">※ 주택만 기재 (토지 행은 빈칸)</p>
        <p className="text-micro" data-testid="comp-b5sub-note-one-house-rate">※ ⑪ 1세대1주택자 세액공제액 — {fmtPct(d.oneHouseDeductionRate)} 적용{d.oneHouseDeduction && isAmountCapped(d.oneHouseDeduction) ? `, 한도 ${fmtKRW(d.oneHouseDeduction.amountCap ?? 0)}원` : ""}</p>
        {d.housingDeduction2027?.exceedsThreshold === false && (
          <p className="text-micro" data-testid="comp-b5sub-note-threshold">
            ※ ④ 공시가격 합산액이 직전연도 납세의무 기준({fmtKRW(d.housingDeduction2027.threshold ?? 0)}원) 이하라 과세표준을 0으로 적었습니다.
          </p>
        )}
        {hasSpecialRate && (
          <p className="text-micro" data-testid="comp-b5sub-note-special-rate">
            ※ ⑦ 재산세 상당액에는 직전연도 1세대 1주택 특례세율({PROPERTY.ONE_HOUSE_SPECIAL})이 적용되었습니다. ⑧·⑨는 표준세율입니다.
          </p>
        )}
      </FilingNotesFrame>
    </div>
  );
}
