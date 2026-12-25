"use client";

/**
 * InheritanceFilingForm9PdfDocument — 별지 제9호서식(앞쪽) react-pdf Document.
 *
 * 단일 출처: 화면(`FilingForm9CoverSection`)과 동일 `buildFilingForm9Data` 결과(data) 소비.
 * 라벨 상수·계산값 모두 화면과 공유 → dual-truth 0. 폰트 per-glyph fallback(besshi-pdf-styles).
 *
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md §6
 */

import React from "react";
import { Document, Page, View, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s, C } from "./besshi-pdf-styles";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import {
  FF9_FORM_TITLE,
  FF9_FORM_SUBTITLE,
  FF9_FILING_KINDS,
  FF9_IDENTITY_LABELS as L,
  FF9_FOREIGN_HEIR_OPTIONS,
  FF9_RESIDENCY_OPTIONS,
  FF9_CAUSE_OPTIONS,
  FF9_SUBMISSION_DOCS,
  FF9_OFFICER_CHECK_DOCS,
  FF9_CONFIRM_TEXT,
  FF9_AGENT_CONFIRM_TEXT,
  FF9_CONSENT_TITLE,
  FF9_CONSENT_TEXT,
  FF9_HANDWRITE_NOTE,
  ff9CheckLabel as chk,
} from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";

registerFonts();

function fmtAmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

function CalcRow({ row }: { row: FilingFormRow }) {
  if (row.display === "header") {
    return (
      <View style={[s.tableRow, s.groupRow]}>
        <Text style={{ flex: 1, padding: 3, fontSize: 8, textAlign: "center", fontWeight: 700 }}>
          {row.label}
        </Text>
      </View>
    );
  }
  const amtText =
    row.display === "rate"
      ? row.formula ?? ""
      : row.display === "dash"
        ? "—"
        : fmtAmt(row.amount);
  const label =
    row.formula && row.display !== "rate" ? `${row.label} (${row.formula})` : row.label;
  return (
    <View style={s.tableRow}>
      <Text style={s.cellNum}>{row.number}</Text>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.cellAmount}>{amtText}</Text>
    </View>
  );
}

const ff9Block = { fontSize: 8, fontWeight: 700 as const, marginTop: 3, marginBottom: 1 };

/** 식별정보 한 줄 — 칸 둘 (화면 표의 「라벨 | 값 | 라벨 | 값」) */
function MetaPair({ a, av, b, bv }: { a: string; av: string; b: string; bv: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaLabel}>{a}</Text>
      <Text style={s.metaValue}>{av}</Text>
      <Text style={s.metaLabel}>{b}</Text>
      <Text style={s.metaValue}>{bv}</Text>
    </View>
  );
}

/** 식별정보 한 줄 — 칸 하나 (④ 주소·⑦ 체크) */
function MetaFull({ a, av }: { a: string; av: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaLabel}>{a}</Text>
      <Text style={s.metaValue}>{av}</Text>
    </View>
  );
}

/**
 * 별지9호 단일 Page — 통합 결과 PDF(ResultPdfDocument)에서 재사용 가능하도록 분리.
 * (Document 중첩 불가 → Page 단위로 추출)
 */
