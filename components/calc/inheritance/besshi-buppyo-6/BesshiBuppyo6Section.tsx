"use client";

/**
 * BesshiBuppyo6Section — 별지 제9호서식 부표 6 화면 재현 (출력 전용). 추징 사유 1건이 1장.
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Besshi6Data } from "@/lib/calc/besshi-buppyo-6-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { BP6, bp6Blocks } from "./besshi-buppyo-6-table";

const Buppyo6PdfDownloadButton = dynamic(
  () => import("./Buppyo6PdfDownloadButton").then((m) => m.Buppyo6PdfDownloadButton),
  { ssr: false },
);

export function BesshiBuppyo6Section({ forms }: { forms: Besshi6Data[] }) {
  const [open, setOpen] = useState(false);
  if (forms.length === 0) return null;
  return (
    <section
      data-testid="bp6-root"
      aria-labelledby="bp6-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp6-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 6 (사후관리 추징 신고){forms.length > 1 && ` · ${forms.length}장`}
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo6PdfDownloadButton forms={forms} />
          <span data-testid="bp6-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        {forms.map((data, i) => (
          <div key={i} className="print:break-before-page" data-testid="bp6-sheet">
            <div className="bg-white p-3 text-black dark:bg-white print:p-0">
              <p className="text-micro">{BP6.subtitle}</p>
              <h4 className="my-1 text-center text-base font-bold">{BP6.title}</h4>
              <Blocks blocks={bp6Blocks(data)} prefix="bp6" />
              <p className="mt-2 text-caption">{BP6.statement}</p>
              <div className="text-right text-caption">
                {BP6.signLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <p className="text-caption font-bold">{BP6.office}</p>
              <p className="text-right text-micro">{BP6.footer}</p>
            </div>
            <div className="mt-2">
              <FilingAnnotationList lines={data.notes} testId="bp6-notes" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
