/**
 * react-pdf 섹션 — 상속인별 상속세부담액 집계 표 (이미지 8)
 *
 * UI Design: docs/02-design/features/heir-allocation-summary-table.ui.design.md
 * 화면 컴포넌트와 동일 `buildSummaryTable` 헬퍼 재사용 (단일 진실).
 */

import React, { Fragment, type ComponentProps } from "react";
import { Text, View, StyleSheet } from "@react-pdf/renderer";
import { breakLongWord } from "@/lib/pdf/besshi-pdf-format";
import { BESSHI_FONT_STACK } from "@/lib/pdf/fonts";
import { INH } from "@/lib/tax-engine/legal-codes";
import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import {
  buildSummaryTable,
  fmt,
  labelOf,
} from "@/lib/calc/heir-allocation-summary";

const CELL_PADDING_PT = 8;
const CELL_FONT_PT = 7;

const s = StyleSheet.create({
  section: { marginTop: 12, fontFamily: [...BESSHI_FONT_STACK] },
  title: { fontSize: 11, fontWeight: 700, marginBottom: 6, color: "#5b21b6" },
  table: { borderTop: 0.5, borderColor: "#c4b5fd", marginTop: 4 },
  row: {
    flexDirection: "row",
    borderBottom: 0.5,
    borderColor: "#ddd6fe",
    minHeight: 14,
  },
  headerRow: { backgroundColor: "#ede9fe", fontWeight: 700 },
  headerGroupRow: { backgroundColor: "#f5f3ff", fontWeight: 700 },
  finalRow: { backgroundColor: "#ede9fe", fontWeight: 700 },
  cellLabel: {
    flexGrow: 0,
    flexShrink: 0,
    paddingLeft: 4,
    paddingRight: 4,
    paddingTop: 2,
    paddingBottom: 2,
    fontSize: CELL_FONT_PT,
    textAlign: "left",
  },
  cellNum: {
    flexGrow: 0,
    flexShrink: 0,
    paddingLeft: 4,
    paddingRight: 4,
    paddingTop: 2,
    paddingBottom: 2,
    fontSize: CELL_FONT_PT,
    textAlign: "right",
  },
  footer: { fontSize: 6.5, color: "#6b7280", marginTop: 4 },
});

interface Props {
  result: InheritanceTaxResult;
  heirs: Heir[];
}

/**
 * 「§3①」의 ①처럼 대체 글꼴 글자가 낱말 안에 있으면 react-pdf가 그 자리를 하이픈 줄바꿈 자리로 둔다(「§3-」/「①」).
 * 10000은 textkit의 linebreak.infinity — 그 자리를 줄바꿈 후보에서 뺀다(TextProps 타입에는 없지만 layout이 넘긴다).
 */
export const NO_MID_WORD_BREAK = { hyphenationPenalty: 10000 };

function CellText(props: ComponentProps<typeof Text>) {
  return <Text {...NO_MID_WORD_BREAK} {...props} />;
}

/** A4 본문 폭 — 595.28 − 좌우 여백 42 */
const CONTENT_PT = 511.28;
/** 7pt 금액 칸에 필요한 폭 — 실측 숫자 4.25pt·콤마 2.1pt(13자 48.8pt, 15자 57.3pt) */
function amountCellPt(chars: number) {
  const commas = Math.floor(chars / 4);
  return (chars - commas) * 4.25 + commas * 2.1 + CELL_PADDING_PT;
}

/**
 * A4 한 표에 둘 수 있는 상속인 열 수(최대 5)와 열 폭(%). 넘으면 표를 고르게 나눈다.
 * 금액이 길수록 표당 열 수가 줄고, 합계가 13자를 넘으면 합계 열이 그 길이만큼 넓어진다.
 */
export function heirColumnLayout(heirCount: number, longestHeirChars: number, longestTotalChars: number) {
  const wideTotal = longestTotalChars > 13;
  const labelPct = wideTotal ? 31 : 32;
  const totalPct = wideTotal
    ? Math.max(13, Math.ceil((amountCellPt(longestTotalChars) / CONTENT_PT) * 100))
    : 11;
  const room = ((100 - labelPct - totalPct) / 100) * CONTENT_PT;
  const cap = Math.max(1, Math.min(5, Math.floor(room / amountCellPt(longestHeirChars))));
  const tables = Math.max(Math.ceil(heirCount / cap), 1);
  const perTable = Math.max(Math.ceil(heirCount / tables), 1);
  return { perTable, labelPct, totalPct, heirPct: (100 - labelPct - totalPct) / perTable };
}

