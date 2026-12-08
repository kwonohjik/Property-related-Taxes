"use client";

/**
 * GiftTaxFilingFormTable — 증여세 신고서 양식 표
 * 별지 제10호서식 <개정 2026. 3. 20.>
 * "증여세과세표준신고 및 자진납부계산서 (기본세율 적용 증여재산 신고용)"
 *
 * 좌측 컬럼: ⑰~㊴ (과세가액 → 과세표준 → 산출세액 계 → 이자상당액)
 * 우측 컬럼: ㊵~㊿ + 납부방법 헤더 + (51) 연부연납 · (52) 분납 · (53) 신고납부
 * 판본 표기는 행 배열에서 판별한다 — 이력에 저장된 옛 결과(구 번호)는 구 판본으로 표기.
 *
 * 출처: docs/02-design/features/gift-tax-filing-form-besshi-10.engine.design.md
 */

import { useState } from "react";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import { BesshiColumn } from "@/components/calc/results/shared/BesshiRow";
import { besshi10FormEditionLabel } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";

/**
 * ⚠️ props는 `GiftTaxResult` 전체가 아니라 **실제로 읽는 두 가지**만 받는다.
 * 같은 서식의 PDF 페이지(`FilingForm10PdfPage`)가 이미 `rows`만 받으므로 시그니처가 통일된다.
 * 덕분에 `GiftTaxResult`를 갖지 않는 호출부(부담부증여 양도세 결과탭 —
 * `breakdown.giftTax.besshi10Rows`만 보유)도 같은 컴포넌트를 쓸 수 있다.
 */
interface Props {
  rows: FilingFormRow[] | undefined;
  /** 결과 하단 안내(화면 전용 — 인쇄 시 숨김). 없으면 미표시 */
  warnings?: string[];
  /** BesshiRow data-testid prefix — E2E 셀렉터용. 예: "besshi10-0-" → tr[data-testid="besshi10-0-④"] */
  testIdPrefix?: string;
}

export function GiftTaxFilingFormTable({ rows, warnings, testIdPrefix }: Props) {
  const [showLaw, setShowLaw] = useState(false);

  if (!rows || rows.length === 0) return null;

  const leftRows = rows.filter((r) => r.column === "left");
  const rightRows = rows.filter((r) => r.column === "right");

  return (
    <div className="rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-4 space-y-3 print:border-black">
      <header className="border-b-2 border-gray-400 dark:border-gray-600 pb-2 space-y-0.5 text-center relative">
        <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
          증여세 신고서 양식 (별지 제10호서식 〈{besshi10FormEditionLabel(rows)}〉)
        </h3>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          증여세과세표준신고 및 자진납부계산서 (기본세율 적용 증여재산 신고용)
        </p>
        <button
          type="button"
          onClick={() => setShowLaw(!showLaw)}
          className="absolute top-0 right-0 text-xs text-violet-700 hover:text-violet-800 px-2 py-1 rounded hover:bg-violet-100 dark:hover:bg-violet-900/30 print:hidden dark:text-violet-400"
        >
          {showLaw ? "조문 숨김" : "조문 표시"}
        </button>
      </header>

      {/* 인쇄도 화면과 같은 2단 — A4 세로 인쇄 폭(약 718px)이 md(768px)보다 좁아 1단으로 접혔다(RO2612 r2-print-layout-09) */}
      <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-0 border-t border-gray-300 dark:border-gray-700">
        <BesshiColumn rows={leftRows} showLaw={showLaw} testIdPrefix={testIdPrefix} />
        <BesshiColumn rows={rightRows} showLaw={showLaw} testIdPrefix={testIdPrefix} />
      </div>

      {warnings && warnings.length > 0 && (
        <div className="rounded-md bg-rose-50/70 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 p-3 print:hidden">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 mb-1">
            안내 사항
          </p>
          <ul className="text-xs text-rose-700 dark:text-rose-400 space-y-1 list-disc list-inside">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
