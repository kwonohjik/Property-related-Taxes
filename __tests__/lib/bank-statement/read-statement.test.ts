import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { readStatementFile } from "@/lib/bank-statement/read-file";
import { detectColumns } from "@/lib/bank-statement/detect-columns";
import { buildTransactions, mergeStatements } from "@/lib/bank-statement/build-transactions";
import { pdfGrid, type PdfTextFragment } from "@/lib/bank-statement/pdf-grid";
import { parseAmountCell, parseDateCell } from "@/lib/bank-statement/cell-parse";
import type { ParsedStatement } from "@/lib/bank-statement/types";
import { TEXTBOOK_ROWS } from "./textbook-table.fixture";

const M = 1_000_000;
const parse = (rows: string[][], source = "통장"): ParsedStatement => {
  const map = detectColumns(rows);
  if (!map) throw new Error("머리행을 찾지 못함");
  return buildTransactions({ key: source, source, rows }, map);
};
const xlsxFile = (rows: unknown[][], name = "통장.xlsx", bookType: XLSX.BookType = "xlsx") => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { cellDates: false }), "거래내역");
  return new File([XLSX.write(book, { type: "array", bookType }) as ArrayBuffer], name);
};
const readAll = async (file: File) => mergeStatements((await readStatementFile(file)).map((t) => parse(t.rows, t.source)));

function expectTextbook(p: ParsedStatement) {
  expect(p.accounts.map((a) => a.name)).toEqual(["A 통장", "B 통장"]);
  const of = (name: string) => p.transactions.filter((t) => t.account === name);
  const sum = (name: string, k: "deposit" | "withdrawal") => of(name).reduce((s, t) => s + t[k], 0) / M;
  expect([sum("A 통장", "deposit"), sum("A 통장", "withdrawal")]).toEqual([1470, 1770]);
  expect([sum("B 통장", "deposit"), sum("B 통장", "withdrawal")]).toEqual([900, 1470]);
  expect(p.accounts.flatMap((a) => a.balanceMismatches)).toEqual([]);
  expect(p.unreadable).toEqual([]);
}

