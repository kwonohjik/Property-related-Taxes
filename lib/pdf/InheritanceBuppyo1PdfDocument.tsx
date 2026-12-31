"use client";

/**
 * InheritanceBuppyo1PdfDocument — 별지 제9호서식 부표 1 react-pdf Document (A4 가로).
 * 화면(BesshiBuppyo1Section)과 같은 `buildBuppyo1Data` 결과와 같은 열·줄 정의(besshi-buppyo-1-table)를 쓴다.
 * 가.의 열 머리글은 표가 넘어가는 쪽마다 반복하고, 나.는 통째로 한 쪽에 둔다.
 */

import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "./fonts";
import { breakLongWord } from "./besshi-pdf-format";
import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import {
  BP1,
  BP1_GA_COLS,
  BP1_NA_GROUPS,
  BP1_NA_LAST,
  BP1_NA_WIDTHS as W,
  BP1_PLACE_COLS,
  bp1Amount,
  bp1GaRows,
  bp1GaTotalRow,
  type Bp1Cell,
} from "@/components/calc/inheritance/besshi-buppyo-1/besshi-buppyo-1-table";

registerFonts();

const PADDING = 24;
const FONT_SIZE = 7;
const LINE = { borderColor: "#000000", borderStyle: "solid" } as const;

const st = StyleSheet.create({
  page: { fontFamily: [...BESSHI_FONT_STACK], fontSize: FONT_SIZE, color: "#000000", padding: PADDING, backgroundColor: "#ffffff" },
  subtitle: { fontSize: 7, marginBottom: 2 },
  title: { fontSize: 13, fontWeight: 700, textAlign: "center", marginTop: 2, marginBottom: 6 },
  section: { fontSize: 9, fontWeight: 700, marginTop: 6, marginBottom: 2 },
  table: { ...LINE, borderLeftWidth: 0.5 },
  // 윗선은 칸이 아니라 줄이 그린다 — 쪽이 갈린 뒤 첫 줄도 선이 닫힌다
  head: { flexDirection: "row", ...LINE, borderTopWidth: 0.5 },
  row: { flexDirection: "row" },
  cell: { ...LINE, borderRightWidth: 0.5, borderBottomWidth: 0.5, paddingHorizontal: 2, paddingVertical: 2, justifyContent: "center" },
  footer: { fontSize: 6, textAlign: "right", marginTop: 3 },
  noteTitle: { fontSize: 7.5, fontWeight: 700, marginTop: 8 },
  note: { fontSize: 7, color: "#374151", marginTop: 2 },
});

const ALIGN: Record<Bp1Cell["kind"], "left" | "center" | "right"> = {
  center: "center",
  text: "left",
  amount: "right",
};

/** A4 가로 폭에서 쪽·칸 여백을 뺀 칸 안쪽 폭(pt) */
const innerWidth = (percent: number) => (842 - PADDING * 2) * (percent / 100) - 4;

function Cell({ text, width, align = "left", wrapLong = align !== "right" }: {
  text: string;
  width: string;
  align?: "left" | "center" | "right";
  /** 칸보다 긴 낱말을 끊는다 — 금액 칸은 끊지 않는다 */
  wrapLong?: boolean;
}) {
  const percent = parseFloat(width);
  return (
    <View style={[st.cell, { width }]}>
      <Text
        style={{ textAlign: align }}
        hyphenationCallback={wrapLong ? breakLongWord(innerWidth(percent), FONT_SIZE) : undefined}
      >
        {text || " "}
      </Text>
    </View>
  );
}

function PdfRow({ cells }: { cells: Bp1Cell[] }) {
  return (
    <View style={st.row} wrap={false}>
      {cells.map((c, i) => (
        <Cell key={i} text={c.text} width={`${c.w}%`} align={ALIGN[c.kind]} wrapLong={c.wrap || c.kind !== "amount"} />
      ))}
    </View>
  );
}

