"use client";

/**
 * Besshi2FarmingPage — 별지 제2호서식 「영농상속공제신고서」 react-pdf Page.
 * 화면(Besshi2FormTable)과 같은 `buildBesshi2Data` 결과를 읽는다. 공제 별지 Document가 Page로 끼워 쓴다.
 */

import React from "react";
import { Page, View, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s, C } from "./besshi-pdf-styles";
import type { Besshi2Data } from "@/lib/calc/besshi-2-farming-data";
import { B2, B2_COLS, B2_FOOT } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";

registerFonts();

const money = (n: number | null | undefined): string => (n == null ? " " : n.toLocaleString("ko-KR"));

// 컨테이너에 top/left 테두리, 셀에 right/bottom → 전체 격자
const wrap = {
  borderTopWidth: 0.5,
  borderLeftWidth: 0.5,
  borderColor: C.black,
  borderStyle: "solid" as const,
  marginBottom: 6,
};
const row = { flexDirection: "row" as const };
const cellBase = {
  padding: 2,
  fontSize: 7,
  borderRightWidth: 0.5,
  borderBottomWidth: 0.5,
  borderColor: C.black,
  borderStyle: "solid" as const,
};
const CELL = {
  head: { ...cellBase, textAlign: "center" as const, backgroundColor: C.gray100, fontWeight: 700 as const },
  val: cellBase,
  amt: { ...cellBase, textAlign: "right" as const },
};
const sectionTitle = { fontSize: 9, fontWeight: 700 as const, marginTop: 6, marginBottom: 2 };
const subLabel = { fontSize: 8, color: "#374151", marginTop: 4, marginBottom: 2 };
const note = { fontSize: 7, color: "#374151", marginTop: 1 };

function Cell({ w, kind, children }: { w: string; kind: keyof typeof CELL; children?: React.ReactNode }) {
  return <Text style={{ ...CELL[kind], width: w }}>{children}</Text>;
}

function ListTable({ widths, heads, rows, amtFrom, totalLabel, total }: {
  widths: readonly string[];
  heads: string[];
  rows: string[][];
  /** 이 열부터 금액(우측 정렬) */
  amtFrom: number;
  totalLabel: string;
  total: number | null;
}) {
  const empty = widths.map(() => " ");
  const padded = [...rows, ...Array.from({ length: Math.max(0, B2.rows - rows.length) }, () => empty)];
  const labelWidth = `${widths.slice(0, -1).reduce((a, w) => a + parseFloat(w), 0)}%`;
  return (
    <View style={wrap}>
      <View style={row}>
        {heads.map((h, c) => (
          <Cell key={h} w={widths[c]} kind="head">{h}</Cell>
        ))}
      </View>
      {padded.map((cells, i) => (
        <View key={i} style={row} wrap={false}>
          {cells.map((v, c) => (
            <Cell key={c} w={widths[c]} kind={c >= amtFrom ? "amt" : "val"}>{v}</Cell>
          ))}
        </View>
      ))}
      <View style={row}>
        <Cell w={labelWidth} kind="head">{totalLabel}</Cell>
        <Cell w={widths[widths.length - 1]} kind="amt">{money(total)}</Cell>
      </View>
    </View>
  );
}

