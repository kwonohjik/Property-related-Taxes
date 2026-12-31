"use client";

/**
 * BesshiFb1Buppyo1Section — 별지 제1호서식 부표 1 화면 재현 (출력 전용).
 * 가업상속공제가 없으면 그리지 않는다 — 인쇄 선택 조건(useInheritanceResultDerived)도 같은 어댑터를 본다.
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { buildBesshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { FormPaperScroll } from "../shared/FormPaperScroll";
import { BFB1, bfb1Blocks, type Bfb1Cell } from "./besshi-1-buppyo-1-table";

const Fb1Buppyo1PdfDownloadButton = dynamic(
  () => import("./Fb1Buppyo1PdfDownloadButton").then((m) => m.Fb1Buppyo1PdfDownloadButton),
  { ssr: false },
);

const CELL: Record<Bfb1Cell["kind"], string> = {
  label: "text-left",
  head: "justify-center text-center font-bold",
  amount: "justify-end text-right font-mono tabular-nums",
};

export function BesshiFb1Buppyo1Section({
  result,
  estateItems,
  familyBusiness,
  deathDate,
}: {
  result: InheritanceTaxResult;
  estateItems?: EstateItem[];
  familyBusiness?: FamilyBusinessInheritanceInput;
  deathDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const data = useMemo(
    () => buildBesshi1Buppyo1Data(result, estateItems, familyBusiness, deathDate),
    [result, estateItems, familyBusiness, deathDate],
  );
  if (!data) return null;

  return (
    <section
      data-testid="fbb1-root"
      aria-labelledby="fbb1-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="fbb1-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제1호서식 부표 1 (가업상속재산명세서)
        </h3>
        <div className="flex items-center gap-2">
          <Fb1Buppyo1PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="fbb1-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0">
          <FormPaperScroll>
            <p className="text-micro">{BFB1.subtitle}</p>
            <h4 className="my-1 text-left text-base font-bold sm:text-center print:text-center">{BFB1.title}</h4>
            {bfb1Blocks(data).map((block) => (
              <div key={block.title} className="mt-2">
                <p className="mb-1 text-caption font-bold">{block.title}</p>
                <div role="table" className="border-l border-t border-black text-caption">
                  {block.rows.map((r) => (
                    <div key={r.key} role="row" data-testid={`fbb1-${r.key}`} className="flex">
                      {r.cells.map((c, i) => (
                        <div
                          key={i}
                          role="cell"
                          style={{ width: `${c.w}%` }}
                          className={`flex items-center border-b border-r border-black px-2 py-1 print:py-0 ${CELL[c.kind]}`}
                        >
                          {c.text}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="mt-2 border-y border-black py-1 text-micro">
              <p className="font-bold">{BFB1.attachLabel}</p>
              {BFB1.attach.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <p className="mt-1 text-right text-micro">{BFB1.footer}</p>
          </FormPaperScroll>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId="fbb1-notes" />
        </div>
      </div>
    </section>
  );
}
