"use client";

/**
 * BesshiBuppyo5Section — 별지 제9호서식 부표 5 화면 재현 (출력 전용).
 * 유증받은 영리법인이 없으면 그리지 않는다 — 인쇄 선택 조건(useInheritanceResultDerived)도 같은 `buildBuppyo5Data`를 본다.
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3.1
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { buildBuppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Buppyo5Sheet } from "./Buppyo5Sheet";

const Buppyo5PdfDownloadButton = dynamic(
  () => import("./Buppyo5PdfDownloadButton").then((m) => m.Buppyo5PdfDownloadButton),
  { ssr: false },
);

export function BesshiBuppyo5Section({
  result,
  heirs,
  deathDate,
}: {
  result: InheritanceTaxResult;
  heirs: Heir[];
  deathDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const data = useMemo(() => buildBuppyo5Data(result, heirs), [result, heirs]);
  if (!data) return null;

  return (
    <section
      data-testid="bp5-root"
      aria-labelledby="bp5-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp5-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 5 (영리법인 상속세 면제 및 납부)
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo5PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="bp5-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        {data.sheets.map((sheet, i) => (
          <Buppyo5Sheet key={sheet.corporateId} sheet={sheet} index={i} />
        ))}
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="bp5-notes" />
        </div>
      </div>
    </section>
  );
}
