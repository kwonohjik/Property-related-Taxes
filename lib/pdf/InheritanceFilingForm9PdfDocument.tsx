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
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s, C } from "./besshi-pdf-styles";
import { noFalseHyphen } from "./besshi-pdf-format";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import {
  FF9_FORM_TITLE,
  FF9_FORM_SUBTITLE,
  FF9_IDENTITY_LABELS as L,
  FF9_FOREIGN_HEIR_OPTIONS,
  FF9_CAUSE_OPTIONS,
  FF9_SUBMISSION_DOCS,
  FF9_OFFICER_CHECK_DOCS,
  FF9_CONFIRM_TEXT,
  FF9_AGENT_CONFIRM_TEXT,
  FF9_CONSENT_TITLE,
  FF9_CONSENT_TEXT,
  FF9_HANDWRITE_NOTES,
  FF9_SIGNATURE_LINE,
  FF9_CONTROL_NO,
  FF9_PHONE_FRAME,
  FF9_AGENT_PHONE_FRAME,
  FF9_FEE_TEXT,
  FF9_SUBMISSION_TITLE,
  FF9_CONSENT_SIGNATURE_LINE,
  ff9RelationLine,
  ff9FilingKindLine,
  ff9ResidencyLine,
  ff9CheckLabel as chk,
} from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";

registerFonts();

function fmtAmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

