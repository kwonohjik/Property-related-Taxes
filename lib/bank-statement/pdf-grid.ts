/**
 * PDF 글자 조각(좌표 포함) → 문자 격자. PDF에는 표 구조가 없어 머리행의 가로 위치를 열로 삼고,
 * 아래 줄의 글자를 가장 가까운 열에 넣는다. 열을 잘못 고르면 금액 칸에 다른 글자가 섞여 「읽지 못한 행」으로 드러난다.
 */
import { parseDateCell, parseTimeCell } from "./cell-parse";
import { isHeader, normalizeHeader, roleOf } from "./detect-columns";

export interface PdfTextFragment {
  text: string;
  x: number;
  /** 아래에서 위로 커지는 PDF 좌표 */
  y: number;
  width: number;
  height: number;
}

interface Line {
  y: number;
  h: number;
  segments: Segment[];
}

interface Segment {
  text: string;
  x0: number;
  x1: number;
}

function toLines(fragments: PdfTextFragment[]): Line[] {
  const sorted = fragments.filter((f) => f.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; items: PdfTextFragment[] }[] = [];
  for (const f of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - f.y) <= Math.max(line.h, f.height) * 0.5) line.items.push(f);
    else lines.push({ y: f.y, h: f.height, items: [f] });
  }
  return lines.map(({ y, h, items }) => {
    const segments: Segment[] = [];
    for (const f of items.sort((a, b) => a.x - b.x)) {
      const prev = segments.at(-1);
      const gap = prev ? f.x - prev.x1 : Infinity;
      if (prev && gap <= f.height * 0.35) {
        prev.text += (gap > f.height * 0.15 ? " " : "") + f.text;
        prev.x1 = f.x + f.width;
      } else segments.push({ text: f.text, x0: f.x, x1: f.x + f.width });
    }
    return { y, h, segments };
  });
}

/** 「잔   액」처럼 한 글자씩 떨어진 머리글을 붙인다 */
function joinSpacedHeader(line: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of line) {
    const prev = out.at(-1);
    if (prev && /^[가-힣]$/.test(s.text.trim()) && /^[가-힣](\s*[가-힣])?$/.test(prev.text.trim()) && !roleOf(prev.text)) {
      prev.text += s.text.trim();
      prev.x1 = s.x1;
    } else out.push({ ...s });
  }
  return out;
}

const isHeaderLine = (line: Segment[]) => isHeader(line.map((s) => roleOf(s.text)));
const isDataLine = (line: Segment[]) => line.some((s) => parseDateCell(s.text) !== null || /^[-\d,.]*\d{3}$/.test(s.text.trim()));

/**
 * 「거래후 / 잔액」처럼 위아래로 갈라진 머리글을 머리행에 붙인다. 붙이지 않으면 그 열이 없는 것이 되어 잔액 숫자가 옆의 입금 열로 들어간다.
 * 머리행의 열과 가로로 겹치는 글자는 통장 이름(「A 통장」)이라 그대로 둔다.
 */
function withSplitHeaders(header: Segment[], neighbors: Segment[][]): Segment[] {
  const extra: Segment[] = [];
  for (const s of neighbors.flat()) {
    if (header.some((h) => h.x0 < s.x1 && s.x0 < h.x1)) continue;
    const joined = extra.find((e) => e.x0 < s.x1 && s.x0 < e.x1);
    if (joined) Object.assign(joined, { text: joined.text + s.text, x0: Math.min(joined.x0, s.x0), x1: Math.max(joined.x1, s.x1) });
    else extra.push({ ...s });
  }
  return [...header, ...extra.filter((e) => roleOf(e.text))].sort((a, b) => a.x0 - b.x0);
}

function nearestColumn(columns: Segment[], s: Segment): number {
  let best = 0;
  let bestDistance = Infinity;
  columns.forEach((c, i) => {
    const gap = Math.max(0, c.x0 - s.x1, s.x0 - c.x1);
    const distance = gap > 0 ? gap + 1000 : Math.abs((c.x0 + c.x1) / 2 - (s.x0 + s.x1) / 2);
    if (distance < bestDistance) [best, bestDistance] = [i, distance];
  });
  return best;
}

export function pdfGrid(pages: PdfTextFragment[][]): string[][] {
  const rows: string[][] = [];
  let columns: Segment[] | null = null;
  const put = (line: Segment[], cols: Segment[], leadingDate: boolean): string[] => {
    const row: string[] = Array(cols.length + 1).fill("");
    let rest = line;
    // 0번 열 = 날짜. 날짜 머리글이 두 줄로 나뉘어 머리행에 없는 표도 있어 줄 맨 앞의 날짜로 정한다
    if (leadingDate && line[0] && parseDateCell(line[0].text)) {
      row[0] = line[0].text.trim();
      rest = line.slice(1);
      if (rest[0] && parseTimeCell(rest[0].text)) {
        row[0] += ` ${rest[0].text.trim()}`;
        rest = rest.slice(1);
      }
    }
    for (const s of rest) {
      // 머리행 윗줄에서 첫 열보다 왼쪽에 있는 글자는 날짜 머리글의 윗부분(「입출금」/「일자」)이라 통장 이름이 아니다
      const c = !leadingDate && s.x1 < cols[0].x0 ? 0 : nearestColumn(cols, s) + 1;
      row[c] = row[c] ? `${row[c]} ${s.text.trim()}` : s.text.trim();
    }
    return row;
  };
  let signature = "";
  for (const page of pages) {
    const lines = toLines(page);
    for (let i = 0; i < lines.length; i++) {
      const joined = joinSpacedHeader(lines[i].segments);
      if (!isHeaderLine(joined)) {
        rows.push(columns ? put(lines[i].segments, columns, true) : [lines[i].segments.map((s) => s.text).join(" ")]);
        continue;
      }
      const near = (l: Line | undefined) => (l && Math.abs(l.y - lines[i].y) <= l.h * 3 && !isDataLine(l.segments) ? joinSpacedHeader(l.segments) : []);
      const above = near(lines[i - 1]);
      const header = withSplitHeaders(joined, [above, near(lines[i + 1])]);
      const headerColumns = header.filter((s) => roleOf(s.text) !== "date" && roleOf(s.text) !== "time");
      columns = headerColumns;
      // 쪽마다 되풀이되는 같은 머리행은 열 위치만 새로 잡는다. 머리글이 달라지면 다른 표라 머리행을 다시 적는다(→ splitSections)
      const next = headerColumns.map((c) => normalizeHeader(c.text)).join("|");
      if (next !== signature) {
        if (above.length > 0) rows.push(put(above, headerColumns, false));
        // 단위 표기 「(천원)」은 남긴다
        rows.push(["거래일자", ...headerColumns.map((c) => c.text.replace(/\s+/g, ""))]);
      }
      signature = next;
    }
  }
  return rows;
}
