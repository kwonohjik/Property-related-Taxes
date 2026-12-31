"use client";

/**
 * FilingForm9CoverSection — 별지 제9호서식 「상속세과세표준신고 및 자진납부계산서」(앞쪽) 화면 재현.
 *
 * 출력 전용. `buildFilingForm9Data` 단일 어댑터만 소비.
 * 계산 표는 공용 `BesshiColumn`(별지10호와 공유), 식별정보·하단은 besshi 격자 신규.
 * 렌더 가드: heirs.length>0 — 상속인별 배부표가 없는 구성(수유자·비영리법인만 등)도 낸다.
 *
 * Plan: docs/00-pm/inheritance-filing-form-9-replica.plan.md
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md §2
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { AddressValue } from "@/components/ui/address-search";
import { BesshiColumn } from "@/components/calc/results/shared/BesshiRow";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import {
  FF9_FORM_TITLE,
  FF9_FORM_SUBTITLE,
  FF9_IDENTITY_LABELS as L,
  FF9_FOREIGN_HEIR_OPTIONS,
  FF9_CAUSE_OPTIONS,
  FF9_SUBMISSION_DOCS,
  FF9_OFFICER_CHECK_DOCS,
  FF9_FEE_TEXT,
  FF9_CONTROL_NO,
  FF9_PHONE_FRAME,
  FF9_AGENT_PHONE_FRAME,
  FF9_SUBMISSION_TITLE,
  FF9_CONSENT_SIGNATURE_LINE,
  ff9RelationLine,
  FF9_CONFIRM_TEXT,
  FF9_AGENT_CONFIRM_TEXT,
  FF9_CONSENT_TITLE,
  FF9_CONSENT_TEXT,
  FF9_HANDWRITE_NOTES,
  FF9_SIGNATURE_LINE,
  ff9FilingKindLine,
  ff9ResidencyLine,
  ff9CheckLabel as chk,
} from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";

// PDF 버튼은 dynamic(ssr:false) — react-pdf를 클라이언트에서만 로드(테스트/SSR 격리)
const FilingForm9PdfDownloadButton = dynamic(
  () =>
    import(
      "@/components/calc/inheritance/filing-form-9/FilingForm9PdfDownloadButton"
    ).then((m) => m.FilingForm9PdfDownloadButton),
  { ssr: false },
);

interface Props {
  result: InheritanceTaxResult;
  heirs?: Heir[];
  /** 상속개시일 (ISO) — ⑬·신고기한·분납기한 도출 */
  deathDate?: string;
  /** ⑧ 피상속인 성명 (Step1 입력) */
  decedentName?: string;
  /** ⑨ 피상속인 주민등록번호 (Step1 입력) */
  decedentResidentNumber?: string;
  /** ⑪ 피상속인 주소 (Vworld AddressValue) — 선택 입력 */
  decedentAddress?: AddressValue;
  /** ㊹ 분납액 (§70②) — 미입력 시 0 */
  splitPaymentAmount?: number;
  /** ㊹ 신고서 항목 주석 (분납할 수 없어 비운 이유) */
  splitPaymentNote?: string;
  /** ㊸ 물납액 (§73) — min(희망액, 허용한도). 미입력 시 0 */
  paymentInKindAmount?: number;
  /** ㊸ 신고서 항목 주석 (비상장주식 한도) */
  paymentInKindNote?: string;
  /** ㊷ 연부연납 신청세액 — 신청하지 않았거나 대상이 아니면 undefined */
  installmentFilingAmount?: number;
}

const HEAD = "border border-black dark:border-slate-600 p-1.5 bg-gray-100 dark:bg-gray-800 text-caption font-medium align-middle";
const VAL = "border border-black dark:border-slate-600 p-1.5 text-caption font-mono align-middle";

