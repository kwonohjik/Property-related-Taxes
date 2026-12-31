"use client";

/**
 * BesshiBuppyo8Section — 별지 제9호서식 부표 8 서화·골동품 등 상속재산 명세서 화면 재현 (출력 전용).
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Besshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { BP8, bp8Blocks } from "./besshi-buppyo-8-table";

const Buppyo8PdfDownloadButton = dynamic(
  () => import("./Buppyo8PdfDownloadButton").then((m) => m.Buppyo8PdfDownloadButton),
  { ssr: false },
);

export function BesshiBuppyo8Section({ data, deathDate }: { data: Besshi8Data; deathDate?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-testid="bp8-root"
      aria-labelledby="bp8-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp8-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 8 (서화·골동품 등)
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo8PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="bp8-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0" data-testid="bp8-sheet">
          <p className="text-micro">{BP8.subtitle}</p>
          <h4 className="my-1 text-center text-base font-bold">{BP8.title}</h4>
          <Blocks blocks={bp8Blocks(data)} prefix="bp8" />
          <p className="mt-1 text-right text-micro">{BP8.footer}</p>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="bp8-notes" />
        </div>
      </div>
    </section>
  );
}
