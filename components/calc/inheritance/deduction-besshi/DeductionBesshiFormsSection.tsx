"use client";

/**
 * DeductionBesshiFormsSection — 부표3·별지5호·1호·2호·6호의2 오케스트레이터.
 * 어댑터 호출 → open 토글 + PDF 버튼 + 서식별 렌더 가드(b5·b1·b2·b6_2 null 시 숨김).
 *
 * 계획: docs/00-pm/inheritance-deduction-besshi-forms.plan.md
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import {
  buildBuppyo3Data,
  buildBesshi5Data,
  buildBesshi1Data,
} from "@/lib/calc/deduction-besshi-data";
import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { buildBesshi2Data } from "@/lib/calc/besshi-2-farming-data";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { Buppyo3FormTable } from "./Buppyo3FormTable";
import { Besshi5FormTable } from "./Besshi5FormTable";
import { Besshi1FormTable } from "./Besshi1FormTable";
import { Besshi6_2FormTable } from "./Besshi6_2FormTable";
import { Besshi2FormTable } from "./Besshi2FormTable";

const DeductionBesshiPdfButtons = dynamic(
  () => import("./DeductionBesshiPdfButtons").then((m) => m.DeductionBesshiPdfButtons),
  { ssr: false },
);

interface Props {
  result: InheritanceTaxResult;
  heirs?: Heir[];
  debtItems?: DebtItem[];
  /** 기본 입력 모드(협의분할 OFF) 장례비·「공과금+채무」 — 엔진에 보낸 값 */
  legacyFuneralDebt?: LegacyFuneralDebtInput;
  estateItems?: EstateItem[];
  familyBusinessInput?: FamilyBusinessInheritanceInput;
  /** 영농 요건 입력 — 별지2호 */
  farmingInput?: FarmingInheritanceInput;
  deathDate?: string;
  decedentName?: string;
  decedentResidentNumber?: string;
}

/** 「신고서 항목 주석」 — 서식에는 항목명과 금액만 두고 설명은 밖에 적는다 */
function FormNotes({ title, notes, testId }: { title: string; notes?: string[]; testId: string }) {
  if (!notes || notes.length === 0) return null;
  return (
    <div data-testid={testId} className="text-xs text-slate-700 dark:text-slate-300">
      <p className="mb-1 font-semibold">신고서 항목 주석 ({title})</p>
      {notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
    </div>
  );
}

export function DeductionBesshiFormsSection({
  result,
  heirs,
  debtItems,
  legacyFuneralDebt,
  estateItems,
  familyBusinessInput,
  farmingInput,
  deathDate,
  decedentName,
  decedentResidentNumber,
}: Props) {
  const [open, setOpen] = useState(false);

  const bp3 = useMemo(
    () => buildBuppyo3Data(result, debtItems, legacyFuneralDebt),
    [result, debtItems, legacyFuneralDebt],
  );
  const b5 = useMemo(
    () => buildBesshi5Data(result, estateItems, debtItems, heirs, decedentName, decedentResidentNumber, deathDate),
    [result, estateItems, debtItems, heirs, decedentName, decedentResidentNumber, deathDate],
  );
  const b1 = useMemo(
    () =>
      buildBesshi1Data(
        result,
        estateItems,
        familyBusinessInput,
        heirs,
        decedentName,
        decedentResidentNumber,
        deathDate,
      ),
    [result, estateItems, familyBusinessInput, heirs, decedentName, decedentResidentNumber, deathDate],
  );
  const b2 = useMemo(
    () => buildBesshi2Data(result, estateItems, farmingInput, heirs, decedentName, decedentResidentNumber, deathDate),
    [result, estateItems, farmingInput, heirs, decedentName, decedentResidentNumber, deathDate],
  );
  const b6_2 = useMemo(
    () => buildBesshi6_2Data(result, heirs, decedentName, decedentResidentNumber, deathDate),
    [result, heirs, decedentName, decedentResidentNumber, deathDate],
  );

  if (!result.deductionDetail) return null;

  return (
    <section
      data-testid="besshi-forms-root"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print-new-page-after-selection print:border-none print:bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 print:hidden">
        <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
          채무·공과금·장례비·상속공제 명세 (부표3·별지5호·별지1호{b2 ? "·별지2호" : ""}{b6_2 ? "·별지6호의2" : ""})
        </h3>
        <div className="flex items-center gap-2">
          <DeductionBesshiPdfButtons bp3={bp3} b5={b5} b1={b1} b2={b2} b6_2={b6_2} deathDate={deathDate} />
          <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
        </div>
      </div>

      <div className={open ? "block space-y-4 px-4 pb-4 print:p-0" : "hidden space-y-4 px-4 pb-4 print:block print:p-0"}>
        <Buppyo3FormTable data={bp3} />
        {b5 ? <Besshi5FormTable data={b5} /> : null}
        <FormNotes title="별지5호" notes={b5?.notes} testId="b5-notes" />
        {b1 ? <Besshi1FormTable data={b1} /> : null}
        <FormNotes title="별지1호" notes={b1?.notes} testId="b1-notes" />
        {b2 ? <Besshi2FormTable data={b2} /> : null}
        <FormNotes title="별지2호" notes={b2?.notes} testId="b2-notes" />
        {b6_2 ? <Besshi6_2FormTable data={b6_2} /> : null}
        <FormNotes title="별지6호의2" notes={b6_2?.notes} testId="b6-2-notes" />
      </div>
    </section>
  );
}
