"use client";

/**
 * InheritanceBuppyo32PdfDocument — 별지 제9호서식 부표 3의2 react-pdf Document (A4 세로 1쪽).
 * 화면(BesshiBuppyo32Section)과 같은 `buildBuppyo32Data` 결과와 같은 줄 정의를 쓴다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import type { Buppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import { BP32, bp32Blocks } from "@/components/calc/inheritance/besshi-buppyo-3-2/besshi-buppyo-3-2-table";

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
  attach: { fontSize: 7, marginTop: 8 },
  footer: { fontSize: 6, textAlign: "right", marginTop: 3 },
  noteTitle: { fontSize: 7.5, fontWeight: 700, marginTop: 10 },
  note: { fontSize: 7, color: "#374151", marginTop: 2 },
});

/** 부표 3의2 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Buppyo32Pages({ data }: { data: Buppyo32Data }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{BP32.subtitle}</Text>
      <Text style={st.title}>{BP32.title}</Text>
      {bp32Blocks(data).map((block) => (
        <View key={block.title} wrap={false}>
          <Text style={st.section}>{block.title}</Text>
          <View style={st.table}>
            {block.rows.map((r) => (
              <View key={r.box} style={st.row}>
                <View style={[st.cell, { width: "70%" }]}>
                  <Text>{r.label}</Text>
                </View>
                <View style={[st.cell, { width: "30%" }]}>
                  <Text style={{ textAlign: "right" }}>{r.value || " "}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
      <Text style={st.attach}>{`${BP32.attachLabel}: ${BP32.attach}`}</Text>
      <Text style={st.footer}>{BP32.footer}</Text>
      {data.notes.length > 0 && (
        <View>
          <Text style={st.noteTitle}>신고서 항목 주석</Text>
          {data.notes.map((n) => (
            <Text key={n} style={st.note}>{`※ ${n}`}</Text>
          ))}
        </View>
      )}
    </Page>
  );
}

export function InheritanceBuppyo32PdfDocument({ data }: { data: Buppyo32Data }) {
  return (
    <Document>
      <Buppyo32Pages data={data} />
    </Document>
  );
}

export function generateBuppyo32PdfFilename(deathDate?: string): string {
  return `배우자상속공제명세서_부표3의2_${deathDate || "미상"}.pdf`;
}
