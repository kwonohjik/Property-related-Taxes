"use client";

/**
 * GiftFilingForm10PdfDocument — 증여세 별지 제10호서식 react-pdf Document.
 *
 * "증여세과세표준신고 및 자진납부계산서 (기본세율 적용 증여재산 신고용)"
 * 단일 출처: 화면(`GiftTaxFilingFormTable`)과 동일 `result.besshi10Rows`(FilingFormRow[]) 소비.
 *   계산값(좌 ⑰~㊴ · 우 ㊵~(53) — 현행 <개정 2026. 3. 20.> 칸 번호)은 엔진 산출 → dual-truth 0. 폰트 per-glyph fallback.
 * CalcRow 렌더러는 별지9호(InheritanceFilingForm9PdfDocument)와 동일 패턴 (데이터는 단일).
 *
 * 설계: docs/02-design/features/selective-print-6tax.ui.design.md §4
 */

import React from "react";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { Document, Page, View, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s } from "./besshi-pdf-styles";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import { besshi10FormEditionLabel } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";

registerFonts();

const FF10_TITLE = "증여세과세표준신고 및 자진납부계산서";
/** 판본은 행 배열에서 판별 — 이력에 저장된 옛 결과(구 번호)는 구 판본으로 적는다 (RO2612 pdf-besshi-gift-stock-03) */
function ff10Subtitle(rows: FilingFormRow[]): string {
  return `[별지 제10호서식] <${besshi10FormEditionLabel(rows)}> 기본세율 적용 증여재산 신고용 — 상속세 및 증여세법 시행규칙`;
}

function fmtAmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

function CalcRow({ row }: { row: FilingFormRow }) {
  if (row.display === "header") {
    return (
      <View style={[s.tableRow, s.groupRow]}>
        <Text style={{ flex: 1, padding: 3, fontSize: 8, textAlign: "center", fontWeight: 700 }}>
          {row.label}
        </Text>
      </View>
    );
  }
  const amtText =
    row.display === "rate"
      ? row.formula ?? ""
      : row.display === "dash"
        ? "—"
        : fmtAmt(row.amount);
  const label =
    row.formula && row.display !== "rate" ? `${row.label} (${row.formula})` : row.label;
  return (
    <View style={s.tableRow}>
      <Text style={s.cellNum}>{row.number}</Text>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.cellAmount}>{amtText}</Text>
    </View>
  );
}

/**
 * 별지10호 단일 Page — 통합 결과 PDF(ResultPdfDocument)에서 재사용 가능하도록 분리.
 * (Document 중첩 불가 → Page 단위로 추출)
 */
export function FilingForm10PdfPage({
  rows,
  caseLabel,
  children,
}: {
  rows: FilingFormRow[];
  /** 동시증여 추가 건 머리 — 「동시증여 건 1 — …」(화면 건 헤더와 같은 문구). 건 0은 넘기지 않는다 */
  caseLabel?: string;
  /** 표·계산 상세 주석 아래 덧붙일 내용 — 동시증여 마지막 건 쪽의 수증자 합계 */
  children?: React.ReactNode;
}) {
  const leftRows = rows.filter((r) => r.column === "left");
  const rightRows = rows.filter((r) => r.column === "right");
  return (
    <Page size="A4" style={s.page}>
      {caseLabel && <Text style={s.sectionTitle}>{caseLabel}</Text>}
      <Text style={s.subtitle}>{ff10Subtitle(rows)}</Text>
      <Text style={s.title}>{FF10_TITLE}</Text>

      {/* 세액 계산 (좌 ⑰~㊴ → 우 ㊵~(53) 순차) */}
      <Text style={s.sectionTitle}>세액 계산</Text>
      <View style={s.tableHeader}>
        <Text style={s.cellNum}>번호</Text>
        <Text style={s.cellLabel}>구분</Text>
        <Text style={s.cellAmount}>금액</Text>
      </View>
      {leftRows.map((r, i) => (
        <CalcRow key={`l-${i}`} row={r} />
      ))}
      {rightRows.map((r, i) => (
        <CalcRow key={`r-${i}`} row={r} />
      ))}

      {/* 서식 밖 설명(행 note) — 신고서 표 아래 「계산 상세 주석」(2026-12-18 · 신고서 양식은 항목명·금액만) */}
      {besshiNoteLines(rows).length > 0 && (
        <View style={{ marginTop: 6 }}>
          <Text style={s.sectionTitle}>계산 상세 주석</Text>
          {besshiNoteLines(rows).map((line) => (
            <Text key={line} style={{ fontSize: 7, marginBottom: 2 }}>{`※ ${line}`}</Text>
          ))}
        </View>
      )}
      {children}

      <Text style={s.footer}>
        ※ 식별정보(성명·주민등록번호·주소)·납부방법 금액은 자동 산출되지 않습니다 — 인쇄 후 수기 작성.
      </Text>
    </Page>
  );
}

export function GiftFilingForm10PdfDocument({ rows }: { rows: FilingFormRow[] }) {
  return (
    <Document>
      <FilingForm10PdfPage rows={rows} />
    </Document>
  );
}
