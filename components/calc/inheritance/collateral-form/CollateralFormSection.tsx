"use client";

/**
 * CollateralFormSection — 납세담보제공서 화면 재현 (출력 전용). 연부연납 신청서가 있을 때만 그린다.
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { CF, collateralBlocks, collateralStatement } from "./collateral-form-table";

const CollateralPdfDownloadButton = dynamic(
  () => import("./CollateralPdfDownloadButton").then((m) => m.CollateralPdfDownloadButton),
  { ssr: false },
);

export function CollateralFormSection({ data, deathDate }: { data: CollateralFormData; deathDate?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-testid="cf-root"
      aria-labelledby="cf-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="cf-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          납세담보제공서 (연부연납 담보)
        </h3>
        <div className="flex items-center gap-2">
          <CollateralPdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="cf-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0" data-testid="cf-sheet">
          <p className="text-micro">{CF.subtitle}</p>
          <h4 className="my-1 text-center text-base font-bold">{CF.title}</h4>
          <Blocks blocks={collateralBlocks(data)} prefix="cf" />
          <p className="mt-2 text-caption">{collateralStatement(data)}</p>
          <div className="text-right text-caption">
            <p>{CF.date}</p>
            <p className="whitespace-pre">{CF.signer}</p>
          </div>
          <p className="text-caption font-bold">{CF.office}</p>
          <div className="mt-1 border-y border-black py-1 text-micro">
            <p>{`${CF.attachLabel}: ${CF.attach.join(" ")}`}</p>
          </div>
          <p className="mt-1 text-micro font-bold">{CF.cautionLabel}</p>
          <p className="text-micro">{CF.caution}</p>
          <p className="text-right text-micro">{CF.footer}</p>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="cf-notes" />
        </div>
      </div>
    </section>
  );
}
