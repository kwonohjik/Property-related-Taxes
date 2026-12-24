/** 거래내역 표에서 머리행과 열의 뜻을 찾는다. 못 찾으면 null → 화면이 사용자에게 열을 지정받는다. */
import { parseDateCell } from "./cell-parse";
import type { AccountColumns, ColumnMap, StatementTable } from "./types";

export type ColumnRole = "date" | "time" | "withdrawal" | "deposit" | "balance" | "amount" | "type" | "memo";

/** 띄어쓰기·괄호 단위·기호를 뺀 머리글 — 「잔  액(원)」 → 「잔액」 */
export function normalizeHeader(cell: string): string {
  return cell.replace(/\([^)]*\)|\[[^\]]*\]/g, "").replace(/[\s·*:：/]/g, "");
}

/**
 * 위탁자계좌의 주식매수는 인출, 주식매도는 예입으로 넣는다(재산세과-603, 2010.8.18.).
 * 차변·대변은 은행 장부 기준인지 고객 기준인지 표만으로 알 수 없어 자동으로 읽지 않는다.
 */
const ROLE_PATTERNS: [ColumnRole, RegExp][] = [
  ["withdrawal", /^(출금|지급|인출)(액|금액)?$|^(찾으신|보낸|보내신|출금하신)금액$|^(주식)?매수(액|금액)?$/],
  ["deposit", /^(입금|예입)(액|금액)?$|^(맡기신|받은|받으신|입금하신)금액$|^(주식)?매도(액|금액)?$/],
  ["balance", /잔액$|잔고$/],
  ["date", /^(거래|입출금|처리|기재|취급|이체)?(일자|날짜|일시|일|년월일|연월일)$/],
  ["time", /^(거래|처리)?(시간|시각)$/],
  ["amount", /^(거래|입출금)?금액$|^입출금액$/],
  ["type", /^(거래|입출금|입출|입금출금)?(구분|종류|유형)$/],
  ["memo", /적요|내용|메모|의뢰인|거래처|비고|기재사항|상대|받는분|보낸분|보내는분/],
];

export function roleOf(cell: string): ColumnRole | null {
  const h = normalizeHeader(cell);
  if (!h) return null;
  return ROLE_PATTERNS.find(([, re]) => re.test(h))?.[0] ?? null;
}

const UNIT_VALUE: Record<string, number> = { 원: 1, 천원: 1_000, 백만원: 1_000_000 };

/** 「(단위 : 백만원)」 또는 머리글 괄호 「출금액(천원)」. 표기가 없으면 fallback */
export function detectUnit(rows: string[][], upTo: number, fallback = 1): number {
  for (const row of rows.slice(0, upTo + 1)) {
    for (const cell of row) {
      const s = cell.replace(/\s/g, "");
      const m = /단위[:：]?(백만원|천원|원)/.exec(s) ?? /[([](백만원|천원)[)\]]/.exec(s);
      if (m) return UNIT_VALUE[m[1]];
    }
  }
  return fallback;
}

/** 입금·출금 열이 모두 있거나, 금액 열이 하나 있는 행 = 머리행 */
export function isHeader(roles: (ColumnRole | null)[]): boolean {
  if (roles.includes("withdrawal") && roles.includes("deposit")) return true;
  return roles.includes("amount") && (roles.includes("date") || roles.includes("type"));
}

/** 머리글에 날짜 열이 없으면(병합·두 줄 머리글) 아래 자료에 날짜가 가장 많은 열 */
function dateColumnByContent(rows: string[][], from: number): number {
  const counts = new Map<number, number>();
  for (const row of rows.slice(from, from + 200)) {
    row.forEach((cell, c) => {
      if (parseDateCell(cell)) counts.set(c, (counts.get(c) ?? 0) + 1);
    });
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1;
}

/** 같은 머리글이 다시 나오면 다음 통장 (교재 표: A 통장 입금·출금·잔액 | B 통장 입금·출금·잔액) */
function groupAccounts(header: string[], roles: (ColumnRole | null)[], above: string[] | undefined): AccountColumns[] {
  const groups: (AccountColumns & { cols: number[]; seen: Set<string> })[] = [];
  roles.forEach((role, c) => {
    if (role !== "withdrawal" && role !== "deposit" && role !== "balance") return;
    const name = normalizeHeader(header[c]);
    let g = groups.at(-1);
    if (!g || g.seen.has(name)) {
      g = { depositCols: [], withdrawalCols: [], cols: [], seen: new Set() };
      groups.push(g);
    }
    g.seen.add(name);
    g.cols.push(c);
    if (role === "deposit") g.depositCols.push(c);
    else if (role === "withdrawal") g.withdrawalCols.push(c);
    else g.balanceCol = c;
  });
  return groups.map(({ cols, seen: _seen, ...g }) => ({
    ...g,
    name:
      groups.length > 1
        ? cols.map((c) => above?.[c]?.replace(/\s+/g, " ").trim()).find((v) => v && !roleOf(v) && !/단위/.test(v))
        : undefined,
  }));
}

export function detectColumns(rows: string[][], defaultUnit = 1): ColumnMap | null {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const roles = rows[i].map(roleOf);
    if (!isHeader(roles)) continue;
    const dateCol = roles.includes("date") ? roles.indexOf("date") : dateColumnByContent(rows, i + 1);
    if (dateCol < 0) return null;
    const pick = (role: ColumnRole) => (roles.includes(role) ? roles.indexOf(role) : undefined);
    let accounts: AccountColumns[];
    if (roles.includes("withdrawal") && roles.includes("deposit")) {
      accounts = groupAccounts(rows[i], roles, rows[i - 1]);
      if (accounts.some((a) => a.depositCols.length === 0 || a.withdrawalCols.length === 0)) return null;
    } else {
      // 구분 열도 음수도 없으면 입금인지 출금인지 표만으로 알 수 없다
      const amountCol = pick("amount")!;
      if (!roles.includes("type") && !rows.slice(i + 1).some((r) => /^\s*-\s*[\d₩]/.test(r[amountCol] ?? ""))) return null;
      accounts = [{ depositCols: [], withdrawalCols: [], amountCol, typeCol: pick("type"), balanceCol: pick("balance") }];
    }
    return {
      headerRow: i,
      dateCol,
      timeCol: pick("time"),
      // 구분 열에 「이자」·「급여」처럼 입금 경위가 적히기도 한다
      memoCols: roles.flatMap((r, c) => (r === "memo" || r === "type" ? [c] : [])),
      accounts,
      unit: detectUnit(rows, i, defaultUnit),
    };
  }
  return null;
}

