/**
 * InheritanceFb1Buppyo2PdfDocument — 별지 제1호서식 부표 2 react-pdf Document (A4 세로).
 * 줄 정의는 화면(BesshiFb1Buppyo2Section)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { Besshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import { BFB2, bfb2Blocks } from "@/components/calc/inheritance/besshi-1-buppyo-2/besshi-1-buppyo-2-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

/** 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Fb1Buppyo2Pages({ data }: { data: Besshi1Buppyo2Data }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{BFB2.subtitle}</Text>
      <Text style={st.title}>{BFB2.title}</Text>
      <Text style={{ textAlign: "right" }}>{BFB2.unit}</Text>
      <Blocks blocks={bfb2Blocks(data)} />
      <Text style={st.footer}>{BFB2.footer}</Text>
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

export function InheritanceFb1Buppyo2PdfDocument({ data }: { data: Besshi1Buppyo2Data }) {
  return (
    <Document>
      <Fb1Buppyo2Pages data={data} />
    </Document>
  );
}

export function generateFb1Buppyo2PdfFilename(deathDate?: string): string {
  return `가업용자산명세_별지1호부표2_${deathDate || "미상"}.pdf`;
}
