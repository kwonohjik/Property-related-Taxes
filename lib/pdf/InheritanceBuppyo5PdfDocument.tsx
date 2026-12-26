"use client";

/**
 * InheritanceBuppyo5PdfDocument — 별지 제9호서식 부표 5 react-pdf Document (A4 세로, 영리법인마다 1쪽).
 * 화면(BesshiBuppyo5Section)과 같은 `buildBuppyo5Data` 결과와 같은 열·줄 정의(besshi-buppyo-5-table)를 쓴다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import type { Buppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import {
  BP5,
  BP5_GA_HEADS,
  BP5_NA_COLS,
  bp5GaRows,
  bp5NaRows,
  bp5TotalRow,
  type Bp5Cell,
} from "@/components/calc/inheritance/besshi-buppyo-5/besshi-buppyo-5-table";

registerFonts();

const st = StyleSheet.create({
  page: { fontFamily: [...BESSHI_FONT_STACK], fontSize: 8, color: "#000000", padding: 28, backgroundColor: "#ffffff" },
  subtitle: { fontSize: 7, marginBottom: 2 },
  title: { fontSize: 13, fontWeight: 700, textAlign: "center", marginTop: 4, marginBottom: 6 },
  section: { fontSize: 9, fontWeight: 700, marginTop: 8, marginBottom: 2 },
  table: { borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: "#000000", borderStyle: "solid" },
  row: { flexDirection: "row" },
  cell: {
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "#000000",
    borderStyle: "solid",
    paddingHorizontal: 3,
    paddingVertical: 4,
    justifyContent: "center",
  },
  footer: { fontSize: 6, textAlign: "right", marginTop: 3 },
  noteTitle: { fontSize: 7.5, fontWeight: 700, marginTop: 10 },
  note: { fontSize: 7, color: "#374151", marginTop: 2 },
});

const ALIGN: Record<Bp5Cell["kind"], "left" | "center" | "right"> = {
  center: "center",
  text: "center",
  amount: "right",
};

/**
 * 칸보다 긴 낱말만 글자 단위로 끊는다 — 전역 설정(fonts.ts)은 낱말을 나누지 않아 긴 법인명이 옆 칸을 덮는다.
 * 글자 사이의 ""는 폭 0의 끊는 자리다(음절로만 나누면 react-pdf가 하이픈을 붙인다).
 */
const breakLongWord = (colPercent: number) => {
  // A4 폭에서 쪽·칸 여백을 뺀 칸 안쪽에 들어가는 전각 글자(8pt) 수
  const max = Math.floor(((595 - 56) * (colPercent / 100) - 6) / 8);
  return (word: string): string[] =>
    word.length > max ? Array.from(word).flatMap((ch) => [ch, ""]) : [word];
};

function PdfRow({ cells }: { cells: Bp5Cell[] }) {
  return (
    <View style={st.row} wrap={false}>
      {cells.map((c, i) => (
        <View key={i} style={[st.cell, { width: `${c.w}%` }]}>
          <Text
            style={{ textAlign: ALIGN[c.kind] }}
            hyphenationCallback={c.kind === "amount" ? undefined : breakLongWord(c.w)}
          >
            {c.text || " "}
          </Text>
        </View>
      ))}
    </View>
  );
}

const headCells = (heads: { text: string; w: number }[]): Bp5Cell[] =>
  heads.map((h) => ({ text: h.text, w: h.w, kind: "center" }));

/** 부표 5 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Buppyo5Pages({ data }: { data: Buppyo5Data }) {
  return (
    <>
      {data.sheets.map((sheet, i) => {
        const gaRows = bp5GaRows(sheet);
        return (
          <Page key={sheet.corporateId} size="A4" style={st.page}>
            <Text style={st.subtitle}>{BP5.subtitle}</Text>
            <Text style={st.title}>{BP5.title}</Text>
            <Text style={st.section}>{BP5.ga}</Text>
            <View style={st.table}>
              {BP5_GA_HEADS.map((heads, level) => (
                <React.Fragment key={level}>
                  <PdfRow cells={headCells(heads)} />
                  <PdfRow cells={gaRows[level]} />
                </React.Fragment>
              ))}
            </View>
            <Text style={st.section}>{BP5.na}</Text>
            <View style={st.table}>
              <View fixed>
                <PdfRow cells={headCells(BP5_NA_COLS.map((c) => ({ text: c.label, w: c.w })))} />
              </View>
              {bp5NaRows(sheet).map((cells, j) => (
                <PdfRow key={j} cells={cells} />
              ))}
              <PdfRow cells={bp5TotalRow(sheet)} />
            </View>
            <Text style={st.footer}>{BP5.footer}</Text>
            {i === data.sheets.length - 1 && data.notes.length > 0 && (
              <View>
                <Text style={st.noteTitle}>신고서 항목 주석</Text>
                {data.notes.map((n) => (
                  <Text key={n} style={st.note}>{`※ ${n}`}</Text>
                ))}
              </View>
            )}
          </Page>
        );
      })}
    </>
  );
}

export function InheritanceBuppyo5PdfDocument({ data }: { data: Buppyo5Data }) {
  return (
    <Document>
      <Buppyo5Pages data={data} />
    </Document>
  );
}

export function generateBuppyo5PdfFilename(deathDate?: string): string {
  return `영리법인상속세면제납부명세_부표5_${deathDate || "미상"}.pdf`;
}