describe("거래내역 파일 읽기", () => {
  it("[BS-1] 교재 표(A·B 통장 나란히 · 단위 백만원) — 엑셀 xlsx·xls", async () => {
    expectTextbook(await readAll(xlsxFile(TEXTBOOK_ROWS)));
    expectTextbook(await readAll(xlsxFile(TEXTBOOK_ROWS, "통장.xls", "biff8")));
  });

  it("[BS-2] 교재 표 — CSV UTF-8 · EUC-KR", async () => {
    const csv = TEXTBOOK_ROWS.map((r) => r.map((c) => `"${c}"`).join(",")).join("\r\n");
    expectTextbook(await readAll(new File([csv], "통장.csv")));
    // 거래일자,적요,출금액,입금액,잔액 / 급여 1,000 / 이체 400 — CP949로 저장한 바이트
    const euckr = Buffer.from("sMW3ocDPwNoswPu/5CzD4rHdvtcswNSx3b7XLMDcvtcNCjIwMjItMDQtMDEssd6/qSwwLCIxLDAwMCIsIjEsMDAwIg0KMjAyMi0wNC0wMizAzMO8LDQwMCwwLDYwMA0K", "base64");
    const p = await readAll(new File([new Uint8Array(euckr)], "은행.csv"));
    expect(p.transactions.map((t) => [t.memo, t.deposit, t.withdrawal])).toEqual([["급여", 1000, 0], ["이체", 0, 400]]);
  });

  it("[BS-3] 교재 표 — PDF 글자 좌표(날짜 머리글이 두 줄, 「잔 액」 띄어쓰기)", () => {
    const X = [60, 160, 240, 320, 400, 480, 560, 640];
    const frags: PdfTextFragment[] = TEXTBOOK_ROWS.flatMap((row, r) =>
      row.flatMap((text, c) => {
        if (!text) return [];
        // 「일자」는 머리행보다 반 줄 아래, 「A 통장」은 세 칸 가운데
        const y = 700 - r * 20 - (text === "일자" ? 8 : 0);
        const cx = X[c] + (/통장$/.test(text) ? 80 : 0);
        const parts = text === "잔  액" ? [["잔", cx - 14], ["액", cx + 14]] : [[text, cx]];
        return parts.map(([t, x]) => {
          const width = String(t).length * 6;
          return { text: String(t), x: Number(x) - width / 2, y, width, height: 10 };
        });
      }),
    );
    expectTextbook(parse(pdfGrid([frags])));
  });

  it("[BS-4] 은행 엑셀 — 날짜 서식 칸·최근 거래가 위 · 잔액 검산", async () => {
    const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
    const sheet = XLSX.utils.aoa_to_sheet([
      ["계좌번호", "123-456"],
      ["거래일시", "적요", "찾으신금액(원)", "맡기신금액(원)", "거래후잔액(원)", "거래점"],
      [serial(2022, 5, 3), "이체", 300000, 0, 700000, "본점"],
      [serial(2022, 4, 1), "급여", 0, 1000000, 1000000, "본점"],
    ]);
    for (const a of ["A3", "A4"]) sheet[a].z = "m/d/yy";
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "S");
    const p = await readAll(new File([XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer], "국민.xlsx"));
    expect(p.transactions.map((t) => [t.date, t.deposit, t.withdrawal, t.memo])).toEqual([
      ["2022-04-01", 1000000, 0, "급여"],
      ["2022-05-03", 0, 300000, "이체"],
    ]);
    expect(p.accounts[0]).toMatchObject({ name: "국민", hasBalance: true, balanceMismatches: [] });
  });

  it("[BS-5] HTML로 저장된 .xls", async () => {
    const html = `<html><body><table><tr><th>거래일자</th><th>출금액</th><th>입금액</th><th>잔액</th></tr>
      <tr><td>2022-04-01</td><td>0</td><td>1,000</td><td>1,000</td></tr><tr><td>2022-04-02</td><td>400</td><td>0</td><td>600</td></tr></table></body></html>`;
    const p = await readAll(new File([html], "내역.xls"));
    expect(p.transactions.map((t) => [t.date, t.deposit, t.withdrawal])).toEqual([["2022-04-01", 1000, 0], ["2022-04-02", 0, 400]]);
  });

  it("[BS-6] 금액+구분 열 · 부호 있는 금액 열", () => {
    const typed = parse([["거래일", "구분", "금액"], ["2022-04-01", "입금", "1,000"], ["2022-04-02", "출금", "400"], ["2022-04-03", "출금취소", "400"]]);
    expect(typed.transactions.map((t) => [t.deposit, t.withdrawal])).toEqual([[1000, 0], [0, 400]]);
    expect(typed.unreadable).toHaveLength(1); // 취소 거래는 짐작하지 않고 드러낸다
    const signed = parse([["거래일시", "거래금액", "적요"], ["2022.04.01 10:20:30", "1,000", ""], ["2022.04.02 09:00:00", "-400", ""]]);
    expect(signed.transactions.map((t) => [t.time, t.deposit, t.withdrawal])).toEqual([["10:20:30", 1000, 0], ["09:00:00", 0, 400]]);
    // 구분도 부호도 없으면 입금·출금을 알 수 없다 → 자동으로 읽지 않는다
    expect(detectColumns([["거래일", "금액"], ["2022-04-01", "1,000"]])).toBeNull();
  });

  it("[BS-7] 위탁자계좌 — 주식매수는 인출, 주식매도는 예입 (재산세과-603)", () => {
    const p = parse([
      ["(단위 : 천원)", "", "", "", "", ""],
      ["년월일", "입금", "주식매도", "주식매수", "출금", "잔액"],
      ["2010-01-01", "300,000", "", "", "", "300,000"],
      ["2010-01-10", "", "", "200,000", "", "100,000"],
      ["2010-04-20", "", "350,000", "", "", "450,000"],
      ["2010-04-26", "", "", "", "400,000", "50,000"],
      ["2010-05-25", "", "", "", "", "50,000"],
    ]);
    expect(p.transactions.map((t) => [t.deposit / M, t.withdrawal / M])).toEqual([[300, 0], [0, 200], [350, 0], [0, 400]]);
    expect(p.accounts[0].balanceMismatches).toEqual([]);
  });

  it("[BS-8] 조용한 오독 방지 — 잔액 불일치·읽지 못한 금액·날짜 없는 행을 돌려준다", () => {
    const p = parse([
      ["거래일자", "출금액", "입금액", "잔액"],
      ["2022-04-01", "", "1,000", "1,000"],
      ["2022-04-02", "400", "", "500"],
      ["2022-04-03", "1o0", "", "400"],
      ["", "100", "", "300"],
      ["합계", "500", "1,000", ""],
    ]);
    expect(p.accounts[0].balanceMismatches).toEqual([{ date: "2022-04-02", expected: 600, actual: 500 }]);
    expect(p.unreadable.map((u) => [u.row, u.reason])).toEqual([[4, "금액을 숫자로 읽지 못함"], [5, "날짜를 읽지 못함"]]);
  });

  it("[BS-10] 칸 읽기 — 날짜 표기·없는 날짜·단위 곱셈", () => {
    expect(["2022.4.1.", "2022-04-01 09:05", "20220401", "22/04/01", "2022년 4월 1일", "2022.04.01(금)"].map((s) => parseDateCell(s)?.date)).toEqual(Array(6).fill("2022-04-01"));
    expect(parseDateCell("2022-02-30")).toBeNull();
    expect(parseDateCell("123-456-789")).toBeNull();
    expect(parseAmountCell("12.5", M)).toBe(12_500_000);
    expect(parseAmountCell("8.045", 1000)).toBe(8045);
    expect(parseAmountCell("1.5", 1)).toBeNull();
    expect(parseAmountCell("", 1)).toBe(0);
  });
});
