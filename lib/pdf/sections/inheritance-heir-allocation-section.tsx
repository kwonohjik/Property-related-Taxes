/**
 * react-pdf 섹션 — 상속인별 상속세부담액 집계 표 (이미지 8)
 *
 * UI Design: docs/02-design/features/heir-allocation-summary-table.ui.design.md
 * 화면 컴포넌트와 동일 `buildSummaryTable` 헬퍼 재사용 (단일 진실).
 */

import React, { type ComponentProps } from "react";
import { Text, View, StyleSheet } from "@react-pdf/renderer";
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
    fontSize: 7,
    textAlign: "left",
  },
  cellNum: {
    flexGrow: 0,
    flexShrink: 0,
    paddingLeft: 4,
    paddingRight: 4,
    paddingTop: 2,
    paddingBottom: 2,
    fontSize: 7,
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
 * 낱말 하나가 칸보다 넓으면 여전히 그 안에서 나뉜다.
 */
export const NO_MID_WORD_BREAK = { hyphenationPenalty: 10000 };

function CellText(props: ComponentProps<typeof Text>) {
  return <Text {...NO_MID_WORD_BREAK} {...props} />;
}

const LABEL_WIDTH = "32%"; // 좌측 라벨열
const TOTAL_WIDTH = "11%"; // 합계
// 나머지 = 57%를 heirOrder 갯수로 분할

export function InheritanceHeirAllocationSection({ result, heirs }: Props) {
  if (!result.heirAllocationResult || heirs.length === 0) return null;
  const data = buildSummaryTable(result, heirs);
  const heirColWidth = `${57 / Math.max(data.heirOrder.length, 1)}%`;

  const formatRow = (value: number | null, rowId: string): string => {
    if (rowId === "row-s5-burdenRatio") {
      // 이슈3: 미배부 = 빈칸 (대시 제거)
      return value != null ? value.toFixed(4) : "";
    }
    return fmt(value);
  };

  return (
    <View style={s.section}>
      <CellText style={s.title}>상속인별 상속세부담액 집계</CellText>

      {data.usedLegalShareFallback && (
        <CellText style={{ fontSize: 7, color: "#7c3aed", marginBottom: 3 }}>
          ⓘ 협의분할 미입력 항목은 법정상속분(민법 §1009) 자동 안분 — 영리법인·수유자(자연인) 제외
        </CellText>
      )}

      {buildAllocationNotices(data, result.finalTax).map((n) => (
        <CellText key={n.key} style={{ fontSize: 7, color: "#b45309", marginBottom: 3 }}>
          ⓘ {n.text}
        </CellText>
      ))}

      <View style={s.table}>
        {/* 헤더 — 행마다 wrap={false}: 최소 높이(minHeight)가 있는 행이 쪽 경계에서 쪼개지면 react-pdf가 그 앞의 행들을 그리지 않는다 */}
        <View style={[s.row, s.headerRow]} wrap={false}>
          <CellText style={[s.cellLabel, { width: LABEL_WIDTH }]}>구분</CellText>
          <CellText style={[s.cellNum, { width: TOTAL_WIDTH }]}>합계</CellText>
          {data.heirOrder.map((id) => (
            <CellText
              key={id}
              style={[s.cellNum, { width: heirColWidth }]}
            >
              {labelOf(id, heirs)}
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
                { width: LABEL_WIDTH },
                row.isGroupChild ? { paddingLeft: 12 } : {},
              ]}
            >
              {row.rowNo ? `${row.rowNo} ${row.label}` : row.label}
            </CellText>
            <CellText style={[s.cellNum, { width: TOTAL_WIDTH }]}>
              {formatRow(row.total, row.rowId)}
            </CellText>
            {data.heirOrder.map((id) => (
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

      <CellText style={s.footer}>
        산출 근거: {INH.TAXPAYER_SHARE}{data.hasCorporate ? "·②" : ""}·§27·§28 · {INH.TAXPAYER_SHARE_RATIO} · 집행기준 19-17-1
      </CellText>
    </View>
  );
}