/** 낱말 폭 어림(pt) — 전각·영문 대문자·m·w는 1em(「WWW」가 칸을 넘지 않게), 그 밖의 ASCII 0.55em */
function wordPt(word: string) {
  return Array.from(word).reduce((sum, ch) => sum + (ch > "\u007f" || /[A-Zmw@%]/.test(ch) ? 1 : 0.55), 0) * CELL_FONT_PT;
}

/**
 * 열 머리 이름 — 전역 설정(fonts.ts)은 낱말을 나누지 않아 긴 상호가 옆 칸을 덮는다. 칸보다 넓은 낱말만 글자 단위로 끊는다.
 * breakLongWord(0, …)는 모든 낱말을 끊는다(칸 안 글자 수 0).
 */
const splitEveryChar = breakLongWord(0, CELL_FONT_PT);
const breakName = (innerPt: number) => (word: string) => (wordPt(word) > innerPt ? splitEveryChar(word) : [word]);

/**
 * 열 머리에 쓰는 이름 — 공백·줄바꿈은 한 칸으로 합치고 60자에서 줄인다. 상한이 없으면 열 머리가 한 쪽을 넘어
 * 둘째 표의 행이 사라지거나, fixed인 첫 표 머리 때문에 PDF 생성이 끝나지 않는다.
 */
const HEADER_NAME_MAX = 60;
function headerName(name: string) {
  const chars = Array.from(name.replace(/\s+/g, " ").trim());
  return chars.length > HEADER_NAME_MAX ? `${chars.slice(0, HEADER_NAME_MAX).join("")}…` : chars.join("");
}

/** 열 머리 이름이 차지하는 줄 수(어림) — 쪽 바닥에서 열 머리 자리를 계산할 때 쓴다 */
function nameLines(name: string, innerPt: number) {
  let lines = 1;
  let used = 0;
  for (const word of name.split(" ")) {
    const width = wordPt(word);
    const next = used ? used + wordPt(" ") + width : width;
    if (next <= innerPt) {
      used = next;
      continue;
    }
    if (used) lines++;
    lines += Math.max(Math.ceil(width / innerPt) - 1, 0);
    used = width % innerPt || innerPt;
  }
  return lines;
}

