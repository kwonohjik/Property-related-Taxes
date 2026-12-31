"use client";

/**
 * BesshiBuppyo4Section — 별지 제9호서식 부표 4(갑)(을) 화면 재현 (출력 전용).
 * 추정상속재산에 금액·명세가 없으면 그리지 않는다 — 인쇄 선택 조건(useInheritanceResultDerived)도 같은 `buildBuppyo4Data`를 본다.
 * 계획서: docs/00-pm/inheritance-besshi-9-buppyo-4.plan.md
 */

import { useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { buildBuppyo4Data, type Buppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { Buppyo4Table } from "./Buppyo4Table";
import {
  BP4,
  BP4_EUL_ASSET_COLS,
  BP4_EUL_DEBT_COLS,
  BP4_GAP_ASSET_COLS,
  BP4_GAP_DEBT_COLS,
  BP4_HANDWRITE_NOTE,
  bp4EulAssetRows,
  bp4EulDebtRows,
  bp4GapAssetRows,
  bp4GapDebtRows,
} from "./besshi-buppyo-4-table";

const Buppyo4PdfDownloadButton = dynamic(
  () => import("./Buppyo4PdfDownloadButton").then((m) => m.Buppyo4PdfDownloadButton),
  { ssr: false },
);

function Sheet({ testId, subtitle, title, side, className = "", children }: {
  testId: string;
  subtitle: string;
  title: string;
  side?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-testid={testId} className={`overflow-x-auto ${PRINT_LANDSCAPE_SHEET} ${className}`}>
      <div className="min-w-[900px] bg-white dark:bg-white p-3 text-black print:min-w-0 print:p-0">
        <div className="flex justify-between text-micro">
          <span>{subtitle}</span>
          {side && <span>{side}</span>}
        </div>
        <h4 className="my-1 text-center text-base font-bold">{title}</h4>
        {children}
      </div>
    </div>
  );
}

const SECTION_TITLE = "mb-1 mt-2 text-caption font-bold";

function GapSheet({ data }: { data: Buppyo4Data }) {
  return (
    <Sheet testId="bp4-gap" subtitle={BP4.subtitleGap} title={BP4.titleGap}>
      <p className={SECTION_TITLE}>{BP4.gapAsset}</p>
      <Buppyo4Table title={BP4.gapAsset} cols={BP4_GAP_ASSET_COLS} rows={bp4GapAssetRows(data)} />
      <p className={SECTION_TITLE}>{BP4.gapDebt}</p>
      <Buppyo4Table title={BP4.gapDebt} cols={BP4_GAP_DEBT_COLS} rows={bp4GapDebtRows(data)} />
      <p className="mt-2 border-y border-black py-1 text-caption font-bold" data-testid="bp4-total">
        {BP4.gapTotal}{" "}
        <span className="ml-8 font-mono tabular-nums">{data.total.toLocaleString("ko-KR")}</span> 원
      </p>
      <p className="mt-1 text-right text-micro">{BP4.footer}</p>
      <ul className="mt-2 space-y-0.5 text-micro" data-testid="bp4-notes">
        {[...data.notes, BP4_HANDWRITE_NOTE].map((n) => (
          <li key={n}>※ {n}</li>
        ))}
      </ul>
    </Sheet>
  );
}

function EulSheet({ data }: { data: Buppyo4Data }) {
  return (
    <Sheet testId="bp4-eul" subtitle={BP4.subtitleEul} title={BP4.titleEul} side={BP4.side} className="mt-4 print:mt-0 print:break-before-page">
      <p className={SECTION_TITLE}>{BP4.eulAsset}</p>
      <Buppyo4Table title={BP4.eulAsset} cols={BP4_EUL_ASSET_COLS} rows={bp4EulAssetRows(data)} />
      <p className={SECTION_TITLE}>{BP4.eulDebt}</p>
      <Buppyo4Table title={BP4.eulDebt} cols={BP4_EUL_DEBT_COLS} rows={bp4EulDebtRows(data)} />
      <p className="mt-2 border-y border-black py-1 text-micro">
        <span className="mr-3 border-r border-black pr-3">{BP4.attachLabel}</span>
        {BP4.attach}
      </p>
      <p className="mt-1 text-right text-micro">{BP4.footer}</p>
    </Sheet>
  );
}

export function BesshiBuppyo4Section({ result, deathDate }: { result: InheritanceTaxResult; deathDate?: string }) {
  const [open, setOpen] = useState(false);
  const data = useMemo(() => buildBuppyo4Data(result), [result]);
  if (!data) return null;

  return (
    <section
      data-testid="bp4-root"
      aria-labelledby="bp4-heading"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print:border-none print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 id="bp4-heading" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          별지 제9호서식 부표 4 (처분재산·채무 사용처 소명)
        </h3>
        <div className="flex items-center gap-2">
          <Buppyo4PdfDownloadButton data={data} deathDate={deathDate} />
          <span data-testid="bp4-toggle">
            <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
          </span>
        </div>
      </div>
      <div className={`px-4 pb-4 print:p-0 ${open ? "block" : "hidden print:block"}`}>
        <GapSheet data={data} />
        <EulSheet data={data} />
      </div>
    </section>
  );
}
