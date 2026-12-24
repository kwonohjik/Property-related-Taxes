/** 표 + 열 지정 → 거래 목록. 읽지 못한 행과 잔액 검산 불일치를 버리지 않고 돌려준다. */
import type { PassbookTransaction } from "@/lib/tax-engine/passbook-withdrawal";
import { parseAmountCell, parseDateCell, parseTimeCell } from "./cell-parse";
import type { AccountColumns, BalanceMismatch, ColumnMap, DuplicateNotice, ParsedStatement, StatementTable, UnreadableRow } from "./types";

interface Entry {
  date: string;
  time?: string;
  deposit: number;
  withdrawal: number;
  balance?: number;
  memo?: string;
}

const WITHDRAWAL_TYPE = /출금|지급|인출|보냄|매수/;
const DEPOSIT_TYPE = /입금|예입|받음|매도|이자/;
/** 거래가 아닌 합계·이월 행 */
const TOTAL_ROW = /합계|소계|누계|총계|이월|^계$/;

const cellAt = (row: string[], c: number | undefined) => (c === undefined ? "" : (row[c] ?? "").trim());

/** 출금을 음수로 적은 표인가 — 「출금」인데 양수인 행이 하나라도 있으면 음수는 취소·정정으로 본다 */
function isSignedTable(rows: string[][], a: AccountColumns, unit: number): boolean {
  if (a.amountCol === undefined) return false;
  let negative = false;
  for (const row of rows) {
    const amount = parseAmountCell(cellAt(row, a.amountCol), unit) ?? 0;
    const type = cellAt(row, a.typeCol);
    if (amount > 0 && WITHDRAWAL_TYPE.test(type) && !/취소|정정/.test(type)) return false;
    if (amount < 0) negative = true;
  }
  return negative;
}

/** 이 통장 열에서 (입금, 출금)을 읽는다. 문자열 = 읽지 못한 이유 */
function readAmounts(row: string[], a: AccountColumns, unit: number, signed: boolean): { deposit: number; withdrawal: number } | string {
  if (a.amountCol !== undefined) {
    const amount = parseAmountCell(cellAt(row, a.amountCol), unit);
    if (amount === null) return "금액을 숫자로 읽지 못함";
    if (amount === 0) return { deposit: 0, withdrawal: 0 };
    const type = cellAt(row, a.typeCol);
    if (/취소|정정/.test(type)) return `취소·정정 거래 「${type}」`;
    const out = WITHDRAWAL_TYPE.test(type);
    const into = DEPOSIT_TYPE.test(type);
    if (signed) {
      if (out !== into && out !== amount < 0) return `거래 구분 「${type}」과 금액의 부호가 맞지 않음(취소·정정 거래일 수 있음)`;
      return amount < 0 ? { deposit: 0, withdrawal: -amount } : { deposit: amount, withdrawal: 0 };
    }
    if (amount < 0) return "금액이 음수(취소·정정 거래일 수 있음)";
    if (out === into) return `거래 구분 「${type}」을 입금·출금으로 가르지 못함`;
    return out ? { deposit: 0, withdrawal: amount } : { deposit: amount, withdrawal: 0 };
  }
  const sum = (cols: number[]) => {
    let total = 0;
    for (const c of cols) {
      const v = parseAmountCell(cellAt(row, c), unit);
      if (v === null) return null;
      if (v < 0) return -1;
      total += v;
    }
    return total;
  };
  const deposit = sum(a.depositCols);
  const withdrawal = sum(a.withdrawalCols);
  if (deposit === null || withdrawal === null) return "금액을 숫자로 읽지 못함";
  if (deposit < 0 || withdrawal < 0) return "금액이 음수(취소·정정 거래일 수 있음)";
  return { deposit, withdrawal };
}

function balanceMismatches(entries: Entry[]): BalanceMismatch[] {
  const out: BalanceMismatch[] = [];
  let prev: number | undefined;
  for (const e of entries) {
    if (e.balance === undefined) {
      if (prev !== undefined) prev += e.deposit - e.withdrawal;
      continue;
    }
    const expected = prev === undefined ? undefined : prev + e.deposit - e.withdrawal;
    if (expected !== undefined && expected !== e.balance) out.push({ date: e.date, expected, actual: e.balance });
    prev = e.balance;
  }
  return out;
}

/** 최근 거래가 위에 오는 파일이면 뒤집는다. 하루치뿐이면 잔액이 맞는 쪽 */
function chronological(entries: Entry[]): Entry[] {
  if (entries.length < 2) return entries;
  const reversed = [...entries].reverse();
  const first = entries[0].date;
  const last = entries[entries.length - 1].date;
  const descending = first === last ? balanceMismatches(reversed).length < balanceMismatches(entries).length : first > last;
  const base = descending ? reversed : entries;
  return base
    .map((e, i) => ({ e, i }))
    .sort((x, y) => (x.e.date < y.e.date ? -1 : x.e.date > y.e.date ? 1 : x.i - y.i))
    .map(({ e }) => e);
}