/**
 * 한 시트에 표가 아래로 이어질 때 머리행이 바뀌는 곳에서 나눈다 — 나누지 않으면 둘째 표를 첫 표의 열 순서로 읽어 입금·출금이 뒤바뀐다.
 * 쪽마다 되풀이되는 같은 머리행에서는 나누지 않는다.
 */
export function splitSections(table: Omit<StatementTable, "key">): Omit<StatementTable, "key">[] {
  const { rows, source } = table;
  const starts: number[] = [];
  let signature: string | null = null;
  rows.forEach((row, i) => {
    if (!isHeader(row.map(roleOf))) return;
    const s = row.map(normalizeHeader).join("|");
    if (signature !== null && s !== signature) starts.push(i);
    signature = s;
  });
  if (starts.length === 0) return [table];
  return [0, ...starts].map((from, k) => ({
    source: k === 0 ? source : `${source} (${k + 1}번째 표)`,
    rows: rows.slice(from, starts[k] ?? rows.length),
    firstRow: from,
    defaultUnit: detectUnit(rows, from),
  }));
}

/** 자동으로 읽은 열 → 화면의 열별 선택값 */
export function rolesFromMap(map: ColumnMap, width: number): (ColumnRole | null)[] {
  const roles: (ColumnRole | null)[] = Array(width).fill(null);
  const set = (c: number | undefined, role: ColumnRole) => {
    if (c !== undefined) roles[c] = role;
  };
  map.memoCols.forEach((c) => set(c, "memo"));
  set(map.dateCol, "date");
  set(map.timeCol, "time");
  for (const a of map.accounts) {
    a.depositCols.forEach((c) => set(c, "deposit"));
    a.withdrawalCols.forEach((c) => set(c, "withdrawal"));
    set(a.balanceCol, "balance");
    set(a.amountCol, "amount");
    set(a.typeCol, "type");
  }
  return roles;
}

/** 화면에서 고른 열 → 열 지정. 모자라면 null. 통장이 나란히 있으면 잔액 열 다음의 입금·출금부터 다음 통장이다 */
export function mapFromRoles(roles: (ColumnRole | null)[], unit: number): ColumnMap | null {
  const colsOf = (role: ColumnRole) => roles.flatMap((r, i) => (r === role ? [i] : []));
  if (colsOf("date").length !== 1 || colsOf("amount").length > 1 || colsOf("type").length > 1) return null;
  const accounts: AccountColumns[] = [];
  if (colsOf("amount").length === 1) {
    if (colsOf("withdrawal").length + colsOf("deposit").length > 0 || colsOf("balance").length > 1) return null;
    accounts.push({ depositCols: [], withdrawalCols: [], amountCol: colsOf("amount")[0], typeCol: colsOf("type")[0], balanceCol: colsOf("balance")[0] });
  } else {
    roles.forEach((role, c) => {
      if (role !== "deposit" && role !== "withdrawal" && role !== "balance") return;
      let a = accounts.at(-1);
      if (!a || a.balanceCol !== undefined) accounts.push((a = { depositCols: [], withdrawalCols: [] }));
      if (role === "deposit") a.depositCols.push(c);
      else if (role === "withdrawal") a.withdrawalCols.push(c);
      else a.balanceCol = c;
    });
    if (accounts.length === 0 || accounts.some((a) => a.depositCols.length === 0 || a.withdrawalCols.length === 0)) return null;
  }
  return { headerRow: -1, dateCol: colsOf("date")[0], timeCol: colsOf("time")[0], memoCols: [...colsOf("memo"), ...colsOf("type")], accounts, unit };
}