export function Besshi2Page({ d }: { d: Besshi2Data }) {
  const P = B2_COLS.person;
  const [group, sub, item, amount] = B2_COLS.amount.map((w) => parseFloat(w));
  const pct = (part: number, whole: number) => `${(part / whole) * 100}%`;
  const c = d.corporate;
  /** 왼쪽 묶음 칸이 없는 행 — 항목 칸이 앞 세 열을 모두 차지한다 */
  const full = (label: string, value: string) => (
    <View style={row}>
      <Cell w={`${group + sub + item}%`} kind="val">{label}</Cell>
      <Cell w={`${amount}%`} kind="amt">{value}</Cell>
    </View>
  );
  /** 「사업관련 자산가액 비율」 묶음 안의 행 — 폭은 묶음을 뺀 나머지 기준 */
  const inner = sub + item + amount;
  const inGroup = (label: string, value: string) => (
    <View style={row}>
      <Cell w={pct(sub + item, inner)} kind="val">{label}</Cell>
      <Cell w={pct(amount, inner)} kind="amt">{value}</Cell>
    </View>
  );
  const nonBusiness: [string, number | undefined][] = [
    ["㉮ 「법인세법」 제55조의2 해당자산", c?.lines.land],
    ["㉯ 「법인세법 시행령」 제49조 해당자산 및 임대용부동산", c?.lines.rented],
    ["㉰ 「법인세법 시행령」 제61조제1항제2호 해당자산", c?.lines.loans],
    ["㉱ 과다보유현금", c?.lines.excessCash],
    ["㉲ 영업활동과 직접 관련없이 보유하는 주식ㆍ채권 및 금융상품(㉱에 해당하는 가액 제외)", c?.lines.financial],
    ["⑤ 사업무관자산 가액 계(㉮+㉯+㉰+㉱+㉲)", c?.nonBusinessTotal],
  ];

  return (
    <Page size="A4" style={s.page}>
      <Text style={{ fontSize: 8, color: "#6b7280", marginBottom: 2 }}>{B2.subtitle}</Text>
      <Text style={s.title}>{B2.title}</Text>

      <Text style={sectionTitle}>1. 피상속인 및 신고인(상속인) 인적사항</Text>
      <View style={wrap}>
        {[
          { role: "피상속인", name: d.decedentName, no: d.decedentResidentNumber },
          { role: "상속인", name: d.heirName, no: d.heirResidentNumber },
        ].map((p) => (
          <View key={p.role} style={row}>
            <Cell w={P[0]} kind="head">{p.role}</Cell>
            <Cell w={P[1]} kind="head">성명</Cell>
            <Cell w={P[2]} kind="val">{p.name ?? " "}</Cell>
            <Cell w={P[3]} kind="head">주민등록번호</Cell>
            <Cell w={P[4]} kind="val">{p.no ?? " "}</Cell>
          </View>
        ))}
      </View>

      <Text style={sectionTitle}>2. 영농상속재산명세</Text>
      <Text style={subLabel}>가-1. 「소득세법」을 적용받는 영농</Text>
      <ListTable
        widths={B2_COLS.personal}
        heads={["종류(코드)", "소재지", "수량 (면적, 톤수)", "단가", "가액"]}
        rows={d.personalRows.map((r) => [r.code, r.location ?? " ", r.quantity ?? " ", " ", money(r.amount)])}
        amtFrom={3}
        totalLabel="① 합계"
        total={d.personalTotal}
      />
      <Text style={subLabel}>가-2. 「법인세법」을 적용받는 영농</Text>
      <ListTable
        widths={B2_COLS.corporate}
        heads={["상호", "사업자등록번호", "주식수 등", "1주당 가액 등", "가액"]}
        rows={d.corporateRows.map((r) => [r.name, r.bizNo ?? " ", money(r.shares), money(r.perShare), money(r.amount)])}
        amtFrom={2}
        totalLabel="② 합계"
        total={d.corporateTotal}
      />

      {/* 제목·표를 한 덩어리로 다음 쪽에 넘긴다(묶음 칸이 쪽 경계에서 갈라지지 않게) */}
      <View wrap={false}>
        <Text style={sectionTitle}>3. 영농상속공제액</Text>
        <View style={wrap}>
          {full("가-1. 「소득세법」을 적용받는 영농(①)", money(d.personalTotal))}
          {full("가-2. 「법인세법」을 적용받는 영농(③ × ⑦)", money(d.corporateTarget))}
          {full("③ 상속개시일 현재 주식 등의 가액(=②)", money(d.corporateTotal))}
          <View style={row}>
            <Cell w={`${group}%`} kind="val">사업관련 자산가액 비율</Cell>
            <View style={{ width: `${inner}%` }}>
              {inGroup("④ 총자산가액", money(c?.totalAssets))}
              <View style={row}>
                <Cell w={pct(sub, inner)} kind="val">{"사업무관\n자산 가액"}</Cell>
                <View style={{ width: pct(item + amount, inner) }}>
                  {nonBusiness.map(([label, value]) => (
                    <View key={label} style={row}>
                      <Cell w={pct(item, item + amount)} kind="val">{label}</Cell>
                      <Cell w={pct(amount, item + amount)} kind="amt">{money(value)}</Cell>
                    </View>
                  ))}
                </View>
              </View>
              {inGroup("⑥ 사업관련 자산가액 (④ - ⑤)", money(c?.businessAssets))}
              {inGroup("⑦ 사업관련 자산가액 비율 (⑥ ÷ ④)", c?.ratio ?? " ")}
            </View>
          </View>
          {full("가-3. 영농상속공제 대상금액[⑧ = ① + ( ③ × ⑦ ) ]", money(d.target))}
          {full("가-4. 영농상속공제 한도액(⑨)", money(d.limit))}
          {full("가-5. 영농상속공제액(⑩ = ⑧ 과 ⑨ 중 적은 금액)", money(d.deduction))}
        </View>
      </View>

      <View wrap={false}>
        <Text style={{ fontSize: 8, marginTop: 6 }}>{B2_FOOT.statement}</Text>
        <Text style={{ fontSize: 8, marginTop: 4, textAlign: "right" }}>{B2_FOOT.date}</Text>
        <Text style={{ fontSize: 8, textAlign: "right" }}>{B2_FOOT.sign}</Text>
        <Text style={{ fontSize: 8, fontWeight: 700, marginBottom: 4 }}>{B2_FOOT.office}</Text>
        <View style={wrap}>
          <View style={row}>
            <Cell w="16%" kind="head">신고인 제출서류</Cell>
            <View style={{ ...cellBase, width: "72%" }}>
              {B2_FOOT.attach.map((line) => (
                <Text key={line}>{line}</Text>
              ))}
            </View>
            <Cell w="12%" kind="val">{B2_FOOT.fee}</Cell>
          </View>
          <View style={row}>
            <Cell w="16%" kind="head">담당공무원 확인사항</Cell>
            <View style={{ ...cellBase, width: "72%" }}>
              {B2_FOOT.official.map((line) => (
                <Text key={line}>{line}</Text>
              ))}
            </View>
            <Cell w="12%" kind="val">{" "}</Cell>
          </View>
        </View>
      </View>

      {d.notes.length > 0 ? (
        <View style={{ marginTop: 6 }}>
          <Text style={note}>신고서 항목 주석</Text>
          {d.notes.map((n) => (
            <Text key={n} style={note}>{n}</Text>
          ))}
        </View>
      ) : null}
      <Text style={s.footer}>{B2.subtitle} · 인쇄 후 식별정보 수기 작성</Text>
    </Page>
  );
}
