"use client";

/**
 * ComprehensiveFilingFormBuppyo5 — 세부담 상한 초과세액 계산명세서
 *   (현행 별지 제35호서식 <개정 2025. 3. 21.> — KoreanLaw get_annexes bylSeq 003500)
 *
 * 표(1)~(4) 칸 ①~⑳. 구 별지 제5호서식 <개정 2019. 3. 20.>의 ③ 1세대1주택자 추가공제 칸은
 * 2023. 3. 20. 개정으로 삭제돼 구 ④~㉑이 ③~⑳으로 한 칸씩 당겨졌고, 구 ⑰ 상한비율 3행(150/200/300%)은 ⑯ 150% 한 칸이 됐다.
 * testid prefix: comp-b5-{칸}-{열}  열: -housing / -agg-land / -sep-land
 *
 * 빈칸 정책:
 *   - 직접입력 모드: ⑬⑭ 빈칸, ⑮에 previousYearTotalTax
 *   - 자동모드: previousYearEquivalent echo 사용
 *   - ⑳ = 0이면 "0" 표시 (빈칸 아님, U-M5)
 *   - ⑱ = result.currentYearTotalEquivalent (산식값 채택 — PDF 인쇄본 오기)
 *   - ⑯ 상한비율: 실제 적용 taxCap.capRate. 2021·2022 귀속 다주택 300%처럼 150%가 아니면 「현행 서식 원문은 150%」 각주(사용자 결정)
 *   - 토지 열 ⑫~⑳ (RO2612 S4 · view-acq-prop-comp-03 잔여): 서식 원문에 종합합산·별도합산 칸이 있고
 *     토지 상한비율은 150%(종부세법 §15①·②).
 *     값은 엔진 echo — ⑫ taxBeforeCap · ⑬⑭ previousYearEquivalent(자동) · ⑮ taxCap.previousYearTotalTax ·
 *     ⑰⑲ taxCap.capAmount · ⑱ currentYearTotalEquivalent · ⑳ taxBeforeCap − taxCap.cappedTax(본표 ⑨와 같은 식).
 *     상한이 없는 토지는 ⑫만 채우고 ⑬~⑳은 빈칸. taxBeforeCap echo가 없는 옛 이력은 ⑫·⑳ 빈칸.
 */

import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import type { TaxCapResult } from "@/lib/tax-engine/types/comprehensive.types";
import type { LandPreviousYearEquivalent } from "@/lib/tax-engine/types/comprehensive.types";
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
  DASH,
  besshiTestId,
} from "./comprehensive-filing-constants";

/**
 * 별지5호 표시 여부 — 주택·종합합산토지·별도합산토지 중 하나라도 세부담 상한(전년도 총세액 입력·자동계산)이 있으면.
 * 종전에는 주택 상한(result.taxCap)만 봐서 토지 상한만 걸린 납세자에게 서식이 나오지 않았다 (RO2612 S4).
 */
export function hasBuppyo5TaxCap(result: ComprehensiveTaxResult): boolean {
  return !!(result.taxCap || result.aggregateLandTax?.taxCap || result.separateLandTax?.taxCap);
}

/** 토지 열 ⑫~⑳ 값 — 엔진 echo만 읽는다 (land 없으면 전부 빈칸) */
function landCapCells(land: {
  taxBeforeCap?: number;
  taxCap?: TaxCapResult;
  previousYearEquivalent?: LandPreviousYearEquivalent;
  currentYearTotalEquivalent?: number;
} | undefined) {
  const cap = land?.taxCap;
  const prior = land?.previousYearEquivalent;
  return {
    // taxBeforeCap echo가 없는 옛 이력(2026-06-13 전 저장)은 ⑫·⑳을 「0」으로 단정하지 않고 빈칸 (RO2612 S4-comp 리뷰)
    c12: land?.taxBeforeCap != null ? fmtKRW(land.taxBeforeCap) : "",
    c13: cap && prior ? fmtKRW(prior.propertyTaxEquiv) : "",
    c14: cap && prior ? fmtKRW(prior.comprehensiveTaxEquiv) : "",
    c15: cap ? fmtKRW(cap.previousYearTotalTax) : "",
    // 토지 상한비율 — 서식 원문 150% (상한 미산정이면 인쇄 문구 그대로)
    c16: land ? (cap ? fmtPct(cap.capRate) : "150%") : "",
    c17: cap ? fmtKRW(cap.capAmount) : "",
    c18: cap && land?.currentYearTotalEquivalent != null ? fmtKRW(land.currentYearTotalEquivalent) : "",
    c20: cap && land?.taxBeforeCap != null ? fmtKRW(Math.max(0, land.taxBeforeCap - cap.cappedTax)) : "",
  };
}

