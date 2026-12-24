/** 스캔 통장 PDF → AI 옮겨 적기 — 화면·서버 공용 계약. 서버 전용 모듈을 import하지 않는다. */
export const PASSBOOK_AI_ROUTE = "/api/passbook-ai/read";

export const PASSBOOK_AI_LIMITS = {
  /** 파일 하나 — 화면(`STATEMENT_MAX_BYTES`)과 같다 */
  maxBytes: 20 * 1024 * 1024,
  /** 쪽마다 한 번 호출한다 — 구독 사용량 상한 */
  maxPages: 60,
  concurrency: 4,
} as const;

/** 인쇄된 글자 그대로 — 숫자로 바꾸는 일은 기존 표 읽기(`cell-parse.ts`)가 한다 */
export interface ScanRow {
  date: string;
  time: string;
  memo: string;
  withdrawal: string;
  deposit: string;
  balance: string;
}

export interface ScanPageTable {
  /** 계좌번호 또는 통장 이름. 쪽에 없으면 빈 문자열(앞쪽에서 이어지는 통장) */
  account: string;
  unit: "원" | "천원" | "백만원";
  rows: ScanRow[];
}

export interface ScanPage {
  /** 원본 PDF의 쪽 번호(1부터) */
  page: number;
  tables: ScanPageTable[];
}

export interface PassbookScanResult {
  pageCount: number;
  pages: ScanPage[];
  /** 두 번 시도해도 읽지 못한 쪽 */
  failedPages: number[];
}

export type PassbookAiEvent =
  | { type: "progress"; done: number; total: number }
  | { type: "result"; data: PassbookScanResult }
  | { type: "error"; message: string };
