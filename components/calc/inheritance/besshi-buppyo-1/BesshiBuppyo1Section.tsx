"use client";

/**
 * BesshiBuppyo1Section — 별지 제9호서식 부표 1 화면 재현 (출력 전용, A4 가로).
 * 배분표가 없거나 상속인이 없으면 그리지 않는다 — 별지 9호와 같은 조건(useInheritanceResultDerived).
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3.1
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { buildBuppyo1Data, type BuildBuppyo1Params } from "@/lib/calc/besshi-buppyo-1-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { BP1 } from "./besshi-buppyo-1-table";
import { Buppyo1GaTable } from "./Buppyo1GaTable";
import { Buppyo1NaTable } from "./Buppyo1NaTable";

const Buppyo1PdfDownloadButton = dynamic(
  () => import("./Buppyo1PdfDownloadButton").then((m) => m.Buppyo1PdfDownloadButton),
  { ssr: false },
);

const SECTION_TITLE = "mb-1 mt-3 text-caption font-bold";

export function BesshiBuppyo1Section(props: BuildBuppyo1Params) {
  const [open, setOpen] = useState(false);
  const { result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate } = props;
  const data = useMemo(
    () => buildBuppyo1Data({ result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate }),
    [result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate],
  );
  if (!data) return null;

  return (
    <section
      data-testid="bp1-root"
      aria-labelledby="bp1-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp1-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 1 (상속세과세가액 계산)
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo1PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="bp1-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${PRINT_LANDSCAPE_SHEET} ${open ? "block" : "hidden print:block"}`}>
        <div data-testid="bp1-sheet" className="bg-white dark:bg-white p-3 text-black print:p-0">
          <p className="text-micro">{BP1.subtitle}</p>
          <h4 className="my-2 text-center text-base font-bold">{BP1.title}</h4>

          <p className={SECTION_TITLE}>{BP1.ga}</p>
          <Buppyo1GaTable data={data} />

          <p className={`${SECTION_TITLE} print:break-after-avoid`}>{BP1.na}</p>
          <Buppyo1NaTable data={data} />

          <p className="mt-2 text-right text-micro">{BP1.footer}</p>
        </div>
        <div className="mt-2 print:break-inside-avoid">
          <FilingAnnotationList lines={data.notes} testId="bp1-notes" />
        </div>
      </div>
    </section>
  );
}
