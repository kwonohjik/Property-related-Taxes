"use client";

/**
 * ComprehensiveFilingFormSection — 서식 4종 컨테이너
 *
 * 설계: ui.design §2
 * - 펼침 토글: 화면에서 hidden, 클릭 시 expand, 인쇄 시 항상 표시 (print:block)
 * - CSS-only 인쇄: useEffect·isPrinting 금지 → Tailwind print: 클래스만
 * - 게이팅: main·buppyo3 항상 / buppyo5 = 주택·토지 중 taxCap 존재(hasBuppyo5TaxCap) / buppyo5sub = previousYearEquivalent 존재
 * - 인적사항 패널: 로컬 useState만 (주민번호 민감정보)
 *
 * print:break-after-page 각 서식 구분 (CSS 인쇄 페이지 분할)
 */

import { useState } from "react";
import { FileText } from "lucide-react";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { expandToggleClass, expandToggleLabel } from "../shared/ExpandToggleButton";
import { FilingFormPersonalInfoPanel } from "./FilingFormPersonalInfoPanel";
import { ComprehensiveFilingFormMain } from "./ComprehensiveFilingFormMain";
import { ComprehensiveFilingFormBuppyo3 } from "./ComprehensiveFilingFormBuppyo3";
import { ComprehensiveFilingFormBuppyo5 } from "./ComprehensiveFilingFormBuppyo5";
import { hasBuppyo5TaxCap } from "./ComprehensiveFilingFormBuppyo5";
import { ComprehensiveFilingFormBuppyo5Sub } from "./ComprehensiveFilingFormBuppyo5Sub";
import { PrintSection } from "../shared/PrintSection";

// ============================================================
// Props
// ============================================================

interface Props {
  result: ComprehensiveTaxResult;
  /** store의 landArea (서식 표시 전용, 엔진 미전송) */
  landArea?: string;
  /** store의 area (건물면적 서식 표시 전용) */
  buildingArea?: string;
  /**
   * 직전연도 세액 직접입력 값 (previousYearTotalTax)
   * 자동모드: undefined → previousYearEquivalent 사용
   * 직접모드: 이 값 사용 (b5 ⑯에만)
   */
  previousYearTotalTaxDirect?: number;
  /** 인쇄 선택 id — 서식마다 자기 id(filing-form-main·buppyo3·buppyo5·buppyo5sub)의 PrintSection으로 감싼다 */
  selectedPrintIds: ReadonlySet<string>;
}

// ============================================================
// 메인
// ============================================================

export function ComprehensiveFilingFormSection({
  result,
  landArea,
  buildingArea,
  previousYearTotalTaxDirect,
  selectedPrintIds,
}: Props) {
  const [expanded, setExpanded] = useState(false);

  // 게이팅
  const showBuppyo5 = hasBuppyo5TaxCap(result);
  const showBuppyo5Sub = !!result.previousYearEquivalent;

  return (
    <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/20 dark:bg-blue-950/10">
      {/* 섹션 헤더 — 화면에서 펼침 토글 */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-blue-800 dark:text-blue-200 print:hidden"
      >
        <span className="flex items-center gap-2">
          <FileText className="h-4 w-4" />
          신고서 서식 (2022년판)
          <span className="text-xs font-normal text-gray-600 dark:text-gray-400">
            — 화면에서 펼쳐 확인·인쇄 가능
          </span>
        </span>
        <span className={expandToggleClass("blue")}>{expandToggleLabel(expanded)}</span>
      </button>

      {/* 현행판 상이 안내 */}
      <div className="px-4 pb-2 text-xs text-amber-700 dark:text-amber-400 print:hidden">
        ※ 현행 시행규칙 서식(2025.3.21 개정)과 별지 번호·양식이 다를 수 있습니다.
        국세청 홈택스 최신 서식과 비교하여 사용하세요.
      </div>

      {/* 컨텐츠 영역: 화면에서 hidden (expanded=true 시 block), 인쇄 시 항상 block */}
      <div
        className={`${expanded ? "block" : "hidden"} print:block px-4 pb-4 space-y-6`}
      >
        {/* 인적사항 + 신고서 본체 — 「종합부동산세 신고서」 선택 단위 */}
        <PrintSection id="filing-form-main" selectedIds={selectedPrintIds} className="space-y-6">
          <FilingFormPersonalInfoPanel />

          {/* 구분선 (화면 전용) */}
          <hr className="border-blue-200 print:hidden" />

          <ComprehensiveFilingFormMain result={result} />
        </PrintSection>

        {/* 구분선 (화면 전용) */}
        <hr className="border-blue-200 print:hidden" />

        {/* 별지3호부표 */}
        <PrintSection id="filing-form-buppyo3" selectedIds={selectedPrintIds}>
          <ComprehensiveFilingFormBuppyo3
            result={result}
            landArea={landArea}
            buildingArea={buildingArea}
          />
        </PrintSection>

        {/* 별지5호 — 주택·토지 중 세부담 상한이 있을 때만 (RO2612 S4) */}
        {showBuppyo5 && (
          <>
            <hr className="border-blue-200 print:hidden" />
            <PrintSection id="filing-form-buppyo5" selectedIds={selectedPrintIds}>
              <ComprehensiveFilingFormBuppyo5
                result={result}
                previousYearTotalTaxDirect={previousYearTotalTaxDirect}
              />
            </PrintSection>
          </>
        )}

        {/* 별지5호부표 — previousYearEquivalent 있을 때만 (자동모드) */}
        {showBuppyo5Sub && (
          <>
            <hr className="border-blue-200 print:hidden" />
            <PrintSection id="filing-form-buppyo5sub" selectedIds={selectedPrintIds}>
              <ComprehensiveFilingFormBuppyo5Sub result={result} />
            </PrintSection>
          </>
        )}
      </div>
    </div>
  );
}
