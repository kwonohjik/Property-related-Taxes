/** 올린 파일 하나를 표로 읽는다 — 형식은 확장자가 아니라 내용으로 정한다 */
import { splitSections } from "./detect-columns";
import type { StatementTable } from "./types";

export const STATEMENT_ACCEPT = ".xlsx,.xls,.csv,.txt,.pdf";
export const STATEMENT_MAX_BYTES = 20 * 1024 * 1024;

let nextKey = 0;

export const withKey = (t: Omit<StatementTable, "key">): StatementTable => ({ ...t, key: `f${++nextKey}` });

export async function readStatementFile(file: File): Promise<StatementTable[]> {
  if (file.size > STATEMENT_MAX_BYTES) throw new Error("파일이 20MB를 넘습니다.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const source = file.name.replace(/\.[^.]+$/, "");
  const isPdf = String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
  const tables = isPdf
    ? await (await import("./read-pdf")).readPdf(bytes, source)
    : await (await import("./read-spreadsheet")).readSpreadsheet(bytes, source);
  if (tables.length === 0) throw new Error("파일에 내용이 없습니다.");
  return tables.flatMap(splitSections).map(withKey);
}
