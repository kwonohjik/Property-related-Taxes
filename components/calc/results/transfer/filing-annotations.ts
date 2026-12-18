/**
 * 신고서 항목 주석 — 신고서 양식 격자에서 뺀 칸 주석을 「항목 — 주석」 목록으로 모은다.
 *
 * 신고서 양식에는 항목명과 값만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md`).
 * 행 빌더(`buildRows`·`buildAggregateRows`)는 주석 문구를 종전대로 만들고, 격자(`FilingFormGrid`)는 그리지 않는다.
 * 이 목록을 상세명세서 마지막 그룹 「신고서 항목 주석」이 싣는다.
 *
 * `inStatement` — 상세명세서 본문에 같은 문장이 이미 있는 주석(`RowDef.notesInStatement`). 화면 그룹에는 다시 싣지 않는다.
 */
import type { Column, RowDef } from "./FilingFormTableTypes";
import { buildRows, deriveColumns, type FilingFormTableProps } from "./FilingFormTableHelpers";

export interface FilingAnnotation {
  /** 「필요경비」 · 「취득가액 — 토지」처럼 읽히는 항목 이름 */
  item: string;
  text: string;
  inStatement: boolean;
}

export function collectFilingAnnotations(columns: Column[], rows: RowDef[]): FilingAnnotation[] {
  const out: FilingAnnotation[] = [];
  const multiColumn = columns.length > 1;
  for (const row of rows) {
    const label = row.label.trim();
    for (const col of columns) {
      const item = multiColumn ? `${label} — ${col.label}` : label;
      const rose = row.roseNotes?.[col.key];
      if (rose) out.push({ item, text: rose, inStatement: row.notesInStatement?.roseNotes?.includes(col.key) === true });
      const gray = row.notes?.[col.key];
      if (gray) out.push({ item, text: gray, inStatement: row.notesInStatement?.notes === true });
    }
  }
  return out;
}

/** `FilingFormTable`과 같은 props로 같은 행을 만들어 주석만 꺼낸다. */
export function filingFormAnnotations(props: FilingFormTableProps): FilingAnnotation[] {
  const { result, aggregate, redevSubject, redevSettlementDirection } = props;
  const { columns, mode } = deriveColumns(result, aggregate, redevSubject, redevSettlementDirection);
  const rows = buildRows(
    result,
    mode,
    props.formData,
    props.asset,
    props.transferPriceOverride,
    props.acquisitionDateLabel,
    props.acquisitionDateOverride,
    aggregate,
  );
  return collectFilingAnnotations(columns, rows);
}
