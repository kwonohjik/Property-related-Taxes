/**
 * 비상장주식 PDF 자동 입력 — route 계약(화면·서버 공용 이름). 서버 전용 모듈을 import하지 않는다.
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.engine.design.md §1.2
 */
export const UNLISTED_AI_ROUTE = "/api/unlisted-stock-ai/extract";

export const UNLISTED_AI_DOC_KINDS = [
  "form3",
  "form15",
  "form50eul",
  "bs_fiscal",
  "bs_valuation",
  "income_stmt",
  "corp_info",
  "delta_data",
  "misc_notes",
  "other",
] as const;
export type UnlistedAiDocKind = (typeof UNLISTED_AI_DOC_KINDS)[number];

export type UnlistedAiErrorCode =
  | "RATE_LIMITED"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "NOT_PDF"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_PAGES"
  | "AI_UNAVAILABLE"
  | "EXTRACTION_FAILED"
  | "AI_UPSTREAM_ERROR";

/** 호출 합산 사용량 — 금액은 정가 추정(청구서 아님). 단가표에 없는 모델의 호출은 금액에서 빠지고 costPartial */
export type UnlistedAiUsage = {
  calls: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  costUsd: number;
  costPartial: boolean;
};
