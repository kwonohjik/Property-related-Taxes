/** 통장·위탁자계좌 거래내역 파일 읽기 — 공용 타입 (파일 → 표(문자 격자) → 거래) */
import type { PassbookTransaction } from "@/lib/tax-engine/passbook-withdrawal";

/** 파일에서 꺼낸 표 하나 (시트 하나 · PDF 전체) */
export interface StatementTable {
  /** 표를 구분하는 고유 값 — 거래 id의 앞부분(이름이 같은 파일끼리 섞이지 않게) */
  key: string;
  /** 계좌 이름이 표에 없을 때 쓰는 이름 (파일명, 시트가 여럿이면 시트명 포함) */
  source: string;
  rows: string[][];
  /** 원래 시트에서 이 표가 시작하는 행 (한 시트를 여러 표로 나눴을 때) */
  firstRow?: number;
  /** 이 표에 단위 표기가 없을 때 쓰는 단위 — 같은 시트 위쪽 표기 */
  defaultUnit?: number;
  /** 화면에 알릴 점(읽지 못한 쪽 등) */
  notes?: string[];
  /** 스캔을 AI가 옮겨 적은 표 — 엑셀로 받아 고칠 수 있게 한다 */
  fromScan?: boolean;
}

/** 통장 하나에 해당하는 열 묶음 — 한 표에 여러 통장이 나란히 있으면 여러 개 */
export interface AccountColumns {
  name?: string;
  depositCols: number[];
  withdrawalCols: number[];
  balanceCol?: number;
  /** 입금·출금 열이 따로 없는 표 — 금액 열 + 구분 열(없으면 부호로 판단) */
  amountCol?: number;
  typeCol?: number;
}

export interface ColumnMap {
  /** 머리행 번호 — 자료는 다음 행부터 */
  headerRow: number;
  dateCol: number;
  timeCol?: number;
  memoCols: number[];
  accounts: AccountColumns[];
  /** 금액 단위 (원=1 · 천원=1,000 · 백만원=1,000,000) */
  unit: number;
}

export interface BalanceMismatch {
  date: string;
  expected: number;
  actual: number;
}

export interface StatementAccount {
  id: string;
  name: string;
  source: string;
  firstDate: string;
  lastDate: string;
  transactionCount: number;
  hasBalance: boolean;
  /** 한 줄에 입금과 출금이 함께 있는 거래 수 — 잔액 열을 입금·출금으로 잘못 읽었을 때도 이렇게 보인다 */
  bothSidesCount: number;
  /** 전 잔액 + 입금 − 출금 ≠ 잔액인 행 */
  balanceMismatches: BalanceMismatch[];
}

export interface UnreadableRow {
  source: string;
  /** 표의 행 번호(1부터) */
  row: number;
  text: string;
  reason: string;
}

export interface ParsedStatement {
  unit: number;
  accounts: StatementAccount[];
  transactions: PassbookTransaction[];
  unreadable: UnreadableRow[];
}

/** 서로 다른 파일에 같은 거래가 있음 */
export interface DuplicateNotice {
  accounts: [string, string];
  count: number;
  /** true = 같은 통장으로 확인되어 한 번만 셈 · false = 확신할 수 없어 둘 다 셈 */
  removed: boolean;
  firstDate: string;
}
