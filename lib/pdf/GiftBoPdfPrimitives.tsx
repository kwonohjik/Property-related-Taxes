"use client";

/** §45의4 별지 제10호의4서식 PDF 공용 표 조각 — 칸 번호 행(`PdfRow`)·연차별 표(`PdfGrid`)·표시 포맷. 페이지 컴포넌트를 참조하지 않는다(순환 방지). */

import React from "react";
import { View, Text } from "@react-pdf/renderer";
import { s } from "./besshi-pdf-styles";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { isBoIdentityEmpty } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";

export const won = (n: number | undefined): string => (n === undefined ? "" : n.toLocaleString("ko-KR"));
export const pct = (r: { numer: number; denom: number }): string =>
  `${(r.denom > 0 ? (r.numer / r.denom) * 100 : 0).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}%`;
export const dot = (d: string): string => d.slice(0, 10).replaceAll("-", ".");

/** 한 행 — 칸 번호 · 구분 · 값 (값이 없으면 빈칸) */
export function PdfRow({ no, label, value }: { no: string; label: string; value?: string }) {
  return (
    <View style={s.tableRow} wrap={false}>
      <Text style={[s.cellNum, { width: 34 }]}>{no}</Text>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={[s.cellAmount, { width: 120 }]}>{value ?? ""}</Text>
    </View>
  );
}

/** 열 머리 + 행들 — 연차별 표(부표3·4·부표1·2)용. `flex` 가중치로 열 폭을, `align`으로 열별 글자 정렬을 정한다(기본: 첫 열 왼쪽·나머지 오른쪽) */
export function PdfGrid({ head, rows, flex, align }: { head: string[]; rows: string[][]; flex?: number[]; align?: ("left" | "center" | "right")[] }) {
  const w = (i: number) => ({ flex: flex?.[i] ?? 1 });
  return (
    <View>
      <View style={s.tableHeader} wrap={false}>
        {head.map((h, i) => (
          <Text key={i} style={[s.cellLabel, w(i), { textAlign: "center", fontSize: 7 }]}>{h}</Text>
        ))}
      </View>
      {rows.map((r, ri) => (
        <View key={ri} style={s.tableRow} wrap={false}>
          {r.map((c, i) => (
            <Text key={i} style={[s.cellLabel, w(i), { fontSize: 7.5, textAlign: align?.[i] ?? (i === 0 ? "left" : "right") }]}>{c}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const BO_PDF_BLANK_NOTE = "※ 식별정보(성명·주민등록번호·사업자등록번호·소재지·세무대리인)는 입력이 없어 비워 두었습니다 — 인쇄 후 수기 작성.";
const BO_PDF_PARTIAL_NOTE = "※ 입력하지 않은 식별정보 칸은 비워 두었습니다 — 인쇄 후 수기 작성.";

/** 쪽 하단 안내 — 인적사항을 하나라도 입력했으면 「입력하지 않은 칸」으로 바꾼다 */
export const boPdfBlankNote = (identity: Partial<BusinessOpportunityIdentity> | undefined): string =>
  isBoIdentityEmpty(identity) ? BO_PDF_BLANK_NOTE : BO_PDF_PARTIAL_NOTE;

