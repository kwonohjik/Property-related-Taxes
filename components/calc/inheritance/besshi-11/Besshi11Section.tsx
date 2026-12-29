"use client";

/**
 * Besshi11Section — 별지 제11호서식 연부연납 허가신청서(+부표) 화면 재현 (출력 전용).
 * 연부연납을 신청할 수 없으면 결과뷰가 그리지 않는다(`buildBesshi11Data`가 null).
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Besshi11Sheets } from "./Besshi11Sheets";

const Besshi11PdfDownloadButton = dynamic(
  () => import("./Besshi11PdfDownloadButton").then((m) => m.Besshi11PdfDownloadButton),
  { ssr: false },
);

export function Besshi11Section({ data, deathDate }: { data: Besshi11Data; deathDate?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-testid="b11-root"
      aria-labelledby="b11-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="b11-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제11호서식 (연부연납 허가신청서)
        </h3>
        <div className="flex items-center gap-2">
          <Besshi11PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="b11-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <Besshi11Sheets data={data} />
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="b11-notes" />
        </div>
      </div>
    </section>
  );
}