export function FilingForm9PdfPage({ data }: { data: FilingForm9Data }) {
  return (
      <Page size="A4" style={s.page}>
        <Text style={s.subtitle}>{FF9_FORM_SUBTITLE}</Text>
        <Text style={s.title}>{FF9_FORM_TITLE}</Text>

        <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>
          {FF9_FILING_KINDS.map((k) => `[ ] ${k}`).join("   ")}
        </Text>

        {/* 식별정보 3블록 — 화면(FilingForm9CoverSection)과 같은 칸 (RO2612 pdf-besshi-inheritance-10) */}
        <Text style={ff9Block}>{L.declarantTitle}</Text>
        <MetaPair a={`① ${L["①"]}`} av={data.declarant?.name ?? ""} b={`② ${L["②"]}`} bv={data.declarant?.residentNumber ?? ""} />
        <MetaPair a={`③ ${L["③"]}`} av="" b={`⑤ ${L["⑤"]}`} bv={data.declarant?.relationLabel ?? ""} />
        <MetaFull a={`④ ${L["④"]}`} av="" />
        <MetaPair a={`⑥ ${L["⑥"]}`} av="" b={L.postManagement} bv="" />
        <MetaFull a={`⑦ ${L["⑦"]}`} av={FF9_FOREIGN_HEIR_OPTIONS.map((o) => chk(o, o === "있음" && data.foreignAddressHeir)).join(" ")} />

        <Text style={ff9Block}>{L.decedentTitle}</Text>
        <MetaPair a={`⑧ ${L["⑧"]}`} av={data.decedentName} b={`⑨ ${L["⑨"]}`} bv={data.decedentResidentNumber} />
        <MetaPair
          a={`⑪ ${L["⑪"]}`}
          av={data.decedentAddressText}
          b={`⑩ ${L["⑩"]}`}
          bv={FF9_RESIDENCY_OPTIONS.map((o) => chk(o, false)).join(" ")}
        />
        <MetaPair
          a={`⑫ ${L["⑫"]}`}
          av={FF9_CAUSE_OPTIONS.map((o) => chk(o, o === "사망" && data.inheritanceCause === "death")).join(" ")}
          b={`⑬ ${L["⑬"]}`}
          bv={data.deathDate}
        />

        <Text style={ff9Block}>{L.agentTitle}</Text>
        <MetaPair a={`⑭ ${L["⑭"]}`} av="" b={`⑮ ${L["⑮"]}`} bv="" />
        <MetaPair a={`⑯ ${L["⑯"]}`} av="" b={`⑰ ${L["⑰"]}`} bv="" />

        {/* 세액 계산 (좌 ⑱~㉟ → 우 영리법인 면제~㊺) */}
        <Text style={s.sectionTitle}>세액 계산</Text>
        <View style={s.tableHeader}>
          <Text style={s.cellNum}>번호</Text>
          <Text style={s.cellLabel}>구분</Text>
          <Text style={s.cellAmount}>금액</Text>
        </View>
        {data.leftRows.map((r, i) => (
          <CalcRow key={`l-${i}`} row={r} />
        ))}
        {data.rightRows.map((r, i) => (
          <CalcRow key={`r-${i}`} row={r} />
        ))}

        {/* 확인 문구 + 서명란 (화면과 같은 문구) */}
        <View style={{ marginTop: 6 }} wrap={false}>
          <Text style={{ fontSize: 7, lineHeight: 1.4 }}>{FF9_CONFIRM_TEXT}</Text>
          <Text style={{ fontSize: 7, textAlign: "right", marginTop: 2 }}>
            {data.filingDueDate ? `${data.filingDueDate}    ` : ""}신고인 (서명 또는 인)
          </Text>
          <Text style={{ fontSize: 7, lineHeight: 1.4, marginTop: 4 }}>{FF9_AGENT_CONFIRM_TEXT}</Text>
          <Text style={{ fontSize: 7, textAlign: "right", marginTop: 2 }}>세무대리인 (서명 또는 인)    ___ 세무서장 귀하</Text>
        </View>

        {/* 하단 제출서류·담당공무원 */}
        <Text style={s.sectionTitle}>신청(신고)인 제출서류</Text>
        {FF9_SUBMISSION_DOCS.map((d, i) => (
          <Text key={`sub-${i}`} style={{ fontSize: 7, marginBottom: 1 }}>
            {d}
          </Text>
        ))}
        <Text style={[s.sectionTitle, { marginTop: 6 }]}>담당공무원 확인사항</Text>
        {FF9_OFFICER_CHECK_DOCS.map((d, i) => (
          <Text key={`off-${i}`} style={{ fontSize: 7, marginBottom: 1 }}>
            {d}
          </Text>
        ))}

        {/* 행정정보 공동이용 동의서 */}
        <View
          style={{
            marginTop: 8,
            borderWidth: 0.5,
            borderColor: C.black,
            borderStyle: "solid",
            padding: 4,
          }}
        >
          <Text style={{ fontSize: 8, fontWeight: 700, textAlign: "center" }}>
            {FF9_CONSENT_TITLE}
          </Text>
          <Text style={{ fontSize: 7, marginTop: 2, lineHeight: 1.4 }}>{FF9_CONSENT_TEXT}</Text>
        </View>

        {/* 서식 밖 설명(행 note·수기 작성 안내) — 「계산 상세 주석」(2026-12-18 · 신고서 양식은 항목명·금액만) */}
        <Text style={s.footer}>계산 상세 주석</Text>
        {[...besshiNoteLines([...data.leftRows, ...data.rightRows]), FF9_HANDWRITE_NOTE].map((line) => (
          <Text key={line} style={s.footer}>{`※ ${line}`}</Text>
        ))}
      </Page>
  );
}

export function InheritanceFilingForm9PdfDocument({ data }: { data: FilingForm9Data }) {
  return (
    <Document>
      <FilingForm9PdfPage data={data} />
    </Document>
  );
}

export function generateFilingForm9PdfFilename(deathDate?: string): string {
  return `상속세과세표준신고서_${deathDate ?? "별지9호"}.pdf`;
}
