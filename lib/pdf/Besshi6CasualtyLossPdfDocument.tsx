/**
 * Besshi6CasualtyLossPdfDocument — 별지 제6호서식 재해손실 공제신고서 react-pdf Document (A4 세로).
 * 줄 정의는 화면(BesshiCasualtyLossSection)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { Besshi6CasualtyData } from "@/lib/calc/besshi-6-casualty-data";
import { B6, B6_ATTACH_BLOCKS, b6Blocks, b6KindLine } from "@/components/calc/inheritance/besshi-6-casualty/besshi-6-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

/** 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Besshi6CasualtyPages({ data }: { data: Besshi6CasualtyData }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{B6.subtitle}</Text>
      <Text style={st.title}>{B6.title}</Text>
      <Text style={{ textAlign: "center" }}>{b6KindLine(data.taxKind)}</Text>
      <Blocks blocks={b6Blocks(data)} />
      <Text style={st.attach}>{B6.statement}</Text>
      <View style={{ alignItems: "flex-end", marginTop: 4 }}>
        <Text>{B6.date}</Text>
        <Text>{`${B6.signer}  ${data.filerName}  ${B6.sign}`}</Text>
      </View>
      <Text style={{ marginTop: 4, fontWeight: 700 }}>{B6.office}</Text>
      <Blocks blocks={B6_ATTACH_BLOCKS} />
      <Text style={st.attach}>{B6.guideTitle}</Text>
      {B6.guide.map((line) => (
        <Text key={line} style={{ fontSize: 7, marginTop: 1 }}>
          {line}
        </Text>
      ))}
      <Text style={st.footer}>{B6.footer}</Text>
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

export function Besshi6CasualtyDocument({ data }: { data: Besshi6CasualtyData }) {
  return (
    <Document>
      <Besshi6CasualtyPages data={data} />
    </Document>
  );
}

export function generateBesshi6CasualtyPdfFilename(date?: string): string {
  return `재해손실공제신고서_별지6호_${date || "미상"}.pdf`;
}
