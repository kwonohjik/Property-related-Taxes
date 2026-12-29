/**
 * InheritanceBuppyo6PdfDocument — 별지 제9호서식 부표 6 react-pdf Document (A4 세로, 추징 사유 1건당 1쪽).
 * 줄 정의는 화면(BesshiBuppyo6Section)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { Besshi6Data } from "@/lib/calc/besshi-buppyo-6-data";
import { BP6, bp6Blocks } from "@/components/calc/inheritance/besshi-buppyo-6/besshi-buppyo-6-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

export function InheritanceBuppyo6PdfDocument({ forms }: { forms: Besshi6Data[] }) {
  return (
    <Document>
      {forms.map((data, i) => (
        <Page key={i} size="A4" style={st.page}>
          <Text style={st.subtitle}>{BP6.subtitle}</Text>
          <Text style={st.title}>{BP6.title}</Text>
          <Blocks blocks={bp6Blocks(data)} />
          <Text style={st.attach}>{BP6.statement}</Text>
          <View style={{ alignItems: "flex-end", marginTop: 4 }}>
            {BP6.signLines.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </View>
          <Text style={{ marginTop: 4 }}>{BP6.office}</Text>
          <Text style={st.footer}>{BP6.footer}</Text>
          {data.notes.length > 0 && (
            <View>
              <Text style={st.noteTitle}>신고서 항목 주석</Text>
              {data.notes.map((n) => (
                <Text key={n} style={st.note}>{`※ ${n}`}</Text>
              ))}
            </View>
          )}
        </Page>
      ))}
    </Document>
  );
}

export function generateBuppyo6PdfFilename(violationDate?: string): string {
  return `사후관리추징신고_별지9호부표6_${violationDate || "미상"}.pdf`;
}