function CalcRow({ row }: { row: FilingFormRow }) {
  if (row.display === "header") {
    return (
      <View style={[s.tableRow, s.groupRow]} wrap={false}>
        <Text style={f.groupText}>{row.label}</Text>
        {row.dateCell !== undefined && (
          <>
            <Text style={f.cellDate}>{row.dateCell}</Text>
            <Text style={f.cellAmount} />
          </>
        )}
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
    <View style={s.tableRow} wrap={false}>
      <Text style={[s.cellNum, f.cellNum]}>{row.number}</Text>
      <Text style={[s.cellLabel, f.cell]}>{label}</Text>
      {row.dateCell !== undefined && <Text style={f.cellDate}>{row.dateCell}</Text>}
      <Text style={[s.cellAmount, f.cellAmount]}>{amtText}</Text>
    </View>
  );
}

/** 계산 표 한 단 — 서식은 앞쪽 1면에 좌(⑱~㉟)·우(영리법인 면제~㊺) 2단이다(N-77). */
function CalcColumn({ rows, divider }: { rows: FilingFormRow[]; divider?: boolean }) {
  return (
    <View style={divider ? [f.column, f.divider] : f.column}>
      <View style={s.tableHeader}>
        <Text style={[s.cellNum, f.cellNum]}>번호</Text>
        <Text style={[s.cellLabel, f.cell]}>구분</Text>
        <Text style={[s.cellAmount, f.cellAmount]}>금액</Text>
      </View>
      {rows.map((r, i) => (
        <CalcRow key={i} row={r} />
      ))}
    </View>
  );
}

/** 앞쪽 1면에 담기 위한 별지9호 전용 간격 — 공용 `besshi-pdf-styles`는 다른 서식도 쓴다 */
const f = StyleSheet.create({
  block: { fontSize: 8, fontWeight: 700, marginTop: 3, marginBottom: 1 },
  metaRow: { marginBottom: 1 },
  meta: { padding: 2.5, fontSize: 7.5 },
  section: { marginTop: 5, marginBottom: 3 },
  columns: { flexDirection: "row" },
  column: { flex: 1 },
  divider: { borderLeftWidth: 0.5, borderLeftColor: C.black, borderLeftStyle: "solid" },
  cell: { padding: 2, fontSize: 7 },
  cellNum: { width: 18, padding: 2, fontSize: 7 },
  cellAmount: { width: 70, padding: 2, fontSize: 7 },
  cellDate: { width: 48, padding: 2, fontSize: 6.5, textAlign: "center" },
  // 쪽 여백 안에 둔다 — 본문 자리를 쓰지 않는다(앞쪽 1면)
  controlNo: { position: "absolute", top: 14, left: 30, fontSize: 7 },
  submissionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  groupText: { flex: 1, padding: 2, fontSize: 7, textAlign: "center", fontWeight: 700 },
  note: { marginTop: 3 },
  // 서식이 다음 쪽으로 넘어갈 때만 글자가 찍히는 머리글 — 쪽 여백 안에 두어 본문 자리를 쓰지 않는다
  running: { position: "absolute", top: 14, left: 30, right: 30, fontSize: 7, textAlign: "right" },
});

/** 식별정보 값 칸 안쪽 폭(pt) — 본문 535 − 라벨 100(칸마다) − 안여백 5 */
const PAIR_VALUE_PT = 162;
const FULL_VALUE_PT = 430;
const META_FONT_PT = 7.5;

/** 식별정보 한 줄 — 칸 둘 (화면 표의 「라벨 | 값 | 라벨 | 값」) */
function MetaPair({ a, av, b, bv }: { a: string; av: string; b: string; bv: string }) {
  return (
    <View style={[s.metaRow, f.metaRow]}>
      <Text style={[s.metaLabel, f.meta]}>{a}</Text>
      <Text {...noFalseHyphen(av, PAIR_VALUE_PT, META_FONT_PT)} style={[s.metaValue, f.meta]}>{av}</Text>
      <Text style={[s.metaLabel, f.meta]}>{b}</Text>
      <Text {...noFalseHyphen(bv, PAIR_VALUE_PT, META_FONT_PT)} style={[s.metaValue, f.meta]}>{bv}</Text>
    </View>
  );
}

/** 식별정보 한 줄 — 칸 하나 (④ 주소·⑦ 체크) */
function MetaFull({ a, av }: { a: string; av: string }) {
  return (
    <View style={[s.metaRow, f.metaRow]}>
      <Text style={[s.metaLabel, f.meta]}>{a}</Text>
      <Text {...noFalseHyphen(av, FULL_VALUE_PT, META_FONT_PT)} style={[s.metaValue, f.meta]}>{av}</Text>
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
        <Text
          fixed
          style={f.running}
          render={({ subPageNumber }) =>
            subPageNumber > 1 ? `${FF9_FORM_SUBTITLE} ${FF9_FORM_TITLE} — 계속 ${subPageNumber}쪽` : ""
          }
        />
        <Text style={f.controlNo}>{`${FF9_CONTROL_NO.label}  ${FF9_CONTROL_NO.value}`}</Text>
        <Text style={s.subtitle}>{FF9_FORM_SUBTITLE}</Text>
        <Text style={s.title}>{FF9_FORM_TITLE}</Text>

        <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>
          {ff9FilingKindLine(data.filingReportKind)}
        </Text>

        {/* 식별정보 3블록 — 화면(FilingForm9CoverSection)과 같은 칸 (RO2612 pdf-besshi-inheritance-10) */}
        <Text style={f.block}>{L.declarantTitle}</Text>
        <MetaPair a={`① ${L["①"]}`} av={data.declarant?.name ?? ""} b={`② ${L["②"]}`} bv={data.declarant?.residentNumber ?? ""} />
        <MetaPair a={`③ ${L["③"]}`} av="" b={`⑤ ${L["⑤"]}`} bv={ff9RelationLine(data.declarant?.relationLabel)} />
        <MetaFull a={`④ ${L["④"]}`} av="" />
        <MetaPair a={`⑥ ${L["⑥"]}`} av={FF9_PHONE_FRAME.join("        ")} b={L.postManagement} bv="" />
        <MetaFull a={`⑦ ${L["⑦"]}`} av={FF9_FOREIGN_HEIR_OPTIONS.map((o) => chk(o, o === "있음" && data.foreignAddressHeir)).join(" ")} />

        <Text style={f.block}>{L.decedentTitle}</Text>
        <MetaPair a={`⑧ ${L["⑧"]}`} av={data.decedentName} b={`⑨ ${L["⑨"]}`} bv={data.decedentResidentNumber} />
        <MetaPair
          a={`⑪ ${L["⑪"]}`}
          av={data.decedentAddressText}
          b={`⑩ ${L["⑩"]}`}
          bv={ff9ResidencyLine(data.decedentType)}
        />
        <MetaPair
          a={`⑫ ${L["⑫"]}`}
          av={FF9_CAUSE_OPTIONS.map((o) => chk(o, o === "사망" && data.inheritanceCause === "death")).join(" ")}
          b={`⑬ ${L["⑬"]}`}
          bv={data.deathDate}
        />

        <Text style={f.block}>{L.agentTitle}</Text>
        <MetaPair a={`⑭ ${L["⑭"]}`} av="" b={`⑮ ${L["⑮"]}`} bv="" />
        <MetaPair a={`⑯ ${L["⑯"]}`} av="" b={`⑰ ${L["⑰"]}`} bv={FF9_AGENT_PHONE_FRAME.join("        ")} />

        {/* 세액 계산 (좌 ⑱~㉟ · 우 영리법인 면제~㊺) */}
        <Text style={[s.sectionTitle, f.section]}>세액 계산</Text>
        <View style={f.columns}>
          <CalcColumn rows={data.leftRows} />
          <CalcColumn rows={data.rightRows} divider />
        </View>

        {/* 확인 문구 + 서명란 (화면과 같은 문구) */}
        <View style={{ marginTop: 6 }} wrap={false}>
          <Text style={{ fontSize: 7, lineHeight: 1.4 }}>{FF9_CONFIRM_TEXT}</Text>
          <Text style={{ fontSize: 7, textAlign: "right", marginTop: 2 }}>
            {FF9_SIGNATURE_LINE}
          </Text>
          <Text style={{ fontSize: 7, lineHeight: 1.4, marginTop: 4 }}>{FF9_AGENT_CONFIRM_TEXT}</Text>
          <Text style={{ fontSize: 7, textAlign: "right", marginTop: 2 }}>세무대리인 (서명 또는 인)    ___ 세무서장 귀하</Text>
        </View>

        {/* 하단 제출서류·담당공무원 */}
        <View style={f.submissionHead}>
          <Text style={[s.sectionTitle, f.section]}>{FF9_SUBMISSION_TITLE}</Text>
          <Text style={{ fontSize: 7 }}>{FF9_FEE_TEXT}</Text>
        </View>
        {FF9_SUBMISSION_DOCS.map((d, i) => (
          <Text key={`sub-${i}`} style={{ fontSize: 7, marginBottom: 1 }}>
            {d}
          </Text>
        ))}
        <Text style={[s.sectionTitle, f.section]}>담당공무원 확인사항</Text>
        {FF9_OFFICER_CHECK_DOCS.map((d, i) => (
          <Text key={`off-${i}`} style={{ fontSize: 7, marginBottom: 1 }}>
            {d}
          </Text>
        ))}

        {/* 행정정보 공동이용 동의서 — 주소 등이 길어 쪽 끝에 걸리면 상자째 다음 쪽으로 넘긴다 */}
        <View
          wrap={false}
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
          <Text style={{ fontSize: 7, marginTop: 2, textAlign: "right" }}>{FF9_CONSENT_SIGNATURE_LINE}</Text>
        </View>

        {/* 서식 밖 설명(행 note·수기 작성 안내) — 「계산 상세 주석」(2026-12-18 · 신고서 양식은 항목명·금액만) */}
        {/* 제목만 앞쪽에 남지 않게 첫 주석까지 들어갈 자리가 없으면 함께 넘긴다 */}
        <Text style={s.footer} minPresenceAhead={30}>계산 상세 주석</Text>
        {[
          ...(data.declarantNote ? [data.declarantNote] : []),
          ...besshiNoteLines([...data.leftRows, ...data.rightRows]),
          ...FF9_HANDWRITE_NOTES,
        ].map((line) => (
          <Text key={line} {...noFalseHyphen(line, 535, 7)} style={[s.footer, f.note]}>{`※ ${line}`}</Text>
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
