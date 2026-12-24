/** 금액이 조용히 틀리는 경로 — 갭 검사(2026-12-24) B1~B11 재현 */
import { describe, it, expect } from "vitest";
import { computePassbookWithdrawal, type PassbookTransaction } from "@/lib/tax-engine/passbook-withdrawal";
import { evaluatePresumedItem } from "@/lib/tax-engine/presumed-inheritance";
import { buildTransactions, mergeStatements } from "@/lib/bank-statement/build-transactions";
import { detectColumns, mapFromRoles, rolesFromMap, splitSections } from "@/lib/bank-statement/detect-columns";
import { parseAmountCell } from "@/lib/bank-statement/cell-parse";
import { pdfGrid, type PdfTextFragment } from "@/lib/bank-statement/pdf-grid";
import type { ParsedStatement } from "@/lib/bank-statement/types";
import { TEXTBOOK_ROWS } from "./textbook-table.fixture";

const M = 1_000_000;
const DEATH = "2023-04-01";
let n = 0;
const parse = (rows: string[][], source = `통장${++n}`): ParsedStatement =>
  mergeStatements(
    splitSections({ source, rows }).map((s, i) => {
      const table = { ...s, key: `k${++n}-${i}` };
      return buildTransactions(table, detectColumns(table.rows, table.defaultUnit)!);
    }),
  );
const flows = (p: ParsedStatement) => p.transactions.map((t) => [t.date, t.deposit, t.withdrawal]);
const tx = (account: string, deposit: number, withdrawal: number): PassbookTransaction => ({
  id: `t${++n}`, account, accountId: account, date: "2022-06-01", deposit: deposit * M, withdrawal: withdrawal * M,
});

