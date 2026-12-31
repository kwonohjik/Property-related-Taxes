/**
 * InheritanceCollateralPdfDocument — 납세담보제공서 react-pdf Document (A4 세로).
 * 줄 정의는 화면(CollateralFormSection)과 공유한다.
 */

import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import { CF, collateralBlocks, collateralStatement } from "@/components/calc/inheritance/collateral-form/collateral-form-table";
import { Blocks, st } from "./InheritanceBesshi11PdfDocument";

/** 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function CollateralPages({ data }: { data: CollateralFormData }) {
  return (
    <Page size="A4" style={st.page}>
      <Text style={st.subtitle}>{CF.subtitle}</Text>
      <Text style={st.title}>{CF.title}</Text>
      <Blocks blocks={collateralBlocks(data)} />
      <Text style={st.attach}>{collateralStatement(data)}</Text>
      <View style={{ alignItems: "flex-end", marginTop: 4 }}>
        <Text>{CF.date}</Text>
        <Text>{CF.signer}</Text>
      </View>
      <Text style={{ marginTop: 4 }}>{CF.office}</Text>
      <Text style={st.attach}>{`${CF.attachLabel}: ${CF.attach.join(" ")}`}</Text>
      <Text style={st.attach}>{`${CF.cautionLabel} ${CF.caution}`}</Text>
      <Text style={st.footer}>{CF.footer}</Text>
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

export function InheritanceCollateralPdfDocument({ data }: { data: CollateralFormData }) {
  return (
    <Document>
      <CollateralPages data={data} />
    </Document>
  );
}

export function generateCollateralPdfFilename(deathDate?: string): string {
  return `납세담보제공서_${deathDate || "미상"}.pdf`;
}
