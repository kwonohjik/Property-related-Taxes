/**
 * InheritanceBuppyo7PdfDocument — 별지 제9호서식 부표 7 react-pdf Document (A4 세로).
 * 줄 정의는 화면(BesshiBuppyo7Calculator)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { BP7, bp7Blocks, bp7Notes, reapplyBlocks, type Besshi7Data } from "@/components/calc/inheritance/besshi-buppyo-7/besshi-buppyo-7-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

const Sign = ({ statement }: { statement: string }) => (
  <View>
    <Text style={[st.attach, { lineHeight: 1.5 }]}>{statement}</Text>
    <Text style={{ textAlign: "right", marginTop: 8, marginBottom: 4 }}>{BP7.sign}</Text>
    <Text>{BP7.office}</Text>
  </View>
);

export function InheritanceBuppyo7PdfDocument({ data }: { data: Besshi7Data }) {
  return (
    <Document>
      <Page size="A4" style={st.page}>
        <Text style={st.subtitle}>{BP7.subtitle}</Text>
        <Text style={st.title}>{BP7.title}</Text>
        <Blocks blocks={bp7Blocks(data)} />
        <Sign statement={BP7.statement} />
        <Blocks blocks={reapplyBlocks(data)} />
        <Sign statement={BP7.reapplyStatement} />
        <Text style={st.footer}>{BP7.footer}</Text>
        <View>
          <Text style={st.noteTitle}>신고서 항목 주석</Text>
          {bp7Notes(data).map((n) => (
            <Text key={n} style={st.note}>{`※ ${n}`}</Text>
          ))}
        </View>
      </Page>
    </Document>
  );
}

export function generateBuppyo7PdfFilename(deathDate?: string): string {
  return `가업상속납부유예추징_별지9호부표7_${deathDate || "미상"}.pdf`;
}