describe("조용한 오독 방지", () => {
  it("[SM-1] 같은 날 A 입금 → A 출금 → B 입금 → B 출금(시각 없음) — 서로가 서로의 근거가 되지 않는다", () => {
    const chain = [tx("A", 1000, 0), tx("A", 0, 1000), tx("B", 1000, 0), tx("B", 0, 1000)];
    for (const list of [chain, [chain[2], chain[3], chain[0], chain[1]]]) {
      expect(computePassbookWithdrawal(list, DEATH).amountWithin1Y).toBe(1000 * M);
    }
  });

  it("[SM-2] PDF 머리글이 위아래로 갈라진 「거래후/잔액」 — 잔액을 입금으로 읽지 않는다", () => {
    const f = (text: string, cx: number, y: number): PdfTextFragment => ({ text, x: cx - text.length * 3, y, width: text.length * 6, height: 10 });
    const p = parse(
      pdfGrid([[
        f("거래후", 400, 708), f("거래일자", 60, 700), f("출금액", 200, 700), f("입금액", 300, 700), f("잔액", 400, 692),
        f("2022-04-01", 60, 670), f("300,000", 305, 670), f("1,200,000", 395, 670),
        f("2022-04-02", 60, 650), f("100,000", 205, 650), f("1,100,000", 395, 650),
      ]]),
    );
    expect(flows(p)).toEqual([["2022-04-01", 300000, 0], ["2022-04-02", 0, 100000]]);
    expect(p.accounts[0]).toMatchObject({ hasBalance: true, balanceMismatches: [] });
    expect(parseAmountCell("300,000 1,200,000", 1)).toBeNull(); // 두 숫자가 한 칸에 섞이면 붙여 읽지 않는다
  });

  it("[SM-3] 단위 — 머리글 괄호 「출금액(천원)」 · 열을 다시 지정할 때도 표의 단위를 이어받는다", () => {
    const p = parse([["거래일자", "출금액(천원)", "입금액(천원)"], ["2022-04-01", "500", ""]]);
    expect(p.transactions[0].withdrawal).toBe(500_000);
    const map = detectColumns(TEXTBOOK_ROWS)!;
    expect(map.unit).toBe(M);
    // 자동으로 읽은 열을 그대로 다시 지정해도 통장이 합쳐지지 않는다 (SM-3·B11)
    const again = mapFromRoles(rolesFromMap(map, 8), map.unit)!;
    expect(again.accounts.map((a) => [a.depositCols, a.withdrawalCols, a.balanceCol])).toEqual([[[1], [2], 3], [[4], [5], 6]]);
  });

  it("[SM-4] 구분 열의 「이자」도 별도 조성 — 5억 임계가 꺼지지 않는다", () => {
    const p = parse([["거래일", "구분", "금액", "적요"], ["2021-08-01", "출금", "500,000,000", ""], ["2021-12-31", "이자", "10,000,000", ""]]);
    const r = computePassbookWithdrawal(p.transactions, DEATH);
    const item = { id: "p", category: "deposit" as const, amountWithin1Y: r.amountWithin1Y, amountWithin2Y: r.amountWithin2Y, verifiedUseAmount: 0 };
    expect(evaluatePresumedItem(item, DEATH).addedAmount).toBe(400 * M);
  });

  it("[SM-5] 겹치는 파일 — 같은 통장이면 적요가 달라도 한 번만, 우연히 같은 한 건이면 빼지 않고 알린다", () => {
    const head = ["거래일자", "적요", "출금액", "입금액", "잔액"];
    const a = parse([head, ["2022-05-01", "이체", "100", "", "900"], ["2022-06-01", "ATM", "200", "", "700"]], "a");
    const b = parse([head, ["2022-05-01", "인터넷이체", "100", "", "900"], ["2022-06-01", "", "200", "", "700"], ["2022-07-01", "", "300", "", "400"]], "b");
    const same = mergeStatements([a, b]);
    expect([same.transactions.length, same.duplicates[0]]).toEqual([3, { accounts: ["a", "b"], count: 2, removed: true, firstDate: "2022-05-01" }]);
    const closing = (name: string) => parse([head, ["2022-05-01", "해지", "100,000,000", "", "0"]], name);
    const two = mergeStatements([closing("정기예금1"), closing("정기예금2")]);
    expect([two.transactions.length, two.duplicates[0].removed]).toEqual([2, false]);
    // 잔액 열이 없는 파일을 두 번 올리면 빼지는 못해도 알린다
    const noBalance = () => parse([["거래일자", "출금액", "입금액"], ["2022-05-01", "100", ""], ["2022-06-01", "200", ""]]);
    expect(mergeStatements([noBalance(), noBalance()]).duplicates[0]).toMatchObject({ count: 2, removed: false });
  });

  it("[SM-7] 이름이 같은 다른 통장 — 같은 날 이체를 재입금으로 본다", () => {
    const list = [{ ...tx("거래내역", 100, 0), accountId: "2" }, { ...tx("거래내역", 0, 100), accountId: "1" }];
    expect(computePassbookWithdrawal(list, DEATH).deposits[0].redeposit).toBe(100 * M);
  });

  it("[SM-8] 한 시트에 열 순서가 다른 둘째 표 — 입금·출금이 뒤바뀌지 않고 위쪽 단위를 이어받는다", () => {
    const p = parse([
      ["단위: 천원", "", "", ""],
      ["거래일자", "출금액", "입금액", "잔액"],
      ["2022-04-01", "100", "", "900"],
      ["거래일자", "입금액", "출금액", "잔액"],
      ["2022-05-01", "50", "", "50"],
    ]);
    expect(flows(p)).toEqual([["2022-04-01", 0, 100_000], ["2022-05-01", 50_000, 0]]);
  });

  it("[SM-9] 금액+구분 열의 부호 — 취소는 드러내고, 부호로 적은 표는 부호로 읽는다", () => {
    const head = ["거래일", "구분", "금액"];
    const cancel = parse([head, ["2022-04-01", "입금", "400"], ["2022-04-02", "입금", "-400"], ["2022-04-03", "출금", "100"]]);
    expect(flows(cancel)).toEqual([["2022-04-01", 400, 0], ["2022-04-03", 0, 100]]);
    expect(cancel.unreadable).toHaveLength(1);
    const signed = parse([head, ["2022-04-01", "입금", "400"], ["2022-04-02", "체크카드결제", "-50"], ["2022-04-03", "출금", "-100"]]);
    expect(flows(signed)).toEqual([["2022-04-01", 400, 0], ["2022-04-02", 0, 50], ["2022-04-03", 0, 100]]);
  });
});