/** 2단 머리글 — ③만 위아래로 나뉜다 */
function GaHead() {
  const [start, end] = BP1_PLACE_COLS;
  const sum = (cols: typeof BP1_GA_COLS) => cols.reduce((s, c) => s + c.w, 0);
  const place = BP1_GA_COLS.slice(start, end);
  const placeWidth = sum(place);
  const outer = (c: (typeof BP1_GA_COLS)[number]) => (
    <Cell key={c.label} text={c.label} width={`${c.w}%`} align="center" />
  );
  return (
    <View style={st.head} fixed wrap={false}>
      {BP1_GA_COLS.slice(0, start).map(outer)}
      <View style={{ width: `${placeWidth}%` }}>
        <View style={[st.cell, { width: "100%" }]}>
          <Text style={{ textAlign: "center" }}>{BP1.place}</Text>
        </View>
        <View style={[st.row, { flexGrow: 1 }]}>
          {place.map((c, i) => (
            <View key={i} style={[st.cell, { width: `${(c.w / placeWidth) * 100}%` }]}>
              <Text style={{ textAlign: "center" }}>{c.label || " "}</Text>
            </View>
          ))}
        </View>
      </View>
      {BP1_GA_COLS.slice(end).map(outer)}
    </View>
  );
}

function NaTable({ data }: { data: Buppyo1Data }) {
  // 묶음 오른쪽(번호·항목·금액)을 100%로 본 폭
  const share = (percent: number) => `${(percent / (100 - W.group)) * 100}%`;
  return (
    <View wrap={false}>
      <Text style={st.section}>{BP1.na}</Text>
      <View style={[st.table, { borderTopWidth: 0.5 }]}>
        {BP1_NA_GROUPS.map(({ group, rows }) => (
          <View key={group} style={st.row}>
            <Cell text={group} width={`${W.group}%`} align="center" />
            <View style={{ width: `${100 - W.group}%` }}>
              {rows.map((row) => (
                <View key={row.box} style={st.row}>
                  <Cell text={row.no} width={share(W.no)} align="center" />
                  <Cell text={row.label} width={share(W.label)} />
                  <Cell text={bp1Amount(data, row.box)} width={share(W.amount)} align="right" />
                </View>
              ))}
            </View>
          </View>
        ))}
        <View style={st.row}>
          <Cell text={`${BP1_NA_LAST.no} ${BP1_NA_LAST.label}`} width={`${100 - W.amount}%`} align="center" />
          <Cell text={bp1Amount(data, BP1_NA_LAST.box)} width={`${W.amount}%`} align="right" />
        </View>
      </View>
      <Text style={st.footer}>{BP1.footer}</Text>
    </View>
  );
}

/** 부표 1 쪽 — 통합 결과 PDF(ResultPdfDocument)와 개별 버튼이 함께 쓴다 */
export function Buppyo1Pages({ data }: { data: Buppyo1Data }) {
  const gaRows = bp1GaRows(data);
  return (
    <Page size="A4" orientation="landscape" style={st.page}>
      <Text style={st.subtitle}>{BP1.subtitle}</Text>
      <Text style={st.title}>{BP1.title}</Text>
      <Text style={st.section}>{BP1.ga}</Text>
      <View style={st.table}>
        <GaHead />
        {gaRows.slice(0, -1).map((cells, i) => (
          <PdfRow key={i} cells={cells} />
        ))}
        {/* ⑨ 계만 다음 쪽에 남지 않게 마지막 줄과 묶는다 */}
        <View wrap={false}>
          <PdfRow cells={gaRows[gaRows.length - 1]} />
          <PdfRow cells={bp1GaTotalRow(data)} />
        </View>
      </View>
      <NaTable data={data} />
      <View wrap={false}>
        <Text style={st.noteTitle}>신고서 항목 주석</Text>
        {data.notes.map((n) => (
          <Text key={n} style={st.note}>{`※ ${n}`}</Text>
        ))}
      </View>
    </Page>
  );
}

export function InheritanceBuppyo1PdfDocument({ data }: { data: Buppyo1Data }) {
  return (
    <Document>
      <Buppyo1Pages data={data} />
    </Document>
  );
}

export function generateBuppyo1PdfFilename(deathDate?: string): string {
  return `상속세과세가액계산명세_부표1_${deathDate || "미상"}.pdf`;
}