type LandCellKey = keyof ReturnType<typeof landCapCells>;

/** 종합합산·별도합산 두 칸 */
function LandCells({
  no,
  k,
  agg,
  sep,
  border = "border-gray-300",
  cellClass = BESSHI_CELL_AMOUNT,
}: {
  no: string;
  k: LandCellKey;
  agg: ReturnType<typeof landCapCells>;
  sep: ReturnType<typeof landCapCells>;
  border?: string;
  cellClass?: string;
}) {
  return (
    <>
      <td className={`border ${border} ${cellClass}`} data-besshi-cell={besshiTestId("comp-b5-", no, "agg-land")}>
        {agg[k]}
      </td>
      <td className={`border ${border} ${cellClass}`} data-besshi-cell={besshiTestId("comp-b5-", no, "sep-land")}>
        {sep[k]}
      </td>
    </>
  );
}

// ============================================================
// Props
// ============================================================

interface Props {
  result: ComprehensiveTaxResult;
  /**
   * 직전연도 세액 직접입력 모드 값 (previousYearTotalTax)
   * 자동모드면 undefined — previousYearEquivalent.total 사용
   */
  previousYearTotalTaxDirect?: number;
}

// ============================================================
// 메인
// ============================================================

export function ComprehensiveFilingFormBuppyo5({
  result,
  previousYearTotalTaxDirect,
}: Props) {
  const year = parseInt(result.assessmentDate?.slice(0, 4) ?? "2022");
  const header = FORM_HEADER.buppyo5;

  const aggLand = result.aggregateLandTax;
  const sepLand = result.separateLandTax;
  const taxCap = result.taxCap;
  const pyEquiv = result.previousYearEquivalent;

  // 직접입력 모드 판정: previousYearEquivalent가 없으면 직접입력
  const isDirectMode = !pyEquiv;

  // ⑬⑭⑮
  const prevPropertyTax = pyEquiv?.propertyTaxEquiv;
  const prevCompTax = pyEquiv?.comprehensiveTaxEquiv;
  // 직접입력 경로는 엔진 echo taxCap.previousYearTotalTax로도 채운다(토지 열 c15와 같은 출처)
  const prevTotal = pyEquiv?.total ?? previousYearTotalTaxDirect ?? taxCap?.previousYearTotalTax;

  // ⑯ 상한비율 — 실제 적용 비율 (현행 서식 원문은 150% 한 칸)
  const capRate = taxCap?.capRate;

  // ⑰ 상한액
  const capAmount = taxCap?.capAmount;

  // ⑱ 해당연도 총세액상당액 = result.currentYearTotalEquivalent
  const currTotalEquiv = result.currentYearTotalEquivalent;

  // 토지 열 ⑫~⑳ (RO2612 S4)
  const aggCells = landCapCells(aggLand);
  const sepCells = landCapCells(sepLand);

  // ⑳ = max(0, ⑱ − ⑲) ≡ taxBeforeCap − taxCap.cappedTax
  const capExcess = taxCap
    ? Math.max(0, result.taxBeforeCap - taxCap.cappedTax)
    : 0;

  return (
    <div className="print:break-after-page print:break-inside-avoid text-xs">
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
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">주택</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">종합합산토지</th>
              <th className="border border-gray-400 px-1 py-1 text-right min-w-[90px]">별도합산토지</th>
            </tr>
          </thead>
          <tbody>
            {/* (1) 과세표준·세율·세액 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (1) 재산세 공제 전 종합부동산세액 계산
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>①</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>감면 후 공시가격</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "①", "housing")}
              >
                {/* 「감면후 공시가격」 = 공시가격 × 지분율 × (1 − 감면율) (별지 제35호서식 작성방법 1 → 제32호 작성방법 14) — RO2612 view-05 */}
                {fmtKRW(result.effectiveIncludedAssessedValue ?? result.includedAssessedValue)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "①", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.totalOfficialValue) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "①", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.totalPublicPrice) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>②</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제금액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "②", "housing")}
              >
                {fmtKRW(result.basicDeduction)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "②", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.basicDeduction) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "②", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.basicDeduction) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>③</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공정시장 가액비율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "③", "housing")}
              >
                {fmtPct(result.fairMarketRatio)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "③", "agg-land")}
              >
                {aggLand ? fmtPct(aggLand.fairMarketRatio) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "③", "sep-land")}
              >
                {sepLand ? fmtPct(sepLand.fairMarketRatio) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>④</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>종합부동산세 과세표준 (①-②)×③</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "④", "housing")}
              >
                {fmtKRW(result.taxBase)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "④", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.taxBase) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "④", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.taxBase) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑤</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>세율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑤", "housing")}
              >
                {fmtPct(result.appliedRate, 2)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑤", "agg-land")}
              >
                {aggLand ? fmtPct(aggLand.appliedRate, 2) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑤", "sep-land")}
              >
                {sepLand ? fmtPct(sepLand.appliedRate, 2) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑥</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>재산세 공제 전 종합부동산세액</td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑥", "housing")}
              >
                {fmtKRW(result.calculatedTax)}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑥", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.calculatedTax) : ""}
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑥", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.calculatedTax) : ""}
              </td>
            </tr>

            {/* (2) 세부담상한 전 종합부동산세액 계산 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (2) 세부담상한 전 종합부동산세액 계산
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑦</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제할 재산세액 — 해당연도 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑦", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.totalPropertyTax)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑦", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.propertyTaxAmount) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑦", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.propertyTaxAmount) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑧</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제할 재산세액 — 과세표준 표준세율 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑧", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.comprehensiveTaxBase)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑧", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.comprehensiveTaxBase) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑧", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.comprehensiveTaxBase) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑨</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제할 재산세액 — 총표준세율 재산세액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑨", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.propertyTaxBase)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑨", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.propertyTaxBase) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑨", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.propertyTaxBase) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑩</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>공제할 재산세액 (⑦×⑧/⑨)</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑩", "housing")}
              >
                {fmtKRW(result.propertyTaxCredit.creditAmount)}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑩", "agg-land")}
              >
                {aggLand ? fmtKRW(aggLand.propertyTaxCredit.creditAmount) : ""}
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑩", "sep-land")}
              >
                {sepLand ? fmtKRW(sepLand.propertyTaxCredit.creditAmount) : ""}
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑪</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>1세대 1주택자 세액공제액</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑪", "housing")}
              >
                {result.oneHouseDeduction
                  ? fmtKRW(result.oneHouseDeduction.deductionAmount)
                  : DASH}
              </td>
              <td className="border border-gray-300 text-center text-gray-600 dark:text-gray-400">{DASH}</td>
              <td className="border border-gray-300 text-center text-gray-600 dark:text-gray-400">{DASH}</td>
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑫</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                세부담상한 전 종합부동산세액 (⑥-⑩-⑪)
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑫", "housing")}
              >
                {fmtKRW(result.taxBeforeCap)}
              </td>
              <LandCells no="⑫" k="c12" agg={aggCells} sep={sepCells} border="border-gray-400" />
            </tr>

            {/* (3) 종합부동산세 세부담상한액 계산 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (3) 종합부동산세 세부담상한액 계산
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑬</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>전년도 총세액상당액 — 재산세</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑬", "housing")}
              >
                {/* 직접입력 모드: 빈칸, 자동모드: echo */}
                {!isDirectMode && prevPropertyTax != null ? fmtKRW(prevPropertyTax) : ""}
              </td>
              <LandCells no="⑬" k="c13" agg={aggCells} sep={sepCells} />
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑭</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>전년도 총세액상당액 — 종합부동산세</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑭", "housing")}
              >
                {!isDirectMode && prevCompTax != null ? fmtKRW(prevCompTax) : ""}
              </td>
              <LandCells no="⑭" k="c14" agg={aggCells} sep={sepCells} />
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑮</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>전년도 총세액상당액 — 합계(⑬+⑭)</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑮", "housing")}
              >
                {prevTotal != null ? fmtKRW(prevTotal) : ""}
              </td>
              <LandCells no="⑮" k="c15" agg={aggCells} sep={sepCells} />
            </tr>

            {/* ⑯ 상한비율 — 서식 원문은 150% 한 칸. 실제 적용 비율을 적는다 (150%가 아니면 표 아래 각주) */}
            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑯</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>상한비율</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_RATE}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑯", "housing")}
              >
                {capRate != null ? fmtPct(capRate) : "150%"}
              </td>
              {/* 토지 상한비율 150% (서식 원문 — 종합합산·별도합산 공통) */}
              <LandCells no="⑯" k="c16" agg={aggCells} sep={sepCells} cellClass={BESSHI_CELL_RATE} />
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑰</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                세부담상한액 (⑮×⑯)
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑰", "housing")}
              >
                {capAmount != null ? fmtKRW(capAmount) : ""}
              </td>
              <LandCells no="⑰" k="c17" agg={aggCells} sep={sepCells} border="border-gray-400" />
            </tr>

            {/* (4) 세부담상한초과세액 계산 */}
            <tr className={BESSHI_ROW_HEADER}>
              <td colSpan={5} className="border border-gray-400 px-2 py-0.5 font-semibold text-center">
                (4) 세부담상한초과세액 계산
              </td>
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑱</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>
                해당연도 총세액상당액 (⑦+⑫)
              </td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑱", "housing")}
              >
                {/* result.currentYearTotalEquivalent 우선 (산식값) */}
                {currTotalEquiv != null ? fmtKRW(currTotalEquiv) : ""}
              </td>
              <LandCells no="⑱" k="c18" agg={aggCells} sep={sepCells} />
            </tr>

            <tr className={BESSHI_ROW}>
              <td className={`border border-gray-300 ${BESSHI_CELL_NO}`}>⑲</td>
              <td className={`border border-gray-300 ${BESSHI_CELL_LABEL}`}>세부담상한액(⑰)</td>
              <td
                className={`border border-gray-300 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑲", "housing")}
              >
                {capAmount != null ? fmtKRW(capAmount) : ""}
              </td>
              {/* ⑲ = ⑰ */}
              <LandCells no="⑲" k="c17" agg={aggCells} sep={sepCells} />
            </tr>

            <tr className={BESSHI_ROW_TOTAL}>
              <td className={`border border-gray-400 ${BESSHI_CELL_NO}`}>⑳</td>
              <td className={`border border-gray-400 ${BESSHI_CELL_LABEL} font-semibold`}>
                세부담상한초과세액 (⑱-⑲&gt;0)
              </td>
              <td
                className={`border border-gray-400 ${BESSHI_CELL_AMOUNT}`}
                data-besshi-cell={besshiTestId("comp-b5-", "⑳", "housing")}
              >
                {/* 0이면 "0" 표시 (빈칸 아님, U-M5). 주택 상한이 없으면(토지 상한으로만 서식이 나온 경우) 빈칸 — RO2612 S4 */}
                {taxCap ? fmtKRW(capExcess) : ""}
              </td>
              <LandCells no="⑳" k="c20" agg={aggCells} sep={sepCells} border="border-gray-400" />
            </tr>
          </tbody>
        </table>
      </div>
      {/* 서식 밖 설명 — 「신고서 항목 주석」(2026-12-18 · 신고서 양식은 항목명·금액만). 인쇄 쪽 나눔을 지키려 서식 페이지 끝에 둔다 */}
      <FilingNotesFrame testId="comp-b5-filing-annotations">
      {capRate != null && capRate !== 1.5 && (
        <p className="text-micro">
          ※ ⑯ 상한비율: 현행 서식 원문은 150%입니다. 이 계산은 {year}년 귀속분에 적용되던 세부담 상한비율 {fmtPct(capRate)}를 적었습니다.
        </p>
      )}
      </FilingNotesFrame>
    </div>
  );
}
