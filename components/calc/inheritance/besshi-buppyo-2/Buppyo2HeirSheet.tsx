"use client";

/**
 * Buppyo2HeirSheet — 부표 2 단일 상속인 2페이지 분리 (이미지 정합).
 *   - 1쪽: 가. 상속현황(①~⑧) + 나. 상속재산명세 "별첨" 스텁 + 계(⑰~㉘)
 *   - 2쪽: 「상속인별 상속재산명세」 독립 제목 + 실제 명세(⑨~⑯) + 계 행(⑮합계)
 * 나 섹션만 HorizontalScrollContainer(가로 스크롤, 277mm). 인쇄 시 1쪽 뒤 page break.
 */

import type { ReactNode } from "react";
import type { Buppyo2HeirData } from "@/lib/calc/besshi-buppyo-2-data";
import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { Buppyo2GaSection } from "./Buppyo2GaSection";
import { Buppyo2NaTable, Buppyo2NaPage1 } from "./Buppyo2NaTable";
import { Buppyo2KyeSection } from "./Buppyo2KyeSection";
import {
  BP2_NA_SECTION_TITLE,
  BP2_FORM_TITLE,
  BP2_FORM_SUBTITLE,
  BP2_FORM_SIDE,
  BP2_FOOTER,
  splitBuppyo2NaRows,
} from "./besshi-buppyo-2-constants";

const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];
const SCROLL_HINT = "← → 좌우 스크롤 또는 스크롤바 드래그로 모든 컬럼 보기";

export function Buppyo2HeirSheet({
  heirData,
  idx,
  footer,
}: {
  heirData: Buppyo2HeirData;
  idx: number;
  /** 마지막 상속인 시트의 안내·주석 — 가로 래퍼 안에 두어야 주석만 있는 세로 쪽이 생기지 않는다 */
  footer?: ReactNode;
}) {
  const num = CIRCLED[idx] ?? `${idx + 1}`;
  const a = heirData.sectionA;
  const who = a.name || a.relation;
  const { page1Rows, page2Rows, needsContinuation, needsPage2 } =
    splitBuppyo2NaRows(heirData.itemRows);

  return (
    // 「나. 상속인별 상속재산명세」(277mm)가 들어간 A4 가로 양식이라 1·2쪽 모두 가로 쪽에 인쇄한다(RO2612 F1 · 결정 D1)
    <div data-testid={`buppyo2-sheet-${idx}`} className={`mb-6 ${PRINT_LANDSCAPE_SHEET}`}>
      {/* ── 1쪽: 가 · 나(데이터/별지계속) · 계 ── */}
      <div
        data-testid={`buppyo2-sheet-${idx}-page1`}
        className={`border border-black dark:border-slate-600 p-3 print:break-inside-avoid${
          needsPage2 ? " print:break-after-page" : ""
        }`}
      >
        {/* 서식 정적 텍스트는 besshi-buppyo-2-constants가 단일 출처다. BP2_FORM_SIDE·BP2_FOOTER는
            선언만 있고 소비처가 0건이라 화면에서 빠져 있었다 — 형제 서식(Besshi1·5·Buppyo3)은
            모두 PAPER_FOOTER를, Besshi6_2는 「(앞쪽)」을 렌더한다. */}
        <header className="mb-3 print:mb-1">
          <div className="flex items-baseline justify-between">
            <p className="text-micro text-slate-600 dark:text-slate-400">{BP2_FORM_SUBTITLE}</p>
            <p className="text-micro text-gray-600 dark:text-gray-400">{BP2_FORM_SIDE}</p>
          </div>
          <p className="text-center text-lg font-bold tracking-wide text-slate-900 dark:text-slate-50">
            {BP2_FORM_TITLE}
          </p>
        </header>

        <Buppyo2GaSection data={a} idx={idx} />

        <div className="mt-3 print:mt-1" data-testid={`buppyo2-heir-${idx}-na`}>
          <p className="mb-1 text-caption font-semibold">나. 상속인별 상속재산명세</p>
          <HorizontalScrollContainer hint={SCROLL_HINT} contentPadding="p-0">
            <Buppyo2NaPage1
              rows={page1Rows}
              idx={idx}
              needsContinuation={needsContinuation}
            />
          </HorizontalScrollContainer>
        </div>

        <div className="mt-3 print:mt-1" data-testid={`buppyo2-heir-${idx}-kye`}>
          <Buppyo2KyeSection total={heirData.sectionTotal} idx={idx} />
        </div>

        <p className="mt-2 text-right text-micro text-gray-600 dark:text-gray-400">{BP2_FOOTER}</p>
      </div>

      {/* ── 2쪽: 「상속인별 상속재산명세」 — 오버플로분(중복 없음) + 계. N>5일 때만 ── */}
      {needsPage2 && (
        <div
          data-testid={`buppyo2-sheet-${idx}-page2`}
          className="mt-4 border border-black dark:border-slate-600 p-3 print:break-inside-avoid"
        >
          <p
            data-testid={`buppyo2-na-section-title-${idx}`}
            className="mb-2 text-center text-base font-bold"
          >
            {BP2_NA_SECTION_TITLE}
          </p>
          <p className="mb-1 text-caption text-gray-600 dark:text-gray-400">
            상속인 {num} {who} (1쪽에서 계속)
          </p>
          <HorizontalScrollContainer hint={SCROLL_HINT} contentPadding="p-0">
            <Buppyo2NaTable
              rows={page2Rows}
              idx={idx}
              total={heirData.itemRowsTotal}
            />
          </HorizontalScrollContainer>

          <p className="mt-2 text-right text-micro text-gray-600 dark:text-gray-400">{BP2_FOOTER}</p>
        </div>
      )}
      {footer}
    </div>
  );
}
