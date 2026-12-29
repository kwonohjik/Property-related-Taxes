"use client";

/**
 * InheritanceFb1Buppyo1PdfDocument — 별지 제1호서식 부표 1 react-pdf Document (A4 세로 1쪽).
 * 화면(BesshiFb1Buppyo1Section)과 같은 `buildBesshi1Buppyo1Data` 결과와 같은 줄 정의를 쓴다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import type { Besshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import { BFB1, bfb1Blocks } from "@/components/calc/inheritance/besshi-1-buppyo-1/besshi-1-buppyo-1-table";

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

/** 부표 1 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Fb1Buppyo1Pages({ data }: { data: Besshi1Buppyo1Data }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{BFB1.subtitle}</Text>
      <Text style={st.title}>{BFB1.title}</Text>
      {bfb1Blocks(data).map((block) => (
        <View key={block.title} wrap={false}>
          <Text style={st.section}>{block.title}</Text>
          <View style={st.table}>
            {block.rows.map((r) => (
              <View key={r.key} style={st.row}>
                {r.cells.map((c, i) => (
                  <View key={i} style={[st.cell, { width: `${c.w}%` }]}>
                    <Text style={{ textAlign: c.kind === "amount" ? "right" : c.kind === "head" ? "center" : "left" }}>
                      {c.text || " "}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </View>
      ))}
      <Text style={st.attach}>{`${BFB1.attachLabel}: ${BFB1.attach.join(" ")}`}</Text>
      <Text style={st.footer}>{BFB1.footer}</Text>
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

export function InheritanceFb1Buppyo1PdfDocument({ data }: { data: Besshi1Buppyo1Data }) {
  return (
    <Document>
      <Fb1Buppyo1Pages data={data} />
    </Document>
  );
}

export function generateFb1Buppyo1PdfFilename(deathDate?: string): string {
  return `가업상속재산명세서_별지1호부표1_${deathDate || "미상"}.pdf`;
}
