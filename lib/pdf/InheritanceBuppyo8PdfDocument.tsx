/**
 * InheritanceBuppyo8PdfDocument — 별지 제9호서식 부표 8 react-pdf Document (A4 세로).
 * 줄 정의는 화면(BesshiBuppyo8Section)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { Besshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { BP8, bp8Blocks } from "@/components/calc/inheritance/besshi-buppyo-8/besshi-buppyo-8-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

/** 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Buppyo8Pages({ data }: { data: Besshi8Data }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{BP8.subtitle}</Text>
      <Text style={st.title}>{BP8.title}</Text>
      <Blocks blocks={bp8Blocks(data)} />
      <Text style={st.footer}>{BP8.footer}</Text>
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

export function InheritanceBuppyo8PdfDocument({ data }: { data: Besshi8Data }) {
  return (
    <Document>
      <Buppyo8Pages data={data} />
    </Document>
  );
}

export function generateBuppyo8PdfFilename(deathDate?: string): string {
  return `서화골동품명세_별지9호부표8_${deathDate || "미상"}.pdf`;
}
