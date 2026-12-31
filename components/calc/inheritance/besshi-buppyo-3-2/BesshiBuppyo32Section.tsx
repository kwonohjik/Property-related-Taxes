"use client";

/**
 * BesshiBuppyo32Section — 별지 제9호서식 부표 3의2 화면 재현 (출력 전용).
 * 배우자공제가 없으면 그리지 않는다 — 인쇄 선택 조건(useInheritanceResultDerived)도 같은 `buildBuppyo32Data`를 본다.
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { buildBuppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import type { BuildBuppyo1Params } from "@/lib/calc/besshi-buppyo-1-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { FormPaperScroll } from "../shared/FormPaperScroll";
import { BP32, bp32Blocks } from "./besshi-buppyo-3-2-table";

const Buppyo32PdfDownloadButton = dynamic(
  () => import("./Buppyo32PdfDownloadButton").then((m) => m.Buppyo32PdfDownloadButton),
  { ssr: false },
);

export function BesshiBuppyo32Section(props: BuildBuppyo1Params) {
  const [open, setOpen] = useState(false);
  const { result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate } = props;
  const data = useMemo(
    () => buildBuppyo32Data({ result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate }),
    [result, heirs, estateItems, priorGifts, debtItems, legacyFuneralDebt, deathDate],
  );
  if (!data) return null;

  return (
    <section
      data-testid="bp32-root"
      aria-labelledby="bp32-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp32-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 3의2 (배우자 상속공제)
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo32PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="bp32-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0">
          <FormPaperScroll>
            <p className="text-micro">{BP32.subtitle}</p>
            <h4 className="my-1 text-left text-base font-bold sm:text-center print:text-center">{BP32.title}</h4>
            {bp32Blocks(data).map((block) => (
              <table key={block.title} className="mt-2 w-full table-fixed border-collapse text-caption">
                <caption className="mb-1 text-left font-bold">{block.title}</caption>
                <tbody>
                  {block.rows.map((r) => (
                    <tr key={r.box} data-testid={`bp32-box-${r.box}`}>
                      <td className="w-[70%] border border-black px-2 py-1">{r.label}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono tabular-nums">{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
            <p className="mt-2 border-y border-black py-1 text-micro">
              <span className="mr-3 border-r border-black pr-3">{BP32.attachLabel}</span>
              {BP32.attach}
            </p>
            <p className="mt-1 text-right text-micro">{BP32.footer}</p>
          </FormPaperScroll>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="bp32-notes" />
        </div>
      </div>
    </section>
  );
}
