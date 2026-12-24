/** 엑셀(xlsx·xls)·CSV·HTML로 저장된 xls → 문자 격자. 날짜 칸은 서식이 아니라 값으로 읽는다(표시 서식이 「4/1/22」여도 연·월·일이 섞이지 않게). */
import type { CellObject, WorkBook, WorkSheet } from "xlsx";
import type { StatementTable } from "./types";

type Xlsx = typeof import("xlsx");

const pad = (n: number) => String(n).padStart(2, "0");

/** 은행 CSV는 UTF-8 또는 EUC-KR(CP949) */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}

function isBinaryWorkbook(b: Uint8Array): boolean {
  const zip = b[0] === 0x50 && b[1] === 0x4b;
  const ole = b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  return zip || ole;
}

function cellText(xlsx: Xlsx, cell: CellObject | undefined, date1904: boolean): string {
  if (!cell || cell.v === undefined || cell.v === null || cell.t === "e") return "";
  if (cell.t === "n" && cell.z && xlsx.SSF.is_date(String(cell.z))) {
    const d = xlsx.SSF.parse_date_code(Number(cell.v), { date1904 });
    if (!d) return "";
    const time = d.H || d.M || d.S ? ` ${pad(d.H)}:${pad(d.M)}:${pad(Math.floor(d.S))}` : "";
    return d.y < 1950 ? time.trim() : `${d.y}-${pad(d.m)}-${pad(d.d)}${time}`;
  }
  return String(cell.v);
}

function sheetRows(xlsx: Xlsx, sheet: WorkSheet, date1904: boolean): string[][] {
  if (!sheet["!ref"]) return [];
  const range = xlsx.utils.decode_range(sheet["!ref"]);
  const rows: string[][] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) row.push(cellText(xlsx, sheet[xlsx.utils.encode_cell({ r, c })], date1904));
    rows.push(row);
  }
  return rows;
}

export async function readSpreadsheet(bytes: Uint8Array, source: string): Promise<Omit<StatementTable, "key">[]> {
  const xlsx = await import("xlsx");
  let book: WorkBook;
  try {
    book = isBinaryWorkbook(bytes)
      ? xlsx.read(bytes, { type: "array", cellNF: true })
      : xlsx.read(decodeText(bytes), { type: "string", raw: true });
  } catch (e) {
    if (/password|encrypt/i.test(String(e))) {
      throw new Error("비밀번호가 걸린 엑셀 파일입니다. 엑셀에서 비밀번호를 풀어 다시 저장한 뒤 올려 주세요.");
    }
    throw new Error("엑셀·CSV 파일을 열지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.");
  }
  const date1904 = !!book.Workbook?.WBProps?.date1904;
  const tables = book.SheetNames.map((name) => ({ name, rows: sheetRows(xlsx, book.Sheets[name], date1904) })).filter((t) =>
    t.rows.some((r) => r.some((c) => c !== "")),
  );
  return tables.map((t) => ({ source: tables.length > 1 ? `${source} · ${t.name}` : source, rows: t.rows }));
}