export function buildTransactions(table: StatementTable, map: ColumnMap): ParsedStatement {
  const { rows, source, key } = table;
  const unreadable: UnreadableRow[] = [];
  const perAccount: Entry[][] = map.accounts.map(() => []);
  const dataRows = rows.slice(map.headerRow + 1);
  const signed = map.accounts.map((a) => isSignedTable(dataRows, a, map.unit));

  dataRows.forEach((row, i) => {
    const rowNo = (table.firstRow ?? 0) + map.headerRow + 2 + i;
    const text = row.map((c) => c.trim()).filter(Boolean).join(" | ");
    if (!text) return;
    const fail = (reason: string) => unreadable.push({ source, row: rowNo, text, reason });
    const when = parseDateCell(cellAt(row, map.dateCol));
    if (!when) {
      const hasAmount = map.accounts.some((a) =>
        [...a.depositCols, ...a.withdrawalCols, a.amountCol].some((c) => (parseAmountCell(cellAt(row, c), map.unit) ?? 0) !== 0),
      );
      const isTotal = row.some((c) => TOTAL_ROW.test(c.replace(/\s/g, "")));
      if (hasAmount && !isTotal) fail("날짜를 읽지 못함");
      return;
    }
    const memo = map.memoCols.map((c) => cellAt(row, c)).filter(Boolean).join(" ") || undefined;
    map.accounts.forEach((a, k) => {
      const amounts = readAmounts(row, a, map.unit, signed[k]);
      if (typeof amounts === "string") return fail(amounts);
      const balanceText = cellAt(row, a.balanceCol);
      const balance = balanceText === "" ? undefined : (parseAmountCell(balanceText, map.unit) ?? undefined);
      if (amounts.deposit === 0 && amounts.withdrawal === 0 && balance === undefined) return;
      perAccount[k].push({
        date: when.date,
        time: when.time ?? parseTimeCell(cellAt(row, map.timeCol)),
        ...amounts,
        balance,
        memo,
      });
    });
  });

  const transactions: PassbookTransaction[] = [];
  const accounts = map.accounts.flatMap((a, k) => {
    const entries = chronological(perAccount[k]);
    if (entries.length === 0) return [];
    const name = a.name || (map.accounts.length > 1 ? `${source} ${k + 1}번째 통장` : source);
    const moves = entries.filter((e) => e.deposit > 0 || e.withdrawal > 0);
    moves.forEach((e, i) => transactions.push({ id: `${key}#${k}#${i}`, account: name, accountId: `${key}#${k}`, ...e }));
    return [
      {
        id: `${key}#${k}`,
        name,
        source,
        firstDate: entries[0].date,
        lastDate: entries[entries.length - 1].date,
        transactionCount: moves.length,
        hasBalance: entries.some((e) => e.balance !== undefined),
        bothSidesCount: moves.filter((e) => e.deposit > 0 && e.withdrawal > 0).length,
        balanceMismatches: balanceMismatches(entries),
      },
    ];
  });
  return { unit: map.unit, accounts, transactions, unreadable };
}

export interface MergedStatement extends ParsedStatement {
  duplicates: DuplicateNotice[];
}

/**
 * 여러 파일을 합친다. 조회 기간이 겹치는 파일을 함께 올리면 같은 거래가 두 번 들어온다.
 * 겹치는 기간의 거래가 잔액까지 전부 같고 두 건 이상이면 같은 통장으로 보아 한 번만 센다(적요·시각은 파일 형식마다 달라 보지 않는다).
 * 그만큼 확실하지 않으면 빼지 않고 알린다 — 다른 통장의 거래를 지우면 인출액이 조용히 줄어든다.
 */
export function mergeStatements(parts: ParsedStatement[]): MergedStatement {
  const accounts = parts.flatMap((p) => p.accounts);
  let transactions = parts.flatMap((p) => p.transactions);
  const duplicates: DuplicateNotice[] = [];
  const tableOf = (id: string) => id.slice(0, id.lastIndexOf("#"));

  accounts.forEach((b, j) => {
    for (const a of accounts.slice(0, j)) {
      if (tableOf(a.id) === tableOf(b.id)) continue; // 한 표에 나란히 있는 통장은 서로 다른 통장이다
      const from = a.firstDate > b.firstDate ? a.firstDate : b.firstDate;
      const to = a.lastDate < b.lastDate ? a.lastDate : b.lastDate;
      const inOverlap = (id: string) => transactions.filter((t) => t.accountId === id && t.date >= from && t.date <= to);
      const withBalance = a.hasBalance && b.hasBalance;
      const keyOf = (t: PassbookTransaction) => [t.date, t.deposit, t.withdrawal, withBalance ? t.balance : ""].join("|");
      const left = inOverlap(a.id);
      const right = inOverlap(b.id);
      const pool = new Map<string, number>();
      for (const t of left) pool.set(keyOf(t), (pool.get(keyOf(t)) ?? 0) + 1);
      const matched = right.filter((t) => {
        const count = pool.get(keyOf(t)) ?? 0;
        if (count > 0) pool.set(keyOf(t), count - 1);
        return count > 0;
      });
      if (matched.length === 0) continue;
      const removed = withBalance && matched.length >= 2 && matched.length === Math.min(left.length, right.length);
      if (removed) {
        const drop = new Set(matched.map((t) => t.id));
        transactions = transactions.filter((t) => !drop.has(t.id));
      }
      duplicates.push({ accounts: [a.name, b.name], count: matched.length, removed, firstDate: matched[0].date });
    }
  });
  return { unit: 1, accounts, transactions, unreadable: parts.flatMap((p) => p.unreadable), duplicates };
}
