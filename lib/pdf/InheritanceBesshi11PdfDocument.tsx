"use client";

/**
 * InheritanceBesshi11PdfDocument — 별지 제11호서식(+부표) react-pdf Document (A4 세로, 부표가 있으면 2쪽).
 * 화면(Besshi11Section)과 같은 `buildBesshi11Data` 결과와 같은 줄 정의를 쓴다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import type { Bfb1Block } from "@/components/calc/inheritance/besshi-1-buppyo-1/besshi-1-buppyo-1-table";
import { B11, B11_SUB, b11AttachmentBlocks, b11Blocks } from "@/components/calc/inheritance/besshi-11/besshi-11-table";

registerFonts();

export const st = StyleSheet.create({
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
    paddingHorizontal: 1,
    paddingVertical: 3,
    justifyContent: "center",
  },
  attach: { fontSize: 7, marginTop: 8 },
  footer: { fontSize: 6, textAlign: "right", marginTop: 3 },
  noteTitle: { fontSize: 7.5, fontWeight: 700, marginTop: 10 },
  note: { fontSize: 7, color: "#374151", marginTop: 2 },
});

export function Blocks({ blocks }: { blocks: Bfb1Block[] }) {
  return blocks.map((block, b) => (
    <View key={b}>
      {block.title ? <Text style={st.section}>{block.title}</Text> : <View style={{ marginTop: 6 }} />}
      <View style={st.table}>
        {block.rows.map((r) => (
          <View key={r.key} style={st.row} wrap={false}>
            {r.cells.map((c, i) => (
              <View key={i} style={[st.cell, { width: `${c.w}%` }]}>
                <Text style={{ fontSize: 7, textAlign: c.kind === "amount" ? "right" : c.kind === "head" ? "center" : "left" }}>
                  {c.text || " "}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  ));
}

/** 별지 11호 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Besshi11Pages({ data }: { data: Besshi11Data }) {
  return (
    <>
      <Page size="A4" style={st.page}>
        <Text style={st.subtitle}>{B11.subtitle}</Text>
        <Text style={st.title}>{B11.title}</Text>
        <Blocks blocks={b11Blocks(data)} />
        <Text style={st.attach}>{B11.statement}</Text>
        <View style={{ alignItems: "flex-end", marginTop: 4 }}>
          <Text>{B11.date}</Text>
          {(data.signers.length > 0 ? data.signers : [""]).map((name, i) => (
            <Text key={i}>{`${B11.signer}  ${name}  ${B11.sign}`}</Text>
          ))}
          <Text>{`${B11.agent}  ${B11.sign}`}</Text>
        </View>
        <Text style={[st.attach, { textAlign: "center" }]}>{B11.consentTitle}</Text>
        <Text>{B11.consent}</Text>
        <Text style={{ textAlign: "right" }}>{`${B11.date}  ${B11.signer}  ${B11.sign}`}</Text>
        <Text style={{ marginTop: 4 }}>{B11.office}</Text>
        <Text style={st.attach}>{`${B11.attachLabel}: ${B11.attach.join(" ")}`}</Text>
        <Text style={st.attach}>{`${B11.officerLabel}: ${B11.officer.join(" ")}`}</Text>
        <Text style={[st.attach, { textAlign: "center" }]}>{B11.infoTitle}</Text>
        <Text style={{ fontSize: 7 }}>{B11.info}</Text>
        <Text style={{ textAlign: "right" }}>{`${B11.signer}  ${B11.sign}`}</Text>
        <Text style={st.footer}>{B11.footer}</Text>
        {data.notes.length > 0 && (
          <View>
            <Text style={st.noteTitle}>신고서 항목 주석</Text>
            {data.notes.map((n) => (
              <Text key={n} style={st.note}>{`※ ${n}`}</Text>
            ))}
          </View>
        )}
      </Page>
      {data.attachment && (
        <Page size="A4" style={st.page}>
          <Text style={st.subtitle}>{B11_SUB.subtitle}</Text>
          <Text style={st.title}>{B11_SUB.title}</Text>
          <Blocks blocks={b11AttachmentBlocks(data.attachment)} />
          <Text style={st.attach}>{`${B11_SUB.attachLabel}: ${B11_SUB.attach.join(" ")}`}</Text>
          <Text style={st.footer}>{B11_SUB.footer}</Text>
        </Page>
      )}
    </>
  );
}

export function InheritanceBesshi11PdfDocument({ data }: { data: Besshi11Data }) {
  return (
    <Document>
      <Besshi11Pages data={data} />
    </Document>
  );
}

export function generateBesshi11PdfFilename(deathDate?: string): string {
  return `연부연납허가신청서_별지11호_${deathDate || "미상"}.pdf`;
}
