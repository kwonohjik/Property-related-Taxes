"use client";

/**
 * BesshiCasualtyLossSection — 별지 제6호서식 재해손실 공제신고서 화면 재현 (출력 전용).
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Besshi6CasualtyData } from "@/lib/calc/besshi-6-casualty-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { B6, B6_ATTACH_BLOCKS, b6Blocks, b6KindLine } from "./besshi-6-table";

const Besshi6PdfDownloadButton = dynamic(
  () => import("./Besshi6PdfDownloadButton").then((m) => m.Besshi6PdfDownloadButton),
  { ssr: false },
);

interface Props {
  data: Besshi6CasualtyData;
  baseDate?: string;
  /** testid·제목 id 접두 — 한 화면에 여러 장이면 서로 달라야 한다 */
  idPrefix?: string;
  /** 동시증여 건 표시 */
  caseLabel?: string;
}

export function BesshiCasualtyLossSection({ data, baseDate, idPrefix = "b6c", caseLabel }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-testid={`${idPrefix}-root`}
      aria-labelledby={`${idPrefix}-heading`}
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id={`${idPrefix}-heading`} className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제6호서식 (재해손실 공제신고서){caseLabel ? ` — ${caseLabel}` : ""}
        </h3>
        <div className="flex items-center gap-2">
          <Besshi6PdfDownloadButton data={data} baseDate={baseDate} caseLabel={caseLabel} testId={`${idPrefix}-pdf-btn`} />
          <span data-testid={`${idPrefix}-toggle`}>
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0" data-testid={`${idPrefix}-sheet`}>
          {caseLabel && <p className="text-right text-micro">{caseLabel}</p>}
          <p className="text-micro">{B6.subtitle}</p>
          <h4 className="mt-1 text-center text-base font-bold">{B6.title}</h4>
          <p className="text-center text-caption">{b6KindLine(data.taxKind)}</p>
          <Blocks blocks={b6Blocks(data)} prefix={idPrefix} />
          <p className="mt-2 text-caption">{B6.statement}</p>
          <div className="text-right text-caption">
            <p>{B6.date}</p>
            <p>{`${B6.signer}  ${data.filerName}  ${B6.sign}`}</p>
          </div>
          <p className="text-caption font-bold">{B6.office}</p>
          <Blocks blocks={B6_ATTACH_BLOCKS} prefix={idPrefix} />
          <div className="mt-2 text-micro">
            <p className="font-bold">{B6.guideTitle}</p>
            {B6.guide.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <p className="mt-1 text-right text-micro">{B6.footer}</p>
        </div>
        <div className="mt-2">
          <FilingAnnotationList lines={data.notes} testId={`${idPrefix}-notes`} />
        </div>
      </div>
    </section>
  );
}
