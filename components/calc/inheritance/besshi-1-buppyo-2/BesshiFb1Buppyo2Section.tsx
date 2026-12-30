"use client";

/**
 * BesshiFb1Buppyo2Section — 별지 제1호서식 부표 2 가업용 자산 명세 화면 재현 (출력 전용).
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Besshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { FormPaperScroll } from "../shared/FormPaperScroll";
import { BFB2, bfb2Blocks } from "./besshi-1-buppyo-2-table";

const Fb1Buppyo2PdfDownloadButton = dynamic(
  () => import("./Fb1Buppyo2PdfDownloadButton").then((m) => m.Fb1Buppyo2PdfDownloadButton),
  { ssr: false },
);

export function BesshiFb1Buppyo2Section({ data, deathDate }: { data: Besshi1Buppyo2Data; deathDate?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-testid="fbb2-root"
      aria-labelledby="fbb2-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="fbb2-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제1호서식 부표 2 (가업용 자산 명세)
        </h3>
        <div className="flex items-center gap-2">
          <Fb1Buppyo2PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="fbb2-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0" data-testid="fbb2-sheet">
          <FormPaperScroll>
            <p className="text-micro">{BFB2.subtitle}</p>
            <h4 className="my-1 text-left text-base font-bold sm:text-center print:text-center">{BFB2.title}</h4>
            <p className="text-right text-micro">{BFB2.unit}</p>
            <Blocks blocks={bfb2Blocks(data)} prefix="fbb2" />
            <p className="mt-1 text-right text-micro">{BFB2.footer}</p>
          </FormPaperScroll>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="fbb2-notes" />
        </div>
      </div>
    </section>
  );
}
