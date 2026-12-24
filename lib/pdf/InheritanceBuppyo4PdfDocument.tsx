"use client";

/**
 * InheritanceBuppyo4PdfDocument — 별지 제9호서식 부표 4(갑)(을) react-pdf Document (A4 가로 2쪽).
 * 화면(BesshiBuppyo4Section)과 같은 `buildBuppyo4Data` 결과와 같은 열·줄 정의(besshi-buppyo-4-table)를 쓴다.
 * (을)의 줄이 10줄을 넘으면 다음 쪽으로 이어지고 표 머리글을 반복한다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import type { Buppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import {
  BP4,
  BP4_EUL_ASSET_COLS,
  BP4_EUL_DEBT_COLS,
  BP4_GAP_ASSET_COLS,
  BP4_GAP_DEBT_COLS,
  BP4_HANDWRITE_NOTE,
  bp4ColWidth,
  bp4EulAssetRows,
  bp4EulDebtRows,
  bp4GapAssetRows,
  bp4GapDebtRows,
  bp4Leaves,
  type Bp4Cell,
  type Bp4Col,
  type Bp4Row,
} from "@/components/calc/inheritance/besshi-buppyo-4/besshi-buppyo-4-table";

registerFonts();

const st = StyleSheet.create({
  page: { fontFamily: [...BESSHI_FONT_STACK], fontSize: 7, color: "#000000", padding: 24, backgroundColor: "#ffffff" },
  subtitle: { fontSize: 7, marginBottom: 2 },
  title: { fontSize: 12, fontWeight: 700, textAlign: "center", marginBottom: 4 },
  side: { textAlign: "right" },
  section: { fontSize: 8, fontWeight: 700, marginTop: 6, marginBottom: 2 },
  table: { borderLeftWidth: 0.5, borderColor: "#000000", borderStyle: "solid" },
  row: { flexDirection: "row" },
  // 다음 쪽에 반복되는 머리글에도 윗선이 그려지도록 표가 아니라 머리글 줄에 둔다
  head: { borderTopWidth: 0.5, borderColor: "#000000", borderStyle: "solid" },
  cell: {
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "#000000",
    borderStyle: "solid",
    paddingHorizontal: 2,
    paddingVertical: 2,
    justifyContent: "center",
  },
  total: { borderTopWidth: 0.5, borderBottomWidth: 0.5, borderColor: "#000000", borderStyle: "solid", marginTop: 6, paddingVertical: 3, fontSize: 8, fontWeight: 700 },
  footer: { fontSize: 6, textAlign: "right", marginTop: 2 },
  note: { fontSize: 6.5, color: "#374151", marginTop: 2 },
});

const ALIGN: Record<Bp4Cell["kind"], "left" | "center" | "right"> = {
  label: "center",
  center: "center",
  text: "left",
  amount: "right",
  shaded: "center",
};

/** 머리글 칸 — 하위 열이 있으면 라벨 아래에 하위 칸을 나란히 둔다. 폭은 부모 폭에 대한 비율이다. */
function HeadCell({ col, parentW }: { col: Bp4Col; parentW: number }) {
  const w = bp4ColWidth(col);
  const width = `${(w / parentW) * 100}%`;
  if (!("children" in col)) {
    return (
      <View style={[st.cell, { width }]}>
        <Text style={{ textAlign: "center" }}>{col.label}</Text>
      </View>
    );
  }
  return (
    <View style={{ width }}>
      <View style={st.cell}>
        <Text style={{ textAlign: "center" }}>{col.label}</Text>
      </View>
      <View style={[st.row, { flexGrow: 1 }]}>
        {col.children.map((c, i) => (
          <HeadCell key={i} col={c} parentW={w} />
        ))}
      </View>
    </View>
  );
}

function PdfTable({ title, cols, rows }: { title: string; cols: Bp4Col[]; rows: Bp4Row[] }) {
  const total = cols.reduce((s, c) => s + bp4ColWidth(c), 0);
  const leaves = bp4Leaves(cols);
  return (
    <View>
      <Text style={st.section} minPresenceAhead={80}>{title}</Text>
      <View style={st.table}>
        <View style={[st.row, st.head]} wrap={false} fixed>
          {cols.map((c, i) => (
            <HeadCell key={i} col={c} parentW={total} />
          ))}
        </View>
        {rows.map((r) => (
          <View key={r.id} style={st.row} wrap={false}>
            {r.cells.map((c, i) => (
              <View
                key={i}
                style={[st.cell, { width: `${(leaves[i].w / total) * 100}%` }, c.kind === "shaded" ? { backgroundColor: "#d1d5db" } : {}]}
              >
                <Text style={{ textAlign: ALIGN[c.kind] }}>{c.text || " "}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** 부표 4 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Buppyo4Pages({ data }: { data: Buppyo4Data }) {
  return (
    <>
      <Page size="A4" orientation="landscape" style={st.page}>
        <Text style={st.subtitle}>{BP4.subtitleGap}</Text>
        <Text style={st.title}>{BP4.titleGap}</Text>
        <PdfTable title={BP4.gapAsset} cols={BP4_GAP_ASSET_COLS} rows={bp4GapAssetRows(data)} />
        <PdfTable title={BP4.gapDebt} cols={BP4_GAP_DEBT_COLS} rows={bp4GapDebtRows(data)} />
        <Text style={st.total}>{`${BP4.gapTotal}          ${data.total.toLocaleString("ko-KR")} 원`}</Text>
        <Text style={st.footer}>{BP4.footer}</Text>
        {[...data.notes, BP4_HANDWRITE_NOTE].map((n) => (
          <Text key={n} style={st.note}>{`※ ${n}`}</Text>
        ))}
      </Page>
      <Page size="A4" orientation="landscape" style={st.page}>
        <Text style={st.subtitle}>{BP4.subtitleEul}</Text>
        <Text style={st.title}>{BP4.titleEul}</Text>
        <Text style={st.side}>{BP4.side}</Text>
        <PdfTable title={BP4.eulAsset} cols={BP4_EUL_ASSET_COLS} rows={bp4EulAssetRows(data)} />
        <PdfTable title={BP4.eulDebt} cols={BP4_EUL_DEBT_COLS} rows={bp4EulDebtRows(data)} />
        <Text style={[st.total, { fontSize: 7, fontWeight: 400 }]}>{`${BP4.attachLabel}  |  ${BP4.attach}`}</Text>
        <Text style={st.footer}>{BP4.footer}</Text>
      </Page>
    </>
  );
}

export function InheritanceBuppyo4PdfDocument({ data }: { data: Buppyo4Data }) {
  return (
    <Document>
      <Buppyo4Pages data={data} />
    </Document>
  );
}

export function generateBuppyo4PdfFilename(deathDate?: string): string {
  return `처분재산채무사용처소명_부표4_${deathDate || "미상"}.pdf`;
}