export function FilingForm9CoverSection({
  result,
  heirs,
  deathDate,
  decedentName,
  decedentResidentNumber,
  decedentAddress,
  splitPaymentAmount,
  splitPaymentNote,
  paymentInKindAmount,
  paymentInKindNote,
  installmentFilingAmount,
}: Props) {
  const [open, setOpen] = useState(false);

  if (!heirs || heirs.length === 0) return null;

  const data = buildFilingForm9Data(result, heirs, deathDate, decedentName, decedentResidentNumber, splitPaymentAmount, paymentInKindAmount, decedentAddress, paymentInKindNote, installmentFilingAmount, splitPaymentNote);

  return (
    <>
    <section
      data-testid="ff9-cover-section"
      aria-labelledby="ff9-title"
      className="rounded-2xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950/40 print-new-page-after-selection print:border-black print:bg-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <h3 id="ff9-title" className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {FF9_FORM_TITLE} (별지 제9호서식)
        </h3>
        <div className="flex items-center gap-2">
          <FilingForm9PdfDownloadButton
            result={result}
            heirs={heirs}
            deathDate={deathDate}
            decedentName={decedentName}
            decedentResidentNumber={decedentResidentNumber}
            decedentAddress={decedentAddress}
            splitPaymentAmount={splitPaymentAmount}
            splitPaymentNote={splitPaymentNote}
            paymentInKindAmount={paymentInKindAmount}
            paymentInKindNote={paymentInKindNote}
            installmentFilingAmount={installmentFilingAmount}
          />
          <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
        </div>
      </div>

      <div className={open ? "block px-4 pb-4" : "hidden px-4 pb-4 print:block"}>
        <div className="print:bg-white print:text-black">
          {/* 관리번호 */}
          <table className="mb-1 border-collapse text-left">
            <tbody>
              <tr data-testid="ff9-control-no">
                <th className={HEAD}>{FF9_CONTROL_NO.label}</th>
                <td className={`${VAL} w-32 text-center`}>{FF9_CONTROL_NO.value}</td>
              </tr>
            </tbody>
          </table>

          {/* 제목 */}
          <header className="mb-2 text-center">
            <p className="text-micro text-slate-600 dark:text-slate-400">{FF9_FORM_SUBTITLE}</p>
            <p className="text-lg font-bold tracking-wide text-slate-900 dark:text-slate-50">
              {FF9_FORM_TITLE}
            </p>
            <p className="whitespace-pre-wrap text-caption text-slate-600 dark:text-slate-300" data-testid="ff9-filing-kind">
              {ff9FilingKindLine(data.filingReportKind)}
            </p>
          </header>

          {/* 식별정보 3블록 */}
          <table className="mb-3 w-full border-collapse text-left">
            <tbody>
              {/* 신고인 (2026.3.20. 개정 — ⑦ 외국 주소 상속인 여부 신설) */}
              <tr>
                <th rowSpan={5} className={`${HEAD} w-16 text-center`}>{L.declarantTitle}</th>
                <th className={`${HEAD} w-28`}>① {L["①"]}</th>
                <td className={VAL} data-testid="ff9-①">{data.declarant?.name || ""}</td>
                <th className={`${HEAD} w-28`}>② {L["②"]}</th>
                <td className={VAL} data-testid="ff9-②">{data.declarant?.residentNumber || ""}</td>
              </tr>
              <tr>
                <th className={HEAD}>③ {L["③"]}</th>
                <td className={VAL} data-testid="ff9-③"></td>
                <th className={HEAD}>⑤ {L["⑤"]}</th>
                <td className={VAL} data-testid="ff9-⑤">{ff9RelationLine(data.declarant?.relationLabel)}</td>
              </tr>
              <tr>
                <th className={HEAD}>④ {L["④"]}</th>
                <td className={VAL} colSpan={3} data-testid="ff9-④"></td>
              </tr>
              <tr>
                <th className={HEAD}>⑥ {L["⑥"]}</th>
                <td className={VAL} data-testid="ff9-⑥">
                  {FF9_PHONE_FRAME.map((f) => (
                    <div key={f}>{f}</div>
                  ))}
                </td>
                <th className={HEAD}>{L.postManagement}</th>
                <td className={VAL}></td>
              </tr>
              <tr>
                <th className={HEAD}>⑦ {L["⑦"]}</th>
                <td className={VAL} colSpan={3} data-testid="ff9-⑦">
                  {FF9_FOREIGN_HEIR_OPTIONS.map((o) => chk(o, o === "있음" && data.foreignAddressHeir)).join(" ")}
                </td>
              </tr>

              {/* 피상속인 */}
              <tr>
                <th rowSpan={3} className={`${HEAD} text-center`}>{L.decedentTitle}</th>
                <th className={HEAD}>⑧ {L["⑧"]}</th>
                <td className={VAL} data-testid="ff9-⑧">{data.decedentName}</td>
                <th className={HEAD}>⑨ {L["⑨"]}</th>
                <td className={VAL} data-testid="ff9-⑨">{data.decedentResidentNumber}</td>
              </tr>
              <tr>
                <th className={HEAD}>⑪ {L["⑪"]}</th>
                <td className={VAL} data-testid="ff9-⑪">{data.decedentAddressText}</td>
                <th className={HEAD}>⑩ {L["⑩"]}</th>
                <td className={VAL} data-testid="ff9-⑩">
                  {ff9ResidencyLine(data.decedentType)}
                </td>
              </tr>
              <tr>
                <th className={HEAD}>⑫ {L["⑫"]}</th>
                <td className={VAL} data-testid="ff9-⑫">
                  {FF9_CAUSE_OPTIONS.map((o) =>
                    chk(o, o === "사망" && data.inheritanceCause === "death"),
                  ).join(" ")}
                </td>
                <th className={HEAD}>⑬ {L["⑬"]}</th>
                <td className={VAL} data-testid="ff9-⑬">{data.deathDate}</td>
              </tr>

              {/* 세무대리인 */}
              <tr>
                <th rowSpan={2} className={`${HEAD} text-center`}>{L.agentTitle}</th>
                <th className={HEAD}>⑭ {L["⑭"]}</th>
                <td className={VAL} data-testid="ff9-⑭"></td>
                <th className={HEAD}>⑮ {L["⑮"]}</th>
                <td className={VAL} data-testid="ff9-⑮"></td>
              </tr>
              <tr>
                <th className={HEAD}>⑯ {L["⑯"]}</th>
                <td className={VAL} data-testid="ff9-⑯"></td>
                <th className={HEAD}>⑰ {L["⑰"]}</th>
                <td className={VAL} data-testid="ff9-⑰">
                  {FF9_AGENT_PHONE_FRAME.map((f) => (
                    <div key={f}>{f}</div>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>

          {/* 계산 표 좌/우 (공용 BesshiColumn — ff9- testid 동결).
              인쇄 폭은 md(768px)보다 좁을 수 있어 600px부터 2단 — 그보다 좁은 A5는 2단이면 글자가 세로로 꺾여 1단이다 */}
          <div className="grid grid-cols-1 border border-black dark:border-slate-600 md:grid-cols-2 print:min-[600px]:grid-cols-2">
            <BesshiColumn rows={data.leftRows} testIdPrefix="ff9-" />
            <BesshiColumn rows={data.rightRows} testIdPrefix="ff9-" />
          </div>

          {/* 확인 문구 + 서명란 */}
          <div className="mt-3 space-y-2 text-caption text-slate-700 dark:text-slate-200">
            <p>{FF9_CONFIRM_TEXT}</p>
            <p className="whitespace-pre-wrap text-right">{FF9_SIGNATURE_LINE}</p>
            <p>{FF9_AGENT_CONFIRM_TEXT}</p>
            <p className="text-right">세무대리인 (서명 또는 인) &nbsp;&nbsp; ___ 세무서장 귀하</p>
          </div>

          {/* 하단 제출서류 / 담당공무원 / 수수료 */}
          <div className="mt-3 border border-black dark:border-slate-600 text-micro">
            <div className="flex border-b border-black dark:border-slate-600">
              <div className={`${HEAD} w-32 shrink-0`}>{FF9_SUBMISSION_TITLE}</div>
              <div className="p-1.5">
                <ul className="space-y-0.5">
                  {FF9_SUBMISSION_DOCS.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <div className={`${HEAD} ml-auto w-20 shrink-0 text-center`}>{FF9_FEE_TEXT}</div>
            </div>
            <div className="flex">
              <div className={`${HEAD} w-32 shrink-0`}>담당공무원 확인사항</div>
              <div className="p-1.5">
                <ul className="space-y-0.5">
                  {FF9_OFFICER_CHECK_DOCS.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* 행정정보 공동이용 동의서 */}
          <div className="mt-2 border border-black dark:border-slate-600 p-2 text-micro">
            <p className="text-center font-semibold">{FF9_CONSENT_TITLE}</p>
            <p className="mt-1 text-slate-700 dark:text-slate-300">{FF9_CONSENT_TEXT}</p>
            <p className="mt-1 text-right">{FF9_CONSENT_SIGNATURE_LINE}</p>
          </div>

        </div>
      </div>
    </section>
    {/* 서식 밖 설명 — 기한·수기 작성 안내(2026-12-18 · 신고서 양식은 항목명·금액만) */}
    <FilingAnnotationList
      lines={[
        ...(data.declarantNote ? [data.declarantNote] : []),
        ...besshiNoteLines([...data.leftRows, ...data.rightRows]),
        ...FF9_HANDWRITE_NOTES,
      ]}
      testId="ff9-filing-annotations"
    />
    </>
  );
}