export function InheritanceHeirAllocationSection({ result, heirs }: Props) {
  if (!result.heirAllocationResult || heirs.length === 0) return null;
  const data = buildSummaryTable(result, heirs);

  const formatRow = (value: number | null, rowId: string): string => {
    if (rowId === "row-s5-burdenRatio") {
      // 이슈3: 미배부 = 빈칸 (대시 제거)
      return value != null ? value.toFixed(4) : "";
    }
    return fmt(value);
  };

  const longest = (values: (number | null)[]) => Math.max(...values.map((v) => fmt(v).length));
  const { perTable, labelPct, totalPct, heirPct } = heirColumnLayout(
    data.heirOrder.length,
    longest(data.rows.flatMap((r) => Object.values(r.perHeir))),
    longest(data.rows.map((r) => r.total)),
  );
  const labelWidth = `${labelPct}%`;
  const totalWidth = `${totalPct}%`;
  const heirColWidth = `${heirPct}%`;
  const tableHeirs = Array.from({ length: Math.max(Math.ceil(data.heirOrder.length / perTable), 1) }, (_, i) =>
    data.heirOrder.slice(i * perTable, (i + 1) * perTable),
  );
  const tableNo = (i: number) => (tableHeirs.length > 1 ? ` (${i + 1}/${tableHeirs.length})` : "");
  const notices = buildAllocationNotices(data, result.finalTax);
  const nameInnerPt = (heirPct / 100) * CONTENT_PT - CELL_PADDING_PT;
  const columnName = (id: string) => headerName(labelOf(id, heirs));
  const headerPt = Math.max(14, 4 + 9 * Math.max(...data.heirOrder.map((id) => nameLines(columnName(id), nameInnerPt)), 1));
  // 제목 아래에 안내문·열 머리·첫 행이 함께 들어갈 높이 — 모자라면 다음 쪽에서 시작한다
  const headRoom = 42 + 24 * (notices.length + (data.usedLegalShareFallback ? 1 : 0)) + headerPt;

  return (
    <View style={s.section}>
      {/* react-pdf는 앞 형제가 있는 요소만 minPresenceAhead로 다음 쪽에 넘긴다 */}
      <View />
      <CellText style={s.title} minPresenceAhead={headRoom}>{`상속인별 상속세부담액 집계${tableNo(0)}`}</CellText>

      {data.usedLegalShareFallback && (
        <CellText style={{ fontSize: 7, color: "#7c3aed", marginBottom: 3 }}>
          ⓘ 협의분할 미입력 항목은 법정상속분(민법 §1009) 자동 안분 — 영리법인·수유자(자연인) 제외
        </CellText>
      )}

      {notices.map((n) => (
        <CellText key={n.key} style={{ fontSize: 7, color: "#b45309", marginBottom: 3 }}>
          ⓘ {n.text}
        </CellText>
      ))}

      {tableHeirs.map((heirIds, i) => {
        const table = (
          <View style={s.table}>
            {/* 헤더 — 행마다 wrap={false}: 최소 높이(minHeight)가 있는 행이 쪽 경계에서 쪼개지면 react-pdf가 그 앞의 행들을 그리지 않는다 */}
            {/* 표는 쪽을 넘어 이어질 수 있어 열 머리를 fixed로 다시 그린다 */}
            <View style={[s.row, s.headerRow]} wrap={false} fixed>
              <CellText style={[s.cellLabel, { width: labelWidth }]}>구분</CellText>
              <CellText style={[s.cellNum, { width: totalWidth }]}>합계</CellText>
              {heirIds.map((id) => (
                <CellText
                  key={id}
                  style={[s.cellNum, { width: heirColWidth }]}
                  hyphenationCallback={breakName(nameInnerPt)}
                >
                  {columnName(id)}
                </CellText>
              ))}
            </View>

            {data.rows.map((row) => (
              <View
                key={row.rowId}
                wrap={false}
                style={[
                  s.row,
                  row.isHeaderGroup ? s.headerGroupRow : {},
                  row.isGroupHeader ? s.headerGroupRow : {},
                  row.isBoldFinal ? s.finalRow : {},
                ]}
              >
                <CellText
                  style={[
                    s.cellLabel,
                    { width: labelWidth },
                    row.isGroupChild ? { paddingLeft: 12 } : {},
                  ]}
                >
                  {row.rowNo ? `${row.rowNo} ${row.label}` : row.label}
                </CellText>
                <CellText style={[s.cellNum, { width: totalWidth }]}>
                  {formatRow(row.total, row.rowId)}
                </CellText>
                {heirIds.map((id) => (
                  <CellText
                    key={id}
                    style={[s.cellNum, { width: heirColWidth }]}
                  >
                    {formatRow(row.perHeir[id], row.rowId)}
                  </CellText>
                ))}
              </View>
            ))}
          </View>
        );
        // 첫 표는 View로 감싸지 않는다 — 열 머리가 쪽 맨 아래에 걸리면 react-pdf가 행을 그리지 않았다
        if (i === 0) return <Fragment key={i}>{table}</Fragment>;
        // 둘째 표도 첫 표처럼 흐른다 — 통째로 두면 표 전체가 다음 쪽으로 밀려 앞쪽이 거의 빈다.
        // 제목은 열 머리와 첫 행이 들어갈 자리가 없으면 함께 넘긴다.
        return (
          <Fragment key={i}>
            <CellText style={[s.title, { marginTop: 8 }]} minPresenceAhead={42 + headerPt}>
              {`상속인별 상속세부담액 집계${tableNo(i)}`}
            </CellText>
            {table}
          </Fragment>
        );
      })}

      <CellText style={s.footer}>
        산출 근거: {INH.TAXPAYER_SHARE}{data.hasCorporate ? "·②" : ""}·§27·§28 · {INH.TAXPAYER_SHARE_RATIO} · 집행기준 19-17-1
      </CellText>
    </View>
  );
}
